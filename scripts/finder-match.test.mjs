import test from 'node:test';
import assert from 'node:assert/strict';
import { findStack, finderWords } from '../src/finder-match.mjs';

const listing = (slug, category, tags = [], description = '', stars = 10, archived = false) => ({
  slug, category, tags, description, stars, archived, name: slug,
});
const entries = [
  listing('browser-playwright', 'browser', ['test', 'browser', 'playwright'], 'Browser automation and testing', 550),
  listing('data-postgres', 'database', ['postgres', 'sql', 'supabase'], 'PostgreSQL database for SaaS', 450),
  listing('design-figma', 'design', ['figma', 'react', 'components'], 'Build UI components from Figma', 350),
  listing('automation-n8n', 'automation', ['n8n', 'workflow', 'leads'], 'Automate lead forms and workflows', 250),
  listing('observe-errors', 'observability', ['debug', 'logs', 'errors'], 'Production monitoring and error logging', 150),
  listing('archived-figma', 'design', ['figma'], 'Design components', 9999, true),
];

test('empty, whitespace-only and invalid queries do not return recommendations', () => {
  for (const query of ['', ' ', 'a b', '...']) {
    assert.deepEqual(findStack(query, entries), [], JSON.stringify(query));
  }
  assert.deepEqual(finderWords('Automatización y revisión de código'), [
    'automatizacion', 'revision', 'codigo',
  ]);
  assert.deepEqual(finderWords('diseño y programación'), ['diseno', 'programacion']);
});

test('technical-language queries retain C++, C#, F# and dotted names', () => {
  assert.deepEqual(finderWords('C++, C#, F# and Next.js!'), [
    'c++', 'c#', 'f#', 'and', 'next.js',
  ]);
  assert.deepEqual(finderWords('!!! +++ ###'), []);
  const tools = [
    listing('cpp-sdk', 'dev-tools', ['c++'], 'Native development', 90),
    listing('csharp-sdk', 'dev-tools', ['c#'], 'Managed development', 80),
    listing('fsharp-sdk', 'dev-tools', ['f#'], 'Functional development', 70),
    listing('java-sdk', 'dev-tools', ['java'], 'Java development', 60),
  ];
  assert.deepEqual(findStack('C++', tools).map((item) => item.slug), ['cpp-sdk']);
  assert.deepEqual(findStack('C#', tools).map((item) => item.slug), ['csharp-sdk']);
  assert.deepEqual(findStack('F#', tools).map((item) => item.slug), ['fsharp-sdk']);
  assert.equal(findStack('programación en C++', tools)[0].slug, 'cpp-sdk');
});

test('PR abbreviation does not recommend unrelated productivity listings', () => {
  const catalog = [
    listing('pull-request-helper', 'dev-tools', ['pr', 'github'], 'Code review', 50),
    listing('personal-notes', 'productivity', ['notion', 'notes'], 'Personal knowledge base', 1000),
  ];
  assert.deepEqual(findStack('PR', catalog).map((item) => item.slug), ['pull-request-helper']);
  assert.deepEqual(findStack('PR', [catalog[1]]), []);
});

test('mixed goals require every short technical abbreviation as a complete token', () => {
  const catalog = [
    listing('popular-workflows', 'automation', ['workflow'], 'Automation for teams', 9000000),
    listing('pr-workflows', 'automation', ['pr', 'workflow'], 'Pull request automation', 40),
    listing('generic-design', 'design', ['react'], 'React design components', 8000000),
    listing('ui-design', 'design', ['ui', 'react'], 'UI components for React', 25),
    listing('ai-only', 'automation', ['ai', 'workflow'], 'AI workflows', 5000),
    listing('ui-only', 'design', ['ui'], 'UI design', 5000),
    listing('ai-ui', 'design', ['ai', 'ui'], 'AI-assisted UI components', 5),
  ];
  assert.deepEqual(
    findStack('PR workflow', catalog).map((item) => item.slug), ['pr-workflows'],
  );
  // The finder still makes broad recommendations for longer goal words,
  // but every result must actually include the explicit UI abbreviation.
  assert.deepEqual(
    findStack('UI react', catalog).map((item) => item.slug),
    ['ui-design', 'ui-only', 'ai-ui'],
  );
  assert.deepEqual(
    findStack('AI UI', catalog).map((item) => item.slug), ['ai-ui'],
  );
  assert.deepEqual(
    findStack('PR workflow', [catalog[0]]), [],
  );
  // The broad recommendation behavior is unchanged for ordinary longer words.
  assert.deepEqual(findStack('workflow', [catalog[0]]).map((item) => item.slug),
    ['popular-workflows']);
});

