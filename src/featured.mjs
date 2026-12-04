// Paid placement helpers (pure, tested in scripts/featured.test.mjs).
// Paid entries are always returned with an explicit `stamp` so the UI can label them.

/** Category page order: pinned (paid "Featured listing") entries first, in config order, then the rest unchanged. */
export function pinnedOrder(items, pins = []) {
  const bySlug = new Map(items.map((l) => [l.slug, l]));
  const seen = new Set();
  const pinned = [];
  for (const slug of pins) {
    const l = bySlug.get(slug);
    if (l && !l.archived && !seen.has(slug)) { pinned.push(l); seen.add(slug); }
  }
  return { pinned, rest: items.filter((l) => !seen.has(l.slug)) };
}

/** Homepage rail: paid featured entries first (stamp "Featured"), then editor's picks (stamp "Pick"); no duplicates. */
export function homepageRail(all, featured = [], picks = []) {
  const bySlug = new Map(all.map((l) => [l.slug, l]));
  const out = [];
  const seen = new Set();
  const add = (slug, stamp) => {
    const l = bySlug.get(slug);
    if (l && !l.archived && !seen.has(slug)) { out.push({ l, stamp }); seen.add(slug); }
  };
  featured.forEach((s) => add(s, 'Featured'));
  picks.forEach((s) => add(s, 'Pick'));
  return out;
}
