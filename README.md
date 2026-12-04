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

Run `npm ci`, `npm run test:published`, `npm run build`, then `npm run check:build` to validate catalog rules and generated static output. The last command checks the homepage, listings JSON, per-listing pages, RSS, sitemap, robots file and machine-readable index without querying external services. The published catalog is additionally checked for nonnegative integer GitHub star counts, real UTC push dates, valid GitHub owner/repository names, unique URL-safe listing slugs, canonical and unique stable registry IDs, explicit boolean archived flags, and descending star order within active/archived groups. `npm run test:published` uses only synthetic fixtures and is enforced in CI.

The homepage now displays the **latest recorded source verification date from the catalog**, not a manually maintained site-update claim. Its sample configuration prefers the Playwright entry when eligible and otherwise selects another active entry with a nonempty official-docs snippet. The preview is labelled as source-documented rather than independently executed. Run `npm run test:homepage` for synthetic edge cases; `npm run check:build` checks the generated homepage against the published catalog API.

The shared Astro layout serializes JSON-LD through `src/serialize-jsonld.mjs` instead of injecting raw `JSON.stringify` output into an HTML `<script>` element. This neutralizes HTML script terminators such as `</script>` in untrusted listing names and descriptions while preserving valid JSON-LD data. Run `npm run test:jsonld` for synthetic payload regressions; CI requires this offline check before building. This is an output-encoding defense, not proof that external metadata is trustworthy.

The local [stack finder](/finder/) now checks queries before requesting the catalog, retries after temporary fetch errors, and ignores older results after a newer search. Matching remains browser-only, supports Spanish queries with or without accent marks, preserves technical terms such as `C++`, `C#`, `F#` and `Next.js` plus known short abbreviations (`AI`, `IA`, `UI`, `DB`, `PR`, `3D`) without treating short filler words as queries, and fills the result list even for single-category matches. Duplicate slugs cannot consume multiple recommendation slots, even when malformed in-memory entries assign the same slug to different categories. The finder now rejects malformed catalog entries and archive flags that are not booleans instead of silently hiding active entries or recommending archived ones; the existing published-catalog gate still requires an explicit boolean flag for each listing. Its pure matching helper is covered by `npm run test:finder` and the read-only CI.

The [directory](/directory/) search also matches accented and unaccented words, treats natural-language punctuation and single plus signs as word separators (for example `figma, react`, `figma+react` or `¿diseño, figma?`) while preserving technical terms such as `next.js`, `C++`, `C#`, and hyphenated names, combines query/category/auth filters, and keeps its A–Z sort in a shareable `?sort=name` URL. The browser restores filters when navigating history, and the original popularity ordering remains the default. Verify the independent matching logic with `npm run test:directory`; CI runs these offline tests before publishing static artifacts.

`.github/workflows/static-site.yml` runs those checks on pull requests and pushes to `master` with read-only permissions. It does **not** deploy the site, refresh catalog data or make checkout requests.

`npm run healthcheck` is a separate live-site diagnostic. It targets the configured public site and may check external links; it is **not** run in CI to avoid coupling source quality checks to unrelated network services. The live catalog probe now rejects a parseable HTTP 200 JSON response if the registry name is missing, its stated count mismatches actual listings, the catalog is empty, or listing metadata violates the same published integrity rules (including archived flags, unique IDs and dates) used by `check:build`. Run `npm run test:healthcheck` for **offline synthetic fixtures**; CI enforces those tests without making any network requests.

The outbound-link healthcheck rejects URLs above 8 KiB of UTF-8 bytes, checked both before and after percent-encoding. This complements the 500-link inventory limit and prevents excessively long discovered links from consuming unnecessary memory. Rejected URLs are not fetched or copied into diagnostics.

For an internal-page check without contacting external newsletters, checkout providers or discovered external sites, run `npm run healthcheck -- --skip-external`. This mode still rejects external URLs with private/local hosts, embedded credentials or malformed targets, and flags unsafe links in the report. It intentionally does **not** claim that skipped public links are available; checking external availability requires a normal live healthcheck.

The live sitemap probe validates that both the sitemap index and its page sitemaps have at least one `<loc>` entry, that each location is an absolute URL on the configured site, and that canonical URLs do not contain credentials, queries or fragments. It reports malformed or duplicated locations as failures rather than crashing or silently substituting an off-site hostname. These checks are tested offline through `npm run test:healthcheck` and are not part of live CI requests.

## Safe catalog metadata refresh

Run `npm run refresh -- --dry-run` to preview changes to GitHub stars, last push date and license without touching listing files. Run `npm run refresh` to apply the validated changes. Set `GITHUB_TOKEN` only when additional GitHub API rate limit is needed; never commit it.

The refresher uses a 10-second timeout for each GitHub API request and checks repository paths, star counts, strict UTC ISO push timestamps (including leap-day validity), and archived status. Every API response must provide an explicit boolean `archived` value; an incomplete response must not silently reactivate a repository previously marked as archived. The generated catalog API is also checked to keep archived listings after active entries. All fetches and validations must succeed before **any** listing is written. The updater then stages every replacement and backs up every original file before installing changes. If a handled write/rename fails, it attempts to restore previously replaced listings and removes temporary files; incomplete rollback is reported with `.bak-*` backups preserved for manual recovery. Temporary files and backups are created exclusively, so pre-existing collision files are never removed, while files partially written by this refresh are cleaned up when possible. A process crash, power loss, concurrent editor or unrecoverable filesystem failure can still leave a partial batch. Review any errors and the diff before committing.

