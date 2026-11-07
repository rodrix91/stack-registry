// The public healthcheck only probes HTTP(S) destinations. A browser can
// still act on other URL schemes in a generated href/src, so they cannot be
// silently omitted from the health report. This helper never fetches URLs.
const SCHEME_PREFIX = /^([a-z][a-z0-9+.-]*):/i;

export function htmlHrefSchemePolicy(href) {
  if (typeof href !== 'string') throw new TypeError('HTML link must be a string');
  const match = SCHEME_PREFIX.exec(href);
  if (!match) {
    // Browsers remove leading C0/space and embedded TAB, CR and LF before
    // recognizing URL schemes. "java\t script:" with controls inside the
    // scheme must not be mistaken for a harmless relative URL.
    if (/[\u0000-\u0020]/u.test(href)) {
      const browserCandidate = href
        .replace(/[\t\n\r]/g, '')
        .replace(/^[\u0000-\u0020]+/u, '');
      if (SCHEME_PREFIX.test(browserCandidate)) return 'unsafe';
    }
    return 'check'; // ordinary relative, query-only, fragment or //host URL
  }
  const scheme = match[1].toLowerCase();
  // Browsers intentionally delegate these actions to mail/phone handlers.
  if (scheme === 'mailto' || scheme === 'tel') return 'ignore';
  if (scheme === 'http' || scheme === 'https') return 'check';
  // javascript:, data:, vbscript:, file:, blob:, ftp:, custom:, etc. cannot
  // be verified by an HTTP link checker and may be unsafe navigation.
  return 'unsafe';
}
