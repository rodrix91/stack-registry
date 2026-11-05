import test from 'node:test';
import assert from 'node:assert/strict';
import { createCrawlQueue, MAX_CRAWL_URLS, MAX_CRAWL_PATH_BYTES } from './crawl-queue.mjs';

test('canonical browser paths consume only one crawl slot per actual request', () => {
  const queue = createCrawlQueue(['/help/../docs', '/docs', '/caf%C3%A9', '/café'], 4);
  assert.equal(queue.count, 2, 'normalized spellings should not inflate the inventory');
  assert.equal(queue.add('/docs?lang=es'), true);
  assert.equal(queue.add('/docs?lang=en'), true);
  assert.equal(queue.count, 4, 'different query strings are distinct resources');
  assert.equal(queue.add('/docs?lang=es#section'), true);
  assert.equal(queue.add('/new-resource'), false);
  assert.equal(queue.exceeded, true);
  assert.deepEqual([queue.next(), queue.next(), queue.next(), queue.next(), queue.next()],
    ['/docs', '/caf%C3%A9', '/docs?lang=es', '/docs?lang=en', undefined]);
});

test('unsafe raw request path characters are rejected without normalization or logging', () => {
  const queue = createCrawlQueue(['/safe'], 2);
  for (const bad of [
    '/bad\\path', '/bad\npath', '/bad\rpath', '/bad\tpath',
    '/bad\u0000path', '/bad\u007fpath', '/bad\u009fpath',
    '/bad\uD800path', '/bad\uDC00path',
  ]) {
    assert.throws(() => queue.add(bad),
      (error) => error instanceof TypeError
        && error.message === 'Crawl path contains unsafe URL characters'
        && !error.message.includes(bad),
      JSON.stringify(bad));
  }
  assert.equal(queue.add('/safe#not-an-HTTP-request\nanchor'), true);
  assert.equal(queue.add('/valid%20encoded%20space'), true);
  assert.deepEqual([queue.next(), queue.next(), queue.next()],
    ['/safe', '/valid%20encoded%20space', undefined]);
  assert.equal(queue.count, 2);
  assert.equal(queue.oversized, false);
  assert.equal(queue.exceeded, false);
});

test('internal crawl bounds raw and canonical path bytes without exposing query text', () => {
  const limit = MAX_CRAWL_PATH_BYTES;
  assert.equal(limit, 8192);
  const queue = createCrawlQueue([], 3);
  const exact = '/' + 'x'.repeat(limit - 1);
  assert.equal(Buffer.byteLength(exact), limit);
  assert.equal(queue.add(exact), true);
  assert.equal(queue.add(exact + 'x?token=private-value'), false);
  assert.equal(queue.count, 1);
  assert.equal(queue.length, 1);
  assert.equal(queue.oversized, true);
  assert.equal(queue.exceeded, false, 'byte limits are distinct from count limits');
  assert.equal(queue.add('/safe'), true);
  assert.deepEqual([queue.next(), queue.next()], [exact, '/safe']);
});

test('percent-encoded internal targets are bounded while fragments stay inert', () => {
  const queue = createCrawlQueue();
  // URL() sends each non-ASCII e-acute as six percent-encoded ASCII bytes.
  const unicode = '/' + 'é'.repeat(1400);
  assert.ok(Buffer.byteLength(unicode) < MAX_CRAWL_PATH_BYTES);
  assert.ok(Buffer.byteLength(new URL('https://example.invalid' + unicode).pathname)
    > MAX_CRAWL_PATH_BYTES);
  assert.equal(queue.add(unicode), false);
  assert.equal(queue.oversized, true);
  assert.equal(queue.count, 0);

  const short = createCrawlQueue(['/docs']);
  assert.equal(short.add('/docs#' + 'x'.repeat(MAX_CRAWL_PATH_BYTES * 2)), true);
  assert.equal(short.count, 1);
  assert.equal(short.oversized, false);
  assert.equal(short.next(), '/docs');
});

test('crawler keeps query variants but de-duplicates fragment-only links', () => {
  const queue = createCrawlQueue(['/', '/docs/', '/docs/?campaign=1', '/#top'], 5);
  assert.equal(queue.count, 3);
  assert.equal(queue.length, 3);
  assert.equal(queue.add('/docs/#section'), true);
  assert.equal(queue.add('/docs/?campaign=1#section'), true);
  assert.equal(queue.add('/new?x=1'), true);
  assert.equal(queue.count, 4);
  assert.equal(queue.add('/new#second'), true);
  assert.equal(queue.count, 5);
  assert.deepEqual([
    queue.next(), queue.next(), queue.next(), queue.next(), queue.next(), queue.next(),
  ], ['/', '/docs/', '/docs/?campaign=1', '/new?x=1', '/new', undefined]);
  assert.equal(queue.exceeded, false);
});

test('crawler refuses additional unique URLs and records a permanent failure signal', () => {
  const queue = createCrawlQueue(['/', '/a', '/a?repeat=1'], 3);
  assert.equal(queue.add('/b'), false);
  assert.equal(queue.exceeded, true);
  assert.equal(queue.count, 3);
  assert.equal(queue.length, 3);
  assert.equal(queue.add('/a#duplicate'), true);
  assert.equal(queue.add('/a?repeat=1#another'), true);
  assert.equal(queue.exceeded, true, 'duplicates never hide a previous overflow');
  assert.deepEqual([queue.next(), queue.next(), queue.next()], ['/', '/a', '/a?repeat=1']);
});

test('crawler enforces a finite production limit even with many distinct links', () => {
  const queue = createCrawlQueue(['/']);
  // Distinct query strings are separate crawl targets, but cannot bypass
  // the fixed site-wide request limit.
  for (let i = 0; i < MAX_CRAWL_URLS * 2; i++) queue.add('/pages/?view=' + i);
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


test('query-only navigation is a separate HTTP resource; anchors are not', () => {
  const queue = createCrawlQueue(['/docs/?view=all'], 3);
  assert.equal(queue.add('/docs/?view=all#section'), true);
  assert.equal(queue.add('/docs/?view=missing#section'), true);
  assert.equal(queue.add('/docs/'), true);
  assert.equal(queue.count, 3);
  assert.deepEqual([queue.next(), queue.next(), queue.next()],
    ['/docs/?view=all', '/docs/?view=missing', '/docs/']);
  assert.equal(queue.exceeded, false);
});
