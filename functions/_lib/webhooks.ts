// Webhook verification. Pure functions, unit-tested.
import { timingSafeEqual } from './http.ts';

function b64ToBytes(b64: string): Uint8Array { return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); }
function bytesToB64(bytes: ArrayBuffer): string { return btoa(String.fromCharCode(...new Uint8Array(bytes))); }

// Standard Webhooks key derivation: "whsec_<base64>" is base64-decoded (spec);
// Whop "ws_..." secrets are used as literal UTF-8 HMAC keys (Whop docs / Hookdeck guide, 2026). Verify with Whop's
// "send test event" before going live.
export function webhookKey(secret: string): Uint8Array<ArrayBuffer> {
  return (secret.startsWith('whsec_') ? b64ToBytes(secret.slice(6)) : new TextEncoder().encode(secret)) as Uint8Array<ArrayBuffer>;
}

export async function signStandardWebhook(secret: string, id: string, ts: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', webhookKey(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return bytesToB64(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${ts}.${body}`)));
}

export type VerifyResult = { ok: true; id: string } | { ok: false; reason: string };

export async function verifyStandardWebhook(secret: string | undefined, headers: Headers, rawBody: string, toleranceSec = 300, nowSec = Math.floor(Date.now() / 1000)): Promise<VerifyResult> {
  if (!secret) return { ok: false, reason: 'not_configured' };
  const id = headers.get('webhook-id') ?? '', ts = headers.get('webhook-timestamp') ?? '', sig = headers.get('webhook-signature') ?? '';
  if (!id || !/^\d{1,12}$/.test(ts) || !sig) return { ok: false, reason: 'missing_headers' };
  if (Math.abs(nowSec - Number(ts)) > toleranceSec) return { ok: false, reason: 'stale_timestamp' };
  const expected = await signStandardWebhook(secret, id, ts, rawBody);
  const match = sig.split(' ').some((part) => { const [v, s] = part.split(','); return v === 'v1' && !!s && timingSafeEqual(s, expected); });
  return match ? { ok: true, id } : { ok: false, reason: 'bad_signature' };
}

// Gumroad Ping has no signature: the endpoint URL carries a secret token (?token=...), compared in constant time.
export function verifyGumroadToken(expected: string | undefined, url: URL): boolean {
  const got = url.searchParams.get('token') ?? '';
  return !!expected && expected.length >= 24 && timingSafeEqual(got, expected);
}
