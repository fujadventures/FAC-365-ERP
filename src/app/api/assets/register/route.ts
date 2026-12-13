import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { hasOrganizationAccess, inDepartment } from '@/lib/access-policy';

const canAccessAssets = (user: { role?: string; dept?: string }) =>
  hasOrganizationAccess(user) || inDepartment(user, 'Assets', 'Asset Management', 'Maintenance', 'Finance', 'Accounting', 'Administration');
import { getDb, upsert, saveDb, queryAll, queryById, tableColumns } from '@/lib/db';
import { IT_ASSET_FIELDS, isItAsset } from '@/lib/it-workflow';
import { rows, num, str, newId, nowIso } from '@/lib/finance-store';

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

function writeHistory(db: Awaited<ReturnType<typeof getDb>>, entry: {
  assetId: string; assetName: string; action: string; user: string; date: string; details: string;
}): void {
  try {
    upsert(db, 'asset_history', {
      id: newId('HST'),
      assetId: entry.assetId,
      assetName: entry.assetName,
      action: entry.action,
      user: entry.user,
      date: entry.date,
      details: entry.details,
    });
  } catch { /* history failure must not block the register save */ }
}

/** Column whitelists matching the server schemas for each companion table.
 *  They are intersected with the live table schema before insert. */
const HISTORY_COLS = ['id', 'assetId', 'assetName', 'action', 'user', 'date', 'details'];
const INSPECTION_COLS = ['id', 'assetId', 'assetName', 'inspector', 'date', 'condition', 'findings', 'action', 'nextInspection', 'status'];
const INVENTORY_COLS = ['id', 'assetId', 'type', 'qty', 'fromLoc', 'toLoc', 'byPerson', 'date', 'notes'];

function copyCols(input: Record<string, unknown>, cols: string[]): Record<string, unknown> | null {
  if (!input || !str(input.id)) return null;
  const out: Record<string, unknown> = {};
  for (const c of cols) if (input[c] !== undefined) out[c] = input[c];
  return out;
}

async function migrateList(
  db: Awaited<ReturnType<typeof getDb>>,
  items: unknown,
  cols: string[],
  table: string,
): Promise<{ saved: number; rejected: number }> {
  const allowed = new Set(tableColumns(db, table));
  let saved = 0, rejected = 0;
  if (!Array.isArray(items)) return { saved, rejected };
  for (const raw of items as Record<string, unknown>[]) {
    const a = copyCols(raw, cols.filter(c => allowed.has(c)));
    if (!a) { rejected++; continue; }
    if (upsert(db, table, a)) saved++; else rejected++;
  }
  return { saved, rejected };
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

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  if (!canAccessAssets(auth.user)) return NextResponse.json({ error: 'Access denied.' }, { status: 403 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const user = String((auth.user as { name?: string; username?: string }).name || auth.username || 'unknown');
  const db = await getDb();
  const action = String(body.action || 'save');
  const now = nowIso();

  /* ── One-click bulk migration from the localStorage register ──────────── */
  if (action === 'migrate') {
    const items = Array.isArray(body.items) ? body.items as Record<string, unknown>[] : [];
    let saved = 0;
    const rejected: { id?: string; reason: string }[] = [];
    const savedHist = await migrateList(db, body.history, HISTORY_COLS, 'asset_history');
    const savedInsp = await migrateList(db, body.inspections, INSPECTION_COLS, 'asset_inspections');
    // Client rows may use the browser field names (from/to/by); map them onto
    // the server schema so both shapes migrate losslessly.
    const rawTx = Array.isArray(body.transactions)
      ? (body.transactions as Record<string, unknown>[]).map(t => ({
          ...t,
          fromLoc: t.fromLoc ?? t.from,
          toLoc: t.toLoc ?? t.to,
          byPerson: t.byPerson ?? t.by,
        }))
      : undefined;
    const savedInv = await migrateList(db, rawTx, INVENTORY_COLS, 'inventory_transactions');
    for (const raw of items) {
      const a = sanitize(db, raw);
      if (!a) { rejected.push({ id: str(raw?.id), reason: 'missing id or name' }); continue; }
      const current = queryById(db, 'assets', String(a.id));
      if (current && isItAsset(current)) for (const field of IT_ASSET_FIELDS) delete a[field];
      if (!upsert(db, 'assets', a)) {
        rejected.push({ id: str(a.id), reason: 'upsert failed' });
        continue;
      }
      saved++;
      writeHistory(db, {
        assetId: str(a.id), assetName: str(a.name),
        action: 'Migrated to server register', user, date: now,
        details: 'Bulk migration from operational (browser) register with fields preserved',
      });
    }
    saveDb();
    const serverTotal = rows<Record<string, unknown>>(db, 'assets').length;
    return NextResponse.json({
      success: rejected.length === 0 && savedHist.rejected === 0 && savedInsp.rejected === 0 && savedInv.rejected === 0,
      saved, serverTotal,
      historySaved: savedHist.saved, inspectionsSaved: savedInsp.saved, inventorySaved: savedInv.saved,
      rejected: rejected.slice(0, 25), rejectedCount: rejected.length,
    });
  }

  /* ── Single save (create or edit) ──────────────────────────────────────── */
  const a = sanitize(db, (body.asset as Record<string, unknown>) || {});
  if (!a) return NextResponse.json({ error: 'id and name are required' }, { status: 400 });

  const id = str(a.id);
  const existing = queryAll(db, 'assets').find(x => str(x.id) === id);
  if (existing) {
    const previous = body.previous as Record<string, unknown> | undefined;
    if (previous && isItAsset(existing)) {
      for (const field of IT_ASSET_FIELDS) {
        if (a[field] === undefined) continue;
        const before = str(previous[field]);
        if (str(a[field]) === before) delete a[field];
        else if (str(existing[field]) !== before) {
          return NextResponse.json({ error: 'IT asset details changed. Reload the register before saving.' }, { status: 409 });
        }
      }
    }
    // Field-level diff for the audit/history trail
    const cols = tableColumns(db, 'assets');
    for (const c of cols) {
      if (a[c] === undefined) continue;
      const before = existing[c] as unknown, after = a[c];
      const b = before === null || before === undefined ? '' : String(before);
      const n = after === null || after === undefined ? '' : String(after);
      if (b !== n) {
        writeHistory(db, { assetId: id, assetName: str(a.name), action: `Field Updated: ${c}`, user, date: now, details: `"${b}" → "${n}"` });
      }
    }
  } else {
    if (!a.status) a.status = 'Active';
    writeHistory(db, { assetId: id, assetName: str(a.name), action: 'Registered', user, date: now, details: 'Asset registered in the central register' });
  }

  if (!upsert(db, 'assets', a)) {
    return NextResponse.json({ error: 'Failed to save asset' }, { status: 500 });
  }
  saveDb();
  return NextResponse.json({ success: true, asset: a });
}

export async function DELETE(req: NextRequest) {
  const auth = await authenticateCsrf(req, ['Super Admin']);
  if (auth instanceof NextResponse) return auth;
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id') || '';
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
  // Controlled retirement, not deletion: mark Retired, keep the record for
  // financial/operational audit history.
  const db = await getDb();
  const existing = queryAll(db, 'assets').find(x => str(x.id) === id);
  if (!existing) return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
  upsert(db, 'assets', { id, status: 'Retired' });
  saveDb();
  return NextResponse.json({ success: true });
}
