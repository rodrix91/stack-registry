#!/usr/bin/env node
// Local integration test for the business layer against `wrangler pages dev` (local D1). Not run in production.
// Usage: npx wrangler pages dev dist --port 8788 & node scripts/business-integration.mjs [--base=http://127.0.0.1:8788]
import { readFileSync } from 'node:fs';
import { signStandardWebhook } from '../functions/_lib/webhooks.ts';
import { signSession, verifySession, csrfToken } from '../functions/_lib/session.ts';
const base = (process.argv.find((a) => a.startsWith('--base='))?.slice(7) ?? 'http://127.0.0.1:8788').replace(/\/$/, '');
const vars = Object.fromEntries(readFileSync('.dev.vars', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
let fail = 0;
const check = (name, cond, extra = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name} ${extra}`); if (!cond) fail++; };
const post = (path, body, headers = {}) => fetch(base + path, { method: 'POST', body, headers, redirect: 'manual' });
const ip = `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.append(k, v); return f; };
const good = { name: 'Integration Tool', repo: 'https://github.com/example/tool', category: 'browser', description: 'Local integration test entry.', email: 'maker@example.com', maintainer: 'on', consent: 'on', website: '' };

let r = await post('/api/submit', form(good), { 'cf-connecting-ip': ip }); let j = await r.json();
check('submit valid -> 201 with id', r.status === 201 && typeof j.id === 'string' && /^[0-9]{13}[a-f0-9]{8}$/.test(j.id), `status=${r.status} id=${j.id}`);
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

const adminOn = !!(vars.GITHUB_CLIENT_ID && vars.GITHUB_CLIENT_SECRET);
r = await fetch(base + '/admin/', { redirect: 'manual' });
check(adminOn ? 'admin without session -> 302 login' : 'admin without OAuth configured -> 503 stub', adminOn ? r.status === 302 : r.status === 503, `status=${r.status}`);
r = await fetch(base + '/admin/export/orders.csv', { redirect: 'manual' }); check('admin export without session -> blocked', r.status === 503 || r.status === 302, `status=${r.status}`);
if (adminOn) {
  r = await fetch(base + '/admin/auth/login', { redirect: 'manual' }); const loc = new URL(r.headers.get('location'));
  check('login -> github.com authorize with PKCE S256', loc.host === 'github.com' && loc.searchParams.get('code_challenge_method') === 'S256');
  r = await fetch(base + '/admin/auth/callback?code=x&state=forged', { redirect: 'manual' }); check('callback with forged state -> 403', r.status === 403);
  const intruder = await signSession(vars.SESSION_SECRET, { id: 1, login: 'rodrix91' });
  r = await fetch(base + '/admin/', { redirect: 'manual', headers: { cookie: `__Host-sr_admin=${intruder}` } }); check('signed session for another GitHub id -> 302', r.status === 302);
  const tok = await signSession(vars.SESSION_SECRET, { id: 71565493, login: 'rodrix91' }); const ck = { cookie: `__Host-sr_admin=${tok}` };
  const csrf = await csrfToken(vars.SESSION_SECRET, await verifySession(vars.SESSION_SECRET, tok));
  r = await fetch(base + '/admin/', { headers: ck }); const page = await r.text();
  check('admin dashboard for rodrix91 id -> 200 with CSRF forms', r.status === 200 && page.includes(`value="${csrf}"`) && r.headers.get('x-robots-tag') === 'noindex');
  const sub = page.match(/action="\/admin\/submissions\/([0-9]{13}[a-f0-9]{8})"/)?.[1];
  const fbody = (o) => new URLSearchParams(o);
  r = await fetch(`${base}/admin/submissions/${sub}`, { method: 'POST', redirect: 'manual', headers: { ...ck, origin: 'https://evil.example' }, body: fbody({ _csrf: csrf, status: 'spam' }) }); check('cross-origin admin POST -> 403', r.status === 403);
  r = await fetch(`${base}/admin/submissions/${sub}`, { method: 'POST', redirect: 'manual', headers: { ...ck, origin: base }, body: fbody({ status: 'spam' }) }); check('admin POST without CSRF token -> 403', r.status === 403);
  r = await fetch(`${base}/admin/submissions/${sub}`, { method: 'POST', redirect: 'manual', headers: { ...ck, origin: base }, body: fbody({ _csrf: csrf, status: 'reviewing' }) }); check('admin POST with token -> 303', r.status === 303);
  r = await fetch(base + '/admin/', { headers: ck }); const after = await r.text();
  check('audit log shows admin.submission.status and csrf rejections', after.includes('admin.submission.status') && after.includes('admin.csrf_rejected'));
  r = await fetch(base + '/admin/auth/logout', { redirect: 'manual', headers: ck }); check('GET logout -> 405', r.status === 405);
  r = await fetch(base + '/admin/auth/logout', { method: 'POST', redirect: 'manual', headers: { ...ck, origin: base }, body: fbody({ _csrf: csrf }) });
  check('POST logout -> 303 and cookie cleared', r.status === 303 && /__Host-sr_admin=;.*Max-Age=0/.test(r.headers.get('set-cookie') ?? ''));
}
console.log(fail ? `${fail} failure(s)` : 'all integration checks passed'); process.exit(fail ? 1 : 0);