`npm run test:refresh` runs only local synthetic API fixtures, including dry-run and invalid-response checks, plus filesystem fault-injection tests for staging failures, mid-batch rollback and preserved recovery backups. It makes no real GitHub API calls and is enforced in `Static site quality` CI.

## Dependency audit and supported CI runtime

The `Static site quality` workflow uses Node.js 24. A refreshed Astro 7 dependency graph requires Node `>=22.23.4`, which is newer than the 22.23.3 runtime previously selected by the broad `node-version: '22'` setting. Node 24 avoids this patch-version mismatch. Use a compatible Node 24 release for local development and test future dependency upgrades against their declared engines.

CI runs `node scripts/audit-summary.mjs` after `npm ci`. This performs separate, read-only `npm audit --json` queries for production dependencies and the full dependency tree, and summarizes affected package names, severity, dependency scope, and whether npm suggests a fix. The summary step reports all severities for production and the full dependency tree without blocking. Separately, `npm run audit:production` runs `npm audit --omit=dev --audit-level=moderate` as a **blocking** CI gate: if GitHub Actions detects a moderate, high or critical advisory in the production dependency tree, or cannot complete that audit, the check fails. The full-tree audit continues to report development tooling advisories separately without declaring them harmless. This is a dependency-vulnerability threshold, not a claim that the deployed static site is free of vulnerabilities; build and offline regression tests must also pass. Registry connection failures are reported as unverified rather than as zero vulnerabilities. The offline summary also rejects contradictory audit JSON when a zero finding count is accompanied by advisory entries, when positive counts have no advisory details, when a listed advisory has an absent or unreported severity, or when the number of affected packages in any severity differs from the reported metadata. This avoids showing misleading clean security summaries; it does not fix vulnerabilities or alter the dependency tree.

Review the outstanding dependency audit issue before applying upgrades. Prefer targeted fixes with a reviewed lockfile and full tests; do not run `npm audit fix --force` automatically. This workflow does not perform deployment, checkout actions, live catalog refreshes, or package upgrades.

## Patched Satori transitive dependency

The checked-in `satori@0.63.2` package pins `fflate@0.7.3`, an affected version of the malformed ZIP64 decompression denial-of-service advisory [GHSA-px8p-9vwx-vf98](https://github.com/advisories/GHSA-px8p-9vwx-vf98). The root `package.json` uses an npm `overrides` rule for `fflate@0.7.5`, a patched release in the **same 0.7.x series**. The matching `package-lock.json` records the verified npm tarball integrity. This does not downgrade Satori or alter its public API.

`npm ci` uses the locked override; `npm ls fflate --all` checks the installed dependency graph, and the production audit now fails on moderate or higher advisories. The static build must also generate its Open Graph images successfully. The audit result applies to the specific lockfile at build time, not to every possible issue in application code or external services.

## Verified fast-xml-parser transitive security update

The lockfile now contains `fast-xml-parser@5.12.1` instead of the affected `5.11.2`, addressing the low-severity unterminated stop-node parsing advisory [GHSA-474x-hrwr-fgx4](https://github.com/advisories/GHSA-474x-hrwr-fgx4). The package is installed transitively through `@astrojs/rss`, not added as an unnecessary direct dependency. Its compatible companions `fast-xml-builder@1.3.2` and `is-unsafe@2.0.3` are updated in the same graph. No content or framework versions were changed.

The exact four-hunk lockfile diff was produced with `npm update fast-xml-parser --package-lock-only --ignore-scripts --no-audit --no-fund` on Node 24 in a **temporary read-only GitHub Actions runner**. The checked-in Git blob matches npm's generated lockfile (SHA-1 prefix `744817d`), including the official package integrity values. The one-off preview workflow was removed from the branch before final review. The preview subsequently passed `npm ci`, `npm ls fast-xml-parser --all`, and `npm audit --omit=dev --audit-level=low` with **zero reported advisories**. The normal production audit remains blocking at moderate or higher and full build/tests remain mandatory. Dependency-audit results reflect only the audited lockfile at execution time; they are not proof of application security.

## Dependency update proposals

`.github/dependabot.yml` asks GitHub Dependabot to review npm and GitHub Actions dependencies weekly. Routine minor/patch npm version updates are grouped separately for production and development dependencies, with at most three open npm version-update PRs and two GitHub Actions version-update PRs. Major upgrades remain individual PRs to review for compatibility. Dependabot proposes changes; **nothing is merged or deployed automatically**.

Every proposal must pass the existing `Static site quality` checks, including the offline refresh tests and generated-site checks, before a human or authorized maintainer merges it. Inspect the resulting `package-lock.json`, the advisory details, and generated outputs when assessing a dependency update.

GitHub's Dependabot **security updates** depend on repository security settings and are subject to a separate platform limit; adding this file alone does not confirm that security alerts or security update PRs have been enabled. The unresolved production advisories and high-risk Astro migration remain tracked in [issue #3](https://github.com/rodrix91/stack-registry/issues/3). Routine update PRs do not resolve those issues until a verified patch has actually been merged.

## MCP server

`packages/stack-registry-mcp/` is a zero-dependency, read-only MCP server over the public listing JSON (`search_listings`, `get_listing`, `get_install_config`, `list_categories`). Tests: `npm run test:mcp`. Install it from a git clone (see its README or `/guides/use-stack-registry-from-your-agent/` on the site). It is not published to npm or the MCP Registry; publishing needs the owner's approval.

## Licence

MIT. Copyright (c) 2026 Rodrigo Pantoja Navajas. See [LICENSE](LICENSE). The licence covers this repository's code and data files; each listed project keeps its own licence, shown on its listing.
