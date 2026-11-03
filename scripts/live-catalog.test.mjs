import test from 'node:test';
import assert from 'node:assert/strict';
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
