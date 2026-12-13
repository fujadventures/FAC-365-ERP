import type { FinanceBudget, PurchaseRequest } from '@/types';

export const purchaseStorage = {
  budgets: 'fin_budgets_v2',
  history: 'fin_history_v2',
  requests: 'fin_purchases_v2',
};

export type PurchaseActor = { role?: string; dept?: string };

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
