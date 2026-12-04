// POST /admin/placements — set paid Featured (homepage rail) and category-pin slugs without a deploy.
// Auth + CSRF are enforced in admin/_middleware.ts. Slugs are validated against the deployed /api/listings.json. Audited.
import type { Ctx } from '../_lib/types.ts';
import { html, escapeHtml as e } from '../_lib/http.ts';
import { audit } from '../_lib/audit.ts';
import { StoreLimitError } from '../_lib/store.ts';
import { LIMITS, getPlacements, parseSlugList, setPlacements } from '../_lib/placements.ts';

async function knownListings(ctx: Ctx): Promise<Map<string, { archived?: boolean }> | null> {
  const assets = ctx.env.ASSETS;
  if (!assets) return null;
  const res = await assets.fetch(new Request(new URL('/api/listings.json', ctx.request.url))).catch(() => null);
  if (!res || !res.ok) return null;
  const body = await res.json().catch(() => null) as { listings?: { slug: string; archived?: boolean }[] } | null;
  if (!body || !Array.isArray(body.listings)) return null;
  return new Map(body.listings.map((l) => [l.slug, { archived: !!l.archived }]));
}

const fail = (msg: string, status = 400) => html(`<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Placements not saved</title><p style="font:16px system-ui;margin:48px">Not saved: ${e(msg)} <a href="/admin/#placements">Back</a></p>`, status, { 'x-robots-tag': 'noindex' });

export async function onRequestPost(ctx: Ctx): Promise<Response> {
  const { env, data } = ctx;
  const known = await knownListings(ctx);
  if (!known) return fail('could not load the listing catalog to validate slugs. Try again.', 503);
  const featured = parseSlugList(String(data.form?.get('featured') ?? ''), known, LIMITS.featured);
  if (!featured.ok) return fail(`Featured: ${featured.error}`);
  const pins = parseSlugList(String(data.form?.get('pins') ?? ''), known, LIMITS.pins);
  if (!pins.ok) return fail(`Category pins: ${pins.error}`);
  try {
    const before = await getPlacements(env.KV);
    const same = before.featured.join() === featured.slugs.join() && before.pins.join() === pins.slugs.join();
    if (!same) {
      const actor = `github:${data.admin!.login}`;
      await setPlacements(env.KV, featured.slugs, pins.slugs, actor);
      await audit(env.KV, actor, 'admin.placements', 'placements', { from: { featured: before.featured, pins: before.pins }, to: { featured: featured.slugs, pins: pins.slugs } });
    }
  } catch (err) {
    if (err instanceof StoreLimitError) return new Response('Temporarily unavailable', { status: 503, headers: { 'retry-after': '60' } });
    throw err;
  }
  return new Response(null, { status: 303, headers: { location: '/admin/#placements' } });
}
