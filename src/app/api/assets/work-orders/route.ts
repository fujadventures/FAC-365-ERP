import { NextRequest, NextResponse } from 'next/server';
import { closedWrite } from '@/lib/asset-api';
import { authenticate } from '@/lib/auth';
import { hasOrganizationAccess, inDepartment } from '@/lib/access-policy';
import { getDb } from '@/lib/db';
import { rows, num, str } from '@/lib/finance-store';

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

export const POST = closedWrite;

export const PUT = closedWrite;

export const DELETE = closedWrite;
