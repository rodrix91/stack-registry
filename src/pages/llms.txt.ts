import { listings } from '../lib';
import { NEWSLETTER, SITE } from '../config';
import { CATEGORIES } from '../data/taxonomy';
export async function GET() {
  const l = await listings();
  const body = `# ${SITE.name}\n\n> ${SITE.description}\n\nInstall snippets are copied verbatim from official READMEs; each listing states its verification date and method.\n\nAn MCP (Model Context Protocol) server exposes tools, data or prompts to AI agents such as Cursor, Claude Code and Claude Desktop. Stack Registry lists ${l.length} of them, grouped by category, with GitHub stars, last commit, auth type and license per entry. Paid placements are always labelled.\n\n## Key pages\n- [Directory](${SITE.url}/directory/): all ${l.length} listings\n- [Starter stacks](${SITE.url}/stacks/)\n- [For makers / pricing](${SITE.url}/makers/)\n- [Newsletter](${SITE.url}/newsletter/): The Weekly Index; back issues and subscribe\n- [How to vet an MCP server](${SITE.url}/guides/vet-an-mcp-server/): a 10-minute checklist before you install a server or skill\n- [Subscribe](${NEWSLETTER.subscribeUrl})\n- [JSON API](${SITE.url}/api/listings.json)\n- [Full text](${SITE.url}/llms-full.txt)\n\n## Categories\n${Object.entries(CATEGORIES).map(([k, v]) => `- [${v.name}](${SITE.url}/category/${k}/): ${v.blurb}`).join('\n')}\n\n## Listings\n${l.map(x => `- [${x.name}](${SITE.url}/servers/${x.slug}/): ${x.description}`).join('\n')}\n`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
