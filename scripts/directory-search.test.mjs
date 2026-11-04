import test from 'node:test';
import assert from 'node:assert/strict';
import { directoryResults, normalizeDirectoryText } from '../src/directory-search.mjs';

const items = [
  { index: 0, name: 'Ética AI', text: 'ética inteligencia artificial ia', category: 'reasoning', auth: 'none' },
  { index: 1, name: 'Automation n8n', text: 'automatización formularios leads n8n', category: 'automation', auth: 'api-key' },
  { index: 2, name: 'Figma Toolkit', text: 'diseño ui componentes figma', category: 'design', auth: 'none' },
  { index: 3, name: 'Postgres Data', text: 'postgres datos sql database', category: 'database', auth: 'oauth' },
  { index: 4, name: 'Automation Manual', text: 'automatizacion workflows tareas', category: 'automation', auth: 'none' },
];

test('normalization removes Spanish diacritics but preserves searchable words', () => {
  assert.equal(normalizeDirectoryText('ÉTICA y AUTOMATIZACIÓN'), 'etica y automatizacion');
  assert.equal(normalizeDirectoryText('Diseño'), 'diseno');
  assert.equal(normalizeDirectoryText(null), '');
  assert.equal(normalizeDirectoryText(42), '');
});

test('directory returns identical matches with and without accents', () => {
  for (const [accented, plain, expected] of [
    ['ética', 'etica', ['Ética AI']],
    ['automatización', 'automatizacion', ['Automation n8n', 'Automation Manual']],
    ['diseño', 'diseno', ['Figma Toolkit']],
  ]) {
    const left = directoryResults(items, { query: accented });
    const right = directoryResults(items, { query: plain });
    assert.deepEqual(left, right, accented);
    assert.deepEqual(left.map((entry) => entry.name), expected, accented);
  }
});

test('natural-language punctuation does not silently hide matching directory entries', () => {
  const corpus = [
    { index: 0, name: 'Figma React', text: 'figma react components', category: 'design', auth: 'none' },
    { index: 1, name: 'Figma Only', text: 'figma illustrations', category: 'design', auth: 'none' },
    { index: 2, name: 'React Only', text: 'react hooks', category: 'design', auth: 'oauth' },
  ];
  const expected = directoryResults(corpus, { query: 'figma react' });
  assert.deepEqual(expected.map((item) => item.name), ['Figma React']);
  for (const query of [
    'figma, react', '¿figma react?', 'FIGMA; REACT!', 'figma / react',
    '"figma" (react)', 'figma: react.', 'figma + react',
  ]) {
    assert.deepEqual(directoryResults(corpus, { query }), expected, query);
  }
  // A punctuation-only input should not be interpreted as an empty filter.
  for (const query of ['...', '¿!?', '+ # /']) {
    assert.deepEqual(directoryResults(corpus, { query }), [], query);
  }
  // Combining accents alone disappear under NFD folding. They must not
  // turn an attempted search into an unfiltered directory view.
  for (const query of ['\u0301', ' \u0303\u0301 ']) {
    assert.deepEqual(directoryResults(corpus, { query }), [], JSON.stringify(query));
    assert.deepEqual(directoryResults(corpus, { query, category: 'design' }), []);
  }
  // A meaningful word with combining accents is still searchable.
  assert.deepEqual(directoryResults(items, { query: 'e\u0301tica' })
    .map((entry) => entry.name), ['Ética AI']);
  assert.deepEqual(directoryResults(corpus, { query: '' }), corpus);
});

