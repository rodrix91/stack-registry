import test from 'node:test';
import assert from 'node:assert/strict';
import { htmlDocumentLinks, htmlLinkTargets, htmlValidatedTargets, isSameDocumentFragmentLink, resolveHtmlDocumentBase } from './html-link-targets.mjs';

test('finds exact href/src attributes regardless of HTML quoting or case', () => {
  assert.deepEqual(htmlLinkTargets(`
    <A HREF='/about/'>About</A><img SRC=/img/logo.svg>
    <a class='x' href="/pricing/?plan=1">Pricing</a>
    <source srcset="/one.png 1x, /two.png 2x" src='/fallback.png'>
  `), ['/about/', '/img/logo.svg', '/pricing/?plan=1', '/one.png', '/two.png', '/fallback.png']);
});

test('does not mistake comments, data attributes, or plain text for links', () => {
  assert.deepEqual(htmlLinkTargets(`
    <!-- <a href="/comment/"> --><div data-href="/tracking/" data-src='/data/'>
    <p title='href="/title/"'>text</p><a name='just-an-anchor'>x</a>
    <a href='/real/'>Live</a>
  `), ['/real/']);
});

test('ignores tags inside script, style, textarea, template, and title content', () => {
  assert.deepEqual(htmlLinkTargets(`
    <script src='/real-script.js'>const html = '<a href="/fake/">';</script>
    <style>.x:before{content:'<img src="/css-fake.png">'}</style>
    <textarea><a href='/textarea-fake/'>No</a></textarea>
    <template><img src='/template-fake.png'></template>
    <title><a href='/title-fake/'>No</a></title>
    <svg><![CDATA[<a href='/cdata-fake/'>]]></svg>
    <a href='/real/'>Yes</a>
  `), ['/real-script.js', '/real/']);
});


test('a trailing slash does not self-close HTML raw-text or template elements', () => {
  const html = `
    <script SRC="/live-script.js" />
      const example = '<a href="/fake-script/">broken</a>';
    </script>
    <style />.x::after { content: '<img src="/fake-style.svg">'; }</style>
    <textarea /><a href="/fake-textarea/">example</a></textarea>
    <title /><img src="/fake-title.svg"></title>
    <template /><a href="/fake-template/">example</a></template>
    <a href="/real-page/">Valid</a><img src="/real-image.svg">
  `;
  assert.deepEqual(htmlLinkTargets(html), [
    '/live-script.js', '/real-page/', '/real-image.svg',
  ]);
});

test('an unclosed slash-terminated script hides subsequent fake links through end-of-file', () => {
  assert.deepEqual(htmlLinkTargets(`
    <a href="/before/">Before</a>
    <script />const snippet = '<a href="/invented/">Not navigable</a>';
    <a href="/also-inert/">Still script content</a>
  `), ['/before/']);
});


test('whitespace after an end-tag slash never terminates inert HTML content', () => {
  for (const tag of ['script', 'style', 'textarea', 'title', 'template']) {
    const html = `<${tag}>`
      + `invalid marker "</ ${tag}>" and <a href="/invented/">fake</a>`
      + `</${tag}>`
      + '<a href="/real/">valid</a>';
    assert.deepEqual(htmlLinkTargets(html), ['/real/'], tag);
  }
});

test('newline after raw-text end-tag slash is inert until a valid closer', () => {
  const html = '<script src="/real-script.js">'
    + '"</' + String.fromCharCode(10) + 'script>"<img src="/fabricated.png">'
    + '</script><a href="/after/">valid</a>';
  assert.deepEqual(htmlLinkTargets(html), ['/real-script.js', '/after/']);
});

test('valid end tags can include whitespace after the tag name', () => {
  const html = '<script>const foo = "<a href=/fake>";</script   >'
    + '<a href="/real/">valid</a>';
  assert.deepEqual(htmlLinkTargets(html), ['/real/']);
});

