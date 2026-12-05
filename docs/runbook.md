# Stack Registry runbook

Production: https://stack-registry-2u7.pages.dev (Cloudflare Pages project `stack-registry`, free plan, no custom domain).
Repository: https://github.com/rodrix91/stack-registry (public, default branch `master`; verified 4 December 2026).
Stack: Astro 7 static build (`dist/`), `_headers` / `_redirects` in `public/`. The source and deployment history must be checked separately; this runbook does not establish which commit or server-side components are active in production.

## 1. Local setup
```bash
nvm use            # Node 24 (.nvmrc); Astro needs >= 22.23.4
npm ci
npm run build      # -> dist/
npm run check:build && npm run check:links
CHROME_PATH=/usr/bin/google-chrome npm run check:a11y   # needs a Chromium; CI installs one
```
Offline unit tests (run each script separately):
```bash
npm run test:refresh && npm run test:published && npm run test:healthcheck && npm run test:jsonld && npm run test:finder && npm run test:directory && npm run test:homepage
```
The active `Static site quality` workflow runs offline tests, the production dependency audit, build and generated-output checks with read-only permissions. It does not deploy.

## 2. Deploy
**Cloud deployment template (not enabled):** `docs/ci-templates/deploy.yml` is a reference, not an active GitHub workflow as of 4 December 2026. Do not move it into `.github/workflows/`, change credentials, or deploy without the maintainer's explicit approval and a review of deployment triggers, environment gates, permissions and rollback. Check Cloudflare separately for any provider-side automatic deployments; a green repository CI run does not confirm a production deployment.

**Manual (current flow, from a trusted machine with a Cloudflare token in the environment):**
```bash
npm run build && npm run check:build && npm run check:links
test "$(find dist -name '*.html' | wc -l)" -gt 100      # never ship an empty dist
npx wrangler pages deploy dist --project-name stack-registry --branch master --commit-hash "$(git rev-parse HEAD)"
```
Never run bare `wrangler deploy` (it rewrites the project for Workers; incident 2026-11-17). Push the commit to GitHub before or right after deploying so the repo matches production.

**Verify after every deploy:**
```bash
npx wrangler pages deployment list --project-name stack-registry | head   # newest Production row = your commit
npm run healthcheck                                                         # 0 failures expected
curl -s https://stack-registry-2u7.pages.dev/api/listings.json | head -c 200 # count matches src/content/listings
```

## 3. Rollback
1. Cloudflare dashboard → Workers & Pages → `stack-registry` → Deployments → pick the last good Production deployment → **Rollback to this deployment**. Instant; no rebuild.
2. Or redeploy a known-good commit: `git checkout <sha> && npm ci && npm run build && npx wrangler pages deploy dist --project-name stack-registry --branch master --commit-hash <sha>`, then `git checkout master`.
3. Fix forward with `git revert <sha>` on master (never force-push).
Deployments are retained 30 days, and the latest 100 are always kept.

## 4. Recovery
| Failure | Recovery |
|---|---|
| Box lost / replaced | Clone the repo anywhere with Node 24; deploy via GitHub Actions or the manual flow. Nothing in production depends on the box. |
| Cloudflare token revoked or expired | Create a new token (Pages Edit) at https://dash.cloudflare.com/profile/api-tokens; update the GitHub secret `CLOUDFLARE_API_TOKEN`. |
| GitHub account locked | Cloudflare keeps serving the last deployment; restore access via the account owner's recovery codes (2FA). |
| Bad content shipped | Roll back (section 3), then fix the listing JSON and redeploy. |
| Checkout link dead | `src/config.ts` `CHECKOUT` / `CHECKOUT_GUMROAD`; the healthcheck `[checkout]` section flags it. |
Content is the source of truth in git (`src/content/listings/*.json`); there is no production database yet, so a full restore is "rebuild from git".

## 5. Routine maintenance
- Daily (agents): `npm run healthcheck`; review failures in `/workspace/kurion/incidents.md`.
- Weekly: Dependabot PRs (Mondays). Merge only with green CI; production audit blocks moderate+ advisories.
- Weekly: `npm run refresh -- --dry-run` then `npm run refresh` to update stars and commit dates.
- Monthly: review current Cloudflare and GitHub Actions usage, billing settings and applicable free quotas in the provider dashboards. Do not assume historical plan limits still apply; stop optional jobs before incurring additional charges.
- Any time a secret is suspected leaked: follow the provider's revocation and rotation procedure, review access logs and validate the affected integration. The active static-site workflow does not include a Gitleaks job; do not claim a successful secret scan without separate evidence.

## 6. Secrets policy
No secret ever goes into the repo. Local values in `.env` (git-ignored, see `.env.example`); CI values in GitHub Actions secrets; runtime values (business layer) via `wrangler pages secret put`. The public `public/<key>.txt` file is the IndexNow key and is public by design.

## 7. Admin login (GitHub OAuth, free) — owner steps

The admin panel (`/admin/`, branch `feat/business-layer`) signs in with GitHub and only lets in **one GitHub account: rodrix91, numeric user id `71565493`**. The allowlist uses the numeric id (from `https://api.github.com/users/rodrix91`), so renaming the account or someone registering the old login cannot grant access. Until the steps below are done, `/admin/` answers `503 Admin login not configured` and nobody can sign in.

