// Guards every /admin/* route except /admin/auth/*. Login: GitHub OAuth restricted to ADMIN_GITHUB_LOGIN (default rodrix91).
import type { Ctx } from '../_lib/types.ts';
import { html } from '../_lib/http.ts';
import { SESSION_COOKIE, readCookie, verifySession } from '../_lib/session.ts';

export const adminConfigured = (env: Ctx['env']) => !!(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET && env.SESSION_SECRET && env.SESSION_SECRET.length >= 32);

export const notConfiguredPage = () => html(`<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Admin · Stack Registry</title>
<body style="font:16px/1.5 system-ui;max-width:640px;margin:48px auto;padding:0 20px"><h1>Admin login not configured</h1>
<p>The admin panel needs a GitHub OAuth App (client ID and secret) and a session secret. Until they are set as Pages secrets, nobody can sign in.</p>
<p>See <code>docs/business-layer.md</code> in the repository.</p></body>`, 503, { 'x-robots-tag': 'noindex' });

export async function onRequest(ctx: Ctx): Promise<Response> {
  const path = new URL(ctx.request.url).pathname;
  if (path.startsWith('/admin/auth/')) return ctx.next();
  if (!adminConfigured(ctx.env)) return notConfiguredPage();
  const login = await verifySession(ctx.env.SESSION_SECRET, readCookie(ctx.request, SESSION_COOKIE));
  if (!login || login.toLowerCase() !== (ctx.env.ADMIN_GITHUB_LOGIN ?? 'rodrix91').toLowerCase()) {
    return new Response(null, { status: 302, headers: { location: '/admin/auth/login', 'cache-control': 'no-store' } });
  }
  ctx.data.admin = login;
  const res = await ctx.next();
  const out = new Response(res.body, res);
  out.headers.set('x-robots-tag', 'noindex'); out.headers.set('cache-control', 'no-store');
  return out;
}
