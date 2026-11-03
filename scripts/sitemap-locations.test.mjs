import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectSitemapLocations } from './sitemap-locations.mjs';

const base = 'https://stack.example/';
const index = (locs) => '<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
  locs.map((loc) => '<sitemap><loc>' + loc + '</loc></sitemap>').join('') + '</sitemapindex>';
const urls = (locs) => '<?xml version="1.0"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
  locs.map((loc) => '<url><loc>' + loc + '</loc></url>').join('') + '</urlset>';

test('reads local sitemap index and page locations, including percent encoded paths', () => {
  assert.deepEqual(inspectSitemapLocations(index(['https://stack.example/sitemap-0.xml']), base, 'sitemapindex'),
    { paths: ['/sitemap-0.xml'], problems: [] });
  assert.deepEqual(inspectSitemapLocations(urls(['https://stack.example/', 'https://stack.example/servers/example%20one/']), base, 'urlset'),
    { paths: ['/', '/servers/example%20one/'], problems: [] });
});

test('the sitemap root must be the actual document root, not a nested tag', () => {
  for (const [kind, valid] of [
    ['urlset', urls(['https://stack.example/'])],
    ['sitemapindex', index(['https://stack.example/sitemap-0.xml'])],
  ]) {
    // The old tag search found the expected root anywhere, even under a
    // wrapper that makes the XML document malformed or changes its root.
    const wrapped = valid.replace('<' + kind + ' ', '<wrapper><' + kind + ' ');
    const result = inspectSitemapLocations(wrapped, base, kind);
    assert.match(result.problems.join(' '), /expected .* root/, kind);
    const withValidComment = valid.replace(
      '<?xml version="1.0"?>',
      '<?xml version="1.0"?>\n<!-- published sitemap -->',
    ).replace(
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<?xml version="1.0" encoding="UTF-8"?>\n<!-- published sitemap -->',
    );
    assert.deepEqual(
      inspectSitemapLocations(withValidComment, base, kind).problems,
      [],
      kind + ' still permits an XML comment after its declaration',
    );
  }
});

test('a root name appearing inside a comment does not make another root valid', () => {
  const disguised = '<?xml version="1.0"?><wrapper><!-- <urlset> -->'
    + '<urlset><url><loc>https://stack.example/</loc></url></urlset>';
  const report = inspectSitemapLocations(disguised, base, 'urlset');
  assert.match(report.problems.join(' '), /expected urlset root/);
});

test('rejects repeated or nested XML roots without counting comments and CDATA', () => {
  for (const [kind, valid, extraLocation] of [
    ['urlset', urls(['https://stack.example/']), 'https://stack.example/second/'],
    ['sitemapindex', index(['https://stack.example/sitemap-0.xml']), 'https://stack.example/sitemap-1.xml'],
  ]) {
    // Both documents begin with the right root and end with its closing tag,
    // so the former start/end-only validator accepted their location entries.
    const siblings = valid.replace(
      '</' + kind + '>',
      '</' + kind + '><' + kind + '><loc>' + extraLocation + '</loc></' + kind + '>',
    );
    const nested = valid.replace(
      '</' + kind + '>',
      '<' + kind + '></' + kind + '></' + kind + '>',
    );
    for (const malformed of [siblings, nested]) {
      const result = inspectSitemapLocations(malformed, base, kind);
      assert.match(result.problems.join(' '), /exactly one .* root element/, kind);
    }

    // Markup-like characters inside comments and CDATA are *not* XML roots.
    for (const safeMarkup of [
      '<!-- <' + kind + '></' + kind + '> -->',
      '<![CDATA[<' + kind + '></' + kind + '>]]>',
    ]) {
      const harmless = valid.replace('</' + kind + '>', safeMarkup + '</' + kind + '>');
      assert.deepEqual(inspectSitemapLocations(harmless, base, kind).problems, [], kind);
    }
  }
});

