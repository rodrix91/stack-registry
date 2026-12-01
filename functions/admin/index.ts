// GET /admin/ — dashboard with real D1 numbers (zeros when there is no data yet). Mutations are CSRF-protected POST forms.
import type { Ctx } from '../_lib/types.ts';
import { html, escapeHtml as e } from '../_lib/http.ts';
import { SUBMISSION_STATUSES } from './submissions/[id].ts';
import { FULFILLMENT_STATES } from './orders/[id].ts';

export async function onRequestGet({ env, data }: Ctx): Promise<Response> {
  const db = env.DB;
  const one = async (sql: string) => Number((await db.prepare(sql).first<{ n: number }>())?.n ?? 0);
  const [subsNew, subsAll, orders, customers] = await Promise.all([
    one("SELECT COUNT(*) AS n FROM submissions WHERE status = 'new'"), one('SELECT COUNT(*) AS n FROM submissions'),
    one('SELECT COUNT(*) AS n FROM orders'), one('SELECT COUNT(*) AS n FROM customers'),
  ]);
  const revenue = (await db.prepare("SELECT currency, SUM(amount_cents) AS cents FROM orders WHERE status IN ('paid','active') GROUP BY currency").all<{ currency: string; cents: number }>()).results ?? [];
  const recentSubs = (await db.prepare('SELECT id, tool_name, repo_url, category, status, created_at FROM submissions ORDER BY id DESC LIMIT 20').all<Record<string, unknown>>()).results ?? [];
  const recentOrders = (await db.prepare('SELECT o.id, o.provider, o.product, o.amount_cents, o.currency, o.status, o.fulfillment, o.created_at, c.email FROM orders o LEFT JOIN customers c ON c.id = o.customer_id ORDER BY o.id DESC LIMIT 20').all<Record<string, unknown>>()).results ?? [];
  const recentAudit = (await db.prepare('SELECT at, actor, action, subject FROM audit_log ORDER BY id DESC LIMIT 25').all<Record<string, unknown>>()).results ?? [];
  const csrf = e(data.csrf);
  const picker = (action: string, field: string, options: readonly string[], current: unknown) => `<form method="post" action="${action}" class="inline"><input type="hidden" name="_csrf" value="${csrf}"><label class="sr" for="${e(action)}">${e(field)}</label><select id="${e(action)}" name="${field}">${options.map((o) => `<option${o === current ? ' selected' : ''}>${o}</option>`).join('')}</select> <button>Save</button></form>`;
  for (const r of recentSubs) r.status = { html: picker(`/admin/submissions/${Number(r.id)}`, 'status', SUBMISSION_STATUSES, r.status) };
  for (const r of recentOrders) r.fulfillment = { html: picker(`/admin/orders/${Number(r.id)}`, 'fulfillment', FULFILLMENT_STATES, r.fulfillment) };
  const rev = revenue.length ? revenue.map((r) => `${(Number(r.cents) / 100).toFixed(2)} ${e(r.currency)}`).join(' · ') : '0.00 USD';
  const table = (cols: string[], rows: Record<string, unknown>[]) => rows.length
    ? `<table><thead><tr>${cols.map((c) => `<th>${e(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td>${(r[c] as { html?: string })?.html ?? e(c === 'amount_cents' ? (Number(r[c]) / 100).toFixed(2) : r[c])}</td>`).join('')}</tr>`).join('')}</tbody></table>`
    : '<p class="muted">None yet.</p>';
  return html(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Admin · Stack Registry</title>
<style>body{font:15px/1.5 system-ui,sans-serif;margin:0;background:#eef0f6;color:#0d1238}header{background:#0d1238;color:#fff;padding:14px 24px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px}header a{color:#d9dcff}main{max-width:1100px;margin:0 auto;padding:24px}.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}.kpi{background:#fff;border:1.5px solid #0d1238;border-radius:4px;padding:14px}.kpi b{display:block;font-size:1.8rem}table{width:100%;border-collapse:collapse;background:#fff;margin:8px 0 24px;font-size:.9rem}th,td{text-align:left;padding:8px;border-bottom:1px solid #c9cde0;overflow-wrap:anywhere}.muted{color:#3d4470}.inline{display:flex;gap:6px;margin:0}.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}button{font:inherit;cursor:pointer}header form{display:inline}header button{background:none;border:0;color:#d9dcff;text-decoration:underline;padding:0}@media (prefers-color-scheme:dark){body{background:#0b0f24;color:#e8eaff}.kpi,table{background:#141a38;border-color:#4f5794}th,td{border-color:#2a3160}.muted{color:#c6cae9}}</style>
<header><strong>Stack Registry · Admin</strong><span>Signed in as ${e(data.admin?.login)} (GitHub id ${e(data.admin?.id)}) · <a href="/admin/export/orders.csv">Export orders (CSV)</a> · <a href="/admin/export/submissions.csv">Export submissions (CSV)</a> · <form method="post" action="/admin/auth/logout"><input type="hidden" name="_csrf" value="${csrf}"><button>Sign out</button></form></span></header>
<main><section class="kpis">
<div class="kpi">New submissions<b>${subsNew}</b></div><div class="kpi">All submissions<b>${subsAll}</b></div>
<div class="kpi">Orders<b>${orders}</b></div><div class="kpi">Customers<b>${customers}</b></div><div class="kpi">Revenue recorded<b>${rev}</b></div>
</section>
<h2 id="orders">Recent orders</h2>${table(['id', 'provider', 'product', 'amount_cents', 'currency', 'status', 'fulfillment', 'email', 'created_at'], recentOrders)}
<h2 id="submissions">Recent submissions</h2>${table(['id', 'tool_name', 'repo_url', 'category', 'status', 'created_at'], recentSubs)}
<h2 id="audit">Audit log (latest 25)</h2>${table(['at', 'actor', 'action', 'subject'], recentAudit)}
<p class="muted">Revenue counts only orders received through signed webhooks. Whop and Gumroad dashboards remain the financial source of truth.</p></main></html>`);
}
