import type { SqlJsDatabase } from '@/lib/finance-store';

export const closeChecklist = [
  { id: 'bank', label: 'Bank accounts reconciled' },
  { id: 'invoices', label: 'Outstanding supplier and customer invoices reviewed' },
  { id: 'assets', label: 'Depreciation reviewed and posted where required' },
  { id: 'journals', label: 'Journals reviewed and ready to close' },
] as const;

export function isFinancePostingLocked(db: SqlJsDatabase, date: string): boolean {
  return db.exec(
    "SELECT 1 FROM fiscal_periods WHERE status IN ('Closed', 'Closing') AND startDate <= ? AND endDate >= ? LIMIT 1",
    [date, date],
  ).length > 0;
}
