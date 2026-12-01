// Cloudflare Turnstile server-side check. When no secret is configured, verification is skipped (returns 'skipped').
export async function verifyTurnstile(secret: string | undefined, token: unknown, ip: string | null, fetcher: typeof fetch = fetch): Promise<'ok' | 'skipped' | 'failed'> {
  if (!secret) return 'skipped';
  if (typeof token !== 'string' || !token || token.length > 2048) return 'failed';
  const body = new FormData();
  body.append('secret', secret); body.append('response', token); if (ip) body.append('remoteip', ip);
  try {
    const r = await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
    const d = (await r.json()) as { success?: boolean };
    return d.success ? 'ok' : 'failed';
  } catch { return 'failed'; }
}
