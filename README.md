# Stack Registry
Static Astro site: curated directory of MCP servers, agent skills and starter stacks.
- `npm run build` → `dist/` (static; deploy to Cloudflare Pages / Netlify; `public/_headers` sets security headers)
- `npm run preview` → http://localhost:4321
- `npm run refresh` → update stars/last commit/license from GitHub (`GITHUB_TOKEN` optional)
- Business settings, checkout links, newsletter & form endpoints: `src/config.ts` (search `TODO(rodrigo)`)
- Listings: `src/content/listings/*.json` (schema in `src/content.config.ts`). Never mark a tool "tested" unless it was run.
- Machine-readable: `/llms.txt`, `/llms-full.txt`, `/api/listings.json`, `/rss.xml`, sitemap.
- i18n: `en` default, `/es/` placeholder; strings in `src/i18n/ui.ts`.

## Build verification

Run `npm ci`, `npm run build`, then `npm run check:build` to check the generated static output. The last command checks the homepage, listings JSON, per-listing pages, RSS, sitemap, robots file and machine-readable index without querying external services.

`.github/workflows/static-site.yml` runs those checks on pull requests and pushes to `master` with read-only permissions. It does **not** deploy the site, refresh catalog data or make checkout requests.

`npm run healthcheck` is a separate live-site diagnostic. It targets the configured public site and may check external links; it is **not** run in CI to avoid coupling source quality checks to unrelated network services.

## Safe catalog metadata refresh

Run `npm run refresh -- --dry-run` to preview changes to GitHub stars, last push date and license without touching listing files. Run `npm run refresh` to apply the validated changes. Set `GITHUB_TOKEN` only when additional GitHub API rate limit is needed; never commit it.

The refresher uses a 10-second timeout for each GitHub API request and checks repository paths, star counts, timestamps and archived status. Every API response must provide an explicit boolean `archived` value; an incomplete response must not silently reactivate a repository previously marked as archived. The generated catalog API is also checked to keep archived listings after active entries. All fetches and validations must succeed before **any** listing is written. Files are then replaced individually using temporary files and renames. A filesystem write failure can still leave a partially completed batch, so inspect the reported error and review the diff before committing.

`npm run test:refresh` runs only local synthetic API fixtures, including a dry-run and failed-request rollback check. It makes no real GitHub API calls and is enforced in `Static site quality` CI.

## Dependency audit and supported CI runtime

The `Static site quality` workflow uses Node.js 22 because the pinned dependency lockfile includes `undici@8.12.3`, which declares Node `>=22.19.0`. Local development should use a compatible Node.js 22 release or newer supported runtime.

CI runs `node scripts/audit-summary.mjs` after `npm ci`. This performs separate, read-only `npm audit --json` queries for production dependencies and the full dependency tree, and summarizes affected package names, severity, dependency scope, and whether npm suggests a fix. Advisory findings are **informational rather than a passing security guarantee**; the step is deliberately non-blocking, while build and offline regression tests still must pass. Registry connection failures are reported as unverified rather than as zero vulnerabilities.

Review the outstanding dependency audit issue before applying upgrades. Prefer targeted fixes with a reviewed lockfile and full tests; do not run `npm audit fix --force` automatically. This workflow does not perform deployment, checkout actions, live catalog refreshes, or package upgrades.
