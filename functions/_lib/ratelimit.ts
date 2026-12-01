import type { D1Like } from './types.ts';
// Fixed-window limiter stored in D1. Returns true when the request is allowed.
export async function allow(db: D1Like, bucket: string, limit: number, windowSec: number, nowSec = Math.floor(Date.now() / 1000)): Promise<boolean> {
  const windowStart = nowSec - (nowSec % windowSec);
  const row = await db.prepare(
    'INSERT INTO rate_limits (bucket, window_start, count) VALUES (?, ?, 1) ON CONFLICT(bucket, window_start) DO UPDATE SET count = count + 1 RETURNING count',
  ).bind(bucket, windowStart).first<{ count: number }>();
  return (row?.count ?? 1) <= limit;
}
