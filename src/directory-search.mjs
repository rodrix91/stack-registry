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

  const words = normalizeDirectoryText(query).trim().split(/\s+/u).filter(Boolean);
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
