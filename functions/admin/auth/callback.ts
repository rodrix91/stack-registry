import type { Ctx } from '../../_lib/types.ts';
import { adminConfigured, notConfiguredPage } from '../_middleware.ts';
import { html, timingSafeEqual } from '../../_lib/http.ts';
import { SESSION_COOKIE, STATE_COOKIE, cookie, readCookie, signSession } from '../../_lib/session.ts';
import { audit } from '../../_lib/audit.ts';

const deny = () => html('<!doctype html><meta charset="utf-8"><title>Access denied</title><p style="font:16px system-ui;margin:48px">Access denied.</p>', 403, { 'x-robots-tag': 'noindex' });

export async function onRequestGet({ request, env }: Ctx): Promise<Response> {
  if (!adminConfigured(env)) return notConfiguredPage();
  const url = new URL(request.url);
  const code = url.searchParams.get('code'), state = url.searchParams.get('state');
  const expected = readCookie(request, STATE_COOKIE);
  if (!code || !state || !expected || !timingSafeEqual(state, expected)) return deny();
  const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code, redirect_uri: `${url.origin}/admin/auth/callback` }),
  });
  const tok = (await tokenRes.json().catch(() => ({}))) as { access_token?: string };
  if (!tok.access_token) return deny();
  const userRes = await fetch('https://api.github.com/user', { headers: { authorization: `Bearer ${tok.access_token}`, 'user-agent': 'stack-registry-admin', accept: 'application/vnd.github+json' } });
  const user = (await userRes.json().catch(() => ({}))) as { login?: string };
  const allowed = (env.ADMIN_GITHUB_LOGIN ?? 'rodrix91').toLowerCase();
  if (!user.login || user.login.toLowerCase() !== allowed) { await audit(env.DB, `github:${user.login ?? 'unknown'}`, 'admin.denied'); return deny(); }
  await audit(env.DB, `github:${user.login}`, 'admin.login');
  const session = await signSession(env.SESSION_SECRET!, user.login);
  const headers = new Headers({ location: '/admin/', 'cache-control': 'no-store' });
  headers.append('set-cookie', cookie(SESSION_COOKIE, session, 8 * 3600));
  headers.append('set-cookie', cookie(STATE_COOKIE, '', 0));
  return new Response(null, { status: 302, headers });
}
