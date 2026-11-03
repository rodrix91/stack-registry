// Refresh listing metadata from GitHub. No writes occur if a request/validation fails.
// Usage: npm run refresh [-- --dry-run] (optional GITHUB_TOKEN for rate limits).
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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

const changes = [];
const failures = [];
const files = readdirSync(directory).filter((file) => file.endsWith('.json')).sort();
// An empty or partial checkout must not report a successful zero-item refresh.
// There is no repository metadata to verify when the catalog has no listings.
if (!files.length) failures.push('listing catalog contains no .json files');
for (const filename of files) {
  const filePath = join(directory, filename);
  try {
    // A .json directory entry can be a symlink to a file outside the
    // catalog. Refuse it before opening or parsing any external contents.
    if (!lstatSync(filePath).isFile()) {
      throw new Error('listing path is not a regular file');
    }
    const listing = JSON.parse(readFileSync(filePath, 'utf8'));
    const repository = validateRepository(listing.repo);
    const response = await fetch(`https://api.github.com/repos/${repository}`, {
      headers, signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`GitHub API HTTP ${response.status}`);
    const next = updatedListing(listing, await response.json());
    if (next.archived && !listing.archived) console.log(`${filename}: archived upstream -> archived: true`);
    if (JSON.stringify(listing) !== JSON.stringify(next)) {
      changes.push({ filePath, content: JSON.stringify(next, null, 1) });
    }
  } catch (error) {
    failures.push(`${filename}: ${error.message}`);
  }
}

if (failures.length) {
  console.error(`No files changed. ${failures.length} listing(s) need attention:\n${failures.join('\n')}`);
  process.exitCode = 1;
} else if (dryRun) {
  console.log(`Dry run: ${changes.length} of ${files.length} listing(s) would change. No files written.`);
  for (const change of changes) console.log(`  ${change.filePath}`);
} else {
  try {
    const written = commitListingChanges(changes);
    console.log(`Updated ${written} of ${files.length} listings.`);
  } catch (error) {
    console.error(`Could not commit listing updates: ${error.message}`);
    process.exitCode = 1;
  }
}
