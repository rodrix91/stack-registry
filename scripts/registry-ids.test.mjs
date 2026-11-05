import test from 'node:test';
import assert from 'node:assert/strict';
import { withRegistryIds } from '../src/registry-ids.mjs';

const legacy = entries => {
  const alphabetic = [...entries].sort((a, b) => a.name.localeCompare(b.name)).map(e => e.slug);
  return entries.map(entry => ({
    ...entry,
    rid: 'SR-' + String(alphabetic.indexOf(entry.slug) + 1).padStart(3, '0'),
  }));
};

test('assigns stable ID by name without reordering or mutating featured entries', () => {
  const records = Object.freeze([
    Object.freeze({ slug: 'zulu', name: 'Zulu', stars: 100, archived: false }),
    Object.freeze({ slug: 'accent', name: 'Ética', stars: 0, archived: true }),
    Object.freeze({ slug: 'alpha', name: 'Alpha', stars: 20, archived: false }),
    Object.freeze({ slug: 'same-2', name: 'Same', stars: 5, archived: true }),
    Object.freeze({ slug: 'same-1', name: 'Same', stars: 4, archived: false }),
  ]);
  const ranked = withRegistryIds(records);
  assert.deepEqual(ranked, legacy(records));
  assert.deepEqual(ranked.map(x => x.slug), records.map(x => x.slug));
  assert.equal(ranked[2].rid, 'SR-001');
  assert.notStrictEqual(ranked[0], records[0]);
  assert.ok(records.every(x => x.rid === undefined));
});

test('catalog IDs remain fixed when stars and archive statuses change', () => {
  const records = [
    { name: 'C', slug: 'c', stars: 1, archived: false },
    { name: 'A', slug: 'a', stars: 5, archived: true },
    { name: 'B', slug: 'b', stars: 3, archived: false },
  ];
  const before = withRegistryIds(records).map(x => [x.slug, x.rid]);
  const after = withRegistryIds(records.map(x => ({
    ...x, stars: x.stars + 300, archived: !x.archived,
  }))).map(x => [x.slug, x.rid]);
  assert.deepEqual(after, before);
});

test('duplicate slug handling matches the existing first-match algorithm', () => {
  const records = [
    { name: 'Zulu', slug: 'shared' },
    { name: 'Alpha', slug: 'unique' },
    { name: 'Beta', slug: 'shared' },
  ];
  assert.deepEqual(withRegistryIds(records), legacy(records));
  assert.equal(withRegistryIds(records)[0].rid, 'SR-002');
});

test('large catalog matches published IDs and extends beyond three digits', () => {
  const records = Array.from({ length: 4000 }, (_, index) => ({
    slug: 'listing-' + index,
    name: 'Listing ' + String(3999 - index).padStart(4, '0'),
    stars: index % 17,
    archived: index % 2 === 0,
  }));
  const output = withRegistryIds(records);
  assert.deepEqual(output, legacy(records));
  assert.equal(output.length, records.length);
  assert.equal(output[0].rid, 'SR-4000');
  assert.equal(output[3999].rid, 'SR-001');
});
