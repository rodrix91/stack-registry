// Serialize structured data for embedding in a <script type="application/ld+json">.
// JSON syntax alone is not HTML-safe: </script> ends a script element even
// inside a JSON string. Keep JSON.parse round trips exact while removing
// HTML parser delimiters and legacy JavaScript line separators.
export function serializeJsonLd(value) {
  const json = JSON.stringify(value);
  if (typeof json !== 'string') {
    throw new TypeError('JSON-LD value must serialize to JSON');
  }
  return json
    .replace(/&/g, '\\u0026')
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
