// Editorial "how to choose" guides for category pages (Vela, 2026-10-31).
// Every claim is grounded in the upstream README or our listing data; checked 2026-10-31 (browser/search/web), 2026-11-02 (dev-tools/docs), 2026-11-06 (Repomix + Microsoft Learn MCP picks), 2026-11-07 (skills category guide), 2026-11-09 (DeepSeek Stack, Agentic Stack, APM additions), 2026-11-16 (browser: Playwright CLI, Agent Browser, OpenCode Browse picks), 2026-11-17 (skills: Addy Osmani Agent Skills, Stitch Skills, SkillSpector).
// /category/database/ intentionally has no guide: it is the control in the FAQ/comparison indexation experiment.
export interface Guide { answer: string; picks: { need: string; slug: string; why: string }[]; faq: { q: string; a: string }[]; checked: string }
export const GUIDES: Record<string, Guide> = {
  browser: {
    checked: '2026-11-16',
    answer: 'For most coding agents, start with Playwright MCP (Microsoft) for automation or Chrome DevTools MCP (Google) for debugging and performance work. If token cost matters, use the Playwright CLI or Vercel Labs\' Agent Browser, which ship as CLIs with agent skills. Pick Browser MCP, the Chrome MCP extension or OpenCode Browse only when the agent must use your own signed-in browser.',
    picks: [
      { need: 'Reliable automation and end-to-end tests', slug: 'playwright-mcp', why: 'Uses Playwright\'s accessibility tree instead of screenshots, so no vision model is needed. No auth, Apache-2.0.' },
      { need: 'Debugging, network and performance traces', slug: 'chrome-devtools-mcp', why: 'Exposes Chrome DevTools: console messages with source-mapped stack traces, network requests and performance traces. Officially supports Google Chrome and Chrome for Testing.' },
      { need: 'Your real, signed-in browser', slug: 'browser-mcp', why: 'Drives your own Chrome profile through an extension, running locally; you approve the connection once per computer.' },
      { need: 'Tabs, history and bookmarks of everyday Chrome', slug: 'chrome-mcp-extension', why: 'Chrome extension plus native bridge that exposes your everyday browser to the agent. MIT.' },
      { need: 'Fewer tokens per browser step', slug: 'playwright-cli', why: 'Official Playwright CLI with skills for coding agents. Its README says it is more token-efficient than Playwright MCP because it does not force page data into the model.' },
      { need: 'One tool as CLI, skill and MCP server', slug: 'agent-browser', why: 'Vercel Labs\' browser automation CLI ships an agent skill and an MCP server over stdio (`agent-browser mcp`). First run downloads Chrome for Testing.' },
      { need: 'Hand control back to you for login, 2FA or payments', slug: 'opencode-browse', why: 'Drives your real, signed-in Chromium browser and supports human handoff. It can reach any account you are signed in to, so review what you grant it. Needs Node.js 22.19+.' },
    ],
    faq: [
      { q: 'What is the best MCP server for browser automation?', a: 'Playwright MCP, maintained by Microsoft, is the usual starting point and needs no API key. It reads pages through structured accessibility snapshots, which keeps actions deterministic. For debugging and performance analysis, Chrome DevTools MCP is the stronger fit.' },
      { q: 'Playwright MCP or Chrome DevTools MCP?', a: 'Use Playwright MCP when the agent needs to click, type and test across pages. Use Chrome DevTools MCP when it needs to inspect console errors, network requests or record performance traces in Chrome. Many developers install both.' },
      { q: 'Playwright MCP or Playwright CLI?', a: 'Both are official Playwright projects. Playwright MCP gives the agent structured accessibility snapshots through MCP tools. The Playwright CLI ships skills the agent calls from the shell; its README says this is more token-efficient because page data is not forced into the model. Use the CLI when your agent can run shell commands and context size matters.' },
      { q: 'Which browser tool works without MCP?', a: 'The Playwright CLI and Agent Browser both run as command-line tools with agent skills, so agents that can run shell commands can use them without an MCP client. Agent Browser can also run as an MCP server (`agent-browser mcp`) when you prefer MCP.' },
      { q: 'Is Browserbase MCP still maintained?', a: 'The self-hosted browserbase/mcp-server-browserbase repository is archived upstream; its README recommends Browserbase\'s hosted MCP server instead. We keep the listing marked as archived.' },
      { q: 'Is it safe to let an agent use my browser?', a: 'Tools that attach to your own Chrome profile can see your signed-in sites. Chrome DevTools MCP\'s README warns that it exposes browser content to the MCP client, so avoid using these tools with sensitive accounts open.' },
    ],
  },
  search: {
    checked: '2026-12-03',
    answer: 'Most search servers in our directory need an API key from their provider; Jina AI MCP documents its key as optional. Choose Brave Search MCP for broad web, news, image and local results; Exa or Tavily for agent research that also fetches page content; Perplexity MCP when you want answers from Perplexity\'s API inside your agent.',
    picks: [
      { need: 'Broad web, news, image, video and local search', slug: 'brave-search-mcp', why: 'Official Brave server covering web, local, image, video and news search plus AI summarization. Runs over STDIO by default, HTTP optional.' },
      { need: 'Search plus page content for research', slug: 'exa-search-mcp', why: 'Web search, content fetching and multi-step research, with a hosted endpoint at mcp.exa.ai.' },
      { need: 'Search, extract, map and crawl in one server', slug: 'tavily-mcp', why: 'Ships search, extract, map and crawl tools and offers a remote server that takes your Tavily API key.' },
      { need: 'Read URLs as Markdown, search and rerank, key optional', slug: 'jina-mcp', why: 'Official Jina AI remote server for the Reader, Search, Embeddings and Reranker APIs at mcp.jina.ai; the README marks the API key header as optional.' },
      { need: 'Perplexity answers inside your agent', slug: 'perplexity-mcp', why: 'Official server for the Perplexity API Platform, available as a remote server or a local npx package.' },
    ],
    faq: [
      { q: 'Which web search MCP server should I use?', a: 'If you mainly need classic search results, Brave Search MCP covers the most result types. If your agent researches topics and needs the page text too, Exa or Tavily save a separate fetch step. All of them need an API key from the provider.' },
      { q: 'Is there a free search MCP server with no API key?', a: 'Brave, Exa, Tavily and Perplexity all require a provider API key. Jina AI MCP\'s README marks the API key header as optional for its remote server at mcp.jina.ai; check Jina\'s site for rate limits and pricing before you rely on it.' },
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
  'dev-tools': {
    checked: '2026-11-06',
    answer: 'For most coding agents, start with GitHub MCP Server for issues, pull requests and repos, and add Serena when the agent works in a large codebase and needs symbol-level navigation and editing. Use Repomix when you need to pack a whole repository into one AI-friendly file (or as an MCP server so the agent packs local or remote repos itself). Use the official Git server for local repositories only, and Docker MCP Gateway when you want to run many MCP servers as containers behind one entry point.',
    picks: [
      { need: 'Issues, pull requests and repositories on GitHub', slug: 'github-mcp-server', why: 'GitHub\'s official server. The remote version is hosted by GitHub at api.githubcopilot.com/mcp/; a local Docker version takes a personal access token.' },
      { need: 'Semantic code navigation and editing in big codebases', slug: 'serena', why: 'Symbol-level retrieval, editing and refactoring tools, like an IDE for the agent, instead of line numbers and plain text search. No API key.' },
      { need: 'Pack a whole repo into one AI-friendly file (or via MCP)', slug: 'repomix', why: 'Packs an entire repository into a single file for LLMs, and also runs as an MCP server (`repomix --mcp` / `npx -y repomix --mcp`) so assistants can pack local or remote repos. MIT; README recommends `--sandbox` for untrusted clients.' },
      { need: 'Local Git: status, diff, log, commit', slug: 'git', why: 'Official reference server from the MCP project; points at one local repository and needs no account.' },
      { need: 'Run many MCP servers as containers', slug: 'docker-mcp-gateway', why: 'Docker CLI plugin that puts one gateway in front of containerised servers from the Docker MCP Catalog, with profiles, secrets and OAuth. MIT.' },
      { need: 'Testing your own MCP client', slug: 'everything-reference', why: 'Official test server that exercises every protocol feature (tools, resources, prompts). Meant for client builders, not daily use.' },
    ],
    faq: [
      { q: 'What is the best MCP server for coding?', a: 'There is no single one: most setups pair GitHub MCP Server, for work on GitHub itself, with a code-understanding server such as Serena for the local codebase. Add Repomix when you need the whole repo packed for an LLM, or the Git reference server if you only need local repository history.' },
      { q: 'GitHub MCP Server or the Git MCP server?', a: 'GitHub MCP Server talks to github.com (issues, pull requests, repositories) and needs GitHub authentication. The Git reference server only reads and changes a local repository, so it needs no account and works offline.' },
      { q: 'When should I use Repomix instead of Serena?', a: 'Use Repomix to pack a repository into one AI-friendly file (CLI or MCP mode) for context dumping or remote repos. Use Serena when the agent needs symbol-level navigation and editing inside a large local codebase. They solve different jobs and many setups use both.' },
      { q: 'Is the E2B MCP server still maintained?', a: 'No. Its README marks the project as deprecated and no longer actively maintained, and our listing is flagged as archived. Check E2B\'s current docs before relying on it.' },
      { q: 'Do I need Docker to use MCP servers?', a: 'No. Most servers run with npx or uvx. Docker MCP Gateway and the local GitHub MCP Server use Docker, which isolates each server in a container, but it is optional for the rest.' },
    ],
  },
  docs: {
    checked: '2026-11-06',
    answer: 'Use Context7 when your agent needs current, version-specific docs and code examples for popular libraries. Use Microsoft Learn MCP for real-time Microsoft and Azure docs (remote, free, no API key). Use GitMCP when the documentation you need lives in a specific GitHub repository: it is free, needs no key and works with any public repo.',
    picks: [
      { need: 'Up-to-date library docs and code examples', slug: 'context7', why: 'Pulls version-specific documentation into the agent\'s context, as an MCP server or as CLI plus skills. Works without a key; a free API key gives higher rate limits.' },
      { need: 'Microsoft Learn and Azure docs in real time', slug: 'microsoft-learn-mcp', why: 'Official Microsoft Learn MCP Server: remote Streamable HTTP at learn.microsoft.com/api/mcp with trusted Microsoft docs and code samples. Free, no API key (CC-BY-4.0).' },
      { need: 'Docs for any public GitHub project', slug: 'gitmcp', why: 'Free, open-source remote server at gitmcp.io/{owner}/{repo}. Reads the repo\'s llms.txt first and falls back to the README. No key, can be self-hosted.' },
    ],
    faq: [
      { q: 'How do I stop my coding agent from hallucinating APIs?', a: 'Give it a documentation server so it reads current docs instead of relying on training data. Context7 covers popular libraries with version-specific examples; Microsoft Learn MCP covers Microsoft and Azure docs; GitMCP reads the docs of any public GitHub repository you point it at.' },
      { q: 'Context7, Microsoft Learn MCP or GitMCP?', a: 'Context7 is the better default for well-known frameworks and packages, with curated, versioned snippets. Microsoft Learn MCP is the official remote server for Microsoft Learn and Azure documentation. GitMCP is better for a niche or public repo that neither covers, because it works directly from the repository.' },
      { q: 'Are documentation MCP servers free?', a: 'The servers we list are free to start. GitMCP and Microsoft Learn MCP need no account or API key. Context7 works without a key, and its README recommends a free API key for higher rate limits.' },
    ],
  },
  skills: {
    checked: '2026-12-02',
    answer: 'Start with Skills CLI (`npx skills`) to find and install packs, then add Addy Osmani\'s Agent Skills, Matt Pocock\'s Skills or Superpowers for day-to-day engineering workflows. Layer Vercel, Supabase or Stitch packs when you work in those stacks, Hallmark when you need anti-slop design quality in UI work, and scan third-party packs with NVIDIA SkillSpector before installing.',
    picks: [
      { need: 'Find, add and update skills across harnesses', slug: 'skills-cli', why: 'Official CLI for the open agent skills ecosystem (`npx skills add …`). Works with Claude Code, Copilot, Cursor and others; MIT.' },
      { need: 'Spec → build → test → review → ship workflows', slug: 'addyosmani-agent-skills', why: 'Addy Osmani\'s 25 production-grade engineering workflow skills. Install all with `npx skills add addyosmani/agent-skills`, or as a Claude Code plugin (MIT).' },
      { need: 'Small, composable engineering skills', slug: 'mattpocock-skills', why: 'Matt Pocock\'s .agents skills for real engineering work: planning, verification and shipping. Install via npx skills or as a Claude Code / Copilot plugin.' },
      { need: 'A full methodology (brainstorm → TDD → ship)', slug: 'superpowers', why: 'Agentic skills framework covering brainstorming, planning, TDD and subagent-driven development as installable skills.' },
      { need: 'Official Vercel / Next.js agent skills', slug: 'vercel-agent-skills', why: 'Vercel\'s official collection, installable with the skills CLI and used automatically by Vercel Agent when relevant.' },
      { need: 'Supabase-aware agent skills', slug: 'supabase-agent-skills', why: 'Agent Skills for developers using AI agents with Supabase, in the Agent Skills format. MIT.' },
      { need: 'Design and build with Google Stitch', slug: 'stitch-skills', why: 'Google Labs\' Agent Skills and plugins for Stitch, paired with the Stitch MCP server. Install for Claude Code with `npx plugins add google-labs-code/stitch-skills --scope project --target claude-code` (Apache-2.0).' },
      { need: 'Anti-AI-slop design quality', slug: 'hallmark', why: 'Nutlope\'s Hallmark design skill for Claude Code, Cursor and Codex. Install: `npx skills add nutlope/hallmark -g` (MIT).' },
      { need: 'Better planning and verification on DeepSeek models', slug: 'deepseek-stack', why: 'Skills that make DeepSeek models plan, verify and ship like frontier models. Install: `npx skills add aicodeking/deepseek-stack`, or one skill with `--skill ds-verify-loop` (MIT).' },
      { need: 'Portable memory and skills across harnesses', slug: 'agentic-stack', why: 'A portable `.agent/` layer of memory, skills and protocols that works across Claude Code, Cursor, Windsurf, OpenCode and others. Install with Homebrew or a git clone (Apache-2.0).' },
    ],
    faq: [
      { q: 'What are agent skills?', a: 'Agent skills are reusable instruction packs (usually SKILL.md files) that teach a coding agent a workflow, such as planning, verifying fixes or designing UI. Unlike MCP servers, they do not expose tools over a protocol; they shape how the agent works inside Claude Code, Cursor, Copilot and similar harnesses.' },
      { q: 'How do I install agent skills?', a: 'The usual path is Skills CLI: `npx skills add owner/repo`. Some packs also ship as Claude Code or Copilot plugins, or as git clones into a skills folder. Each Stack Registry listing copies the install command from the upstream README.' },
      { q: 'Skills or MCP servers?', a: 'Use skills when you want reusable workflows and prompting patterns. Use MCP servers when the agent needs live tools or data (browser control, search APIs, databases). Many setups combine both: skills for how to work, MCP for what the agent can call.' },
      { q: 'Which skill pack should I start with?', a: 'Install Skills CLI first, then Matt Pocock\'s Skills or Superpowers for general engineering. Add Vercel Agent Skills or Supabase Agent Skills when you work in those products, and Hallmark when UI polish matters.' },
      { q: 'Are third-party agent skills safe to install?', a: 'Treat a skill pack like any dependency: read the SKILL.md files before installing, prefer official or well-maintained repos, and scan unknown packs. NVIDIA SkillSpector is a free scanner (Apache-2.0) that checks agent skills for prompt injection, data exfiltration and supply-chain risks before you install them. Our MCP vetting checklist covers the rest.' },
      { q: 'How do I keep the same skills in Claude Code, Cursor and Copilot?', a: 'Use one tool that installs into several harnesses. Skills CLI adds packs for Claude Code, Copilot, Cursor and others. Microsoft APM (Agent Package Manager) goes further: one apm.yml lists skills, prompts, plugins and MCP servers, and `apm install` configures them across clients. Agentic Stack keeps a portable `.agent/` folder of memory and skills that several harnesses can read.' },
      { q: 'Does GitHub Copilot support agent skills?', a: 'Yes. GitHub added Agent Skills support to Copilot on 2025-12-18. Skills (a folder with a SKILL.md) work in Copilot cloud agent, Copilot code review, Copilot CLI and agent mode in VS Code; project skills go in .github/skills, .claude/skills or .agents/skills, personal skills in ~/.copilot/skills or ~/.agents/skills.' },
    ],
  },
};
