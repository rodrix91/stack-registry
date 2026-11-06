// Find actual href/src attributes in static HTML without mistaking scripts,
// comments, or data-href attributes for live links. No runtime dependencies.
// These elements keep markup-like text inert until their matching close tag.
// Embedded iframe fallbacks and legacy XMP/noembed/noframes content must not
// fabricate links for the healthcheck. <plaintext> is special: its text
// extends to end of file even if it contains a fake closing tag.
const RAW_TEXT_TAGS = new Set([
  'script', 'style', 'textarea', 'title', 'template',
  'iframe', 'xmp', 'noembed', 'noframes',
]);
// Attribute spelling alone does not make a URL navigable: a <div href> or
 // <span src> is inert and must not introduce bogus healthcheck targets.
const HREF_TAGS = new Set(['a', 'area', 'link', 'use', 'image', 'feimage']);
const SVG_XLINK_TAGS = new Set(['use', 'image', 'feimage']);
const SRC_TAGS = new Set([
  'img', 'script', 'iframe', 'frame', 'audio', 'video', 'source', 'track',
  'embed', 'input',
]);
const HTML_ENTITIES = {
  amp: '&', AMP: '&', quot: '"', QUOT: '"', apos: "'",
  lt: '<', LT: '<', gt: '>', GT: '>',
};
// These standard HTML named references can change the URL's syntax.
 // Unlike amp/quot/lt/gt legacy references, each requires a semicolon.
const URL_ENTITIES = {
  colon: ':', sol: '/', bsol: '\\', quest: '?', equals: '=', num: '#',
  percnt: '%', period: '.', commat: '@', semi: ';', plus: '+',
  lpar: '(', rpar: ')', NewLine: '\n', Tab: '\t',
  Lt: '≪', Gt: '≫',
};
const LEGACY_C1_REFERENCES = new Map([
  [0x80, 0x20ac], [0x82, 0x201a], [0x83, 0x0192], [0x84, 0x201e],
  [0x85, 0x2026], [0x86, 0x2020], [0x87, 0x2021], [0x88, 0x02c6],
  [0x89, 0x2030], [0x8a, 0x0160], [0x8b, 0x2039], [0x8c, 0x0152],
  [0x8e, 0x017d], [0x91, 0x2018], [0x92, 0x2019], [0x93, 0x201c],
  [0x94, 0x201d], [0x95, 0x2022], [0x96, 0x2013], [0x97, 0x2014],
  [0x98, 0x02dc], [0x99, 0x2122], [0x9a, 0x0161], [0x9b, 0x203a],
  [0x9c, 0x0153], [0x9e, 0x017e], [0x9f, 0x0178],
]);
const OPEN_TAG = /<([a-z][\w:-]*)(?=[\s/>])/iy;

// The srcset URL may itself contain commas (notably data: URLs). A split(',')
// would invent broken resources. Consume each URL up to HTML ASCII whitespace,
// then skip the optional descriptor through the next top-level comma.
function responsiveImageSources(value) {
  const urls = [];
  let cursor = 0;
  const whitespace = /[ \t\n\r\f]/;
  while (cursor < value.length) {
    while (cursor < value.length && (whitespace.test(value[cursor]) || value[cursor] === ',')) cursor++;
    const start = cursor;
    while (cursor < value.length && !whitespace.test(value[cursor])) cursor++;
    const token = value.slice(start, cursor);
    const url = token.replace(/,+$/, '');
    if (url) urls.push(url);
    // A URL ending in a comma has no descriptors: immediately parse the
    // next candidate, rather than swallowing it as a descriptor.
    if (token.endsWith(',')) continue;
    let parenthesisDepth = 0;
    while (cursor < value.length) {
      const ch = value[cursor++];
      if (ch === '(') parenthesisDepth++;
      else if (ch === ')' && parenthesisDepth) parenthesisDepth--;
      else if (ch === ',' && parenthesisDepth === 0) break;
    }
  }
  return urls;
}