test('rejects orphan or duplicate loc entries outside the expected XML entry structure', () => {
  const loneUrlLoc = '<?xml version="1.0"?><urlset><loc>https://stack.example/</loc></urlset>';
  const loneIndexLoc = '<?xml version="1.0"?><sitemapindex><loc>https://stack.example/sitemap-0.xml</loc></sitemapindex>';
  for (const [xml, kind] of [
    [loneUrlLoc, 'urlset'],
    [loneIndexLoc, 'sitemapindex'],
  ]) {
    const result = inspectSitemapLocations(xml, base, kind);
    assert.match(result.problems.join(' '), /locations must belong to exactly one/);
  }

  const duplicateInEntry = urls(['https://stack.example/']).replace(
    '</url>', '<loc>https://stack.example/second/</loc></url>',
  );
  assert.match(
    inspectSitemapLocations(duplicateInEntry, base, 'urlset').problems.join(' '),
    /locations must belong to exactly one url entry/,
  );

  const orphanAfterEntry = index(['https://stack.example/sitemap-0.xml']).replace(
    '</sitemapindex>', '<loc>https://stack.example/orphan.xml</loc></sitemapindex>',
  );
  assert.match(
    inspectSitemapLocations(orphanAfterEntry, base, 'sitemapindex').problems.join(' '),
    /locations must belong to exactly one sitemap entry/,
  );

  // Optional XML metadata inside an otherwise valid entry stays supported.
  const withLastmod = urls(['https://stack.example/']).replace(
    '</url>', '<lastmod>2026-11-03</lastmod></url>',
  );
  assert.deepEqual(inspectSitemapLocations(withLastmod, base, 'urlset'), {
    paths: ['/'], problems: [],
  });
});

test('rejects empty sitemap indexes and page files instead of reporting healthy XML', () => {
  assert.match(inspectSitemapLocations(index([]), base, 'sitemapindex').problems.join(' '), /no <loc>/);
  assert.match(inspectSitemapLocations(urls([]), base, 'urlset').problems.join(' '), /no <loc>/);
});

test('reports malformed absolute URLs without throwing', () => {
  for (const value of ['/sitemap-0.xml', 'not a URL', 'https://']) {
    const result = inspectSitemapLocations(index([value]), base, 'sitemapindex');
    assert.match(result.problems.join(' '), /not an absolute URL/, value);
    assert.deepEqual(result.paths, []);
  }
});

test('rejects noncanonical URLs instead of trusting URL parser repairs', () => {
  const normalizedByParser = [
    'https:stack.example/sitemap-0.xml',        // missing authority slashes
    'https:///stack.example/sitemap-0.xml',     // extra slash
    String.raw`https:\stack.example\sitemap-0.xml`, // backslash as separator
    'https://stack.example:443/sitemap-0.xml',  // redundant default port
    'https://stack.example/a/../sitemap-0.xml', // collapsed dot segment
    'https://stack.example/%2e%2e/sitemap-0.xml',
    'https://stack.example/site\nmap-0.xml',  // stripped control character
  ];
  for (const value of normalizedByParser) {
    const result = inspectSitemapLocations(index([value]), base, 'sitemapindex');
    assert.match(result.problems.join(' '), /not a canonical absolute URL/, JSON.stringify(value));
    assert.deepEqual(result.paths, [], JSON.stringify(value));
  }
  // Canonical paths, including encoded spaces, still pass in page sitemaps.
  assert.deepEqual(inspectSitemapLocations(
    urls(['https://stack.example/', 'https://stack.example/guide%20one/']),
    base, 'urlset',
  ), { paths: ['/', '/guide%20one/'], problems: [] });
});

test('never substitutes the configured host for external sitemap locations', () => {
  for (const value of ['https://other.example/sitemap-0.xml', 'http://stack.example/sitemap-0.xml']) {
    const result = inspectSitemapLocations(index([value]), base, 'sitemapindex');
    assert.match(result.problems.join(' '), /outside the configured site/, value);
    assert.deepEqual(result.paths, []);
  }
});

test('rejects duplicate paths, including duplicates on the sitemap index', () => {
  const loc = 'https://stack.example/sitemap-0.xml';
  assert.match(inspectSitemapLocations(index([loc, loc]), base, 'sitemapindex').problems.join(' '), /duplicate sitemap location/);
  const page = 'https://stack.example/directory/';
  assert.match(inspectSitemapLocations(urls([page, page]), base, 'urlset').problems.join(' '), /duplicate sitemap location/);
});

