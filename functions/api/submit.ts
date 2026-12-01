// POST /api/submit — public listing submission. Validation, honeypot, same-origin check, D1 rate limit, optional Turnstile.
import type { Ctx } from '../_lib/types.ts';
import { json, sha256Hex } from '../_lib/http.ts';
import { validateSubmission, isHoneypotFilled } from '../_lib/validate.ts';
import { allow } from '../_lib/ratelimit.ts';
import { verifyTurnstile } from '../_lib/turnstile.ts';
import { audit } from '../_lib/audit.ts';

const MAX_BODY = 8 * 1024;

export async function onRequestPost({ request, env }: Ctx): Promise<Response> {
  const origin = request.headers.get('origin');
  if (origin && env.SITE_ORIGIN && origin !== env.SITE_ORIGIN) return json({ ok: false, error: 'forbidden_origin' }, 403);
  const len = Number(request.headers.get('content-length') ?? '0');
  if (len > MAX_BODY) return json({ ok: false, error: 'too_large' }, 413);

  let input: Record<string, unknown> = {};
  const type = request.headers.get('content-type') ?? '';
  try {
    if (type.includes('application/json')) input = await request.json();
    else if (type.includes('multipart/form-data') || type.includes('application/x-www-form-urlencoded')) input = Object.fromEntries((await request.formData()).entries()) as Record<string, unknown>;
    else return json({ ok: false, error: 'unsupported_media_type' }, 415);
  } catch { return json({ ok: false, error: 'bad_request' }, 400); }

  if (isHoneypotFilled(input)) return json({ ok: true }, 202); // silently drop bots

  const ip = request.headers.get('cf-connecting-ip');
  const ipHash = ip ? (await sha256Hex(`${env.IP_HASH_SALT ?? ''}:${ip}`)).slice(0, 32) : 'unknown';
  if (!(await allow(env.DB, `submit:${ipHash}`, 5, 3600))) return json({ ok: false, error: 'rate_limited' }, 429, { 'retry-after': '3600' });

  const ts = await verifyTurnstile(env.TURNSTILE_SECRET, input['cf-turnstile-response'], ip);
  if (ts === 'failed') return json({ ok: false, error: 'challenge_failed' }, 400);

  const v = validateSubmission(input);
  if (!v.ok) return json({ ok: false, error: 'invalid', fields: v.errors }, 422);

  const s = v.value;
  const row = await env.DB.prepare(
    'INSERT INTO submissions (tool_name, repo_url, category, description, email, is_maintainer, ip_hash) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id',
  ).bind(s.name, s.repo, s.category, s.description, s.email, s.maintainer ? 1 : 0, ipHash).first<{ id: number }>();
  await audit(env.DB, 'public', 'submission.created', `submission:${row?.id}`, { category: s.category, turnstile: ts });
  return json({ ok: true, id: row?.id }, 201);
}

export const onRequest = (): Response => json({ ok: false, error: 'method_not_allowed' }, 405, { allow: 'POST' });
