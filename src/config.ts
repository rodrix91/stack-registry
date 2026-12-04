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
  // Pages Function on the business-layer branch (D1-backed). Empty => mailto fallback to SITE.email.
  action: '/api/submit',
};
export const ANALYTICS = {
  // Cloudflare Web Analytics (free, cookieless). The beacon token is public by design (it ships in every page).
  // Enabled 2026-12-03 with Rodrigo's approval (t62u). CSP allows static.cloudflareinsights.com + cloudflareinsights.com.
  cfBeaconToken: 'fb8021e26ebf43a886f350a7b4715719',
  // Optional alternative provider (e.g. Plausible). Leave empty.
  src: '',
  domain: '',
};
export const SPONSOR = {
  // Current homepage sponsor. Leave null to show the "your tool here" slot. Never fake this.
  active: null as null | { name: string; url: string; blurb: string },
};
// Paid placements. Both lists are edited by hand on purchase and removed when the paid period ends
// (start/end dates logged in kurion/pipeline.md). Every paid entry renders with a visible "Featured" stamp.
export const FEATURED_SLUGS: string[] = []; // homepage rail: $149/mo Featured listing + $29 Founding featured (30 days). Shown before editor's picks.
export const CATEGORY_PINS: string[] = []; // pinned at the top of their category page: $149/mo Featured listing only.
export const EDITORS_PICKS = ['playwright-mcp', 'context7', 'github-mcp-server', 'supabase-mcp', 'chrome-devtools-mcp', 'serena'];
export const PRICING = [
  { id: 'fastTrack', name: 'Fast-track review', price: '$59', cadence: 'one-time', blurb: 'Your listing reviewed and published within 72 hours instead of the free queue.', features: ['Review within 72h', 'Config snippets checked against your docs', 'Listed in the next newsletter "New" section', 'One revision round'] },
  { id: 'featured', name: 'Featured listing', price: '$149', cadence: '/ month', blurb: 'Top placement in your category and the homepage featured rail.', features: ['Homepage featured rail', 'Pinned at the top of your category page', '"Featured" stamp (always labelled)', 'Monthly page-view count for your listing page (Cloudflare Web Analytics, aggregate)', 'Cancel anytime'], highlight: true },
  { id: 'sponsorship', name: 'Weekly sponsor', price: '$99', cadence: '/ week', blurb: 'One exclusive sponsor per week across the newsletter and homepage.', features: ['Exclusive: one sponsor per week', 'Newsletter top slot', 'Homepage sponsor card', 'Clearly marked as sponsored'] },
] as const;
export const CLIENTS = ['Cursor', 'Claude Code', 'Claude Desktop', 'VS Code', 'Windsurf', 'Grok Bot'];
// $29 one-time "Founding featured" offer (approved by Rodrigo 2026-12-03, t62u). Spec: kurion/drafts/09-founding-featured-29.md. Sold on Whop (Gumroad was not available).
// The /makers/ block stays hidden until `checkout` holds a real, tested checkout URL. Never ship a dead button.
export const FOUNDING = {
  checkout: 'https://whop.com/checkout/plan_nSbXaIznextNN', // Whop: biz_lDFrvEaNjWT4JW / prod_EPaWpyM8dOehz / plan_nSbXaIznextNN (one-time $29, stock 10)
  name: 'Founding featured listing',
  price: '$29',
  cadence: 'one-time · 30 days',
  slots: 10,
  blurb: 'For our first makers: 30 days on the homepage featured rail, clearly labelled, plus a fresh review of your listing. One payment, no subscription.',
  features: [
    '30 days in the homepage "Featured" rail (always labelled as Featured)',
    'Listing re-checked against your docs within 72 hours, with one revision round',
    'README badge for your listing',
    'At the end: the page-view count of your listing page (Cloudflare Web Analytics, aggregate)',
    'No auto-renewal; limited to 10 founding slots',
  ],
};
