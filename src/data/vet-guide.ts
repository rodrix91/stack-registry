// Evergreen answer page: how to vet an MCP server (Vela draft 2026-11-14, published 2026-11-15).
// Distinct H1/title: a page already ranks for "How to vet an MCP server before you install it" (Vela, 2026-11-15).
// Claims grounded in: apisec-inc/mcp-audit README (fetched 2026-11-15), NVIDIA/SkillSpector README (fetched 2026-11-15),
// Stack Registry listings (mcp-audit, nvidia-skillspector, alpaca-mcp-server, browserbase-mcp) and /about "How we verify".
// Do not invent runtime tests; we did not run these tools.
// Skills-over-MCP line (Vela 2026-11-26): modelcontextprotocol.io/seps/2640-skills-extension Security Implications + claude.com/resources/articles/skills-over-mcp-tasks-and-more (fetched 2026-11-26).
// Security-advisory step (Vela 2026-11-20): GHSA data from GitHub repo advisories API, modelcontextprotocol/servers (checked 2026-11-18, 2026-11-30) and modelcontextprotocol/python-sdk (checked 2026-11-20).

export type Rich = string | { href: string; label: string };

export interface VetStep {
  title: string;
  parts: Rich[];
}

export interface VetFaq {
  q: string;
  a: string;
}

