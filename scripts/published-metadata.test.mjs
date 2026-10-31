import test from 'node:test';
import assert from 'node:assert/strict';
import { publishedMetadataProblems } from './published-metadata.mjs';

const base = Object.freeze({
  slug: 'one',
  name: 'Example',
  repo: 'acme/server',
  stars: 12,
  pushed: '2024-02-29',
  rid: 'SR-001',
  archived: false,
});

test('valid active and archived records respect group ordering', () => {
  const rows = [
    base,
    { ...base, slug: 'two', rid: 'SR-002', stars: 12 },
    { ...base, slug: 'three', rid: 'SR-003', stars: 6 },
    { ...base, slug: 'four', rid: 'SR-004', archived: true, stars: 55 },
    { ...base, slug: 'five', rid: 'SR-005', archived: true, stars: 2 },
  ];
  assert.deepEqual(publishedMetadataProblems(rows), []);
});

test('a non-array, empty catalog or non-object record is rejected', () => {
  assert.match(publishedMetadataProblems(null).join(' '), /nonempty array/);
  assert.match(publishedMetadataProblems([]).join(' '), /nonempty array/);
  assert.match(publishedMetadataProblems([null]).join(' '), /not an object/);
  assert.match(publishedMetadataProblems([[]]).join(' '), /not an object/);
});

test('invalid stars are not silently accepted or ranked', () => {
  for (const stars of [-1, 1.5, '12', null, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    const problems = publishedMetadataProblems([{ ...base, stars }]);
    assert.ok(problems.some((issue) => issue.includes('nonnegative safe integer')), String(stars));
  }
  assert.deepEqual(publishedMetadataProblems([{ ...base, stars: 0 }]), []);
});

test('real dates accept leap days and reject impossible UTC calendar days', () => {
  for (const pushed of ['2024-02-29', '2026-10-30']) {
    assert.deepEqual(publishedMetadataProblems([{ ...base, pushed }]), []);
  }
  for (const pushed of [
    '', null, 'yesterday', '2026-02-29', '2026-02-30',
    '2026-04-31', '2026-13-01', '2026-00-10', '2026-10-00',
    '2026-10-30T12:00:00Z', '2026-1-3',
  ]) {
    const issues = publishedMetadataProblems([{ ...base, pushed }]);
    assert.ok(issues.some((issue) => issue.includes('real YYYY-MM-DD')), String(pushed));
  }
});

test('untrusted repository names and missing names fail the published metadata gate', () => {
  for (const repo of ['../secrets', 'acme/../secret', 'https://github.com/acme/server', 'acme/server/extra', 42]) {
    assert.match(publishedMetadataProblems([{ ...base, repo }]).join(' '), /GitHub owner\/repository/);
  }
  for (const name of ['', '  ', null]) {
    assert.match(publishedMetadataProblems([{ ...base, name }]).join(' '), /missing display name/);
  }
});

test('duplicate and malformed public registry IDs are rejected', () => {
  const second = { ...base, slug: 'two', stars: 8 };
  assert.match(publishedMetadataProblems([base, second]).join(' '), /duplicate registry ID/);
  for (const rid of ['SR-000', 'SR-1', 'SR--001', 'SR-ABC', '001', '', null]) {
    assert.match(publishedMetadataProblems([{ ...base, rid }]).join(' '), /invalid registry ID/);
  }
  assert.deepEqual(publishedMetadataProblems([{ ...base, rid: 'SR-1000' }]), []);
});

test('active listings cannot follow archives and star ranks must descend within each group', () => {
  const archived = { ...base, slug: 'archive', archived: true, stars: 30, rid: 'SR-002' };
  const activeLate = { ...base, slug: 'late', stars: 20, rid: 'SR-003' };
  assert.match(publishedMetadataProblems([base, archived, activeLate]).join(' '), /active listing follows archived/);
  const higherActive = { ...base, slug: 'higher', stars: 40, rid: 'SR-002' };
  assert.match(publishedMetadataProblems([base, higherActive]).join(' '), /not descending/);
  const lowerArchived = { ...base, slug: 'archived-low', stars: 2, archived: true, rid: 'SR-003' };
  assert.match(publishedMetadataProblems([base, lowerArchived, archived]).join(' '), /not descending/);
});
