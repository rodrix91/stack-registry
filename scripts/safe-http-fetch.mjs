// Follow public HTTP redirects without probing local/unsafe destinations.
// The live healthcheck can discover arbitrary links, so validate each hop
// before making a request rather than trusting fetch()'s automatic redirects.
import { validateHttpLink, validatePublicHttpLink } from './external-link-set.mjs';

export const MAX_PROBE_REDIRECTS = 5;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

function probeError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

export async function fetchWithSafeRedirects(url, options, baseUrl, fetcher = fetch) {
  const baseOrigin = new URL(baseUrl).origin;
  const originallyInternal = new URL(url).origin === baseOrigin;
  let current = url;

  for (let redirects = 0; redirects <= MAX_PROBE_REDIRECTS; redirects++) {
    const parsed = validateHttpLink(current);
    // Internal checks must never be satisfied by a redirect to another origin.
    if (originallyInternal && parsed.origin !== baseOrigin) {
      throw probeError('CROSS_ORIGIN_REDIRECT', 'Internal probe redirected to another origin');
    }
    if (parsed.origin !== baseOrigin) validatePublicHttpLink(current);

    const response = await fetcher(current, { ...options, redirect: 'manual' });
    const location = response.headers.get('location');
    if (!REDIRECTS.has(response.status) || !location) return response;

    // Release each intermediate body before following its Location header.
    try { await response.body?.cancel(); } catch { /* best effort */ }
    if (redirects === MAX_PROBE_REDIRECTS) {
      throw probeError('TOO_MANY_REDIRECTS', 'HTTP probe exceeded redirect limit');
    }

    let next;
    try {
      // URL() can repair malformed absolute redirect targets. Inspect the
      // original spelling first, including protocol-relative Locations.
      if (/^https?:/i.test(location)) validateHttpLink(location);
      if (location.startsWith('//')) validateHttpLink(parsed.protocol + location);
      next = new URL(location, current);
      if (!['http:', 'https:'].includes(next.protocol)) throw new TypeError();
    } catch {
      throw probeError('UNSAFE_REDIRECT', 'HTTP probe encountered an invalid redirect destination');
    }
    current = next.href;
  }
  throw probeError('TOO_MANY_REDIRECTS', 'HTTP probe exceeded redirect limit');
}
