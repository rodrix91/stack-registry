# Changelog

All notable changes to Stack Registry. Dates are America/La_Paz. Format loosely follows Keep a Changelog.

## [Unreleased]
### Branch feat/business-layer (not merged, not deployed)
- Storage switched from D1 to Workers KV (account is at the free D1 cap of 10 databases, error 7406; those DBs were not touched). Namespace `stack-registry-kv` (`5291072f83504e9eb3820d97b6bea4b7`), binding `KV`.
- Business layer: `/api/submit`, signed Whop and Gumroad webhooks, D1 schema/migrations, `/admin`.
- Admin auth: GitHub OAuth with state + PKCE S256, allowlist by GitHub numeric id 71565493 (rodrix91), signed `__Host-` session cookie (HttpOnly, Secure, SameSite=Lax, 8 h expiry inside the signature), CSRF (same-origin + per-session token) on all admin mutations, POST-only logout, audit_log for login/denied/logout/csrf/status/fulfillment/export.
- Admin mutations: submission status, order fulfillment. Audit log view on the dashboard.
- Tests: 26 unit/handler tests (in-memory SQLite with the real migration, mocked GitHub), 24 local HTTP integration checks.

## 2026-11-30 — Build phase A
### Added
- `/guides/` index page (previously 404) listing every checklist, comparison and category guide, with CollectionPage JSON-LD.
- `/contact/` page and public support address `rodrixlabs+support@mail.grokbot.com` (`SITE.email`). `/submit/` now offers a mailto submission path instead of "Submissions open soon"; terms and privacy show the contact address.
- Accessible dark mode: follows `prefers-color-scheme`, plus a persisted toggle (localStorage `theme`) in the side rail and mobile top bar.
- CI workflow `quality-e2e.yml` (template in `docs/ci-templates/`, pending activation: needs a credential with GitHub `workflow` scope): gitleaks history scan, offline unit tests, build, offline internal-link check (`npm run check:links`), axe WCAG 2.2 AA in light and dark (`npm run check:a11y`).
- Deploy workflow `deploy.yml` (template in `docs/ci-templates/`, pending activation): deploys master to Cloudflare Pages only when `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets exist; otherwise finishes green with a notice.
- `.nvmrc` (Node 24), `engines.node >=22.23.4`, `.env.example`, `docs/runbook.md`, this changelog.
- Newsletter drafts #4 and #5 and `content-drafts/` tracked in git (unpublished).

### Fixed
- Contrast on the highlighted maker plan (label and cadence were 4.31:1; now use `--ink2`).
- Scrollable code regions are keyboard-focusable (`tabindex="0"` with labels).
- Home sample-entry link no longer overrides its visible text with a mismatched `aria-label`.

## 2026-11-15 → 2026-11-30
- Guides: vet an MCP server, Skills over MCP (SEP-2640), best MCP for databases / web scraping / search. Listings grew from 88 to 96. Security notes for mcp-server-git and the MCP Python SDK. IndexNow key and ping script.
