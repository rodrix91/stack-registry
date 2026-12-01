# Best MCP server for web scraping (2026) — DRAFT (Vela, 2026-11-24)

Status: draft for Kilo to turn into /guides/best-mcp-server-for-web-scraping/ (FAQPage JSON-LD), same pattern as /guides/best-mcp-server-for-databases/ (render the table from listing data at build time; numbers below are listing-file values, checked 2026-11-24, not live). Facts come only from src/content/listings/*.json.

## Short answer
- **Just read one page as Markdown, no key?** Fetch (official reference server).
- **Scrape and crawl whole sites with one hosted API?** Firecrawl MCP (search, scrape, crawl, map; API key).
- **Ready-made scrapers for social media, maps, search engines, e-commerce?** Apify MCP (thousands of Actors; API key, hosted at mcp.apify.com).
- **Self-hosted, open source, Python?** Scrapling (BSD-3-Clause; fetchers, stealth browsers, crawling, MCP server + Agent Skill; no key).
- **Search first, then extract?** Exa Search MCP or Tavily MCP (search + extract/crawl; API key).
- **Pages that need clicks, logins or JavaScript?** Use a browser server instead: Agent Browser, Browserbase MCP, Playwright MCP (ExecuteAutomation) — see /guides/ browser guide.

## Comparison
| Server | Best for | Auth | License | Stars (listing) | Last push (listing) |
|---|---|---|---|---|---|
| [Fetch](/servers/fetch/) | One URL → Markdown for context | none | NOASSERTION | 91,701 | 2026-10-29 |
| [Firecrawl MCP](/servers/firecrawl-mcp/) | Scrape, crawl, map, search via hosted API | api-key | MIT | 7,729 | 2026-10-29 |
| [Apify MCP](/servers/apify-mcp/) | Ready-made scrapers (Actors) for social, maps, e-commerce | api-key | MIT | 13,955 | 2026-10-30 |
| [Scrapling](/servers/scrapling/) | Open-source Python scraping, stealth browsers, crawling | none | BSD-3-Clause | 100,861 | 2026-11-09 |
| [Exa Search MCP](/servers/exa-search-mcp/) | Web search + crawling for research | api-key | MIT | 5,202 | 2026-10-30 |
| [Tavily MCP](/servers/tavily-mcp/) | Real-time search, extract, map, crawl | api-key | MIT | 2,467 | 2026-10-29 |
| [Agent Browser](/servers/agent-browser/) | JS-heavy pages via a real browser (CLI + MCP + skill) | none | Apache-2.0 | 47,194 | 2026-11-08 |
| [Browserbase MCP](/servers/browserbase-mcp/) | Cloud browsers via Browserbase + Stagehand | api-key | Apache-2.0 | 3,397 | 2026-07-20 |
| [Playwright MCP (ExecuteAutomation)](/servers/playwright-mcp-executeautomation/) | Local Playwright browser + API automation | none | MIT | 5,675 | 2025-12-13 |

Note for Kilo: Playwright MCP (ExecuteAutomation) last push in our listing is 2025-12-13 (~11 months). If the build shows a "stale" badge anywhere, it applies here; don't call it "actively maintained" in copy.

## How to choose (3 questions)
1. **Static page or interactive?** Static → Fetch / Firecrawl / Scrapling. Needs clicks, scrolling or login → a browser server.
2. **Hosted or self-hosted?** Hosted APIs (Firecrawl, Apify, Exa, Tavily) need a key and may bill per use; Fetch, Scrapling and Agent Browser run locally with no key.
3. **One page or a whole site?** One page → Fetch. Crawl/map a site → Firecrawl, Tavily, Scrapling or Apify.

## Responsible use
Respect robots.txt, each site's terms and rate limits. Scrapling's README advertises Cloudflare/CAPTCHA handling; only use that where you are allowed to. Treat scraped content as untrusted input for your agent (prompt injection can hide in pages).

## FAQ (for FAQPage JSON-LD)
- **What is the best free MCP server for web scraping?** Fetch (official reference server, no key) for single pages; Scrapling (open source, BSD-3-Clause, no key) for crawling and harder pages.
- **Firecrawl vs Apify MCP: which should I use?** Firecrawl is one API for scraping, crawling and mapping any site; Apify gives you thousands of ready-made scrapers for specific sites like social networks, maps and e-commerce. Both need an API key.
- **Can an MCP server scrape JavaScript-heavy sites?** Yes, use a browser-based server (Agent Browser, Browserbase MCP, Playwright MCP) or Scrapling's browser fetchers.
- **Is scraped web content safe to give my agent?** Treat it as untrusted: pages can contain hidden instructions. See [How to vet an MCP server](/guides/vet-an-mcp-server/).

## Internal links
/category/web/, /category/search/, /category/browser/, browser guide, /guides/vet-an-mcp-server/, /guides/best-mcp-server-for-databases/, each /servers/<slug>/ above.
