import { getCollection } from 'astro:content';
import { withRegistryIds } from './registry-ids.mjs';

export const listings = async () => {
  const all = (await getCollection('listings')).map(e => e.data);
  // Registry IDs depend on alphabetic names, not on the featured/star order.
  // The pure helper retains existing IDs without an O(n²) indexOf lookup.
  return withRegistryIds(all).sort((a, b) =>
    Number(a.archived) - Number(b.archived) || b.stars - a.stars
  );
};
export type Listing = Awaited<ReturnType<typeof listings>>[number];
