import type { KVLike } from './types.ts';
import { k, kvPut } from './store.ts';
// Fixed-window limiter stored in KV (key per bucket+window, expirationTtl drops the window).
// Counter is get-then-put (not atomic); a concurrent race may allow one extra request.
export async function allow(kv: KVLike, bucket: string, limit: number, windowSec: number, nowSec = Math.floor(Date.now() / 1000)): Promise<boolean> {
  const windowStart = nowSec - (nowSec % windowSec);
  const key = k.rl(bucket, windowStart);
  const n = Number((await kv.get(key)) ?? 0);
  const next = (Number.isFinite(n) ? n : 0) + 1;
  await kvPut(kv, key, String(next), { expirationTtl: windowSec + 120 });
  return next <= limit;
}
