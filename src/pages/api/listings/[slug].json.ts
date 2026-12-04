import { listings } from '../../../lib';
import { SITE } from '../../../config';
import { listingJson } from '../../../listing-markdown.mjs';
export async function getStaticPaths() { return (await listings()).map((l) => ({ params: { slug: l.slug }, props: { l } })); }
export function GET({ props }) {
  return new Response(JSON.stringify(listingJson(props.l, SITE.url), null, 1), { headers: { 'Content-Type': 'application/json' } });
}
