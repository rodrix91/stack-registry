// Refresh listing metadata from GitHub. No writes occur if a request/validation fails.
// Usage: npm run refresh [-- --dry-run] (optional GITHUB_TOKEN for rate limits).
import { readdirSync, readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { updatedListing, validateRepository } from './refresh-core.mjs';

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
for (const filename of files) {
  const filePath = join(directory, filename);
  try {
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
  let written = 0;
  for (const { filePath, content } of changes) {
    const temporary = `${filePath}.tmp-${process.pid}`;
    try {
      writeFileSync(temporary, content, { flag: 'wx' });
      renameSync(temporary, filePath);
      written++;
    } catch (error) {
      try { unlinkSync(temporary); } catch { /* file may have been renamed */ }
      console.error(`Could not write ${filePath}: ${error.message}`);
      process.exitCode = 1;
      break;
    }
  }
  console.log(`Updated ${written} of ${files.length} listings.`);
}
