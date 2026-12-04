import test from 'node:test';
import assert from 'node:assert/strict';
import { railAdditions, pinsForCategory, fmtStars } from '../public/placements.js';

const L = (slug, extra = {}) => ({ slug, name: slug, ...extra });
test('railAdditions keeps KV order, skips build-time featured, unknown and archived', () => {
  const bySlug = new Map([L('a'), L('b'), L('c', { archived: true }), L('d')].map((l) => [l.slug, l]));
  assert.deepEqual(railAdditions(['d', 'a', 'x', 'c', 'b', 'd'], ['a'], bySlug).map((l) => l.slug), ['d', 'b']);
  assert.deepEqual(railAdditions(undefined, [], bySlug), []);
});
test('pinsForCategory only pins rows present on that category page', () => {
  assert.deepEqual(pinsForCategory(['n', 'p', 'q', 'p'], 'database', ['q'], ['p', 'q', 'r']), ['p']);
});
test('fmtStars matches the build-time formatter', () => {
  assert.deepEqual([fmtStars(950), fmtStars(1549), fmtStars(12345)], ['950', '1.5k', '12k']);
});
