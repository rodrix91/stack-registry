// Inspect sitemap location entries without network access.
// Return diagnostics instead of throwing on malformed or foreign-origin URLs.
import { MAX_EXTERNAL_URL_BYTES } from './external-link-set.mjs';

// Sitemaps are fetched sequentially by the live healthcheck, before the
// bounded page crawl begins. Limit the index fan-out so a broken index
// cannot trigger an unbounded number of outgoing requests.
export const MAX_SITEMAP_INDEX_FILES = 32;

const XML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

// XML text is not the same as the URL that a sitemap publishes. Interpret
// only XML's five predefined entities and numeric character references;
// reject bare ampersands, unknown names and characters forbidden by XML 1.0.
function decodeXmlLocation(text) {
  const entityPattern = /&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g;
  let decoded = '';
  let offset = 0;
  for (const match of text.matchAll(entityPattern)) {
    const plain = text.slice(offset, match.index);
    if (plain.includes('&')) throw new Error('invalid XML entity reference');
    decoded += plain;
    const entity = match[1];
    if (!entity.startsWith('#')) {
      decoded += XML_ENTITIES[entity];
    } else {
      const codepoint = entity.startsWith('#x')
        ? Number.parseInt(entity.slice(2), 16)
        : Number.parseInt(entity.slice(1), 10);
      const allowed = codepoint === 9 || codepoint === 10 || codepoint === 13
        || (codepoint >= 32 && codepoint <= 0xD7FF)
        || (codepoint >= 0xE000 && codepoint <= 0xFFFD)
        || (codepoint >= 0x10000 && codepoint <= 0x10FFFF);
      if (!Number.isInteger(codepoint) || !allowed) {
        throw new Error('invalid XML character reference');
      }
      decoded += String.fromCodePoint(codepoint);
    }
    offset = match.index + match[0].length;
  }
  const rest = text.slice(offset);
  if (rest.includes('&')) throw new Error('invalid XML entity reference');
  return decoded + rest;
}
export function inspectSitemapLocations(xml, baseUrl, rootTag) {
  if (rootTag !== 'sitemapindex' && rootTag !== 'urlset') {
    throw new TypeError('rootTag must be sitemapindex or urlset');
  }
  const problems = [];
  const paths = [];
  if (typeof xml !== 'string') return { paths, problems: ['sitemap is not XML text'] };
  // A misconfigured site is a validation problem, not an uncaught URL error.
  // Non-HTTP origins (notably blob: URLs) must never define sitemap scope.
  let configuredSite;
  try {
    configuredSite = new URL(baseUrl);
  } catch {
    return { paths, problems: ['configured sitemap site must be an absolute HTTP(S) URL'] };
  }
  if (!['http:', 'https:'].includes(configuredSite.protocol)
      || configuredSite.username || configuredSite.password) {
    return { paths, problems: ['configured sitemap site must be an absolute HTTP(S) URL'] };
  }
  // XML 1.0 forbids most control characters, lone UTF-16 surrogates and
  // U+FFFE/U+FFFF even when they occur outside <loc> (e.g. metadata,
  // comments or text nodes). A regex-only location scan would miss them.
  for (const char of xml) {
    const codepoint = char.codePointAt(0);
    const allowed = codepoint === 9 || codepoint === 10 || codepoint === 13
      || (codepoint >= 32 && codepoint <= 0xD7FF)
      || (codepoint >= 0xE000 && codepoint <= 0xFFFD)
      || (codepoint >= 0x10000 && codepoint <= 0x10FFFF);
    if (!allowed) {
      return { paths, problems: ['sitemap contains a character forbidden by XML 1.0'] };
    }
  }
  // Require the actual first XML element to be the sitemap root. Looking for
  // the tag anywhere would accept a nested root or a tag inside a comment.
  // Comments and whitespace between the declaration and root are legal XML.
  const root = new RegExp(
    '^\\s*<\\?xml\\b[^?]*\\?>(?:\\s|<!--[\\s\\S]*?-->)*<' + rootTag + '(?=[\\s>])',
  );
  // XML permits comments after the document element. Preserve that legal
  // suffix without accepting arbitrary sibling elements or trailing text.
  const closing = new RegExp('</' + rootTag + '>(?:\\s|<!--[\\s\\S]*?-->)*$');
  if (!root.test(xml) || !closing.test(xml)) {
    problems.push('sitemap lacks an XML declaration or the expected ' + rootTag + ' root');
  }

  // XML comments may not contain '--' in their content or finish with
  // a hyphen immediately before '-->'. Regex removal alone would silently
  // treat these malformed documents as healthy, unlike an XML parser.
  // Check each actual comment before stripping markup-like text within it.
  for (const region of xml.matchAll(/<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->/g)) {
    if (!region[0].startsWith('<!--')) continue; // CDATA text is literal.
    const body = region[0].slice(4, -3);
    if (body.includes('--') || body.endsWith('-')) {
      problems.push('sitemap contains malformed XML comment syntax');
      return { paths, problems };
    }
  }

  // XML comments and CDATA are not element nodes. Never let text such as
  // <!-- <loc>https://site.example/fake/</loc> --> fabricate a sitemap URL
  // or inflate a valid sitemap's location count.
  // Replace non-element regions with a separator, not an empty string.
  // Removing them entirely could splice <lo<!-- text -->c> into a fabricated
  // <loc> element even though the original XML contained no such tag.
  const effectiveXml = xml
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, ' ');
  if (effectiveXml.includes('<!--') || effectiveXml.includes('-->')
      || effectiveXml.includes('<![CDATA[') || effectiveXml.includes(']]>')) {
    problems.push('sitemap has malformed XML comment or CDATA markup');
  }
  // XML references in metadata and attributes must be well formed too.
  // A valid <loc> alone does not make an XML document parseable by crawlers.
  // Comments and CDATA have already been excluded from effectiveXml because
  // their literal ampersands are ordinary text, not entity references.
  try {
    decodeXmlLocation(effectiveXml);
  } catch {
    problems.push('sitemap contains an invalid XML entity outside or inside <loc>');
    return { paths, problems };
  }
  // XML permits exactly one document root. The anchored beginning/end checks
  // alone could accept two sibling roots, or one root nested inside another.
  // Check only actual element markup: comments and CDATA were removed above.
  const rootOpenings = [...effectiveXml.matchAll(
    new RegExp('<' + rootTag + '(?=[\\s>])[^>]*>', 'g'),
  )].length;
  const rootClosings = [...effectiveXml.matchAll(
    new RegExp('</' + rootTag + '>', 'g'),
  )].length;
  if (rootOpenings !== 1 || rootClosings !== 1) {
    problems.push('sitemap must have exactly one ' + rootTag + ' root element');
  }

  // Include self-closing <loc/> and <loc /> in the opening count. A malformed
  // sibling must not be ignored beside an otherwise valid location element.
  const rawOpenings = [...effectiveXml.matchAll(/<loc(?=[\s/>])[^>]*>/g)].length;
  if (rootTag === 'sitemapindex' && rawOpenings > MAX_SITEMAP_INDEX_FILES) {
    problems.push('sitemap index exceeds ' + MAX_SITEMAP_INDEX_FILES + ' XML files');
    return { paths, problems };
  }
  const entries = [...effectiveXml.matchAll(/<loc(?=[\s>])[^>]*>\s*([^<]*?)\s*<\/loc>/g)];
  if (!entries.length) problems.push('sitemap has no <loc> entries');
  if (rawOpenings !== entries.length) problems.push('sitemap has an incomplete <loc> element');

  // A well-formed sitemap associates exactly one <loc> with each <url> or
  // <sitemap> entry. Counting free-floating <loc> tags alone could mark a
  // malformed sitemap healthy even when a crawler cannot use those entries.
  const entryTag = rootTag === 'sitemapindex' ? 'sitemap' : 'url';
  const entryPattern = new RegExp(
    '<' + entryTag + '(?=[\\s>])[^>]*>([\\s\\S]*?)<\\/' + entryTag + '>', 'g',
  );
  // Match every child opening, including self-closing <url/> and <sitemap/>.
  // Otherwise an invalid empty child can hide beside a valid listed entry.
  const entryOpenings = [...effectiveXml.matchAll(
    new RegExp('<' + entryTag + '(?=[\\s/>])[^>]*>', 'g'),
  )].length;
  const entryBodies = [...effectiveXml.matchAll(entryPattern)].map((match) => match[1]);
  const locationCounts = entryBodies.map(
    (body) => [...body.matchAll(/<loc(?=[\\s>])[^>]*>/g)].length,
  );
  if (!entryBodies.length
    || entryBodies.length !== entryOpenings
    || locationCounts.some((count) => count !== 1)
    || locationCounts.reduce((sum, count) => sum + count, 0) !== rawOpenings) {
    problems.push('sitemap locations must belong to exactly one ' + entryTag + ' entry');
  }

  const origin = configuredSite.origin;
  const seen = new Set();
  for (const [index, match] of entries.entries()) {
    let raw;
    try {
      raw = decodeXmlLocation(match[1].trim());
    } catch {
      problems.push('location ' + (index + 1) + ' contains an invalid XML entity');
      continue;
    }
    let url;
    try {
      // Require absolute URLs: a relative path must not pass as a canonical loc.
      url = new URL(raw);
    } catch {
      problems.push('location ' + (index + 1) + ' is not an absolute URL');
      continue;
    }
    // blob:https://example/... can inherit the *same origin* as HTTPS while
    // still being an invalid sitemap location rather than a network URL.
    if (!['http:', 'https:'].includes(url.protocol)) {
      problems.push('location ' + (index + 1) + ' does not use HTTP(S)');
      continue;
    }
    if (url.origin !== origin) {
      problems.push('location ' + (index + 1) + ' points outside the configured site');
      continue;
    }
    // WHATWG URL parsing silently repairs missing slashes, backslashes,
    // dot-segments and embedded whitespace. A sitemap must publish the URL
    // it actually intends, not an accidentally normalized destination.
    if (url.href !== raw) {
      problems.push('location ' + (index + 1) + ' is not a canonical absolute URL');
      continue;
    }
    if (url.username || url.password || url.search || url.hash) {
      problems.push('location ' + (index + 1) + ' has credentials, a query or a fragment');
      continue;
    }
    // The live HTTP probe refuses canonical URLs above this shared limit.
    // Reject them during sitemap inspection rather than attempting a request
    // and potentially echoing an enormous pathname in healthcheck logs.
    if (Buffer.byteLength(url.href, 'utf8') > MAX_EXTERNAL_URL_BYTES) {
      problems.push('location ' + (index + 1) + ' exceeds the HTTP URL byte limit');
      continue;
    }
    if (rootTag === 'sitemapindex' && !url.pathname.endsWith('.xml')) {
      problems.push('location ' + (index + 1) + ' does not point to an XML sitemap');
      continue;
    }
    if (seen.has(url.pathname)) {
      // Identifying the position is enough to correct the sitemap; never
      // include arbitrary URLs or a private path in a CI diagnostic.
      problems.push('duplicate sitemap location ' + (index + 1));
      continue;
    }
    seen.add(url.pathname);
    paths.push(url.pathname);
  }
  return { paths, problems };
}
