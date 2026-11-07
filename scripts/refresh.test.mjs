import test from 'node:test';
import assert from 'node:assert/strict';
import { linkSync, lstatSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { updatedListing, validateRepository } from './refresh-core.mjs';

const listing = { repo: 'acme/one', slug: 'one', stars: 1, pushed: '2026-01-01', license: 'MIT', description: 'Curated summary' };
const metadata = { stargazers_count: 9, pushed_at: '2026-10-29T12:30:00Z', license: { spdx_id: 'Apache-2.0' }, description: 'Upstream summary', archived: false };

test('archived upstream repos are flagged, not rejected', () => {
  assert.equal(updatedListing(listing, { ...metadata, archived: true }).archived, true);
  assert.equal(updatedListing({ ...listing, archived: true }, metadata).archived, false);
  assert.equal('archived' in updatedListing(listing, metadata), false);
});

test('validated metadata updates only expected fields', () => {
  assert.equal(validateRepository(listing.repo), 'acme/one');
  assert.deepEqual(updatedListing(listing, metadata), { ...listing, stars: 9, pushed: '2026-10-29', license: 'Apache-2.0' });
  assert.equal(updatedListing({ ...listing, description: '' }, { ...metadata, license: null }).description, 'Upstream summary');
  assert.equal(updatedListing(listing, { ...metadata, license: null }).license, 'NOASSERTION');
});

test('GitHub pushed_at must be a real UTC calendar timestamp', () => {
  const valid = [
    '2024-02-29T23:59:59Z',
    '2026-10-29T12:30:00Z',
    '2026-10-29T12:30:00.123Z',
  ];
  for (const pushed_at of valid) {
    assert.equal(updatedListing(listing, { ...metadata, pushed_at }).pushed, pushed_at.slice(0, 10));
  }

  const invalid = [
    '2026-02-29T12:30:00Z', // non-leap February
    '2026-02-30T12:30:00Z', // Date.parse rolls this into March
    '2026-04-31T12:30:00Z', // April has only 30 days
    '2024-02-30T12:30:00Z',
    '2026-10-29T24:00:00Z', // rolls into next day
    '2026-10-29T12:30:00',  // implicit local timezone
    '2026-10-29T12:30:00+02:00',
    '2026-10-29',
    '2026-13-01T12:30:00Z',
  ];
  for (const pushed_at of invalid) {
    assert.throws(
      () => updatedListing(listing, { ...metadata, pushed_at }),
      /valid pushed_at timestamp/,
      pushed_at,
    );
  }
});

test('upstream future timestamps are not accepted as current activity', () => {
  const future = '2999-01-01T00:00:00Z';
  assert.throws(
    () => updatedListing(listing, { ...metadata, pushed_at: future }),
    /future pushed_at timestamp/,
  );
  assert.equal(updatedListing(listing, metadata).pushed, '2026-10-29');
});

test('same-day future pushes are rejected, while the current instant is valid', (t) => {
  // Control the clock so the UTC day stays the same on every test runner,
  // including tests executed near local midnight in any time zone.
  t.mock.method(Date, 'now', () => Date.parse('2026-10-29T12:30:00Z'));
  for (const pushed_at of [
    '2026-10-29T12:30:01Z',
    '2026-10-29T12:30:00.001Z',
    '2026-10-29T23:59:59Z',
  ]) {
    assert.throws(
      () => updatedListing(listing, { ...metadata, pushed_at }),
      /future pushed_at timestamp/,
      pushed_at,
    );
  }
  assert.equal(updatedListing(listing, metadata).pushed, '2026-10-29');
  assert.equal(
    updatedListing(listing, { ...metadata, pushed_at: '2026-10-29T12:29:59Z' }).pushed,
    '2026-10-29',
  );
});

test('invalid repository paths and incomplete API metadata fail safely', () => {
  for (const repo of ['', '../token', 'acme/one/extra', 'https://example.test/foo', 123]) {
    assert.throws(() => validateRepository(repo), /GitHub owner\/repository/);
  }
  for (const invalid of [
    { ...metadata, archived: 'yes' },
    { ...metadata, archived: undefined },
    { ...metadata, archived: null },
    { ...metadata, stargazers_count: -1 },
    { ...metadata, stargazers_count: '9' },
    { ...metadata, pushed_at: null },
    { ...metadata, pushed_at: 'yesterday' },
    null,
  ]) assert.throws(() => updatedListing(listing, invalid));
});

const refresh = fileURLToPath(new URL('./refresh.mjs', import.meta.url));
const updated = { stargazers_count: 11, pushed_at: '2026-10-30T11:00:00Z', license: { spdx_id: 'MIT' }, description: 'Latest', archived: false };

function fixture(routes) {
  const cwd = mkdtempSync(join(tmpdir(), 'stack-registry-test-'));
  const listingsDir = join(cwd, 'src/content/listings');
  mkdirSync(listingsDir, { recursive: true });
  for (const repo of ['acme/one', 'acme/two']) {
    const name = repo.split('/')[1];
    writeFileSync(join(listingsDir, `${name}.json`), JSON.stringify({ ...listing, repo, slug: name }));
  }
  const preloader = join(cwd, 'fake-api.mjs');
  writeFileSync(preloader, `const routes = ${JSON.stringify(routes)};\n` +
    `globalThis.fetch = async (url) => {\n` +
    `  const prefix = 'https://api.github.com/repos/';\n` +
    `  if (!String(url).startsWith(prefix)) throw Error('Unexpected external URL');\n` +
    `  const response = routes[String(url).slice(prefix.length)];\n` +
    `  if (!response) throw Error('Unmocked repository');\n` +
    `  const status = response.status ?? 200;\n` +
    `  return { ok: status >= 200 && status < 300, status, json: async () => response.data };\n` +
    `};\n`);
  const file = (name) => join(listingsDir, `${name}.json`);
  const run = (...args) => spawnSync(process.execPath, ['--import', preloader, refresh, ...args], {
    cwd, encoding: 'utf8', timeout: 15000, env: { ...process.env, GITHUB_TOKEN: '' },
  });
  return { cwd, file, run, cleanup: () => rmSync(cwd, { recursive: true, force: true }) };
}

test('empty listing directory fails closed in refresh and dry-run modes', () => {
  for (const args of [[], ['--dry-run']]) {
    const f = fixture({ 'acme/one': { data: updated }, 'acme/two': { data: updated } });
    try {
      unlinkSync(f.file('one'));
      unlinkSync(f.file('two'));
      const result = f.run(...args);
      assert.equal(result.status, 1, result.stdout + result.stderr);
      assert.match(result.stderr, /No files changed/);
      assert.match(result.stderr, /listing catalog contains no \.json files/);
      assert.doesNotMatch(result.stdout, /Updated 0 of 0|Dry run: 0 of 0/);
      assert.equal(readdirSync(join(f.cwd, 'src/content/listings')).length, 0);
    } finally { f.cleanup(); }
  }
});

test('dry run previews updates without writing any listing', () => {
  const f = fixture({ 'acme/one': { data: updated }, 'acme/two': { data: updated } });
  try {
    const before = readFileSync(f.file('one'), 'utf8');
    const result = f.run('--dry-run');
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Dry run: 2 of 2/);
    assert.equal(readFileSync(f.file('one'), 'utf8'), before);
  } finally { f.cleanup(); }
});

