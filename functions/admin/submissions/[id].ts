// POST /admin/submissions/:id — change a submission's review status. CSRF-checked in _middleware; audited.
import type { Ctx } from '../../_lib/types.ts';
import { audit } from '../../_lib/audit.ts';

export const SUBMISSION_STATUSES = ['new', 'reviewing', 'accepted', 'rejected', 'published', 'spam'] as const;

export async function onRequestPost({ env, params, data }: Ctx<{ id: string }>): Promise<Response> {
  const id = Number(params.id), status = String(data.form?.get('status') ?? '');
  if (!Number.isInteger(id) || id < 1 || !(SUBMISSION_STATUSES as readonly string[]).includes(status)) return new Response('Bad request', { status: 400 });
  const row = await env.DB.prepare('SELECT status FROM submissions WHERE id = ?').bind(id).first<{ status: string }>();
  if (!row) return new Response('Not found', { status: 404 });
  if (row.status !== status) {
    await env.DB.prepare("UPDATE submissions SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").bind(status, id).run();
    await audit(env.DB, `github:${data.admin!.login}`, 'admin.submission.status', `submission:${id}`, { from: row.status, to: status });
  }
  return new Response(null, { status: 303, headers: { location: '/admin/#submissions' } });
}
