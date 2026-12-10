// Input validation for public submissions. Pure functions, unit-tested.
import { CATEGORIES } from '../../src/data/taxonomy.ts';

export interface Submission { name: string; repo: string; category: string; description: string; email: string; maintainer: boolean; consent: true }
export type Result<T> = { ok: true; value: T } | { ok: false; errors: Record<string, string> };

const EMAIL = /^[^\s@<>()[\]\\,;:"]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/;

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.normalize('NFC').trim() : '').slice(0, max + 1);

export function validateSubmission(input: Record<string, unknown>): Result<Submission> {
  const errors: Record<string, string> = {};
  const name = clean(input.name, 80);
  const repo = clean(input.repo, 200);
  const category = clean(input.category, 40);
  const description = clean(input.description, 240).replace(/\s+/g, ' ');
  const email = clean(input.email, 254).toLowerCase();
  const m = input.maintainer;
  const maintainer = m === true || m === 'on' || m === 'true' || m === '1';
  const c = input.consent;
  const consent = c === true || c === 'on' || c === 'true' || c === '1';

  if (!name) errors.name = 'Tool name is required.'; else if (name.length > 80) errors.name = 'Max 80 characters.'; else if (CONTROL.test(name)) errors.name = 'Invalid characters.';
  if (!repo) errors.repo = 'Repository URL is required.';
  else {
    let u: URL | null = null; try { u = new URL(repo); } catch { /* invalid */ }
    if (!u || u.protocol !== 'https:' || u.username || u.password || repo.length > 200 || !u.hostname.includes('.')) errors.repo = 'Use a public https:// URL (max 200 characters).';
  }
  if (!Object.prototype.hasOwnProperty.call(CATEGORIES, category)) errors.category = 'Unknown category.';
  if (!description) errors.description = 'Description is required.'; else if (description.length > 240) errors.description = 'Max 240 characters.'; else if (CONTROL.test(description)) errors.description = 'Invalid characters.';
  if (!email || email.length > 254 || !EMAIL.test(email)) errors.email = 'Enter a valid email address.';

  if (!consent) errors.consent = 'Please confirm we may use your email to review this submission.';

  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value: { name, repo, category, description, email, maintainer, consent: true } };
}

export const isHoneypotFilled = (input: Record<string, unknown>) => typeof input.website === 'string' && input.website.trim() !== '';
