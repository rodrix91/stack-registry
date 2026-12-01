# Best MCP server for web search & deep research (2026) — DRAFT (Vela, 2026-11-25)

Status: draft for Kilo to turn into /guides/best-mcp-server-for-search/ (FAQPage JSON-LD), same pattern as the databases and web-scraping guides (render the table from listing data at build time; numbers below are listing-file values checked 2026-11-25, not live). Facts come only from src/content/listings/*.json. Demand signal: X post 2125184607914000493 ("which search mcp server actually works for deep research?").

## Short answer
- **Want answers with citations, not just links?** Perplexity MCP (official, Perplexity API; API key).
- **Semantic web search + crawling for research agents?** Exa Search MCP (official; hosted at mcp.exa.ai).
- **Search, then extract/map/crawl the result pages in one server?** Tavily MCP (real-time search, extract, map & crawl; API key).
- **Plain web, news, image, video and local search from an independent index?** Brave Search MCP (official; STDIO by default, HTTP optional; API key).
- **Need to read the full pages after searching?** Pair any of these with Fetch or Firecrawl MCP — see the web-scraping guide.

## Comparison
| Server | Best for | Auth | License | Stars (listing) | Last push (listing) |
|---|---|---|---|---|---|
| [Perplexity MCP](/servers/perplexity-mcp/) | Answer-style research with sources | api-key | MIT | 2,599 | 2026-10-21 |
| [Exa Search MCP](/servers/exa-search-mcp/) | Web search + crawling for research | api-key | MIT | 5,202 | 2026-10-30 |
| [Tavily MCP](/servers/tavily-mcp/) | Real-time search, extract, map, crawl | api-key | MIT | 2,467 | 2026-10-29 |
| [Brave Search MCP](/servers/brave-search-mcp/) | Web, local, image, video, news search + LLM context | api-key | MIT | 1,547 | 2026-10-30 |
| [Firecrawl MCP](/servers/firecrawl-mcp/) (web) | Search + scrape/crawl full pages | api-key | MIT | 7,729 | 2026-10-29 |

Note for Kilo: Tavily's listing has no config snippet yet ("follow the README"); don't invent one in the guide.

## How to choose (3 questions)
1. **Do you want an answer or raw results?** Answer with sources → Perplexity. Raw results your agent reasons over → Exa, Tavily or Brave.
2. **Do you also need the page content?** Tavily (extract/crawl) and Exa (crawling) cover it in one server; with Perplexity or Brave, add Fetch or Firecrawl.
3. **Which index do you trust?** Brave runs its own independent index; Exa is built for semantic/neural search; compare on your own queries — all four need a key, so test with the free tier where the provider offers one.

## Deep research tip
For multi-step research, give the agent one search server plus one page reader (Fetch or Firecrawl), and ask it to cite URLs. Too many overlapping search tools bloat context and make the agent pick inconsistently.

## Safety
Search results and fetched pages are untrusted input: they can carry hidden instructions. Keep API keys in env vars, not in prompts. See [How to vet an MCP server](/guides/vet-an-mcp-server/).

## FAQ (for FAQPage JSON-LD)
- **What is the best MCP server for deep research?** For cited answers, Perplexity MCP; for agents that run many searches and read pages themselves, Exa Search MCP or Tavily MCP. Pair with Fetch or Firecrawl to read full pages.
- **Exa vs Tavily MCP: which should I use?** Both are official, MIT-licensed and need an API key. Exa focuses on search plus crawling; Tavily bundles search, extract, map and crawl. Try both on your own queries.
- **Is there a free search MCP server?** All four search servers we list (Perplexity, Exa, Tavily, Brave) need an API key from the provider; pricing and free tiers are set by each provider, check their sites.
- **Brave Search MCP vs Perplexity MCP?** Brave returns search results (web, news, images, video, local) from its own index; Perplexity returns synthesized answers with sources via the Perplexity API.
