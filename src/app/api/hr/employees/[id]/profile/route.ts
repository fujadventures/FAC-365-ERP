import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { getDb, queryAll, queryById } from '@/lib/db';
import { resolveHrScope } from '@/lib/hr-access';
import { recentQuarters, scorecardOf } from '@/lib/kpi-scorecard';
import { cardOf, managerOf } from '@/lib/my-job';
import { buildEmployeeProfile } from '@/lib/employee-profile';

/**
 * GET /api/hr/employees/:id/profile - one employee's profile summary.
 *
 * Read only. HR administration sees everyone; other accounts see their own
 * record and their team's, as the HR scope says. Salary figures are added
 * only for payroll staff and for the employee themself.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const scope = await resolveHrScope({ ...auth.user, username: auth.username } as Parameters<typeof resolveHrScope>[0]);
  const own = scope.ownEmpIds.map(String).includes(id);
  if (!scope.isHrAdmin && !scope.visibleEmpIds.map(String).includes(id)) {
    return NextResponse.json({ error: 'You do not have access to this employee.' }, { status: 403 });
  }
  const db = await getDb();
  const employee = queryById(db, 'employees', id);
  if (!employee) return NextResponse.json({ error: 'Employee not found.' }, { status: 404 });

  const employees = queryAll(db, 'employees');
  const managerCard = managerOf(cardOf(employee));
  const manager = managerCard ? employees.find(e => String(e.jobCode || '') === managerCard.code && String(e.id) !== id) ?? null : null;
  const scorecards = recentQuarters().map(period => scorecardOf(db, employee, period));

  const profile = buildEmployeeProfile(id, {
    employees,
    attendance: queryAll(db, 'attendance'),
    leaveRequests: queryAll(db, 'leave_requests'),
    leaveBalances: queryAll(db, 'leave_balances'),
    reviews: queryAll(db, 'performance_reviews'),
    documents: queryAll(db, 'employee_documents'),
    assets: queryAll(db, 'assets'),
    serviceRequests: queryAll(db, 'hr_service_requests'),
    docRequests: queryAll(db, 'hr_doc_requests'),
    activities: queryAll(db, 'hr_activities'),
    payroll: queryAll(db, 'payroll'),
  }, { includePay: scope.isPayrollStaff || own, scorecards, manager });

  return NextResponse.json({ profile, canEdit: scope.isHrAdmin }, { headers: { 'cache-control': 'no-store' } });
}
