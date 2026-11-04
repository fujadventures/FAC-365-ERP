/**
 * Period-lock guard for finance write routes.
 *
 * Prevents mutations into closed fiscal periods, which is required for
 * enterprise-grade financial integrity. Once a period is closed, no new
 * journal entries, invoices, payments, or asset movements may be backdated
 * into it.
 *
 * Usage:
 *   import { enforcePeriodLock } from '@/lib/finance-period-lock';
 *   const db = await getDb();
 *   await enforcePeriodLock(db, '2026-07-15'); // throws if period is closed
 */
import { getDb } from '@/lib/db';
import { rows } from '@/lib/finance-store';

export interface PeriodLockResult {
  closed: boolean;
  periodId: string | null;
  periodName: string | null;
  closedAt: string | null;
  closedBy: string | null;
}

/**
 * Check whether a given date falls inside a closed fiscal period.
 * Throws an Error if the date is inside a closed period.
 */
export async function enforcePeriodLock(date: string): Promise<PeriodLockResult> {
  const db = await getDb();
  const periods = await rows<{ id: string; name: string; startDate: string; endDate: string; status: string; closedAt: string | null; closedBy: string | null }>(db, 'fiscal_periods');

  const target = date.slice(0, 10);
  for (const p of periods) {
    if (str(p.status) !== 'Closed') continue;
    if (target >= str(p.startDate) && target <= str(p.endDate)) {
      const err = new Error(
        `Period "${str(p.name)}" (${str(p.startDate)} to ${str(p.endDate)}) is closed. ` +
        `Cannot write transactions dated ${target}. Reopen the period first.`
      );
      (err as any).periodId = str(p.id);
      (err as any).periodName = str(p.name);
      (err as any).closedAt = str(p.closedAt) || null;
      (err as any).closedBy = str(p.closedBy) || null;
      throw err;
    }
  }

  // No closed period contains this date
  return { closed: false, periodId: null, periodName: null, closedAt: null, closedBy: null };
}

function str(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v);
}