function decodeAttributeEntities(text) {
  // HTML accepts numeric character references without a trailing semicolon.
  // Some legacy named references also permit it, except when the following
  // character is a letter, digit or '=' inside an attribute. Without this
  // distinction the crawler checks a different URL from the browser.
  return text.replace(/&(#(?:x[\da-f]+|\d+)|amp|quot|apos|lt|gt|colon|sol|bsol|quest|equals|num|percnt|period|commat|semi|plus|lpar|rpar|NewLine|Tab|Lt|Gt)(;?)/gi,
    (match, entity, semicolon, offset) => {
      if (entity[0] !== '#') {
        // Only the HTML legacy set allows missing semicolons. Other named
        // references are case-sensitive and never decode as partial prefixes.
        if (semicolon && Object.hasOwn(URL_ENTITIES, entity)) {
          return URL_ENTITIES[entity];
        }
        // HTML entity names are case-sensitive: &lt; and &LT; mean '<',
        // but &Lt; means '≪'; mixed-case &aMp; is not an entity at all.
        const legacy = HTML_ENTITIES[entity];
        if (legacy === undefined
          || (!semicolon && (entity === 'apos'
            || /[a-z0-9=]/i.test(text[offset + match.length] ?? '')))) {
          return match;
        }
        return legacy;
      }
      const codepoint = entity[1]?.toLowerCase() === 'x'
        ? Number.parseInt(entity.slice(2), 16) : Number.parseInt(entity.slice(1), 10);
      // HTML replaces null, surrogate and out-of-range numeric references
      // with U+FFFD, and maps certain C1 values to Windows-1252 characters.
      if (!Number.isInteger(codepoint) || codepoint === 0 || codepoint > 0x10ffff
        || (codepoint >= 0xd800 && codepoint <= 0xdfff)) return '\ufffd';
      return String.fromCodePoint(LEGACY_C1_REFERENCES.get(codepoint) ?? codepoint);
    });
}

function scanHtmlLinkTargets(html) {
  if (typeof html !== 'string') throw new TypeError('HTML document must be a string');
  const links = [];
  const formActions = [];
  let baseHref = null;
  let position = 0;
  let rawText = null;
  while (position < html.length) {
    if (rawText) {
      // HTML requires a tag name immediately after </. Whitespace in
      // </ script> is not a real script close; do not expose inert text as links.
      const closing = new RegExp('</' + rawText + '(?=[\\s>])', 'gi');
      closing.lastIndex = position;
      const match = closing.exec(html);
      if (!match) break;
      const end = html.indexOf('>', closing.lastIndex);
      position = end < 0 ? html.length : end + 1;
      rawText = null;
      continue;
    }
    const start = html.indexOf('<', position);
    if (start < 0) break;
    if (html.startsWith('<!--', start)) {
      const end = html.indexOf('-->', start + 4);
      position = end < 0 ? html.length : end + 3;
      continue;
    }
    if (html.startsWith('<![CDATA[', start)) {
      const end = html.indexOf(']]>', start + 9);
      position = end < 0 ? html.length : end + 3;
      continue;
    }
    OPEN_TAG.lastIndex = start;
    const opening = OPEN_TAG.exec(html);
    if (!opening) {
      position = start + 1;
      continue;
    }
    const tag = opening[1].toLowerCase();
    let cursor = start + opening[0].length;
    let closed = false;
    const tagLinks = [];
    let tagBaseHref = null;
    let inputType = null;
    let buttonType = null;
    let formAction = null;
    let formMethod = null;
    let submitMethod = null;
    let preloadRel = null;
    let preloadAs = null;
    let preloadSrcset = null;
    // Browsers keep the first occurrence of each attribute name. Repeated
    // href/src/srcset values must not become fabricated crawl targets.
    const seenAttributes = new Set();
    while (cursor < html.length) {
      while (/\s/.test(html[cursor] ?? '') && cursor < html.length) cursor++;
      if (html[cursor] === '>') { cursor++; closed = true; break; }
      if (html[cursor] === '/' && html[cursor + 1] === '>') {
        cursor += 2;
        closed = true;
        break;
      }
      const keyStart = cursor;
      while (cursor < html.length && !/[\s=/>]/.test(html[cursor])) cursor++;
      if (keyStart === cursor) { cursor++; continue; }
      const key = html.slice(keyStart, cursor).toLowerCase();
      const repeated = seenAttributes.has(key);
      seenAttributes.add(key);
      while (cursor < html.length && /\s/.test(html[cursor])) cursor++;
      if (html[cursor] !== '=') {
        // A valueless first <base href> is still the first base URL.
        if (!repeated && tag === 'base' && key === 'href' && tagBaseHref === null) tagBaseHref = '';
        continue;
      }
      cursor++;
      while (cursor < html.length && /\s/.test(html[cursor])) cursor++;
      let value = '';
      const quote = html[cursor] === '"' || html[cursor] === "'" ? html[cursor++] : null;
      const valueStart = cursor;
      if (quote) {
        while (cursor < html.length && html[cursor] !== quote) cursor++;
        value = html.slice(valueStart, cursor);
        if (html[cursor] !== quote) break;
        cursor++;
      } else {
        while (cursor < html.length && !/[\s>]/.test(html[cursor])) cursor++;
        value = html.slice(valueStart, cursor);
      }
      // Ignore all repeated attributes, including mixed-case spellings.
      // Consume the value above so parsing remains aligned with the tag.
      if (repeated) continue;
      // In HTML, only <input type=image> loads a resource from src.
      // The type attribute can appear after src, so defer emission until
      // the entire opening tag has been parsed.
      if (tag === 'input' && key === 'type' && inputType === null) {
        inputType = decodeAttributeEntities(value).trim().toLowerCase();
      }
      if (tag === 'button' && key === 'type' && buttonType === null) {
        buttonType = decodeAttributeEntities(value).trim().toLowerCase();
      }
      // Form submissions are not ordinary fetchable page links: POST-only
      // endpoints may reject GET/HEAD. Collect their destinations separately
      // so the healthcheck can validate URL safety without probing them.
      if (tag === 'form' && key === 'action') formAction = decodeAttributeEntities(value);
      if ((tag === 'input' || tag === 'button') && key === 'formaction') {
        formAction = decodeAttributeEntities(value);
      }
      if (tag === 'form' && key === 'method') {
        formMethod = decodeAttributeEntities(value).trim().toLowerCase();
      }
      if ((tag === 'input' || tag === 'button') && key === 'formmethod') {
        submitMethod = decodeAttributeEntities(value).trim().toLowerCase();
      }
      // Only <link rel=preload as=image> uses imagesrcset. Its attributes
      // can arrive in any order, so defer extracting responsive targets.
      if (tag === 'link') {
        if (key === 'rel') preloadRel = decodeAttributeEntities(value).toLowerCase();
        if (key === 'as') preloadAs = decodeAttributeEntities(value).trim().toLowerCase();
        if (key === 'imagesrcset') preloadSrcset = decodeAttributeEntities(value);
      }
      // HTML uses the first <base href>, even when empty. A base element
      // changes URL resolution but is not itself a resource to fetch.
      if (tag === 'base' && key === 'href' && tagBaseHref === null) {
        tagBaseHref = decodeAttributeEntities(value);
      }
      // <img> and <source> can load multiple responsive images, not just src.
      // Decode entities before parsing so the URL is the one the browser sees.
      if (value && key === 'srcset' && (tag === 'img' || tag === 'source')) {
        tagLinks.push(...responsiveImageSources(decodeAttributeEntities(value)));
      }
      if (value && (
        (key === 'href' && HREF_TAGS.has(tag))
        || (key === 'src' && SRC_TAGS.has(tag))
        // SVG 1.1 references remain valid for image/use/filter image elements.
        || (key === 'xlink:href' && SVG_XLINK_TAGS.has(tag))
        // These resources load without an href/src attribute.
        || (key === 'poster' && tag === 'video')
        || (key === 'data' && tag === 'object')
      )) tagLinks.push(decodeAttributeEntities(value));
    }
    position = cursor;
    if (closed && tag === 'base' && baseHref === null && tagBaseHref !== null) {
      baseHref = tagBaseHref;
    }
    if (closed && tag === 'link' && preloadSrcset && preloadAs === 'image'
      && preloadRel?.split(/[\t\n\r\f ]+/).includes('preload')) {
      tagLinks.push(...responsiveImageSources(preloadSrcset));
    }
    if (closed && (tag !== 'input' || inputType === 'image')) links.push(...tagLinks);
    // Only form submission controls have an effective formaction attribute.
    // method=dialog never submits to a network destination.
    const activeSubmission = tag === 'form' && formMethod !== 'dialog'
      || tag === 'button' && buttonType !== 'button' && buttonType !== 'reset'
        && submitMethod !== 'dialog'
      || tag === 'input' && (inputType === 'submit' || inputType === 'image')
        && submitMethod !== 'dialog';
    if (closed && activeSubmission && formAction) formActions.push(formAction);
    // HTML ignores the trailing slash on non-void elements such as <script />.
    // Their content remains inert until the matching closing tag. Treating
    // the slash as a real close would invent links inside JS, CSS, or templates.
    if (closed && tag === 'plaintext') break;
    if (closed && RAW_TEXT_TAGS.has(tag)) rawText = tag;
  }
  return { links, baseHref, formActions };
}

export function htmlLinkTargets(html) {
  return scanHtmlLinkTargets(html).links;
}

export function htmlDocumentLinks(html) {
  const { links, baseHref } = scanHtmlLinkTargets(html);
  return { links, baseHref };
}

export function htmlValidatedTargets(html) {
  // Preserve the original public htmlDocumentLinks shape for callers while
  // exposing form actions to the live safety audit in one parse pass.
  return scanHtmlLinkTargets(html);
}

export function resolveHtmlDocumentBase(documentUrl, baseHref) {
  const document = new URL(documentUrl);
  if (baseHref === null) return document.href;
  if (typeof baseHref !== 'string'
      || /[\u0000-\u0020\u007f-\u009f\\]/u.test(baseHref)
      || /[\uD800-\uDFFF]/u.test(baseHref)
      || (/^https?:/i.test(baseHref) && !/^https?:\/\/[^/?#\\]+/i.test(baseHref))
      || (baseHref.startsWith('//') && !/^\/\/[^/?#\\]+/.test(baseHref))) {
    throw new TypeError('document base must be a safe HTTP(S) URL reference');
  }
  let base;
  try { base = new URL(baseHref, document); }
  catch { throw new TypeError('document base must be a safe HTTP(S) URL reference'); }
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password) {
    throw new TypeError('document base must be a safe HTTP(S) URL reference');
  }
  return base.href;
}

// A fragment-only reference can resolve to a different local document when
// the page defines <base href="/another-path/">. Skipping all fragment links
// would conceal missing pages behind that alternate base.
export function isSameDocumentFragmentLink(href, pageUrl, documentBaseUrl) {
  // Reject malformed raw fragment characters before URL() can normalize
  // them. Otherwise the crawler may skip a bad same-page link as harmless
  // before its general unsafe-link validation gets a chance to inspect it.
  if (typeof href !== 'string' || !href.startsWith('#')
      || /[\u0000-\u0020\u007f-\u009f\\]/u.test(href)
      || /[\uD800-\uDFFF]/u.test(href)) return false;
  const requestedPage = new URL(pageUrl);
  const target = new URL(href, documentBaseUrl);
  return target.origin === requestedPage.origin
    && target.pathname === requestedPage.pathname
    && target.search === requestedPage.search;
}
