// Derive homepage evidence from the actual catalog, not a hard-coded date or
// an assumed listing/config index. Dependency-free for offline build checks.
function validUtcDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const instant = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(instant) && new Date(instant).toISOString().slice(0, 10) === value;
}

function usableCode(entry) {
  if (!Array.isArray(entry?.configs)) return null;
  // Keep the existing second (Claude Code) example when present, but fall
  // back to the first usable snippet instead of rendering an empty preview.
  const ordered = [...entry.configs.slice(1), ...entry.configs.slice(0, 1)];
  return ordered.find((config) => typeof config?.code === 'string' && config.code.trim())?.code ?? null;
}

export function homepageCatalogSummary(entries, preferredSlug = 'playwright-mcp') {
  if (!Array.isArray(entries)) throw new TypeError('Homepage catalog must be an array');

  // A malformed or future verification date is not evidence of a completed
  // review, even if an upstream gate has not yet rejected that catalog.
  const todayUtc = new Date().toISOString().slice(0, 10);
  const dates = entries.map((entry) => entry?.verified)
    .filter((date) => validUtcDay(date) && date <= todayUtc);
  const latestVerified = dates.length ? dates.reduce((latest, day) => day > latest ? day : latest) : null;

  const eligible = entries.filter((entry) =>
    entry && !entry.archived && typeof entry.slug === 'string'
    && typeof entry.name === 'string' && usableCode(entry) !== null);
  const sample = eligible.find((entry) => entry.slug === preferredSlug) ?? eligible[0] ?? null;

  return { latestVerified, sample, sampleCode: sample ? usableCode(sample) : null };
}
