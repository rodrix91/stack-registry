// GET /admin/export/orders.csv | submissions.csv — CSV export (formula-injection safe).
import type { Ctx } from '../../_lib/types.ts';
import { csvCell } from '../../_lib/http.ts';
import { audit } from '../../_lib/audit.ts';

const QUERIES: Record<string, { sql: string; cols: string[] }> = {
  'orders.csv': { sql: 'SELECT o.id, o.provider, o.provider_ref, o.product, o.amount_cents, o.currency, o.status, o.fulfillment, c.email, o.tool_ref, o.created_at FROM orders o LEFT JOIN customers c ON c.id = o.customer_id ORDER BY o.id', cols: ['id', 'provider', 'provider_ref', 'product', 'amount_cents', 'currency', 'status', 'fulfillment', 'email', 'tool_ref', 'created_at'] },
  'submissions.csv': { sql: 'SELECT id, tool_name, repo_url, category, description, email, is_maintainer, status, created_at FROM submissions ORDER BY id', cols: ['id', 'tool_name', 'repo_url', 'category', 'description', 'email', 'is_maintainer', 'status', 'created_at'] },
};

export async function onRequestGet({ env, params, data }: Ctx<{ name: string }>): Promise<Response> {
  const q = QUERIES[params.name];
  if (!q) return new Response('Not found', { status: 404 });
  const rows = (await env.DB.prepare(q.sql).all<Record<string, unknown>>()).results ?? [];
  await audit(env.DB, `github:${data.admin?.login ?? 'unknown'}`, 'admin.export', params.name, { rows: rows.length });
  const body = [q.cols.join(','), ...rows.map((r) => q.cols.map((c) => csvCell(r[c])).join(','))].join('\r\n') + '\r\n';
  return new Response(body, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${params.name}"`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
}
