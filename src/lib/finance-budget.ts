/**
 * Budget Management figures — pure, no fetching (prototype 03-Finance--budgets.html).
 * Statuses the ERP does not keep are simply absent from the counts; nothing is invented.
 */

export type BudgetRow = {
  department: string;
  fiscalYear?: number | string;
  totalAllocated: number;
  pendingAmount?: number;
  usedAmount: number;
  remainingAmount: number;
  status?: string;
};

export const BUDGET_STATUSES = ['Draft', 'Submitted', 'Active', 'Frozen', 'Closed', 'Rejected'] as const;
export type BudgetStatus = typeof BUDGET_STATUSES[number];

const num = (value: number | undefined) => (Number.isFinite(value as number) ? (value as number) : 0);

/** Whole-percent utilisation, clamped for the bar. */
export function usedPercent(row: Pick<BudgetRow, 'totalAllocated' | 'usedAmount'>): number {
  const allocated = num(row.totalAllocated);
  if (allocated <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((num(row.usedAmount) / allocated) * 100)));
}

export function remainingOf(row: Pick<BudgetRow, 'totalAllocated' | 'usedAmount' | 'pendingAmount' | 'remainingAmount'>): number {
  if (Number.isFinite(row.remainingAmount)) return num(row.remainingAmount);
  return num(row.totalAllocated) - num(row.usedAmount) - num(row.pendingAmount);
}

export type StatusCounts = Record<BudgetStatus | 'other', number> & { total: number };

/** How many rows sit in each prototype status. A row with no status counts as 'other'. */
export function statusCounts(rows: BudgetRow[]): StatusCounts {
  const counts = { total: rows.length, other: 0 } as StatusCounts;
  for (const status of BUDGET_STATUSES) counts[status] = 0;
  for (const row of rows) {
    const key = (row.status || '') as BudgetStatus;
    if ((BUDGET_STATUSES as readonly string[]).includes(key)) counts[key] += 1;
    else counts.other += 1;
  }
  return counts;
}

export function totals(rows: BudgetRow[]) {
  return rows.reduce((sum, row) => ({
    allocated: sum.allocated + num(row.totalAllocated),
    committed: sum.committed + num(row.pendingAmount),
    used: sum.used + num(row.usedAmount),
    remaining: sum.remaining + remainingOf(row),
  }), { allocated: 0, committed: 0, used: 0, remaining: 0 });
}

/** One row per department: several budget lines for the same department are added up. */
export function byDepartment(rows: BudgetRow[]) {
  const map = new Map<string, BudgetRow>();
  for (const row of rows) {
    const key = row.department || '—';
    const current = map.get(key);
    if (!current) {
      map.set(key, { ...row, department: key });
      continue;
    }
    current.totalAllocated = num(current.totalAllocated) + num(row.totalAllocated);
    current.usedAmount = num(current.usedAmount) + num(row.usedAmount);
    current.pendingAmount = num(current.pendingAmount) + num(row.pendingAmount);
    current.remainingAmount = remainingOf(current) + remainingOf(row);
    if (!current.fiscalYear) current.fiscalYear = row.fiscalYear;
  }
  return [...map.values()].sort((a, b) => a.department.localeCompare(b.department));
}

export function filterBudgets(rows: BudgetRow[], status: string, query: string): BudgetRow[] {
  const needle = query.trim().toLowerCase();
  return rows.filter(row => {
    if (status && (row.status || '') !== status) return false;
    if (!needle) return true;
    return `${row.department} ${row.fiscalYear ?? ''} ${row.status ?? ''}`.toLowerCase().includes(needle);
  });
}
