// Unit tests for the business layer (no network, no Cloudflare runtime). Run: npm run test:business
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSubmission, isHoneypotFilled } from '../functions/_lib/validate.ts';
import { verifyStandardWebhook, signStandardWebhook, verifyGumroadToken } from '../functions/_lib/webhooks.ts';
import { signSession, verifySession, readCookie } from '../functions/_lib/session.ts';
import { allow } from '../functions/_lib/ratelimit.ts';
import { normalizeWhop, normalizeGumroad, firstDelivery } from '../functions/_lib/orders.ts';
import { productFromWhopPlan, productFromGumroad } from '../functions/_lib/products.ts';
import { escapeHtml, csvCell, timingSafeEqual } from '../functions/_lib/http.ts';
import { verifyTurnstile } from '../functions/_lib/turnstile.ts';

const good = { name: 'Playwright MCP', repo: 'https://github.com/microsoft/playwright-mcp', category: 'browser', description: 'Browser automation for agents.', email: 'Maker@Example.com', maintainer: 'on' };

test('valid submission is normalized', () => {
  const r = validateSubmission(good);
  assert.equal(r.ok, true);
  assert.equal(r.value.email, 'maker@example.com');
  assert.equal(r.value.maintainer, true);
});
test('rejects non-https, credentialed and malformed repo URLs', () => {
  for (const repo of ['http://github.com/a/b', 'javascript:alert(1)', 'https://user:pw@github.com/a/b', 'https://localhost', 'not a url', 'https://x.com/' + 'a'.repeat(200)]) {
    const r = validateSubmission({ ...good, repo }); assert.equal(r.ok, false, repo); assert.ok(r.errors.repo, repo);
  }
});
test('rejects unknown category, long fields, bad email, control/bidi chars', () => {
  assert.ok(validateSubmission({ ...good, category: 'nope' }).errors.category);
  assert.ok(validateSubmission({ ...good, name: 'x'.repeat(81) }).errors.name);
  assert.ok(validateSubmission({ ...good, description: 'y'.repeat(241) }).errors.description);
  assert.ok(validateSubmission({ ...good, email: 'a@b' }).errors.email);
  assert.ok(validateSubmission({ ...good, name: 'evil\u202Etxt' }).errors.name);
  assert.ok(validateSubmission({}).errors.name);
});
test('honeypot', () => { assert.equal(isHoneypotFilled({ website: 'x' }), true); assert.equal(isHoneypotFilled({ website: '' }), false); });

test('Standard Webhooks: valid, tampered, stale, missing, unconfigured', async () => {
  const secret = 'ws_test_0123456789abcdef', id = 'msg_1', now = 1_800_000_000, ts = String(now), body = '{"type":"payment.succeeded"}'; // gitleaks:allow (public test fixture / Standard Webhooks spec vector)
  const sig = await signStandardWebhook(secret, id, ts, body);
  const h = (s) => new Headers({ 'webhook-id': id, 'webhook-timestamp': ts, 'webhook-signature': s });
  assert.deepEqual(await verifyStandardWebhook(secret, h(`v1,${sig}`), body, 300, now), { ok: true, id });
  assert.equal((await verifyStandardWebhook(secret, h(`v1a,x v1,${sig}`), body, 300, now)).ok, true, 'multiple signatures');
  assert.equal((await verifyStandardWebhook(secret, h(`v1,${sig}`), body + ' ', 300, now)).ok, false);
  assert.equal((await verifyStandardWebhook('ws_other', h(`v1,${sig}`), body, 300, now)).ok, false);
  assert.deepEqual(await verifyStandardWebhook(secret, h(`v1,${sig}`), body, 300, now + 301), { ok: false, reason: 'stale_timestamp' });
  assert.deepEqual(await verifyStandardWebhook(secret, new Headers(), body, 300, now), { ok: false, reason: 'missing_headers' });
  assert.deepEqual(await verifyStandardWebhook(undefined, h(`v1,${sig}`), body, 300, now), { ok: false, reason: 'not_configured' });
});
test('Standard Webhooks whsec_ keys are base64-decoded (spec vector)', async () => {
  // Vector from the Standard Webhooks reference implementation.
  const secret = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw'; // gitleaks:allow (public test fixture / Standard Webhooks spec vector)
  const sig = await signStandardWebhook(secret, 'msg_p5jXN8AQM9LWM0D4loKWxJek', '1614265330', '{"test": 2432232314}'); // gitleaks:allow (public test fixture / Standard Webhooks spec vector)
  assert.equal(sig, 'g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=');
});
test('Gumroad token: constant-time, min length', () => {
  const t = 'a'.repeat(32);
  assert.equal(verifyGumroadToken(t, new URL(`https://x/api?token=${t}`)), true);
  assert.equal(verifyGumroadToken(t, new URL('https://x/api?token=bad')), false);
  assert.equal(verifyGumroadToken('short', new URL('https://x/api?token=short')), false);
  assert.equal(verifyGumroadToken(undefined, new URL('https://x/api')), false);
});

