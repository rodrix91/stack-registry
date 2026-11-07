// A 200 response from a different origin is not proof the configured site
// serves its own content. Allow same-origin redirects, but fail closed when
// fetching internal pages redirects to a different host or protocol.
export function internalRedirectProblem(requestUrl, finalUrl, baseUrl) {
  let requested;
  let base;
  try {
    requested = new URL(requestUrl);
    base = new URL(baseUrl);
  } catch {
    return 'internal request has no valid URL or configured origin';
  }
  if (requested.origin !== base.origin) return null;

  let final;
  try {
    final = new URL(finalUrl);
  } catch {
    return 'internal response has no valid final URL';
  }
  return final.protocol === requested.protocol && final.origin === requested.origin
    ? null
    : 'internal request redirected outside the configured origin';
}
