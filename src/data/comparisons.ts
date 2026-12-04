// Standalone comparison guides, keyed by listing category. Used for internal links from
// category and listing pages. /category/database/ deliberately does not render its link
// (it is the control page in the FAQ/comparison indexation experiment, see guides.ts).
export const COMPARISONS: Record<string, { href: string; title: string }> = {
  database: { href: '/guides/best-mcp-server-for-databases/', title: 'Best MCP server for database access' },
  search: { href: '/guides/best-mcp-server-for-search/', title: 'Best MCP server for web search & deep research' },
  web: { href: '/guides/best-mcp-server-for-web-scraping/', title: 'Best MCP server for web scraping' },
  cloud: { href: '/guides/best-mcp-server-for-cloud/', title: 'Best MCP server for AWS, Azure, Google Cloud & Kubernetes' },
  frameworks: { href: '/guides/best-framework-to-build-mcp-server/', title: 'Best framework to build an MCP server' },
};
