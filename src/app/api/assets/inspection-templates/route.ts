import { NextRequest, NextResponse } from 'next/server';
import { closedWrite } from '@/lib/asset-api';
import { authenticate } from '@/lib/auth';
import { hasOrganizationAccess, inDepartment } from '@/lib/access-policy';

const canAccessAssets = (user: { role?: string; dept?: string }) =>
  hasOrganizationAccess(user) || inDepartment(user, 'Assets', 'Asset Management', 'Maintenance', 'Finance', 'Accounting', 'Administration');
import { getDb } from '@/lib/db';
import { rows, num, str, today } from '@/lib/finance-store';

/* ════════════════════════════════════════════════════════════════════════════════
   INSPECTION TEMPLATES & SCHEDULES API
   Configurable checklists, recurring inspections, pass/fail/condition ratings.
════════════════════════════════════════════════════════════════════════════════ */

interface InspectionTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  items: any[]; // JSON array of checklist items
  frequencyDays: number;
  isActive: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

interface InspectionSchedule {
  id: string;
  templateId: string;
  assetId: string;
  assetTag: string;
  assignedTo: string;
  frequencyDays: number;
  nextDueDate: string;
  lastCompletedDate?: string;
  status: 'Active' | 'Paused' | 'Completed' | 'Overdue';
  createdAt: string;
  updatedAt: string;
}

/* ── Templates ───────────────────────────────────────────────────────────── */

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  if (!canAccessAssets(auth.user)) return NextResponse.json({ error: 'Access denied.' }, { status: 403 });

  const db = await getDb();
  const { searchParams } = new URL(req.url);
  const type = searchParams.get('type') || 'templates'; // 'templates' | 'schedules'

  if (type === 'schedules') {
    let list = rows<Record<string, unknown>>(db, 'inspection_schedules');
    const assetId = searchParams.get('assetId');
    if (assetId) list = list.filter(s => str(s.assetId) === assetId);
    const status = searchParams.get('status');
    if (status) list = list.filter(s => str(s.status) === status);
    const due = searchParams.get('due');
    if (due === 'overdue') {
      const t = today();
      list = list.filter(s => str(s.nextDueDate) && str(s.nextDueDate) < t && str(s.status) !== 'Completed');
    } else if (due === 'upcoming') {
      const t = today();
      const soon = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
      list = list.filter(s => str(s.nextDueDate) && str(s.nextDueDate) >= t && str(s.nextDueDate) <= soon);
    }
    list.sort((a, b) => str(a.nextDueDate).localeCompare(str(b.nextDueDate)));
    return NextResponse.json({ items: list, total: list.length });
  }

  // Templates
  let list = rows<Record<string, unknown>>(db, 'inspection_templates');
  const category = searchParams.get('category');
  if (category) list = list.filter(t => str(t.category) === category);
  const active = searchParams.get('active');
  if (active !== undefined) list = list.filter(t => num(t.isActive) === (active === 'true' ? 1 : 0));
  return NextResponse.json({ items: list, total: list.length });
}

export const POST = closedWrite;

export const PUT = closedWrite;

export const DELETE = closedWrite;
