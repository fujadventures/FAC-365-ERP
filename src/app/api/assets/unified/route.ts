import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { hasOrganizationAccess, inDepartment } from '@/lib/access-policy';

const canAccessAssets = (user: { role?: string; dept?: string }) =>
  hasOrganizationAccess(user) || inDepartment(user, 'Assets', 'Asset Management', 'Maintenance', 'Finance', 'Accounting', 'Administration');
import { getDb, upsert, saveDb, queryAll, tableColumns, queryById } from '@/lib/db';
import { rows, num, str, newId, nowIso, today } from '@/lib/finance-store';

/* ════════════════════════════════════════════════════════════════════════════════
   UNIFIED ASSET REGISTER API
   Single authoritative register combining operational + financial asset data.
   Replaces the dual-register pattern (localStorage assets + fixed_assets).
════════════════════════════════════════════════════════════════════════════════ */

interface UnifiedAsset {
  id: string;
  assetTag?: string;
  name: string;
  cat: string;
  subcat?: string;
  category?: string;
  dept?: string;
  departmentId?: string;
  costCenter?: string;
  location?: string;
  status: string;
  condition: string;
  value: number;
  purchaseCost: number;
  purchaseDate: string;
  supplier?: string;
  warranty?: string;
  warrantyEnd?: string;
  assignedTo?: string;
  assignedEmp?: string;
  custodian?: string;
  qty: number;
  unit?: string;
  minStock: number;
  lastMaint?: string;
  nextMaint?: string;
  maintInterval: number;
  notes?: string;
  image?: string;
  qrData?: string;
  usageCount: number;
  lastInspected?: string;
  safetyExpiry?: string;
  safetyCertStatus?: string;
  safetyCert?: string;
  // Financial fields
  depreciationMethod?: 'StraightLine' | 'DecliningBalance';
  usefulLife?: number;
  salvageValue?: number;
  accumulatedDepreciation: number;
  netBookValue: number;
  glAssetAccountId?: string;
  glDepreciationAccountId?: string;
  glAccumDepAccountId?: string;
  disposalDate?: string;
  disposalMethod?: string;
  disposalProceeds?: number;
  // Metadata
  manufacturer?: string;
  model?: string;
  serialNo?: string;
  criticality?: string;
  riskLevel?: string;
  customFields?: Record<string, unknown>;
  companyId?: string;
  projectId?: string;
  leaseEnd?: string;
  contractRef?: string;
  createdAt: string;
  updatedAt: string;
  files?: { name: string; data: string; type: string }[];
  // Computed
  register: 'operational' | 'financial' | 'both';
  isDepreciable: boolean;
}