test('HTTP failure prevents all writes even when earlier metadata was valid', () => {
  const f = fixture({ 'acme/one': { data: updated }, 'acme/two': { status: 429 } });
  try {
    const before = readFileSync(f.file('one'), 'utf8');
    const result = f.run();
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, /No files changed/);
    assert.equal(readFileSync(f.file('one'), 'utf8'), before);
  } finally { f.cleanup(); }
});

test('validated refresh writes both listing files', () => {
  const f = fixture({ 'acme/one': { data: updated }, 'acme/two': { data: updated } });
  try {
    const result = f.run();
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Updated 2 of 2/);
    for (const name of ['one', 'two']) {
      const data = JSON.parse(readFileSync(f.file(name), 'utf8'));
      assert.equal(data.stars, 11);
      assert.equal(data.pushed, '2026-10-30');
      assert.equal(data.description, 'Curated summary');
    }
  } finally { f.cleanup(); }
});

test('invalid JSON API data prevents all writes', () => {
  const f = fixture({ 'acme/one': { data: updated }, 'acme/two': { data: { stargazers_count: 'unknown', archived: false } } });
  try {
    const before = readFileSync(f.file('one'), 'utf8');
    const result = f.run();
    assert.equal(result.status, 1);
    assert.match(result.stderr, /invalid star count/);
    assert.equal(readFileSync(f.file('one'), 'utf8'), before);
  } finally { f.cleanup(); }
});

