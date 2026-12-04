// Minimal Workers KV surface used by the business layer (keeps unit tests free of Cloudflare packages).
export interface KVListKey { name: string; expiration?: number; metadata?: unknown }
export interface KVListResult { keys: KVListKey[]; list_complete: boolean; cursor?: string }
export interface KVPutOptions { expirationTtl?: number; metadata?: Record<string, unknown> }
export interface KVLike {
  get(key: string, type?: 'text' | 'json' | { type?: string }): Promise<string | unknown | null>;
  put(key: string, value: string, options?: KVPutOptions): Promise<void>;
  delete?(key: string): Promise<void>;
  list(options?: { prefix?: string; limit?: number; cursor?: string }): Promise<KVListResult>;
}

export interface Env {
  KV: KVLike;
  ASSETS?: { fetch(request: Request): Promise<Response> }; // Pages static assets binding (used to validate placement slugs)
  SITE_ORIGIN?: string;            // e.g. https://stack-registry-2u7.pages.dev
  IP_HASH_SALT?: string;           // secret
  TURNSTILE_SECRET?: string;       // secret; when unset, Turnstile is skipped (Turnstile-ready)
  WHOP_WEBHOOK_SECRET?: string;    // secret (ws_...)
  GUMROAD_PING_TOKEN?: string;     // secret appended to the Gumroad Ping URL (?token=...)
  GUMROAD_SELLER_ID?: string;      // optional extra check on Gumroad pings
  GITHUB_CLIENT_ID?: string;       // GitHub OAuth App (admin login)
  GITHUB_CLIENT_SECRET?: string;   // secret
  SESSION_SECRET?: string;         // secret, >= 32 chars
  ADMIN_GITHUB_ID?: string;        // allowlisted GitHub numeric user id; default 71565493 (rodrix91)
  ADMIN_GITHUB_LOGIN?: string;     // display only; authorization uses ADMIN_GITHUB_ID
}

export interface Ctx<P = Record<string, string>> { request: Request; env: Env; params: P; data: { admin?: import('./session.ts').Session; csrf?: string; form?: FormData; [k: string]: unknown }; next: () => Promise<Response>; waitUntil?: (p: Promise<unknown>) => void }
