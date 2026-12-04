// Plain Markdown and JSON views of one listing, for answer engines and agents (/servers/<slug>.md, /api/listings/<slug>.json).
// Pure and tested in scripts/listing-markdown.test.mjs. Only fields we already publish on the HTML page.

const AUTH = { none: 'No auth', 'api-key': 'API key', token: 'Access token', oauth: 'OAuth', 'optional-key': 'Key optional' };
const KIND = { 'mcp-server': 'MCP server', 'skill-pack': 'Agent skills', framework: 'Framework' };

// Longest run of backticks inside the code decides the fence, so a snippet can never close it early.
const fence = (code) => '`'.repeat(Math.max(3, ...[...String(code).matchAll(/`+/g)].map((m) => m[0].length + 1)));
const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

export function listingJson(l, siteUrl) {
  return {
    slug: l.slug, name: l.name, registry_id: l.rid ?? null, kind: l.kind, category: l.category, auth: l.auth, tags: l.tags,
    description: l.description, repo: `https://github.com/${l.repo}`, path: l.path || null, readme: l.readme, homepage: l.homepage || null,
    owner: l.owner, license: l.license, stars: l.stars, last_commit: l.pushed, archived: !!l.archived,
    verified: l.verified, verification: l.verification, configs: l.configs,
    url: `${siteUrl}/servers/${l.slug}/`, markdown: `${siteUrl}/servers/${l.slug}.md`,
  };
}

export function listingMarkdown(l, siteUrl, categoryName = l.category) {
  const url = `${siteUrl}/servers/${l.slug}/`;
  const lines = [
    `# ${oneLine(l.name)}`, '',
    `> ${oneLine(l.description)}`, '',
    `- Type: ${KIND[l.kind] ?? l.kind}`,
    `- Category: ${oneLine(categoryName)}`,
    `- Auth: ${AUTH[l.auth] ?? l.auth}`,
    `- License: ${l.license === 'NOASSERTION' ? 'not detected by GitHub (see the repository)' : oneLine(l.license)}`,
    `- GitHub stars: ${l.stars} · last commit: ${l.pushed}${l.archived ? ' · archived upstream (read-only)' : ''}`,
    `- Repository: https://github.com/${l.repo}${l.path ? ` (path: ${l.path})` : ''}`,
    `- README: ${l.readme}`,
    ...(l.homepage ? [`- Homepage: ${l.homepage}`] : []),
    `- Stack Registry ID: ${l.rid ?? 'n/a'}`,
    `- Listing page: ${url}`, '',
    '## Verification', '',
    `Checked ${l.verified}. ${oneLine(l.verification)}`, '',
    '## Install', '',
  ];
  if (l.configs?.length) {
    for (const c of l.configs) {
      const f = fence(c.code);
      lines.push(`### ${oneLine(c.client)}`, '', `${f}${c.language || ''}`, c.code, f, '');
    }
    lines.push('Replace placeholder paths and keys with your own. Never paste real secrets into shared configs.', '');
  } else {
    lines.push(`No snippet recorded; follow the maintainer's README: ${l.readme}`, '');
  }
  lines.push('---', `Source: Stack Registry (${siteUrl}/). Data for this listing as JSON: ${siteUrl}/api/listings/${l.slug}.json`, '');
  return lines.join('\n');
}
