import type { FinanceBudget } from '@/types';

/**
 * Finance dashboard figures — pure, no fetching, no invention.
 * Every value is derived from records the ERP already holds; anything the
 * prototype shows that has no source (year-on-year deltas, sample parties)
 * is simply not produced here.
 */

export type BudgetTotals = { allocated: number; spent: number; committed: number; available: number };
export type AgingBucket = { key: string; label: string; amount: number; count: number };
export type MonthPoint = { month: number; revenue: number; expenses: number };

export const ZERO_TOTALS: BudgetTotals = { allocated: 0, spent: 0, committed: 0, available: 0 };

export function budgetTotals(budgets: FinanceBudget[]): BudgetTotals {
  return budgets.reduce<BudgetTotals>((sum, row) => ({
    allocated: sum.allocated + row.totalAllocated,
    spent: sum.spent + row.usedAmount,
    committed: sum.committed + (row.pendingAmount || 0),
    available: sum.available + row.remainingAmount,
  }), { ...ZERO_TOTALS });
}

/** Utilisation as a whole percentage, clamped for the snapshot bar. */
export function utilisation(totals: BudgetTotals): number {
  if (totals.allocated <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((totals.spent / totals.allocated) * 100)));
}

export function outstandingTotal(invoices: { balance: number }[] | undefined): number {
  return (invoices ?? []).reduce((sum, invoice) => sum + (invoice.balance || 0), 0);
}

const utcDay = (iso: string) => {
  const d = new Date(iso + 'T12:00:00Z');
  return Number.isNaN(d.getTime()) ? null : d;
};

export function daysBetween(from: string, to: string): number | null {
  const a = utcDay(from);
  const b = utcDay(to);
  if (!a || !b) return null;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

/** Receivables buckets, aged from the due date (or the invoice date if none) against `today`. */
export function receivablesAging(
  invoices: { balance: number; date: string; dueDate?: string }[] | undefined,
  today: string,
): AgingBucket[] {
  const buckets: AgingBucket[] = [
    { key: 'current', label: 'Current', amount: 0, count: 0 },
    { key: 'd30', label: '1–30 days', amount: 0, count: 0 },
    { key: 'd60', label: '31–60 days', amount: 0, count: 0 },
    { key: 'd90', label: '61–90 days', amount: 0, count: 0 },
    { key: 'over', label: 'Over 90 days', amount: 0, count: 0 },
  ];
  for (const invoice of invoices ?? []) {
    if (!invoice.balance || invoice.balance <= 0) continue;
    // days past due: not yet due (or due today) is "current"
    const age = daysBetween(invoice.dueDate || invoice.date, today);
    const index = age === null || age <= 0 ? 0 : age <= 30 ? 1 : age <= 60 ? 2 : age <= 90 ? 3 : 4;
    buckets[index].amount += invoice.balance;
    buckets[index].count += 1;
  }
  return buckets;
}

/** Share of each bucket for the stacked bar, rounded so it sums to 100. */
export function bucketShares(buckets: AgingBucket[]): number[] {
  const total = buckets.reduce((sum, bucket) => sum + bucket.amount, 0);
  if (total <= 0) return buckets.map(() => 0);
  const raw = buckets.map(bucket => (bucket.amount / total) * 100);
  const rounded = raw.map(value => Math.round(value));
  const drift = 100 - rounded.reduce((sum, value) => sum + value, 0);
  if (drift !== 0) {
    const largest = raw.indexOf(Math.max(...raw));
    rounded[largest] += drift;
  }
  return rounded;
}

/** The last `count` months of posted activity, oldest first, zero-filled. */
export function recentMonths(monthly: MonthPoint[] | undefined, count = 6): MonthPoint[] {
  const byMonth = new Map((monthly ?? []).map(row => [row.month, row]));
  const out: MonthPoint[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const month = 12 - i;
    const row = byMonth.get(month);
    out.push({ month, revenue: row?.revenue ?? 0, expenses: row?.expenses ?? 0 });
  }
  return out;
}

export type AttentionItem = { key: string; title: string; detail: string; count: number; action: string; href: string };

/** "Needs my action" rows, built only from queues that actually have records. */
export function attentionItems(input: {
  pending: number; readyToOrder: number; awaitingInvoice: number;
  supplierBills: number; customerBills: number;
  links: { approvals: string; ordering: string; payables: string; receivables: string };
}): AttentionItem[] {
  const rows: AttentionItem[] = [
    { key: 'pending', title: 'Purchases awaiting approval', detail: 'Wait for a finance decision', count: input.pending, action: 'Review', href: input.links.approvals },
    { key: 'ordering', title: 'Approved purchases awaiting order', detail: 'Approved but not yet ordered', count: input.readyToOrder, action: 'Order', href: input.links.ordering },
    { key: 'invoice', title: 'Received purchases ready to invoice', detail: 'Goods received, no bill recorded', count: input.awaitingInvoice, action: 'Invoice', href: input.links.payables },
    { key: 'supplier', title: 'Supplier bills due within 7 days', detail: 'Overdue or due this week', count: input.supplierBills, action: 'Pay', href: input.links.payables },
    { key: 'customer', title: 'Overdue customer invoices', detail: 'Past their due date', count: input.customerBills, action: 'Chase', href: input.links.receivables },
  ];
  return rows;
}