test('joined plus signs separate terms without losing technical suffixes', () => {
  const corpus = [
    { index: 0, name: 'Figma React', text: 'figma react', category: 'design', auth: 'none' },
    { index: 1, name: 'Figma Only', text: 'figma', category: 'design', auth: 'none' },
    { index: 2, name: 'React Only', text: 'react', category: 'dev-tools', auth: 'none' },
    { index: 3, name: 'Next.js C#', text: 'next.js c# integration', category: 'dev-tools', auth: 'none' },
    { index: 4, name: 'Next.js C++', text: 'next.js c++ integration', category: 'dev-tools', auth: 'none' },
    { index: 5, name: 'MCP server', text: 'mcp-server', category: 'dev-tools', auth: 'none' },
  ];
  const figma = directoryResults(corpus, { query: 'figma react' });
  for (const query of ['figma+react', 'figma + react', 'figma/react', 'figma,react']) {
    assert.deepEqual(directoryResults(corpus, { query }), figma, query);
  }
  assert.deepEqual(figma.map((entry) => entry.name), ['Figma React']);
  assert.deepEqual(
    directoryResults(corpus, { query: 'Next.js+C#' }).map((entry) => entry.name),
    ['Next.js C#'],
  );
  assert.deepEqual(
    directoryResults(corpus, { query: 'Next.js+C++' }).map((entry) => entry.name),
    ['Next.js C++'],
  );
  assert.deepEqual(
    directoryResults(corpus, { query: 'C+++Next.js' }).map((entry) => entry.name),
    ['Next.js C++'],
  );
  assert.deepEqual(
    directoryResults(corpus, { query: 'mcp-server' }).map((entry) => entry.name),
    ['MCP server'],
  );
});

test('hyphen and underscore queries also match spaced technical names', () => {
  const corpus = [
    { index: 0, name: 'PR Review', text: 'PR review for GitHub', category: 'dev-tools', auth: 'none' },
    { index: 1, name: 'Code Review', text: 'code review templates', category: 'dev-tools', auth: 'none' },
    { index: 2, name: 'MCP Server', text: 'mcp-server', category: 'dev-tools', auth: 'none' },
    { index: 3, name: 'Productivity', text: 'productivity reviewer', category: 'productivity', auth: 'none' },
    { index: 4, name: 'MCP Basics', text: 'mcp basics', category: 'dev-tools', auth: 'none' },
  ];
  for (const query of ['PR-review', 'PR_review', 'PR review']) {
    assert.deepEqual(directoryResults(corpus, { query }).map((x) => x.name), ['PR Review'], query);
  }
  for (const query of ['code-review', 'code_review', 'code review']) {
    assert.deepEqual(directoryResults(corpus, { query }).map((x) => x.name), ['Code Review'], query);
  }
  for (const query of ['mcp-server', 'mcp_server', 'mcp server']) {
    assert.deepEqual(directoryResults(corpus, { query }).map((x) => x.name), ['MCP Server'], query);
  }
  assert.deepEqual(directoryResults(corpus, { query: 'pr-review', category: 'productivity' }), []);
  assert.deepEqual(directoryResults(corpus, { query: 'mcp-nonexistent' }), []);
});

test('short technical directory searches do not match unrelated substrings', () => {
  const corpus = [
    { index: 0, name: 'Productivity', text: 'productivity paid Google builder', category: 'other', auth: 'none' },
    { index: 1, name: 'PR Toolkit', text: 'PR tooling for GitHub', category: 'dev-tools', auth: 'none' },
    { index: 2, name: 'AI Assistant', text: 'AI-powered research', category: 'ai', auth: 'api-key' },
    { index: 3, name: 'Go Server', text: 'Go server with database', category: 'cloud', auth: 'none' },
    { index: 4, name: 'C Sharp', text: 'C# integration with C++', category: 'dev-tools', auth: 'none' },
  ];
  assert.deepEqual(directoryResults(corpus, { query: 'PR' }).map((x) => x.name), ['PR Toolkit']);
  assert.deepEqual(directoryResults(corpus, { query: 'AI' }).map((x) => x.name), ['AI Assistant']);
  assert.deepEqual(directoryResults(corpus, { query: 'Go' }).map((x) => x.name), ['Go Server']);
  assert.deepEqual(directoryResults(corpus, { query: 'C#' }).map((x) => x.name), ['C Sharp']);
  assert.deepEqual(directoryResults(corpus, { query: 'PR', category: 'other' }), []);
  assert.deepEqual(directoryResults(corpus, { query: 'product' }).map((x) => x.name),
    ['Productivity']);
});