function toUnifiedAsset(row: Record<string, unknown>, register: 'operational' | 'financial' | 'both'): UnifiedAsset {
  const cost = num(row.purchaseCost || row.value);
  const accum = num(row.accumulatedDepreciation);
  const nbv = register === 'financial' ? num(row.netBookValue) : cost - accum;
  return {
    id: str(row.id),
    assetTag: str(row.assetTag),
    name: str(row.name),
    cat: str(row.cat),
    subcat: str(row.subcat),
    category: str(row.category),
    dept: str(row.dept),
    departmentId: str(row.departmentId),
    costCenter: str(row.costCenter),
    location: str(row.location),
    status: str(row.status) || 'Active',
    condition: str(row.condition) || 'Good',
    value: num(row.value),
    purchaseCost: cost,
    purchaseDate: str(row.purchaseDate),
    supplier: str(row.supplier),
    warranty: str(row.warranty),
    warrantyEnd: str(row.warrantyEnd),
    assignedTo: str(row.assignedTo),
    assignedEmp: str(row.assignedEmp),
    custodian: str(row.custodian),
    qty: num(row.qty),
    unit: str(row.unit),
    minStock: num(row.minStock),
    lastMaint: str(row.lastMaint),
    nextMaint: str(row.nextMaint),
    maintInterval: num(row.maintInterval),
    notes: str(row.notes),
    image: str(row.image),
    qrData: str(row.qrData),
    usageCount: num(row.usageCount),
    lastInspected: str(row.lastInspected),
    safetyExpiry: str(row.safetyExpiry),
    safetyCertStatus: str(row.safetyCertStatus),
    safetyCert: str(row.safetyCert),
    depreciationMethod: str(row.depreciationMethod) as any,
    usefulLife: num(row.usefulLife),
    salvageValue: num(row.salvageValue),
    accumulatedDepreciation: accum,
    netBookValue: nbv,
    glAssetAccountId: str(row.glAssetAccountId),
    glDepreciationAccountId: str(row.glDepreciationAccountId),
    glAccumDepAccountId: str(row.glAccumDepAccountId),
    disposalDate: str(row.disposalDate),
    disposalMethod: str(row.disposalMethod),
    disposalProceeds: num(row.disposalProceeds),
    manufacturer: str(row.manufacturer),
    model: str(row.model),
    serialNo: str(row.serialNo),
    criticality: str(row.criticality),
    riskLevel: str(row.riskLevel),
    customFields: row.customFields ? (typeof row.customFields === 'string' ? JSON.parse(row.customFields) : row.customFields) : {},
    companyId: str(row.companyId),
    projectId: str(row.projectId),
    leaseEnd: str(row.leaseEnd),
    contractRef: str(row.contractRef),
    createdAt: str(row.createdAt) || nowIso(),
    updatedAt: str(row.updatedAt) || nowIso(),
    files: row.files ? (typeof row.files === 'string' ? JSON.parse(row.files) : row.files) : [],
    register,
    isDepreciable: register === 'financial' || (str(row.depreciationMethod) !== '' && num(row.usefulLife) > 0),
  };
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  if (!canAccessAssets(auth.user)) return NextResponse.json({ error: 'Access denied.' }, { status: 403 });

  const db = await getDb();
  const { searchParams } = new URL(req.url);

  const q = (searchParams.get('q') || '').trim().toLowerCase();
  const status = searchParams.get('status');
  const category = searchParams.get('category') || searchParams.get('cat');
  const location = searchParams.get('location');
  const custodian = searchParams.get('custodian');
  const companyId = searchParams.get('companyId');
  const register = searchParams.get('register') || 'all'; // 'operational' | 'financial' | 'both' | 'all'
  const isDepreciable = searchParams.get('depreciable');

  let assets: UnifiedAsset[] = [];

  // Fetch from operational register (assets table)
  if (register === 'all' || register === 'operational' || register === 'both') {
    let ops = rows<Record<string, unknown>>(db, 'assets');
    if (q) {
      ops = ops.filter(a =>
        str(a.id).toLowerCase().includes(q) || str(a.name).toLowerCase().includes(q) ||
        str(a.assetTag).toLowerCase().includes(q) || str(a.serialNo).toLowerCase().includes(q) ||
        str(a.cat).toLowerCase().includes(q) || str(a.dept).toLowerCase().includes(q) ||
        str(a.location).toLowerCase().includes(q) || str(a.custodian).toLowerCase().includes(q)
      );
    }
    if (status) ops = ops.filter(a => str(a.status) === status);
    if (category) ops = ops.filter(a => str(a.cat) === category || str(a.category) === category);
    if (location) ops = ops.filter(a => str(a.location) === location);
    if (custodian) ops = ops.filter(a => str(a.custodian).toLowerCase().includes(custodian.toLowerCase()));
    if (companyId) ops = ops.filter(a => str(a.companyId) === companyId);
    if (isDepreciable === 'true') ops = ops.filter(a => str(a.depreciationMethod) && num(a.usefulLife) > 0);

    assets.push(...ops.map(a => toUnifiedAsset(a, 'operational')));
  }

  // Fetch from financial register (fixed_assets table)
  if (register === 'all' || register === 'financial' || register === 'both') {
    let fas = rows<Record<string, unknown>>(db, 'fixed_assets');
    if (q) {
      fas = fas.filter(a =>
        str(a.id).toLowerCase().includes(q) || str(a.assetNo).toLowerCase().includes(q) ||
        str(a.name).toLowerCase().includes(q) || str(a.category).toLowerCase().includes(q) ||
        str(a.costCenter).toLowerCase().includes(q) || str(a.location).toLowerCase().includes(q) ||
        str(a.custodian).toLowerCase().includes(q)
      );
    }
    if (status) fas = fas.filter(a => str(a.status) === status);
    if (category) fas = fas.filter(a => str(a.category) === category);
    if (location) fas = fas.filter(a => str(a.location) === location);
    if (custodian) fas = fas.filter(a => str(a.custodian).toLowerCase().includes(custodian.toLowerCase()));
    if (companyId) fas = fas.filter(a => str((a as any).companyId) === companyId);

    assets.push(...fas.map(a => toUnifiedAsset(a, 'financial')));
  }

  // Deduplicate by assetTag (if present) or id
  const seen = new Set<string>();
  const deduped = assets.filter(a => {
    const key = a.assetTag || a.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Sort
  const sortParam = searchParams.get('sort') || 'name';
  const dir = searchParams.get('dir') === 'desc' ? -1 : 1;
  const getters: Record<string, (a: UnifiedAsset) => string | number> = {
    id: a => a.id,
    assetTag: a => a.assetTag || '',
    name: a => a.name,
    cat: a => a.cat || a.category || '',
    purchaseDate: a => a.purchaseDate,
    purchaseCost: a => a.purchaseCost,
    netBookValue: a => a.netBookValue,
    status: a => a.status,
    location: a => a.location || '',
    custodian: a => a.custodian || '',
  };
  const get = getters[sortParam] || getters.name;
  deduped.sort((a, b) => {
    const va = get(a), vb = get(b);
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
    return String(va).localeCompare(String(vb)) * dir;
  });

  // Pagination
  const pageSize = Math.min(Math.max(num(searchParams.get('pageSize')) || 50, 1), 200);
  const page = Math.max(num(searchParams.get('page')) || 1, 1);
  const total = deduped.length;
  const pages = Math.max(Math.ceil(total / pageSize), 1);
  const items = deduped.slice((page - 1) * pageSize, page * pageSize);

  return NextResponse.json({ items, total, page, pageSize, pages });
}

function sanitizeInput(db: Awaited<ReturnType<typeof getDb>>, input: Record<string, unknown>): Record<string, unknown> | null {
  if (!input || typeof input !== 'object') return null;
  if (!str(input.id) && !str(input.assetTag)) return null;
  const allowed = new Set(tableColumns(db, 'assets'));
  const out: Record<string, unknown> = {};
  for (const c of allowed) {
    if (input[c] === undefined) continue;
    const v = input[c];
    out[c] = v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
  }
  out.name = str(out.name) || str(input.name);
  if (!out.name) return null;
  if (!out.id) out.id = newId('AST');
  if (!out.assetTag) out.assetTag = out.id;
  if (!out.status) out.status = 'Active';
  if (!out.condition) out.condition = 'Good';
  if (!out.createdAt) out.createdAt = nowIso();
  out.updatedAt = nowIso();
  return out;
}

function writeLifecycleEvent(db: Awaited<ReturnType<typeof getDb>>, event: {
  assetId: string; assetTag?: string; assetName: string;
  eventType: string; fromStatus?: string; toStatus?: string;
  fromLocation?: string; toLocation?: string;
  fromCustodian?: string; toCustodian?: string;
  fromDepartment?: string; toDepartment?: string;
  performedBy: string; performedAt: string; details?: string;
  referenceType?: string; referenceId?: string;
}): void {
  try {
    upsert(db, 'asset_lifecycle_events', {
      id: newId('ALE'),
      assetId: event.assetId,
      assetTag: event.assetTag || '',
      assetName: event.assetName,
      eventType: event.eventType,
      fromStatus: event.fromStatus || '',
      toStatus: event.toStatus || '',
      fromLocation: event.fromLocation || '',
      toLocation: event.toLocation || '',
      fromCustodian: event.fromCustodian || '',
      toCustodian: event.toCustodian || '',
      fromDepartment: event.fromDepartment || '',
      toDepartment: event.toDepartment || '',
      performedBy: event.performedBy,
      performedAt: event.performedAt,
      details: event.details || '',
      referenceType: event.referenceType || '',
      referenceId: event.referenceId || '',
      createdAt: nowIso(),
    });
  } catch { /* non-blocking */ }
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
  } catch { /* non-blocking */ }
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

  /* ── Bulk migrate/import ───────────────────────────────────────────────── */
  if (action === 'import') {
    const items = Array.isArray(body.items) ? body.items as Record<string, unknown>[] : [];
    let saved = 0, updated = 0, rejected = 0;
    const errors: { id?: string; reason: string }[] = [];

    for (const raw of items) {
      const a = sanitizeInput(db, raw);
      if (!a) { rejected++; errors.push({ id: str(raw?.id || raw?.assetTag), reason: 'missing id/assetTag or name' }); continue; }

      const existing = queryById(db, 'assets', str(a.id));
      const isUpdate = !!existing;

      if (!upsert(db, 'assets', a)) {
        rejected++; errors.push({ id: str(a.id), reason: 'upsert failed' });
        continue;
      }

      if (isUpdate) updated++; else saved++;

      // History
      writeHistory(db, {
        assetId: str(a.id), assetName: str(a.name),
        action: isUpdate ? 'Updated' : 'Registered',
        user, date: now,
        details: isUpdate ? 'Asset updated via import' : 'Asset registered via import',
      });

      // Lifecycle event
      writeLifecycleEvent(db, {
        assetId: str(a.id), assetTag: str(a.assetTag), assetName: str(a.name),
        eventType: isUpdate ? 'updated' : 'created',
        toStatus: str(a.status),
        toLocation: str(a.location),
        toCustodian: str(a.custodian),
        toDepartment: str(a.dept),
        performedBy: user, performedAt: now,
        details: isUpdate ? 'Asset updated via import' : 'Asset registered via import',
      });
    }

    saveDb();
    return NextResponse.json({ success: rejected === 0, saved, updated, rejected, errors: errors.slice(0, 50) });
  }

  /* ── Single save (create or update) ────────────────────────────────────── */
  const a = sanitizeInput(db, (body.asset as Record<string, unknown>) || {});
  if (!a) return NextResponse.json({ error: 'id/assetTag and name are required' }, { status: 400 });

  const id = str(a.id);
  const existing = queryById(db, 'assets', id);
  const isUpdate = !!existing;

  // Field-level diff for audit
  if (existing) {
    const cols = tableColumns(db, 'assets');
    for (const c of cols) {
      if (a[c] === undefined) continue;
      const before = existing[c] as unknown, after = a[c];
      const b = before === null || before === undefined ? '' : String(before);
      const n = after === null || after === undefined ? '' : String(after);
      if (b !== n) {
        writeHistory(db, { assetId: id, assetName: str(a.name), action: `Field Updated: ${c}`, user, date: now, details: `"${b}" → "${n}"` });
        writeLifecycleEvent(db, {
          assetId: id, assetTag: str(a.assetTag), assetName: str(a.name),
          eventType: 'updated', fromStatus: str(existing.status), toStatus: str(a.status),
          fromLocation: str(existing.location), toLocation: str(a.location),
          fromCustodian: str(existing.custodian), toCustodian: str(a.custodian),
          fromDepartment: str(existing.dept), toDepartment: str(a.dept),
          performedBy: user, performedAt: now,
          details: `Field ${c} changed: "${b}" → "${n}"`,
        });
      }
    }
  } else {
    writeHistory(db, { assetId: id, assetName: str(a.name), action: 'Registered', user, date: now, details: 'Asset registered in unified register' });
    writeLifecycleEvent(db, {
      assetId: id, assetTag: str(a.assetTag), assetName: str(a.name),
      eventType: 'created', toStatus: str(a.status),
      toLocation: str(a.location), toCustodian: str(a.custodian),
      toDepartment: str(a.dept), performedBy: user, performedAt: now,
      details: 'Asset created in unified register',
    });
  }

  if (!upsert(db, 'assets', a)) {
    return NextResponse.json({ error: 'Failed to save asset' }, { status: 500 });
  }
  saveDb();
  return NextResponse.json({ success: true, asset: a, isUpdate });
}

export async function DELETE(req: NextRequest) {
  const auth = await authenticateCsrf(req, ['Super Admin']);
  if (auth instanceof NextResponse) return auth;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id') || '';
  const force = searchParams.get('force') === 'true';
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  const db = await getDb();
  const existing = queryById(db, 'assets', id);
  if (!existing) return NextResponse.json({ error: 'Asset not found' }, { status: 404 });

  const user = String((auth.user as { name?: string }).name || 'unknown');
  const now = nowIso();

  if (force) {
    // Hard delete (admin only)
    try { db.run(`DELETE FROM assets WHERE id = ?`, [id]); } catch {}
    try { db.run(`DELETE FROM asset_history WHERE assetId = ?`, [id]); } catch {}
    try { db.run(`DELETE FROM asset_inspections WHERE assetId = ?`, [id]); } catch {}
    try { db.run(`DELETE FROM inventory_transactions WHERE assetId = ?`, [id]); } catch {}
    try { db.run(`DELETE FROM work_orders WHERE assetId = ?`, [id]); } catch {}
    try { db.run(`DELETE FROM warranties WHERE assetId = ?`, [id]); } catch {}
    try { db.run(`DELETE FROM asset_lifecycle_events WHERE assetId = ?`, [id]); } catch {}
    try { db.run(`DELETE FROM asset_tags WHERE assetId = ?`, [id]); } catch {}
    saveDb();
    return NextResponse.json({ success: true, action: 'deleted' });
  } else {
    // Soft retire
    upsert(db, 'assets', { id, status: 'Retired', updatedAt: now });
    writeHistory(db, { assetId: id, assetName: str(existing.name), action: 'Retired', user, date: now, details: 'Asset retired (soft delete)' });
    writeLifecycleEvent(db, {
      assetId: id, assetTag: str(existing.assetTag), assetName: str(existing.name),
      eventType: 'disposed', fromStatus: str(existing.status), toStatus: 'Retired',
      performedBy: user, performedAt: now, details: 'Asset retired via soft delete',
    });
    saveDb();
    return NextResponse.json({ success: true, action: 'retired' });
  }
}