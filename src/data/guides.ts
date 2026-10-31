// Editorial "how to choose" guides for category pages (Vela, 2026-10-31).
// Every claim is grounded in the upstream README or our listing data; checked 2026-10-31.
// /category/database/ intentionally has no guide: it is the control in the FAQ/comparison indexation experiment.
export interface Guide { answer: string; picks: { need: string; slug: string; why: string }[]; faq: { q: string; a: string }[]; checked: string }
export const GUIDES: Record<string, Guide> = {
  browser: {
    checked: '2026-10-31',
    answer: 'For most coding agents, start with Playwright MCP (Microsoft) for automation or Chrome DevTools MCP (Google) for debugging and performance work. Pick Browser MCP or the Chrome MCP extension only when the agent must use your own signed-in Chrome profile.',
    picks: [
      { need: 'Reliable automation and end-to-end tests', slug: 'playwright-mcp', why: 'Uses Playwright\'s accessibility tree instead of screenshots, so no vision model is needed. No auth, Apache-2.0.' },
      { need: 'Debugging, network and performance traces', slug: 'chrome-devtools-mcp', why: 'Exposes Chrome DevTools: console messages with source-mapped stack traces, network requests and performance traces. Officially supports Google Chrome and Chrome for Testing.' },
      { need: 'Your real, signed-in browser', slug: 'browser-mcp', why: 'Drives your own Chrome profile through an extension, running locally; you approve the connection once per computer.' },
      { need: 'Tabs, history and bookmarks of everyday Chrome', slug: 'chrome-mcp-extension', why: 'Chrome extension plus native bridge that exposes your everyday browser to the agent. MIT.' },
    ],
    faq: [
      { q: 'What is the best MCP server for browser automation?', a: 'Playwright MCP, maintained by Microsoft, is the usual starting point and needs no API key. It reads pages through structured accessibility snapshots, which keeps actions deterministic. For debugging and performance analysis, Chrome DevTools MCP is the stronger fit.' },
      { q: 'Playwright MCP or Chrome DevTools MCP?', a: 'Use Playwright MCP when the agent needs to click, type and test across pages. Use Chrome DevTools MCP when it needs to inspect console errors, network requests or record performance traces in Chrome. Many developers install both.' },
      { q: 'Is Browserbase MCP still maintained?', a: 'The self-hosted browserbase/mcp-server-browserbase repository is archived upstream; its README recommends Browserbase\'s hosted MCP server instead. We keep the listing marked as archived.' },
      { q: 'Is it safe to let an agent use my browser?', a: 'Tools that attach to your own Chrome profile can see your signed-in sites. Chrome DevTools MCP\'s README warns that it exposes browser content to the MCP client, so avoid using these tools with sensitive accounts open.' },
    ],
  },
  search: {
    checked: '2026-10-31',
    answer: 'All four search servers in our directory need an API key from their provider. Choose Brave Search MCP for broad web, news, image and local results; Exa or Tavily for agent research that also fetches page content; Perplexity MCP when you want answers from Perplexity\'s API inside your agent.',
    picks: [
      { need: 'Broad web, news, image, video and local search', slug: 'brave-search-mcp', why: 'Official Brave server covering web, local, image, video and news search plus AI summarization. Runs over STDIO by default, HTTP optional.' },
      { need: 'Search plus page content for research', slug: 'exa-search-mcp', why: 'Web search, content fetching and multi-step research, with a hosted endpoint at mcp.exa.ai.' },
      { need: 'Search, extract, map and crawl in one server', slug: 'tavily-mcp', why: 'Ships search, extract, map and crawl tools and offers a remote server that takes your Tavily API key.' },
      { need: 'Perplexity answers inside your agent', slug: 'perplexity-mcp', why: 'Official server for the Perplexity API Platform, available as a remote server or a local npx package.' },
    ],
    faq: [
      { q: 'Which web search MCP server should I use?', a: 'If you mainly need classic search results, Brave Search MCP covers the most result types. If your agent researches topics and needs the page text too, Exa or Tavily save a separate fetch step. All of them need an API key from the provider.' },
      { q: 'Is there a free search MCP server with no API key?', a: 'Not among the search servers we list: Brave, Exa, Tavily and Perplexity all require a provider API key. Check each provider\'s current pricing page before you commit.' },
      { q: 'Can I use a hosted search MCP server instead of installing one?', a: 'Yes. Exa, Tavily and Perplexity all document remote MCP endpoints in their READMEs, so you can connect by URL plus API key without running a local process.' },
    ],
  },
  web: {
    checked: '2026-10-31',
    answer: 'Use the official Fetch server when you just need one page as Markdown and want no account. Move to Firecrawl MCP for scraping, crawling and structured extraction at scale, or Apify MCP when a ready-made scraper (Actor) already exists for the site you need.',
    picks: [
      { need: 'Free, no-account page fetching', slug: 'fetch', why: 'Official reference server that fetches a URL and converts it to Markdown. No auth.' },
      { need: 'Scrape, crawl and extract structured data', slug: 'firecrawl-mcp', why: 'Scrapes any URL to Markdown or JSON, crawls and maps sites, parses PDFs, and works cloud or self-hosted. Needs an API key.' },
      { need: 'Ready-made scrapers for specific sites', slug: 'apify-mcp', why: 'Gives agents thousands of ready-made Actors from Apify Store for social media, search engines, maps and e-commerce data. Needs an API key.' },
    ],
    faq: [
      { q: 'What is the easiest way to let an agent read a web page?', a: 'Install the official Fetch MCP server. It needs no account or key and returns the page as Markdown, which is enough for docs and articles.' },
      { q: 'Firecrawl MCP or Apify MCP?', a: 'Firecrawl is the general-purpose choice for scraping and crawling arbitrary sites into clean Markdown or JSON. Apify fits when a maintained Actor already exists for the exact site, such as a social network or maps listing.' },
      { q: 'Do web scraping MCP servers handle JavaScript-heavy pages?', a: 'Firecrawl\'s README lists real-browser interaction (click, type, fill forms) for dynamic pages. The basic Fetch server simply downloads the URL, so for heavy client-side apps pair it with a browser automation server.' },
    ],
  },
};
