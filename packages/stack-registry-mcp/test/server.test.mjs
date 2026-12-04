import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { createLoader, handleMessage, searchListings, TOOLS } from '../lib.mjs';

const FIXTURE = fileURLToPath(new URL('./fixture.json', import.meta.url));
const DATA = JSON.parse(readFileSync(FIXTURE, 'utf8'));
const load = createLoader({ file: FIXTURE });
const call = (name, args, id = 1) => handleMessage({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }, load);
const body = (res) => JSON.parse(res.result.content[0].text);

test('search ranks name/tag hits, filters, hides archived by default', () => {
  assert.deepEqual(searchListings(DATA.listings, { query: 'postgres' }).map((r) => r.slug), ['supabase-mcp', 'neon-mcp'], 'tag hits, ties by stars');
  assert.deepEqual(searchListings(DATA.listings, { query: 'browser' }).map((r) => r.slug), ['playwright-mcp']);
  assert.deepEqual(searchListings(DATA.listings, { query: 'browser', include_archived: true }).map((r) => r.slug), ['old-browser', 'playwright-mcp']);
  assert.deepEqual(searchListings(DATA.listings, { category: 'database', auth: 'api-key' }).map((r) => r.slug), ['neon-mcp']);
  assert.equal(searchListings(DATA.listings, { query: 'zzzz-nothing' }).length, 0);
  assert.equal(searchListings(DATA.listings, { limit: 1 }).length, 1);
});

test('initialize negotiates the protocol version and advertises tools only', async () => {
  const r = await handleMessage({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } }, load);
  assert.equal(r.result.protocolVersion, '2025-06-18');
  assert.deepEqual(r.result.capabilities, { tools: { listChanged: false } });
  assert.equal(r.result.serverInfo.name, 'stack-registry');
  const unknown = await handleMessage({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '1999-01-01' } }, load);
  assert.equal(unknown.result.protocolVersion, '2025-11-25');
});

test('tools/list: four read-only tools with object input schemas', async () => {
  const r = await handleMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, load);
  assert.deepEqual(r.result.tools.map((t) => t.name), ['search_listings', 'get_listing', 'get_install_config', 'list_categories']);
  for (const t of TOOLS) { assert.equal(t.inputSchema.type, 'object'); assert.equal(t.annotations.readOnlyHint, true); assert.equal(t.annotations.destructiveHint, false); }
});

test('tools: get_listing, get_install_config (client filter), list_categories, errors', async () => {
  assert.equal(body(await call('get_listing', { slug: 'Playwright-MCP' })).registry_id, 'SR-001');
  const cfg = body(await call('get_install_config', { slug: 'playwright-mcp', client: 'claude' }));
  assert.deepEqual(cfg.configs.map((c) => c.client), ['Claude Code']);
  assert.match(cfg.note, /verbatim/);
  assert.match(body(await call('get_install_config', { slug: 'neon-mcp' })).note, /No snippet/);
  assert.deepEqual(body(await call('list_categories', {})), [{ category: 'database', listings: 2 }, { category: 'browser', listings: 1 }]);
  const missing = await call('get_listing', { slug: 'nope' });
  assert.equal(missing.result.isError, true);
  assert.equal((await call('get_listing', {})).result.isError, true);
  const unknownTool = await call('drop_tables', {});
  assert.equal(unknownTool.error.code, -32602);
});

test('JSON-RPC edge cases: notifications get no reply, unknown method, invalid request, data load failure', async () => {
  assert.equal(await handleMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }, load), null);
  assert.equal((await handleMessage({ jsonrpc: '2.0', id: 9, method: 'resources/list' }, load)).error.code, -32601);
  assert.equal((await handleMessage([{ jsonrpc: '2.0', id: 1, method: 'ping' }], load)).error.code, -32600);
  assert.deepEqual((await handleMessage({ jsonrpc: '2.0', id: 3, method: 'ping' }, load)).result, {});
  const broken = createLoader({ url: 'https://example.invalid/x.json', fetchImpl: async () => new Response('nope', { status: 503 }) });
  const r = await handleMessage({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'list_categories', arguments: {} } }, broken);
  assert.equal(r.result.isError, true); assert.match(r.result.content[0].text, /HTTP 503/);
});

test('loader caches network responses for 10 minutes', async () => {
  let calls = 0, t = 0;
  const l = createLoader({ fetchImpl: async () => { calls++; return new Response(JSON.stringify(DATA)); }, now: () => t });
  await l(); await l(); assert.equal(calls, 1);
  t = 11 * 60 * 1000; await l(); assert.equal(calls, 2);
});

test('stdio end to end: newline-delimited JSON-RPC, stdout carries only protocol messages', async () => {
  const child = spawn(process.execPath, [fileURLToPath(new URL('../index.mjs', import.meta.url))], { env: { ...process.env, STACK_REGISTRY_DATA_FILE: FIXTURE }, stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  const msgs = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '0' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'search_listings', arguments: { query: 'postgres', limit: 1 } } },
  ];
  child.stdin.write(msgs.map((m) => JSON.stringify(m)).join('\n') + '\nnot json\n');
  child.stdin.end();
  const code = await new Promise((r) => child.on('close', r));
  assert.equal(code, 0);
  const lines = out.trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(lines.length, 3, 'two responses + one parse error, nothing for the notification');
  const byId = Object.fromEntries(lines.filter((l) => l.id != null).map((l) => [l.id, l]));
  assert.equal(byId[1].result.protocolVersion, '2025-11-25');
  assert.equal(JSON.parse(byId[2].result.content[0].text).results[0].slug, 'supabase-mcp');
  assert.ok(lines.some((l) => l.error?.code === -32700));
});