test('short finder terms require complete tags or descriptive words', () => {
  const unrelated = [
    listing('productivity-portal', 'productivity', ['productivity'], 'Paid Google tools', 1000),
    listing('build-portal', 'cloud', ['builder'], 'Build deployments with guides', 900),
  ];
  for (const term of ['PR', 'AI', 'UI', 'DB']) {
    assert.deepEqual(findStack(term, unrelated), [], term);
  }
  const relevant = [
    listing('pr-review', 'dev-tools', ['pr-tools'], 'GitHub PR review', 20),
    listing('ai-helper', 'automation', ['ai-enabled'], 'AI assistant for workflow', 15),
    listing('ui-kit', 'design', ['ui-kit'], 'Design UI components', 10),
    listing('db-adapter', 'database', ['db-tools'], 'DB connectors', 8),
  ];
  for (const [term, slug] of [['PR', 'pr-review'], ['AI', 'ai-helper'],
    ['UI', 'ui-kit'], ['DB', 'db-adapter']]) {
    assert.ok(findStack(term, relevant).some((item) => item.slug === slug), term);
  }
  assert.deepEqual(findStack('product', unrelated).map((item) => item.slug),
    ['productivity-portal']);
});

test('short technical goals reject category-only matches without exact token evidence', () => {
  const cases = [
    ['PR', 'dev-tools', 'github', 'GitHub repository utilities', 'pr'],
    ['UI', 'design', 'figma', 'Design components and layouts', 'ui'],
    ['UI', 'browser', 'playwright', 'Browser testing utilities', 'ui'],
    ['DB', 'database', 'postgres', 'Database connector and storage', 'db'],
    ['3D', 'gamedev', 'unity', 'Game engine and shaders', '3d'],
  ];
  for (const [query, category, unrelatedTag, unrelatedText, exactTag] of cases) {
    const popular = listing(
      'popular-' + category, category, [unrelatedTag], unrelatedText, 9000000,
    );
    // A broad category suggestion must not invent a PR/UI/DB/3D match.
    assert.deepEqual(findStack(query, [popular]), [], query + ' in ' + category);
    const exact = listing('exact-' + exactTag, category, [exactTag], 'Focused workflow', 1);
    assert.deepEqual(
      findStack(query, [popular, exact]).map((item) => item.slug),
      [exact.slug],
      query + ' should beat unrelated popularity',
    );
  }
  // Longer natural-language goals retain the established category expansion.
  assert.deepEqual(
    findStack('browser testing', [
      listing('general-browser', 'browser', ['automation'], 'Screen interactions', 10),
    ]).map((item) => item.slug),
    ['general-browser'],
  );
});

test('unrelated popularity is never sufficient for a finder recommendation', () => {
  const catalog = [
    listing('unrelated-megastar', 'productivity', ['notion'], 'Personal note taking', 100000000000000),
    listing('postgres-for-teams', 'database', ['postgres'], 'PostgreSQL tools', 10),
  ];
  assert.deepEqual(findStack('postgres', catalog).map((item) => item.slug), ['postgres-for-teams']);
  assert.deepEqual(findStack('postgres', [catalog[0]]), []);
});

