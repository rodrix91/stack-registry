import type { D1Like } from './types.ts';
import { productFromWhopPlan, productFromGumroad, type Product } from './products.ts';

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

export async function upsertOrder(db: D1Like, o: NormalizedOrder): Promise<void> {
  let customerId: number | null = null;
  if (o.email) {
    const row = await db.prepare("INSERT INTO customers (email) VALUES (?) ON CONFLICT(email) DO UPDATE SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') RETURNING id").bind(o.email.toLowerCase()).first<{ id: number }>();
    customerId = row?.id ?? null;
  }
  await db.prepare(`INSERT INTO orders (provider, provider_ref, product, provider_product, amount_cents, currency, status, customer_id, tool_ref)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(provider, provider_ref) DO UPDATE SET status = excluded.status,
      amount_cents = CASE WHEN excluded.amount_cents > 0 THEN excluded.amount_cents ELSE orders.amount_cents END,
      customer_id = COALESCE(excluded.customer_id, orders.customer_id), tool_ref = COALESCE(excluded.tool_ref, orders.tool_ref),
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`)
    .bind(o.provider, o.providerRef, o.product, o.providerProduct, o.amountCents, o.currency, o.status, customerId, o.toolRef).run();
}

// Returns false when this delivery was already processed (idempotency).
export async function firstDelivery(db: D1Like, provider: string, eventId: string, type: string): Promise<boolean> {
  const r = await db.prepare('INSERT OR IGNORE INTO webhook_events (provider, event_id, event_type) VALUES (?, ?, ?)').bind(provider, eventId, type).run();
  return (r.meta?.changes ?? 0) > 0;
}
