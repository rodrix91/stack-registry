import { isIP } from 'node:net';
import { createHash } from 'node:crypto';
// Bound the number of distinct external links a live healthcheck will probe.
// One 2 MiB page can contain thousands of unique URLs, otherwise generating
// an unbounded series of HTTP requests even with an internal crawl limit.
export const MAX_EXTERNAL_LINKS = 500;
// A bounded count still allows hundreds of multi-megabyte URLs. Cap both
// original UTF-8 input and URL()'s larger percent-encoded output before a
// healthcheck stores or fetches an outbound destination.
export const MAX_EXTERNAL_URL_BYTES = 8 * 1024;

function rejectOversizedUrl() {
  const error = new RangeError('HTTP link exceeds the configured URL byte limit');
  error.code = 'URL_TOO_LARGE';
  throw error;
}

export function validateHttpLink(url) {
  if (typeof url === 'string' && Buffer.byteLength(url, 'utf8') > MAX_EXTERNAL_URL_BYTES) {
    rejectOversizedUrl();
  }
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
  // URL() percent-encodes non-ASCII path/query text, expanding the URL
  // that will actually enter the inventory and reach the HTTP client.
  if (Buffer.byteLength(parsed.href, 'utf8') > MAX_EXTERNAL_URL_BYTES) {
    rejectOversizedUrl();
  }
  return parsed;
}

// This checker makes outbound requests to links found in generated pages.
// Limit its targets to public DNS hostnames, never direct IP addresses or
// local-only names. This also catches URL()'s normalized numeric IPv4 aliases.
// DNS resolution/rebinding still requires network-level egress controls.
export function validatePublicHttpLink(url) {
  const parsed = validateHttpLink(url);
  const hostname = parsed.hostname.toLowerCase();
  const unbracketed = hostname.startsWith('[') && hostname.endsWith(']')
    ? hostname.slice(1, -1) : hostname;
  const host = unbracketed.endsWith('.') ? unbracketed.slice(0, -1) : unbracketed;
  // Single-label names (such as "intranet" or "metadata") can resolve
  // through private DNS search domains. Never treat them as public targets.
  // RFC 8375 reserves the home.arpa zone apex as well as its descendants.
  // Rejecting only "*.home.arpa" still allows a direct probe to "home.arpa".
  if (isIP(host) || !host.includes('.') || host === 'localhost' || host === 'home.arpa'
      || ['.localhost', '.local', '.lan', '.internal', '.localdomain', '.home.arpa']
        .some((suffix) => host.endsWith(suffix))) {
    const error = new TypeError('External HTTP probe target must use a public DNS hostname');
    error.code = 'UNSAFE_TARGET';
    throw error;
  }
  return parsed;
}

// CI logs must not expose arbitrary URL path segments, query tokens, or userinfo.
// A short, stable digest still distinguishes failures on the same host.
export function externalUrlLogLabel(url) {
  let origin = '[invalid URL]';
  try { origin = validateHttpLink(url).origin; } catch { /* redact invalid inputs too */ }
  const id = createHash('sha256').update(String(url)).digest('hex').slice(0, 12);
  return `${origin} [link ${id}]`;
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
      const parsed = validatePublicHttpLink(url);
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

/**
 * Skip probing external links without skipping their safety checks.
 * --skip-external must never turn private, credential-bearing or malformed
 * HTTP destinations into a falsely clean healthcheck. Keep the inventory
 * empty in skip mode, so no external request is scheduled.
 */
export function considerExternalHttpLink(links, url, skipExternal = false) {
  if (typeof skipExternal !== 'boolean') {
    throw new TypeError('skipExternal must be a boolean');
  }
  if (skipExternal) {
    validatePublicHttpLink(url);
    return true;
  }
  return links.add(url);
}
