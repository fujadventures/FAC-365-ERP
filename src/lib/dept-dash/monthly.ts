import type { Database as SqlJsDatabase } from 'sql.js';
import { hasOrganizationAccess, type AccessActor } from '@/lib/access-policy';
import { canonicalBudgetDept } from '@/lib/budget-plan';
import { getDb, saveDb } from '@/lib/db';
import { accountList } from '@/lib/exploration-server';
import { tell } from '@/lib/workspace-summaries';
import { buildBudgetSnapshot } from './budget';
import type { DeptCtx, DeptData, L } from './core';
import { addSources, dubaiDay, keptFigures, readerOf } from './daily';
import { choices, periodOf, periodWords, type Period } from './period';
import { DEPT_DASHBOARDS, mayReadDept } from './registry';

/*
 * The monthly report of every department, made by the ERP in the first week of
 * the next month. It is written once and never changed: what a manager reads in
 * June about January is what the ERP knew when January closed.
 */
const FIRST_DAYS = 7;
const KEPT = 24;

/** A department dashboard for one period, the same for the page and for the kept report. */
export function deptData(db: SqlJsDatabase, dept: string, ctx: DeptCtx & { period: Period }): DeptData {
  const entry = DEPT_DASHBOARDS[dept];
  const { period } = ctx;
  const read = readerOf(db);
  addSources(db, dept, ctx);
  ctx.history = keptFigures(db, dept, period.spans[0].from, period.to);
  const data = periodWords(entry.build(read, ctx), period);
  data.period = { key: period.key, grain: period.grain, name: period.name, running: period.running, choices: choices(period.grain, ctx.today).map(({ key, name }) => ({ key, name })) };
  data.budget = buildBudgetSnapshot(read, ctx, entry.budgetDepts, data.title, dept === 'finance' ? '/finance/budget' : 'my-budget');
  return data;
}

/** Makes last month's reports that are not there yet. A department that cannot be read is tried again later. */
export function keepMonth(db: SqlJsDatabase, today: string, now: string): { dept: string; title: L; name: L }[] {
  if (Number(today.slice(8, 10)) > FIRST_DAYS) return [];
  const month = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, 0)).toISOString().slice(0, 7);
  const made: ReturnType<typeof keepMonth> = [];
  for (const [dept, entry] of Object.entries(DEPT_DASHBOARDS)) {
    if (db.exec('SELECT 1 FROM dept_monthly_reports WHERE month = ? AND dept = ?', [month, dept]).length) continue;
    try {
      // As the manager of the department sees it, so nothing of another desk gets into the report.
      const data = deptData(db, dept, { today, now, fiscalYear: Number(month.slice(0, 4)), period: periodOf(month, today)!, centre: false, user: { username: 'system', name: 'System', dept: entry.aliases[0], role: 'Manager' } });
      data.period!.choices = [];
      db.run('INSERT INTO dept_monthly_reports (month, dept, data, createdAt) VALUES (?, ?, ?, ?)', [month, dept, JSON.stringify(data), now]);
      made.push({ dept, title: data.title, name: data.period!.name });
    } catch (cause) { console.error('[dashboards] monthly report not made for', dept, cause instanceof Error ? cause.message : ''); }
  }
  return made;
}

/** Managers read the kept reports of the dashboards they may open. `byTitle`: a manager named in the job title. */
export const mayReadSaved = (user: AccessActor, dept: string, byTitle = false) => hasOrganizationAccess(user) || byTitle || (mayReadDept(user, dept) && /manager|admin/i.test(String(user.role || '')));

export function savedReports(db: SqlJsDatabase, dept: string): NonNullable<DeptData['saved']> {
  const rows = db.exec('SELECT month, createdAt FROM dept_monthly_reports WHERE dept = ? ORDER BY month DESC LIMIT ?', [dept, KEPT])[0]?.values || [];
  return rows.map(([month, at]) => ({ key: String(month), name: periodOf(String(month), '9999-12-31')!.name, madeOn: dubaiDay(new Date(String(at))) }));
}
export function savedReport(db: SqlJsDatabase, dept: string, month: string): DeptData | null {
  const raw = db.exec('SELECT data FROM dept_monthly_reports WHERE dept = ? AND month = ?', [dept, month])[0]?.values[0]?.[0];
  return raw ? JSON.parse(String(raw)) as DeptData : null;
}

export async function runMonthlyReports(today = dubaiDay(), now = new Date().toISOString()): Promise<number> {
  const db = await getDb();
  const made = keepMonth(db, today, now);
  if (!made.length) return 0;
  saveDb();
  const title = { en: 'Monthly report', ar: 'التقرير الشهري' };
  const { name } = made[0];
  const key = `monthly-report:${today.slice(0, 7)}`;
  for (const person of await accountList()) try {
    if (hasOrganizationAccess(person)) await tell(person.username, 'monthly-report', title, { en: `${name.en} is ready for ${made.length} departments. Open a department to read it.`, ar: `${name.ar} جاهز لعدد ${made.length} من الإدارات. افتح الإدارة لقراءته.` }, '/', key);
    else if (/^manager$/i.test(String(person.role || ''))) for (const one of made) {
      if (DEPT_DASHBOARDS[one.dept].budgetDepts.includes(canonicalBudgetDept(person.dept))) await tell(person.username, 'monthly-report', title, { en: `${one.title.en}, ${name.en} is ready.`, ar: `${one.title.ar}، ${name.ar} جاهز.` }, `/${one.dept}#saved-reports`, `${key}:${one.dept}`);
    }
  } catch (cause) { console.error('[dashboards] an alert about a monthly report was not saved:', cause instanceof Error ? cause.message : ''); }
  return made.length;
}
