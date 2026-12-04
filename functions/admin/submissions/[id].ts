// POST /admin/submissions/:id — change a submission's review status. CSRF-checked in _middleware; audited.
import type { Ctx } from '../../_lib/types.ts';
import { audit } from '../../_lib/audit.ts';
import { StoreLimitError, getSubmission, isId, updateSubmissionStatus } from '../../_lib/store.ts';

export const SUBMISSION_STATUSES = ['new', 'reviewing', 'accepted', 'rejected', 'published', 'spam'] as const;

export async function onRequestPost({ env, params, data }: Ctx<{ id: string }>): Promise<Response> {
  const id = params.id, status = String(data.form?.get('status') ?? '');
  if (!isId(id) || !(SUBMISSION_STATUSES as readonly string[]).includes(status)) return new Response('Bad request', { status: 400 });
  const row = await getSubmission(env.KV, id);
  if (!row) return new Response('Not found', { status: 404 });
  try {
    if (row.status !== status) {
      await updateSubmissionStatus(env.KV, id, status);
      await audit(env.KV, `github:${data.admin!.login}`, 'admin.submission.status', `submission:${id}`, { from: row.status, to: status });
    }
  } catch (e) {
    if (e instanceof StoreLimitError) return new Response('Temporarily unavailable', { status: 503, headers: { 'retry-after': '60' } });
    throw e;
  }
  return new Response(null, { status: 303, headers: { location: '/admin/#submissions' } });
}
