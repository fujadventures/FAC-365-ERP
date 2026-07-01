import type { LPO, BudgetItem, FinanceBudget, BudgetHistoryEntry, FinanceActivity, FinanceCalendarEvent, PurchaseRequest, PettyCashEntry } from '@/types';

export const INITIAL_LPO_DATA: LPO[] = [];
export const INITIAL_BUDGET_DATA: BudgetItem[] = [];
export const INITIAL_FINANCE_BUDGETS: FinanceBudget[] = [];
export const INITIAL_BUDGET_HISTORY: BudgetHistoryEntry[] = [];
export const INITIAL_FINANCE_ACTIVITIES: FinanceActivity[] = [];
export const INITIAL_FINANCE_CALENDAR_EVENTS: FinanceCalendarEvent[] = [];
export const INITIAL_PURCHASE_REQUESTS: PurchaseRequest[] = [];

export const INITIAL_PETTY_CASH: PettyCashEntry[] = [];

export const SUPPLIERS = [
  'Al Futtaim Electronics', 'Adventure Supply Co.', 'National Safety LLC', 'Gulf Tech Solutions',
  'Dubai Petroleum Supplies', 'Ajman General Trading', 'Ras Al Khaimah Chemicals',
  'Abu Dhabi Office Supplies', 'Sharjah Logistics', 'Fujairah Transport Services',
];

export const ORG_DEPARTMENTS_FINANCE = [
  'Management', 'Finance', 'HR', 'Marketing', 'Rangers', 'Training', 'Permits',
  'IT', 'Projects', 'Assets', 'Strategy', 'Administration', 'Exploration', 'Destination', 'Medical',
];
