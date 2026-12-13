import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { hasOrganizationAccess, inDepartment } from '@/lib/access-policy';
import { getDb, upsert, saveDb, queryAll, queryById, tableColumns } from '@/lib/db';
import { rows, num, str, newId, nowIso, today } from '@/lib/finance-store';

const canAccessWorkOrders = (user: { role?: string; dept?: string }) =>
  hasOrganizationAccess(user) || inDepartment(user, 'Assets', 'Asset Management', 'Maintenance', 'Finance', 'Accounting', 'Administration');

/* ════════════════════════════════════════════════════════════════════════════════
   WORK ORDERS API
   Preventive & corrective maintenance work order management.
════════════════════════════════════════════════════════════════════════════════ */

interface WorkOrder {
  id: string;
  woNo: string;
  assetId: string;
  assetTag: string;
  assetName: string;
  type: 'Preventive' | 'Corrective' | 'Emergency' | 'Inspection' | 'Calibration';
  priority: 'Low' | 'Medium' | 'High' | 'Urgent' | 'Critical';
  status: 'Draft' | 'Scheduled' | 'Assigned' | 'In Progress' | 'On Hold' | 'Completed' | 'Cancelled';
  title: string;
  description: string;
  requestedBy: string;
  assignedTo: string;
  assignedRole: string;
  requestedDate: string;
  scheduledDate: string;
  startedDate?: string;
  completedDate?: string;
  dueDate: string;
  estimatedHours: number;
  actualHours?: number;
  estimatedCost: number;
  actualCost?: number;
  partsCost?: number;
  laborCost?: number;
  vendorId?: string;
  vendorName?: string;
  notes?: string;
  resolution?: string;
  downtimeHours?: number;
  impactDescription?: string;
  createdAt: string;
  updatedAt: string;
}

function sanitizeWO(db: Awaited<ReturnType<typeof getDb>>, input: Record<string, unknown>): Record<string, unknown> | null {
  if (!input || typeof input !== 'object') return null;
  if (!str(input.assetId)) return null;
  const allowed = new Set(tableColumns(db, 'work_orders'));
  const out: Record<string, unknown> = {};
  for (const c of allowed) {
    if (input[c] === undefined) continue;
    const v = input[c];
    out[c] = v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
  }
  out.id = str(out.id) || newId('WO');
  out.woNo = str(out.woNo) || `WO-${Date.now().toString(36).toUpperCase()}`;
  out.status = str(out.status) || 'Draft';
  out.priority = str(out.priority) || 'Medium';
  out.type = str(out.type) || 'Corrective';
  out.createdAt = str(out.createdAt) || nowIso();
  out.updatedAt = nowIso();
  if (!out.requestedDate) out.requestedDate = today();
  if (!out.dueDate) out.dueDate = today();
  return out;
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  if (!canAccessWorkOrders(auth.user)) return NextResponse.json({ error: 'Access denied.' }, { status: 403 });

  const db = await getDb();
  const { searchParams } = new URL(req.url);

  let list = rows<Record<string, unknown>>(db, 'work_orders');

  // Filters
  const q = (searchParams.get('q') || '').trim().toLowerCase();
  if (q) {
    list = list.filter(w =>
      str(w.woNo).toLowerCase().includes(q) || str(w.title).toLowerCase().includes(q) ||
      str(w.assetTag).toLowerCase().includes(q) || str(w.assetName).toLowerCase().includes(q) ||
      str(w.assignedTo).toLowerCase().includes(q)
    );
  }

  const filters: [string, string][] = [
    ['status', 'status'], ['type', 'type'], ['priority', 'priority'],
    ['assignedTo', 'assignedTo'], ['assetId', 'assetId']
  ];
  for (const [param, col] of filters) {
    const v = searchParams.get(param);
    if (v) list = list.filter(w => str(w[col]) === v);
  }

  const assetTag = searchParams.get('assetTag');
  if (assetTag) list = list.filter(w => str(w.assetTag) === assetTag);

  const from = searchParams.get('from');
  if (from) list = list.filter(w => str(w.scheduledDate) >= from);
  const to = searchParams.get('to');
  if (to) list = list.filter(w => str(w.scheduledDate) <= to && str(w.scheduledDate));

  // Sort
  const sortParam = searchParams.get('sort') || 'scheduledDate';
  const dir = searchParams.get('dir') === 'desc' ? -1 : 1;
  const getters: Record<string, (w: Record<string, unknown>) => string | number> = {
    woNo: w => str(w.woNo),
    scheduledDate: w => str(w.scheduledDate),
    dueDate: w => str(w.dueDate),
    priority: w => ({ Critical: 5, Urgent: 4, High: 3, Medium: 2, Low: 1 }[str(w.priority)] || 0),
    status: w => str(w.status),
    assetName: w => str(w.assetName),
  };
  const get = getters[sortParam] || getters.scheduledDate;
  list = [...list].sort((a, b) => {
    const va = get(a), vb = get(b);
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
    return String(va).localeCompare(String(vb)) * dir;
  });

  // Pagination
  const pageSize = Math.min(Math.max(num(searchParams.get('pageSize')) || 50, 1), 200);
  const page = Math.max(num(searchParams.get('page')) || 1, 1);
  const total = list.length;
  const pages = Math.max(Math.ceil(total / pageSize), 1);
  const items = list.slice((page - 1) * pageSize, page * pageSize);

  return NextResponse.json({ items, total, page, pageSize, pages });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  if (!canAccessWorkOrders(auth.user)) return NextResponse.json({ error: 'Access denied.' }, { status: 403 });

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

  if (action === 'create-from-template') {
    // Create WO from inspection schedule or PM schedule
    const templateId = str(body.templateId);
    const assetId = str(body.assetId);
    // This would be expanded based on template
    // For now, fall through to normal save
  }

  const wo = sanitizeWO(db, (body.workOrder as Record<string, unknown>) || {});
  if (!wo) return NextResponse.json({ error: 'assetId is required' }, { status: 400 });

  const existing = queryById(db, 'work_orders', str(wo.id));
  if (existing) {
    // Update
    const cols = tableColumns(db, 'work_orders');
    for (const c of cols) {
      if (wo[c] === undefined) continue;
      const before = existing[c] as unknown, after = wo[c];
      const b = before === null || before === undefined ? '' : String(before);
      const n = after === null || after === undefined ? '' : String(after);
      if (b !== n) {
        // Could add field-level audit here
      }
    }
  } else {
    // New WO - log creation
  }

  wo.updatedAt = now;
  wo.requestedBy = str(wo.requestedBy) || user;
  wo.requestedDate = str(wo.requestedDate) || today();

  if (!upsert(db, 'work_orders', wo)) {
    return NextResponse.json({ error: 'Failed to save work order' }, { status: 500 });
  }
  saveDb();
  return NextResponse.json({ success: true, workOrder: wo });
}

