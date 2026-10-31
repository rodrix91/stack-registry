// Validate the actual live API payload, not just whether it parses as JSON.
// Reuse the exact metadata rules already applied to the generated static site;
// this module never makes network requests and is safe to unit test offline.
import { publishedMetadataProblems } from './published-metadata.mjs';

export function liveCatalogProblems(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return ['live catalog response must be a JSON object'];
  }
  const problems = [];
  if (typeof payload.name !== 'string' || !payload.name.trim()) {
    problems.push('live catalog has no registry name');
  }
  if (!Number.isSafeInteger(payload.count) || payload.count < 1) {
    problems.push('live catalog count must be a positive safe integer');
  }
  if (Array.isArray(payload.listings) && payload.count !== payload.listings.length) {
    problems.push('live catalog count does not match listings length');
  }
  // This includes nonempty arrays, archive flags, slugs, unique IDs, HTTPS
  // links, real verification dates and the active/archive ranking contract.
  return [...problems, ...publishedMetadataProblems(payload.listings)];
}
