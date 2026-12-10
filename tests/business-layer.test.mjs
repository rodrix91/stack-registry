// Unit tests for the business layer (no network, no Cloudflare runtime). Run: npm run test:business
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSubmission, isHoneypotFilled } from '../functions/_lib/validate.ts';
import { verifyStandardWebhook, signStandardWebhook, verifyGumroadToken } from '../functions/_lib/webhooks.ts';
import { signSession, verifySession, readCookie } from '../functions/_lib/session.ts';
import { allow } from '../functions/_lib/ratelimit.ts';
import { normalizeWhop, normalizeGumroad, firstDelivery, upsertOrder } from '../functions/_lib/orders.ts';
import { memoryKV, newId, isId, createSubmission, listSubmissions, dashboardStats } from '../functions/_lib/store.ts';
import { productFromWhopPlan, productFromGumroad } from '../functions/_lib/products.ts';
import { escapeHtml, csvCell, timingSafeEqual } from '../functions/_lib/http.ts';
import { verifyTurnstile } from '../functions/_lib/turnstile.ts';

const good = { name: 'Playwright MCP', repo: 'https://github.com/microsoft/playwright-mcp', category: 'browser', description: 'Browser automation for agents.', email: 'Maker@Example.com', maintainer: 'on', consent: 'on' };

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
  assert.ok(validateSubmission({ ...good, consent: undefined }).errors.consent);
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

test('rate limit: 5 per window, resets next window', async () => {
  const kv = memoryKV(), now = 1_800_000_000 - (1_800_000_000 % 3600);
  for (let i = 0; i < 5; i++) assert.equal(await allow(kv, 'submit:a', 5, 3600, now + i), true);
  assert.equal(await allow(kv, 'submit:a', 5, 3600, now + 10), false);
  assert.equal(await allow(kv, 'submit:b', 5, 3600, now + 10), true, 'other bucket');
  assert.equal(await allow(kv, 'submit:a', 5, 3600, now + 3600), true, 'next window');
});
test('webhook idempotency', async () => {
  const kv = memoryKV();
  assert.equal(await firstDelivery(kv, 'whop', 'msg_1', 'payment.succeeded'), true);
  assert.equal(await firstDelivery(kv, 'whop', 'msg_1', 'payment.succeeded'), false);
});

test('product mapping from src/config.ts', () => {
  assert.equal(productFromWhopPlan('plan_cNb8ZAzXZU4yT'), 'fastTrack');
  assert.equal(productFromWhopPlan('plan_MGSwS0lLOUZYn'), 'featured');
  assert.equal(productFromWhopPlan('plan_nSbXaIznextNN'), 'founding');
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

test('KV store: time-sortable ids, submissions list newest first, order upsert by provider ref, stats', async () => {
  const kv = memoryKV();
  const a = await createSubmission(kv, { tool_name: 'A', repo_url: 'https://github.com/a/a', category: 'browser', description: 'desc a', email: 'a@x.co', is_maintainer: false });
  const b = await createSubmission(kv, { tool_name: 'B', repo_url: 'https://github.com/b/b', category: 'browser', description: 'desc b', email: 'b@x.co', is_maintainer: true });
  assert.equal(isId(a.id) && isId(b.id), true);
  assert.equal(isId(newId()), true);
  const listed = await listSubmissions(kv, 20);
  assert.equal(listed.rows[0].id, b.id, 'newest first');
  assert.equal(listed.rows[1].id, a.id);
  const o1 = await upsertOrder(kv, { provider: 'whop', providerRef: 'pay_1', product: 'fastTrack', providerProduct: 'plan_x', amountCents: 5900, currency: 'USD', status: 'paid', email: 'buyer@x.co', toolRef: 'Tool' });
  const o2 = await upsertOrder(kv, { provider: 'whop', providerRef: 'pay_1', product: 'fastTrack', providerProduct: 'plan_x', amountCents: 0, currency: 'USD', status: 'refunded', email: 'buyer@x.co', toolRef: null });
  assert.equal(o2.id, o1.id);
  assert.equal(o2.amount_cents, 5900, 'keeps previous amount when incoming is 0');
  assert.equal(o2.status, 'refunded');
  const stats = await dashboardStats(kv);
  assert.equal(stats.submissions, 2);
  assert.equal(stats.submissionsNew, 2);
  assert.equal(stats.orders, 1);
  assert.equal(stats.customers, 1);
  assert.equal(stats.complete, true);
});
