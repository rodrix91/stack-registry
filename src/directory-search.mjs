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
  // An invalid entry must not vanish behind a filter or an unsearchable
  // query. The original DOM index is also the stable sorting/toggle key;
  // duplicate or unsafe indexes can show and hide the wrong rows.
  const indexes = new Set();
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)
      || !Number.isSafeInteger(entry.index) || entry.index < 0
      || typeof entry.name !== 'string' || typeof entry.text !== 'string'
      || typeof entry.category !== 'string' || typeof entry.auth !== 'string') {
      throw new TypeError('Directory entries contain invalid listing metadata');
    }
    if (indexes.has(entry.index)) {
      throw new TypeError('Directory entries contain duplicate listing indexes');
    }
    indexes.add(entry.index);
  }
  // Callers outside the browser can supply malformed filter values. A null
  // or numeric query previously folded to an empty string and returned every
  // listing, hiding the invalid filter instead of rejecting it.
  for (const [name, value] of Object.entries({ query, category, auth })) {
    if (typeof value !== 'string') throw new TypeError(`Directory ${name} must be a string`);
  }
  if (sort !== 'stars' && sort !== 'name') throw new RangeError('Invalid directory sort');

  // Treat single plus signs, hyphens and underscores as word
  // separators, so "code-review" and "code_review" can find "code review".
  // Retain significant suffixes in C++ and C# and dotted names like Next.js.
  const folded = normalizeDirectoryText(query).trim();
  const words = (folded.match(/[\p{L}\p{N}.]+(?:\+\+|#)?/gu) ?? [])
    .map((word) => word.replace(/^\.+|\.+$/gu, ''))
    .filter((word) => /[\p{L}\p{N}]/u.test(word));
  // A nonblank query must not turn into an unfiltered directory. Some
  // Unicode marks disappear during accent folding, leaving folded empty.
  if (typeof query === 'string' && query.trim() && !words.length) return [];
  const needsShortMatch = words.some((word) => word.length <= 2);
  return entries
    .filter((entry) => {
      const text = normalizeDirectoryText(entry.text);
      // Short terms must match complete tokens. Also expose the components of
      // dotted names (Next.js, CLAUDE.md) so "js" and "md" are findable,
      // without splitting punctuation-significant C++ and C# tokens.
      const tokens = needsShortMatch
        ? new Set((text.match(/[\p{L}\p{N}.]+(?:\+\+|#)?/gu) ?? [])
          .flatMap((token) => token.includes('.')
            ? [token, ...token.split('.').filter(Boolean)]
            : [token]))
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