test('rejects noncanonical locations containing query, fragment or credentials', () => {
  for (const loc of [
    'https://stack.example/sitemap-0.xml?draft=1',
    'https://stack.example/sitemap-0.xml#old',
    'https://someone:secret@stack.example/sitemap-0.xml',
  ]) {
    assert.match(inspectSitemapLocations(index([loc]), base, 'sitemapindex').problems.join(' '), /credentials, a query or a fragment/, loc);
  }
});

test('distinguishes a sitemap index from an ordinary urlset', () => {
  const file = urls(['https://stack.example/directory/']);
  assert.match(inspectSitemapLocations(file, base, 'sitemapindex').problems.join(' '), /expected sitemapindex root/);
  assert.match(inspectSitemapLocations(index(['https://stack.example/directory/']), base, 'sitemapindex').problems.join(' '), /XML sitemap/);
});

test('rejects missing loc closing tags and malformed XML root', () => {
  const broken = '<?xml version="1.0"?><urlset><url><loc>https://stack.example/</url></urlset>';
  assert.match(inspectSitemapLocations(broken, base, 'urlset').problems.join(' '), /incomplete <loc>/);
  assert.match(inspectSitemapLocations('<urlset></urlset>', base, 'urlset').problems.join(' '), /XML declaration/);
});

test('does not accept fabricated loc elements in XML comments or CDATA', () => {
  const bogus = [
    '<?xml version="1.0"?><urlset><!-- <url><loc>https://stack.example/fake/</loc></url> --></urlset>',
    '<?xml version="1.0"?><urlset><![CDATA[<url><loc>https://stack.example/fake/</loc></url>]]></urlset>',
  ];
  for (const sample of bogus) {
    const result = inspectSitemapLocations(sample, base, 'urlset');
    assert.deepEqual(result.paths, []);
    assert.match(result.problems.join(' '), /no <loc>/);
  }
});

test('ignores fake commented locations next to real entries', () => {
  const sample = urls(['https://stack.example/']).replace(
    '</urlset>',
    '<!-- <url><loc>https://stack.example/fake/</loc></url> --></urlset>',
  );
  assert.deepEqual(inspectSitemapLocations(sample, base, 'urlset'), {
    paths: ['/'], problems: [],
  });
});

test('comment or CDATA removal cannot fabricate loc element names', () => {
  for (const inserted of ['<!-- text -->', '<![CDATA[ignored]]>']) {
    const fakeOpening = '<?xml version="1.0"?><urlset><url><lo'
      + inserted + 'c>https://stack.example/fabricated/</loc></url></urlset>';
    const result = inspectSitemapLocations(fakeOpening, base, 'urlset');
    assert.deepEqual(result.paths, [], 'never index a tag assembled across ' + inserted);
    assert.match(result.problems.join(' '), /no <loc>/);

    const fakeClosing = '<?xml version="1.0"?><urlset><url>'
      + '<loc>https://stack.example/fabricated/</lo'
      + inserted + 'c></url></urlset>';
    const closingResult = inspectSitemapLocations(fakeClosing, base, 'urlset');
    assert.deepEqual(closingResult.paths, []);
    assert.match(closingResult.problems.join(' '), /incomplete <loc>/);
  }

  // Real locations are unaffected by adjacent comments or CDATA nodes.
  const valid = urls(['https://stack.example/']).replace(
    '<url>', '<url><!-- metadata --><![CDATA[ignored text]]>',
  );
  assert.deepEqual(inspectSitemapLocations(valid, base, 'urlset'), {
    paths: ['/'], problems: [],
  });
});

test('rejects malformed XML comment/CDATA instead of reading disguised locs', () => {
  for (const bad of [
    '<?xml version="1.0"?><urlset><url><loc>https://stack.example/</loc></url><!-- broken</urlset>',
    '<?xml version="1.0"?><urlset><url><loc>https://stack.example/</loc></url><![CDATA[broken</urlset>',
  ]) {
    const result = inspectSitemapLocations(bad, base, 'urlset');
    assert.match(result.problems.join(' '), /malformed XML comment or CDATA/);
  }
});
