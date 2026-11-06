import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, linkSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { liveCatalogProblems } from './live-catalog.mjs';

const first = Object.freeze({
  slug: 'example-server',
  name: 'Example Server',
  repo: 'acme/example-server',
  stars: 20,
  pushed: '2024-02-29',
  verified: '2024-02-29',
  rid: 'SR-001',
  archived: false,
});
const second = Object.freeze({
  ...first,
  slug: 'older-server',
  repo: 'acme/older-server',
  name: 'Older Server',
  rid: 'SR-002',
  stars: 4,
  archived: true,
});
const valid = () => ({ name: 'Stack Registry', generated: '2024-02-29', count: 2, listings: [first, second] });

test('realistic live catalog with correct count and metadata is healthy', () => {
  assert.deepEqual(liveCatalogProblems(valid()), []);
});

test('offline build check applies live catalog envelope rules before publishing', () => {
  const workspace = mkdtempSync(join(tmpdir(), 'stack-registry-catalog-build-'));
  const path = join(workspace, 'dist', 'api', 'listings.json');
  const checker = fileURLToPath(new URL('./check-build.mjs', import.meta.url));
  mkdirSync(join(workspace, 'dist', 'api'), { recursive: true });
  try {
    for (const [label, payload, accepted] of [
      ['legitimate API', valid(), true],
      ['valid license note', { ...valid(), license_note: 'Projects retain their own licenses.' }, true],
      ['missing generation date', { ...valid(), generated: undefined }, false],
      ['impossible generation date', { ...valid(), generated: '2026-02-30' }, false],
      ['unexpected root debug key', { ...valid(), private_debug: 'not-for-publication' }, false],
      ['later verification', { ...valid(), listings: [
        { ...first, verified: '2024-03-01' }, second,
      ] }, false],
      ['JSON null root', null, false],
    ]) {
      writeFileSync(path, JSON.stringify(payload), 'utf8');
      const result = spawnSync(process.execPath, [checker], {
        cwd: workspace, encoding: 'utf8',
      });
      // This minimal fixture omits other required site artifacts; inspect
      // the catalog-specific PASS/FAIL signal rather than the overall status.
      assert.equal(result.status, 1, label + ': ' + result.stderr);
      assert.match(
        result.stdout,
        accepted
          ? /PASS listings API envelope and chronology valid/
          : /FAIL listings API envelope and chronology invalid/,
        label,
      );
      assert.ok(!result.stdout.includes('not-for-publication'), label);
      assert.ok(!result.stdout.includes('listings API is parseable JSON'), label);
    }
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('build checker refuses linked catalog files instead of trusting external bytes', (t) => {
  const checker = fileURLToPath(new URL('./check-build.mjs', import.meta.url));
  for (const linkType of ['symlink', 'hardlink']) {
    const workspace = mkdtempSync(join(tmpdir(), 'stack-build-link-'));
    try {
      const catalog = join(workspace, 'dist', 'api', 'listings.json');
      const external = join(workspace, 'private-source.json');
      mkdirSync(join(workspace, 'dist', 'api'), { recursive: true });
      writeFileSync(external, JSON.stringify(valid()), 'utf8');
      try {
        if (linkType === 'symlink') symlinkSync(external, catalog, 'file');
        else linkSync(external, catalog);
      } catch (error) {
        if (['EPERM', 'EOPNOTSUPP', 'ENOSYS'].includes(error?.code)) {
          t.diagnostic(linkType + ' unavailable on this runner');
          continue;
        }
        throw error;
      }
      const result = spawnSync(process.execPath, [checker], {
        cwd: workspace, encoding: 'utf8',
      });
      assert.equal(result.status, 1, result.stderr);
      assert.ok(result.stdout.includes('FAIL generated api/listings.json'));
      assert.ok(!result.stdout.includes('PASS listings API envelope'));
      assert.ok(!result.stdout.includes('PASS listings API has entries'));
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  }
});

test('build checker refuses linked parent directories before parsing catalog', (t) => {
  const checker = fileURLToPath(new URL('./check-build.mjs', import.meta.url));
  const workspace = mkdtempSync(join(tmpdir(), 'stack-build-dir-link-'));
  try {
    const dist = join(workspace, 'dist');
    const externalDirectory = join(workspace, 'external-api');
    mkdirSync(dist);
    mkdirSync(externalDirectory);
    writeFileSync(join(externalDirectory, 'listings.json'), JSON.stringify(valid()), 'utf8');
    try {
      symlinkSync(externalDirectory, join(dist, 'api'), 'dir');
    } catch (error) {
      if (['EPERM', 'EOPNOTSUPP', 'ENOSYS'].includes(error?.code)) {
        t.skip('Directory symlinks unavailable on this runner');
        return;
      }
      throw error;
    }
    const result = spawnSync(process.execPath, [checker], {
      cwd: workspace, encoding: 'utf8',
    });
    assert.equal(result.status, 1, result.stderr);
    assert.ok(result.stdout.includes('FAIL generated api/listings.json'));
    assert.ok(!result.stdout.includes('PASS listings API envelope'));
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('non-object, empty, missing and malformed API bodies are unhealthy', () => {
  for (const payload of [null, undefined, [], 'ok', 42, {}, { listings: [] }]) {
    assert.ok(liveCatalogProblems(payload).length, String(payload));
  }
  assert.match(liveCatalogProblems({ ...valid(), name: '' }).join('; '), /registry name/);
});

test('live public API rejects unexpected top-level metadata without leaking values', () => {
  const licensed = {
    ...valid(),
    license_note: 'Listing metadata; each project has its own license.',
  };
  assert.deepEqual(liveCatalogProblems(licensed), []);

  for (const privateValue of [
    'internal diagnostic notes',
    'secret-token-should-not-be-in-logs',
    { draft: true, contact: 'confidential' },
  ]) {
    const payload = { ...licensed, private_debug: privateValue };
    const problems = liveCatalogProblems(payload);
    assert.match(problems.join('; '), /unexpected top-level fields/);
    assert.ok(!problems.join('; ').includes('private_debug'));
    assert.ok(!problems.join('; ').includes(String(privateValue)));
  }
  const misleading = { ...valid(), debug_flags: { healthy: true } };
  assert.match(
    liveCatalogProblems(misleading).join('; '),
    /unexpected top-level fields/,
  );
});

test('generated date is a real, non-future UTC calendar day', () => {
  for (const generated of ['2024-02-29', '2026-10-29']) {
    assert.deepEqual(liveCatalogProblems({ ...valid(), generated }), [], generated);
  }
  for (const generated of [
    undefined, null, '', 20261029, '2026-02-29', '2026-02-30',
    '2026-04-31', '2026-11-03T00:00:00Z', '2999-01-01',
    ' 2026-10-29', '2026-10-29 ', '2026-13-01',
  ]) {
    const report = liveCatalogProblems({ ...valid(), generated });
    assert.match(
      report.join('; '),
      /generated must be a real, non-future YYYY-MM-DD UTC date/,
      String(generated),
    );
  }
});

test('live snapshots cannot contain push or verification dates from after generation', () => {
  const generated = '2024-02-29';
  // A legitimate same-day or earlier observation is still valid.
  assert.deepEqual(liveCatalogProblems({ ...valid(), generated }), []);
  assert.deepEqual(liveCatalogProblems({
    ...valid(), generated: '2026-10-29',
  }), []);

  for (const field of ['pushed', 'verified']) {
    for (const index of [0, 1]) {
      const listings = [first, second];
      listings[index] = { ...listings[index], [field]: '2024-03-01' };
      const problems = liveCatalogProblems({
        ...valid(), generated, listings,
      });
      assert.match(
        problems.join('; '),
        new RegExp('listing ' + (index + 1) + ': ' + field
          + ' date is later than catalog generation'),
        field + ' listing ' + (index + 1),
      );
      // The date is valid as of now. This regression is about a
      // contradiction within the snapshot, not future-date validation.
      assert.ok(!problems.some((problem) => problem.includes('non-future')));
    }
  }
});

test('HTTP 200 with missing, incorrect or misleading counts fails', () => {
  const cases = [
    { ...valid(), count: 1 },
    { ...valid(), count: 3 },
    { ...valid(), count: 2.5 },
    { ...valid(), count: '2' },
    { ...valid(), count: null },
    { ...valid(), count: Number.MAX_SAFE_INTEGER + 1 },
    { ...valid(), count: 0 },
  ];
  for (const payload of cases) {
    assert.match(liveCatalogProblems(payload).join('; '), /count/, String(payload.count));
  }
  assert.match(liveCatalogProblems({ ...valid(), listings: [] }).join('; '), /nonempty array/);
  assert.match(liveCatalogProblems({ ...valid(), listings: {} }).join('; '), /nonempty array/);
});

test('HTTP 200 with corrupted listing metadata is not reported as healthy', () => {
  for (const [entry, diagnostic] of [
    [{ ...first, stars: -1 }, 'nonnegative safe integer'],
    [{ ...first, archived: 'false' }, 'archived must be a boolean'],
    [{ ...first, verified: '2099-01-01' }, 'non-future'],
    [{ ...first, repo: '../secret' }, 'GitHub owner/repository'],
    [{ ...first, slug: 'a/b' }, 'URL-safe lowercase'],
  ]) {
    const payload = { name: 'Stack Registry', count: 1, listings: [entry] };
    assert.match(liveCatalogProblems(payload).join('; '), new RegExp(diagnostic));
  }
});

test('duplicates, invalid archive ordering and invalid star sorting fail live check', () => {
  const duplicate = { ...first, rid: 'SR-002', stars: 4 };
  assert.match(liveCatalogProblems({ ...valid(), listings: [first, duplicate] }).join('; '), /duplicate listing slug/);
  assert.match(liveCatalogProblems({ ...valid(), listings: [second, first] }).join('; '), /active listing follows archived/);
  const secondActive = { ...second, archived: false, stars: 40 };
  assert.match(liveCatalogProblems({ ...valid(), listings: [first, secondActive] }).join('; '), /stars are not descending/);
});
