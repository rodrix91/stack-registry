import type { KVLike } from './types.ts';
import { appendAudit } from './store.ts';
export const audit = (kv: KVLike, actor: string, action: string, subject?: string, detail?: Record<string, unknown>) =>
  appendAudit(kv, actor, action, subject, detail);
