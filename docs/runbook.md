# Stack Registry runbook

Production: https://stack-registry-2u7.pages.dev (Cloudflare Pages project `stack-registry`, free plan, no custom domain).
Repository: https://github.com/rodrix91/stack-registry (private, default branch `master`).
Stack: Astro 7 static build (`dist/`), `_headers` / `_redirects` in `public/`. No server code in production yet (the business layer lives on branch `feat/business-layer`).

## 1. Local setup
```bash
nvm use            # Node 24 (.nvmrc); Astro needs >= 22.23.4
npm ci
npm run build      # -> dist/
npm run check:build && npm run check:links
CHROME_PATH=/usr/bin/google-chrome npm run check:a11y   # needs a Chromium; CI installs one
```
Offline unit tests: `npm run test:refresh test:published test:healthcheck test:jsonld test:finder test:directory test:homepage` (run each script).

## 2. Deploy
**Preferred (cloud, no box needed):** push to `master` once `docs/ci-templates/deploy.yml` is moved to `.github/workflows/` (see docs/ci-templates/README.md). Workflow `Deploy to Cloudflare Pages` builds, verifies and runs `wrangler pages deploy`. It only deploys when repository secrets `CLOUDFLARE_API_TOKEN` (scope: Account > Cloudflare Pages > Edit) and `CLOUDFLARE_ACCOUNT_ID` exist; otherwise it logs a notice and deploys nothing.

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
- Monthly: check Cloudflare usage (Pages builds < 500/month on Free), Actions minutes (private repo: about 2,000 min/month on Free).
- Any time a secret is suspected leaked: rotate it at the provider, then confirm the gitleaks job is green.

## 6. Secrets policy
No secret ever goes into the repo. Local values in `.env` (git-ignored, see `.env.example`); CI values in GitHub Actions secrets; runtime values (business layer) via `wrangler pages secret put`. The public `public/<key>.txt` file is the IndexNow key and is public by design.
