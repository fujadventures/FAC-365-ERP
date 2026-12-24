/**
 * My Work Reports — list & create.
 *
 * GET  /api/work-reports          role-scoped list
 *      ?empId= &dept= &manager= &status= &type= &from= &to=
 * POST /api/work-reports          create a Draft (employee; own reports only)
 */
import { NextRequest, NextResponse } from 'next/server';
import { activeGrants } from '@/lib/approval-engine';
import { covered } from '@/lib/org-rules';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getAllReports, upsertReport, assignedManagerFor } from '@/lib/work-report-store';
import { isWorkReportAdmin, findDuplicate, periodFor, nextReportNo } from '@/lib/work-reports';
import { EMPLOYEES } from '@/data/employees';
import { USERS } from '@/data/users';
import type { EmployeeWorkReport, WorkReportPeriodType } from '@/types/work-reports';

function scopeReports(list: EmployeeWorkReport[], user: { username: string; name: string; role: string; dept: string }): EmployeeWorkReport[] {
  if (isWorkReportAdmin(user)) return list;
  if (user.role === 'Manager') return list.filter(r => r.managerUsername === user.username || r.empId === user.username);
  return list.filter(r => r.empId === user.username);
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const user = auth.user;
  const all = await getAllReports();
  let list = scopeReports(all, user);
  // Out of office (B4b): reports waiting on the managers this account covers for.
  const covering = (await activeGrants(auth.username)).filter(grant => covered(grant, { money: false, amount: null })).map(grant => grant.delegator);
  if (covering.length) {
    const ids = new Set(list.map(r => r.id));
    for (const r of all) {
      if (!ids.has(r.id) && r.status === 'Pending Manager Approval' && covering.includes(String(r.managerUsername)) && r.empId !== auth.username) list.push(r);
    }
  }
  const sp = req.nextUrl.searchParams;
  const eq = (v: string | null, field: (r: EmployeeWorkReport) => string) =>
    v ? list.filter(r => field(r) === v) : list;
  list = eq(sp.get('empId'), r => r.empId);
  list = eq(sp.get('dept'), r => r.empDept);
  list = eq(sp.get('manager'), r => r.managerUsername);
  list = eq(sp.get('status'), r => r.status);
  if (sp.get('type')) list = list.filter(r => r.periodType === sp.get('type'));
  if (sp.get('periodKey')) list = list.filter(r => r.periodKey === sp.get('periodKey'));
  if (sp.get('from')) list = list.filter(r => r.periodStart >= sp.get('from')!);
  if (sp.get('to')) list = list.filter(r => r.periodStart <= sp.get('to')!);
  return NextResponse.json(list);
}

/* 'daily' is the daily work report used by My Tasks & Daily Work. */
const VALID_PERIOD_TYPES: WorkReportPeriodType[] = ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'];

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const user = auth.user;
  try {
    const body = await req.json();
    const periodType = body?.periodType as WorkReportPeriodType;
    if (!VALID_PERIOD_TYPES.includes(periodType)) {
      return NextResponse.json({ error: 'periodType must be weekly, monthly, quarterly, or yearly' }, { status: 400 });
    }
    // Employees may only create their own drafts.
    const empId = isWorkReportAdmin(user) ? String(body.empId || user.username) : user.username;
    if (!isWorkReportAdmin(user) && body.empId && body.empId !== user.username) {
      return NextResponse.json({ error: 'Employees can only create their own reports' }, { status: 403 });
    }
    if (periodType === 'monthly' && !isWorkReportAdmin(user) && user.role === 'Manager') {
      // Managers submit reports too — no restriction.
    }

    const nowIso = new Date().toISOString();
    const period = typeof body.periodKey === 'string' && body.periodStart
      ? { periodKey: body.periodKey, periodLabel: String(body.periodLabel || body.periodKey), periodStart: String(body.periodStart), periodEnd: String(body.periodEnd || body.periodStart) }
      : periodFor(periodType);
    const all = await getAllReports();

    // Duplicate prevention for the chosen period (among active statuses).
    const dup = findDuplicate(all, { empId, periodType, periodKey: period.periodKey });
    if (dup) {
      return NextResponse.json({ error: `A ${periodType} report for this period already exists (${dup.reportNo})`, duplicate: dup }, { status: 409 });
    }

    const assignment = assignedManagerFor(body.empDept || user.dept, empId, (USERS as { username: string; managerUsername?: string }[]).find(u => u.username === empId)?.managerUsername || null);
    const empRecord = EMPLOYEES.find(e => e.id === empId);
    const year = new Date().getFullYear();

    const report: EmployeeWorkReport = {
      id: `WR-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      reportNo: nextReportNo(all, year),
      periodType,
      periodKey: period.periodKey,
      periodLabel: period.periodLabel,
      periodStart: period.periodStart,
      periodEnd: period.periodEnd,
      empId,
      empName: empRecord?.name || (USERS as { username: string; name: string }[]).find(u => u.username === empId)?.name || user.name,
      empDept: body.empDept || user.dept,
      designation: empRecord?.role || '',
      managerUsername: assignment.managerUsername,
      managerName: assignment.managerName,
      responsibilities: String(body.responsibilities || ''),
      activities: String(body.activities || ''),
      achievements: String(body.achievements || ''),
      pending: String(body.pending || ''),
      challenges: String(body.challenges || ''),
      planned: String(body.planned || ''),
      support: String(body.support || ''),
      remarks: String(body.remarks || ''),
      attachments: Array.isArray(body.attachments) ? body.attachments : [],
      status: 'Draft',
      history: [{
        id: `H-${Date.now().toString(36)}`, stage: 0, action: 'Draft Created',
        actor: user.username, actorName: user.name, actorRole: user.role,
        comment: '', date: nowIso, visibility: 'all',
      }],
      adminReviewedAt: null,
      adminReviewedBy: null,
      revisionCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await upsertReport(report);
    return NextResponse.json({ success: true, report }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}
