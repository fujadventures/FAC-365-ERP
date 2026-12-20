import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb, queryAll } from '@/lib/db';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { canLinkJob, linkEmployee, myJobFor, type JobUser } from '@/lib/my-job';
import { str } from '@/lib/finance-store';
import { suggestJobCode } from '@/lib/job-suggest';

/**
 * GET /api/hr/my-job - my employee record, my job card, my manager and my KPIs,
 * plus (for HR) the employees still waiting for a card.
 */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const db = await getDb();
  const user = auth.user as JobUser;
  const result = myJobFor(db, user);
  const canLink = canLinkJob(user);
  return NextResponse.json({
    ...result,
    canLink,
    employees: canLink
      ? queryAll(db, 'employees').map(employee => ({
        id: str(employee.id), name: str(employee.name), dept: str(employee.dept),
        role: str(employee.role), jobCode: str(employee.jobCode),
        suggested: str(employee.jobCode) ? '' : suggestJobCode(employee.role),
      }))
      : [],
  });
}

/** POST /api/hr/my-job - { action: 'link', employeeId, jobCode } (HR only). */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json() as Record<string, unknown>;
    if (String(body.action || '') !== 'link') return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    const db = await getDb();
    const employee = linkEmployee(db, String(body.employeeId || ''), String(body.jobCode || ''), auth.user as JobUser);
    saveDb();
    return NextResponse.json({ success: true, employee });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The request failed.';
    const status = /not found/i.test(message) ? 404 : /only hr/i.test(message) ? 403 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
