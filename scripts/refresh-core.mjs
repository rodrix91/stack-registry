// Pure helpers shared by the metadata refresher and its offline tests.
export function validateRepository(repository) {
  if (typeof repository !== 'string' || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository) || repository.split('/').some((part) => part === '.' || part === '..')) {
    throw new Error('listing repo must be a GitHub owner/repository pair');
  }
  return repository;
}

export function updatedListing(listing, metadata) {
  if (!listing || typeof listing !== 'object' || Array.isArray(listing)) {
    throw new Error('listing must be a JSON object');
  }
  validateRepository(listing.repo);
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    throw new Error('GitHub response is not an object');
  }
  // The GitHub repository API always includes a boolean archived flag. Missing
  // data must fail closed rather than reclassifying an archived listing as active.
  if (typeof metadata.archived !== 'boolean') {
    throw new Error('GitHub response is missing a valid archived flag');
  }
  // Archived upstream repos stay listed but are flagged (badge + excluded from picks/ranking).
  // The field is only written when true, or to clear a previously set flag.
  const archived = metadata.archived;
  if (!Number.isSafeInteger(metadata.stargazers_count) || metadata.stargazers_count < 0) {
    throw new Error('GitHub response has an invalid star count');
  }
  const pushedAt = metadata.pushed_at;
  // GitHub's pushed_at is a UTC ISO timestamp. Date.parse alone normalizes
  // impossible dates (for example 30 February) instead of rejecting them.
  // Require GitHub's UTC shape, a valid instant and an unchanged calendar day.
  const utcTimestamp = typeof pushedAt === 'string'
    && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(pushedAt);
  const parsed = utcTimestamp ? Date.parse(pushedAt) : NaN;
  if (!Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== pushedAt.slice(0, 10)) {
    throw new Error('GitHub response has no valid pushed_at timestamp');
  }
  // Upstream activity cannot have occurred on a future UTC calendar day.
  // Never stamp the public catalog with a misleading future push date.
  if (pushedAt.slice(0, 10) > new Date().toISOString().slice(0, 10)) {
    throw new Error('GitHub response has a future pushed_at date');
  }
  const upstreamDescription = typeof metadata.description === 'string' ? metadata.description : '';
  const spdx = metadata.license?.spdx_id;
  const license = typeof spdx === 'string' && spdx.trim() ? spdx : 'NOASSERTION';
  return {
    ...listing,
    stars: metadata.stargazers_count,
    pushed: pushedAt.slice(0, 10),
    license,
    description: listing.description || upstreamDescription,
    ...(archived || 'archived' in listing ? { archived } : {}),
  };
}
