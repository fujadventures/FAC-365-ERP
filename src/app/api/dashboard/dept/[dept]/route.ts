import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { hasOrganizationAccess } from '@/lib/access-policy';
import { accountList, explorationDoors } from '@/lib/exploration-server';
import { DEPT_DASHBOARDS, mayReadDept } from '@/lib/dept-dash/registry';
import { periodKey, periodOf } from '@/lib/dept-dash/period';
import { dubaiDay, fiscalYearOf } from '@/lib/dept-dash/daily';
import { personDecisions } from '@/lib/dept-dash/decisions';
import { inboxFor } from '@/lib/approval-inbox';
import { canonicalBudgetDept } from '@/lib/budget-plan';
import { inUnit } from '@/lib/dept-dash/work';
import { workOf } from '@/lib/dept-dash/work-source';
import { awayToday, decidedBy } from '@/lib/dept-dash/today';
import { destinationTv, tvOf } from '@/lib/dept-dash/tv';
import { destinationRows } from '@/lib/destination-server';
import { deptData, mayReadSaved, savedReport, savedReports } from '@/lib/dept-dash/monthly';

/**
 * Department dashboard figures, read-only. One route for every department;
 * the registry names which departments' accounts may read each one.
 * ?view=tv gives the figures a TV on the wall may show.
 * ?saved=2026-12 gives the report the ERP kept of that month, to managers.
 */
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store, max-age=0', Vary: 'Cookie, Authorization' };

export async function GET(req: NextRequest, { params }: { params: Promise<{ dept: string }> }) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const { dept } = await params;
  const entry = DEPT_DASHBOARDS[dept];
  if (!entry) return NextResponse.json({ error: 'Unknown department dashboard.' }, { status: 404, headers });
  const user = auth.user;
  // The Exploration manager is named by job title and may sit in another department.
  const byTitle = async () => dept === 'exploration' && explorationDoors(await getDb(), { ...user, username: auth.username }).includes(dept);
  const titled = await byTitle();
  if (!mayReadDept(user, dept) && !titled) return NextResponse.json({ error: 'This dashboard is restricted to its department.' }, { status: 403, headers });
  const saved = mayReadSaved(user, dept, titled);
  const month = req.nextUrl.searchParams.get('saved');
  try {
    const db = await getDb();
    if (month !== null) {
      if (!saved) return NextResponse.json({ error: 'Saved reports are for the manager of the department.' }, { status: 403, headers });
      const report = savedReport(db, dept, month);
      return report ? NextResponse.json(report, { headers }) : NextResponse.json({ error: 'There is no saved report for this month.' }, { status: 404, headers });
    }
    const fiscalYear = fiscalYearOf(db);
    const today = dubaiDay();
    const period = periodOf(req.nextUrl.searchParams.get('period') || periodKey('month', today), today);
    if (!period) return NextResponse.json({ error: 'Choose a month, quarter or year that has started.' }, { status: 400, headers });
    const now = new Date().toISOString();
    const reader = { username: auth.username, name: String(user.name || ''), dept: String(user.dept || ''), role: String(user.role || '') };
    const figures = deptData(db, dept, { today, now, period, fiscalYear, centre: hasOrganizationAccess(user), user: reader });
    if (req.nextUrl.searchParams.get('view') === 'tv') {
      const tv = dept === 'destination' ? destinationTv(figures, destinationRows(db), Date.parse(now)) : tvOf(figures);
      return tv ? NextResponse.json({ ...tv, at: now }, { headers }) : NextResponse.json({ error: 'This dashboard has no TV screen, because its figures are money.' }, { status: 404, headers });
    }
    const manages = hasOrganizationAccess(user) || titled || (/manager|supervisor/i.test(String(user.role || '')) && entry.budgetDepts.includes(canonicalBudgetDept(user.dept)));
    const inbox = await inboxFor(reader);
    const data = personDecisions(figures, inbox, manages);
    data.member = inUnit(user.dept, dept) || titled;
    // Somebody who only reads the figures of another department gets no list of its work.
    if (manages || data.member) {
      const accounts = await accountList();
      data.work = await workOf(db, dept, reader, accounts, manages, today, now);
      if (data.work.unit) {
        data.work.unit.away = awayToday(db, dept, today);
        data.decided = decidedBy(db, dept, auth.username, new Set(inbox.map(item => String(item.key))), accounts, today);
      }
    }
    if (saved) data.saved = savedReports(db, dept);
    return NextResponse.json(data, { headers });
  } catch (e) {
    console.error('[dept-dashboard] data unavailable', dept, e instanceof Error ? e.message : '');
    return NextResponse.json({ error: 'Dashboard data unavailable. Please retry.' }, { status: 503, headers });
  }
}