test('impossible pushed_at date fails closed without writing earlier rows', () => {
  const f = fixture({
    'acme/one': { data: updated },
    'acme/two': { data: { ...updated, pushed_at: '2026-02-30T12:30:00Z' } },
  });
  try {
    const beforeOne = readFileSync(f.file('one'), 'utf8');
    const beforeTwo = readFileSync(f.file('two'), 'utf8');
    const result = f.run();
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /valid pushed_at timestamp/);
    assert.match(result.stderr, /No files changed/);
    assert.equal(readFileSync(f.file('one'), 'utf8'), beforeOne);
    assert.equal(readFileSync(f.file('two'), 'utf8'), beforeTwo);
  } finally { f.cleanup(); }
});

test('missing archived metadata prevents any catalog changes, including earlier validated rows', () => {
  const withoutArchived = { ...updated };
  delete withoutArchived.archived;
  const f = fixture({ 'acme/one': { data: updated }, 'acme/two': { data: withoutArchived } });
  try {
    const old = { ...listing, repo: 'acme/one', slug: 'one', archived: true };
    writeFileSync(f.file('one'), JSON.stringify(old));
    const beforeOne = readFileSync(f.file('one'), 'utf8');
    const beforeTwo = readFileSync(f.file('two'), 'utf8');
    const result = f.run();
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /missing a valid archived flag/);
    assert.match(result.stderr, /No files changed/);
    assert.equal(readFileSync(f.file('one'), 'utf8'), beforeOne);
    assert.equal(readFileSync(f.file('two'), 'utf8'), beforeTwo);
  } finally { f.cleanup(); }
});

test('explicit archived status is persisted when GitHub marks an upstream archived', () => {
  const f = fixture({ 'acme/one': { data: { ...updated, archived: true } }, 'acme/two': { data: updated } });
  try {
    const result = f.run();
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(readFileSync(f.file('one'), 'utf8')).archived, true);
    assert.equal(Object.hasOwn(JSON.parse(readFileSync(f.file('two'), 'utf8')), 'archived'), false);
  } finally { f.cleanup(); }
});

test('linked catalog directories and ancestors fail before touching outside listings', (t) => {
  for (const segment of ['src', 'src/content', 'src/content/listings']) {
    const f = fixture({ 'acme/one': { data: updated }, 'acme/two': { data: updated } });
    try {
      const beforeOne = readFileSync(f.file('one'), 'utf8');
      const beforeTwo = readFileSync(f.file('two'), 'utf8');
      const original = join(f.cwd, segment);
      const outside = join(f.cwd, 'external-' + segment.replaceAll('/', '-'));
      renameSync(original, outside);
      try {
        symlinkSync(outside, original, process.platform === 'win32' ? 'junction' : 'dir');
      } catch (error) {
        if (error?.code === 'EPERM' || error?.code === 'EACCES'
            || error?.code === 'ENOTSUP') {
          t.diagnostic('Directory links unavailable: ' + error.code);
          continue;
        }
        throw error;
      }
      for (const args of [[], ['--dry-run']]) {
        const result = f.run(...args);
        assert.equal(result.status, 1, segment + ': ' + result.stderr);
        assert.match(result.stderr, /No files changed/, segment);
        assert.match(result.stderr, /catalog directory is missing, unreadable or linked/, segment);
        assert.equal(readFileSync(f.file('one'), 'utf8'), beforeOne, segment);
        assert.equal(readFileSync(f.file('two'), 'utf8'), beforeTwo, segment);
        assert.doesNotMatch(result.stdout, /Updated |Dry run:/, segment);
      }
    } finally { f.cleanup(); }
  }
});

