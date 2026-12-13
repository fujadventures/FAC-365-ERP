/**
 * Organization overview figures — pure, no fetching
 * (prototype 01-Organization.html).
 *
 * The prototype's year-on-year deltas (+6.2% vs last year) have no history in
 * the ERP, so they are not produced here. Everything else is derived from the
 * records the caller passes in.
 */

export type DeptRow = {
  department: string;
  head?: string;
  open?: number;
  allocated: number;
  used: number;
  status?: string;
};

export type BudgetItem = { department: string; totalAllocated: number; usedAmount: number };

const num = (value: number | undefined) => (Number.isFinite(value as number) ? (value as number) : 0);

export function usedPercent(row: { allocated: number; used: number }): number {
  if (num(row.allocated) <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((num(row.used) / num(row.allocated)) * 100)));
}

/** Share of the organisation budget per department, largest first. */
export function budgetSplit(budgets: BudgetItem[], limit = 5) {
  const byDept = new Map<string, number>();
  for (const budget of budgets) {
    byDept.set(budget.department, (byDept.get(budget.department) ?? 0) + num(budget.totalAllocated));
  }
  const total = [...byDept.values()].reduce((sum, value) => sum + value, 0);
  const rows = [...byDept.entries()]
    .map(([department, amount]) => ({
      department,
      amount,
      share: total > 0 ? Math.round((amount / total) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);
  if (rows.length <= limit) return { total, rows };
  const head = rows.slice(0, limit - 1);
  const others = rows.slice(limit - 1);
  const othersAmount = others.reduce((sum, row) => sum + row.amount, 0);
  return {
    total,
    rows: [
      ...head,
      {
        department: 'Others',
        amount: othersAmount,
        share: total > 0 ? Math.round((othersAmount / total) * 100) : 0,
      },
    ],
  };
}

/** Monthly spend with the running percentage used by the "Spend vs budget" chart. */
export function spendSeries(monthly: { month: number; expenses: number }[] | undefined) {
  const rows = [...(monthly ?? [])].sort((a, b) => a.month - b.month);
  const yearTotal = rows.reduce((sum, row) => sum + num(row.expenses), 0);
  let running = 0;
  return rows.map(row => {
    running += num(row.expenses);
    return {
      month: row.month,
      amount: num(row.expenses),
      cumulative: yearTotal > 0 ? Math.round((running / yearTotal) * 100) : 0,
    };
  });
}

/** Departments sorted by what needs attention: risk first, then open work, then usage. */
const riskRank = (status?: string) => (/risk/i.test(status || '') ? 0 : /watch/i.test(status || '') ? 1 : 2);

export function scorecard(rows: DeptRow[]) {
  return [...rows].sort((a, b) =>
    riskRank(a.status) - riskRank(b.status)
    || num(b.open) - num(a.open)
    || usedPercent(b) - usedPercent(a));
}

/** Days until a deadline; null when the date is unusable. */
export function daysLeft(date: string, today: string): number | null {
  const from = new Date(today + 'T12:00:00Z');
  const to = new Date(date + 'T12:00:00Z');
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return null;
  return Math.round((to.getTime() - from.getTime()) / 86400000);
}

export function deadlineLabel(date: string, today: string): string {
  const days = daysLeft(date, today);
  if (days === null) return '—';
  if (days <= 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `in ${days} days`;
}
