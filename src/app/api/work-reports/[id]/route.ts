/**
 * My Work Reports — single report.
 *
 * GET    /api/work-reports/[id]   fetch (role-scoped)
 * PUT    /api/work-reports/[id]   update content (owner employees in editable
 *                                 statuses only; approved/submitted reports
 *                                 are immutable)
 * DELETE /api/work-reports/[id]   delete own Draft
 */
import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getReportById, upsertReport, getWrConfig, assignedManagerFor } from '@/lib/work-report-store';
import { isWorkReportAdmin, EMPLOYEE_EDITABLE, validateAttachments } from '@/lib/work-reports';
import { remove, getDb, saveDb } from '@/lib/db';
import { USERS } from '@/data/users';
import type { EmployeeWorkReport } from '@/types/work-reports';

const EDITABLE_FIELDS = [
  'responsibilities', 'activities', 'achievements', 'pending',
  'challenges', 'planned', 'support', 'remarks', 'attachments',
] as const;

function canSee(r: EmployeeWorkReport, user: { username: string; name: string; role: string; dept: string }): boolean {
  if (isWorkReportAdmin(user)) return true;
  if (user.role === 'Manager') return r.managerUsername === user.username || r.empId === user.username;
  return r.empId === user.username;
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticate(_req);
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const report = await getReportById(id);
  if (!report) return NextResponse.json({ error: 'Report not found' }, { status: 404 });
  if (!canSee(report, auth.user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  return NextResponse.json(report);
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const existing = await getReportById(id);
  if (!existing) return NextResponse.json({ error: 'Report not found' }, { status: 404 });

  const own = existing.empId === auth.user.username;
  if (!own && !isWorkReportAdmin(auth.user)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  // Once submitted (or later), the employee can no longer edit content.
  // Administration may not rewrite submitted reports either — use Review actions.
  if (!EMPLOYEE_EDITABLE.includes(existing.status)) {
    return NextResponse.json({ error: `Report cannot be edited while status is "${existing.status}"` }, { status: 409 });
  }

  try {
    const body = await req.json();
    const next: EmployeeWorkReport = { ...existing };
    const patch = next as unknown as Record<string, unknown>;
    for (const f of EDITABLE_FIELDS) {
      if (f in body) patch[f] = body[f];
    }
    if (Array.isArray(body.attachments)) {
      const cfg = await getWrConfig();
      const errs = validateAttachments(body.attachments, cfg);
      if (errs.length) return NextResponse.json({ error: `Attachment validation failed: ${errs.join('; ')}` }, { status: 400 });
      next.attachments = body.attachments;
    }
    // Recompute assignment when department changes on a draft.
    if (next.status === 'Draft' && body.empDept && body.empDept !== existing.empDept) {
      const asg = assignedManagerFor(body.empDept, next.empId, (USERS as { username: string; managerUsername?: string }[]).find(u => u.username === next.empId)?.managerUsername || null);
      next.empDept = body.empDept;
      next.managerUsername = asg.managerUsername;
      next.managerName = asg.managerName;
    }
    next.updatedAt = new Date().toISOString();
    await upsertReport(next);
    return NextResponse.json({ success: true, report: next });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const existing = await getReportById(id);
  if (!existing) return NextResponse.json({ error: 'Report not found' }, { status: 404 });
  const own = existing.empId === auth.user.username;
  if (!own && !isWorkReportAdmin(auth.user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (existing.status !== 'Draft') {
    return NextResponse.json({ error: 'Only Draft reports can be deleted' }, { status: 409 });
  }
  const db = await getDb();
  remove(db, 'work_reports', id);
  saveDb();
  return NextResponse.json({ success: true });
}
