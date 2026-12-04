// Admin auth tests: GitHub OAuth (mocked GitHub), id allowlist, session cookie, CSRF, logout, audit_log.
// Runs the real Pages Function handlers against an in-memory SQLite DB with the real D1 migration. Run: npm run test:business
import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest as middleware } from '../functions/admin/_middleware.ts';
import { onRequestGet as login } from '../functions/admin/auth/login.ts';
import { onRequestGet as callback } from '../functions/admin/auth/callback.ts';
import { onRequestPost as logoutPost, onRequestGet as logoutGet } from '../functions/admin/auth/logout.ts';
import { onRequestGet as dashboard } from '../functions/admin/index.ts';
import { onRequestPost as setSubmission } from '../functions/admin/submissions/[id].ts';
import { onRequestPost as setOrder } from '../functions/admin/orders/[id].ts';
import { onRequestGet as exportCsv } from '../functions/admin/export/[name].ts';
import { signSession, verifySession, csrfToken, checkCsrf, pkceChallenge, isAllowedAdmin, DEFAULT_ADMIN_GITHUB_ID } from '../functions/_lib/session.ts';
import { memoryKV, createSubmission, listAudit, getSubmission, getOrder } from '../functions/_lib/store.ts';
import { upsertOrder } from '../functions/_lib/orders.ts';

const ORIGIN = 'https://stack-registry-2u7.pages.dev';
const SECRET = 's'.repeat(48);

const envWith = (extra = {}) => ({ KV: memoryKV(), SESSION_SECRET: SECRET, GITHUB_CLIENT_ID: 'Iv1.test', GITHUB_CLIENT_SECRET: 'test-secret', ...extra });
const auditRows = async (env) => {
  const { rows } = await listAudit(env.KV, 100);
  return [...rows].sort((a, b) => b.id.localeCompare(a.id));
};

// Runs request through the admin middleware then the route handler, like Pages does.
async function admin(env, request, handler, params = {}) {
  const ctx = { request, env, params, data: {} };
  ctx.next = () => handler(ctx);
  return middleware(ctx);
}
const cookieHeader = (tok) => ({ cookie: `__Host-sr_admin=${tok}` });
const form = (o) => new URLSearchParams(o).toString();
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };

test('allowlist defaults to rodrix91 numeric GitHub id', () => {
  assert.equal(DEFAULT_ADMIN_GITHUB_ID, '71565493');
  assert.equal(isAllowedAdmin({ id: '71565493', login: 'renamed' }, undefined), true);
  assert.equal(isAllowedAdmin({ id: '1', login: 'rodrix91' }, undefined), false, 'login alone must not grant access');
  assert.equal(isAllowedAdmin(null, undefined), false);
});

test('login redirects to GitHub with state + PKCE S256 and sets a __Host- state cookie', async () => {
  const res = await login({ request: new Request(`${ORIGIN}/admin/auth/login`), env: envWith(), params: {}, data: {} });
  assert.equal(res.status, 302);
  const loc = new URL(res.headers.get('location'));
  assert.equal(loc.origin + loc.pathname, 'https://github.com/login/oauth/authorize');
  assert.equal(loc.searchParams.get('redirect_uri'), `${ORIGIN}/admin/auth/callback`);
  assert.equal(loc.searchParams.get('code_challenge_method'), 'S256');
  const sc = res.headers.get('set-cookie');
  assert.match(sc, /^__Host-sr_oauth_state=[\w-]+\.[\w-]+; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=600/);
  const [state, verifier] = sc.split(';')[0].split('=')[1].split('.');
  assert.equal(loc.searchParams.get('state'), state);
  assert.equal(loc.searchParams.get('code_challenge'), await pkceChallenge(verifier));
});

async function runCallback(env, githubUser, { state = 'st', cookieState = 'st' } = {}) {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), body: init?.body });
    if (String(url).includes('access_token')) return new Response(JSON.stringify({ access_token: 'gho_test' }));
    return new Response(JSON.stringify(githubUser));
  };
  try {
    const req = new Request(`${ORIGIN}/admin/auth/callback?code=abc&state=${state}`, { headers: { cookie: `__Host-sr_oauth_state=${cookieState}.verifier123` } });
    return { res: await callback({ request: req, env, params: {}, data: {} }), calls };
  } finally { globalThis.fetch = realFetch; }
}

