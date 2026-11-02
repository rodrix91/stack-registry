// Pure, offline-testable matching logic for the browser-only stack finder.
const SYNONYMS = {
  database: ['db', 'postgres', 'sql', 'data', 'supabase', 'mongo', 'datos', 'basedatos'],
  browser: ['test', 'ui', 'e2e', 'screenshot', 'click', 'frontend', 'navegador', 'pruebas'],
  search: ['research', 'web', 'find', 'news', 'buscar', 'investigar', 'busqueda'],
  web: ['scrape', 'crawl', 'website', 'extract', 'extraer', 'sitios'],
  docs: ['documentation', 'library', 'api', 'framework', 'hallucinat', 'next.js', 'react', 'documentacion'],
  gamedev: ['game', 'unity', 'blender', '3d', 'godot', 'juego', 'videojuego'],
  design: ['figma', 'ui', 'component', 'react', 'tailwind', 'diseno', 'componentes'],
  observability: ['error', 'bug', 'debug', 'log', 'monitor', 'production', 'crash', 'errores', 'depurar'],
  memory: ['remember', 'context', 'knowledge', 'memoria', 'contexto'],
  cloud: ['deploy', 'aws', 'infra', 'kubernetes', 'server', 'nube', 'despliegue'],
  'dev-tools': ['code', 'github', 'repo', 'git', 'pr', 'codigo', 'repositorio'],
  automation: ['workflow', 'n8n', 'automate', 'automatizar', 'automatizacion', 'formularios'],
  productivity: ['notion', 'jira', 'docs', 'notes', 'productividad', 'notas'],
  payments: ['stripe', 'billing', 'checkout', 'saas', 'pagos', 'cobros'],
};

const normalize = (value) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

// Recognized two-character technical terms. Keep ordinary short function
// words excluded so phrases such as "in a" do not become false searches.
const SHORT_SEARCH_TERMS = new Set(['ai', 'ia', 'ui', 'db', 'pr', '3d']);

export function finderWords(goal) {
  if (typeof goal !== 'string') return [];
  // Keep technical names such as C++, C#, F# and Next.js intact. Other
  // punctuation remains a separator, as in ordinary natural-language goals.
  const tokens = normalize(goal).match(/[a-z0-9]+(?:\.[a-z0-9]+)*(?:\+\+|#)?/g) || [];
  return tokens.filter((word) => (
    word.length > 2 || SHORT_SEARCH_TERMS.has(word) || /^[a-z]#$/.test(word)
  ));
}

export function findStack(goal, listings, limit = 5) {
  // Validate configuration even when a query has no searchable tokens.
  // Otherwise a blank or punctuation-only query silently hides a malformed
  // catalog or invalid limit, making bad caller input appear successful.
  if (!Array.isArray(listings)) throw new TypeError('Finder catalog is not an array');
  if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('Invalid finder limit');
  const words = finderWords(goal);
  if (!words.length) return [];
  // A search made only of short technical abbreviations must find a literal
  // complete token, not just a broad category related to that abbreviation.
  const shortOnly = words.every((word) => word.length <= 2);

  const categories = new Set(Object.entries(SYNONYMS).filter(([category, synonyms]) =>
    words.some((word) => (
      // Short technical abbreviations must not prefix-match unrelated
      // categories: "PR" is for pull requests, not "productivity".
      (category === word || (word.length > 2 && category.startsWith(word)))
      || synonyms.some((synonym) => (
        word.length > 2
          ? synonym.startsWith(word) || word.startsWith(synonym)
          : synonym === word
      ))
    ))).map(([category]) => category));

  // Validate the archive flag before filtering. A string like "false" is
  // truthy in JavaScript and would otherwise silently hide an active tool;
  // a malformed falsey value could instead appear as a recommendation.
  const active = listings.filter((listing) => {
    if (!listing || typeof listing !== 'object' || Array.isArray(listing)
      || (listing.archived !== undefined && typeof listing.archived !== 'boolean')) {
      throw new TypeError('Finder catalog contains invalid listing metadata');
    }
    return listing.archived !== true;
  });
  const scored = active.map((listing) => {
    if (
      typeof listing.slug !== 'string'
      || typeof listing.name !== 'string'
      || typeof listing.description !== 'string'
      || typeof listing.category !== 'string'
      || !Array.isArray(listing.tags)
      || !listing.tags.every((tag) => typeof tag === 'string')
      || !Number.isSafeInteger(listing.stars)
      || listing.stars < 0
    ) {
      throw new TypeError('Finder catalog contains invalid listing metadata');
    }
    const haystack = normalize(listing.name + ' ' + listing.description);
    const tags = listing.tags.map(normalize);
    // Short technical terms must match complete tokens, not fragments:
    // PR in "productivity", AI in "paid", UI in "build", etc.
    const needsShortMatch = words.some((word) => word.length <= 2);
    const shortHaystack = needsShortMatch ? new Set(finderWords(haystack)) : null;
    const shortTags = needsShortMatch ? new Set(tags.flatMap(finderWords)) : null;
    // A category is only supporting evidence for abbreviation-only searches:
    // "PR" must not recommend every dev-tool, "UI" every browser/design kit,
    // or "DB" every database listing that never mentions the requested token.
    const directShortMatch = !shortOnly || words.some(
      (word) => shortTags.has(word) || shortHaystack.has(word)
    );
    let relevance = directShortMatch && categories.has(listing.category) ? 3 : 0;
    for (const word of words) {
      if (word.length <= 2) {
        if (shortTags.has(word)) relevance += 3;
        else if (shortHaystack.has(word)) relevance += 1;
      } else if (tags.some((tag) => tag.startsWith(word))) relevance += 3;
      else if (haystack.includes(word)) relevance += 1;
    }
    // Stars only break ranking ties after a semantic match. A very large
    // popularity count must never turn an unrelated listing into a result.
    return { listing, relevance, score: relevance + Math.log10(listing.stars + 1) / 10 };
  }).filter((item) => item.relevance > 0).sort((a, b) => b.score - a.score);

  // Prefer category diversity among the first three; then fill remaining
  // slots so single-category matches are not artificially hidden.
  const selected = [];
  const selectedSlugs = new Set();
  const categoriesUsed = new Set();
  for (const { listing } of scored) {
    if (selected.length >= limit) break;
    // A duplicated slug can appear under different categories. De-duplicate
    // here too, not only in the second pass that fills remaining slots.
    if (selectedSlugs.has(listing.slug)) continue;
    if (selected.length < 3 && categoriesUsed.has(listing.category)) continue;
    selected.push(listing);
    selectedSlugs.add(listing.slug);
    categoriesUsed.add(listing.category);
  }
  for (const { listing } of scored) {
    if (selected.length >= limit) break;
    if (!selectedSlugs.has(listing.slug)) {
      selected.push(listing);
      selectedSlugs.add(listing.slug);
    }
  }
  return selected;
}