test('short technology terms remain searchable without admitting filler words', () => {
  assert.deepEqual(finderWords('AI, IA, UI, DB, PR, 3D!'), [
    'ai', 'ia', 'ui', 'db', 'pr', '3d',
  ]);
  assert.deepEqual(finderWords('a y de en in on'), []);
  const tools = [
    listing('interface-kit', 'design', ['ui'], 'User interface components', 90),
    listing('database-kit', 'database', ['db'], 'SQL storage', 80),
    listing('pull-request-kit', 'dev-tools', ['pr'], 'GitHub workflows', 70),
    listing('three-dimensional-kit', 'gamedev', ['3d'], 'Game art', 60),
    listing('bilingual-ai-kit', 'automation', ['ai', 'ia'], 'Agentes inteligentes', 50),
  ];
  for (const [query, expectedSlug] of [
    ['UI', 'interface-kit'],
    ['DB', 'database-kit'],
    ['PR', 'pull-request-kit'],
    ['3D', 'three-dimensional-kit'],
    ['AI', 'bilingual-ai-kit'],
    ['IA', 'bilingual-ai-kit'],
  ]) {
    assert.equal(findStack(query, tools)[0]?.slug, expectedSlug, query);
  }
  assert.deepEqual(findStack('de en in on', tools), []);
  assert.deepEqual(findStack('C++', [listing('c-plus-plus', 'dev-tools', ['c++'])])
    .map((item) => item.slug), ['c-plus-plus']);
});

test('duplicate slugs cannot consume multiple recommendation slots across categories', () => {
  const duplicated = [
    listing('same-tool', 'design', ['react'], 'React components', 300),
    listing('same-tool', 'database', ['react'], 'React database adapter', 200),
    listing('unique-browser', 'browser', ['react'], 'React browser utilities', 100),
    listing('unique-tools', 'dev-tools', ['react'], 'React developer utilities', 50),
  ];
  const selected = findStack('react', duplicated, 4).map((item) => item.slug);
  assert.deepEqual(selected, ['same-tool', 'unique-browser', 'unique-tools']);
  assert.equal(new Set(selected).size, selected.length);
});

test('accented and unaccented Spanish searches produce identical matches', () => {
  const a = 'automatización de formularios y leads';
  const b = 'automatizacion de formularios y leads';
  assert.deepEqual(findStack(a, entries), findStack(b, entries));
  assert.equal(findStack(a, entries)[0].slug, 'automation-n8n');
  assert.equal(findStack('diseño con figma', entries)[0].slug, 'design-figma');
});

test('existing English examples still find the corresponding tool categories', () => {
  assert.equal(findStack('debug production errors in my next.js app', entries)[0].slug, 'observe-errors');
  assert.equal(findStack('make a unity game prototype', [
    ...entries, listing('unity-engine', 'gamedev', ['unity', 'game'], 'Game prototyping', 10),
  ])[0].slug, 'unity-engine');
  assert.equal(findStack('turn figma designs into react', entries)[0].slug, 'design-figma');
  assert.equal(findStack('test in the browser with playwright', entries)[0].slug, 'browser-playwright');
});

test('archived entries remain excluded even when they have more stars', () => {
  assert.ok(!findStack('figma', entries).some((item) => item.slug === 'archived-figma'));
  assert.deepEqual(findStack('figma', [entries[5]]), []);
});

test('archive flags must be actual booleans, not truthy or falsey substitutes', () => {
  const active = listing('active-figma', 'design', ['figma'], 'Figma components', 20, false);
  const archived = listing('old-figma', 'design', ['figma'], 'Figma components', 9999, true);
  assert.deepEqual(findStack('figma', [active, archived]).map((item) => item.slug), ['active-figma']);
  assert.deepEqual(findStack('figma', [archived]), []);

  // "false" previously hid the active tool; 0/null incorrectly included it.
  for (const archivedValue of ['false', 'true', 0, 1, null, [], {}]) {
    const bad = { ...active, archived: archivedValue };
    assert.throws(
      () => findStack('figma', [bad]),
      /Finder catalog contains invalid listing metadata/,
      JSON.stringify(archivedValue),
    );
  }
  // Keep older in-memory catalogs with an absent optional flag supported.
  const legacy = { ...active };
  delete legacy.archived;
  assert.deepEqual(findStack('figma', [legacy]).map((item) => item.slug), ['active-figma']);
});

