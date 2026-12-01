// POST /admin/orders/:id — change an order's fulfillment state. CSRF-checked in _middleware; audited.
import type { Ctx } from '../../_lib/types.ts';
import { audit } from '../../_lib/audit.ts';

export const FULFILLMENT_STATES = ['pending', 'in_progress', 'delivered', 'not_required'] as const;

export async function onRequestPost({ env, params, data }: Ctx<{ id: string }>): Promise<Response> {
  const id = Number(params.id), fulfillment = String(data.form?.get('fulfillment') ?? '');
  if (!Number.isInteger(id) || id < 1 || !(FULFILLMENT_STATES as readonly string[]).includes(fulfillment)) return new Response('Bad request', { status: 400 });
  const row = await env.DB.prepare('SELECT fulfillment FROM orders WHERE id = ?').bind(id).first<{ fulfillment: string }>();
  if (!row) return new Response('Not found', { status: 404 });
  if (row.fulfillment !== fulfillment) {
    await env.DB.prepare("UPDATE orders SET fulfillment = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").bind(fulfillment, id).run();
    await audit(env.DB, `github:${data.admin!.login}`, 'admin.order.fulfillment', `order:${id}`, { from: row.fulfillment, to: fulfillment });
  }
  return new Response(null, { status: 303, headers: { location: '/admin/#orders' } });
}
