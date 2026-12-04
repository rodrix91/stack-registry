// GET /admin/auth/callback — verifies state, exchanges the code (with PKCE verifier), allowlists by GitHub numeric user id.
import type { Ctx } from '../../_lib/types.ts';
import { adminConfigured, notConfiguredPage } from '../_middleware.ts';
import { html, timingSafeEqual } from '../../_lib/http.ts';
import { DEFAULT_ADMIN_GITHUB_ID, SESSION_COOKIE, SESSION_TTL_SEC, STATE_COOKIE, cookie, readCookie, signSession } from '../../_lib/session.ts';
import { audit } from '../../_lib/audit.ts';

const deny = () => html('<!doctype html><meta charset="utf-8"><title>Access denied</title><p style="font:16px system-ui;margin:48px">Access denied.</p>', 403,
  { 'x-robots-tag': 'noindex', 'set-cookie': cookie(STATE_COOKIE, '', 0) });

export async function onRequestGet({ request, env }: Ctx): Promise<Response> {
  if (!adminConfigured(env)) return notConfiguredPage();
  const url = new URL(request.url);
  const code = url.searchParams.get('code'), state = url.searchParams.get('state');
  const [expected, verifier] = (readCookie(request, STATE_COOKIE) ?? '').split('.');
  if (!code || !state || !expected || !verifier || !timingSafeEqual(state, expected)) { await audit(env.KV, 'public', 'admin.login_failed', undefined, { reason: 'state' }); return deny(); }
  const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code, redirect_uri: `${url.origin}/admin/auth/callback`, code_verifier: verifier }),
  }).catch(() => null);
  const tok = ((await tokenRes?.json().catch(() => null)) ?? {}) as { access_token?: string };
  if (!tok.access_token) { await audit(env.KV, 'public', 'admin.login_failed', undefined, { reason: 'token_exchange' }); return deny(); }
  const userRes = await fetch('https://api.github.com/user', { headers: { authorization: `Bearer ${tok.access_token}`, 'user-agent': 'stack-registry-admin', accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' } }).catch(() => null);
  const user = ((await userRes?.json().catch(() => null)) ?? {}) as { id?: number; login?: string };
  const allowedId = String(env.ADMIN_GITHUB_ID || DEFAULT_ADMIN_GITHUB_ID);
  if (typeof user.id !== 'number' || typeof user.login !== 'string' || String(user.id) !== allowedId) {
    await audit(env.KV, `github:${user.login ?? 'unknown'}`, 'admin.denied', `github_id:${user.id ?? 'unknown'}`);
    return deny();
  }
  await audit(env.KV, `github:${user.login}`, 'admin.login', `github_id:${user.id}`);
  const session = await signSession(env.SESSION_SECRET!, { id: user.id, login: user.login });
  const headers = new Headers({ location: '/admin/', 'cache-control': 'no-store' });
  headers.append('set-cookie', cookie(SESSION_COOKIE, session, SESSION_TTL_SEC));
  headers.append('set-cookie', cookie(STATE_COOKIE, '', 0));
  return new Response(null, { status: 302, headers });
}