test('null, primitive and array catalog entries fail with an actionable error', () => {
  for (const invalid of [null, undefined, 0, 'figma', [], {}]) {
    assert.throws(
      () => findStack('figma', [invalid]),
      /Finder catalog contains invalid listing metadata/,
      String(invalid),
    );
  }
  // One malformed record must not be silently excluded by a valid archived record.
  assert.throws(
    () => findStack('figma', [listing('old', 'design', ['figma'], '', 100, true), null]),
    /Finder catalog contains invalid listing metadata/,
  );
});

test('one-category searches are filled up to five results instead of returning just one', () => {
  const allDesign = Array.from({ length: 6 }, (_, i) => listing(
    'design-' + i, 'design', ['figma'], 'Design tools', 100 - i,
  ));
  assert.deepEqual(findStack('figma', allDesign).map((item) => item.slug), [
    'design-0', 'design-1', 'design-2', 'design-3', 'design-4',
  ]);
  assert.equal(findStack('figma', allDesign, 2).length, 2);
});

test('diverse matches are preferred before repeating a tool category', () => {
  const diverse = [
    listing('database-1', 'database', ['postgres'], 'Database', 500),
    listing('database-2', 'database', ['postgres'], 'Database', 400),
    listing('database-3', 'database', ['postgres'], 'Database', 300),
    listing('browser-1', 'browser', ['test'], 'Browser test', 50),
  ];
  const selected = findStack('postgres test', diverse);
  assert.ok(selected.slice(0, 3).some((item) => item.slug === 'browser-1'));
  assert.equal(new Set(selected.map((item) => item.slug)).size, selected.length);
});

test('malformed catalog data and invalid limits fail closed', () => {
  assert.throws(() => findStack('browser', {}), /not an array/);
  for (const bad of [
    { ...entries[0], stars: -1 },
    { ...entries[0], stars: '500' },
    { ...entries[0], tags: null },
    { ...entries[0], description: undefined },
    { ...entries[0], name: 10 },
  ]) {
    assert.throws(() => findStack('browser', [bad]), /invalid listing metadata/);
  }
  assert.throws(() => findStack('browser', entries, 0), /Invalid finder limit/);
});

test('blank and punctuation-only searches still validate catalog and result limit', () => {
  for (const query of ['', '  ', '!?', 'de en in on', null]) {
    assert.throws(() => findStack(query, null), /Finder catalog is not an array/);
    assert.throws(() => findStack(query, entries, 0), /Invalid finder limit/);
    assert.throws(() => findStack(query, entries, Number.NaN), /Invalid finder limit/);
    assert.deepEqual(findStack(query, entries, 3), []);
  }
});

test('empty goals validate every catalog entry, including archived records', () => {
  const invalid = [
    null,
    { ...entries[0], name: null },
    { ...entries[0], stars: Number.NaN },
    { ...entries[0], tags: ['valid', 42] },
    { ...entries[5], archived: 'true' },
    { ...entries[5], tags: null },
  ];
  for (const goal of ['', '  ', '!?', 'de en in on', null]) {
    for (const bad of invalid) {
      assert.throws(
        () => findStack(goal, [entries[0], bad]),
        /Finder catalog contains invalid listing metadata/,
        `${String(goal)} with malformed entry ${String(bad?.slug ?? bad)}`,
      );
    }
  }

  // A valid, archived-only catalog is still an empty result for any goal.
  for (const goal of ['', 'figma', '!?']) {
    assert.deepEqual(findStack(goal, [entries[5]]), []);
  }
});

test('large catalogs yield stable, bounded and locally ranked results', () => {
  const large = Array.from({ length: 700 }, (_, i) => listing(
    'item-' + i,
    i % 2 ? 'design' : 'database',
    i % 2 ? ['figma'] : ['postgres'],
    'Example',
    i,
  ));
  const first = findStack('postgres database', large);
  assert.deepEqual(first, findStack('postgres database', large));
  assert.ok(first.length > 0 && first.length <= 5);
  assert.ok(first.every((item) => item.category === 'database'));
});
