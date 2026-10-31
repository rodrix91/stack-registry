// Offline quality gates for metadata published in dist/api/listings.json.
// Keep this independent of Astro and external APIs so it can be unit tested.
import { validateRepository } from './refresh-core.mjs';

function isRealUtcDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const instant = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(instant) && new Date(instant).toISOString().slice(0, 10) === value;
}

export function publishedMetadataProblems(entries) {
  if (!Array.isArray(entries) || entries.length === 0) {
    return ['listing catalog must be a nonempty array'];
  }

  const problems = [];
  const ids = new Set();
  let previousStars = Infinity;
  let previousArchived = false;

  for (const [index, entry] of entries.entries()) {
    const label = 'listing ' + (index + 1);
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      problems.push(label + ' is not an object');
      continue;
    }

    const slug = typeof entry.slug === 'string' ? entry.slug : '(missing slug)';
    const prefix = label + ' (' + slug + ')';
    if (typeof entry.name !== 'string' || !entry.name.trim()) {
      problems.push(prefix + ': missing display name');
    }
    try {
      validateRepository(entry.repo);
    } catch {
      problems.push(prefix + ': invalid GitHub owner/repository');
    }

    const starsValid = Number.isSafeInteger(entry.stars) && entry.stars >= 0;
    if (!starsValid) problems.push(prefix + ': stars must be a nonnegative safe integer');
    if (!isRealUtcDay(entry.pushed)) problems.push(prefix + ': pushed must be a real YYYY-MM-DD UTC date');

    if (typeof entry.rid !== 'string'
      || !/^SR-\d{3,}$/.test(entry.rid)
      || Number(entry.rid.slice(3)) < 1
      || !Number.isSafeInteger(Number(entry.rid.slice(3)))) {
      problems.push(prefix + ': invalid registry ID');
    } else if (ids.has(entry.rid)) {
      problems.push(prefix + ': duplicate registry ID ' + entry.rid);
    } else {
      ids.add(entry.rid);
    }

    // src/lib.ts sorts active listings first, then descending stars within
    // both active and archived groups. Enforce that contract in the final API.
    if (typeof entry.archived === 'boolean') {
      if (entry.archived !== previousArchived) previousStars = Infinity;
      if (!entry.archived && previousArchived) {
        problems.push(prefix + ': active listing follows archived listing');
      }
      if (starsValid && entry.stars > previousStars) {
        problems.push(prefix + ': stars are not descending within archive group');
      }
      if (starsValid) previousStars = entry.stars;
      previousArchived = entry.archived;
    }
  }
  return problems;
}
