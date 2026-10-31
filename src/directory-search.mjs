// Pure browser-directory filters and stable sorting, usable in offline CI tests.
// Normalize both queries and listing text so accents never change a result.
export function normalizeDirectoryText(value) {
  return typeof value === 'string'
    ? value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    : '';
}

export function directoryResults(
  entries,
  { query = '', category = '', auth = '', sort = 'stars' } = {},
) {
  if (!Array.isArray(entries)) throw new TypeError('Directory entries must be an array');
  if (sort !== 'stars' && sort !== 'name') throw new RangeError('Invalid directory sort');

  // Natural-language queries often include commas, slashes or punctuation.
  // Split on punctuation without discarding meaningful technical marks:
  // "next.js", "C++", "C#", and hyphenated tool names remain searchable.
  const folded = normalizeDirectoryText(query).trim();
  const words = folded
    .split(/[^\p{L}\p{N}.+#_-]+/u)
    .map((word) => word.replace(/^\.+|\.+$/gu, ''))
    .filter((word) => /[\p{L}\p{N}]/u.test(word));
  // A punctuation-only search is not a request to list every entry.
  if (folded && !words.length) return [];
  return entries
    .filter((entry) => (
      (!category || entry.category === category)
      && (!auth || entry.auth === auth)
      && words.every((word) => normalizeDirectoryText(entry.text).includes(word))
    ))
    .sort((a, b) => sort === 'name'
      ? a.name.localeCompare(b.name) || a.index - b.index
      : a.index - b.index);
}
