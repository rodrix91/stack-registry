// Minimal D1 surface used by the business layer (keeps unit tests free of Cloudflare packages).
export interface D1Result<T = Record<string, unknown>> { results?: T[]; success?: boolean; meta?: { changes?: number; last_row_id?: number } }
export interface D1Statement { bind(...values: unknown[]): D1Statement; run(): Promise<D1Result>; first<T = Record<string, unknown>>(col?: string): Promise<T | null>; all<T = Record<string, unknown>>(): Promise<D1Result<T>> }
export interface D1Like { prepare(sql: string): D1Statement; batch?(stmts: D1Statement[]): Promise<D1Result[]> }

export interface Env {
  DB: D1Like;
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