test('callback: allowlisted id gets a signed, HttpOnly, Secure, SameSite=Lax session with 8h expiry; audited', async () => {
  const env = envWith();
  const { res, calls } = await runCallback(env, { id: 71565493, login: 'rodrix91' });
  assert.equal(res.status, 302); assert.equal(res.headers.get('location'), '/admin/');
  assert.equal(JSON.parse(calls[0].body).code_verifier, 'verifier123');
  const cookies = res.headers.getSetCookie();
  const session = cookies.find((c) => c.startsWith('__Host-sr_admin='));
  assert.match(session, /; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=28800$/);
  assert.ok(cookies.some((c) => c.startsWith('__Host-sr_oauth_state=;') && c.includes('Max-Age=0')), 'state cookie cleared');
  const v = await verifySession(SECRET, session.split(';')[0].slice('__Host-sr_admin='.length));
  assert.equal(v.id, '71565493'); assert.ok(v.exp - v.iat === 28800);
  assert.deepEqual((await auditRows(env)).map((r) => r.action), ['admin.login']);
});

test('callback: other GitHub user (even with login "rodrix91") is denied and audited', async () => {
  const env = envWith();
  const { res } = await runCallback(env, { id: 999, login: 'rodrix91' });
  assert.equal(res.status, 403);
  assert.ok(!res.headers.getSetCookie().some((c) => c.startsWith('__Host-sr_admin=') && !c.includes('Max-Age=0')));
  assert.deepEqual((await auditRows(env)).map((r) => [r.action, r.subject]), [['admin.denied', 'github_id:999']]);
});

test('callback: state mismatch is rejected before contacting GitHub', async () => {
  const env = envWith();
  const { res, calls } = await runCallback(env, { id: 71565493, login: 'rodrix91' }, { state: 'forged', cookieState: 'st' });
  assert.equal(res.status, 403); assert.equal(calls.length, 0);
  assert.equal((await auditRows(env))[0].action, 'admin.login_failed');
});

test('not configured -> 503 stub for every admin route', async () => {
  const res = await admin({ KV: memoryKV() }, new Request(`${ORIGIN}/admin/`), dashboard);
  assert.equal(res.status, 503);
});

test('middleware: no session / tampered / expired / non-allowlisted -> redirect, never the dashboard', async () => {
  const env = envWith();
  const good = await signSession(SECRET, { id: 71565493, login: 'rodrix91' });
  const expired = await signSession(SECRET, { id: 71565493, login: 'rodrix91' }, 60, Math.floor(Date.now() / 1000) - 3600);
  const other = await signSession(SECRET, { id: 5, login: 'rodrix91' });
  for (const [name, headers] of [['none', {}], ['tampered', cookieHeader(good + 'x')], ['expired', cookieHeader(expired)], ['other', cookieHeader(other)]]) {
    const res = await admin(env, new Request(`${ORIGIN}/admin/`, { headers }), dashboard);
    assert.equal(res.status, 302, name); assert.equal(res.headers.get('location'), '/admin/auth/login', name);
  }
  const res = await admin(env, new Request(`${ORIGIN}/admin/`, { headers: cookieHeader(good) }), dashboard);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-robots-tag'), 'noindex'); assert.equal(res.headers.get('cache-control'), 'no-store');
  const body = await res.text();
  assert.match(body, new RegExp(`name="_csrf" value="${await csrfToken(SECRET, await verifySession(SECRET, good))}"`));
  assert.match(body, /action="\/admin\/auth\/logout"/);
});

