// Signed, stateless admin session cookie: base64url(payload).base64url(HMAC-SHA256). Unit-tested.
import { timingSafeEqual } from './http.ts';

export const SESSION_COOKIE = '__Host-sr_admin';
export const STATE_COOKIE = '__Host-sr_oauth_state';
const enc = new TextEncoder();
const b64url = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string) => atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

export async function signSession(secret: string, login: string, ttlSec = 8 * 3600, nowSec = Math.floor(Date.now() / 1000)): Promise<string> {
  if (!secret || secret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters');
  const payload = b64url(enc.encode(JSON.stringify({ sub: login, exp: nowSec + ttlSec })));
  return `${payload}.${await hmac(secret, payload)}`;
}

export async function verifySession(secret: string | undefined, token: string | undefined | null, nowSec = Math.floor(Date.now() / 1000)): Promise<string | null> {
  if (!secret || secret.length < 32 || !token) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig || !timingSafeEqual(sig, await hmac(secret, payload))) return null;
  try { const d = JSON.parse(fromB64url(payload)); return typeof d.sub === 'string' && typeof d.exp === 'number' && d.exp > nowSec ? d.sub : null; } catch { return null; }
}

export function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) { const [k, ...v] = part.trim().split('='); if (k === name) return v.join('='); }
  return null;
}

export const cookie = (name: string, value: string, maxAge: number) => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
