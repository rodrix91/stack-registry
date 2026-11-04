// Find actual href/src attributes in static HTML without mistaking scripts,
// comments, or data-href attributes for live links. No runtime dependencies.
const RAW_TEXT_TAGS = new Set(['script', 'style', 'textarea', 'title', 'template']);
const HTML_ENTITIES = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };
const OPEN_TAG = /<([a-z][\w:-]*)(?=[\s/>])/iy;

function decodeAttributeEntities(text) {
  // HTML accepts numeric character references without a trailing semicolon.
  // Some legacy named references also permit it, except when the following
  // character is a letter, digit or '=' inside an attribute. Without this
  // distinction the crawler checks a different URL from the browser.
  return text.replace(/&(#(?:x[\da-f]+|\d+)|amp|quot|apos|lt|gt)(;?)/gi,
    (match, entity, semicolon, offset) => {
      if (entity[0] !== '#') {
        if (!semicolon && (entity.toLowerCase() === 'apos'
          || /[a-z0-9=]/i.test(text[offset + match.length] ?? ''))) {
          return match;
        }
        return HTML_ENTITIES[entity.toLowerCase()] ?? match;
      }
      const codepoint = entity[1]?.toLowerCase() === 'x'
        ? Number.parseInt(entity.slice(2), 16) : Number.parseInt(entity.slice(1), 10);
      return Number.isInteger(codepoint) && codepoint > 0 && codepoint <= 0x10ffff
        && !(codepoint >= 0xd800 && codepoint <= 0xdfff)
        ? String.fromCodePoint(codepoint) : match;
    });
}

export function htmlLinkTargets(html) {
  if (typeof html !== 'string') throw new TypeError('HTML document must be a string');
  const links = [];
  let position = 0;
  let rawText = null;
  while (position < html.length) {
    if (rawText) {
      const closing = new RegExp('</\\s*' + rawText + '(?=[\\s>])', 'gi');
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
    let selfClosing = false;
    const tagLinks = [];
    while (cursor < html.length) {
      while (/\s/.test(html[cursor] ?? '') && cursor < html.length) cursor++;
      if (html[cursor] === '>') { cursor++; closed = true; break; }
      if (html[cursor] === '/' && html[cursor + 1] === '>') {
        cursor += 2;
        closed = true;
        selfClosing = true;
        break;
      }
      const keyStart = cursor;
      while (cursor < html.length && !/[\s=/>]/.test(html[cursor])) cursor++;
      if (keyStart === cursor) { cursor++; continue; }
      const key = html.slice(keyStart, cursor).toLowerCase();
      while (cursor < html.length && /\s/.test(html[cursor])) cursor++;
      if (html[cursor] !== '=') continue;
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
      if ((key === 'href' || key === 'src') && value) tagLinks.push(decodeAttributeEntities(value));
    }
    position = cursor;
    if (closed) links.push(...tagLinks);
    if (closed && !selfClosing && RAW_TEXT_TAGS.has(tag)) rawText = tag;
  }
  return links;
}
