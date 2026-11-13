/**
 * Department budget plans.
 *
 * Budget Management is where a department prepares its budget: line items,
 * justification, attachments and the five-step approval chain. Those plans are
 * stored as rows of `finance_budgets` — the single budget register that
 * purchase postings, petty cash, invoice approval and event allocations spend
 * against — so a department never holds a second copy of its own money.
 *
 * The plan travels whole in the `data` JSON column; the headline columns stay
 * in the vocabulary every other Finance reader already understands. Money the
 * ERP has already committed (`spent`, `remaining`, `pendingAmount`) is never
 * written from a browser: only the posting endpoints move it.
 */

import { hasOrganizationAccess, inDepartment, type AccessActor } from '@/lib/access-policy';
import type { DatasetCodec } from '@/lib/use-server-dataset';
import type { FinanceBudget } from '@/types';

export interface BudgetPlanItem {
  id: string;
  code: string;
  category: string;
  name: string;
  description: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  totalAmount: number;
  priority: 'Low' | 'Medium' | 'High' | 'Critical';
}

export interface BudgetPlanApproval {
  step: string;
  approver: string;
  action: 'Pending' | 'Approved' | 'Rejected' | 'Returned';
  comment: string;
  date: string;
}

export type BudgetPlanStatus = 'Draft' | 'Submitted' | 'Approved' | 'Rejected' | 'Returned';

export interface BudgetPlan {
  id: string;
  title: string;
  year: number;
  type: string;
  department: string;
  costCenter: string;
  employeeName: string;
  employeeId: string;
  manager: string;
  period: string;
  currency: string;
  status: BudgetPlanStatus;
  items: BudgetPlanItem[];
  justification: string;
  documents: { name: string; data: string; type: string }[];
  approvalLog: BudgetPlanApproval[];
  createdAt: string;
  updatedAt: string;
  submittedAt?: string;
}

/** Screens still read this key; the shared dataset hook keeps it as a cache. */
export const BUDGET_PLAN_LS_KEY = 'enterprise_budgets';

/**
 * Department screens label themselves their own way ("Event Management",
 * "Asset Management"). Budget rows are filed under the department vocabulary
 * the staff records use, so a row prepared by Events is readable by Events.
 */
const DEPT_ALIASES: Record<string, string> = {
  'event management': 'Events', event: 'Events', events: 'Events',
  'marketing management': 'Marketing', marketing: 'Marketing',
  'human resources': 'HR', hr: 'HR',
  'asset management': 'Assets', assets: 'Assets',
  'project management': 'Projects', projects: 'Projects',
  'strategy & innovation': 'Strategy', strategy: 'Strategy',
  'services portal': 'Services', services: 'Services', permits: 'Services',
  'exploration office': 'Exploration', exploration: 'Exploration',
  'training management': 'Training', training: 'Training',
  'it & system admin': 'IT', it: 'IT',
  'destination admin': 'Destination', destination: 'Destination',
  rangers: 'Rangers', procurement: 'Procurement',
  administration: 'Administration', management: 'Management',
  finance: 'Finance', accounting: 'Finance',
};

export function canonicalBudgetDept(name: unknown): string {
  const raw = String(name ?? '').trim();
  return DEPT_ALIASES[raw.toLowerCase()] ?? raw;
}

const str = (v: unknown, fallback = ''): string =>
  v === null || v === undefined || v === '' ? fallback : String(v);
const num = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const parseBlob = <T,>(v: unknown): Partial<T> => {
  if (typeof v !== 'string' || !v) return {};
  try { return JSON.parse(v) as Partial<T>; } catch { return {}; }
};

export const budgetPlanTotal = (plan: Pick<BudgetPlan, 'items'>): number =>
  (plan.items || []).reduce((sum, item) => sum + num(item.totalAmount, num(item.quantity) * num(item.unitPrice)), 0);

/** A row is a plan only when its blob carries the line items. */
export function isBudgetPlanRow(raw: Record<string, unknown>): boolean {
  return Array.isArray(parseBlob<BudgetPlan>(raw.data).items);
}

const planStatusToColumn = (status: BudgetPlanStatus): FinanceBudget['status'] =>
  status === 'Approved' ? 'Active' : status === 'Rejected' ? 'Rejected' : 'Draft';