test('preserves quoted greater-than symbols and decodes HTML URL entities', () => {
  assert.deepEqual(htmlLinkTargets(`
    <a title='a > b' href='/search/?q=one&amp;sort=two'>Search</a>
    <img src='/team&#38;partners.svg'>
    <a href='/quoted?value=&quot;ok&quot;'>Quote</a>
  `), ['/search/?q=one&sort=two', '/team&partners.svg', '/quoted?value="ok"']);
});

test('handles malformed input without inventing links or looping forever', () => {
  assert.deepEqual(htmlLinkTargets('<!-- <img src="/hidden">'), []);
  assert.deepEqual(htmlLinkTargets('<script>var x="<img src=/hidden>"'), []);
  assert.deepEqual(htmlLinkTargets('plain < and <<a href="/yes">'), ['/yes']);
  assert.deepEqual(htmlLinkTargets('<a href="/unfinished'), []);
  assert.throws(() => htmlLinkTargets(null), /must be a string/);
});

test('HTML attribute URLs decode decimal and hexadecimal references without semicolons', () => {
  assert.deepEqual(htmlLinkTargets(`
    <a href='/team&#38partners/'>Team</a>
    <img src="/icons&#x26partners.svg">
    <a href=/docs&#x2fpath>Guide</a>
    <a href='/section&#35heading'>Section</a>
  `), ['/team&partners/', '/icons&partners.svg', '/docs/path', '/section#heading']);
});

test('legacy named HTML references respect ambiguous attribute suffixes', () => {
  assert.deepEqual(htmlLinkTargets(`
    <a href='/search?x=1&amp&y=2'>Search</a>
    <a href='/literal?x=&amp=2'>Literal equals</a>
    <a href='/literal?x=&ampvalue'>Literal word</a>
    <a href='/name?x=&quot'>Quote</a>
    <img src='/icons&amp'>
  `), [
    '/search?x=1&&y=2',
    '/literal?x=&amp=2',
    '/literal?x=&ampvalue',
    '/name?x="',
    '/icons&',
  ]);
});

test('unknown and malformed references are not invented or decoded twice', () => {
  assert.deepEqual(htmlLinkTargets(`
    <a href='/a&unknown;raw'>Unknown</a>
    <a href='/a&apos'>Apostrophe requires a terminator</a>
    <a href='/a&amp;#35;anchor'>Single pass</a>
    <a href='/a&#xD800;invalid'>Invalid scalar</a>
    <a href='/a&#x110000;invalid'>Out of range</a>
  `), [
    '/a&unknown;raw',
    '/a&apos',
    '/a&#35;anchor',
    '/a\ufffdinvalid',
    '/a\ufffdinvalid',
  ]);
});

test('invalid HTML numeric references use the browser replacement character', () => {
  assert.deepEqual(htmlLinkTargets(`
    <a href='/null&#0;'>Null</a>
    <a href='/surrogate&#xD800;'>Surrogate</a>
    <a href='/out-of-range&#x110000;'>Out of range</a>
    <a href='/enormous&#999999999999999999999999;'>Huge</a>
    <a href='/no-digits&#x;'>Not numeric</a>
  `), [
    '/null\uFFFD',
    '/surrogate\uFFFD',
    '/out-of-range\uFFFD',
    '/enormous\uFFFD',
    '/no-digits&#x;',
  ]);
});

test('legacy C1 numeric HTML references match Windows-1252 browser decoding', () => {
  assert.deepEqual(htmlLinkTargets(`
    <a href='/price&#128;today'>Euro</a>
    <a href='/mark&#x99;rights'>Trademark</a>
    <a href='/name&#159;'>Latin Y diaeresis</a>
    <a href='/unmapped&#x81;'>Unmapped control</a>
  `), [
    '/price€today',
    '/mark™rights',
    '/nameŸ',
    '/unmapped\u0081',
  ]);
});