test('missing catalog directory reports a controlled failure', () => {
  const f = fixture({ 'acme/one': { data: updated }, 'acme/two': { data: updated } });
  try {
    renameSync(join(f.cwd, 'src/content/listings'), join(f.cwd, 'moved-listings'));
    const result = f.run();
    assert.equal(result.status, 1);
    assert.match(result.stderr, /No files changed/);
    assert.match(result.stderr, /catalog directory is missing, unreadable or linked/);
  } finally { f.cleanup(); }
});

test('symlinked listing is rejected before reading outside the catalog or writing valid peers', () => {
  const f = fixture({ 'acme/one': { data: updated }, 'acme/two': { data: updated } });
  try {
    const beforeFirst = readFileSync(f.file('one'), 'utf8');
    const outside = join(f.cwd, 'external-listing.json');
    const externalContent = JSON.stringify({ ...listing, repo: 'acme/two', slug: 'two' });
    writeFileSync(outside, externalContent);
    unlinkSync(f.file('two'));
    symlinkSync(outside, f.file('two'));
    const result = f.run();
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /listing path is not a regular file/);
    assert.match(result.stderr, /No files changed/);
    assert.equal(readFileSync(f.file('one'), 'utf8'), beforeFirst);
    assert.equal(readFileSync(outside, 'utf8'), externalContent);
    assert.equal(lstatSync(f.file('two')).isSymbolicLink(), true);
  } finally { f.cleanup(); }
});

test('refresh redacts malformed JSON content and dangerous filenames from job logs', () => {
  const f = fixture({ 'acme/one': { data: updated }, 'acme/two': { data: updated } });
  try {
    const unsafeName = 'forged\nnotice\u202e' + '.json';
    const original = f.file('one');
    const renamed = join(f.cwd, 'src/content/listings', unsafeName);
    renameSync(original, renamed);
    writeFileSync(renamed, '{"secret":"private-credential-token", broken');
    const beforeTwo = readFileSync(f.file('two'), 'utf8');
    const result = f.run();
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /invalid listing JSON/);
    assert.match(result.stderr, /No files changed/);
    assert.doesNotMatch(result.stderr, /private-credential-token/);
    assert.doesNotMatch(result.stderr, /forged\nnotice/);
    assert.doesNotMatch(result.stderr, /\u202e/u);
    assert.match(result.stderr, /forged\\nnotice\\u202E/);
    assert.equal(readFileSync(f.file('two'), 'utf8'), beforeTwo);
  } finally { f.cleanup(); }
});

test('refresh bounds untrusted filename diagnostics instead of flooding job logs', () => {
  const f = fixture({ 'acme/one': { data: updated }, 'acme/two': { data: updated } });
  try {
    const label = 'x'.repeat(190);
    const renamed = join(f.cwd, 'src/content/listings', label + '.json');
    renameSync(f.file('one'), renamed);
    writeFileSync(renamed, '{"malformed":true, extra');
    const result = f.run();
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /\[truncated\]/);
    assert.doesNotMatch(result.stderr, new RegExp('x{120}'));
  } finally { f.cleanup(); }
});