test('technical query tokens keep internal punctuation and combine with filters', () => {
  const entries = [
    { index: 0, name: 'Next.js C++', text: 'next.js c++ integration', category: 'dev-tools', auth: 'none' },
    { index: 1, name: 'Next.js C#', text: 'next.js c# integration', category: 'dev-tools', auth: 'api-key' },
    { index: 2, name: 'NextJS basics', text: 'nextjs javascript', category: 'dev-tools', auth: 'none' },
  ];
  assert.deepEqual(
    directoryResults(entries, { query: '¿Next.js + C++?', category: 'dev-tools', auth: 'none' })
      .map((entry) => entry.name),
    ['Next.js C++'],
  );
  assert.deepEqual(
    directoryResults(entries, { query: 'Next.js / C#', sort: 'name' })
      .map((entry) => entry.name),
    ['Next.js C#'],
  );
  assert.deepEqual(directoryResults(items, { query: 'diseño, figma!' })
    .map((item) => item.name), ['Figma Toolkit']);
  assert.deepEqual(directoryResults(items, { query: 'n8n.' })
    .map((item) => item.name), ['Automation n8n']);
});

test('all query words are required, combining with category and authentication', () => {
  assert.deepEqual(
    directoryResults(items, { query: 'AUTOMATIZACIÓN leads', category: 'automation', auth: 'api-key' })
      .map((entry) => entry.name),
    ['Automation n8n'],
  );
  assert.deepEqual(directoryResults(items, { query: 'automatiZacion', auth: 'oauth' }), []);
  assert.deepEqual(directoryResults(items, { category: 'automation', auth: 'none' })
    .map((entry) => entry.name), ['Automation Manual']);
  assert.deepEqual(directoryResults(items, { query: 'no-such-product' }), []);
});

test('default order follows original featured/archived and star order', () => {
  const original = directoryResults(items);
  assert.deepEqual(original.map((entry) => entry.index), [0, 1, 2, 3, 4]);
  assert.deepEqual(directoryResults(items, { query: '   ' }), original);
  assert.deepEqual(directoryResults(items, { sort: 'stars' }), original);
});

test('A-Z sorting is deterministic and stable even for equal names', () => {
  const sorted = directoryResults(items, { sort: 'name' });
  assert.deepEqual(sorted.map((entry) => entry.name),
    ['Automation Manual', 'Automation n8n', 'Ética AI', 'Figma Toolkit', 'Postgres Data']);
  const duplicates = [
    { ...items[0], name: 'Same', index: 3 },
    { ...items[1], name: 'Same', index: 1 },
    { ...items[2], name: 'Same', index: 2 },
  ];
  assert.deepEqual(directoryResults(duplicates, { sort: 'name' }).map((entry) => entry.index), [1, 2, 3]);
});

test('invalid inputs fail without silently changing the order', () => {
  assert.throws(() => directoryResults({}), /must be an array/);
  assert.throws(() => directoryResults(items, { sort: 'random' }), /Invalid directory sort/);
  assert.deepEqual(items.map((item) => item.index), [0, 1, 2, 3, 4]);
});

test('malformed directory filters do not silently return the full catalog', () => {
  const invalid = [null, false, 0, 123, [], {}, ['automation']];
  for (const key of ['query', 'category', 'auth']) {
    for (const value of invalid) {
      assert.throws(
        () => directoryResults(items, { [key]: value }),
        new RegExp(`Directory ${key} must be a string`),
        `${key}=${String(value)}`,
      );
    }
  }
  // Explicit empty strings and omitted filters retain the existing behavior.
  assert.deepEqual(directoryResults(items, { query: '', category: '', auth: '' }), items);
  assert.deepEqual(directoryResults(items, {}), items);
});

