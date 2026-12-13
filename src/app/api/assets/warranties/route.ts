import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { hasOrganizationAccess, inDepartment } from '@/lib/access-policy';

const canAccessAssets = (user: { role?: string; dept?: string }) =>
  hasOrganizationAccess(user) || inDepartment(user, 'Assets', 'Asset Management', 'Maintenance', 'Finance', 'Accounting', 'Administration');
import { getDb, upsert, saveDb, queryAll, queryById, tableColumns } from '@/lib/db';
import { rows, num, str, newId, nowIso, today } from '@/lib/finance-store';

/* ════════════════════════════════════════════════════════════════════════════════
   WARRANTIES & SERVICE CONTRACTS API
   Track warranty expirations, service contracts, renewal reminders.
════════════════════════════════════════════════════════════════════════════════ */

interface Warranty {
  id: string;
  assetId: string;
  assetTag: string;
  assetName: string;
  provider: string;
  vendorId?: string;
  warrantyType: 'manufacturer' | 'extended' | 'service';
  startDate: string;
  endDate: string;
  terms?: string;
  coverageDetails?: string;
  contractRef?: string;
  cost: number;
  currency: string;
  status: 'active' | 'expired' | 'expiring' | 'cancelled';
  renewalReminderDays: number;
  autoRenew: boolean;
  createdAt: string;
  updatedAt: string;
}

interface ServiceContract {
  id: string;
  name: string;
  vendorId: string;
  vendorName: string;
  contractType: 'maintenance' | 'calibration' | 'support' | 'warranty';
  assetIds: string[];
  startDate: string;
  endDate: string;
  renewalDate?: string;
  slaDetails?: string;
  cost: number;
  currency: string;
  paymentTerms?: string;
  status: 'active' | 'expired' | 'pending_renewal' | 'cancelled';
  autoRenew: boolean;
  reminderDays: number;
  contactPerson?: string;
  contactEmail?: string;
  createdAt: string;
  updatedAt: string;
}

function sanitizeWarranty(db: Awaited<ReturnType<typeof getDb>>, input: Record<string, unknown>): Record<string, unknown> | null {
  if (!input || typeof input !== 'object') return null;
  if (!str(input.assetId) || !str(input.provider)) return null;
  const allowed = new Set(tableColumns(db, 'warranties'));
  const out: Record<string, unknown> = {};
  for (const c of allowed) {
    if (input[c] === undefined) continue;
    const v = input[c];
    out[c] = v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
  }
  out.id = str(out.id) || newId('WAR');
  out.status = str(out.status) || 'active';
  out.warrantyType = str(out.warrantyType) || 'manufacturer';
  out.cost = num(out.cost);
  out.currency = str(out.currency) || 'AED';
  out.renewalReminderDays = num(out.renewalReminderDays) || 30;
  out.autoRenew = out.autoRenew ? 1 : 0;
  out.createdAt = str(out.createdAt) || nowIso();
  out.updatedAt = nowIso();
  return out;
}

function sanitizeContract(db: Awaited<ReturnType<typeof getDb>>, input: Record<string, unknown>): Record<string, unknown> | null {
  if (!input || typeof input !== 'object') return null;
  if (!str(input.name) || !str(input.vendorId)) return null;
  const allowed = new Set(tableColumns(db, 'service_contracts'));
  const out: Record<string, unknown> = {};
  for (const c of allowed) {
    if (input[c] === undefined) continue;
    const v = input[c];
    out[c] = v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
  }
  out.id = str(out.id) || newId('SC');
  out.status = str(out.status) || 'active';
  out.contractType = str(out.contractType) || 'maintenance';
  out.cost = num(out.cost);
  out.currency = str(out.currency) || 'AED';
  out.autoRenew = out.autoRenew ? 1 : 0;
  out.reminderDays = num(out.reminderDays) || 60;
  out.assetIds = Array.isArray(out.assetIds) ? JSON.stringify(out.assetIds) : (str(out.assetIds) || '[]');
  out.createdAt = str(out.createdAt) || nowIso();
  out.updatedAt = nowIso();
  return out;
}