test('refresh refuses hardlinked listings without reading or modifying external data', (t) => {
  const f = fixture({ 'acme/one': { data: updated }, 'acme/two': { data: updated } });
  try {
    const outside = join(f.cwd, 'external-private-listing.json');
    const confidential = JSON.stringify({
      ...listing, repo: 'acme/two', slug: 'two', privateNote: 'DO-NOT-EXPOSE-PRIVATE-NOTE',
    });
    writeFileSync(outside, confidential);
    const originalOne = readFileSync(f.file('one'), 'utf8');
    unlinkSync(f.file('two'));
    try {
      linkSync(outside, f.file('two'));
    } catch (error) {
      if (['EPERM', 'EACCES', 'ENOTSUP', 'EXDEV'].includes(error?.code)) {
        t.skip('Hardlinks unavailable on this runner: ' + error.code);
        return;
      }
      throw error;
    }
    assert.ok(lstatSync(f.file('two')).nlink > 1);
    for (const args of [[], ['--dry-run']]) {
      const result = f.run(...args);
      assert.equal(result.status, 1, result.stdout + result.stderr);
      assert.match(result.stderr, /listing path has multiple hard links/);
      assert.match(result.stderr, /No files changed/);
      assert.doesNotMatch(result.stderr + result.stdout, /DO-NOT-EXPOSE-PRIVATE-NOTE/);
      assert.doesNotMatch(result.stdout, /Updated |Dry run:/);
      assert.equal(readFileSync(f.file('one'), 'utf8'), originalOne);
      assert.equal(readFileSync(outside, 'utf8'), confidential);
    }
    assert.equal(lstatSync(f.file('two')).nlink, 2);
  } finally { f.cleanup(); }
});


test('refresh redacts raw OS filenames when commit staging collides', () => {
  const f = fixture({ 'acme/one': { data: updated }, 'acme/two': { data: updated } });
  try {
    const token = 'PRIVATE-NOT-FOR-CI-LOGS';
    const unsafe = process.platform === 'win32'
      ? 'z-' + token + '.json'
      : 'z-forged\n::error::' + token + '\u202e.json';
    const listingPath = join(f.cwd, 'src/content/listings', unsafe);
    renameSync(f.file('one'), listingPath);
    const before = readFileSync(listingPath, 'utf8');
    const second = readFileSync(f.file('two'), 'utf8');
    const stagePrefix = join('src/content/listings', unsafe);
    const preloader = join(f.cwd, 'fake-api.mjs');
    // The writer chooses process.pid + Date.now() as its staging suffix.
    // Fix the child clock after preloading so a pre-existing foreign stage
    // deterministically triggers EEXIST after earlier entries were staged.
    writeFileSync(preloader, readFileSync(preloader, 'utf8') + [
      '\nimport { writeFileSync as reserveStage } from "node:fs";',
      'Date.now = () => Date.parse("2026-11-07T12:00:00Z");',
      'reserveStage(' + JSON.stringify(stagePrefix) +
        ' + ".tmp-" + process.pid + "-" + Date.now(), "foreign-sentinel");',
    ].join('\n'));
    const result = f.run();
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /Could not commit listing updates: a catalog staging or backup file already exists/);
    assert.doesNotMatch(result.stderr + result.stdout, /PRIVATE-NOT-FOR-CI-LOGS/);
    assert.doesNotMatch(result.stderr + result.stdout, /::error::|[\u202e\u001b]/u);
    assert.equal(readFileSync(listingPath, 'utf8'), before);
    assert.equal(readFileSync(f.file('two'), 'utf8'), second);
    const names = readdirSync(join(f.cwd, 'src/content/listings'));
    const stages = names.filter(name => name.includes('.tmp-'));
    assert.equal(stages.length, 1, 'only the foreign pre-existing stage should survive');
    assert.equal(readFileSync(join(f.cwd, 'src/content/listings', stages[0]), 'utf8'), 'foreign-sentinel');
    assert.equal(names.filter(name => name.includes('.bak-')).length, 0);
  } finally { f.cleanup(); }
});
