# Stack Registry
Static Astro site: curated directory of MCP servers, agent skills and starter stacks.
- `npm run build` → `dist/` (static; deploy to Cloudflare Pages / Netlify; `public/_headers` sets security headers)
- `npm run preview` → http://localhost:4321
- `npm run refresh` → update stars/last commit/license from GitHub (`GITHUB_TOKEN` optional)
- Business settings, checkout links, newsletter & form endpoints: `src/config.ts` (search `TODO(rodrigo)`)
- Listings: `src/content/listings/*.json` (schema in `src/content.config.ts`). Never mark a tool "tested" unless it was run.
- Machine-readable: `/llms.txt`, `/llms-full.txt`, `/api/listings.json`, `/rss.xml`, sitemap.
- i18n: `en` default, `/es/` placeholder; strings in `src/i18n/ui.ts`.
