import test from 'node:test';
import assert from 'node:assert/strict';
import { createCrawlQueue, MAX_CRAWL_URLS } from './crawl-queue.mjs';

test('crawler de-duplicates seeded and discovered paths, including query and hash variants', () => {
  const queue = createCrawlQueue(['/', '/docs/', '/docs/?campaign=1', '/#top'], 3);
  assert.equal(queue.count, 2);
  assert.equal(queue.length, 2);
  assert.equal(queue.add('/docs/#section'), true);
  assert.equal(queue.add('/new?x=1'), true);
  assert.equal(queue.count, 3);
  assert.equal(queue.add('/new#second'), true);
  assert.deepEqual([queue.next(), queue.next(), queue.next(), queue.next()],
    ['/', '/docs/', '/new', undefined]);
  assert.equal(queue.exceeded, false);
});

test('crawler refuses additional unique URLs and records a permanent failure signal', () => {
  const queue = createCrawlQueue(['/', '/a', '/a?repeat=1'], 2);
  assert.equal(queue.add('/b'), false);
  assert.equal(queue.exceeded, true);
  assert.equal(queue.count, 2);
  assert.equal(queue.length, 2);
  assert.equal(queue.add('/a#duplicate'), true);
  assert.equal(queue.exceeded, true, 'duplicates never hide a previous overflow');
  assert.deepEqual([queue.next(), queue.next()], ['/', '/a']);
});

test('crawler enforces a finite production limit even with many distinct links', () => {
  const queue = createCrawlQueue(['/']);
  for (let i = 0; i < MAX_CRAWL_URLS * 2; i++) queue.add('/pages/' + i);
  assert.equal(queue.count, MAX_CRAWL_URLS);
  assert.equal(queue.length, MAX_CRAWL_URLS);
  assert.equal(queue.exceeded, true);
});

test('crawler rejects malformed limits and relative or non-string paths', () => {
  for (const max of [0, -1, Infinity, NaN, 1.5, '5']) {
    assert.throws(() => createCrawlQueue([], max), /positive safe integer/);
  }
  assert.throws(() => createCrawlQueue('not an array'), /must be an array/);
  const queue = createCrawlQueue();
  for (const invalid of ['relative', '', null, 123, {}, []]) {
    assert.throws(() => queue.add(invalid), /begin with/);
  }
  assert.equal(queue.count, 0);
});