export const VET_GUIDE = {
  title: 'How to vet an MCP server: a 10-minute checklist',
  description:
    'Before you add an MCP server to Claude Code, Cursor or another client, check who maintains it, what it can touch, where secrets will live, and whether the code or endpoint can change after you approve it.',
  route: '/guides/vet-an-mcp-server/',
  checked: '2026-11-26',
  answer:
    'Before you add an MCP server to Claude Code, Cursor or another client, check four things: who maintains it, exactly what it can touch (shell, files, network, accounts or money), where its secrets will live, and whether the code or remote endpoint can change after you approve it. Then scan your own config with a tool such as mcp-audit, and only keep servers whose install snippet comes from the maintainer’s official README.',
  steps: [
    {
      title: 'Source and maintainer',
      parts: [
        'Prefer the vendor’s official repository or a well-known maintainer. A fork with a similar name is a warning sign. On Stack Registry every listing links its upstream repo, license, star count and last push, refreshed from GitHub. Start in the ',
        { href: '/directory/', label: 'directory' },
        ' or the ',
        { href: '/category/dev-tools/', label: 'dev-tools category' },
        '.',
      ],
    },
    {
      title: 'Install snippet provenance',
      parts: [
        'Copy the config from the official README, not from a blog or a social post. Our listings copy snippets verbatim and show the date and method of the check. We only say “tested” when we actually ran the tool. See ',
        { href: '/about/', label: 'How we verify' },
        '.',
      ],
    },
    {
      title: 'Auth and secrets',
      parts: [
        'Each listing shows an auth line (none / API key / OAuth). Read what that key or scope can do. Tokens placed in env blocks of client configs are readable on disk. ',
        { href: '/servers/mcp-audit/', label: 'mcp-audit' },
        '’s scan command (APIsec, MIT) looks for exposed API keys, tokens and database passwords in Claude Desktop, Cursor, VS Code, Windsurf and Zed configs, and also reports connected endpoints and risk flags. A no-install web app is offered on the project site.',
      ],
    },
    {
      title: 'Capabilities',
      parts: [
        'Note whether the server gets shell access, filesystem access, a signed-in browser profile, network access, or the ability to move money. Those are the highest-risk permissions. Start read-only when the README offers it. For example, ',
        { href: '/servers/alpaca-mcp-server/', label: 'Alpaca MCP Server' },
        ' can place real trades, so start with a paper trading account. mcp-audit flags shell access, filesystem access and unverified sources as risk flags. Tools that attach to your own Chrome profile can see signed-in sites — see the ',
        { href: '/category/browser/', label: 'browser category' },
        '.',
      ],
    },
    {
      title: 'Source code, for in-house or unknown servers',
      parts: [
        'mcp-audit source-scan <path> reads the server’s own source and flags the “prompt in, shell out” pattern: an LLM-controlled tool argument passed unsanitised into child_process.exec, subprocess.run(shell=True), os.system and similar. --exit-code lets you block merges on critical findings in CI. The scanner only opens files that look like MCP server source. A clean scan is not a guarantee of zero risk: the project’s README is explicit that it provides visibility, not certainty.',
      ],
    },
    {
      title: 'Remote servers can change',
      parts: [
        'A remote (URL-based) server can change its tools behind the same address after you connect. Prefer maintainers who publish versions or changelogs, and re-check periodically.',
      ],
    },
    {
      title: 'Agent skills too',
      parts: [
        'Skills bundled with or alongside a server are instructions your agent will follow. Read the SKILL.md and any scripts it runs. ',
        { href: '/servers/nvidia-skillspector/', label: 'NVIDIA SkillSpector' },
        ' (Apache-2.0) scans Claude Code, Codex and MCP skills for prompt injection, data exfiltration, supply-chain risks and related patterns before you install them; it also ships an MCP extra so you can run it from a client. Browse other packs in the ',
        { href: '/category/skills/', label: 'skills category' },
        '. Servers can now ship skills too (SEP-2640, Skills over MCP; public beta in Claude and Claude Code since 2026-11-24), so approving a server also approves what it tells your agent to do. Treat server-served skills as untrusted input: the spec requires clients to show which server a skill came from, ask before running any code a skill requests, and ignore allowed-tools grants from MCP-served skills. Check your client does this, and read the server’s skills before you enable it. Full explainer: ',
        { href: '/guides/skills-over-mcp/', label: 'Skills over MCP' },
        '.',
      ],
    },
    {
      title: 'Published security advisories',
      parts: [
        'Check the repository’s Security tab (GitHub security advisories) and pin a version at or above the latest fix. Official servers get advisories too: on 2026-11-18 and again on 2026-11-27 the MCP project published advisories for the reference ',
        { href: '/servers/git/', label: 'Git server' },
        ' (six on 11-18, six more on 11-27), fixed in mcp-server-git 2026.11.27; the 11-27 batch also covered the Fetch server (mcp-server-fetch 2026.11.27) and the Memory server (@modelcontextprotocol/server-memory 2.2.2) (',
        { href: 'https://github.com/modelcontextprotocol/servers/security/advisories/GHSA-pm7p-vphh-2cg7', label: 'GHSA-pm7p-vphh-2cg7' },
        ' and others). If you build your own server or client on the ',
        { href: '/servers/mcp-python-sdk/', label: 'MCP Python SDK' },
        ', note that mcp 1.30.0 and 2.2.0 fix several advisories, including a high-severity one where the OAuth client could send credentials to an authorization server chosen by the MCP server (',
        { href: 'https://github.com/modelcontextprotocol/python-sdk/security/advisories/GHSA-qx49-fqc8-xw99', label: 'GHSA-qx49-fqc8-xw99' },
        ').',
      ],
    },
    {
      title: 'Maintenance',
      parts: [
        'Look at the last push and at open security issues. Archived or stale repositories are a signal. We mark archived upstreams on the listing — for example, the self-hosted ',
        { href: '/servers/browserbase-mcp/', label: 'Browserbase MCP' },
        ' server.',
      ],
    },
  ] satisfies VetStep[],
  faq: [
    {
      q: 'Is it safe to install MCP servers from GitHub?',
      a: 'It depends on the server. Read what it can access, prefer official or widely used maintainers, copy the install snippet from the official README and scan your setup for exposed secrets.',
    },
    {
      q: 'How do I check my MCP config for leaked API keys?',
      a: 'Run mcp-audit scan (APIsec, MIT). It inventories the MCP servers configured in Claude Desktop, Cursor, VS Code, Windsurf and Zed and reports secrets, endpoints and risk flags. A no-install web app is also offered.',
    },
    {
      q: 'What is the riskiest MCP permission?',
      a: 'Shell execution, followed by broad filesystem access, access to a signed-in browser, and anything that can move money. Those let a manipulated prompt reach your machine, accounts or funds.',
    },
    {
      q: 'How do I check an agent skill before installing it?',
      a: 'Read its SKILL.md and any scripts it runs, then scan it with a tool such as NVIDIA SkillSpector, which looks for prompt injection, data exfiltration, supply-chain risks and related patterns.',
    },
    {
      q: 'Do official MCP servers have security vulnerabilities?',
      a: 'Sometimes, yes. In November 2026 the reference Git server received twelve advisories in two batches (latest fix: mcp-server-git 2026.11.27), and the Fetch and Memory servers received one each (mcp-server-fetch 2026.11.27, server-memory 2.2.2). Check the repository’s security advisories and keep servers and SDKs on the latest patched version.',
    },
    {
      q: 'Does Stack Registry test every server?',
      a: 'No. We verify that install snippets match the official README and show the check date and method on each listing; we label something “tested” only when we ran it.',
    },
  ] satisfies VetFaq[],
} as const;

export function plainText(parts: readonly Rich[]): string {
  return parts.map((part) => (typeof part === 'string' ? part : part.label)).join('');
}
