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
