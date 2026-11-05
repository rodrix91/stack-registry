// Stable public listing IDs, sorted by locale-aware display name.
// Keep this independent of Astro so the assignment can be regression tested.
export function withRegistryIds(entries) {
  const bySlug = new Map();
  const alphabetical = [...entries].sort((a, b) => a.name.localeCompare(b.name));

  for (const [index, entry] of alphabetical.entries()) {
    // Preserve Array#indexOf's original first-match behavior for duplicate
    // slugs, which the separate public metadata gate rejects.
    if (!bySlug.has(entry.slug)) {
      bySlug.set(entry.slug, 'SR-' + String(index + 1).padStart(3, '0'));
    }
  }

  // Never mutate caller data or reorder the featured collection.
  return entries.map(entry => ({ ...entry, rid: bySlug.get(entry.slug) }));
}