export const budgetPlanCodec: DatasetCodec<BudgetPlan> = {
  idOf: plan => plan.id,
  owns: isBudgetPlanRow,
  toRow: plan => ({
    id: plan.id,
    dept: canonicalBudgetDept(plan.department),
    fiscalYear: String(plan.year || new Date().getFullYear()),
    allocated: budgetPlanTotal(plan),
    status: planStatusToColumn(plan.status),
    notes: plan.title,
    data: JSON.stringify(plan),
  }),
  fromRow: raw => {
    const saved = parseBlob<BudgetPlan>(raw.data);
    const items = Array.isArray(saved.items) ? saved.items : [];
    return {
      ...saved,
      id: str(raw.id, saved.id ?? ''),
      title: str(raw.notes, saved.title ?? ''),
      year: num(raw.fiscalYear, saved.year || new Date().getFullYear()),
      department: canonicalBudgetDept(raw.dept || saved.department),
      type: str(saved.type, 'Operational Budget'),
      costCenter: str(saved.costCenter),
      employeeName: str(saved.employeeName),
      employeeId: str(saved.employeeId),
      manager: str(saved.manager),
      period: str(saved.period, 'Annual'),
      currency: str(saved.currency, 'AED'),
      status: (str(saved.status, 'Draft')) as BudgetPlanStatus,
      items,
      justification: str(saved.justification),
      documents: Array.isArray(saved.documents) ? saved.documents : [],
      approvalLog: Array.isArray(saved.approvalLog) ? saved.approvalLog : [],
      createdAt: str(saved.createdAt),
      updatedAt: str(saved.updatedAt),
      submittedAt: saved.submittedAt,
    };
  },
};

export interface BudgetPlanWriteResult {
  /** The row to persist, with committed money restored from the stored copy. */
  row?: Record<string, unknown>;
  /** A row this actor has no business writing: leave the register alone. */
  skip?: boolean;
  /** Set when the write is refused; the bridge turns it into a 4xx. */
  error?: string;
  status?: 403 | 409;
}

const isFinanceWriter = (actor: AccessActor) =>
  hasOrganizationAccess(actor) || inDepartment(actor, 'Finance', 'Accounting', 'Procurement');

const samePerson = (left: unknown, right: unknown) =>
  String(left || '').trim().toLowerCase() === String(right || '').trim().toLowerCase();

/**
 * Decides what a browser may actually write into `finance_budgets`.
 *
 * A department prepares its own plan and may move it through Draft → Submitted
 * → Returned. Only Finance (or an organisation manager) signs it off, and only
 * Finance may change a plan that another officer prepared. Committed money
 * always comes back from the stored row, because a browser snapshot does not
 * know what was spent while the form was open.
 */
export function budgetPlanWrite(
  actor: AccessActor & { name?: string },
  stored: Record<string, unknown> | null,
  incoming: Record<string, unknown>,
): BudgetPlanWriteResult {
  const plan = budgetPlanCodec.fromRow(incoming);
  const finance = isFinanceWriter(actor);
  const storedPlan = stored ? budgetPlanCodec.fromRow(stored) : null;
  const authoredByMe = !stored || finance
    || samePerson(storedPlan?.employeeId, actor.username)
    || samePerson(storedPlan?.employeeName, actor.name);

  if (!finance) {
    /* A row that is not this department's to write is left alone instead of
       answered with a 403: screens sync their whole list in one request, and
       one stale row from another browser must not refuse the plans the user
       actually came to save. Same convention as purchase_requests. */
    if (canonicalBudgetDept(plan.department) !== canonicalBudgetDept(actor.dept)) return { skip: true };
    if (!authoredByMe) return { skip: true };
    if (incoming.isDeleted) return { error: 'Only Finance may withdraw a budget line.', status: 403 };
    /* The sign-off belongs to Finance: an author can submit, never approve. */
    if (plan.status === 'Approved' || plan.status === 'Rejected') plan.status = 'Submitted';
  } else if (incoming.isDeleted && storedPlan && planStatusToColumn(storedPlan.status) === 'Active') {
    return { error: 'An approved budget is retained for audit.', status: 409 };
  }

  /* Committed money belongs to the posting endpoints, never to a browser
     snapshot: allocated may move, spent/pending are carried over and the
     available balance is re-derived the way Finance derives it everywhere. */
  const storedBlob = stored ? parseBlob<FinanceBudget & Record<string, unknown>>(stored.data) : null;
  const used = stored ? num(stored.spent, num(storedBlob?.usedAmount)) : 0;
  const pending = stored ? num(storedBlob?.pendingAmount) : 0;
  const allocated = budgetPlanTotal(plan);
  const row: Record<string, unknown> = {
    ...incoming,
    ...budgetPlanCodec.toRow(plan),
    spent: used,
    remaining: Math.round((allocated - used - pending) * 100) / 100,
    isDeleted: incoming.isDeleted ? 1 : 0,
  };
  const blob = JSON.parse(String(row.data)) as BudgetPlan & Partial<FinanceBudget>;
  blob.usedAmount = used;
  blob.pendingAmount = pending;
  blob.remainingAmount = num(row.remaining);
  blob.totalAllocated = allocated;
  blob.purchasePostingVersion = stored ? num(storedBlob?.purchasePostingVersion) : 0;
  blob.createdBy = stored ? str(storedBlob?.createdBy) : (actor.username || '');
  blob.approvedBy = stored ? str(storedBlob?.approvedBy) : '';
  blob.approvedAt = stored ? str(storedBlob?.approvedAt) : '';
  row.data = JSON.stringify(blob);
  return { row };
}
