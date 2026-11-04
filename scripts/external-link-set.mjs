// Bound the number of distinct external links a live healthcheck will probe.
// One 2 MiB page can contain thousands of unique URLs, otherwise generating
// an unbounded series of HTTP requests even with an internal crawl limit.
export const MAX_EXTERNAL_LINKS = 500;

export function validateHttpLink(url) {
  // URL() accepts and repairs ambiguous inputs such as https:///host,
  // backslash separators and embedded newlines. Inspect the original bytes
  // before relying on its normalized result, including for same-site links.
  // Also reject lone UTF-16 surrogates: URL() silently replaces them with
  // U+FFFD. The /u flag leaves valid emoji surrogate pairs untouched.
  if (typeof url !== 'string'
      || !/^https?:\/\/[^/?#\\]+/i.test(url)
      || /[\u0000-\u0020\u007f-\u009f\\]/u.test(url)
      || /[\uD800-\uDFFF]/u.test(url)) {
    throw new TypeError('External link must be an absolute HTTP(S) URL');
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new TypeError('External link must be an absolute HTTP(S) URL');
  }
  if (!parsed.hostname || !['http:', 'https:'].includes(parsed.protocol)) {
    throw new TypeError('External link must be an absolute HTTP(S) URL');
  }
  // Never include the rejected URL in an exception. It may contain a secret.
  if (parsed.username || parsed.password || /^https?:\/\/[^/?#]*@/i.test(url)) {
    throw new TypeError('External link credentials are not allowed');
  }
  return parsed;
}

export function createExternalLinkSet(maxLinks = MAX_EXTERNAL_LINKS) {
  if (!Number.isSafeInteger(maxLinks) || maxLinks < 1) {
    throw new RangeError('External link limit must be a positive safe integer');
  }
  const links = new Set();
  let exceeded = false;

  return {
    add(url) {
      // Canonicalize before deduplicating so equivalent spellings (host case,
      // default ports and fragment-only differences) count as one HTTP request.
      // validateHttpLink must still inspect the raw input before URL() repairs it.
      const parsed = validateHttpLink(url);
      parsed.hash = '';
      const href = parsed.href;
      if (links.has(href)) return true;
      if (links.size >= maxLinks) {
        exceeded = true;
        return false;
      }
      links.add(href);
      return true;
    },
    get size() { return links.size; },
    get exceeded() { return exceeded; },
    get urls() { return [...links]; },
    maxLinks,
  };
}
