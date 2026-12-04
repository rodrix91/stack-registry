import type { KVLike } from './types.ts';
import { productFromWhopPlan, productFromGumroad, type Product } from './products.ts';
import { alreadyDelivered, getOrder, k, kvPut, markDelivered, newId, upsertCustomer } from './store.ts';
import type { Order } from './store.ts';

export interface NormalizedOrder { provider: 'whop' | 'gumroad'; providerRef: string; product: Product; providerProduct: string | null; amountCents: number; currency: string; status: 'paid' | 'refunded' | 'disputed' | 'active' | 'canceled' | 'failed'; email: string | null; toolRef: string | null }

const str = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const toCents = (v: unknown): number => { const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN; return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };

// Whop v1 payment / membership objects. Field names are read defensively; confirm against the first real delivery.
export function normalizeWhop(type: string, data: Record<string, any>): NormalizedOrder | null {
  const planId = str(data?.plan?.id) ?? str(data?.plan_id);
  const email = str(data?.user?.email, 254) ?? str(data?.member?.email, 254) ?? str(data?.email, 254);
  const custom = Array.isArray(data?.custom_field_responses) ? data.custom_field_responses.map((r: any) => str(r?.answer ?? r?.value, 300)).filter(Boolean).join(' | ') : null;
  if (type === 'payment.succeeded') {
    const ref = str(data?.id); if (!ref) return null;
    return { provider: 'whop', providerRef: ref, product: productFromWhopPlan(planId), providerProduct: planId, amountCents: toCents(data?.usd_total ?? data?.total ?? data?.final_amount ?? data?.subtotal), currency: (str(data?.currency, 8) ?? 'usd').toUpperCase(), status: 'paid', email, toolRef: custom || null };
  }
  if (type === 'membership.activated' || type === 'membership.updated') {
    const ref = str(data?.id); if (!ref) return null;
    const s = String(data?.status ?? '').toLowerCase();
    const status = type === 'membership.activated' || ['active', 'trialing', 'completed'].includes(s) ? 'active' : 'canceled';
    return { provider: 'whop', providerRef: ref, product: productFromWhopPlan(planId), providerProduct: planId, amountCents: 0, currency: 'USD', status, email, toolRef: custom || null };
  }
  return null;
}

// Gumroad Ping (application/x-www-form-urlencoded). price is in cents.
export function normalizeGumroad(form: Record<string, string>): NormalizedOrder | null {
  const ref = str(form.sale_id); if (!ref) return null;
  const permalink = str(form.product_permalink)?.split('/').pop() ?? str(form.permalink);
  const refunded = form.refunded === 'true', disputed = form.disputed === 'true';
  const cents = Number(form.price); const custom = str(form['Tool name and repo/docs URL'], 300) ?? str(form['custom_fields[Tool name and repo/docs URL]'], 300);
  return { provider: 'gumroad', providerRef: ref, product: productFromGumroad(permalink), providerProduct: permalink, amountCents: Number.isFinite(cents) && cents >= 0 ? Math.round(cents) : 0, currency: (str(form.currency, 8) ?? 'usd').toUpperCase(), status: refunded ? 'refunded' : disputed ? 'disputed' : 'paid', email: str(form.email, 254), toolRef: custom };
}

export async function upsertOrder(kv: KVLike, o: NormalizedOrder): Promise<Order> {
  if (o.email) await upsertCustomer(kv, o.email);
  const refKey = k.ordRef(o.provider, o.providerRef);
  const existingId = (await kv.get(refKey)) as string | null;
  const prev = existingId ? await getOrder(kv, existingId) : null;
  const id = prev?.id ?? newId();
  const at = new Date().toISOString();
  const row: Order = {
    id,
    provider: o.provider,
    provider_ref: o.providerRef,
    product: o.product,
    provider_product: o.providerProduct,
    amount_cents: o.amountCents > 0 ? o.amountCents : (prev?.amount_cents ?? 0),
    currency: o.currency,
    status: o.status,
    email: o.email ?? prev?.email ?? null,
    tool_ref: o.toolRef ?? prev?.tool_ref ?? null,
    fulfillment: prev?.fulfillment ?? 'pending',
    created_at: prev?.created_at ?? at,
    updated_at: at,
  };
  await kvPut(kv, k.ord(id), JSON.stringify(row), { metadata: { status: row.status, fulfillment: row.fulfillment, amount_cents: row.amount_cents, currency: row.currency } });
  if (!prev) await kvPut(kv, refKey, id);
  return row;
}

export { alreadyDelivered, markDelivered, firstDelivery } from './store.ts';
