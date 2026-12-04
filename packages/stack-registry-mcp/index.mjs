#!/usr/bin/env node
// Stack Registry MCP server (stdio). Read-only. Zero dependencies.
// Env: STACK_REGISTRY_URL (listing JSON URL, default the public site), STACK_REGISTRY_DATA_FILE (local JSON file instead of the network).
import { createInterface } from 'node:readline';
import { createLoader, handleMessage, DEFAULT_URL } from './lib.mjs';

const load = createLoader({ url: process.env.STACK_REGISTRY_URL || DEFAULT_URL, file: process.env.STACK_REGISTRY_DATA_FILE || undefined });
const send = (obj) => process.stdout.write(JSON.stringify(obj) + '\n');
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
let pending = 0, closed = false;
const maybeExit = () => { if (closed && pending === 0) process.exit(0); };

rl.on('line', async (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); return; }
  pending++;
  try { const res = await handleMessage(msg, load); if (res) send(res); }
  finally { pending--; maybeExit(); }
});
rl.on('close', () => { closed = true; maybeExit(); });
process.stderr.write('stack-registry MCP server ready (stdio)\n');
