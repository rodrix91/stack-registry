// GET /admin/export/orders.csv | submissions.csv — CSV export (formula-injection safe). Capped at 1,000 rows (KV list/read budget).
import type { Ctx } from '../../_lib/types.ts';
import { csvCell } from '../../_lib/http.ts';
import { audit } from '../../_lib/audit.ts';
import { listOrders, listSubmissions } from '../../_lib/store.ts';

const COLS: Record<string, string[]> = {
  'orders.csv': ['id', 'provider', 'provider_ref', 'product', 'amount_cents', 'currency', 'status', 'fulfillment', 'email', 'tool_ref', 'created_at'],
  'submissions.csv': ['id', 'tool_name', 'repo_url', 'category', 'description', 'email', 'is_maintainer', 'status', 'created_at'],
};

export async function onRequestGet({ env, params, data }: Ctx<{ name: string }>): Promise<Response> {
  const cols = COLS[params.name];
  if (!cols) return new Response('Not found', { status: 404 });
  const listed = params.name === 'orders.csv' ? await listOrders(env.KV, 1000) : await listSubmissions(env.KV, 1000);
  const rows = listed.rows as unknown as Record<string, unknown>[];
  await audit(env.KV, `github:${data.admin?.login ?? 'unknown'}`, 'admin.export', params.name, { rows: rows.length, complete: listed.complete });
  const body = [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n') + '\r\n';
  return new Response(body, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${params.name}"`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
}
