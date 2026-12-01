# Best MCP server for database access (2026) — DRAFT (Vela, 2026-11-23)

Status: draft for Kilo to turn into /guides/best-mcp-server-for-databases/ (FAQPage JSON-LD). Facts below come only from our own listing files (src/content/listings/*.json, checked 2026-11-23). Star counts are the values stored in those files, not live.

## Short answer
- **One database you already run on a managed platform?** Use that vendor's official server: Supabase MCP, Neon MCP (Postgres), MongoDB MCP Server, Redis MCP, ClickHouse MCP, Elasticsearch MCP.
- **Several databases from one server?** MCP Toolbox for Databases (googleapis/genai-toolbox) or DBX MCP (if you already use the DBX desktop client).
- **Local analytics files / DuckDB?** MotherDuck / DuckDB MCP (local; MotherDuck cloud key is optional).
- **Safety first:** prefer servers with a read-only mode (ClickHouse MCP runs read-only SQL; DBX has read-only / read-write / full-access modes) and give the agent a read-only database user.

## Comparison
| Server | Best for | Auth | License | Stars (listing) | Last push (listing) |
|---|---|---|---|---|---|
| [Supabase MCP](/servers/supabase-mcp/) | Supabase Postgres projects | token | Apache-2.0 | 2,985 | 2026-10-30 |
| [Neon MCP](/servers/neon-mcp/) | Neon serverless Postgres + Neon Management API | api-key | MIT | 659 | 2026-10-30 |
| [MongoDB MCP Server](/servers/mongodb-mcp-server/) | MongoDB and Atlas clusters | token | Apache-2.0 | 1,153 | 2026-10-30 |
| [Redis MCP](/servers/redis-mcp/) | Managing and searching Redis data | token | MIT | 641 | 2026-10-26 |
| [ClickHouse MCP](/servers/clickhouse-mcp/) | Read-only analytics SQL, optional embedded chDB | token | Apache-2.0 | 899 | 2026-10-27 |
| [Elasticsearch MCP](/servers/elasticsearch-mcp/) | Indices, mappings, searches and ES\|QL | api-key | Apache-2.0 | 728 | 2026-10-28 |
| [MotherDuck / DuckDB MCP](/servers/motherduck-duckdb-mcp/) | DuckDB files, in-memory DBs, MotherDuck cloud | optional key | MIT | 536 | 2026-10-26 |
| [MCP Toolbox for Databases](/servers/mcp-toolbox-for-databases/) | One open-source server for many databases (Google) | token | Apache-2.0 | 16,760 | 2026-10-30 |
| [DBX MCP](/servers/dbx-mcp/) | Connections already configured in the DBX client | none (uses DBX) | Apache-2.0 | 31,210 | 2026-11-23 |
| [Heroku MCP](/servers/heroku-mcp/) (cloud) | Heroku Postgres alongside apps/dynos/add-ons | via Heroku CLI | Apache-2.0 | 82 | — |

Kilo: render the table from listing data at build time so stars/dates stay fresh; drop the hardcoded numbers above.

## How to choose (3 questions)
1. **Where does the data live?** Managed platform → its official server. Mixed fleet → Toolbox or DBX.
2. **Does the agent need to write?** If not, use a read-only mode or a read-only DB role. Never hand an agent production admin credentials.
3. **Local or remote?** DuckDB/MotherDuck and DBX run against local setups; vendor servers use a token or API key.

## FAQ (for FAQPage JSON-LD)
- **What is the best MCP server for Postgres?** If your Postgres is on Supabase or Neon, use their official servers (Supabase MCP, Neon MCP). For Postgres among other databases, MCP Toolbox for Databases or DBX MCP cover several engines from one server.
- **Can an MCP server change or delete my data?** Yes, if its credentials allow it. Use read-only modes (ClickHouse MCP is read-only by design; DBX offers read-only mode) and a least-privilege database user.
- **Is there one MCP server for all my databases?** MCP Toolbox for Databases (open source, Google) and DBX MCP (100+ databases through the DBX client) are the two multi-database options in our directory.
- **How do I check a database MCP server is safe?** See our guide [How to vet an MCP server](/guides/vet-an-mcp-server/).

## Internal links
/category/database/, /guides/vet-an-mcp-server/, each /servers/<slug>/ above.
