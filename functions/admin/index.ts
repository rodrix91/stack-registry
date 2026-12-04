// GET /admin/ — dashboard with KV-backed numbers (zeros when there is no data yet). Mutations are CSRF-protected POST forms.
import type { Ctx } from '../_lib/types.ts';
import { html, escapeHtml as e } from '../_lib/http.ts';
import { SUBMISSION_STATUSES } from './submissions/[id].ts';
import { FULFILLMENT_STATES } from './orders/[id].ts';
import { dashboardStats, listAudit, listOrders, listSubmissions } from '../_lib/store.ts';
import { LIMITS, getPlacements } from '../_lib/placements.ts';

export async function onRequestGet({ env, data }: Ctx): Promise<Response> {
  const [stats, recentSubs, recentOrders, recentAudit, placements] = await Promise.all([
    dashboardStats(env.KV), listSubmissions(env.KV, 20), listOrders(env.KV, 20), listAudit(env.KV, 25), getPlacements(env.KV),
  ]);
  const { submissions: subsAll, submissionsNew: subsNew, orders, customers } = stats;
  const revenue = stats.revenue;
  const capNote = stats.complete ? '' : ' Counts cover the most recent 1,000 keys (KV list cap).';
  const csrf = e(data.csrf);

  const picker = (action: string, field: string, options: readonly string[], current: unknown) => `<form method="post" action="${action}" class="inline"><input type="hidden" name="_csrf" value="${csrf}"><label class="sr" for="${e(action)}">${e(field)}</label><select id="${e(action)}" name="${field}">${options.map((o) => `<option${o === current ? ' selected' : ''}>${o}</option>`).join('')}</select> <button>Save</button></form>`;
  const subRows = recentSubs.rows as unknown as Record<string, unknown>[];
  const ordRows = recentOrders.rows as unknown as Record<string, unknown>[];
  for (const r of subRows) r.status = { html: picker(`/admin/submissions/${r.id}`, 'status', SUBMISSION_STATUSES, r.status) };
  for (const r of ordRows) r.fulfillment = { html: picker(`/admin/orders/${r.id}`, 'fulfillment', FULFILLMENT_STATES, r.fulfillment) };
  const rev = revenue.length ? revenue.map((r) => `${(Number(r.cents) / 100).toFixed(2)} ${e(r.currency)}`).join(' · ') : '0.00 USD';
  const table = (cols: string[], rows: Record<string, unknown>[]) => rows.length
    ? `<table><thead><tr>${cols.map((c) => `<th>${e(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td>${(r[c] as { html?: string })?.html ?? e(c === 'amount_cents' ? (Number(r[c]) / 100).toFixed(2) : r[c])}</td>`).join('')}</tr>`).join('')}</tbody></table>`
    : '<p class="muted">None yet.</p>';
  return html(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Admin · Stack Registry</title>
<style>body{font:15px/1.5 system-ui,sans-serif;margin:0;background:#eef0f6;color:#0d1238}header{background:#0d1238;color:#fff;padding:14px 24px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px}header a{color:#d9dcff}main{max-width:1100px;margin:0 auto;padding:24px}.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}.kpi{background:#fff;border:1.5px solid #0d1238;border-radius:4px;padding:14px}.kpi b{display:block;font-size:1.8rem}table{width:100%;border-collapse:collapse;background:#fff;margin:8px 0 24px;font-size:.9rem}th,td{text-align:left;padding:8px;border-bottom:1px solid #c9cde0;overflow-wrap:anywhere}.muted{color:#3d4470}.inline{display:flex;gap:6px;margin:0}.place{display:grid;gap:6px;max-width:720px}.place textarea{font:14px ui-monospace,monospace;padding:6px}.place button{justify-self:start}.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}button{font:inherit;cursor:pointer}header form{display:inline}header button{background:none;border:0;color:#d9dcff;text-decoration:underline;padding:0}@media (prefers-color-scheme:dark){body{background:#0b0f24;color:#e8eaff}.kpi,table{background:#141a38;border-color:#4f5794}th,td{border-color:#2a3160}.muted{color:#c6cae9}}</style>
<header><strong>Stack Registry · Admin</strong><span>Signed in as ${e(data.admin?.login)} (GitHub id ${e(data.admin?.id)}) · <a href="/admin/export/orders.csv">Export orders (CSV)</a> · <a href="/admin/export/submissions.csv">Export submissions (CSV)</a> · <form method="post" action="/admin/auth/logout"><input type="hidden" name="_csrf" value="${csrf}"><button>Sign out</button></form></span></header>
<main><section class="kpis">
<div class="kpi">New submissions<b>${subsNew}</b></div><div class="kpi">All submissions<b>${subsAll}</b></div>
<div class="kpi">Orders<b>${orders}</b></div><div class="kpi">Customers<b>${customers}</b></div><div class="kpi">Revenue recorded<b>${rev}</b></div>
</section>
<h2 id="placements">Paid placements (live, no deploy)</h2>
<form method="post" action="/admin/placements" class="place"><input type="hidden" name="_csrf" value="${csrf}">
<label for="pl-featured">Homepage Featured rail: slugs, in order (max ${LIMITS.featured}; $29 Founding and $149 Featured)</label><textarea id="pl-featured" name="featured" rows="2">${e(placements.featured.join('\n'))}</textarea>
<label for="pl-pins">Category pins: slugs (max ${LIMITS.pins}; $149 Featured only)</label><textarea id="pl-pins" name="pins" rows="2">${e(placements.pins.join('\n'))}</textarea>
<button>Save placements</button></form>
<p class="muted">Last change: ${placements.updated_at ? `${e(placements.updated_at)} by ${e(placements.updated_by)}` : 'never'}. Merged with FEATURED_SLUGS / CATEGORY_PINS in src/config.ts; every placement shows a "Featured" stamp. Pages pick it up within about a minute (cache). Remove a slug when its paid period ends (dates in kurion/pipeline.md).</p>
<h2 id="orders">Recent orders</h2>${table(['id', 'provider', 'product', 'amount_cents', 'currency', 'status', 'fulfillment', 'email', 'created_at'], ordRows)}
<h2 id="submissions">Recent submissions</h2>${table(['id', 'tool_name', 'repo_url', 'category', 'status', 'created_at'], subRows)}
<h2 id="audit">Audit log (latest 25)</h2>${table(['at', 'actor', 'action', 'subject'], recentAudit.rows as unknown as Record<string, unknown>[])}
<p class="muted">Revenue counts only orders received through signed webhooks. Whop and Gumroad dashboards remain the financial source of truth. Storage is Cloudflare Workers KV (free).${capNote}</p></main></html>`);
}
