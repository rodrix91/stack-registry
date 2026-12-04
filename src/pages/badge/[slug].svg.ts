// "Listed on Stack Registry" README badge, one static SVG per listing (no JS, no tracking).
// Makers embed it in their README; it links back to the listing page.
import { listings } from '../../lib';

export async function getStaticPaths() {
  const all = await listings();
  return all.map((l) => ({ params: { slug: l.slug }, props: { verified: l.verified, name: l.name } }));
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
// Approximate Verdana 11px advance widths, like shields.io-style badges.
const width = (s: string) => Math.round([...s].reduce((w, c) => w + (/[il.:|' ]/.test(c) ? 3.6 : /[mwMW]/.test(c) ? 9.6 : /[A-Z]/.test(c) ? 7.6 : /[0-9]/.test(c) ? 7.0 : 6.6), 0)) + 14;

function badgeSvg(verified: string, name: string) {
  const left = 'Stack Registry';
  const right = `listed · checked ${verified}`;
  const lw = width(left);
  const rw = width(right);
  const w = lw + rw;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="20" role="img" aria-label="${esc(`${left}: ${right}`)}"><title>${esc(`${name} is listed on Stack Registry (checked ${verified})`)}</title><linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient><clipPath id="r"><rect width="${w}" height="20" rx="3" fill="#fff"/></clipPath><g clip-path="url(#r)"><rect width="${lw}" height="20" fill="#0d1238"/><rect x="${lw}" width="${rw}" height="20" fill="#2b2bd9"/><rect width="${w}" height="20" fill="url(#s)"/></g><g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11"><text x="${lw / 2}" y="14">${esc(left)}</text><text x="${lw + rw / 2}" y="14">${esc(right)}</text></g></svg>`;
}

export async function GET({ props }: { props: { verified: string; name: string } }) {
  return new Response(badgeSvg(props.verified, props.name), { headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' } });
}
