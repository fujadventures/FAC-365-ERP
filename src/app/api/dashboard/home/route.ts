import { NextRequest, NextResponse } from 'next/server';
import { hasOrganizationAccess } from '@/lib/access-policy';
import { authenticate } from '@/lib/auth';
import { getDb, tableColumns } from '@/lib/db';
import { buildHome, type HomeRow } from '@/lib/home-dashboard';
import { lposOutside } from '@/lib/org-records';

/**
 * Figures for the Home dashboard that are not already in the client store:
 * budgets, purchase orders, event deadlines, the finance calendar and the
 * approvals waiting in HR and Assets. Read-only. The organization (Super Admin and
 * the managers of Management) sees the whole Centre; everyone else, a department
 * manager too, sees their own unit only.
 */
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store, max-age=0', Vary: 'Cookie, Authorization' };

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const user = auth.user;
    const centre = hasOrganizationAccess(user);
    const db = await getDb();
    const read = (table: string, fields: string[]): HomeRow[] | null => {
      const cols = tableColumns(db, table).filter(c => fields.includes(c));
      if (!cols.length) return null;
      const r = db.exec(`SELECT ${cols.map(c => '"' + c + '"').join(',')} FROM "${table}"`);
      return (r[0]?.values || []).map(v => Object.fromEntries(r[0].columns.map((c, i) => [c, v[i]])));
    };
    let milestones: HomeRow[] | null = null;
    try {
      const r = db.exec(`SELECT m.title, m.dueDate, m.status, e.title AS eventTitle, e.dept AS dept, COALESCE(e.softDeleted,0) AS softDeleted
        FROM event_milestones m JOIN events e ON e.id = m.eventId`);
      milestones = (r[0]?.values || []).map(v => Object.fromEntries(r[0].columns.map((c, i) => [c, v[i]])));
    } catch { milestones = null; }
    let fiscalYear = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric' }).format(new Date()));
    try { const fy = Number(db.exec("SELECT value FROM erp_settings WHERE key='fiscalYear'")[0]?.values?.[0]?.[0]); if (fy > 2000 && fy < 2100) fiscalYear = fy; } catch { /* default year */ }
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const data = buildHome({
      budgets: read('finance_budgets', ['dept', 'department', 'fiscalYear', 'allocated', 'totalAllocated', 'spent', 'usedAmount', 'status', 'isDeleted']),
      paidOutside: [...lposOutside(db, String(fiscalYear))].map(([dept, sum]) => ({ dept, amount: sum.paid })),
      lpos: read('lpos', ['dept', 'amount', 'status', 'date', 'isDeleted']),
      milestones,
      calendar: centre ? read('finance_calendar', ['date', 'type', 'dept', 'isDeleted']) : null,
      leave: read('leave_requests', ['id', 'empName', 'dept', 'type', 'status', 'appliedDate', 'submittedDate']),
      assetRequests: read('asset_requests', ['id', 'empName', 'dept', 'assetType', 'assetCat', 'status', 'submittedDate']),
      serviceRequests: read('hr_service_requests', ['id', 'empName', 'dept', 'type', 'status', 'submittedDate']),
      projects: read('projects', ['dept', 'status', 'softDeleted']),
      letters: centre ? read('admin_letters', ['status']) : null,
    }, { today, fiscalYear, dept: centre ? null : (user.dept || '__none__') });
    return NextResponse.json({ ...data, scope: centre ? 'centre' : 'unit', dept: user.dept || '' }, { headers });
  } catch {
    console.error('[home-dashboard] data unavailable');
    return NextResponse.json({ error: 'Dashboard data unavailable. Please retry.' }, { status: 503, headers });
  }
}
