import { SITE } from '../config';
// One group for every crawler, including AI search and answer engines (named explicitly so the intent is unambiguous).
// /admin/ and /api/webhooks/ are not content. Everything else, including /llms.txt and /api/listings.json, is open.
const CRAWLERS = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Applebot-Extended', 'Bingbot', 'DuckAssistBot', 'MistralAI-User', 'CCBot'];
export const GET = () => new Response(`User-agent: *\n${CRAWLERS.map((a) => `User-agent: ${a}\n`).join('')}Allow: /\nDisallow: /admin/\nDisallow: /api/webhooks/\n\nSitemap: ${SITE.url}/sitemap-index.xml\n`, { headers: { 'Content-Type': 'text/plain' } });
