// POST /admin/auth/logout — CSRF-protected sign-out (clears the session cookie and records audit_log). GET is refused.
import type { Ctx } from '../../_lib/types.ts';
import { audit } from '../../_lib/audit.ts';
import { SESSION_COOKIE, checkCsrf, cookie, readCookie, verifySession } from '../../_lib/session.ts';

const clear = (status = 303) => new Response(null, { status, headers: { location: '/', 'set-cookie': cookie(SESSION_COOKIE, '', 0), 'cache-control': 'no-store' } });

export async function onRequestPost({ request, env }: Ctx): Promise<Response> {
  const session = await verifySession(env.SESSION_SECRET, readCookie(request, SESSION_COOKIE));
  if (!session) return clear();
  const form = await request.formData().catch(() => undefined);
  const check = await checkCsrf(request, env.SESSION_SECRET!, session, (form?.get('_csrf') as string | null) ?? request.headers.get('x-csrf-token'));
  if (!check.ok) { await audit(env.KV, `github:${session.login}`, 'admin.csrf_rejected', '/admin/auth/logout', { reason: check.reason }); return new Response('Forbidden', { status: 403 }); }
  await audit(env.KV, `github:${session.login}`, 'admin.logout');
  return clear();
}
export const onRequestGet = (): Response => new Response('Use the Sign out button (POST).', { status: 405, headers: { allow: 'POST', 'cache-control': 'no-store' } });
