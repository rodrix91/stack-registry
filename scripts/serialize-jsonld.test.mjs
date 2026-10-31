import test from 'node:test';
import assert from 'node:assert/strict';
import { serializeJsonLd } from '../src/serialize-jsonld.mjs';

test('untrusted metadata cannot terminate the JSON-LD script or inject tags', () => {
  const payload = [{
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Demo </ScRiPt><script>alert("injected")</script>',
    description: '<img src=x onerror=alert(1)> & <!-- comment -->',
    backticks: 'x' + String.fromCharCode(0x2028) + 'y' + String.fromCharCode(0x2029) + 'z',
    nested: [{ url: 'https://example.com/?q=<tag>&from=code' }],
  }];
  const encoded = serializeJsonLd(payload);
  assert.deepEqual(JSON.parse(encoded), payload, 'all original structured data survives');
  for (const forbidden of ['<', '>', '&', String.fromCharCode(0x2028), String.fromCharCode(0x2029)]) {
    assert.equal(encoded.includes(forbidden), false, 'HTML-sensitive character remains: ' + JSON.stringify(forbidden));
  }
  for (const escaped of [String.raw`\u003c`, String.raw`\u003e`, String.raw`\u0026`, String.raw`\u2028`, String.raw`\u2029`]) {
    assert.ok(encoded.includes(escaped), 'expected escaped code point ' + escaped);
  }
  const html = '<script type="application/ld+json">' + encoded + '</script>';
  assert.equal((html.match(/<\/script\s*>/gi) ?? []).length, 1, 'only the genuine script closing tag remains');
  assert.equal((html.match(/<script\b/gi) ?? []).length, 1, 'no injected executable script element remains');
});

test('plain JSON values preserve exact types, keys, and Unicode on roundtrip', () => {
  for (const payload of [
    null, true, false, 0, -0, 12.5, '', 'Unicode ✓ café',
    [], {}, { keys: ['a', 'b'], nested: { quote: '"', slash: '\\', nul: '\0' } },
  ]) {
    assert.deepEqual(JSON.parse(serializeJsonLd(payload)), JSON.parse(JSON.stringify(payload)));
  }
});

test('unserializable JSON-LD values fail rather than producing empty markup', () => {
  for (const value of [undefined, () => 'ignored', Symbol('hidden')]) {
    assert.throws(() => serializeJsonLd(value), /must serialize to JSON/);
  }
  const circular = {};
  circular.self = circular;
  assert.throws(() => serializeJsonLd(circular), TypeError);
});

test('literal line separators and case-insensitive closing tags stay inert', () => {
  for (const attack of ['</script>', '</ScRiPt>', '<SCRIPT SRC="//example.test/x.js"></SCRIPT>', '<!-- <script>']) {
    const json = serializeJsonLd({ text: attack });
    assert.equal(json.includes('<'), false);
    assert.deepEqual(JSON.parse(json), { text: attack });
    const html = '<script type="application/ld+json">' + json + '</script>';
    assert.equal((html.match(/<\/script\s*>/gi) ?? []).length, 1);
  }
});
