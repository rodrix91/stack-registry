export const CATEGORIES: Record<string, { name: string; blurb: string }> = {
  'dev-tools': { name: 'Developer tools', blurb: 'Git, GitHub, sandboxes and code intelligence for coding agents.' },
  browser: { name: 'Browser automation', blurb: 'Let agents drive, test and debug real browsers.' },
  database: { name: 'Databases', blurb: 'Query and manage Postgres, MongoDB, Redis and more.' },
  search: { name: 'Search & research', blurb: 'Web search APIs built for LLMs.' },
  web: { name: 'Web data', blurb: 'Fetch, scrape and crawl pages into clean context.' },
  docs: { name: 'Docs & context', blurb: 'Up-to-date library docs so agents stop hallucinating APIs.' },
  cloud: { name: 'Cloud & infra', blurb: 'AWS, Cloudflare, Kubernetes and Terraform.' },
  observability: { name: 'Observability', blurb: 'Errors, logs, traces and dashboards.' },
  files: { name: 'Files & local', blurb: 'Local files, terminals and document conversion.' },
  memory: { name: 'Memory', blurb: 'Persistent memory and knowledge graphs for agents.' },
  productivity: { name: 'Productivity', blurb: 'Notion, Jira, Confluence and team docs.' },
  communication: { name: 'Communication', blurb: 'Slack and messaging.' },
  design: { name: 'Design & UI', blurb: 'Figma context and UI component generation.' },
  gamedev: { name: 'Game dev', blurb: 'Drive Unity and Blender from your agent.' },
  automation: { name: 'Automation', blurb: 'Workflow tools like n8n.' },
  payments: { name: 'Payments', blurb: 'Billing and payments APIs.' },
  reasoning: { name: 'Reasoning', blurb: 'Structured thinking helpers.' },
  utilities: { name: 'Utilities', blurb: 'Small, sharp helpers.' },
  frameworks: { name: 'Build your own', blurb: 'Frameworks and tools for building MCP servers.' },
  skills: { name: 'Agent skills', blurb: 'Reusable skill packs for agents.' },
};
export const AUTH: Record<string, string> = { none: 'No auth', 'api-key': 'API key', token: 'Access token', oauth: 'OAuth', 'optional-key': 'Key optional' };
export const fmtStars = (n: number) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n));
