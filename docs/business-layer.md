# Business layer (branch `feat/business-layer`, not deployed)

Status: built and tested locally against `wrangler pages dev` with a local D1. **Not merged, not deployed.**
Everything here runs on Cloudflare free tiers (Pages Functions = Workers Free: 100k req/day; D1 Free: 5 GB, 5M rows read/day, 100k rows written/day; Turnstile Free).

## What it adds
| Path | Purpose |
|---|---|
| `POST /api/submit` | Tool submissions -> D1 `submissions`. Same-origin check, 8 KB limit, honeypot (202), per-IP rate limit 5/h (salted SHA-256 of IP, never the raw IP), optional Turnstile, server-side validation (422 with field errors). |
| `POST /api/webhooks/whop` | Standard Webhooks signature (HMAC-SHA256, 5-min tolerance), idempotent by `webhook-id`, upserts `orders`/`customers`, writes `audit_log`. |
| `POST /api/webhooks/gumroad?token=…` | Gumroad Ping has no signature: secured by a secret URL token (>= 24 chars, constant-time compare) + optional `seller_id` check. Idempotent by `sale_id`. |
| `/admin/` | Dashboard (KPIs, recent orders/submissions, CSV export). GitHub OAuth, only login `rodrix91`. Returns a 503 stub until OAuth secrets exist. |
| `migrations/0001_init.sql` | `customers`, `submissions`, `orders`, `webhook_events`, `rate_limits`, `audit_log`. |

Unconfigured endpoints fail closed (503), never open.

## Secrets (set with `npx wrangler pages secret put NAME --project-name stack-registry`; never commit)
`IP_HASH_SALT`, `SESSION_SECRET` (>= 32 chars), `WHOP_WEBHOOK_SECRET`, `GUMROAD_PING_TOKEN`, optional `GUMROAD_SELLER_ID`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, optional `TURNSTILE_SECRET` (+ add the widget to `/submit/`). Plain vars `SITE_ORIGIN` and `ADMIN_GITHUB_LOGIN` live in `wrangler.toml`.

## Go-live checklist (owner, all $0)
1. `npx wrangler d1 create stack-registry-db` -> put the returned id in `wrangler.toml` (replace the zero placeholder).
2. `npx wrangler d1 migrations apply stack-registry-db --remote`.
3. In the Pages project settings, bind D1 `DB` -> `stack-registry-db` (production + preview) if not picked up from `wrangler.toml`.
4. GitHub -> Settings -> Developer settings -> OAuth Apps -> New: homepage `https://stack-registry-2u7.pages.dev`, callback `https://stack-registry-2u7.pages.dev/admin/auth/callback`. Save client id/secret as secrets.
5. Whop dashboard -> Developer -> Webhooks: URL `https://stack-registry-2u7.pages.dev/api/webhooks/whop`, events `payment.succeeded`, `membership.activated`, `membership.updated`; save the signing secret as `WHOP_WEBHOOK_SECRET`.
6. Gumroad -> Settings -> Advanced -> Ping: `https://stack-registry-2u7.pages.dev/api/webhooks/gumroad?token=<GUMROAD_PING_TOKEN>`.
7. Merge the branch, deploy with the normal flow (runbook), then run the smoke tests below against a **preview** deploy first.

## Local development
```bash
cp .dev.vars.example .dev.vars          # local-only values, git-ignored
npx wrangler d1 migrations apply stack-registry-db --local
npm run build && npx wrangler pages dev dist --port 8788
npm run test:business                    # unit tests (crypto, validation, normalisation)
npm run test:business:integration        # 14 HTTP checks against the local server
```

## Fulfilment
Orders are recorded with `fulfillment = 'pending'`; delivery (listing upgrade) is still manual from `/admin/`. Automating it is phase B.
