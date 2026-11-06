// Static validation for form submission targets. A POST-only endpoint may
// legitimately return 404 or 405 to GET/HEAD, so never probe it as a link.
// Reject malformed, credentialed, internal/private external and executable
// URL targets before a user enters data into the form.
import {
  MAX_EXTERNAL_URL_BYTES, validateHttpLink, validatePublicHttpLink,
} from './external-link-set.mjs';
import { htmlHrefSchemePolicy } from './html-link-schemes.mjs';

export function validateFormActionTarget(action, documentBase, siteUrl) {
  if (typeof action !== 'string') throw new TypeError('Form destination must be a string');
  const policy = htmlHrefSchemePolicy(action);
  // The browser delegates mail and telephone schemes to external handlers;
  // these are intentionally not HTTP submission destinations.
  if (policy === 'ignore') return null;
  if (policy === 'unsafe') throw new TypeError('Form destination uses an unsupported scheme');
  if (Buffer.byteLength(action, 'utf8') > MAX_EXTERNAL_URL_BYTES
      || /[\u0000-\u0020\u007f-\u009f\\]/u.test(action)
      || /[\uD800-\uDFFF]/u.test(action)) {
    throw new TypeError('Form destination has unsafe URL characters or length');
  }
  const base = new URL(documentBase);
  const rawAbsolute = action.startsWith('//') ? base.protocol + action : action;
  // Reject URL() repairs to malformed absolute and protocol-relative input.
  if (action.startsWith('//') || /^https?:/i.test(action)) validateHttpLink(rawAbsolute);
  const resolved = new URL(action, base);
  if (!['http:', 'https:'].includes(resolved.protocol)) {
    throw new TypeError('Form destination must use HTTP(S)');
  }
  // Check the actual URL after resolution as well, even for relative forms.
  validateHttpLink(resolved.href);
  if (resolved.origin !== new URL(siteUrl).origin) validatePublicHttpLink(resolved.href);
  return resolved.href;
}