test('HTML named URL punctuation decodes before classifying internal or external links', () => {
  assert.deepEqual(htmlLinkTargets(`
    <a href="https&colon;&sol;&sol;example.org&sol;help&quest;lang&equals;es&amp;page&equals;2">External</a>
    <img src="/assets&sol;team&period;svg">
    <a href="/price&percnt;20&num;section">Fragment</a>
    <a href="/users&sol;name&commat;host&semi;plus&plus;x">Escaped punctuation</a>
    <a href="/report&lpar;2026&rpar;">Report</a>
  `), [
    'https://example.org/help?lang=es&page=2',
    '/assets/team.svg',
    '/price%20#section',
    '/users/name@host;plus+x',
    '/report(2026)',
  ]);
});

test('non-legacy named entities require exact casing and terminating semicolons', () => {
  assert.deepEqual(htmlLinkTargets(`
    <a href="/literal&colon">No semicolon</a>
    <a href="/literal&COLON;">Wrong case</a>
    <a href="/literal&solnext">Partial prefix</a>
    <a href="/literal&unknown;">Unknown name</a>
    <a href="/encoded&amp;colon;">No second decoding pass</a>
  `), [
    '/literal&colon',
    '/literal&COLON;',
    '/literal&solnext',
    '/literal&unknown;',
    '/encoded&colon;',
  ]);
});

test('HTML named whitespace references are decoded, not silently classified as safe', () => {
  assert.deepEqual(htmlLinkTargets(`
    <a href="https&colon;&sol;&sol;example.org&Tab;secret">Tab</a>
    <a href="https&colon;&sol;&sol;example.org&NewLine;secret">Newline</a>
    <a href="/literal&tab;">Wrong case</a>
  `), [
    'https://example.org\tsecret',
    'https://example.org\nsecret',
    '/literal&tab;',
  ]);
});

test('legacy named HTML entities use exact spellings, never arbitrary case folding', () => {
  assert.deepEqual(htmlLinkTargets(`
    <a href='/lower&amp;item'>Lowercase amp</a>
    <a href='/upper&AMP;item'>Uppercase amp</a>
    <a href='/mixed&aMp;item'>Mixed-case amp is not defined</a>
    <a href='/lower&lt;item'>Lowercase less than</a>
    <a href='/upper&LT;item'>Uppercase less than</a>
    <a href='/other&Lt;item'>Different named entity</a>
    <img src='/lower&gt;item'>
    <img src='/upper&GT;item'>
    <img src='/other&Gt;item'>
    <a href='/literal&APOS;item'>Undefined uppercase apos</a>
  `), [
    '/lower&item',
    '/upper&item',
    '/mixed&aMp;item',
    '/lower<item',
    '/upper<item',
    '/other≪item',
    '/lower>item',
    '/upper>item',
    '/other≫item',
    '/literal&APOS;item',
  ]);
});

test('semicolon-free aliases match only their allowed HTML named spellings', () => {
  assert.deepEqual(htmlLinkTargets(`
    <a href='/yes&AMP'>Legacy uppercase amp</a>
    <a href='/yes&LT'>Legacy uppercase less-than</a>
    <a href='/no&Lt'>Case-sensitive non-legacy token</a>
    <a href='/no&Gt'>Case-sensitive non-legacy token</a>
    <a href='/no&AmP'>Undefined mixed-case spelling</a>
    <a href='/no&AMP=1'>Attribute ambiguity</a>
  `), [
    '/yes&',
    '/yes<',
    '/no&Lt',
    '/no&Gt',
    '/no&AmP',
    '/no&AMP=1',
  ]);
});

test('nonfunctional href and src attributes do not create fabricated HTTP targets', () => {
  assert.deepEqual(htmlLinkTargets(`
    <div href="/not-a-link/" src="/not-an-image/"></div>
    <span href="/wrong/" src="/wrong.png">Not a resource</span>
    <p src="/wrong.txt" href="/wrong-page">Text</p>
    <meta href="/wrong/" src="/wrong.ico">
    <img href="/wrong/" src="/real-image.png">
    <a src="/wrong.js" href="/real-link/">Real navigation</a>
    <script href="/wrong/" src="/real.js"></script>
    <link src="/wrong.js" href="/real.css">
  `), [
    '/real-image.png', '/real-link/', '/real.js', '/real.css',
  ]);
});

