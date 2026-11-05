// Bound the healthcheck's internal-link crawl and de-duplicate URLs at enqueue.
// A broken site can expose an unlimited series of distinct links, while repeated
// navigation links should never consume more than one queue slot per URL.
// Query parameters can select different HTTP responses; fragments cannot.
export const MAX_CRAWL_URLS = 500;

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

  const add = (input) => {
    if (typeof input !== 'string' || !input.startsWith('/')) {
      throw new TypeError('Crawl path must begin with /');
    }
    // Keep the query: /?view=missing may fail even when / returns 200.
    // Remove only the fragment, which is never part of an HTTP request.
    const path = input.split('#', 1)[0] || '/';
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
    maxUrls,
  };
}
