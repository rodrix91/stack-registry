// Signed, stateless admin session + CSRF helpers. Unit-tested in tests/business-layer.test.mjs and tests/admin-auth.test.mjs.
// Cookie format: base64url(JSON payload).base64url(HMAC-SHA256(SESSION_SECRET, payload)).
// Payload: { sub: GitHub numeric user id, login, sid: random session id, iat, exp }.
import { timingSafeEqual } from './http.ts';

export const SESSION_COOKIE = '__Host-sr_admin';
export const STATE_COOKIE = '__Host-sr_oauth_state';
export const SESSION_TTL_SEC = 8 * 3600;
export const DEFAULT_ADMIN_GITHUB_ID = '71565493'; // github.com/rodrix91 (GET https://api.github.com/users/rodrix91 -> id)

export interface Session { id: string; login: string; sid: string; iat: number; exp: number }

const enc = new TextEncoder();
export const b64url = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string) => atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
export const randomToken = (bytes = 32) => b64url(crypto.getRandomValues(new Uint8Array(bytes)));

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}
const strongSecret = (s?: string): s is string => !!s && s.length >= 32;

export async function signSession(secret: string, user: { id: string | number; login: string }, ttlSec = SESSION_TTL_SEC, nowSec = Math.floor(Date.now() / 1000)): Promise<string> {
  if (!strongSecret(secret)) throw new Error('SESSION_SECRET must be at least 32 characters');
  const payload = b64url(enc.encode(JSON.stringify({ sub: String(user.id), login: user.login, sid: randomToken(16), iat: nowSec, exp: nowSec + ttlSec })));
  return `${payload}.${await hmac(secret, `session:${payload}`)}`;
}

export async function verifySession(secret: string | undefined, token: string | undefined | null, nowSec = Math.floor(Date.now() / 1000)): Promise<Session | null> {
  if (!strongSecret(secret) || !token) return null;
  const [payload, sig, extra] = token.split('.');
  if (!payload || !sig || extra !== undefined || !timingSafeEqual(sig, await hmac(secret, `session:${payload}`))) return null;
  try {
    const d = JSON.parse(fromB64url(payload));
    const ok = typeof d.sub === 'string' && /^\d+$/.test(d.sub) && typeof d.login === 'string' && typeof d.sid === 'string' && typeof d.iat === 'number' && typeof d.exp === 'number'
      && d.exp > nowSec && d.iat <= nowSec + 60 && d.exp - d.iat <= SESSION_TTL_SEC;
    return ok ? { id: d.sub, login: d.login, sid: d.sid, iat: d.iat, exp: d.exp } : null;
  } catch { return null; }
}

/** The session must belong to the allowlisted GitHub numeric user id (logins can be renamed; ids cannot). */
export const isAllowedAdmin = (s: Session | null, allowedId: string | undefined): s is Session => !!s && s.id === String(allowedId || DEFAULT_ADMIN_GITHUB_ID);

/** Per-session CSRF token (synchronizer pattern, derived so it needs no storage). */
export const csrfToken = (secret: string, s: Session) => hmac(secret, `csrf:${s.sid}`);

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);
/** CSRF check for state-changing admin requests: same-origin (Origin or Sec-Fetch-Site) AND a valid per-session token. */
export async function checkCsrf(request: Request, secret: string, s: Session, submitted: string | null): Promise<{ ok: boolean; reason?: string }> {
  if (SAFE.has(request.method)) return { ok: true };
  const self = new URL(request.url).origin;
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  if (origin ? origin !== self : site !== 'same-origin') return { ok: false, reason: 'cross-origin' };
  if (!submitted || !timingSafeEqual(submitted, await csrfToken(secret, s))) return { ok: false, reason: 'bad-token' };
  return { ok: true };
}

export function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) { const [k, ...v] = part.trim().split('='); if (k === name) return v.join('='); }
  return null;
}

/** __Host- cookie: Secure, Path=/, no Domain; HttpOnly; SameSite=Lax; explicit expiry. */
export const cookie = (name: string, value: string, maxAge: number) =>
  `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}${maxAge === 0 ? '; Expires=Thu, 01 Jan 1970 00:00:00 GMT' : ''}`;

/** PKCE S256 challenge for a verifier. */
export async function pkceChallenge(verifier: string): Promise<string> {
  return b64url(await crypto.subtle.digest('SHA-256', enc.encode(verifier)));
}
