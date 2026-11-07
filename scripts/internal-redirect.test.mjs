import test from 'node:test';
import assert from 'node:assert/strict';
import { internalRedirectProblem } from './internal-redirect.mjs';

const BASE = 'https://registry.example.test';

test('internal responses may redirect within the configured origin', () => {
  assert.equal(internalRedirectProblem(
    BASE + '/old', BASE + '/new?view=all', BASE,
  ), null);
  assert.equal(internalRedirectProblem(
    BASE + '/page', 'https://registry.example.test/page/', BASE,
  ), null);
});

test('redirects to another host or protocol cannot pass internal health checks', () => {
  for (const finalUrl of [
    'https://unrelated.example.test/healthy',
    'https://registry.example.test.evil.test/',
    'http://registry.example.test/',
    'https://registry.example.test:444/',
  ]) {
    assert.match(
      internalRedirectProblem(BASE + '/api/listings.json', finalUrl, BASE),
      /redirected outside/,
      finalUrl,
    );
  }
});

test('missing final URL is not accepted as evidence of a healthy response', () => {
  for (const value of ['', '/relative', 'not a URL']) {
    assert.match(internalRedirectProblem(BASE + '/', value, BASE), /valid final URL/);
  }
});

test('external newsletter, checkout and link requests may redirect normally', () => {
  assert.equal(internalRedirectProblem(
    'https://checkout.example.test/payment',
    'https://payment.example.test/processor',
    BASE,
  ), null);
});

test('invalid request and configured base URLs are controlled validation failures', () => {
  for (const bad of ['', '/relative', 'not a URL']) {
    assert.match(internalRedirectProblem(bad, BASE + '/new', BASE), /valid URL or configured origin/);
    assert.match(internalRedirectProblem(BASE + '/old', BASE + '/new', bad), /valid URL or configured origin/);
  }
});

test('a blob URL inherits its creator origin but is not an HTTP redirect target', () => {
  assert.match(internalRedirectProblem(
    BASE + '/old', 'blob:https://registry.example.test/resource', BASE,
  ), /redirected outside/);
});
