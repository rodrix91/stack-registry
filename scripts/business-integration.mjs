#!/usr/bin/env node
// Local integration test for the business layer against `wrangler pages dev` (local D1). Not run in production.
// Usage: npx wrangler pages dev dist --port 8788 & node scripts/business-integration.mjs [--base=http://127.0.0.1:8788]
import { readFileSync } from 'node:fs';
import { signStandardWebhook } from '../functions/_lib/webhooks.ts';
const base = (process.argv.find((a) => a.startsWith('--base='))?.slice(7) ?? 'http://127.0.0.1:8788').replace(/\/$/, '');
const vars = Object.fromEntries(readFileSync('.dev.vars', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
let fail = 0;
const check = (name, cond, extra = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name} ${extra}`); if (!cond) fail++; };
const post = (path, body, headers = {}) => fetch(base + path, { method: 'POST', body, headers, redirect: 'manual' });
const ip = `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.append(k, v); return f; };
const good = { name: 'Integration Tool', repo: 'https://github.com/example/tool', category: 'browser', description: 'Local integration test entry.', email: 'maker@example.com', maintainer: 'on', website: '' };

let r = await post('/api/submit', form(good), { 'cf-connecting-ip': ip }); let j = await r.json();
check('submit valid -> 201 with id', r.status === 201 && j.id > 0, `status=${r.status} id=${j.id}`);
r = await post('/api/submit', form({ ...good, repo: 'http://insecure' }), { 'cf-connecting-ip': ip }); j = await r.json();
check('submit invalid -> 422 with field errors', r.status === 422 && !!j.fields?.repo, `status=${r.status}`);
r = await post('/api/submit', form({ ...good, website: 'spam' }), { 'cf-connecting-ip': ip });
check('honeypot -> 202 silently dropped', r.status === 202);
r = await post('/api/submit', form(good), { 'cf-connecting-ip': ip, origin: 'https://evil.example' });
check('cross-origin -> 403', r.status === 403);
r = await post('/api/submit', 'x', { 'cf-connecting-ip': ip, 'content-type': 'text/plain' });
check('wrong content-type -> 415', r.status === 415);
let last; for (let i = 0; i < 6; i++) last = await post('/api/submit', form(good), { 'cf-connecting-ip': ip });
check('rate limit -> 429 after 5/hour per IP', last.status === 429, `last=${last.status}`);
r = await fetch(base + '/api/submit'); check('GET /api/submit -> 405', r.status === 405);

const body = JSON.stringify({ id: 'msg_int', type: 'payment.succeeded', data: { id: `pay_int_${Date.now()}`, plan: { id: 'plan_cNb8ZAzXZU4yT' }, total: 59, currency: 'usd', user: { email: 'buyer@example.com' } } });
const ts = String(Math.floor(Date.now() / 1000)); const wid = `msg_${Date.now()}`;
const sig = await signStandardWebhook(vars.WHOP_WEBHOOK_SECRET, wid, ts, body);
const wh = (s) => ({ 'content-type': 'application/json', 'webhook-id': wid, 'webhook-timestamp': ts, 'webhook-signature': s });
r = await post('/api/webhooks/whop', body, wh('v1,AAAA')); check('whop bad signature -> 401', r.status === 401);
r = await post('/api/webhooks/whop', body, wh(`v1,${sig}`)); j = await r.json(); check('whop signed payment -> 200', r.status === 200 && j.ok && !j.duplicate);
r = await post('/api/webhooks/whop', body, wh(`v1,${sig}`)); j = await r.json(); check('whop replay -> duplicate ignored', j.duplicate === true);

r = await post(`/api/webhooks/gumroad?token=wrong`, form({ sale_id: 'g1' })); check('gumroad bad token -> 401', r.status === 401);
r = await post(`/api/webhooks/gumroad?token=${encodeURIComponent(vars.GUMROAD_PING_TOKEN)}`, form({ sale_id: `g_${Date.now()}`, product_permalink: 'vrwyhr', price: '14900', currency: 'usd', email: 'g@example.com' }));
check('gumroad valid ping -> 200', r.status === 200);

r = await fetch(base + '/admin/', { redirect: 'manual' }); check('admin without OAuth configured -> 503 stub', r.status === 503);
r = await fetch(base + '/admin/export/orders.csv', { redirect: 'manual' }); check('admin export without session -> blocked', r.status === 503 || r.status === 302, `status=${r.status}`);
console.log(fail ? `${fail} failure(s)` : 'all integration checks passed'); process.exit(fail ? 1 : 0);
