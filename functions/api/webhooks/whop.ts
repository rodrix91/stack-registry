// POST /api/webhooks/whop — Whop v1 webhooks (Standard Webhooks signature). Idempotent by webhook-id.
import type { Ctx } from '../../_lib/types.ts';
import { json } from '../../_lib/http.ts';
import { verifyStandardWebhook } from '../../_lib/webhooks.ts';
import { normalizeWhop, upsertOrder, firstDelivery } from '../../_lib/orders.ts';
import { audit } from '../../_lib/audit.ts';

export async function onRequestPost({ request, env }: Ctx): Promise<Response> {
  const raw = await request.text();
  if (raw.length > 256 * 1024) return json({ ok: false }, 413);
  const v = await verifyStandardWebhook(env.WHOP_WEBHOOK_SECRET, request.headers, raw);
  if (!v.ok) { await audit(env.DB, 'webhook:whop', 'webhook.rejected', undefined, { reason: v.reason }); return json({ ok: false, error: v.reason }, v.reason === 'not_configured' ? 503 : 401); }
  let event: { type?: string; data?: Record<string, unknown> };
  try { event = JSON.parse(raw); } catch { return json({ ok: false, error: 'bad_json' }, 400); }
  const type = String(event.type ?? 'unknown');
  if (!(await firstDelivery(env.DB, 'whop', v.id, type))) return json({ ok: true, duplicate: true });
  const order = normalizeWhop(type, (event.data ?? {}) as Record<string, any>);
  if (order) { await upsertOrder(env.DB, order); await audit(env.DB, 'webhook:whop', 'order.upserted', `order:whop:${order.providerRef}`, { type, product: order.product, status: order.status }); }
  else await audit(env.DB, 'webhook:whop', 'webhook.ignored', undefined, { type });
  return json({ ok: true });
}
