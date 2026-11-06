import test from 'node:test';
import assert from 'node:assert/strict';
import { htmlValidatedTargets } from './html-link-targets.mjs';
import { validateFormActionTarget } from './form-action-policy.mjs';
import { htmlHrefSchemePolicy } from './html-link-schemes.mjs';

const site = 'https://stack-registry.example.org';
const page = site + '/docs/guide/';

test('form targets resolve against document base without making HTTP requests', () => {
  for (const [raw, expected] of [
    ['/send', site + '/send'],
    ['../submit?type=docs', site + '/docs/submit?type=docs'],
    ['#details', page + '#details'],
    ['https://public.example.org/inbox', 'https://public.example.org/inbox'],
    ['//public.example.org/form', 'https://public.example.org/form'],
  ]) assert.equal(validateFormActionTarget(raw, page, site), expected, raw);
  // Delegated mail/telephone navigation is intentionally allowed for links,
  // but a form submission must not silently send values to these handlers.
  assert.equal(htmlHrefSchemePolicy('mailto:team@example.org'), 'ignore');
  assert.equal(htmlHrefSchemePolicy('tel:+123456789'), 'ignore');
  for (const target of ['mailto:team@example.org', 'tel:+123456789']) {
    assert.throws(() => validateFormActionTarget(target, page, site),
      /unsupported scheme/, target);
  }
});

test('form submission targets fail closed on executable and unsupported schemes', () => {
  const actions = htmlValidatedTargets([
    '<form action="jav&#97;script:alert(1)" method="post"></form>',
    '<form action="data&colon;text/html,private"></form>',
    '<button formaction="vbscript:msgbox(1)">Send</button>',
    '<form action="file:///etc/passwd"></form>',
    '<form action="ftp://example.org/"></form>',
    '<form action="mail&#116;o:private@example.org" method="post"></form>',
    '<button formaction="tel&colon;+123456789">Send</button>',
    '<form action="MAILTO:records@example.org"></form>',
  ].join('')).formActions;
  assert.equal(actions.length, 8);
  for (const action of actions) {
    assert.throws(() => validateFormActionTarget(action, page, site),
      /unsupported scheme/, action);
  }
});

test('delegated form actions reject redaction-sensitive recipient addresses', () => {
  const privateAddress = 'private-recipient@example.org';
  for (const target of ['mailto:' + privateAddress, 'tel:+123456789']) {
    assert.throws(
      () => validateFormActionTarget(target, page, site),
      error => /unsupported scheme/.test(String(error))
        && !String(error).includes(privateAddress)
        && !String(error).includes('123456789'),
    );
  }
});

test('absolute and relative form actions reject ambiguous URL normalization', () => {
  for (const action of [
    'https:///evil.example.org', 'https:evil.example.org',
    '//', '//evil.example.org\\@good.example.org/',
    'https://user:secret@public.example.org/inbox',
    'https://public.example.org\\@private.example.org/',
    'https://public.example.org/has space',
    '/newline\npath', '/tab\tpath', '/escaped\u001b[31m',
    '/back\\slash', '\uD800', 'javascript\n:alert(1)',
    'https://public.example.org/' + 'A'.repeat(9000),
    '/' + 'A'.repeat(9000),
  ]) {
    assert.throws(() => validateFormActionTarget(action, page, site),
      undefined, JSON.stringify(action.slice(0, 80)));
  }
});

test('private external form hosts cannot bypass no-network policy', () => {
  for (const action of [
    'http://127.0.0.1/submit', 'http://[::1]/', 'http://169.254.169.254/latest',
    'http://metadata/', 'https://home.arpa/submit',
    'https://intranet.local/', '//localhost/submit',
  ]) assert.throws(() => validateFormActionTarget(action, page, site));
  // Local preview can still use an internal form without outside network.
  assert.equal(
    validateFormActionTarget('/send', 'http://127.0.0.1:4321/docs/', 'http://127.0.0.1:4321'),
    'http://127.0.0.1:4321/send',
  );
});

test('form validator does not echo credentials or tokens in thrown errors', () => {
  const secret = 'very-private-form-token';
  assert.throws(
    () => validateFormActionTarget('javascript:' + secret, page, site),
    (error) => !String(error).includes(secret),
  );
  assert.throws(
    () => validateFormActionTarget('https://u:' + secret + '@public.example.org/', page, site),
    (error) => !String(error).includes(secret),
  );
});