test('session sign/verify, tamper, expiry, weak secret', async () => {
  const s = 'k'.repeat(40), now = 1_800_000_000;
  const tok = await signSession(s, { id: 71565493, login: 'rodrix91' }, 3600, now);
  const v = await verifySession(s, tok, now + 10);
  assert.equal(v.id, '71565493'); assert.equal(v.login, 'rodrix91'); assert.equal(v.exp, now + 3600);
  assert.equal(await verifySession(s, tok, now + 3601), null);
  assert.equal(await verifySession('z'.repeat(40), tok, now), null);
  const [p, sig] = tok.split('.');
  const forged = Buffer.from(JSON.stringify({ sub: '1', login: 'attacker', sid: 'x', iat: now, exp: now + 999 })).toString('base64url');
  assert.equal(await verifySession(s, `${forged}.${sig}`, now), null);
  assert.equal(await verifySession(s, `${p}.`, now), null);
  await assert.rejects(signSession('short', { id: 1, login: 'x' }));
  assert.equal(readCookie(new Request('https://x', { headers: { cookie: 'a=1; __Host-sr_admin=abc.def' } }), '__Host-sr_admin'), 'abc.def');
});

function fakeDb() {
  const counts = new Map(); const events = new Set();
  return { prepare(sql) { let args = []; const stmt = {
    bind(...a) { args = a; return stmt; },
    async first() { if (sql.includes('rate_limits')) { const k = args.join('|'); counts.set(k, (counts.get(k) ?? 0) + 1); return { count: counts.get(k) }; } return null; },
    async run() { if (sql.includes('webhook_events')) { const k = args.slice(0, 2).join('|'); const fresh = !events.has(k); events.add(k); return { meta: { changes: fresh ? 1 : 0 } }; } return { meta: { changes: 1 } }; },
    async all() { return { results: [] }; } }; return stmt; } };
}
test('rate limit: 5 per window, resets next window', async () => {
  const db = fakeDb(), now = 1_800_000_000 - (1_800_000_000 % 3600);
  for (let i = 0; i < 5; i++) assert.equal(await allow(db, 'submit:a', 5, 3600, now + i), true);
  assert.equal(await allow(db, 'submit:a', 5, 3600, now + 10), false);
  assert.equal(await allow(db, 'submit:b', 5, 3600, now + 10), true, 'other bucket');
  assert.equal(await allow(db, 'submit:a', 5, 3600, now + 3600), true, 'next window');
});
test('webhook idempotency', async () => {
  const db = fakeDb();
  assert.equal(await firstDelivery(db, 'whop', 'msg_1', 'payment.succeeded'), true);
  assert.equal(await firstDelivery(db, 'whop', 'msg_1', 'payment.succeeded'), false);
});

test('product mapping from src/config.ts', () => {
  assert.equal(productFromWhopPlan('plan_cNb8ZAzXZU4yT'), 'fastTrack');
  assert.equal(productFromWhopPlan('plan_MGSwS0lLOUZYn'), 'featured');
  assert.equal(productFromWhopPlan('plan_fdADqIsvT9qmj'), 'sponsorship');
  assert.equal(productFromWhopPlan('plan_other'), 'unknown');
  assert.equal(productFromGumroad('goykz'), 'fastTrack');
  assert.equal(productFromGumroad('oizzdi'), 'sponsorship');
});
test('normalize Whop payment and membership', () => {
  const o = normalizeWhop('payment.succeeded', { id: 'pay_1', plan: { id: 'plan_cNb8ZAzXZU4yT' }, total: 59, currency: 'usd', user: { email: 'm@x.dev' }, custom_field_responses: [{ answer: 'Tool X https://github.com/x/y' }] });
  assert.equal(o.product, 'fastTrack'); assert.equal(o.amountCents, 5900); assert.equal(o.currency, 'USD'); assert.equal(o.email, 'm@x.dev'); assert.match(o.toolRef, /Tool X/);
  assert.equal(normalizeWhop('membership.updated', { id: 'mem_1', status: 'canceled', plan_id: 'plan_MGSwS0lLOUZYn' }).status, 'canceled');
  assert.equal(normalizeWhop('dispute.created', { id: 'x' }), null);
  assert.equal(normalizeWhop('payment.succeeded', {}), null);
});
test('normalize Gumroad ping', () => {
  const o = normalizeGumroad({ sale_id: 's1', product_permalink: 'https://rodrix91.gumroad.com/l/vrwyhr', price: '14900', currency: 'usd', email: 'a@b.co', refunded: 'false' });
  assert.equal(o.product, 'featured'); assert.equal(o.amountCents, 14900); assert.equal(o.status, 'paid');
  assert.equal(normalizeGumroad({ sale_id: 's2', permalink: 'goykz', price: '5900', refunded: 'true' }).status, 'refunded');
  assert.equal(normalizeGumroad({}), null);
});
test('output encoding helpers', () => {
  assert.equal(escapeHtml('<img src=x onerror="a">&\''), '&lt;img src=x onerror=&quot;a&quot;&gt;&amp;&#39;');
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell('plain'), 'plain');
  assert.equal(timingSafeEqual('abc', 'abc'), true); assert.equal(timingSafeEqual('abc', 'abd'), false); assert.equal(timingSafeEqual('abc', 'abcd'), false);
});
test('Turnstile: skipped without secret, failed on missing token, ok via fetcher', async () => {
  assert.equal(await verifyTurnstile(undefined, 'x', null), 'skipped');
  assert.equal(await verifyTurnstile('sec', '', null), 'failed');
  assert.equal(await verifyTurnstile('sec', 'tok', '1.2.3.4', async () => new Response('{"success":true}')), 'ok');
  assert.equal(await verifyTurnstile('sec', 'tok', null, async () => new Response('{"success":false}')), 'failed');
});
