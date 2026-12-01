import type { D1Like } from './types.ts';
export async function audit(db: D1Like, actor: string, action: string, subject?: string, detail?: Record<string, unknown>): Promise<void> {
  try {
    await db.prepare('INSERT INTO audit_log (actor, action, subject, detail) VALUES (?, ?, ?, ?)')
      .bind(actor, action, subject ?? null, detail ? JSON.stringify(detail).slice(0, 1000) : null).run();
  } catch { /* audit must never break the request */ }
}
