import type { Database as SqlJsDatabase } from 'sql.js';
import { destinationRows } from '@/lib/destination-server';
import { accountList, expRecords, type Account } from '@/lib/exploration-server';
import { cashBalance, cashMoves, cashPosition } from '@/lib/finance-cash';
import { tableRows } from '@/lib/marketing-server';
import { centreMeetings } from '@/lib/workspace-calendar';
import { approvedMoney } from './budget';
import { centreOf, shift, type CentreData, type CentreSource } from './centre';
import { str, type DeptCtx, type DeptData, type Row } from './core';
import { addSources, dubaiDay, fiscalYearOf, readerOf } from './daily';
import { deptData } from './monthly';
import { periodKey, periodOf } from './period';
import { DEPT_DASHBOARDS } from './registry';
import { inUnit } from './work';

const NOT_LIVE = /cancel+ed|rejected|archived|completed?|closed/i;

/** The last time somebody of each department changed a record, from the two change logs. A department without a trace is left out. */
export function lastEntries(db: SqlJsDatabase, accounts: Account[]): Record<string, string> {
  const last: Record<string, string> = {};
  const read = (sql: string) => { try { return db.exec(sql)[0]?.values || []; } catch { return []; } };
  const rows = [...read('SELECT actor, MAX(at) FROM audit_changes GROUP BY actor'), ...read('SELECT actor, MAX(date) FROM admin_audit_logs GROUP BY actor')];
  for (const [actor, at] of rows) {
    const who = accounts.find(account => [account.username, account.name].some(name => str(name).trim().toLowerCase() === str(actor).trim().toLowerCase()));
    const when = Date.parse(str(at));
    if (!who || !Number.isFinite(when)) continue;
    const time = new Date(when).toISOString();
    for (const dept of Object.keys(DEPT_DASHBOARDS)) if (inUnit(who.dept, dept) && (last[dept] || '') < time) last[dept] = time;
  }
  return last;
}

/** What the ERP's log kept since yesterday; the page cuts it to today in Dubai. */
function todaysLog(db: SqlJsDatabase, today: string): Row[] {
  try { return db.exec('SELECT id, action, module, date FROM admin_audit_logs WHERE date >= ? ORDER BY date DESC LIMIT 500', [shift(today, -1)])[0]?.values.map(([id, action, module, date]) => ({ id, action, module, date })) || []; } catch { return []; }
}

/** Reads every department once for the General Manager. One that fails is shown as not available; the others stay. */
export async function centreSource(db: SqlJsDatabase, user: DeptCtx['user'], at = new Date()): Promise<CentreSource> {
  const today = dubaiDay(at), now = at.toISOString(), fiscalYear = fiscalYearOf(db);
  const ctx = (): DeptCtx & { period: NonNullable<ReturnType<typeof periodOf>> } => ({ today, now, fiscalYear, centre: true, user, period: periodOf(periodKey('month', today), today)! });
  const depts: Record<string, DeptData | null> = {};
  for (const dept of Object.keys(DEPT_DASHBOARDS)) {
    try { depts[dept] = deptData(db, dept, ctx()); }
    catch (cause) { depts[dept] = null; console.error('[centre] not read:', dept, cause instanceof Error ? cause.message : ''); }
  }
  const whole = ctx();
  addSources(db, 'centre', whole);
  const { cash, banks } = cashPosition(db, today);
  const { opening, moves } = cashMoves(db);
  return {
    today, now: at.getTime(), depts,
    destination: destinationRows(db),
    missions: tableRows(db, 'exploration_missions'), teams: expRecords(db, 'team'), fieldIncidents: expRecords(db, 'incident'),
    events: tableRows(db, 'events').filter(event => !Number(event.softDeleted || 0) && !NOT_LIVE.test(str(event.status))), permits: tableRows(db, 'event_permits'),
    budget: approvedMoney(readerOf(db), whole, 'all'),
    cash: { now: cash, before: cash === null ? 0 : cashBalance(db, shift(today, -7)), banks },
    lastEntry: lastEntries(db, await accountList()), log: todaysLog(db, today), meetings: centreMeetings(db, user, today),
    rows: {
      milestones: tableRows(db, 'event_milestones'), leads: tableRows(db, 'crm_leads'), checks: tableRows(db, 'asset_inspections'), sessions: tableRows(db, 'training_batches'), seats: tableRows(db, 'training_enrollments'),
      licences: tableRows(db, 'permits'), projects: tableRows(db, 'projects'), tickets: tableRows(db, 'tickets'), letters: tableRows(db, 'admin_letters'), opening, moves,
    },
  };
}
export const centreNow = async (db: SqlJsDatabase, user: DeptCtx['user'], at = new Date()): Promise<CentreData> => centreOf(await centreSource(db, user, at));
