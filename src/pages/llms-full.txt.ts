import { listings } from '../lib';
import { SITE } from '../config';
export async function GET() {
  const l = await listings();
  const body = `# ${SITE.name} — full listing data\n\n${l.map(x => `## ${x.name}\nURL: ${SITE.url}/servers/${x.slug}/\nRepo: https://github.com/${x.repo}\nCategory: ${x.category} | Auth: ${x.auth} | License: ${x.license} | Stars: ${x.stars} | Last commit: ${x.pushed}\n${x.description}\nVerification: ${x.verification}\n${x.configs.map(c => `\n${c.client}:\n\`\`\`${c.language}\n${c.code}\n\`\`\``).join('\n')}\n`).join('\n')}`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
