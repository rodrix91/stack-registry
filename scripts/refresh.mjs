// Refresh listing metadata from GitHub. No writes occur if a request/validation fails.
// Usage: npm run refresh [-- --dry-run] (optional GITHUB_TOKEN for rate limits).
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { updatedListing, validateRepository } from './refresh-core.mjs';
import { commitListingChanges } from './refresh-write.mjs';

const args = process.argv.slice(2);
if (args.some((arg) => arg !== '--dry-run')) {
  console.error('Usage: npm run refresh [-- --dry-run]');
  process.exit(2);
}
const dryRun = args.includes('--dry-run');
const directory = 'src/content/listings';
const headers = { 'User-Agent': 'stack-registry-refresh', Accept: 'application/vnd.github+json' };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

// Listing filenames and parse diagnostics can contain untrusted data. Keep
// filenames recognizable, but prevent control/bidi spoofing and log flooding.
function safeListingLabel(name) {
  const source = String(name);
  const prefix = source.slice(0, 100);
  const escaped = JSON.stringify(prefix).replace(
    /[\u00ad\u034f\u061c\u180e\u200b\u200e\u200f\u202a-\u202e\u2028\u2029\u2060-\u206f\ufeff]/gu,
    (character) => '\\u' + character.codePointAt(0).toString(16).padStart(4, '0').toUpperCase(),
  );
  const bounded = escaped.length > 180 ? escaped.slice(0, 177) + '...' : escaped;
  return bounded + (source.length > 100 ? ' [truncated]' : '');
}

// Preserve actionable, fixed validation reasons without dumping input data,
// URL tokens or JSON parser excerpts into GitHub Actions logs.
const SAFE_REASONS = new Set([
  'listing path is not a regular file',
  'listing path has multiple hard links',
  'listing repo must be a GitHub owner/repository pair',
  'listing must be a JSON object',
  'GitHub response is not an object',
  'GitHub response is missing a valid archived flag',
  'GitHub response has an invalid star count',
  'GitHub response has no valid pushed_at timestamp',
  'GitHub response has a future pushed_at timestamp',
  'invalid listing JSON',
]);
function safeRefreshReason(error) {
  const message = error?.message;
  if (SAFE_REASONS.has(message) || /^GitHub API HTTP [1-5][0-9]{2}$/.test(message || '')) {
    return message;
  }
  return 'listing could not be refreshed; inspect input and network configuration';
}

const changes = [];
const failures = [];
let files = [];
try {
  // Every directory component must be real, not a symlink or junction.
  // Checking only the final JSON files would still traverse a linked parent
  // and could read or overwrite listings outside this checkout.
  for (const component of ['src', dirname(directory), directory]) {
    const info = lstatSync(component);
    if (!info.isDirectory() || info.isSymbolicLink()) {
      throw new Error('linked or non-directory catalog path');
    }
  }
  files = readdirSync(directory).filter((file) => file.endsWith('.json')).sort();
  // An empty or partial checkout must not report a successful zero-item refresh.
  if (!files.length) failures.push('listing catalog contains no .json files');
} catch {
  // A missing, unreadable, or linked catalog must fail before any HTTP calls
  // or writes, rather than unexpectedly crashing or following external paths.
  failures.push('listing catalog directory is missing, unreadable or linked');
}
for (const filename of files) {
  const filePath = join(directory, filename);
  try {
    // A .json directory entry can be a symlink to a file outside the
    // catalog. Refuse it before opening or parsing any external contents.
    const details = lstatSync(filePath);
    if (!details.isFile()) {
      throw new Error('listing path is not a regular file');
    }
    // A hardlink inside the catalog can read a private file outside it.
    // Unlike symlinks, hardlinks pass realpath/path-containment checks.
    if (details.nlink !== 1) {
      throw new Error('listing path has multiple hard links');
    }
    let listing;
    try {
      listing = JSON.parse(readFileSync(filePath, 'utf8'));
    } catch (error) {
      if (error instanceof SyntaxError) throw new Error('invalid listing JSON');
      throw error;
    }
    const repository = validateRepository(listing.repo);
    const response = await fetch(`https://api.github.com/repos/${repository}`, {
      headers, signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`GitHub API HTTP ${response.status}`);
    const next = updatedListing(listing, await response.json());
    if (next.archived && !listing.archived) console.log(`${safeListingLabel(filename)}: archived upstream -> archived: true`);
    if (JSON.stringify(listing) !== JSON.stringify(next)) {
      changes.push({ filePath, content: JSON.stringify(next, null, 1) });
    }
  } catch (error) {
    failures.push(`${safeListingLabel(filename)}: ${safeRefreshReason(error)}`);
  }
}

if (failures.length) {
  console.error(`No files changed. ${failures.length} listing(s) need attention:\n${failures.join('\n')}`);
  process.exitCode = 1;
} else if (dryRun) {
  console.log(`Dry run: ${changes.length} of ${files.length} listing(s) would change. No files written.`);
  for (const change of changes) console.log(`  ${safeListingLabel(change.filePath)}`);
} else {
  try {
    const written = commitListingChanges(changes);
    console.log(`Updated ${written} of ${files.length} listings.`);
  } catch (error) {
    // Filesystem errors include raw paths and may contain terminal controls,
    // bidi overrides or secrets placed in attacker-controlled filenames.
    // Keep actionable fixed categories, never raw OS exception messages.
    const known = new Set([
      'duplicate listing destination',
      'listing destination is not a regular file',
      'listing destination has multiple hard links',
    ]);
    let reason = 'inspect local filesystem and staging/backup files';
    if (error instanceof AggregateError) {
      reason = 'rollback/cleanup was incomplete; inspect .bak-* files before retrying';
    } else if (error?.code === 'EEXIST') {
      reason = 'a catalog staging or backup file already exists';
    } else if (error?.code === 'EACCES' || error?.code === 'EPERM') {
      reason = 'catalog filesystem access denied';
    } else if (known.has(error?.message)) {
      reason = error.message;
    }
    console.error(`Could not commit listing updates: ${reason}`);
    process.exitCode = 1;
  }
}
