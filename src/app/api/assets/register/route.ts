import { NextRequest, NextResponse } from 'next/server';
import { closedWrite } from '@/lib/asset-api';
import { authenticate } from '@/lib/auth';
import { hasOrganizationAccess, inDepartment } from '@/lib/access-policy';

const canAccessAssets = (user: { role?: string; dept?: string }) =>
  hasOrganizationAccess(user) || inDepartment(user, 'Assets', 'Asset Management', 'Maintenance', 'Finance', 'Accounting', 'Administration');
import { getDb, upsert, tableColumns } from '@/lib/db';
import { rows, num, str } from '@/lib/finance-store';

/* ════════════════════════════════════════════════════════════════════════════════
   OPERATIONAL ASSET REGISTER (server-backed)
   Step 2 of unifying the dual registers: the operational/IT/safety register
   moves from browser localStorage to the central SQLite `assets` table so the
   enterprise search, reports, notifications and audit trail see it.
   `migrate` is idempotent (upsert by asset id) and accepts existing client
   records as-is — no field is invented.
════════════════════════════════════════════════════════════════════════════════ */

/* Whitelist resolves against the actual table schema so localStorage rows can
 * never inject columns and schema evolution stays automatic. */
function sanitize(db: Awaited<ReturnType<typeof getDb>>, input: Record<string, unknown>): Record<string, unknown> | null {
  if (!input || typeof input !== 'object') return null;
  if (!str(input.id)) return null; // id is mandatory for idempotent migration
  const allowed = new Set(tableColumns(db, 'assets'));
  const out: Record<string, unknown> = {};
  for (const c of allowed) {
    if (input[c] === undefined) continue;
    const v = input[c];
    // sql.js cannot bind objects/arrays; complex values (e.g. file attachments)
    // travel as JSON text and are re-hydrated by the client.
    out[c] = v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
  }
  out.name = str(out.name) || str(input.name);
  if (!out.name) return null; // never invent records silently
  return out;
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  if (!canAccessAssets(auth.user)) return NextResponse.json({ error: 'Access denied.' }, { status: 403 });

  const db = await getDb();
  const { searchParams } = new URL(req.url);

  /* History trail for one asset (used by detail views and the smoke). */
  if (searchParams.get('include') === 'history') {
    const assetId = searchParams.get('assetId') || '';
    let hist = rows<Record<string, unknown>>(db, 'asset_history');
    if (assetId) hist = hist.filter(h => str(h.assetId) === assetId);
    hist.sort((a, b) => str(b.date).localeCompare(str(a.date)));
    return NextResponse.json({ items: hist, total: hist.length });
  }

  /* Companion tables for unified-register hydration. */
  if (searchParams.get('include') === 'inspections') {
    const hist2 = rows<Record<string, unknown>>(db, 'asset_inspections')
      .sort((a, b) => str(b.date).localeCompare(str(a.date)));
    return NextResponse.json({ items: hist2, total: hist2.length });
  }
  if (searchParams.get('include') === 'transactions') {
    const tx = rows<Record<string, unknown>>(db, 'inventory_transactions')
      .sort((a, b) => str(b.date).localeCompare(str(a.date)));
    return NextResponse.json({ items: tx, total: tx.length });
  }

  let list = rows<Record<string, unknown>>(db, 'assets');
  const q = (searchParams.get('q') || '').trim().toLowerCase();
  if (q) {
    list = list.filter(a =>
      str(a.id).toLowerCase().includes(q) || str(a.name).toLowerCase().includes(q) ||
      str(a.cat).toLowerCase().includes(q) || str(a.dept).toLowerCase().includes(q) ||
      str(a.location).toLowerCase().includes(q));
  }
  for (const [p, col] of [['status', 'status'], ['dept', 'dept'], ['location', 'location'], ['cat', 'cat']] as const) {
    const v = searchParams.get(p);
    if (v) list = list.filter(a => str(a[col]) === v);
  }
  const total = list.length;
  const pageSize = Math.min(Math.max(num(searchParams.get('pageSize')) || 50, 1), 200);
  const page = Math.max(num(searchParams.get('page')) || 1, 1);
  return NextResponse.json({ items: list.slice((page - 1) * pageSize, page * pageSize), total, page, pageSize });
}

export const POST = closedWrite;

export const DELETE = closedWrite;
