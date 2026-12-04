import { listings } from '../../lib';
import { SITE } from '../../config';
import { CATEGORIES } from '../../data/taxonomy';
import { listingMarkdown } from '../../listing-markdown.mjs';
export async function getStaticPaths() { return (await listings()).map((l) => ({ params: { slug: l.slug }, props: { l } })); }
export function GET({ props }) {
  return new Response(listingMarkdown(props.l, SITE.url, CATEGORIES[props.l.category]?.name), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
}