test('input src is active only for image controls regardless of attribute order', () => {
  assert.deepEqual(htmlLinkTargets(`
    <input src="/not-loaded.png">
    <input type="text" src="/inert-text.png">
    <input type="hidden" src="/inert-hidden.png">
    <input type="submit" src="/inert-submit.png">
    <input src="/button-a.png" type="image">
    <input TYPE="IMAGE" src="/button-b.png">
    <input type="image" src="/button-c.png">
    <input src="/button-d.png" type="ima&#x67;e">
  `), ['/button-a.png', '/button-b.png', '/button-c.png', '/button-d.png']);
});

test('HTML and SVG elements with actual href or src keep their live targets', () => {
  assert.deepEqual(htmlLinkTargets(`
    <base href="/base/">
    <area href="/map/">
    <iframe src="/frame/"></iframe>
    <audio src="/sound.mp3"></audio>
    <video src="/movie.mp4"></video>
    <source src="/fallback.webm">
    <track src="/captions.vtt">
    <embed src="/document.pdf">
    <input type="image" src="/submit.png">
    <svg><use href="/icons.svg#check"></use><image href="/diagram.svg"></image></svg>
  `), [
    '/map/', '/frame/', '/sound.mp3', '/movie.mp4',
    '/fallback.webm', '/captions.vtt', '/document.pdf', '/submit.png',
    '/icons.svg#check', '/diagram.svg',
  ]);
});

test('first HTML base href determines how page-relative links resolve', () => {
  const html = `
    <head>
      <script>const sample = '<base href="https://fake.example/">';</script>
      <template><base href="https://template.example/"></template>
      <base href="https&colon;&sol;&sol;cdn.example.test&sol;docs&sol;">
      <base href="https://ignored.example/">
    </head>
    <body>
      <a href="guide/">Guide</a>
      <img src="/assets/logo.png">
      <a href="#contents">Contents</a>
    </body>
  `;
  const document = htmlDocumentLinks(html);
  assert.deepEqual(document, {
    baseHref: 'https://cdn.example.test/docs/',
    links: ['guide/', '/assets/logo.png', '#contents'],
  });
  const base = resolveHtmlDocumentBase('https://registry.example.test/section/page/', document.baseHref);
  assert.equal(base, 'https://cdn.example.test/docs/');
  assert.equal(new URL(document.links[0], base).href, 'https://cdn.example.test/docs/guide/');
  assert.equal(new URL(document.links[1], base).href, 'https://cdn.example.test/assets/logo.png');
  assert.equal(new URL(document.links[2], base).href, 'https://cdn.example.test/docs/#contents');
  assert.deepEqual(htmlLinkTargets(html), document.links);
});

test('empty first base href wins and a local relative base resolves from page URL', () => {
  const page = 'https://registry.example.test/section/page/';
  assert.deepEqual(htmlDocumentLinks(
    '<base href=""><base href="https://wrong.example/"><a href="guide/">Guide</a>',
  ), { baseHref: '', links: ['guide/'] });
  assert.equal(resolveHtmlDocumentBase(page, ''), page);
  assert.equal(resolveHtmlDocumentBase(page, null), page);
  assert.equal(resolveHtmlDocumentBase(page, '../docs/'),
    'https://registry.example.test/section/docs/');
  assert.equal(resolveHtmlDocumentBase(page, '//media.example.test/public/'),
    'https://media.example.test/public/');
  assert.deepEqual(htmlDocumentLinks(
    '<base href="/unfinished"',
  ), { baseHref: null, links: [] });
});

