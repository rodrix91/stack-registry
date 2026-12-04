import test from 'node:test';
import assert from 'node:assert/strict';
import { pinnedOrder, homepageRail } from '../src/featured.mjs';

const L = (slug, archived = false) => ({ slug, archived });
const items = [L('a'), L('b'), L('c'), L('d', true)];

test('pinnedOrder puts pins first in config order and keeps the rest in original order', () => {
  const { pinned, rest } = pinnedOrder(items, ['c', 'a']);
  assert.deepEqual(pinned.map((x) => x.slug), ['c', 'a']);
  assert.deepEqual(rest.map((x) => x.slug), ['b', 'd']);
});
test('pinnedOrder ignores unknown, duplicate and archived pins', () => {
  const { pinned, rest } = pinnedOrder(items, ['zz', 'b', 'b', 'd']);
  assert.deepEqual(pinned.map((x) => x.slug), ['b']);
  assert.deepEqual(rest.map((x) => x.slug), ['a', 'c', 'd']);
});
test('pinnedOrder with no pins is a no-op', () => {
  const { pinned, rest } = pinnedOrder(items);
  assert.equal(pinned.length, 0);
  assert.deepEqual(rest, items);
});
test('homepageRail labels paid entries Featured, keeps picks labelled Pick, no duplicates', () => {
  const rail = homepageRail(items, ['b'], ['a', 'b', 'c', 'd']);
  assert.deepEqual(rail.map((r) => [r.l.slug, r.stamp]), [['b', 'Featured'], ['a', 'Pick'], ['c', 'Pick']]);
});
test('homepageRail without paid entries shows only picks', () => {
  assert.ok(homepageRail(items, [], ['a', 'c']).every((r) => r.stamp === 'Pick'));
});
