import { listings } from '../../lib';
import { SITE } from '../../config';
export async function GET() {
  const l = (await listings()).map(x => ({ ...x, url: `${SITE.url}/servers/${x.slug}/` }));
  return new Response(JSON.stringify({ name: SITE.name, generated: new Date().toISOString().slice(0, 10), count: l.length, license_note: 'Listing metadata; each project has its own license.', listings: l }, null, 1), { headers: { 'Content-Type': 'application/json' } });
}
