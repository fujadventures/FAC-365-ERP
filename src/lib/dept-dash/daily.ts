import type { Database as SqlJsDatabase } from 'sql.js';
import { getDb, queryAll, saveDb, tableColumns } from '@/lib/db';
import { eventFinanceSnapshot } from '@/lib/event-finance';
import { cashPosition } from '@/lib/finance-cash';
import { planGlance } from '@/lib/it-plan-server';
import { budgetLineRows, lposOutside } from '@/lib/org-records';
import { stRecords, strategyRows } from '@/lib/strategy-server';
import type { DayFigures, DeptCtx, Reader, Row } from './core';
import { periodFor, periodOf } from './period';
import { DEPT_DASHBOARDS } from './registry';

/*
 * Keeps the figures of every department dashboard once a day, so next month can
 * be compared with this one. One row a department a day, renewed each hour while
 * the server runs, so the row holds the last known position of that day. Only
 * today's row is ever written; earlier days are never changed or filled in.
 */
export const dubaiDay = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

export const readerOf = (db: SqlJsDatabase): Reader => (table, fields): Row[] => {
  const cols = tableColumns(db, table).filter(c => fields.includes(c));
  if (!cols.length) return [];
  const r = db.exec(`SELECT ${cols.map(c => '"' + c + '"').join(',')} FROM "${table}"`);
  return (r[0]?.values || []).map(v => Object.fromEntries(r[0].columns.map((c, i) => [c, v[i]])));
};
export function fiscalYearOf(db: SqlJsDatabase): number {
  try { const year = Number(db.exec("SELECT value FROM erp_settings WHERE key='fiscalYear'")[0]?.values?.[0]?.[0]); if (year > 2000 && year < 2100) return year; } catch { /* the running year */ }
  return Number(dubaiDay().slice(0, 4));
}
/** What a builder cannot work out from its tables alone: the plans of Strategy and IT, and money by the rule of the module that owns it. */
export function addSources(db: SqlJsDatabase, dept: string, ctx: DeptCtx) {
  const period = periodFor(ctx);
  ctx.money = { committed: new Map(budgetLineRows(db).map(line => [line.id, line.committed])), outside: lposOutside(db, String(ctx.fiscalYear)) };
  if (dept === 'finance') ctx.cash = cashPosition(db, ctx.today);
  if (dept === 'events') {
    const finance = eventFinanceSnapshot(db);
    ctx.eventMoney = new Map(queryAll(db, 'events').map(event => {
      const { allocation, totals } = finance.detail(String(event.id));
      return [String(event.id), { budget: allocation?.status === 'Approved' ? totals.budget : 0, spent: totals.actual }];
    }));
  }
  if (dept === 'strategy') ctx.plan = { ...strategyRows(db, ctx.today), changes: stRecords(db, 'change') };
  if (dept === 'it') ctx.itPlan = planGlance(db, ctx.today, period.running ? ctx.today : period.to);
}

/**
 * Cards whose rule was corrected in December 2026. They are kept under a new
 * name, so a figure kept by the old rule is never compared with a new one.
 */
const CORRECTED: Record<string, string[]> = { finance: ['budget', 'commit', 'actual', 'avail', 'cash', 'payable'], events: ['budget', 'spent'], projects: ['done'], marketing: ['active', 'budget', 'spent', 'approvals'], hr: ['docs'], it: ['breach'], services: ['event'], training: ['certs'] };
const NEW_RULE = '@2';
const keptName = (dept: string, key: string) => (CORRECTED[dept]?.includes(key) ? key + NEW_RULE : key);
const comparable = (dept: string, figures: Record<string, number>) => Object.fromEntries(Object.entries(figures)
  .filter(([key]) => !CORRECTED[dept]?.includes(key)).map(([key, value]) => [key.replace(NEW_RULE, ''), value]));

export function keptFigures(db: SqlJsDatabase, dept: string, from: string, to: string): DayFigures[] {
  const rows = db.exec('SELECT date, fiscalYear, figures FROM dept_daily_figures WHERE dept = ? AND date >= ? AND date <= ? ORDER BY date', [dept, from, to])[0]?.values || [];
  return rows.flatMap(([date, fiscalYear, figures]) => { try { return [{ date: String(date), fiscalYear: Number(fiscalYear), figures: comparable(dept, JSON.parse(String(figures))) }]; } catch { return []; } });
}

/** Writes today's row of each department; returns how many rows changed. A department that cannot be read is left out, never written as zero. */
export function keepToday(db: SqlJsDatabase, today: string, now: string): number {
  const read = readerOf(db);
  const fiscalYear = fiscalYearOf(db);
  let changed = 0;
  for (const [dept, entry] of Object.entries(DEPT_DASHBOARDS)) {
    try {
      const ctx: DeptCtx = { today, now, fiscalYear, period: periodOf(today.slice(0, 7), today)!, centre: true, user: { username: 'system', name: 'System', dept: 'Management', role: 'Super Admin' } };
      addSources(db, dept, ctx);
      const figures = JSON.stringify(Object.fromEntries(entry.build(read, ctx).kpis.flatMap(k => (k.raw === undefined ? [] : [[keptName(dept, k.key), k.raw]]))));
      const old = db.exec('SELECT fiscalYear, figures FROM dept_daily_figures WHERE date = ? AND dept = ?', [today, dept])[0]?.values[0];
      if (old && Number(old[0]) === fiscalYear && old[1] === figures) continue;
      db.run('INSERT INTO dept_daily_figures (date, dept, fiscalYear, figures, updatedAt) VALUES (?, ?, ?, ?, ?) ON CONFLICT(date, dept) DO UPDATE SET fiscalYear = excluded.fiscalYear, figures = excluded.figures, updatedAt = excluded.updatedAt', [today, dept, fiscalYear, figures, now]);
      changed++;
    } catch (cause) { console.error('[dashboards] daily figures not kept for', dept, cause instanceof Error ? cause.message : ''); }
  }
  return changed;
}

export async function runDailyFigures(now = new Date()) {
  const db = await getDb();
  const changed = keepToday(db, dubaiDay(now), now.toISOString());
  if (changed) saveDb();
  return changed;
}
let started = false;
/** Inside the ERP server: shortly after it starts, then every hour. */
export function startDailyFigures(every = 60 * 60 * 1000) {
  if (started) return;
  started = true;
  const tick = async () => {
    await runDailyFigures().catch(cause => console.error('[dashboards] daily figures failed:', cause));
    await import('./monthly').then(monthly => monthly.runMonthlyReports()).catch(cause => console.error('[dashboards] monthly reports failed:', cause));
  };
  setTimeout(tick, 150 * 1000).unref?.();
  setInterval(tick, every).unref?.();
}
