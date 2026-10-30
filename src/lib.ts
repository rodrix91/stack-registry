import { getCollection } from 'astro:content';
export const listings = async () => {
  const all = (await getCollection('listings')).map(e => e.data);
  const order = [...all].sort((a, b) => a.name.localeCompare(b.name)).map(l => l.slug);
  return all.map(l => ({ ...l, rid: 'SR-' + String(order.indexOf(l.slug) + 1).padStart(3, '0') })).sort((a, b) => Number(a.archived) - Number(b.archived) || b.stars - a.stars);
};
export type Listing = Awaited<ReturnType<typeof listings>>[number];
