import { getCollection } from 'astro:content';
export const listings = async () => (await getCollection('listings')).map(e => e.data).sort((a, b) => b.stars - a.stars);
