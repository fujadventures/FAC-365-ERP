import { NextRequest, NextResponse } from 'next/server';
import { getDb, queryAll } from '@/lib/db';
import { num, str } from '@/lib/finance-store';
import { authenticateRequest } from '@/lib/asset-api';

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

/** GET /api/assets/export?format=csv|excel|pdf — the register export. */
export async function GET(req: NextRequest) {
  const guard = await authenticateRequest(req);
  if (guard.error) return guard.error;
  const db = await getDb();
  const format = (new URL(req.url).searchParams.get('format') || 'csv').toLowerCase();
  const assets = queryAll(db, 'assets');
  const headers = ['Asset', 'Tag', 'Category', 'Location', 'Custodian', 'Health', 'Use or meter', 'Next service', 'Status'];
  const rows = assets.map(a => [
    str(a.name), str(a.assetTag) || str(a.id), str(a.cat), str(a.location), str(a.custodian),
    num(a.healthScore), str(a.meterValue) || str(a.usageCount), str(a.nextMaint), str(a.status),
  ]);
  if (format === 'pdf') {
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Assets register</title>
      <style>body{font-family:system-ui;padding:24px;color:#252525}h1{font-size:20px}table{border-collapse:collapse;width:100%;font-size:12px}th,td{border-bottom:1px solid #E9E6DD;padding:6px 8px;text-align:left}th{background:#F6F5F0;text-transform:uppercase;letter-spacing:.03em;font-size:11px}</style>
      </head><body><h1>Assets register</h1><table><thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></body></html>`;
    return new NextResponse(html, {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Disposition': 'inline; filename="assets-register.pdf"' },
    });
  }
  const csv = [headers, ...rows]
    .map(line => line.map(cell => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\r\n');
  return new NextResponse('\ufeff' + csv, {
    headers: {
      'Content-Type': format === 'excel' ? 'application/vnd.ms-excel; charset=utf-8' : 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="assets-register.${format === 'excel' ? 'xls' : 'csv'}"`,
    },
  });
}
