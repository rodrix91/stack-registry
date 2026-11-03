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
  // The published API includes the UTC build day. A missing, impossible, or
  // future value must not be reported as a healthy generated catalog.
  const generated = payload.generated;
  const day = typeof generated === 'string'
    && /^\\d{4}-\\d{2}-\\d{2}$/.test(generated);
  const timestamp = day ? Date.parse(generated + 'T00:00:00Z') : NaN;
  if (!Number.isFinite(timestamp)
      || new Date(timestamp).toISOString().slice(0, 10) !== generated
      || generated > new Date().toISOString().slice(0, 10)) {
    problems.push('live catalog generated must be a real, non-future YYYY-MM-DD UTC date');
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
