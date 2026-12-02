---
title: "Skills over MCP (SEP-2640): what changes for MCP servers and agent skills"
slug: /guides/skills-over-mcp/
description: "MCP servers can now ship Agent Skills alongside their tools. What SEP-2640 defines, which clients support it, and how to vet a server that serves skills."
status: draft (Vela 2026-11-26) — for Kilo to build; checked 2026-11-26
sources:
  - https://modelcontextprotocol.io/seps/2640-skills-extension (SEP-2640, status Final, created 2026-04-23; fetched 2026-11-26)
  - https://claude.com/resources/articles/skills-over-mcp-tasks-and-more (Anthropic announcement; fetched 2026-11-26)
  - Stack Registry vet guide /guides/vet-an-mcp-server/ and listings nvidia-skillspector, stitch-skills
---

# Skills over MCP (SEP-2640): what changes for MCP servers and agent skills

## Short answer
SEP-2640 lets an MCP server ship **Agent Skills** (a folder with a SKILL.md plus optional references and scripts) next to its tools. Each skill file is exposed as an MCP resource, usually under `skill://<skill-path>/<file>`, and two new methods, `skills/list` and `skills/get`, tell the client which skills the server offers. Claude and Claude Code put it into public beta on 24 Nov 2026. For you this means one install gets you the tools *and* the "how to use them well" playbook, but approving a server now also approves what it tells your agent to do.

## What SEP-2640 actually defines
- **Skills are resources.** No new skill format: the skill must follow the Agent Skills spec (SKILL.md with `name` and `description` frontmatter). SEP-2640 only defines how it travels over MCP.
- **URI convention.** `skill://git-workflow/SKILL.md`, `skill://acme/billing/refunds/SKILL.md`. The last path segment always equals the skill's `name`. Other schemes (e.g. `github://…`) are allowed.
- **Three methods.** `skills/list` (enumerate, may be partial for huge catalogs), `skills/get` (one skill by URI), and optional `resources/directory/read` (browse a skill's supporting files).
- **Progressive disclosure.** The client reads only name + description up front and loads the full instructions when a task needs them, so context stays small.
- **Why it exists.** The SEP names three problems: servers and their companion skills were versioned and installed separately, server `instructions` are too small for long workflows, and several projects had invented incompatible `skill://` schemes.

## Who supports it (as of 2026-11-26)
- **Claude and Claude Code:** public beta since 24 Nov 2026; on by default for Pro, Max and Ultra; Team plans after an admin enables it; Enterprise "coming soon" (Anthropic announcement).
- Early servers named by Anthropic: Shopify, HubSpot, Atlassian; Carta "coming soon".
- Other clients: it is an open MCP extension, so any compatible client can add it. We have not verified support in other clients yet; check your client's changelog.
- Server SDKs: laravel/mcp v1.3.0 (released 2026-11-24) adds support for the MCP Skills extension (PR #410), so Laravel MCP servers can serve skills. Source: https://github.com/laravel/mcp/releases/tag/v1.3.0 (checked 2026-12-01).

## What it means if you pick tools from a registry
| Before | With Skills over MCP |
|---|---|
| Install a server, then hunt for a separate skill pack (if one exists) | The server can carry its own skills; they update with the server |
| Skill packs and servers versioned separately | One version, one install |
| Approving a server = approving what it can **do** | Approving a server = approving what it can do **and what it tells your agent to do** |

Standalone skill packs still make sense: Obsidian's official skills, for example, are plain Agent Skills with no server. And some packs, like [Stitch Skills](/servers/stitch-skills/), still need a separate MCP server.

## Security: what the spec requires from clients
SEP-2640's "Security Implications" section is unusually strict. Clients (hosts) MUST:
1. **Treat skill content as untrusted input.** Connecting a server doesn't make its skills authoritative.
2. **Show origin.** MCP-served skills must be tagged with the server they came from, never presented as if they were your local skills.
3. **No code execution without per-skill approval.** Hooks, frontmatter scripts, or skill instructions that tell the model to run a command must be approval-gated.
4. **Keep reads in their lane.** A skill from server A must not trigger reads against server B without explicit approval naming both.
5. **Stop name hijacking.** A server can't silently shadow a same-named skill from another server or your filesystem; collisions should be surfaced.
6. **Ignore permission grants.** `allowed-tools` in an MCP-served skill must be ignored unless you approved that grant for that skill.

## How to vet a server that ships skills (4 checks)
1. **Read the skills before you enable the server.** List them (`skills/list`) or read the SKILL.md files in the repo. Look for instructions to run shell commands, fetch URLs, or send data elsewhere.
2. **Scan them.** [NVIDIA SkillSpector](/servers/nvidia-skillspector/) scans MCP and Claude Code skills for prompt injection, exfiltration and supply-chain patterns.
3. **Check your client honours the spec.** Does it show which server a skill came from? Does it ask before running code a skill asks for?
4. **Pin the server version.** Skills update with the server, so a remote or unpinned server can change its instructions later. See the full [10-minute vet checklist](/guides/vet-an-mcp-server/).

## FAQ
**What is Skills over MCP?** An MCP extension (SEP-2640) that lets a server serve Agent Skills as MCP resources, so the skill that teaches an agent to use a server ships with the server.

**Do I still need to install skills separately?** Not for servers that ship their own. Standalone skill packs and servers without built-in skills still need separate installs.

**Can an MCP server prompt-inject my agent through a skill?** It can try: skill text is instructions to the model. The spec requires clients to treat it as untrusted, label its origin, and gate code execution behind per-skill approval, so use a client that does and read the skills first.

**Which clients support Skills over MCP?** Claude and Claude Code (public beta since 24 Nov 2026). It's an open extension, so others can add it; we haven't verified other clients yet.

**Can I customize a skill a server ships?** Not in place: a served skill is versioned and updated with the server, so local edits aren't part of the model. If you need different behaviour, keep your own local skill alongside the server's, or pin the server version so its skills don't change under you.

<!-- Build notes for Kilo: FAQPage JSON-LD from the FAQ; link from /guides/vet-an-mcp-server/ step "Agent skills too", footer guides list and llms.txt; "checked 2026-11-26" label. Keep claims as written (each is sourced above). -->
