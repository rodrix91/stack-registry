// Paid placements editable from /admin/ without a code deploy (stored in Workers KV).
// The build-time lists in src/config.ts (FEATURED_SLUGS, CATEGORY_PINS) still apply; the site merges both.
// Every placement renders with a visible "Featured" stamp (public/placements.js).
import type { KVLike } from './types.ts';
import { kvGetJson, kvPut } from './store.ts';

export const PLACEMENTS_KEY = 'cfg:placements';
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;
export const LIMITS = { featured: 10, pins: 20 } as const;
export interface Placements { featured: string[]; pins: string[]; updated_at: string | null; updated_by: string | null }
export const EMPTY: Placements = { featured: [], pins: [], updated_at: null, updated_by: null };

const clean = (v: unknown): string[] => Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === 'string' && SLUG_RE.test(s)))] : [];

export async function getPlacements(kv: KVLike): Promise<Placements> {
  const v = await kvGetJson<Partial<Placements>>(kv, PLACEMENTS_KEY).catch(() => null);
  if (!v || typeof v !== 'object') return { ...EMPTY };
  return { featured: clean(v.featured).slice(0, LIMITS.featured), pins: clean(v.pins).slice(0, LIMITS.pins), updated_at: typeof v.updated_at === 'string' ? v.updated_at : null, updated_by: typeof v.updated_by === 'string' ? v.updated_by : null };
}

/** Parse a textarea of slugs (comma, space or newline separated). Unknown, archived, malformed or excess slugs are errors, never silently kept. */
export function parseSlugList(raw: string, known: Map<string, { archived?: boolean }>, max: number): { ok: true; slugs: string[] } | { ok: false; error: string } {
  const parts = String(raw ?? '').split(/[\s,]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
  const slugs = [...new Set(parts)];
  if (slugs.length > max) return { ok: false, error: `At most ${max} slugs.` };
  for (const s of slugs) {
    if (!SLUG_RE.test(s)) return { ok: false, error: `Not a valid slug: ${s.slice(0, 80)}` };
    const l = known.get(s);
    if (!l) return { ok: false, error: `No listing with slug: ${s}` };
    if (l.archived) return { ok: false, error: `Listing is archived upstream: ${s}` };
  }
  return { ok: true, slugs };
}

export async function setPlacements(kv: KVLike, featured: string[], pins: string[], actor: string, now = new Date()): Promise<Placements> {
  const p: Placements = { featured, pins, updated_at: now.toISOString(), updated_by: actor };
  await kvPut(kv, PLACEMENTS_KEY, JSON.stringify(p));
  return p;
}
