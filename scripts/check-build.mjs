#!/usr/bin/env node
// Validate generated artifacts without calling a live website or external APIs.
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { publishedMetadataProblems } from './published-metadata.mjs';
import { liveCatalogProblems } from './live-catalog.mjs';
import { homepageCatalogSummary } from '../src/homepage-catalog.mjs';

const root = 'dist';
const failures = [];
const check = (condition, message) => {
  console.log(`${condition ? 'PASS' : 'FAIL'} ${message}`);
  if (!condition) failures.push(message);
};
const output = (path) => join(root, path);
// Reject linked or non-regular output: existsSync() would follow files
// outside dist and could mistakenly certify an external catalog as published.
function safeGeneratedFile(relativePath) {
  if (typeof relativePath !== 'string' || relativePath.includes('\\')) return false;
  const parts = relativePath.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) return false;
  try {
    const directory = lstatSync(root);
    if (!directory.isDirectory() || directory.isSymbolicLink()) return false;
    let path = root;
    for (const [index, part] of parts.entries()) {
      path = join(path, part);
      const details = lstatSync(path);
      if (details.isSymbolicLink()) return false;
      if (index < parts.length - 1) {
        if (!details.isDirectory()) return false;
      } else if (!details.isFile() || details.nlink !== 1) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}
const required = [
  'index.html',
  'directory/index.html',
  'llms.txt',
  'llms-full.txt',
  'api/listings.json',
  'rss.xml',
  'robots.txt',
  'sitemap-index.xml',
  '_headers',
];

for (const path of required) check(safeGeneratedFile(path), `generated ${path}`);

if (safeGeneratedFile('index.html')) {
  const home = readFileSync(output('index.html'), 'utf8');
  check(/<html\b/i.test(home) && /<title\b/i.test(home), 'homepage has HTML and a title');
}

if (safeGeneratedFile('api/listings.json')) {
  try {
    const data = JSON.parse(readFileSync(output('api/listings.json'), 'utf8'));
    // Apply the same integrity rules to generated artifacts that the live
    // healthcheck applies after deployment. CI must reject malformed roots,
    // unexpected fields and impossible provenance before they are published.
    const envelopeProblems = liveCatalogProblems(data);
    check(
      envelopeProblems.length === 0,
      envelopeProblems.length
        ? 'listings API envelope and chronology invalid (' + envelopeProblems.length + ' problems)'
        : 'listings API envelope and chronology valid',
    );
    const entries = data && typeof data === 'object' && !Array.isArray(data)
      ? data.listings : undefined;
    check(Array.isArray(entries) && entries.length > 0, 'listings API has entries');
    if (Array.isArray(entries)) {
      check(data.count === entries.length, 'listings API count matches array length');
      const metadataProblems = publishedMetadataProblems(entries);
      check(
        metadataProblems.length === 0,
        metadataProblems.length
          ? 'listing metadata problems (' + metadataProblems.length + '): ' + metadataProblems.slice(0, 5).join('; ')
          : 'listing dates, star counts, repository IDs and ranking are valid',
      );
      // Cross-check the generated homepage against the exact published API.
      // A stale hard-coded date or a missing sample must fail the build.
      if (safeGeneratedFile('index.html')) {
        const home = readFileSync(output('index.html'), 'utf8');
        const summary = homepageCatalogSummary(entries);
        check(
          home.includes('data-latest-verified="' + (summary.latestVerified ?? 'none') + '"'),
          'homepage source-verification date matches published catalog',
        );
        if (summary.sample) {
          check(
            home.includes('href="/servers/' + summary.sample.slug + '/"'),
            'homepage sample points to a real active listing with a usable config',
          );
          check(home.includes('Source-documented config'), 'homepage describes the sample honestly');
        }
      }
      const slugs = entries.map((entry) => entry.slug);
      check(slugs.every((slug) => typeof slug === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)), 'listing slugs are URL-safe');
      check(new Set(slugs).size === slugs.length, 'listing slugs are unique');
      check(entries.every((entry) => typeof entry.archived === 'boolean'), 'all API listings expose explicit archive status');
      const firstArchived = entries.findIndex((entry) => entry.archived);
      check(firstArchived === -1 || entries.slice(firstArchived).every((entry) => entry.archived), 'archived listings sort after all active listings');
      for (const slug of slugs.filter((x) => typeof x === 'string')) {
        check(safeGeneratedFile(`servers/${slug}/index.html`), `listing page generated: ${slug}`);
      }
    }
  } catch (error) {
    check(false, `listings API is parseable JSON: ${error.message}`);
  }
}

if (safeGeneratedFile('llms.txt')) {
  const llms = readFileSync(output('llms.txt'), 'utf8');
  check(llms.startsWith('# ') && llms.includes('/api/listings.json'), 'LLM index names the directory API');
}
if (safeGeneratedFile('sitemap-index.xml')) {
  check(/<sitemapindex\b/.test(readFileSync(output('sitemap-index.xml'), 'utf8')), 'sitemap index contains sitemapindex XML');
}
if (safeGeneratedFile('robots.txt')) {
  check(readFileSync(output('robots.txt'), 'utf8').includes('/sitemap-index.xml'), 'robots.txt advertises the sitemap');
}
if (safeGeneratedFile('rss.xml')) {
  check(/<rss\b/.test(readFileSync(output('rss.xml'), 'utf8')), 'RSS feed contains an rss element');
}

console.log(`\n${failures.length ? `${failures.length} verification(s) failed` : 'All static build checks passed'}`);
if (failures.length) process.exitCode = 1;
