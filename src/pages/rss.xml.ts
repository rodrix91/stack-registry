import rss from '@astrojs/rss';
import { listings } from '../lib';
import { SITE } from '../config';
export async function GET(ctx: { site: URL }) {
  const l = await listings();
  return rss({ title: SITE.name, description: SITE.description, site: ctx.site, items: l.map(x => ({ title: x.name, link: `/servers/${x.slug}/`, description: x.description, pubDate: new Date(x.verified) })) });
}
