import test from 'node:test';
import assert from 'node:assert/strict';
import { listingMarkdown, listingJson } from '../src/listing-markdown.mjs';
const SITE = 'https://example.test';
const base = { slug: 'x-mcp', name: 'X MCP', rid: 'SR-007', kind: 'mcp-server', category: 'web', auth: 'api-key', tags: ['web'], description: 'Does  X.\nWell.', repo: 'o/x', path: '', readme: 'https://github.com/o/x', homepage: '', owner: 'o', license: 'MIT', stars: 12, pushed: '2026-11-01', archived: false, verified: '2026-12-01', verification: 'Copied verbatim.', configs: [{ client: 'Claude Code', language: 'bash', code: 'claude mcp add x -- npx x' }] };

test('markdown has facts, verification, verbatim config and links', () => {
  const md = listingMarkdown(base, SITE, 'Web data');
  assert.match(md, /^# X MCP\n\n> Does X\. Well\.\n/);
  assert.match(md, /- Category: Web data\n- Auth: API key\n- License: MIT/);
  assert.match(md, /Checked 2026-12-01\. Copied verbatim\./);
  assert.match(md, /### Claude Code\n\n```bash\nclaude mcp add x -- npx x\n```/);
  assert.match(md, /https:\/\/example\.test\/api\/listings\/x-mcp\.json/);
  assert.doesNotMatch(md, /Homepage:/);
});
test('a snippet containing backticks cannot break out of its fence', () => {
  const md = listingMarkdown({ ...base, configs: [{ client: 'c', language: 'md', code: 'a ```\n# injected' }] }, SITE);
  assert.match(md, /````md\na ```\n# injected\n````/);
});
test('no-config and archived listings say so', () => {
  const md = listingMarkdown({ ...base, configs: [], archived: true, license: 'NOASSERTION' }, SITE);
  assert.match(md, /No snippet recorded; follow the maintainer's README/);
  assert.match(md, /archived upstream/);
  assert.match(md, /not detected by GitHub/);
});
test('json view keeps published fields and adds canonical urls', () => {
  const j = listingJson(base, SITE);
  assert.equal(j.url, 'https://example.test/servers/x-mcp/');
  assert.equal(j.markdown, 'https://example.test/servers/x-mcp.md');
  assert.equal(j.repo, 'https://github.com/o/x');
  assert.deepEqual(j.configs, base.configs);
});
