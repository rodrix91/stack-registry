import test from 'node:test';
import assert from 'node:assert/strict';
import { homepageCatalogSummary } from '../src/homepage-catalog.mjs';

const entry = (slug, verified, configs, archived = false) => ({
  slug, verified, configs, archived, name: slug,
});

test('source verification label comes from newest real catalog date, not a hard-coded day', () => {
  const rows = [
    entry('old', '2025-12-31', [{ code: 'old snippet' }]),
    entry('new', '2026-10-30', [{ code: 'new snippet' }]),
    entry('invalid', '2026-02-29', [{ code: 'invalid date snippet' }]),
  ];
  const before = JSON.stringify(rows);
  assert.equal(homepageCatalogSummary(rows).latestVerified, '2026-10-30');
  assert.equal(JSON.stringify(rows), before, 'summary must not reorder or mutate catalog');
  assert.equal(homepageCatalogSummary([
    entry('leap-day', '2024-02-29', [{ code: 'valid' }]),
  ]).latestVerified, '2024-02-29');
});

test('incorrect or missing verification dates are never displayed as current', () => {
  const invalid = ['', '2026-2-5', '2026-02-30', '2026-13-01', 'not-a-date', null, 123, '2099-12-31'];
  const entries = invalid.map((date, index) => entry('item-' + index, date, [{ code: 'ok' }]));
  assert.equal(homepageCatalogSummary(entries).latestVerified, null);
  assert.equal(homepageCatalogSummary([]).latestVerified, null);
});

test('an invalid future date cannot supersede actual source verification', () => {
  const rows = [
    entry('reviewed', '2024-02-29', [{ code: 'reviewed snippet' }]),
    entry('unreviewed-future', '2099-12-31', [{ code: 'not verified yet' }]),
  ];
  assert.equal(homepageCatalogSummary(rows).latestVerified, '2024-02-29');
});

test('preferred active sample retains its second supported snippet', () => {
  const rows = [
    entry('other', '2026-10-30', [{ code: 'fallback' }]),
    entry('playwright-mcp', '2026-10-30', [
      { code: 'cursor example' }, { code: 'claude example' },
    ]),
  ];
  const result = homepageCatalogSummary(rows);
  assert.equal(result.sample.slug, 'playwright-mcp');
  assert.equal(result.sampleCode, 'claude example');
});

test('sample safely falls back when preferred listing is missing or archived', () => {
  const rows = [
    entry('playwright-mcp', '2026-10-30', [{ code: 'archived' }], true),
    entry('broken', '2026-10-30', [{ code: ' ' }, null]),
    entry('usable', '2026-10-30', [{ code: 'first valid sample' }]),
  ];
  const result = homepageCatalogSummary(rows);
  assert.equal(result.sample.slug, 'usable');
  assert.equal(result.sampleCode, 'first valid sample');
  assert.equal(homepageCatalogSummary([rows[0], rows[1]]).sample, null);
});

test('empty sample data does not crash the homepage and malformed catalogs fail closed', () => {
  assert.deepEqual(homepageCatalogSummary([]), {
    latestVerified: null, sample: null, sampleCode: null,
  });
  assert.deepEqual(homepageCatalogSummary([null, {}, entry('archived', null, [], true)]), {
    latestVerified: null, sample: null, sampleCode: null,
  });
  for (const input of [null, undefined, {}, 'catalog']) {
    assert.throws(() => homepageCatalogSummary(input), /Homepage catalog must be an array/);
  }
});

test('a preferred listing with an empty second snippet uses its first actual config', () => {
  const result = homepageCatalogSummary([
    entry('playwright-mcp', '2026-10-30', [{ code: 'working JSON' }, { code: '   ' }]),
  ]);
  assert.equal(result.sampleCode, 'working JSON');
});