test('malformed directory records fail before empty or filtered-out results', () => {
  const invalid = [
    null, undefined, false, [], {},
    { ...items[0], index: undefined },
    { ...items[0], index: -1 },
    { ...items[0], index: 1.5 },
    { ...items[0], index: Number.MAX_SAFE_INTEGER + 1 },
    { ...items[0], name: null },
    { ...items[0], text: 42 },
    { ...items[0], category: undefined },
    { ...items[0], auth: [] },
  ];
  const filters = [
    {},
    { query: '...' },
    { query: '\u0301' },
    { query: 'nonexistent' },
    { query: 'figma', category: 'not-a-category' },
    { query: 'figma', sort: 'name' },
  ];
  for (const bad of invalid) {
    for (const filter of filters) {
      assert.throws(
        () => directoryResults([items[1], bad], filter),
        /Directory entries contain invalid listing metadata/,
        JSON.stringify(filter),
      );
    }
  }
});

test('duplicate and unsafe DOM indexes cannot silently toggle the wrong rows', () => {
  for (const index of [0, 1]) {
    const duplicate = [{ ...items[0], index }, { ...items[1], index }];
    for (const query of ['', '...', 'unrelated']) {
      assert.throws(
        () => directoryResults(duplicate, { query }),
        /Directory entries contain duplicate listing indexes/,
        query,
      );
    }
  }
  const valid = [items[2], items[0], items[1]];
  const before = valid.map((entry) => entry.index);
  assert.deepEqual(directoryResults(valid).map((entry) => entry.index), [0, 1, 2]);
  assert.deepEqual(
    directoryResults(valid, { sort: 'name' }).map((entry) => entry.name),
    ['Automation n8n', 'Ética AI', 'Figma Toolkit'],
  );
  assert.deepEqual(valid.map((entry) => entry.index), before);
});

test('large search remains stable across repeated queries', () => {
  const large = Array.from({ length: 700 }, (_, index) => ({
    index,
    name: 'Item ' + index,
    text: index % 2 ? 'automatización n8n' : 'postgres base de datos',
    category: index % 2 ? 'automation' : 'database',
    auth: index % 2 ? 'api-key' : 'none',
  }));
  const a = directoryResults(large, { query: 'automatizacion', category: 'automation' });
  const b = directoryResults(large, { query: 'AUTOMATIZACIÓN', category: 'automation' });
  assert.deepEqual(a, b);
  assert.equal(a.length, 350);
  assert.ok(a.every((item) => item.index % 2 === 1));
});

test('dotted file and framework names expose short complete segments', () => {
  const corpus = [
    { index: 0, name: 'Next.js', text: 'next.js framework', category: 'dev-tools', auth: 'none' },
    { index: 1, name: 'CLAUDE.md', text: 'claude.md instructions', category: 'ai', auth: 'none' },
    { index: 2, name: 'C++', text: 'c++ compiler', category: 'dev-tools', auth: 'none' },
    { index: 3, name: 'C#', text: 'c# compiler', category: 'dev-tools', auth: 'none' },
    { index: 4, name: 'Google', text: 'google productivity', category: 'other', auth: 'none' },
  ];
  const names = (query) => directoryResults(corpus, { query }).map((entry) => entry.name);

  assert.deepEqual(names('JS'), ['Next.js']);
  assert.deepEqual(names('next js'), ['Next.js']);
  assert.deepEqual(names('MD'), ['CLAUDE.md']);
  assert.deepEqual(names('.md'), ['CLAUDE.md']);
  assert.deepEqual(names('C++'), ['C++']);
  assert.deepEqual(names('C#'), ['C#']);
  assert.deepEqual(names('C'), []);
  assert.deepEqual(names('Go'), []);
  assert.deepEqual(
    directoryResults(corpus, { query: 'JS', category: 'ai' }),
    [],
  );
});