test('malformed, credentialed, non-HTTP and control-bearing document bases fail safely', () => {
  const page = 'https://registry.example.test/page/';
  for (const base of [
    'javascript:alert(1)',
    'data:text/plain,hello',
    'https:example.test/a',
    'https:///example.test/a',
    'https://name:password@example.test/',
    '//name:password@example.test/',
    '//',
    'https:\\\\example.test\\docs',
    'https://example.test/with space',
    '/relative\\path',
    '/relative\nnewline',
    '/relative\uD800',
  ]) {
    assert.throws(
      () => resolveHtmlDocumentBase(page, base),
      /document base must be a safe HTTP\(S\) URL reference/,
      JSON.stringify(base),
    );
  }
});

test('media and SVG resource attributes are included in live link verification', () => {
  assert.deepEqual(htmlLinkTargets(`
    <video poster="/media/preview.webp" src="/media/movie.mp4"></video>
    <VIDEO POSTER="/media/trailer.jpg"></VIDEO>
    <object data="/documents/guide.pdf" type="application/pdf"></object>
    <svg>
      <use xlink:href="/icons.svg#tick"></use>
      <image xlink:href="/charts/summary.png"></image>
      <feImage xlink:href="/filters/glow.svg"></feImage>
      <use href="/icons.svg#cross"></use>
    </svg>
  `), [
    '/media/preview.webp', '/media/movie.mp4', '/media/trailer.jpg',
    '/documents/guide.pdf',
    '/icons.svg#tick', '/charts/summary.png', '/filters/glow.svg',
    '/icons.svg#cross',
  ]);
});

test('media and SVG attributes are HTML-entity decoded before checking', () => {
  const sample = `
    <video poster="/media/cover&amp;preview.webp"></video>
    <object data="https&colon;&sol;&sol;files.example.test&sol;report.pdf"></object>
    <svg><use xlink:href="/sprite.svg&#35;success"></use></svg>
  `;
  assert.deepEqual(htmlDocumentLinks(sample), {
    links: [
      '/media/cover&preview.webp',
      'https://files.example.test/report.pdf',
      '/sprite.svg#success',
    ],
    baseHref: null,
  });
});

test('inert media-looking attributes do not introduce false link targets', () => {
  assert.deepEqual(htmlLinkTargets(`
    <div poster="/wrong.png" data="/not-object.pdf" xlink:href="/not-svg.svg"></div>
    <span xlink:href="/wrong.svg" poster="/wrong.jpg"></span>
    <img poster="/wrong.jpg" data="/wrong.bin" src="/real.png">
    <audio poster="/wrong.jpg" src="/real.ogg"></audio>
    <video data="/wrong.bin" poster="/real-cover.jpg"></video>
    <object poster="/wrong.png" data="/real-object.svg"></object>
  `), [
    '/real.png', '/real.ogg', '/real-cover.jpg', '/real-object.svg',
  ]);
});

test('responsive images validate every srcset candidate without losing fallback src', () => {
  assert.deepEqual(htmlLinkTargets(`
    <picture>
      <source SRCSET="/small.webp 320w, /large.webp 1280w" src="/source-fallback.webp">
      <img src="/fallback.jpg" srcset="/normal.jpg 1x, /retina.jpg 2x">
    </picture>
    <img srcset="/first.png, /second.png">
  `), [
    '/small.webp', '/large.webp', '/source-fallback.webp',
    '/fallback.jpg', '/normal.jpg', '/retina.jpg', '/first.png', '/second.png',
  ]);
});

test('srcset parser preserves data URL commas and skips descriptors with commas', () => {
  assert.deepEqual(htmlLinkTargets(`
    <img srcset="data:image/svg+xml,%3Csvg%3E 1x, /large.png 2x">
    <source srcset="/one.png (optional,custom), /two.png 2x">
    <img srcset=" , , /a.png,, /b.png">
    <img srcset="/path,with,commas.png 1x">
  `), [
    'data:image/svg+xml,%3Csvg%3E', '/large.png',
    '/one.png', '/two.png', '/a.png', '/b.png',
    '/path,with,commas.png',
  ]);
});

