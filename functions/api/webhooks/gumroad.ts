// POST /api/webhooks/gumroad?token=... — Gumroad Ping. Secret URL token (constant-time), optional seller check, idempotent by sale_id.
import type { Ctx } from '../../_lib/types.ts';
import { json } from '../../_lib/http.ts';
import { verifyGumroadToken } from '../../_lib/webhooks.ts';
import { normalizeGumroad, upsertOrder, alreadyDelivered, markDelivered } from '../../_lib/orders.ts';
import { StoreLimitError } from '../../_lib/store.ts';
import { audit } from '../../_lib/audit.ts';

export async function onRequestPost({ request, env }: Ctx): Promise<Response> {
  const url = new URL(request.url);
  if (!env.GUMROAD_PING_TOKEN) return json({ ok: false, error: 'not_configured' }, 503);
  if (!verifyGumroadToken(env.GUMROAD_PING_TOKEN, url)) { await audit(env.KV, 'webhook:gumroad', 'webhook.rejected', undefined, { reason: 'bad_token' }); return json({ ok: false }, 401); }
  let form: Record<string, string>;
  try { form = Object.fromEntries([...(await request.formData()).entries()].map(([k, v]) => [k, String(v)])); } catch { return json({ ok: false, error: 'bad_request' }, 400); }
  if (env.GUMROAD_SELLER_ID && form.seller_id !== env.GUMROAD_SELLER_ID) { await audit(env.KV, 'webhook:gumroad', 'webhook.rejected', undefined, { reason: 'seller_mismatch' }); return json({ ok: false }, 401); }
  const order = normalizeGumroad(form);
  if (!order) return json({ ok: false, error: 'missing_sale_id' }, 400);
  const eventId = `${order.providerRef}:${order.status}`;
  if (await alreadyDelivered(env.KV, 'gumroad', eventId)) return json({ ok: true, duplicate: true });
  try {
    await upsertOrder(env.KV, order);
    await audit(env.KV, 'webhook:gumroad', 'order.upserted', `order:gumroad:${order.providerRef}`, { product: order.product, status: order.status });
    await markDelivered(env.KV, 'gumroad', eventId, 'sale');
  } catch (e) {
    if (e instanceof StoreLimitError) return json({ ok: false, error: 'temporarily_unavailable' }, 503, { 'retry-after': '60' });
    throw e;
  }
  return json({ ok: true });
}