### 7.1 Create the OAuth App (≈3 min, $0)
1. Signed in as **rodrix91**, open https://github.com/settings/developers → **OAuth Apps** → **New OAuth App** (if it is your first app the button reads *Register a new application*).
2. Fill in exactly:
   | Field | Value |
   |---|---|
   | Application name | `Stack Registry Admin` |
   | Homepage URL | `https://stack-registry-2u7.pages.dev` |
   | Application description | (optional) `Admin sign-in for Stack Registry` |
   | Authorization callback URL | `https://stack-registry-2u7.pages.dev/admin/auth/callback` |
   | Enable Device Flow | leave **unchecked** |
3. Click **Register application**. Copy the **Client ID**.
4. Click **Generate a new client secret**, confirm with your password / 2FA, and copy the secret immediately (GitHub shows it once). Do not paste it into chat, email, issues or files.

Notes: the app asks only for `read:user` (public profile) and uses state + PKCE (S256). Preview deploys (`https://<hash>.stack-registry-2u7.pages.dev`) cannot sign in because GitHub only accepts the callback above; that is intended. If a custom domain is added later, change both URLs in the app settings.

### 7.2 Set the secrets in Cloudflare Pages
Dashboard: Workers & Pages → **stack-registry** → Settings → **Variables and Secrets** → Add (type **Secret**, environment **Production**). Or from a terminal with a token that has Pages edit rights:

```bash
npx wrangler pages secret put GITHUB_CLIENT_ID     --project-name stack-registry   # Client ID from 7.1
npx wrangler pages secret put GITHUB_CLIENT_SECRET --project-name stack-registry   # client secret from 7.1
npx wrangler pages secret put SESSION_SECRET       --project-name stack-registry   # paste output of: openssl rand -base64 48
```

| Name | Required | Value |
|---|---|---|
| `GITHUB_CLIENT_ID` | yes | OAuth App Client ID |
| `GITHUB_CLIENT_SECRET` | yes | OAuth App client secret |
| `SESSION_SECRET` | yes | random, ≥ 32 characters (`openssl rand -base64 48`). Rotating it signs everyone out. |
| `ADMIN_GITHUB_ID` | no | defaults to `71565493` (rodrix91). Set only to change the admin. |

The other business-layer secrets (`IP_HASH_SALT`, `WHOP_WEBHOOK_SECRET`, `GUMROAD_PING_TOKEN`, `TURNSTILE_SECRET`) are listed in `docs/business-layer.md`.

### 7.3 Verify after the branch is merged and deployed
1. Open `https://stack-registry-2u7.pages.dev/admin/` → redirects to GitHub → **Authorize** → back on the dashboard showing “Signed in as rodrix91 (GitHub id 71565493)”.
2. The audit log section shows `admin.login`. A different GitHub account gets “Access denied” and an `admin.denied` row.
3. Click **Sign out** → `admin.logout` row; `/admin/` asks you to sign in again.

### 7.4 How the session and CSRF protection work
- Cookie `__Host-sr_admin`: `HttpOnly; Secure; SameSite=Lax; Path=/`, `Max-Age` 8 h, HMAC-SHA256 signed with `SESSION_SECRET`; the signed payload also carries `exp`, so an old cookie cannot be replayed after 8 h. A validly signed cookie for any other GitHub id is rejected and cleared.
- Every state-changing admin request (status changes, fulfillment, sign-out) is a POST that must come from the same origin (`Origin` / `Sec-Fetch-Site`) **and** carry the per-session CSRF token embedded in the form. Failures return 403 and write `admin.csrf_rejected`.
- `audit_log` actions: `admin.login`, `admin.denied`, `admin.login_failed`, `admin.logout`, `admin.csrf_rejected`, `admin.submission.status`, `admin.order.fulfillment`, `admin.export`.
- Emergency lock-out: delete `GITHUB_CLIENT_SECRET` (admin returns 503) or rotate `SESSION_SECRET` (all sessions end). Revoke the app at https://github.com/settings/developers if the secret leaks.


## 8. Storage (Workers KV, free)

D1 is not used. This Cloudflare account already has 10/10 free D1 databases (API error 7406); those databases belong to other projects and must not be deleted, and we are not upgrading the plan.

- Namespace: `stack-registry-kv` (id `5291072f83504e9eb3820d97b6bea4b7`).
- Binding name in Functions: `KV` (see `wrangler.toml`).
- Free-tier limits: 1,000 writes/day, 100,000 reads/day, 1 write/sec per key, 1 GB. Over-quota writes return 503 from `/api/submit` and the webhooks.
- To attach the binding in the dashboard (if a deploy has not already applied `wrangler.toml`): [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) → project **stack-registry** → **Settings** → **Bindings** → **Add** → **KV namespace bindings**. Variable name `KV`, namespace `stack-registry-kv`. The binding is used on the next deploy.
- Key layout and degradation behaviour: `docs/business-layer.md`.

## Paid placements without a deploy (admin)

`/admin/#placements` (GitHub OAuth + CSRF, audited as `admin.placements`) stores two slug lists in Workers KV (`cfg:placements`):

- **Homepage Featured rail** (max 10): $29 Founding featured and $149/mo Featured listing.
- **Category pins** (max 20): $149/mo Featured listing only.

Slugs are validated against the deployed `/api/listings.json` (unknown or archived slugs are refused). The public, read-only `/api/placements` returns the slugs (cache 60 s); `public/placements.js` adds them to the homepage rail and category pages, always with a "Featured" stamp. If the API fails, pages stay as built. `FEATURED_SLUGS` / `CATEGORY_PINS` in `src/config.ts` still work (build time) and are merged first. Remove a slug when its paid period ends. Tests: `tests/placements.test.mjs`, `scripts/placements-client.test.mjs`.
