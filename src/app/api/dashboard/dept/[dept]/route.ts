import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { getDb, tableColumns } from '@/lib/db';
import { hasOrganizationAccess } from '@/lib/access-policy';
import { explorationDoors } from '@/lib/exploration-server';
import { DEPT_DASHBOARDS, mayReadDept } from '@/lib/dept-dash/registry';
import type { DeptCtx, Row } from '@/lib/dept-dash/core';
import { buildBudgetSnapshot } from '@/lib/dept-dash/budget';
import { choices, periodKey, periodOf, periodWords } from '@/lib/dept-dash/period';
import { planGlance } from '@/lib/it-plan-server';
import { stRecords, strategyRows } from '@/lib/strategy-server';

/**
 * Department dashboard figures, read-only. One route for every department;
 * the registry names which departments' accounts may read each one.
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
  if (!mayReadDept(user, dept) && !(await byTitle())) return NextResponse.json({ error: 'This dashboard is restricted to its department.' }, { status: 403, headers });
  try {
    const db = await getDb();
    const read = (table: string, fields: string[]): Row[] => {
      const cols = tableColumns(db, table).filter(c => fields.includes(c));
      if (!cols.length) return [];
      const r = db.exec(`SELECT ${cols.map(c => '"' + c + '"').join(',')} FROM "${table}"`);
      return (r[0]?.values || []).map(v => Object.fromEntries(r[0].columns.map((c, i) => [c, v[i]])));
    };
    let fiscalYear = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric' }).format(new Date()));
    try { const fy = Number(db.exec("SELECT value FROM erp_settings WHERE key='fiscalYear'")[0]?.values?.[0]?.[0]); if (fy > 2000 && fy < 2100) fiscalYear = fy; } catch { /* default year */ }
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const period = periodOf(req.nextUrl.searchParams.get('period') || periodKey('month', today), today);
    if (!period) return NextResponse.json({ error: 'Choose a month, quarter or year that has started.' }, { status: 400, headers });
    const ctx: DeptCtx = {
      today, period, fiscalYear, centre: hasOrganizationAccess(user),
      user: { username: auth.username, name: String(user.name || ''), dept: String(user.dept || ''), role: String(user.role || '') },
    };
    if (dept === 'strategy') ctx.plan = { ...strategyRows(db, today), changes: stRecords(db, 'change') };
    if (dept === 'it') ctx.itPlan = planGlance(db, today, period.running ? today : period.to);
    const data = periodWords(entry.build(read, ctx), period);
    data.period = { key: period.key, grain: period.grain, name: period.name, running: period.running, choices: choices(period.grain, today).map(({ key, name }) => ({ key, name })) };
    data.budget = buildBudgetSnapshot(read, ctx, entry.budgetDepts, data.title, dept === 'finance' ? '/finance/budget' : 'my-budget');
    return NextResponse.json(data, { headers });
  } catch (e) {
    console.error('[dept-dashboard] data unavailable', dept, e instanceof Error ? e.message : '');
    return NextResponse.json({ error: 'Dashboard data unavailable. Please retry.' }, { status: 503, headers });
  }
}
