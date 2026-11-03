// Validate the actual live API payload, not just whether it parses as JSON.
// Reuse the exact metadata rules already applied to the generated static site;
// this module never makes network requests and is safe to unit test offline.
import { publishedMetadataProblems } from './published-metadata.mjs';

export function liveCatalogProblems(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return ['live catalog response must be a JSON object'];
  }
  const problems = [];
  // Public API data has a closed, documented envelope. Unexpected top-level
  // fields may expose private build notes or accidental debug exports; the
  // live healthcheck must never report such a response as healthy.
  const allowedFields = new Set(['name', 'generated', 'count', 'license_note', 'listings']);
  if (Object.keys(payload).some((key) => !allowedFields.has(key))) {
    // Do not echo arbitrary field names or values into CI logs.
    problems.push('live catalog has unexpected top-level fields');
  }
  if (typeof payload.name !== 'string' || !payload.name.trim()) {
    problems.push('live catalog has no registry name');
  }
  // The published API includes the UTC build day. A missing, impossible, or
  // future value must not be reported as a healthy generated catalog.
  const generated = payload.generated;
  const day = typeof generated === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(generated);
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
  // A snapshot cannot contain an observation that occurred after its
  // declared UTC generation day. The per-listing validator checks these dates
  // against the present; compare them with the snapshot's own date as well.
  if (Number.isFinite(timestamp)
      && new Date(timestamp).toISOString().slice(0, 10) === generated
      && Array.isArray(payload.listings)) {
    for (const [index, entry] of payload.listings.entries()) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      for (const field of ['pushed', 'verified']) {
        const value = entry[field];
        if (typeof value === 'string'
            && /^\d{4}-\d{2}-\d{2}$/.test(value)
            && value > generated) {
          problems.push('listing ' + (index + 1) + ': ' + field
            + ' date is later than catalog generation');
        }
      }
    }
  }
  // This includes nonempty arrays, archive flags, slugs, unique IDs, HTTPS
  // links, real verification dates and the active/archive ranking contract.
  return [...problems, ...publishedMetadataProblems(payload.listings)];
}
