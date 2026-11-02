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
  // Verification is a human-facing evidence claim. A valid calendar date
  // in the future cannot represent an already performed source review.
  const todayUtc = new Date().toISOString().slice(0, 10);
  const ids = new Set();
  const slugs = new Set();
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
    // The slug is part of both the public API and the per-listing URL. Reject
    // invalid or duplicate identities here, not only in the build wrapper.
    if (typeof entry.slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.slug)) {
      problems.push(prefix + ': slug must be a URL-safe lowercase identifier');
    } else if (slugs.has(entry.slug)) {
      problems.push(prefix + ': duplicate listing slug ' + entry.slug);
    } else {
      slugs.add(entry.slug);
    }
    if (typeof entry.archived !== 'boolean') {
      problems.push(prefix + ': archived must be a boolean');
    }
    if (typeof entry.name !== 'string' || !entry.name.trim()) {
      problems.push(prefix + ': missing display name');
    }
    try {
      validateRepository(entry.repo);
    } catch {
      problems.push(prefix + ': invalid GitHub owner/repository');
    }

    // Outbound homepage/readme links must use HTTPS and must not contain
    // embedded userinfo. A URL with a username or password would disclose
    // credentials through the public catalog or mislead users about its host.
    for (const field of ['homepage', 'readme']) {
      const value = entry[field];
      if (value === undefined || value === null || value === '') continue;
      let ok = false;
      try {
        if (typeof value === 'string') {
          const link = new URL(value);
          // WHATWG URL parsing repairs "https:example.org" and strips
          // embedded tabs/newlines. Reject malformed source links instead of
          // publishing a normalized destination the author did not provide.
          // Require a real, nonempty authority immediately after '//'.
          // A third slash or backslash would otherwise be repaired by URL().
          const authority = /^https:\/\/([^/?#\\]+)/i.exec(value)?.[1];
          ok = Boolean(authority)
            && !authority.includes('@')
            && !/[\x00-\x20\x7f\\]/.test(value)
            && link.protocol === 'https:'
            && !link.username && !link.password;
        }
      } catch {}
      if (!ok) problems.push(prefix + ': ' + field + ' must be an https URL without credentials');
    }

    const starsValid = Number.isSafeInteger(entry.stars) && entry.stars >= 0;
    if (!starsValid) problems.push(prefix + ': stars must be a nonnegative safe integer');
    if (!isRealUtcDay(entry.pushed) || entry.pushed > todayUtc) {
      problems.push(prefix + ': pushed must be a real YYYY-MM-DD UTC date and not in the future');
    }
    if (!isRealUtcDay(entry.verified) || entry.verified > todayUtc) {
      problems.push(prefix + ': verified must be a real, non-future YYYY-MM-DD UTC date');
    }

    const numericId = typeof entry.rid === 'string' ? Number(entry.rid.slice(3)) : NaN;
    if (typeof entry.rid !== 'string'
      || !/^SR-\d{3,}$/.test(entry.rid)
      || !Number.isSafeInteger(numericId)
      || numericId < 1
      || entry.rid !== 'SR-' + String(numericId).padStart(3, '0')) {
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
