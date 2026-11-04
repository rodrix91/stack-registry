// Bound the number of distinct external links a live healthcheck will probe.
// One 2 MiB page can contain thousands of unique URLs, otherwise generating
// an unbounded series of HTTP requests even with an internal crawl limit.
export const MAX_EXTERNAL_LINKS = 500;

export function createExternalLinkSet(maxLinks = MAX_EXTERNAL_LINKS) {
  if (!Number.isSafeInteger(maxLinks) || maxLinks < 1) {
    throw new RangeError('External link limit must be a positive safe integer');
  }
  const links = new Set();
  let exceeded = false;

  return {
    add(url) {
      if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
        throw new TypeError('External link must be an absolute HTTP(S) URL');
      }
      // Validate the authority as well as the prefix: https:/// is not a
      // usable link, even though it looks like an HTTP(S) URL.
      try {
        const parsed = new URL(url);
        if (!parsed.hostname || !['http:', 'https:'].includes(parsed.protocol)) {
          throw new TypeError('Invalid URL origin');
        }
      } catch {
        throw new TypeError('External link must be an absolute HTTP(S) URL');
      }
      // Repeated navigation and footer links must not exhaust the limit.
      if (links.has(url)) return true;
      if (links.size >= maxLinks) {
        exceeded = true;
        return false;
      }
      links.add(url);
      return true;
    },
    get size() { return links.size; },
    get exceeded() { return exceeded; },
    get urls() { return [...links]; },
    maxLinks,
  };
}