/* ── GET ─────────────────────────────────────────────────────────────────── */

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  if (!canAccessAssets(auth.user)) return NextResponse.json({ error: 'Access denied.' }, { status: 403 });

  const db = await getDb();
  const { searchParams } = new URL(req.url);
  const type = searchParams.get('type') || 'warranties'; // 'warranties' | 'contracts'

  if (type === 'contracts') {
    let list = rows<Record<string, unknown>>(db, 'service_contracts');
    const status = searchParams.get('status');
    if (status) list = list.filter(c => str(c.status) === status);
    const vendorId = searchParams.get('vendorId');
    if (vendorId) list = list.filter(c => str(c.vendorId) === vendorId);
    const expiring = searchParams.get('expiring');
    if (expiring === 'true') {
      const soon = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
      const t = today();
      list = list.filter(c => str(c.endDate) && str(c.endDate) >= t && str(c.endDate) <= soon);
    }
    list.sort((a, b) => str(a.endDate).localeCompare(str(b.endDate)));
    return NextResponse.json({ items: list, total: list.length });
  }

  // Warranties
  let list = rows<Record<string, unknown>>(db, 'warranties');
  const assetId = searchParams.get('assetId');
  if (assetId) list = list.filter(w => str(w.assetId) === assetId);
  const status = searchParams.get('status');
  if (status) list = list.filter(w => str(w.status) === status);
  const warrantyType = searchParams.get('warrantyType');
  if (warrantyType) list = list.filter(w => str(w.warrantyType) === warrantyType);

  // Expiring/expired filters
  const filter = searchParams.get('filter');
  if (filter === 'expiring') {
    const soon = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const t = today();
    list = list.filter(w => str(w.endDate) && str(w.endDate) >= t && str(w.endDate) <= soon && str(w.status) === 'active');
  } else if (filter === 'expired') {
    const t = today();
    list = list.filter(w => str(w.endDate) && str(w.endDate) < t && str(w.status) === 'active');
  } else if (filter === 'renewal') {
    // Warranties due for renewal decision (60 days before expiry)
    const soon = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
    const t = today();
    list = list.filter(w => str(w.endDate) && str(w.endDate) >= t && str(w.endDate) <= soon && str(w.status) === 'active');
  }

  list.sort((a, b) => str(a.endDate).localeCompare(str(b.endDate)));
  return NextResponse.json({ items: list, total: list.length });
}

/* ── POST ────────────────────────────────────────────────────────────────── */

function sanitizeWarrantyInput(db: Awaited<ReturnType<typeof getDb>>, input: Record<string, unknown>): Record<string, unknown> | null {
  if (!input || typeof input !== 'object') return null;
  if (!str(input.assetId) || !str(input.provider)) return null;
  const allowed = new Set(tableColumns(db, 'warranties'));
  const out: Record<string, unknown> = {};
  for (const c of allowed) {
    if (input[c] === undefined) continue;
    const v = input[c];
    out[c] = v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
  }
  out.id = str(out.id) || newId('WAR');
  out.status = str(out.status) || 'active';
  out.warrantyType = str(out.warrantyType) || 'manufacturer';
  out.cost = num(out.cost);
  out.currency = str(out.currency) || 'AED';
  out.renewalReminderDays = num(out.renewalReminderDays) || 30;
  out.autoRenew = out.autoRenew ? 1 : 0;
  out.createdAt = str(out.createdAt) || nowIso();
  out.updatedAt = nowIso();

  // Set assetTag/assetName from asset
  const asset = queryAll(db, 'assets').find(a => str(a.id) === str(out.assetId));
  if (asset) {
    out.assetTag = str(asset.assetTag || asset.id);
    out.assetName = str(asset.name);
  }
  return out;
}

