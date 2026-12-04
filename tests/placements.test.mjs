// Paid placements editable from /admin/ (KV): auth, CSRF, slug validation against the deployed catalog, audit, public API.
import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest as middleware } from '../functions/admin/_middleware.ts';
import { onRequestPost as savePlacements } from '../functions/admin/placements.ts';
import { onRequestGet as dashboard } from '../functions/admin/index.ts';
import { onRequestGet as publicPlacements } from '../functions/api/placements.ts';
import { signSession, verifySession, csrfToken } from '../functions/_lib/session.ts';
import { memoryKV, listAudit } from '../functions/_lib/store.ts';
import { PLACEMENTS_KEY, getPlacements, parseSlugList } from '../functions/_lib/placements.ts';

const ORIGIN = 'https://stack-registry-2u7.pages.dev';
const SECRET = 's'.repeat(48);
const CATALOG = { listings: [{ slug: 'playwright-mcp' }, { slug: 'firecrawl-mcp' }, { slug: 'neon-mcp' }, { slug: 'old-one', archived: true }] };
const assets = (body = CATALOG, ok = true) => ({ fetch: async (req) => { assert.equal(new URL(req.url).pathname, '/api/listings.json'); return new Response(JSON.stringify(body), { status: ok ? 200 : 500 }); } });
const envWith = (extra = {}) => ({ KV: memoryKV(), SESSION_SECRET: SECRET, GITHUB_CLIENT_ID: 'Iv1.test', GITHUB_CLIENT_SECRET: 'x', ASSETS: assets(), ...extra });
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };
const form = (o) => new URLSearchParams(o).toString();
async function admin(env, request, handler) {
  const ctx = { request, env, params: {}, data: {} };
  ctx.next = () => handler(ctx);
  return middleware(ctx);
}
async function session() {
  const tok = await signSession(SECRET, { id: 71565493, login: 'rodrix91' });
  return { tok, csrf: await csrfToken(SECRET, await verifySession(SECRET, tok)) };
}
const post = (env, tok, body, headers = { origin: ORIGIN }) => admin(env, new Request(`${ORIGIN}/admin/placements`, { method: 'POST', headers: { ...FORM, cookie: `__Host-sr_admin=${tok}`, ...headers }, body }), savePlacements);

test('parseSlugList: dedupes, keeps order, rejects unknown, archived, malformed and too many', () => {
  const known = new Map(CATALOG.listings.map((l) => [l.slug, l]));
  assert.deepEqual(parseSlugList('firecrawl-mcp, playwright-mcp\nfirecrawl-mcp', known, 5), { ok: true, slugs: ['firecrawl-mcp', 'playwright-mcp'] });
  assert.deepEqual(parseSlugList('  ', known, 5), { ok: true, slugs: [] });
  assert.equal(parseSlugList('nope', known, 5).ok, false);
  assert.equal(parseSlugList('old-one', known, 5).ok, false);
  assert.equal(parseSlugList('<script>', known, 5).ok, false);
  assert.equal(parseSlugList('playwright-mcp firecrawl-mcp', known, 1).ok, false);
});

test('anonymous and cross-site requests cannot change placements', async () => {
  const env = envWith();
  const anon = await admin(env, new Request(`${ORIGIN}/admin/placements`, { method: 'POST', headers: { ...FORM, origin: ORIGIN }, body: form({ featured: 'neon-mcp' }) }), savePlacements);
  assert.equal(anon.status, 401);
  const { tok, csrf } = await session();
  assert.equal((await post(env, tok, form({ _csrf: csrf, featured: 'neon-mcp' }), { origin: 'https://evil.example' })).status, 403);
  assert.equal((await post(env, tok, form({ featured: 'neon-mcp' }))).status, 403, 'missing CSRF token');
  assert.equal(await env.KV.get(PLACEMENTS_KEY), null, 'nothing stored');
});

test('admin saves placements: stored, audited, shown on dashboard and in the public API', async () => {
  const env = envWith();
  const { tok, csrf } = await session();
  const res = await post(env, tok, form({ _csrf: csrf, featured: 'firecrawl-mcp\nplaywright-mcp', pins: 'neon-mcp' }));
  assert.equal(res.status, 303); assert.equal(res.headers.get('location'), '/admin/#placements');
  const p = await getPlacements(env.KV);
  assert.deepEqual([p.featured, p.pins, p.updated_by], [['firecrawl-mcp', 'playwright-mcp'], ['neon-mcp'], 'github:rodrix91']);
  const { rows } = await listAudit(env.KV, 10);
  const a = rows.find((r) => r.action === 'admin.placements');
  assert.deepEqual(JSON.parse(a.detail), { from: { featured: [], pins: [] }, to: { featured: ['firecrawl-mcp', 'playwright-mcp'], pins: ['neon-mcp'] } });
  assert.equal(a.actor, 'github:rodrix91');
  // Saving the same values again is a no-op (no extra audit row).
  await post(env, tok, form({ _csrf: csrf, featured: 'firecrawl-mcp playwright-mcp', pins: 'neon-mcp' }));
  assert.equal((await listAudit(env.KV, 10)).rows.filter((r) => r.action === 'admin.placements').length, 1);
  const dash = await (await admin(env, new Request(`${ORIGIN}/admin/`, { headers: { cookie: `__Host-sr_admin=${tok}` } }), dashboard)).text();
  assert.match(dash, /id="placements"/); assert.match(dash, /action="\/admin\/placements"/); assert.match(dash, /firecrawl-mcp\nplaywright-mcp/);
  const pub = await publicPlacements({ env, request: new Request(`${ORIGIN}/api/placements`), params: {}, data: {} });
  assert.equal(pub.headers.get('cache-control'), 'public, max-age=60');
  assert.deepEqual(await pub.json(), { featured: ['firecrawl-mcp', 'playwright-mcp'], pins: ['neon-mcp'] }, 'public API exposes slugs only');
});

test('invalid slugs or an unavailable catalog are refused without writing', async () => {
  const { tok, csrf } = await session();
  const env = envWith();
  const bad = await post(env, tok, form({ _csrf: csrf, featured: 'not-a-listing' }));
  assert.equal(bad.status, 400); assert.match(await bad.text(), /No listing with slug: not-a-listing/);
  assert.equal((await post(env, tok, form({ _csrf: csrf, pins: 'old-one' }))).status, 400);
  const noCatalog = envWith({ ASSETS: assets(CATALOG, false) });
  assert.equal((await post(noCatalog, tok, form({ _csrf: csrf, featured: 'neon-mcp' }))).status, 503);
  assert.equal(await env.KV.get(PLACEMENTS_KEY), null); assert.equal(await noCatalog.KV.get(PLACEMENTS_KEY), null);
});

test('public API and reader ignore corrupted KV values', async () => {
  const env = envWith();
  await env.KV.put(PLACEMENTS_KEY, JSON.stringify({ featured: ['ok-slug', '<b>x</b>', 7, 'ok-slug'], pins: 'nope' }));
  assert.deepEqual(await getPlacements(env.KV), { featured: ['ok-slug'], pins: [], updated_at: null, updated_by: null });
  const empty = await publicPlacements({ env: { KV: memoryKV() }, request: new Request(`${ORIGIN}/api/placements`), params: {}, data: {} });
  assert.deepEqual(await empty.json(), { featured: [], pins: [] });
});
