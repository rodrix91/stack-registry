---
title: How to vet an MCP server before you install it
proposed_route: /guides/vet-an-mcp-server/
status: ready for Kilo (Vela, updated 2026-11-14) — needs a route + FAQPage JSON-LD; not published
sources: apisec-inc/mcp-audit README (fetched 2026-11-11); NVIDIA SkillSpector listing (src/content/listings/nvidia-skillspector.json, README-verified 2026-11-14); Stack Registry /about "How we verify"; listing data (src/content/listings)
---

## Short answer
Before you add an MCP server to Claude Code, Cursor or another client, check four things: who maintains it, exactly what it can touch (shell, files, network, accounts), where its secrets will live, and whether the code or remote endpoint can change after you approve it. Then scan your own config with a tool such as mcp-audit and only keep servers whose install snippet comes from the maintainer's official README.

## Checklist
1. **Source and maintainer.** Prefer the vendor's official repo or a well-known maintainer. On Stack Registry every listing links its upstream repo, license, star count and last push, refreshed from GitHub.
2. **Install snippet provenance.** Copy the config from the official README, not from a blog or a social post. Our listings copy snippets verbatim and show the date and method of the check (we only say "tested" when we ran it).
3. **Capabilities.** Note whether the server gets shell access, filesystem access or a signed-in browser profile. Those are the highest-risk permissions; mcp-audit flags shell access, filesystem access and unverified sources as risk flags.
4. **Secrets.** Tokens placed in `env` blocks of client configs are readable on disk. mcp-audit's `scan` command looks for exposed API keys, tokens and database passwords across Claude Desktop, Cursor and VS Code configs.
5. **Source code (for in-house or unknown servers).** `mcp-audit source-scan <path>` reads the server's own source and flags the "prompt in, shell out" pattern: an LLM-controlled tool argument passed unsanitised into `child_process.exec`, `subprocess.run(shell=True)`, `os.system` and similar. `--exit-code` lets you block merges on critical findings in CI.
6. **Remote servers can change.** A remote (URL-based) server can change its tools behind the same address after you connect. Prefer maintainers who publish versions or changelogs, and re-check periodically.
7. **Agent skills too.** Skills bundled with or alongside a server are instructions your agent will follow. NVIDIA SkillSpector (Apache-2.0) scans Claude Code, Codex and MCP skills for prompt injection, data exfiltration and supply-chain risks before you install them; it also ships an MCP extra.
8. **Maintenance.** Archived or stale repos are a signal. We mark archived upstreams on the listing (for example, the self-hosted Browserbase server).

## FAQ (for FAQPage JSON-LD)
- **Is it safe to install MCP servers from GitHub?** It depends on the server. Read what it can access, prefer official or widely used maintainers, copy the install snippet from the official README and scan your setup for exposed secrets.
- **How do I check my MCP config for leaked API keys?** Run `mcp-audit scan` (APIsec, MIT). It inventories the MCP servers configured in Claude Desktop, Cursor and VS Code and reports secrets, endpoints and risk flags. A no-install web app is also offered.
- **What is the riskiest MCP permission?** Shell execution, followed by broad filesystem access and access to a signed-in browser. Those let a manipulated prompt reach your machine or accounts.
- **How do I check an agent skill before installing it?** Read its SKILL.md and any scripts it runs, then scan it with a tool such as NVIDIA SkillSpector, which looks for prompt injection, data exfiltration and supply-chain risks.
- **Does Stack Registry test every server?** No. We verify that install snippets match the official README and show the check date and method on each listing; we label something "tested" only when we ran it.

## Internal links
- /servers/mcp-audit/ ; /servers/nvidia-skillspector/ ; /about/ (How we verify) ; /category/browser/ (signed-in browser warning) ; /category/dev-tools/
