// GET /admin/auth/login -> GitHub authorize (state + PKCE S256). Scope: none needed beyond public profile (read:user).
import type { Ctx } from '../../_lib/types.ts';
import { adminConfigured, notConfiguredPage } from '../_middleware.ts';
import { STATE_COOKIE, cookie, pkceChallenge, randomToken } from '../../_lib/session.ts';

export async function onRequestGet({ request, env }: Ctx): Promise<Response> {
  if (!adminConfigured(env)) return notConfiguredPage();
  const state = randomToken(32), verifier = randomToken(48);
  const origin = new URL(request.url).origin;
  const u = new URL('https://github.com/login/oauth/authorize');
  u.searchParams.set('client_id', env.GITHUB_CLIENT_ID!);
  u.searchParams.set('redirect_uri', `${origin}/admin/auth/callback`);
  u.searchParams.set('scope', 'read:user');
  u.searchParams.set('state', state);
  u.searchParams.set('code_challenge', await pkceChallenge(verifier));
  u.searchParams.set('code_challenge_method', 'S256');
  u.searchParams.set('allow_signup', 'false');
  return new Response(null, { status: 302, headers: { location: u.toString(), 'set-cookie': cookie(STATE_COOKIE, `${state}.${verifier}`, 600), 'cache-control': 'no-store' } });
}
