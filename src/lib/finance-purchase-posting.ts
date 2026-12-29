import type { FinanceBudget, PurchaseRequest } from '@/types';

export const purchaseStorage = {
  budgets: 'fin_budgets_v2',
  history: 'fin_history_v2',
  requests: 'fin_purchases_v2',
};

export type PurchaseActor = { role?: string | null; dept?: string | null };

export function canApprovePurchase(user: PurchaseActor | null | undefined) {
  return ['super admin', 'admin', 'manager'].includes(user?.role?.toLowerCase() ?? '');
}

export function canProcessPurchase(user: PurchaseActor | null | undefined) {
  const role = user?.role?.toLowerCase();
  return role === 'super admin' || role === 'admin' || (role === 'manager' && user?.dept === 'Finance');
}

export function selectFinanceBudget(budgets: FinanceBudget[], department: string, date: string) {
  const [year, month] = date.split('-').map(Number);
  const candidates = budgets.filter(budget =>
    budget.department === department && budget.fiscalYear === year && budget.status === 'Active'
  );
  const period = candidates.filter(budget => budget.fiscalMonth === month);
  if (period.length === 1) return period[0];
  if (!period.length && candidates.length === 1) return candidates[0];
  throw new Error(candidates.length
    ? 'Multiple active budgets match this purchase. Resolve the budget period before approving.'
    : 'No active budget exists for this department and fiscal year.');
}

export const purchaseTransitions: Partial<Record<PurchaseRequest['status'], PurchaseRequest['status'][]>> = {
  Draft: ['Pending Manager Approval'],
  'Pending Manager Approval': ['Approved', 'Rejected'],
  Approved: ['Ordered'],
  Ordered: ['Received'],
};

export const financePurchaseInvoicePrefix = 'FINANCE-PURCHASE:';

/* ── What arrived, and the bills for it ────────────────────────────────────
   A bill for a part of an order has '#1', '#2' … after the purchase number. The
   last bill has the number alone, so a purchase counts as paid only then. */

type Row = Record<string, unknown>;
const two = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export const orderedOf = (purchase: Pick<PurchaseRequest, 'quantity'>) => Number(purchase.quantity) > 0 ? Number(purchase.quantity) : 1;
export function arrivedOf(purchase: Pick<PurchaseRequest, 'quantity' | 'status' | 'receipts'>): number {
  if (!purchase.receipts?.length) return purchase.status === 'Received' ? orderedOf(purchase) : 0;
  return two(purchase.receipts.reduce((sum, receipt) => sum + Number(receipt.quantity || 0), 0));
}
/** The value of a number of pieces, at the price of the order. */
export const valueOf = (purchase: Pick<PurchaseRequest, 'quantity' | 'totalCost'>, pieces: number) =>
  two(Number(purchase.totalCost || 0) * Math.min(1, pieces / orderedOf(purchase)));

/** 'PR-1#2' is the second part bill of PR-1. */
export function billKey(key: string): { purchaseId: string; part: number } {
  const match = /^(.+)#(\d+)$/.exec(key);
  return match ? { purchaseId: match[1], part: Number(match[2]) } : { purchaseId: key, part: 0 };
}
export const billKeyOf = (reference: unknown) => {
  const text = String(reference || '');
  return text.startsWith(financePurchaseInvoicePrefix) ? text.slice(financePurchaseInvoicePrefix.length).trim() : '';
};

/** Purchases whose last bill and every part bill are paid: that last bill, with the total of all of them. */
export function paidPurchases(invoices: Row[]): Map<string, Row> {
  const bills = new Map<string, Row[]>();
  for (const invoice of invoices) {
    const key = billKeyOf(invoice.reference);
    if (!key || invoice.status === 'Cancelled') continue;
    const { purchaseId } = billKey(key);
    bills.set(purchaseId, [...bills.get(purchaseId) || [], invoice]);
  }
  return new Map([...bills].flatMap(([id, list]): [string, Row][] => {
    const last = list.find(invoice => billKeyOf(invoice.reference) === id);
    return last && list.every(invoice => invoice.status === 'Paid')
      ? [[id, { ...last, totalAmount: two(list.reduce((sum, invoice) => sum + Number(invoice.totalAmount || 0), 0)) }]] : [];
  }));
}
