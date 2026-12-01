// Single source of truth for business settings. Search "TODO(rodrigo)" for items needing a decision.
export const SITE = {
  name: 'Stack Registry',
  url: 'https://stack-registry-2u7.pages.dev', // free Cloudflare Pages URL; TODO(rodrigo): swap when a domain is bought
  tagline: 'The verified directory of MCP servers, agent skills and starter stacks.',
  description: 'Find MCP servers, agent skills and starter stacks for Cursor, Claude Code and other AI coding agents — with install configs copied from official docs and a visible verification date on every listing.',
  email: 'rodrixlabs+support@mail.grokbot.com', // public support inbox (agent inbox alias). Empty => contact/checkout/newsletter show honest 'opening soon' states
  x: '', // TODO(rodrigo): X handle for the brand
  locale: 'en',
};
export const LEGAL = {
  draft: true, // TODO(rodrigo): set false after reviewing /terms/, /privacy/, /refunds/
  // TODO(rodrigo) [CONFIRM]: exact legal seller name. No company registration or tax ID is published because none was provided.
  seller: 'Rodrigo Pantoja Navajas (Stack Registry)',
  country: 'Bolivia', // TODO(rodrigo) [CONFIRM]: country of residence / governing law
  updated: '2026-11-30',
};
export const CHECKOUT = {
  // Primary checkout: Whop (business 'Stack Registry', biz_lDFrvEaNjWT4JW).
  fastTrack: 'https://whop.com/checkout/plan_cNb8ZAzXZU4yT',      // $59 one-time fast-track review
  featured: 'https://whop.com/checkout/plan_MGSwS0lLOUZYn',       // $149 / month featured slot (subscription)
  sponsorship: 'https://whop.com/checkout/plan_fdADqIsvT9qmj',    // $99 / week newsletter + homepage sponsor
};
export const CHECKOUT_GUMROAD = {
  // Secondary mirror checkout: Gumroad (Rodrix Lab). Whop stays primary.
  fastTrack: 'https://rodrix91.gumroad.com/l/goykz',    // $59 one-time fast-track review
  featured: 'https://rodrix91.gumroad.com/l/vrwyhr',    // $149 featured slot
  sponsorship: 'https://rodrix91.gumroad.com/l/oizzdi', // $99 sponsor, one-time (1 week)
};
export const NEWSLETTER = {
  // Hosted Substack subscribe page (plain link; no embed/script).
  subscribeUrl: 'https://stackregistry.substack.com/subscribe',
  // TODO(rodrigo): provider form action (e.g. Substack/Buttondown/Kit embed URL). Empty => mailto fallback.
  action: '',
  method: 'post',
  emailField: 'email',
};
export const SUBMIT = {
  // TODO(rodrigo): form endpoint (Formspree, Cloudflare Worker, n8n webhook). Empty => mailto fallback.
  action: '',
};
export const ANALYTICS = {
  // TODO(rodrigo): privacy-friendly analytics, e.g. { src: 'https://plausible.io/js/script.js', domain: 'stack-registry-2u7.pages.dev' }
  src: '',
  domain: '',
};
export const SPONSOR = {
  // Current homepage sponsor. Leave null to show the "your tool here" slot. Never fake this.
  active: null as null | { name: string; url: string; blurb: string },
};
export const FEATURED_SLUGS: string[] = []; // paid featured listings (slugs). Empty => editor's picks shown, labelled as such.
export const EDITORS_PICKS = ['playwright-mcp', 'context7', 'github-mcp-server', 'supabase-mcp', 'chrome-devtools-mcp', 'serena'];
export const PRICING = [
  { id: 'fastTrack', name: 'Fast-track review', price: '$59', cadence: 'one-time', blurb: 'Your listing reviewed and published within 72 hours instead of the free queue.', features: ['Review within 72h', 'Config snippets checked against your docs', 'Listed in the next newsletter "New" section', 'One revision round'] },
  { id: 'featured', name: 'Featured listing', price: '$149', cadence: '/ month', blurb: 'Top placement in your category and the homepage featured rail.', features: ['Homepage featured rail', 'Pinned in your category', '"Featured" badge (always labelled)', 'Monthly click report', 'Cancel anytime'], highlight: true },
  { id: 'sponsorship', name: 'Weekly sponsor', price: '$99', cadence: '/ week', blurb: 'One exclusive sponsor per week across the newsletter and homepage.', features: ['Exclusive: one sponsor per week', 'Newsletter top slot', 'Homepage sponsor card', 'Clearly marked as sponsored'] },
] as const;
export const CLIENTS = ['Cursor', 'Claude Code', 'Claude Desktop', 'VS Code', 'Windsurf', 'Grok Bot'];
