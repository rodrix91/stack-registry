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

  // Treat a single plus as a separator even without surrounding spaces,
  // while retaining significant suffixes in C++ and C#. Keep dotted and
  // hyphenated product names searchable without breaking existing queries.
  const folded = normalizeDirectoryText(query).trim();
  const words = (folded.match(/[\p{L}\p{N}._-]+(?:\+\+|#)?/gu) ?? [])
    .map((word) => word.replace(/^\.+|\.+$/gu, ''))
    .filter((word) => /[\p{L}\p{N}]/u.test(word));
  // A punctuation-only search is not a request to list every entry.
  if (folded && !words.length) return [];
  const needsShortMatch = words.some((word) => word.length <= 2);
  return entries
    .filter((entry) => {
      const text = normalizeDirectoryText(entry.text);
      // Treat hyphens and underscores as word boundaries for short terms,
      // but preserve C++, C# and dotted technical names as complete tokens.
      const tokens = needsShortMatch
        ? new Set(text.match(/[\\p{L}\\p{N}.]+(?:\\+\\+|#)?/gu) ?? [])
        : null;
      return (!category || entry.category === category)
        && (!auth || entry.auth === auth)
        && words.every((word) => (word.length <= 2
          ? tokens.has(word)
          : text.includes(word)));
    })
    .sort((a, b) => sort === 'name'
      ? a.name.localeCompare(b.name) || a.index - b.index
      : a.index - b.index);
}