test('responsive srcset decodes HTML references and ignores inert lookalikes', () => {
  assert.deepEqual(htmlLinkTargets(`
    <div srcset="/fake-one.png 1x, /fake-two.png 2x"></div>
    <video srcset="/inert-video.png 1x"></video>
    <span data-srcset="/fake.png 1x"></span>
    <IMG SRCSET="/photo&amp;crop.webp 1x, https&colon;&sol;&sol;cdn.example.test&sol;photo.webp 2x">
    <source srcset=" , , ">
  `), [
    '/photo&crop.webp',
    'https://cdn.example.test/photo.webp',
  ]);
});

test('duplicate URL attributes honor first value regardless of spelling or casing', () => {
  assert.deepEqual(htmlLinkTargets(`
    <a href="/chosen/" HREF="/phantom/">Chosen</a>
    <img SRC="/first.png" src="/ghost.png" srcset="/small.webp 1x" SRCSET="/wrong.webp 2x">
    <source srcset="/source.webp 1x" srcset="/hidden.webp 2x">
    <input type="image" TYPE="text" src="/image-button.png" SRC="/wrong-button.png">
    <video poster="/cover.webp" POSTER="/fake-cover.webp"></video>
    <object data="/manual.pdf" DATA="/phantom.pdf"></object>
  `), [
    '/chosen/', '/first.png', '/small.webp', '/source.webp',
    '/image-button.png', '/cover.webp', '/manual.pdf',
  ]);
});

test('valueless first attributes shadow duplicates and first base href wins', () => {
  const parsed = htmlDocumentLinks(`
    <base href href="https://wrong.example/">
    <a href href="/phantom/">Not a link</a>
    <img src src="/not-loaded.png">
    <input type type="image" src="/not-image-type.png">
    <a href="/actual/" HREF="/incorrect/">Real link</a>
  `);
  assert.deepEqual(parsed, { baseHref: '', links: ['/actual/'] });
  assert.equal(resolveHtmlDocumentBase('https://registry.example.test/docs/', parsed.baseHref),
    'https://registry.example.test/docs/');
});

test('image preloads expose every imagesrcset candidate regardless of attribute order', () => {
  assert.deepEqual(htmlLinkTargets(`
    <link rel="preload" as="image" href="/hero-fallback.jpg"
      imagesrcset="/hero-small.webp 1x, /hero-large.webp 2x">
    <link imagesrcset="https&colon;&sol;&sol;cdn.example.org&sol;cover.webp 640w, /cover-2x.webp 2x"
      AS="IMAGE" ReL="alternate PRELOAD">
    <link imagesrcset="data:image/svg+xml,%3Csvg%3E 1x, /banner.webp 2x"
      rel="preload" as="image">
  `), [
    '/hero-fallback.jpg', '/hero-small.webp', '/hero-large.webp',
    'https://cdn.example.org/cover.webp', '/cover-2x.webp',
    'data:image/svg+xml,%3Csvg%3E', '/banner.webp',
  ]);
});

test('non-image preloads and inert imagesrcset attributes are not crawl targets', () => {
  assert.deepEqual(htmlLinkTargets(`
    <link rel="stylesheet" as="image" imagesrcset="/inert-style.webp 1x" href="/real.css">
    <link rel="preload" as="script" imagesrcset="/inert-script.webp 1x" href="/real.js">
    <link rel="modulepreload" as="image" imagesrcset="/inert-module.webp 1x">
    <img imagesrcset="/inert-img.webp 1x" src="/real-image.jpg">
    <div imagesrcset="/inert-div.webp 1x"></div>
    <link rel="preload" as="image" imagesrcset="/chosen.webp 1x"
      IMAGESRCSET="/ignored-duplicate.webp 2x">
    <link rel rel="preload" as="image" imagesrcset="/ignored-shadowed-rel.webp 1x">
    <link rel="preload" as as="image" imagesrcset="/ignored-shadowed-as.webp 1x">
  `), ['/real.css', '/real.js', '/real-image.jpg', '/chosen.webp']);
});


