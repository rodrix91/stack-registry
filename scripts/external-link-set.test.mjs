import test from 'node:test';
import assert from 'node:assert/strict';
import { createExternalLinkSet, externalUrlLogLabel, MAX_EXTERNAL_LINKS, validateHttpLink } from './external-link-set.mjs';

test('distinct external links are capped and truncation is reported', () => {
  const links = createExternalLinkSet(2);
  assert.equal(links.add('https://example.org/a'), true);
  assert.equal(links.add('https://example.org/b'), true);
  assert.equal(links.add('https://example.org/c'), false);
  assert.equal(links.size, 2);
  assert.equal(links.exceeded, true);
  assert.deepEqual(links.urls, ['https://example.org/a', 'https://example.org/b']);
});

test('duplicate links do not consume slots or trigger false truncation', () => {
  const links = createExternalLinkSet(1);
  for (let index = 0; index < 100; index++) {
    assert.equal(links.add('https://example.org/docs'), true);
  }
  assert.equal(links.size, 1);
  assert.equal(links.exceeded, false);
  assert.equal(links.add('https://other.example.org/docs'), false);
  assert.equal(links.add('https://example.org/docs'), true);
  assert.equal(links.size, 1);
  assert.equal(links.exceeded, true);
});

test('default capacity is bounded and accepts HTTP and HTTPS', () => {
  const links = createExternalLinkSet();
  assert.equal(links.maxLinks, MAX_EXTERNAL_LINKS);
  assert.ok(Number.isSafeInteger(MAX_EXTERNAL_LINKS) && MAX_EXTERNAL_LINKS > 0);
  assert.equal(links.add('http://example.org/'), true);
  assert.equal(links.add('https://example.org/'), true);
});

test('invalid limits and links fail rather than creating an unbounded queue', () => {
  for (const limit of [0, -1, 0.5, NaN, Infinity, '500']) {
    assert.throws(() => createExternalLinkSet(limit), /positive safe integer/);
  }
  const links = createExternalLinkSet(2);
  for (const url of [null, undefined, 42, '', '/relative', 'https://', 'http://', 'mailto:x@y.test', 'file:///tmp/a']) {
    assert.throws(() => links.add(url), /absolute HTTP\(S\) URL/);
  }
  assert.equal(links.size, 0);
  assert.equal(links.exceeded, false);
});

test('user-info URLs are refused without logging secrets or consuming inventory capacity', () => {
  const links = createExternalLinkSet(2);
  for (const unsafe of [
    'https://user:supersecret@example.org/',
    'https://user@example.org/docs',
    'https://:supersecret@example.org/docs',
    'https://@example.org/docs',
    'https://%75ser:%73ecret@example.org/docs',
  ]) {
    assert.throws(
      () => links.add(unsafe),
      (error) => error instanceof TypeError
        && /credentials are not allowed/.test(error.message)
        && !error.message.includes('supersecret')
        && !error.message.includes('example.org'),
      unsafe.replace(/\/\/.*@/, '//<redacted>@'),
    );
  }
  assert.equal(links.size, 0);
  assert.equal(links.exceeded, false);
  // An @ in a path, query or fragment is not URL user info.
  assert.equal(links.add('https://example.org/profile/@person'), true);
  assert.equal(links.add('https://example.org/?email=a@b'), true);
  assert.throws(() => links.add('https://user:supersecret@example.org/private'), /credentials/);
  assert.equal(links.size, 2);
  assert.equal(links.exceeded, false);
});

test('raw malformed HTTP links cannot be silently repaired by URL()', () => {
  const links = createExternalLinkSet(2);
  const ambiguous = [
    'https:///other.example/docs',
    'https:////other.example/docs',
    'https:other.example/docs',
    'https://other.example\\docs',
    'https://other.example/docs\ninjected',
    'https://other.example/\titem',
    ' https://other.example/docs',
    'https://?query',
    'https://#fragment',
    'https://',
    'http:///other.example/path',
  ];
  for (const value of ambiguous) {
    assert.throws(() => validateHttpLink(value), /absolute HTTP\(S\) URL/,
      'unmodified HTTP URL must be rejected');
    assert.throws(() => links.add(value), /absolute HTTP\(S\) URL/,
      'invalid link must not consume the bounded inventory');
  }
  assert.equal(links.size, 0);
  assert.equal(links.exceeded, false);
});

test('valid original HTTP links retain normal paths, percent encoding and fragment handling', () => {
  const links = createExternalLinkSet(4);
  for (const url of [
    'https://other.example/docs',
    'HTTP://other.example/docs',
    'https://docs.example.org:443/safe%20path#section',
    'http://other.example/?email=hello@there',
  ]) {
    assert.ok(validateHttpLink(url).hostname);
    assert.equal(links.add(url), true);
  }
  assert.equal(links.size, 4);
  assert.equal(links.exceeded, false);
});

