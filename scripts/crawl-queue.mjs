// Bound the healthcheck's internal-link crawl and de-duplicate URLs at enqueue.
// A broken site can expose an unlimited series of distinct links, while repeated
// navigation links should never consume more than one queue slot per URL.
// Query parameters can select different HTTP responses; fragments cannot.
export const MAX_CRAWL_URLS = 500;
// A count limit alone permits hundreds of huge URLs discovered in a 2 MiB
// HTML page. Bound each queued HTTP request path, including its query.
export const MAX_CRAWL_PATH_BYTES = 8 * 1024;

export function createCrawlQueue(initialPaths = [], maxUrls = MAX_CRAWL_URLS) {
  if (!Number.isSafeInteger(maxUrls) || maxUrls < 1) {
    throw new RangeError('Crawl URL limit must be a positive safe integer');
  }
  if (!Array.isArray(initialPaths)) {
    throw new TypeError('Initial crawl paths must be an array');
  }

  const paths = [];
  const discovered = new Set();
  let exceeded = false;
  let oversized = false;

  const add = (input) => {
    if (typeof input !== 'string' || !input.startsWith('/')) {
      throw new TypeError('Crawl path must begin with /');
    }
    // Keep the query: /?view=missing may fail even when / returns 200.
    // Remove only the fragment, which is never part of an HTTP request.
    const path = input.split('#', 1)[0] || '/';
    // Fragments are never sent in HTTP requests, so exclude them from
    // the limit. URL() expands Unicode in the request path to percent-
    // encoded bytes; check both the input and the actual request spelling.
    if (Buffer.byteLength(path, 'utf8') > MAX_CRAWL_PATH_BYTES) {
      oversized = true;
      return false;
    }
    const canonical = new URL('https://example.invalid' + path);
    if (Buffer.byteLength(canonical.pathname + canonical.search, 'utf8') > MAX_CRAWL_PATH_BYTES) {
      oversized = true;
      return false;
    }
    if (discovered.has(path)) return true;
    if (discovered.size >= maxUrls) {
      exceeded = true;
      return false;
    }
    discovered.add(path);
    paths.push(path);
    return true;
  };

  for (const path of initialPaths) add(path);
  return {
    add,
    next: () => paths.shift(),
    get length() { return paths.length; },
    get count() { return discovered.size; },
    get exceeded() { return exceeded; },
    get oversized() { return oversized; },
    maxUrls,
  };
}
