// Maps provider product identifiers to Stack Registry products. Single source of truth: src/config.ts.
import { CHECKOUT, CHECKOUT_GUMROAD } from '../../src/config.ts';
export type Product = 'fastTrack' | 'featured' | 'sponsorship' | 'unknown';

const tail = (u: string) => u.replace(/\/+$/, '').split('/').pop() ?? '';
const WHOP: Record<string, Product> = Object.fromEntries(Object.entries(CHECKOUT).map(([k, v]) => [tail(v), k as Product]));
const GUMROAD: Record<string, Product> = Object.fromEntries(Object.entries(CHECKOUT_GUMROAD).map(([k, v]) => [tail(v), k as Product]));

export const productFromWhopPlan = (planId: string | undefined | null): Product => (planId && WHOP[planId]) || 'unknown';
export const productFromGumroad = (permalink: string | undefined | null): Product => (permalink && GUMROAD[permalink]) || 'unknown';
