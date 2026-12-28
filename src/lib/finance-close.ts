import type { SqlJsDatabase } from '@/lib/finance-store';

export const closeChecklist = [
  { id: 'bank', label: 'Bank accounts reconciled' },
  { id: 'invoices', label: 'Outstanding supplier and customer invoices reviewed' },
  { id: 'assets', label: 'Depreciation reviewed and posted where required' },
  { id: 'vat', label: 'VAT figures of the period reviewed' },
  { id: 'journals', label: 'Journals reviewed and ready to close' },
] as const;

export function isFinancePostingLocked(db: SqlJsDatabase, date: string): boolean {
  return db.exec(
    "SELECT 1 FROM fiscal_periods WHERE status IN ('Closed', 'Closing') AND startDate <= ? AND endDate >= ? LIMIT 1",
    [date, date],
  ).length > 0;
}

/* ── The month-end panel ───────────────────────────────────────────────── */

export type CloseTask = typeof closeChecklist[number]['id'];
export interface CloseEvidence {
  bank: number; supplierInvoices: number; customerInvoices: number; depreciationDrafts: number; depreciationPosted: number; journalDrafts: number;
  /** Drafts among `journalDrafts` that the ERP made from a repeating journal. */
  repeatingDrafts: number;
  /** VAT entries of the period that still need a look. */
  vat: number;
}
export interface CloseStep { id: CloseTask; done: boolean; checkedBy: string; checkedAt: string; /** What stops this step, counted. */ open: number }

/** The five steps. A tick counts only while nothing that stops the close is open under it. */
export function closeSteps(checklist: { task: string; checkedBy?: string; checkedAt?: string }[], evidence?: CloseEvidence): CloseStep[] {
  const stops: Partial<Record<CloseTask, number>> = { bank: evidence?.bank, assets: evidence?.depreciationDrafts, journals: evidence?.journalDrafts };
  return closeChecklist.map(({ id }) => {
    const check = checklist.find(item => item.task === id), open = Number(stops[id] || 0);
    return { id, done: !!check && !open, checkedBy: check?.checkedBy || '', checkedAt: check?.checkedAt || '', open };
  });
}

/** A month is closed by this day of the next one. */
export const CLOSE_DAY = 5;
export const isMonth = (value: unknown): value is string => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(value ?? ''));
const iso = (year: number, month: number, date: number) => new Date(Date.UTC(year, month, date)).toISOString().slice(0, 10);
export function monthDays(month: string) {
  const [year, no] = month.split('-').map(Number);
  return { month, first: `${month}-01`, last: iso(year, no, 0), due: iso(year, no, CLOSE_DAY) };
}
export const nextMonth = (month: string, by = 1) => { const [year, no] = month.split('-').map(Number); return iso(year, no - 1 + by, 1).slice(0, 7); };
export const monthName = (month: string) => new Date(`${month}-01`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
type Period = { periodType?: unknown; startDate?: unknown; endDate?: unknown; status?: unknown };
/** The period that is exactly this month. */
export const periodOf = <T extends Period>(periods: T[], month: string) => periods.find(period => !/year|annual|quarter/i.test(String(period.periodType || '')) && period.startDate === `${month}-01` && period.endDate === monthDays(month).last);
/** Last month while it is still to be closed: until its day, and after that when somebody has started it. Otherwise this month. */
export function monthToClose(today: string, periods: Period[]) {
  const current = today.slice(0, 7), before = nextMonth(current, -1), started = periodOf(periods, before);
  const waiting = started ? started.status !== 'Closed' : Number(today.slice(8, 10)) <= CLOSE_DAY;
  return monthDays(waiting ? before : current);
}
