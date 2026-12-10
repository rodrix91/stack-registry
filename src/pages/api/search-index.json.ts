// Compact index for the command palette and the compare view (one static file, ~25 KB, CDN-cached).
import { listings } from '../../lib';
import { CATEGORIES, AUTH } from '../../data/taxonomy';
import { SITE_PAGES } from '../../data/site-pages';
export async function GET() {
  const all = await listings();
  const l = all.map((x) => ({
    s: x.slug, n: x.name, r: x.rid, c: x.category, k: x.kind, a: x.auth, st: x.stars, v: x.verified, p: x.pushed,
    li: x.license, ar: x.archived || undefined, repo: x.repo, tg: x.tags.slice(0, 6), d: x.description.length > 160 ? x.description.slice(0, x.description.lastIndexOf(' ', 157)) + '…' : x.description,
    cl: x.configs.map((c) => c.client),
  }));
  const cats = Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [k, v.name]));
  return new Response(JSON.stringify({ v: 1, cats, auth: AUTH, pages: SITE_PAGES, l }), { headers: { 'Content-Type': 'application/json' } });
}