test('fragment links with alternate document bases remain crawlable', () => {
  const page = 'https://registry.example.test/articles/intro/';
  assert.equal(isSameDocumentFragmentLink('#toc', page, page), true);
  assert.equal(isSameDocumentFragmentLink('#toc', page, page + '#old'), true);
  // A base URL with a different same-site path changes the actual target.
  assert.equal(isSameDocumentFragmentLink('#toc', page,
    'https://registry.example.test/removed-page/'), false);
  // Query changes may also identify different content on the same path.
  assert.equal(isSameDocumentFragmentLink('#toc', page,
    'https://registry.example.test/articles/intro/?view=other'), false);
  assert.equal(isSameDocumentFragmentLink('#toc', page,
    'https://cdn.example.test/documents/'), false);
  // Only fragment-only hrefs qualify for the early skip.
  assert.equal(isSameDocumentFragmentLink('/articles/intro/#toc', page, page), false);
  assert.equal(isSameDocumentFragmentLink('index.html#toc', page, page), false);
  const { links, baseHref } = htmlDocumentLinks(
    '<base href="/removed-page/"><a href="#toc">Table of contents</a>',
  );
  const base = resolveHtmlDocumentBase(page, baseHref);
  assert.equal(isSameDocumentFragmentLink(links[0], page, base), false);
  assert.equal(new URL(links[0], base).pathname, '/removed-page/');
});

test('HTML reverse-solidus entity is decoded before link safety validation', () => {
  // Browsers decode &bsol; to a literal backslash. The healthcheck must
  // reject that character rather than probing a normalized or invented URL.
  const links = htmlLinkTargets(`
    <a href="https&colon;&sol;&sol;docs.example.org&bsol;private">Untrusted</a>
    <img src="/assets&bsol;logo.png">
    <a href="/literal&bsol">No semicolon, no decoding</a>
    <a href="/encoded&amp;bsol;">Decode exactly once</a>
  `);
  assert.deepEqual(links, [
    'https://docs.example.org\\private',
    '/assets\\logo.png',
    '/literal&bsol',
    '/encoded&bsol;',
  ]);
  assert.ok(links[0].includes('\\'));
  const page = htmlDocumentLinks(
    '<base href="/docs&bsol;files/"><a href="/safe">Link</a>',
  );
  assert.equal(page.baseHref, '/docs\\files/');
  assert.deepEqual(page.links, ['/safe']);
});

test('HTML embedded raw-text fallbacks cannot fabricate crawl targets', () => {
  const html = `
    <a href="/before/">Before</a>
    <iframe src="/frame.html"><a href="/inert-iframe/">ignored</a>
      <img src="/inert-frame-img.png"></iframe>
    <xmp><a href="/inert-xmp/">ignored</a></xmp>
    <noembed><img src="/inert-noembed.png"></noembed>
    <noframes><a href="/inert-noframes/">ignored</a></noframes>
    <a href="/after/">After</a>
  `;
  assert.deepEqual(htmlLinkTargets(html), ['/before/', '/frame.html', '/after/']);
});

test('an unclosed iframe or xmp hides markup-looking links to end of input', () => {
  for (const tag of ['iframe', 'xmp', 'noembed', 'noframes']) {
    const html = `<a href="/visible/"></a><${tag}><a href="/fake/"></a>`;
    assert.deepEqual(htmlLinkTargets(html), ['/visible/'], tag);
  }
});

test('plaintext treats the remainder as inert including apparent closing tags', () => {
  const html = '<a href="/before/"></a>'
    + '<plaintext><a href="/fake/"></a></plaintext>'
    + '<a href="/also-fake/"></a>';
  assert.deepEqual(htmlLinkTargets(html), ['/before/']);
  assert.deepEqual(htmlLinkTargets('<plaintext><img src="/fake.png">'), []);
});


