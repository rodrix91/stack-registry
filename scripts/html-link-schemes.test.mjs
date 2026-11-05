import test from 'node:test';
import assert from 'node:assert/strict';
import { htmlLinkTargets } from './html-link-targets.mjs';
import { htmlHrefSchemePolicy } from './html-link-schemes.mjs';

test('external and local HTTP references remain subject to normal URL checks', () => {
  for (const href of [
    'https://example.org/docs', 'HTTP://example.org/', 'https:example.org',
    '//example.org/path', '/docs/intro', '../images/logo.svg',
    '?page=2', '#faq', '', 'report(v2).md', '/search?lang=es',
  ]) assert.equal(htmlHrefSchemePolicy(href), 'check', href);
});

test('mail and telephone links are intentionally not fetched or reported', () => {
  for (const href of [
    'mailto:info@example.org', 'MAILTO:TEAM@EXAMPLE.ORG',
    'tel:+1234567890', 'TeL:+591 4 000 000',
  ]) assert.equal(htmlHrefSchemePolicy(href), 'ignore', href);
});

test('executable, embedded and unsupported URI schemes fail closed', () => {
  for (const href of [
    'javascript:alert(1)', 'JaVaScRiPt:location.href="https://bad.example"',
    'data:text/html,<script>alert(1)</script>', 'DATA:image/svg+xml,PHN2Zz4=',
    'vbscript:msgbox(1)', 'file:///etc/passwd', 'blob:https://example.org/id',
    'ftp://example.org/file', 'ws://example.org/socket',
    'about:blank', 'chrome-extension://random/path', 'custom+handler:open',
  ]) assert.equal(htmlHrefSchemePolicy(href), 'unsafe', href);
});

test('HTML entity-encoded executable URL schemes are still rejected', () => {
  const html = `
    <a href="jav&#97;script:alert(1)">Inert label</a>
    <a href="data&colon;text/html,hello">Inert label</a>
    <a href="vbscript&#58;msgbox(1)">Legacy handler</a>
    <a href="mailto&colon;support@example.org">Contact</a>
    <a href="https&colon;&sol;&sol;example.org&sol;help">Help</a>
  `;
  const targets = htmlLinkTargets(html);
  assert.deepEqual(targets.map(htmlHrefSchemePolicy), [
    'unsafe', 'unsafe', 'unsafe', 'ignore', 'check',
  ]);
});

test('no user-controlled HTML link is echoed into classification errors', () => {
  assert.throws(() => htmlHrefSchemePolicy(null), /HTML link must be a string/);
  assert.equal(htmlHrefSchemePolicy('javascript:secret-token?key=private'), 'unsafe');
  assert.equal(htmlHrefSchemePolicy('secret-phrase-in-path'), 'check');
});
