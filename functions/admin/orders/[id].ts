// POST /admin/orders/:id — change an order's fulfillment state. CSRF-checked in _middleware; audited.
import type { Ctx } from '../../_lib/types.ts';
import { audit } from '../../_lib/audit.ts';
import { StoreLimitError, getOrder, isId, updateOrderFulfillment } from '../../_lib/store.ts';

export const FULFILLMENT_STATES = ['pending', 'in_progress', 'delivered', 'not_required'] as const;

export async function onRequestPost({ env, params, data }: Ctx<{ id: string }>): Promise<Response> {
  const id = params.id, fulfillment = String(data.form?.get('fulfillment') ?? '');
  if (!isId(id) || !(FULFILLMENT_STATES as readonly string[]).includes(fulfillment)) return new Response('Bad request', { status: 400 });
  const row = await getOrder(env.KV, id);
  if (!row) return new Response('Not found', { status: 404 });
  try {
    if (row.fulfillment !== fulfillment) {
      await updateOrderFulfillment(env.KV, id, fulfillment);
      await audit(env.KV, `github:${data.admin!.login}`, 'admin.order.fulfillment', `order:${id}`, { from: row.fulfillment, to: fulfillment });
    }
  } catch (e) {
    if (e instanceof StoreLimitError) return new Response('Temporarily unavailable', { status: 503, headers: { 'retry-after': '60' } });
    throw e;
  }
  return new Response(null, { status: 303, headers: { location: '/admin/#orders' } });
}
