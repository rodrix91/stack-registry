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
  let requestOptions = options;

  for (let redirects = 0; redirects <= MAX_PROBE_REDIRECTS; redirects++) {
    let parsed;
    try {
      parsed = validateHttpLink(current);
    } catch (error) {
      // An unsafe Location must be a hard healthcheck failure, not a generic
      // TypeError that the external-link reporter treats as a warning.
      // Keep the rejected URL and any embedded credentials out of diagnostics.
      if (redirects > 0) {
        throw probeError('UNSAFE_REDIRECT', 'HTTP probe encountered an invalid redirect destination');
      }
      throw error;
    }
    // Internal checks must never be satisfied by a redirect to another origin.
    if (originallyInternal && parsed.origin !== baseOrigin) {
      throw probeError('CROSS_ORIGIN_REDIRECT', 'Internal probe redirected to another origin');
    }
    // A configurable local preview origin is trusted only for requests that
    // started inside that preview. External probes must still reject private
    // destinations even if a redirect happens to match the configured base.
    if (!originallyInternal || parsed.origin !== baseOrigin) {
      validatePublicHttpLink(current);
    }

    const response = await fetcher(current, { ...requestOptions, redirect: 'manual' });
    const location = response.headers.get('location');
    if (!REDIRECTS.has(response.status) || !location) return response;

    // Release each intermediate body before following its Location header.
    try { await response.body?.cancel(); } catch { /* best effort */ }
    if (redirects === MAX_PROBE_REDIRECTS) {
      throw probeError('TOO_MANY_REDIRECTS', 'HTTP probe exceeded redirect limit');
    }

    let next;
    try {
      // URL() silently trims ASCII whitespace and repairs backslashes even
      // in relative Location values. Refuse ambiguous raw targets before
      // resolution so a healthcheck never probes a different URL from the
      // one supplied by the remote server. Accept encoded spaces (%20).
      if (/[\u0000-\u0020\u007f-\u009f\\]/u.test(location)
          || /[\uD800-\uDFFF]/u.test(location)) {
        throw new TypeError();
      }
      // URL() can repair malformed absolute redirect targets. Inspect the
      // original spelling first, including protocol-relative Locations.
      if (/^https?:/i.test(location)) validateHttpLink(location);
      if (location.startsWith('//')) validateHttpLink(parsed.protocol + location);
      next = new URL(location, current);
      if (!['http:', 'https:'].includes(next.protocol)) throw new TypeError();
    } catch {
      throw probeError('UNSAFE_REDIRECT', 'HTTP probe encountered an invalid redirect destination');
    }
    // This function probes pages, it is not a general-purpose redirecting
    // write client. Replaying POST/PUT/PATCH/DELETE on any redirect, even
    // within the same origin, could duplicate a side effect or send a request
    // payload to an unintended endpoint. Restrict follow-ups to read-only
    // methods; the initial response is still returned if it did not redirect.
    const method = String(requestOptions?.method ?? 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      throw probeError('UNSAFE_REDIRECT', 'HTTP probe refused to replay a non-read-only request');
    }
    if (next.origin !== parsed.origin) {
      // A public site can redirect to a different public hostname. Never
      // replay arbitrary request headers (Authorization, API keys, cookies,
      // custom secrets), body data or referrer across that trust boundary.
      // Keep only the harmless read-only method and cancellation signal.
      // These restrictions persist even if a later hop returns to the origin.
      requestOptions = {
        method,
        signal: requestOptions?.signal,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      };
    }
    current = next.href;
  }
  throw probeError('TOO_MANY_REDIRECTS', 'HTTP probe exceeded redirect limit');
}
