# Business layer (branch `feat/business-layer`, not deployed)

Status: built and tested locally against `wrangler pages dev` with local Workers KV. **Not merged, not deployed.**

Progress 2026-12-03 (America/La_Paz):
- D1 is not available at $0 on this account: creating a database returns error 7406 (free limit of 10 D1 databases). All 10 belong to other projects and must not be deleted or upgraded.
- Storage is Cloudflare Workers KV (free). Namespace `stack-registry-kv`, id `5291072f83504e9eb3820d97b6bea4b7`, binding `KV`.
- Pages production secrets `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `SESSION_SECRET` were already set (names only; verified earlier).

## What it adds
| Path | Purpose |
|---|---|
| `POST /api/submit` | Tool submissions -> KV (`sub:{id}`). Same-origin check, 8 KB limit, honeypot (202), per-IP rate limit 5/h (salted SHA-256 of IP, never the raw IP; window counter stored with `expirationTtl`), optional Turnstile, server-side validation (422 with field errors). |
| `POST /api/webhooks/whop` | Standard Webhooks signature (HMAC-SHA256, 5-min tolerance), idempotent by `webhook-id`, upserts orders/customers in KV, writes audit_log. |
| `POST /api/webhooks/gumroad?token=…` | Gumroad Ping has no signature: secured by a secret URL token (>= 24 chars, constant-time compare) + optional `seller_id` check. Idempotent by `sale_id`. |
| `/admin/` | Dashboard (KPIs, orders, submissions, audit log, CSV export), status/fulfillment changes via CSRF-protected POST forms. GitHub OAuth (state + PKCE), allowlisted by GitHub user id `71565493` (rodrix91). 503 stub until OAuth secrets exist. Setup: `docs/runbook.md` section 7. |
| KV key design | Time-sortable ids (inverted timestamp + random). Prefixes: `sub:`, `ord:` + `ordref:`, `cust:`, `aud:`, `wh:` (idempotency, 180-day TTL), `rl:` (rate limit, window TTL). Admin lists with `list({ prefix })` (newest first). |

Unconfigured endpoints fail closed (503), never open.

## Secrets (set with `npx wrangler pages secret put NAME --project-name stack-registry`; never commit)
`IP_HASH_SALT`, `SESSION_SECRET` (>= 32 chars), `WHOP_WEBHOOK_SECRET`, `GUMROAD_PING_TOKEN`, optional `GUMROAD_SELLER_ID`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, optional `TURNSTILE_SECRET` (+ add the widget to `/submit/`). Plain vars `SITE_ORIGIN`, `ADMIN_GITHUB_ID` (71565493) and `ADMIN_GITHUB_LOGIN` (display only) live in `wrangler.toml`.

## KV free-tier limits (and how we degrade)
- 1,000 writes/day, 100,000 reads/day, 1 write/sec per key, 1 GB stored.
- A typical submission uses ~3 writes (rate-limit key, record, audit). A paid webhook uses ~4–5 (customer, order, ref index, idempotency key, audit). Admin status changes use 2.
- If a KV write is rejected for quota or the per-key rate limit, `/api/submit` and the webhooks return **503** with `Retry-After: 60` so the client or provider retries. Rate-limit counters and webhook "already delivered" flags are get-then-put (not atomic); a rare concurrent race may allow one extra request, or a retry may upsert the same order (idempotent by provider + ref).
- Admin lists and CSV export read at most 1,000 keys per prefix. KPIs use list metadata (no extra get per row). If a prefix has more than 1,000 keys the dashboard notes that counts are capped.

## Go-live checklist (owner, all $0)
1. Confirm the Pages production binding `KV` → namespace `stack-registry-kv` (`5291072f83504e9eb3820d97b6bea4b7`). If a deploy from `wrangler.toml` has not applied it yet: dashboard Workers & Pages → **stack-registry** → Settings → Bindings → Add → KV namespace bindings, Variable name `KV`, namespace `stack-registry-kv`. The binding takes effect on the next deploy.
2. Create the GitHub OAuth App (done) and confirm `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `SESSION_SECRET` are set: `docs/runbook.md` section 7.
3. Also set secrets `IP_HASH_SALT`, `WHOP_WEBHOOK_SECRET`, `GUMROAD_PING_TOKEN` before those endpoints can leave the 503-unconfigured state.
4. Whop dashboard -> Developer -> Webhooks: URL `https://stack-registry-2u7.pages.dev/api/webhooks/whop`, events `payment.succeeded`, `membership.activated`, `membership.updated`; save the signing secret as `WHOP_WEBHOOK_SECRET`.
5. Gumroad -> Settings -> Advanced -> Ping: `https://stack-registry-2u7.pages.dev/api/webhooks/gumroad?token=<GUMROAD_PING_TOKEN>`.
6. Merge the branch, deploy with the normal flow (runbook), then smoke-test `/admin/` login (only completes on the production callback URL).

## Local development
```bash
cp .dev.vars.example .dev.vars          # local-only values, git-ignored
npm run build && npx wrangler pages dev dist --port 8788   # uses a local KV simulation
npm run test:business                    # unit tests (crypto, validation, normalisation)
npm run test:business:integration        # 24 HTTP checks against the local server (admin checks need GITHUB_CLIENT_ID/SECRET in .dev.vars)
```

## Fulfilment
Orders are recorded with `fulfillment = 'pending'`; delivery (listing upgrade) is still manual from `/admin/`. Automating it is phase B.
