// KV-backed store for the business layer. Designed for Workers KV free-tier limits:
// 100,000 reads/day, 1,000 writes/day, 1 write/sec per key, 1 GB storage.
// Keys are time-sortable (inverted timestamp prefix) so list({ prefix }) returns newest first.
// There is no SQL and no atomic increment: rate-limit counters and webhook idempotency
// are get-then-put (a rare concurrent race may allow one extra request or a second
// idempotent order upsert). Writes that fail for quota/rate-limit throw StoreLimitError.
import type { KVLike, KVPutOptions } from './types.ts';

export const ID_RE = /^[0-9]{13}[a-f0-9]{8}$/;
export const isId = (v: unknown): v is string => typeof v === 'string' && ID_RE.test(v);
const INV = 9_999_999_999_999;

// Same-millisecond ids stay time-sortable: a process-local sequence is inverted so later ids list first.
let idSeq = 0;
export function newId(nowMs = Date.now()): string {
  const inv = String(INV - nowMs).padStart(13, '0');
  idSeq = (idSeq + 1) & 0xffff;
  const seq = (0xffff - idSeq).toString(16).padStart(4, '0');
  const rand = [...crypto.getRandomValues(new Uint8Array(2))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${inv}${seq}${rand}`;
}

export const k = {
  sub: (id: string) => `sub:${id}`,
  ord: (id: string) => `ord:${id}`,
  ordRef: (provider: string, ref: string) => `ordref:${provider}:${ref}`,
  cust: (email: string) => `cust:${email.toLowerCase()}`,
  aud: (id: string) => `aud:${id}`,
  wh: (provider: string, eventId: string) => `wh:${provider}:${encodeURIComponent(eventId)}`,
  rl: (bucket: string, windowStart: number) => `rl:${bucket}:${windowStart}`,
};

export class StoreLimitError extends Error {
  constructor(message = 'kv_limit') { super(message); this.name = 'StoreLimitError'; }
}

const isLimit = (e: unknown) => /429|quota|limit exceeded|rate.?limit/i.test(String((e as Error)?.message ?? e));

export async function kvPut(kv: KVLike, key: string, value: string, opts?: KVPutOptions): Promise<void> {
  try { await kv.put(key, value, opts); }
  catch (e) { throw isLimit(e) ? new StoreLimitError(String((e as Error).message ?? e)) : e; }
}

export async function kvGetJson<T>(kv: KVLike, key: string): Promise<T | null> {
  const v = await kv.get(key, 'json');
  return (v ?? null) as T | null;
}

const nowIso = () => new Date().toISOString();

export interface Submission {
  id: string; tool_name: string; repo_url: string; category: string; description: string;
  email: string; is_maintainer: boolean; status: string; ip_hash?: string;
  created_at: string; updated_at: string;
}
export interface Order {
  id: string; provider: 'whop' | 'gumroad'; provider_ref: string; product: string;
  provider_product: string | null; amount_cents: number; currency: string;
  status: string; email: string | null; tool_ref: string | null; fulfillment: string;
  created_at: string; updated_at: string;
}
export interface AuditRow { id: string; at: string; actor: string; action: string; subject: string | null; detail: string | null }

async function listRecords<T>(kv: KVLike, prefix: string, limit: number): Promise<{ rows: T[]; complete: boolean }> {
  const listed = await kv.list({ prefix, limit });
  const rows: T[] = [];
  for (const key of listed.keys) {
    const row = await kvGetJson<T>(kv, key.name);
    if (row) rows.push(row);
  }
  return { rows, complete: listed.list_complete !== false };
}

export async function createSubmission(kv: KVLike, s: Omit<Submission, 'id' | 'status' | 'created_at' | 'updated_at'> & { status?: string }): Promise<Submission> {
  const id = newId(), at = nowIso();
  const row: Submission = { ...s, id, status: s.status ?? 'new', created_at: at, updated_at: at };
  await kvPut(kv, k.sub(id), JSON.stringify(row), { metadata: { status: row.status } });
  return row;
}

export async function getSubmission(kv: KVLike, id: string): Promise<Submission | null> {
  return isId(id) ? kvGetJson<Submission>(kv, k.sub(id)) : null;
}

export async function updateSubmissionStatus(kv: KVLike, id: string, status: string): Promise<Submission | null> {
  const row = await getSubmission(kv, id);
  if (!row) return null;
  if (row.status === status) return row;
  const next = { ...row, status, updated_at: nowIso() };
  await kvPut(kv, k.sub(id), JSON.stringify(next), { metadata: { status } });
  return next;
}

export const listSubmissions = (kv: KVLike, limit = 20) => listRecords<Submission>(kv, 'sub:', limit);

export async function upsertCustomer(kv: KVLike, email: string): Promise<void> {
  const key = k.cust(email), at = nowIso();
  const prev = await kvGetJson<{ email: string; created_at: string }>(kv, key);
  await kvPut(kv, key, JSON.stringify({ email: email.toLowerCase(), created_at: prev?.created_at ?? at, updated_at: at }));
}

export async function getOrder(kv: KVLike, id: string): Promise<Order | null> {
  return isId(id) ? kvGetJson<Order>(kv, k.ord(id)) : null;
}

export async function updateOrderFulfillment(kv: KVLike, id: string, fulfillment: string): Promise<Order | null> {
  const row = await getOrder(kv, id);
  if (!row) return null;
  if (row.fulfillment === fulfillment) return row;
  const next = { ...row, fulfillment, updated_at: nowIso() };
  await kvPut(kv, k.ord(id), JSON.stringify(next), { metadata: { status: next.status, fulfillment, amount_cents: next.amount_cents, currency: next.currency } });
  return next;
}

export const listOrders = (kv: KVLike, limit = 20) => listRecords<Order>(kv, 'ord:', limit);

export async function listCustomersCount(kv: KVLike, cap = 1000): Promise<{ n: number; complete: boolean }> {
  const listed = await kv.list({ prefix: 'cust:', limit: cap });
  return { n: listed.keys.length, complete: listed.list_complete !== false };
}

export async function alreadyDelivered(kv: KVLike, provider: string, eventId: string): Promise<boolean> {
  return (await kv.get(k.wh(provider, eventId))) != null;
}

export async function markDelivered(kv: KVLike, provider: string, eventId: string, type: string): Promise<void> {
  await kvPut(kv, k.wh(provider, eventId), type, { expirationTtl: 60 * 60 * 24 * 180 });
}

/** Claim-style helper for tests: true on the first delivery of this event. */
export async function firstDelivery(kv: KVLike, provider: string, eventId: string, type: string): Promise<boolean> {
  if (await alreadyDelivered(kv, provider, eventId)) return false;
  await markDelivered(kv, provider, eventId, type);
  return true;
}

export async function appendAudit(kv: KVLike, actor: string, action: string, subject?: string, detail?: Record<string, unknown>): Promise<void> {
  try {
    const id = newId();
    const row: AuditRow = { id, at: nowIso(), actor, action, subject: subject ?? null, detail: detail ? JSON.stringify(detail).slice(0, 1000) : null };
    await kvPut(kv, k.aud(id), JSON.stringify(row));
  } catch { /* audit must never break the request */ }
}

export const listAudit = (kv: KVLike, limit = 25) => listRecords<AuditRow>(kv, 'aud:', limit);

export async function dashboardStats(kv: KVLike): Promise<{
  submissions: number; submissionsNew: number; orders: number; customers: number;
  revenue: { currency: string; cents: number }[]; complete: boolean;
}> {
  const [subs, ords, customers] = await Promise.all([
    kv.list({ prefix: 'sub:', limit: 1000 }),
    kv.list({ prefix: 'ord:', limit: 1000 }),
    listCustomersCount(kv, 1000),
  ]);
  const revenueMap = new Map<string, number>();
  let submissionsNew = 0;
  for (const key of subs.keys) {
    const m = (key.metadata ?? {}) as { status?: string };
    if ((m.status ?? 'new') === 'new') submissionsNew++;
  }
  for (const key of ords.keys) {
    const m = (key.metadata ?? {}) as { status?: string; amount_cents?: number; currency?: string };
    if (m.status === 'paid' || m.status === 'active') {
      const cur = (m.currency || 'USD').toUpperCase();
      revenueMap.set(cur, (revenueMap.get(cur) ?? 0) + Number(m.amount_cents ?? 0));
    }
  }
  return {
    submissions: subs.keys.length, submissionsNew, orders: ords.keys.length, customers: customers.n,
    revenue: [...revenueMap.entries()].map(([currency, cents]) => ({ currency, cents })),
    complete: subs.list_complete !== false && ords.list_complete !== false && customers.complete,
  };
}

/** In-memory KV for unit tests (same surface as the Workers binding). */
export function memoryKV(): KVLike & { size(): number } {
  const map = new Map<string, { value: string; exp?: number; metadata?: Record<string, unknown> }>();
  const alive = (key: string) => {
    const e = map.get(key); if (!e) return null;
    if (e.exp && Math.floor(Date.now() / 1000) >= e.exp) { map.delete(key); return null; }
    return e;
  };
  return {
    async get(key, type) {
      const e = alive(key); if (!e) return null;
      if (type === 'json' || (typeof type === 'object' && type && (type as { type?: string }).type === 'json')) return JSON.parse(e.value);
      return e.value;
    },
    async put(key, value, opts) {
      const exp = opts?.expirationTtl ? Math.floor(Date.now() / 1000) + opts.expirationTtl : undefined;
      map.set(key, { value: String(value), exp, metadata: opts?.metadata });
    },
    async delete(key) { map.delete(key); },
    async list({ prefix = '', limit = 1000 } = {}) {
      const names = [...map.keys()].filter((n) => n.startsWith(prefix) && alive(n)).sort();
      return { keys: names.slice(0, limit).map((name) => ({ name, metadata: map.get(name)?.metadata })), list_complete: names.length <= limit };
    },
    size: () => map.size,
  };
}