export async function PUT(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  if (!canAccessWorkOrders(auth.user)) return NextResponse.json({ error: 'Access denied.' }, { status: 403 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const user = String((auth.user as { name?: string }).name || 'unknown');
  const db = await getDb();
  const now = nowIso();

  const id = str(body.id);
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  const existing = queryById(db, 'work_orders', id);
  if (!existing) return NextResponse.json({ error: 'Work order not found' }, { status: 404 });

  const updates = { ...body };
  delete updates.id;
  delete updates.createdAt;
  updates.updatedAt = now;

  // Status transition logic
  const newStatus = str(updates.status);
  const oldStatus = str(existing.status);
  if (newStatus && newStatus !== oldStatus) {
    const validTransitions: Record<string, string[]> = {
      Draft: ['Scheduled', 'Cancelled'],
      Scheduled: ['Assigned', 'In Progress', 'On Hold', 'Cancelled'],
      Assigned: ['In Progress', 'On Hold', 'Scheduled', 'Cancelled'],
      'In Progress': ['On Hold', 'Completed', 'Cancelled'],
      'On Hold': ['Assigned', 'In Progress', 'Scheduled', 'Cancelled'],
      Completed: [], // Terminal
      Cancelled: [], // Terminal
    };
    if (!validTransitions[oldStatus]?.includes(newStatus)) {
      return NextResponse.json({ error: `Invalid status transition: ${oldStatus} → ${newStatus}` }, { status: 400 });
    }

    // Set timestamps based on status
    if (newStatus === 'In Progress' && !existing.startedDate) updates.startedDate = today();
    if (newStatus === 'Completed' && !existing.completedDate) updates.completedDate = today();
  }

  const merged = { ...existing, ...updates };
  if (!upsert(db, 'work_orders', merged)) {
    return NextResponse.json({ error: 'Failed to update work order' }, { status: 500 });
  }
  saveDb();
  return NextResponse.json({ success: true, workOrder: merged });
}

export async function DELETE(req: NextRequest) {
  const auth = await authenticateCsrf(req, ['Super Admin']);
  if (auth instanceof NextResponse) return auth;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id') || '';
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  const db = await getDb();
  const existing = queryById(db, 'work_orders', id);
  if (!existing) return NextResponse.json({ error: 'Work order not found' }, { status: 404 });

  // Only allow deletion of Draft or Cancelled
  const status = str(existing.status);
  if (!['Draft', 'Cancelled'].includes(status)) {
    return NextResponse.json({ error: 'Can only delete Draft or Cancelled work orders' }, { status: 400 });
  }

  try { db.run(`DELETE FROM work_orders WHERE id = ?`, [id]); } catch {}
  saveDb();
  return NextResponse.json({ success: true });
}