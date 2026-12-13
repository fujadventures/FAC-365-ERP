import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { hasOrganizationAccess, inDepartment } from '@/lib/access-policy';

const canAccessAssets = (user: { role?: string; dept?: string }) =>
  hasOrganizationAccess(user) || inDepartment(user, 'Assets', 'Asset Management', 'Maintenance', 'Finance', 'Accounting', 'Administration');
import { getDb, upsert, saveDb, queryAll, queryById, tableColumns } from '@/lib/db';
import { rows, num, str, newId, nowIso, today } from '@/lib/finance-store';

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

function sanitizeTemplate(db: Awaited<ReturnType<typeof getDb>>, input: Record<string, unknown>): Record<string, unknown> | null {
  if (!input || typeof input !== 'object') return null;
  if (!str(input.name)) return null;
  const allowed = new Set(tableColumns(db, 'inspection_templates'));
  const out: Record<string, unknown> = {};
  for (const c of allowed) {
    if (input[c] === undefined) continue;
    const v = input[c];
    out[c] = v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
  }
  out.id = str(out.id) || newId('ITPL');
  out.isActive = out.isActive !== undefined ? out.isActive : 1;
  out.frequencyDays = num(out.frequencyDays) || 0;
  out.createdAt = str(out.createdAt) || nowIso();
  out.updatedAt = nowIso();
  return out;
}

function sanitizeSchedule(db: Awaited<ReturnType<typeof getDb>>, input: Record<string, unknown>): Record<string, unknown> | null {
  if (!input || typeof input !== 'object') return null;
  if (!str(input.templateId) || !str(input.assetId)) return null;
  const allowed = new Set(tableColumns(db, 'inspection_schedules'));
  const out: Record<string, unknown> = {};
  for (const c of allowed) {
    if (input[c] === undefined) continue;
    const v = input[c];
    out[c] = v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
  }
  out.id = str(out.id) || newId('ISCH');
  out.status = str(out.status) || 'Active';
  out.createdAt = str(out.createdAt) || nowIso();
  out.updatedAt = nowIso();
  if (!out.nextDueDate) out.nextDueDate = today();
  return out;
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
  const action = String(body.action || 'save-template'); // 'save-template' | 'save-schedule'
  const now = nowIso();

  if (action === 'save-schedule') {
    const sched = sanitizeSchedule(db, (body.schedule as Record<string, unknown>) || {});
    if (!sched) return NextResponse.json({ error: 'templateId and assetId are required' }, { status: 400 });

    // Verify template exists
    const template = queryById(db, 'inspection_templates', str(sched.templateId));
    if (!template) return NextResponse.json({ error: 'Template not found' }, { status: 404 });

    // Verify asset exists
    const asset = queryAll(db, 'assets').find(a => str(a.id) === str(sched.assetId));
    if (!asset) return NextResponse.json({ error: 'Asset not found' }, { status: 404 });

    sched.assetTag = str(asset.assetTag || asset.id);
    sched.createdAt = str(sched.createdAt) || now;
    sched.updatedAt = now;

    if (!upsert(db, 'inspection_schedules', sched)) {
      return NextResponse.json({ error: 'Failed to save schedule' }, { status: 500 });
    }
    saveDb();
    return NextResponse.json({ success: true, schedule: sched });
  }

  // Save template
  const tmpl = sanitizeTemplate(db, (body.template as Record<string, unknown>) || {});
  if (!tmpl) return NextResponse.json({ error: 'name is required' }, { status: 400 });

  tmpl.createdBy = str(tmpl.createdBy) || user;

  if (!upsert(db, 'inspection_templates', tmpl)) {
    return NextResponse.json({ error: 'Failed to save template' }, { status: 500 });
  }
  saveDb();
  return NextResponse.json({ success: true, template: tmpl });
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
  const type = str(body.type || 'template'); // 'template' | 'schedule'

  if (type === 'schedule') {
    const id = str(body.id);
    if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
    const existing = queryById(db, 'inspection_schedules', id);
    if (!existing) return NextResponse.json({ error: 'Schedule not found' }, { status: 404 });

    const updates: Record<string, unknown> = { ...body, updatedAt: now };
    delete updates.id;
    delete updates.createdAt;

    const merged = { ...existing, ...updates };
    if (!upsert(db, 'inspection_schedules', merged)) {
      return NextResponse.json({ error: 'Failed to update schedule' }, { status: 500 });
    }
    saveDb();
    return NextResponse.json({ success: true, schedule: merged });
  }

  // Template update
  const id = str(body.id);
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
  const existing = queryById(db, 'inspection_templates', id);
  if (!existing) return NextResponse.json({ error: 'Template not found' }, { status: 404 });

  const updates: Record<string, unknown> = { ...body, updatedAt: now };
  delete updates.id;
  delete updates.createdAt;

  const merged = { ...existing, ...updates };
  if (!upsert(db, 'inspection_templates', merged)) {
    return NextResponse.json({ error: 'Failed to update template' }, { status: 500 });
  }
  saveDb();
  return NextResponse.json({ success: true, template: merged });
}

export async function DELETE(req: NextRequest) {
  const auth = await authenticateCsrf(req, ['Super Admin']);
  if (auth instanceof NextResponse) return auth;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id') || '';
  const type = searchParams.get('type') || 'template';
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  const db = await getDb();
  const table = type === 'schedule' ? 'inspection_schedules' : 'inspection_templates';
  const existing = queryById(db, table, id);
  if (!existing) return NextResponse.json({ error: `${type} not found` }, { status: 404 });

  try { db.run(`DELETE FROM ${table} WHERE id = ?`, [id]); } catch {}
  saveDb();
  return NextResponse.json({ success: true });
}