function sanitizeContractInput(db: Awaited<ReturnType<typeof getDb>>, input: Record<string, unknown>): Record<string, unknown> | null {
  if (!input || typeof input !== 'object') return null;
  if (!str(input.name) || !str(input.vendorId)) return null;
  const allowed = new Set(tableColumns(db, 'service_contracts'));
  const out: Record<string, unknown> = {};
  for (const c of allowed) {
    if (input[c] === undefined) continue;
    const v = input[c];
    out[c] = v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
  }
  out.id = str(out.id) || newId('SC');
  out.status = str(out.status) || 'active';
  out.contractType = str(out.contractType) || 'maintenance';
  out.cost = num(out.cost);
  out.currency = str(out.currency) || 'AED';
  out.autoRenew = out.autoRenew ? 1 : 0;
  out.reminderDays = num(out.reminderDays) || 60;
  out.assetIds = Array.isArray(out.assetIds) ? JSON.stringify(out.assetIds) : (str(out.assetIds) || '[]');
  out.createdAt = str(out.createdAt) || nowIso();
  out.updatedAt = nowIso();
  return out;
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
  const type = str(body.type || 'warranty'); // 'warranty' | 'contract'
  const now = nowIso();

  if (type === 'contract') {
    const contract = sanitizeContractInput(db, (body.contract as Record<string, unknown>) || {});
    if (!contract) return NextResponse.json({ error: 'name and vendorId are required' }, { status: 400 });
    contract.createdAt = str(contract.createdAt) || now;

    if (!upsert(db, 'service_contracts', contract)) {
      return NextResponse.json({ error: 'Failed to save contract' }, { status: 500 });
    }
    saveDb();
    return NextResponse.json({ success: true, contract });
  }

  // Warranty
  const warranty = sanitizeWarrantyInput(db, (body.warranty as Record<string, unknown>) || {});
  if (!warranty) return NextResponse.json({ error: 'assetId and provider are required' }, { status: 400 });

  if (!upsert(db, 'warranties', warranty)) {
    return NextResponse.json({ error: 'Failed to save warranty' }, { status: 500 });
  }
  saveDb();
  return NextResponse.json({ success: true, warranty });
}

export async function PUT(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  if (!canAccessAssets(auth.user)) return NextResponse.json({ error: 'Access denied.' }, { status: 403 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const db = await getDb();
  const now = nowIso();
  const type = str(body.type || 'warranty');

  if (type === 'contract') {
    const id = str(body.id);
    if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
    const existing = queryById(db, 'service_contracts', id);
    if (!existing) return NextResponse.json({ error: 'Contract not found' }, { status: 404 });

    const updates: Record<string, unknown> = { ...(body as Record<string, unknown>), updatedAt: now };
    delete updates.id; delete updates.createdAt;
    if (Array.isArray((updates as any).assetIds)) (updates as any).assetIds = JSON.stringify((updates as any).assetIds);

    const merged = { ...existing, ...updates };
    if (!upsert(db, 'service_contracts', merged)) {
      return NextResponse.json({ error: 'Failed to update contract' }, { status: 500 });
    }
    saveDb();
    return NextResponse.json({ success: true, contract: merged });
  }

  // Warranty update
  const id = str(body.id);
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
  const existing = queryById(db, 'warranties', id);
  if (!existing) return NextResponse.json({ error: 'Warranty not found' }, { status: 404 });

  const updates: Record<string, unknown> = { ...(body as Record<string, unknown>), updatedAt: now };
  delete updates.id; delete updates.createdAt;

  const merged = { ...existing, ...updates };
  if (!upsert(db, 'warranties', merged)) {
    return NextResponse.json({ error: 'Failed to update warranty' }, { status: 500 });
  }
  saveDb();
  return NextResponse.json({ success: true, warranty: merged });
}

export async function DELETE(req: NextRequest) {
  const auth = await authenticateCsrf(req, ['Super Admin']);
  if (auth instanceof NextResponse) return auth;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id') || '';
  const type = searchParams.get('type') || 'warranty';
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  const db = await getDb();
  const table = type === 'contract' ? 'service_contracts' : 'warranties';
  const existing = queryById(db, table, id);
  if (!existing) return NextResponse.json({ error: `${type} not found` }, { status: 404 });

  try { db.run(`DELETE FROM ${table} WHERE id = ?`, [id]); } catch {}
  saveDb();
  return NextResponse.json({ success: true });
}