test('equivalent HTTP URLs share one slot after strict raw-link validation', () => {
  const links = createExternalLinkSet(2);
  assert.equal(links.add('HTTP://EXAMPLE.ORG:80/docs#top'), true);
  assert.equal(links.add('http://example.org/docs#other'), true);
  assert.equal(links.add('http://example.org:80/docs'), true);
  assert.equal(links.add('https://DOCS.EXAMPLE.ORG:443/page?lang=en#start'), true);
  assert.equal(links.add('https://docs.example.org/page?lang=en#end'), true);
  assert.equal(links.size, 2);
  assert.equal(links.exceeded, false);
  assert.deepEqual(links.urls, [
    'http://example.org/docs',
    'https://docs.example.org/page?lang=en',
  ]);

  // Query parameters and schemes are part of the HTTP request identity.
  assert.equal(links.add('https://docs.example.org/page?lang=es'), false);
  assert.equal(links.exceeded, true);
  assert.equal(links.add('https://docs.example.org/page?lang=en#retry'), true);
  assert.equal(links.size, 2);
});

test('canonicalization cannot bypass malformed URL and credential checks', () => {
  const links = createExternalLinkSet(1);
  for (const url of [
    'HTTP:///example.org/path',
    'http://user:secret@EXAMPLE.ORG:80/path',
    'https://example.org\\unsafe',
  ]) {
    assert.throws(() => links.add(url), TypeError);
  }
  assert.equal(links.size, 0);
  assert.equal(links.exceeded, false);
});

test('rejects raw C1 controls and lone surrogates but accepts valid Unicode URLs', () => {
  const links = createExternalLinkSet(3);
  for (const malformed of [
    'https://example.org/path\u0080suffix',
    'https://example.org/path\u009fsuffix',
    'https://example.org/path\uD800suffix',
    'https://example.org/path\uDC00suffix',
  ]) {
    assert.throws(
      () => validateHttpLink(malformed),
      /absolute HTTP\(S\) URL/,
      JSON.stringify(malformed),
    );
    assert.throws(() => links.add(malformed), TypeError);
  }
  assert.equal(links.size, 0);
  assert.equal(links.add('https://example.org/emoji/😀'), true);
  assert.equal(links.add('https://example.org/encoded/%EF%BF%BD'), true);
  assert.deepEqual(links.urls, [
    'https://example.org/emoji/%F0%9F%98%80',
    'https://example.org/encoded/%EF%BF%BD',
  ]);
});

test('outbound probes reject local hostnames and IP literals without consuming slots', () => {
  const links = createExternalLinkSet(3);
  const privateTargets = [
    'http://127.0.0.1:8080/admin',
    'http://127.1/private',
    'http://0x7f000001/alias',
    'http://169.254.169.254/latest/meta-data/',
    'http://10.10.10.10/',
    'https://[::1]/',
    'https://[2001:4860:4860::8888]/',
    'https://localhost:4321/',
    'http://app.LOCAL/',
    'http://metadata.google.internal/',
    'http://printer.lan/',
    'http://router.home.arpa/',
  ];
  for (const target of privateTargets) {
    assert.throws(() => links.add(target), (error) =>
      error instanceof TypeError && error.code === 'UNSAFE_TARGET'
      && !error.message.includes(target), target);
  }
  assert.equal(links.size, 0);
  assert.equal(links.exceeded, false);
  assert.equal(links.add('https://docs.example.org/guide'), true);
  assert.equal(links.add('http://example.org:80/page'), true);
  assert.deepEqual(links.urls, [
    'https://docs.example.org/guide',
    'http://example.org/page',
  ]);
});

test('external link inventory refuses single-label DNS hosts without consuming capacity', () => {
  const links = createExternalLinkSet(2);
  for (const target of [
    'https://intranet/',
    'https://PRINTER.localhost:8443/admin',
    'http://metadata/latest/',
    'https://build-server:443/health',
    'https://internal-host./status',
    'HTTPS://BACKOFFICE/secret',
  ]) {
    assert.throws(
      () => links.add(target),
      (error) => error instanceof TypeError
        && error.code === 'UNSAFE_TARGET'
        && !error.message.includes(target),
      target,
    );
  }
  assert.equal(links.size, 0);
  assert.equal(links.exceeded, false);
  // Public multi-label hostnames still work, including a fully qualified
  // domain with a trailing root dot.
  assert.equal(links.add('https://docs.example.org/guide'), true);
  assert.equal(links.add('https://docs.example.org./guide'), true);
  assert.equal(links.size, 2);
});


test('healthcheck URL labels omit sensitive paths, query strings and userinfo', () => {
  const url = 'https://docs.example.org/private/access-token?api_key=secret-value#fragment-secret';
  const label = externalUrlLogLabel(url);
  assert.match(label, /^https:\/\/docs\.example\.org \[link [a-f0-9]{12}\]$/);
  assert.equal(externalUrlLogLabel(url), label, 'diagnostic ID must be stable');
  assert.notEqual(externalUrlLogLabel(url + '-different'), label);
  for (const secret of ['access-token', 'api_key', 'secret-value', 'fragment-secret']) {
    assert.equal(label.includes(secret), false, secret);
  }
  const invalid = externalUrlLogLabel('https://user:credential-secret@docs.example.org/secret');
  assert.match(invalid, /^\[invalid URL\] \[link [a-f0-9]{12}\]$/);
  assert.equal(invalid.includes('credential-secret'), false);
  assert.equal(invalid.includes('/secret'), false);
});
