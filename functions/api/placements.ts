// GET /api/placements — public, read-only list of live paid placements (slugs only), consumed by public/placements.js.
import type { Ctx } from '../_lib/types.ts';
import { json } from '../_lib/http.ts';
import { getPlacements } from '../_lib/placements.ts';

export async function onRequestGet({ env }: Ctx): Promise<Response> {
  const p = env.KV ? await getPlacements(env.KV) : { featured: [], pins: [] };
  return json({ featured: p.featured, pins: p.pins }, 200, { 'cache-control': 'public, max-age=60' });
}
