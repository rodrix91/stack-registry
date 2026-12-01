// GET /admin/ — dashboard with real D1 numbers (zeros when there is no data yet). Read-only.
import type { Ctx } from '../_lib/types.ts';
import { html, escapeHtml as e } from '../_lib/http.ts';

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
  const rev = revenue.length ? revenue.map((r) => `${(Number(r.cents) / 100).toFixed(2)} ${e(r.currency)}`).join(' · ') : '0.00 USD';
  const table = (cols: string[], rows: Record<string, unknown>[]) => rows.length
    ? `<table><thead><tr>${cols.map((c) => `<th>${e(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td>${e(c === 'amount_cents' ? (Number(r[c]) / 100).toFixed(2) : r[c])}</td>`).join('')}</tr>`).join('')}</tbody></table>`
    : '<p class="muted">None yet.</p>';
  return html(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Admin · Stack Registry</title>
<style>body{font:15px/1.5 system-ui,sans-serif;margin:0;background:#eef0f6;color:#0d1238}header{background:#0d1238;color:#fff;padding:14px 24px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px}header a{color:#d9dcff}main{max-width:1100px;margin:0 auto;padding:24px}.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}.kpi{background:#fff;border:1.5px solid #0d1238;border-radius:4px;padding:14px}.kpi b{display:block;font-size:1.8rem}table{width:100%;border-collapse:collapse;background:#fff;margin:8px 0 24px;font-size:.9rem}th,td{text-align:left;padding:8px;border-bottom:1px solid #c9cde0;overflow-wrap:anywhere}.muted{color:#3d4470}@media (prefers-color-scheme:dark){body{background:#0b0f24;color:#e8eaff}.kpi,table{background:#141a38;border-color:#4f5794}th,td{border-color:#2a3160}.muted{color:#c6cae9}}</style>
<header><strong>Stack Registry · Admin</strong><span>Signed in as ${e(data.admin)} · <a href="/admin/export/orders.csv">Export orders (CSV)</a> · <a href="/admin/export/submissions.csv">Export submissions (CSV)</a> · <a href="/admin/auth/logout">Sign out</a></span></header>
<main><section class="kpis">
<div class="kpi">New submissions<b>${subsNew}</b></div><div class="kpi">All submissions<b>${subsAll}</b></div>
<div class="kpi">Orders<b>${orders}</b></div><div class="kpi">Customers<b>${customers}</b></div><div class="kpi">Revenue recorded<b>${rev}</b></div>
</section>
<h2>Recent orders</h2>${table(['id', 'provider', 'product', 'amount_cents', 'currency', 'status', 'fulfillment', 'email', 'created_at'], recentOrders)}
<h2>Recent submissions</h2>${table(['id', 'tool_name', 'repo_url', 'category', 'status', 'created_at'], recentSubs)}
<p class="muted">Revenue counts only orders received through signed webhooks. Whop and Gumroad dashboards remain the financial source of truth.</p></main></html>`);
}