test('CSRF: mutation needs same origin AND the per-session token; rejections are audited', async () => {
  const env = envWith();
  const sub = await createSubmission(env.KV, { tool_name: 'T', repo_url: 'https://github.com/a/b', category: 'browser', description: 'd', email: 'm@example.com', is_maintainer: false });
  const tok = await signSession(SECRET, { id: 71565493, login: 'rodrix91' });
  const csrf = await csrfToken(SECRET, await verifySession(SECRET, tok));
  const post = (headers, body) => admin(env, new Request(`${ORIGIN}/admin/submissions/${sub.id}`, { method: 'POST', headers: { ...FORM, ...cookieHeader(tok), ...headers }, body }), setSubmission, { id: sub.id });
  assert.equal((await post({ origin: 'https://evil.example' }, form({ _csrf: csrf, status: 'spam' }))).status, 403, 'cross-origin with valid token');
  assert.equal((await post({ origin: ORIGIN }, form({ status: 'spam' }))).status, 403, 'missing token');
  assert.equal((await post({ origin: ORIGIN }, form({ _csrf: 'x' + csrf.slice(1), status: 'spam' }))).status, 403, 'wrong token');
  assert.equal((await post({}, form({ _csrf: csrf, status: 'spam' }))).status, 403, 'no Origin and no Sec-Fetch-Site');
  const other = await signSession(SECRET, { id: 71565493, login: 'rodrix91' });
  assert.equal((await post({ origin: ORIGIN }, form({ _csrf: await csrfToken(SECRET, await verifySession(SECRET, other)), status: 'spam' }))).status, 403, 'token from another session');
  assert.equal((await getSubmission(env.KV, sub.id)).status, 'new', 'nothing changed');
  assert.equal((await auditRows(env)).filter((r) => r.action === 'admin.csrf_rejected').length, 5);

  const ok = await post({ origin: ORIGIN }, form({ _csrf: csrf, status: 'accepted' }));
  assert.equal(ok.status, 303);
  assert.equal((await getSubmission(env.KV, sub.id)).status, 'accepted');
  const ok2 = await post({ 'sec-fetch-site': 'same-origin' }, form({ _csrf: csrf, status: 'published' }));
  assert.equal(ok2.status, 303, 'Sec-Fetch-Site same-origin accepted when Origin is absent');
  const changes = (await auditRows(env)).filter((r) => r.action === 'admin.submission.status');
  assert.deepEqual(changes.map((r) => [r.actor, r.subject, JSON.parse(r.detail)]), [
    ['github:rodrix91', `submission:${sub.id}`, { from: 'new', to: 'accepted' }], ['github:rodrix91', `submission:${sub.id}`, { from: 'accepted', to: 'published' }]]);
  assert.equal((await post({ origin: ORIGIN }, form({ _csrf: csrf, status: 'drop table' }))).status, 400, 'enum enforced');
});

test('order fulfillment update and CSV export are audited', async () => {
  const env = envWith();
  const order = await upsertOrder(env.KV, { provider: 'whop', providerRef: 'pay_1', product: 'fastTrack', providerProduct: null, amountCents: 5900, currency: 'USD', status: 'paid', email: 'buyer@example.com', toolRef: null });
  const tok = await signSession(SECRET, { id: 71565493, login: 'rodrix91' });
  const csrf = await csrfToken(SECRET, await verifySession(SECRET, tok));
  const res = await admin(env, new Request(`${ORIGIN}/admin/orders/${order.id}`, { method: 'POST', headers: { ...FORM, ...cookieHeader(tok), origin: ORIGIN }, body: form({ _csrf: csrf, fulfillment: 'delivered' }) }), setOrder, { id: order.id });
  assert.equal(res.status, 303);
  assert.equal((await getOrder(env.KV, order.id)).fulfillment, 'delivered');
  const csv = await admin(env, new Request(`${ORIGIN}/admin/export/orders.csv`, { headers: cookieHeader(tok) }), exportCsv, { name: 'orders.csv' });
  assert.equal(csv.status, 200); assert.match(await csv.text(), /pay_1/);
  assert.deepEqual((await auditRows(env)).map((r) => r.action), ['admin.order.fulfillment', 'admin.export']);
});

test('logout: POST with CSRF clears the cookie and is audited; GET and cross-site POST are refused', async () => {
  const env = envWith();
  const tok = await signSession(SECRET, { id: 71565493, login: 'rodrix91' });
  const csrf = await csrfToken(SECRET, await verifySession(SECRET, tok));
  const ctx = (req) => ({ request: req, env, params: {}, data: {} });
  assert.equal(logoutGet().status, 405);
  const evil = await logoutPost(ctx(new Request(`${ORIGIN}/admin/auth/logout`, { method: 'POST', headers: { ...FORM, ...cookieHeader(tok), origin: 'https://evil.example' }, body: form({ _csrf: csrf }) })));
  assert.equal(evil.status, 403);
  const res = await logoutPost(ctx(new Request(`${ORIGIN}/admin/auth/logout`, { method: 'POST', headers: { ...FORM, ...cookieHeader(tok), origin: ORIGIN }, body: form({ _csrf: csrf }) })));
  assert.equal(res.status, 303);
  assert.match(res.headers.get('set-cookie'), /^__Host-sr_admin=; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=0/);
  assert.deepEqual((await auditRows(env)).map((r) => r.action), ['admin.csrf_rejected', 'admin.logout']);
});

test('checkCsrf lets safe methods through', async () => {
  const s = await verifySession(SECRET, await signSession(SECRET, { id: 1, login: 'x' }));
  assert.deepEqual(await checkCsrf(new Request(`${ORIGIN}/admin/`), SECRET, s, null), { ok: true });
});