test('form actions are inspected separately from fetchable links', () => {
  const html = [
    '<a href="/guide/">Guide</a>',
    '<form method="post" action="/subscribe"><button>Subscribe</button></form>',
    '<form action="https&colon;&sol;&sol;forms.example.org&sol;receive" method="POST"></form>',
    '<form method="dialog" action="javascript:inert()"><button>Close</button></form>',
    '<form action=""><input name="empty"></form>',
    '<form><input name="missing"></form>',
    '<input type="submit" formaction="/override">',
    '<input type="image" src="/image.png" formaction="/image-target">',
    '<button formaction="jav&#97;script:alert(1)">Submit override</button>',
    '<button type="not-a-real-type" formaction="/invalid-button-type-default">Default submit</button>',
    '<button type="" formaction="/empty-button-type-default">Default submit</button>',
    '<button type="button" formaction="javascript:inert()">Not submitting</button>',
    '<input type="text" formaction="javascript:inert()">Inert text input</input>',
    '<input type="submit" formmethod="dialog" formaction="javascript:inert()">',
    '<button formmethod="dialog" formaction="javascript:inert()">Dialog</button>',
    '<div action="javascript:inert()" formaction="javascript:inert()"></div>',
  ].join('');
  const { links, baseHref, formActions } = htmlValidatedTargets(html);
  assert.deepEqual(links, ['/guide/', '/image.png']);
  assert.equal(baseHref, null);
  assert.deepEqual(formActions, [
    '/subscribe', 'https://forms.example.org/receive',
    '/override', '/image-target', 'javascript:alert(1)',
    '/invalid-button-type-default', '/empty-button-type-default',
  ]);
  // Existing public helpers stay backward-compatible.
  assert.deepEqual(htmlDocumentLinks(html), { links, baseHref });
  assert.deepEqual(htmlLinkTargets(html), links);
});

test('duplicate and valueless form action attributes retain first-attribute precedence', () => {
  const html = [
    '<form action="/first" ACTION="javascript:shadowed()"></form>',
    '<form action action="javascript:shadowed()"></form>',
    '<button formaction="/submit" FORMACTION="javascript:shadowed()">Go</button>',
    '<input type="image" formaction="/submit-image" FORMACTION="javascript:shadowed()">',
    '<form action="https://post.example.org/submit" METHOD="post"></form>',
    '<template><form action="javascript:inert()"></form></template>',
    '<script>const html = \'<form action="javascript:inert()"></form>\';</script>',
  ].join('');
  assert.deepEqual(htmlValidatedTargets(html).formActions, [
    '/first', '/submit', '/submit-image', 'https://post.example.org/submit',
  ]);
});

test('malformed same-document fragments cannot bypass unsafe link validation', () => {
  const page = 'https://registry.example.test/docs/';
  const invalid = [
    '#bad' + String.fromCharCode(10) + 'line',
    '#bad' + String.fromCharCode(13) + 'line',
    '#bad' + String.fromCharCode(9) + 'line',
    '#bad' + String.fromCharCode(0) + 'nul',
    '#back' + String.fromCharCode(92) + 'slash',
    '#bad' + String.fromCharCode(0xd800) + 'surrogate',
    '#bad' + String.fromCharCode(0xdc00) + 'surrogate',
    '#bad' + String.fromCharCode(127) + 'delete',
  ];
  for (const href of invalid) {
    assert.equal(isSameDocumentFragmentLink(href, page, page), false, JSON.stringify(href));
  }
  assert.equal(isSameDocumentFragmentLink('#safe-section', page, page), true);
  assert.equal(isSameDocumentFragmentLink('#titulo-ñ', page, page), true);
  assert.equal(isSameDocumentFragmentLink('#section%20two', page, page), true);
});
