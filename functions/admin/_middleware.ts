// Guards every /admin/* route except /admin/auth/*.
// AuthN: GitHub OAuth. AuthZ: session must carry the allowlisted GitHub numeric user id (ADMIN_GITHUB_ID, default rodrix91 = 71565493).
// CSRF: every non-GET request needs same-origin (Origin / Sec-Fetch-Site) AND the per-session token (_csrf field or x-csrf-token header).
import type { Ctx } from '../_lib/types.ts';
import { html } from '../_lib/http.ts';
import { audit } from '../_lib/audit.ts';
import { SESSION_COOKIE, checkCsrf, cookie, csrfToken, isAllowedAdmin, readCookie, verifySession } from '../_lib/session.ts';

export const adminConfigured = (env: Ctx['env']) => !!(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET && env.SESSION_SECRET && env.SESSION_SECRET.length >= 32);

export const notConfiguredPage = () => html(`<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Admin · Stack Registry</title>
<body style="font:16px/1.5 system-ui;max-width:640px;margin:48px auto;padding:0 20px"><h1>Admin login not configured</h1>
<p>The admin panel needs a GitHub OAuth App (client ID and secret) and a session secret. Until they are set as Pages secrets, nobody can sign in.</p>
<p>See <code>docs/runbook.md</code> (Admin login) in the repository.</p></body>`, 503, { 'x-robots-tag': 'noindex' });

const forbidden = (msg: string) => html(`<!doctype html><meta charset="utf-8"><title>Forbidden</title><p style="font:16px system-ui;margin:48px">${msg}</p>`, 403, { 'x-robots-tag': 'noindex' });
const MAX_FORM = 4096;

export async function onRequest(ctx: Ctx): Promise<Response> {
  const { request, env } = ctx;
  const path = new URL(request.url).pathname;
  if (path.startsWith('/admin/auth/')) return ctx.next();
  if (!adminConfigured(env)) return notConfiguredPage();
  const session = await verifySession(env.SESSION_SECRET, readCookie(request, SESSION_COOKIE));
  if (!isAllowedAdmin(session, env.ADMIN_GITHUB_ID)) {
    const headers = new Headers({ 'cache-control': 'no-store' });
    if (session) headers.append('set-cookie', cookie(SESSION_COOKIE, '', 0)); // valid signature but not the admin: drop it
    if (request.method === 'GET' || request.method === 'HEAD') { headers.set('location', '/admin/auth/login'); return new Response(null, { status: 302, headers }); }
    return new Response('Unauthorized', { status: 401, headers });
  }
  const token = await csrfToken(env.SESSION_SECRET!, session);
  if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
    if (Number(request.headers.get('content-length') ?? 0) > MAX_FORM) return new Response('Payload too large', { status: 413 });
    let form: FormData | undefined;
    const type = request.headers.get('content-type') ?? '';
    if (type.startsWith('application/x-www-form-urlencoded') || type.startsWith('multipart/form-data')) form = await request.clone().formData().catch(() => undefined);
    const submitted = (form?.get('_csrf') as string | null) ?? request.headers.get('x-csrf-token');
    const check = await checkCsrf(request, env.SESSION_SECRET!, session, submitted);
    if (!check.ok) { await audit(env.DB, `github:${session.login}`, 'admin.csrf_rejected', path, { reason: check.reason, method: request.method }); return forbidden('Request blocked (CSRF check failed). Reload the admin page and try again.'); }
    ctx.data.form = form;
  }
  ctx.data.admin = session;
  ctx.data.csrf = token;
  const res = await ctx.next();
  const out = new Response(res.body, res);
  out.headers.set('x-robots-tag', 'noindex'); out.headers.set('cache-control', 'no-store');
  return out;
}
