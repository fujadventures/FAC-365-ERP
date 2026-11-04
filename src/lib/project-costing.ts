import type { ProjectCostLine, ProjectApprovalStatus } from '@/types';

/**
 * Decimal-safe project costing math. All monetary arithmetic is performed in
 * integer fils (1 AED = 100 fils) to avoid binary floating-point drift, then
 * rendered at 2 decimal places. Percentages are applied to integer cents with
 * half-up rounding.
 */

export const DEFAULT_VAT_PCT = 5;
export const DEFAULT_CURRENCY = 'AED';

export const EXPENSE_CATEGORIES = [
  'Salaries & Wages', 'Materials', 'Equipment', 'Subcontractors', 'Consultancy',
  'Travel & Transport', 'Permits & Licenses', 'Marketing', 'Training',
  'Utilities', 'Software & Licenses', 'Maintenance', 'Contingency', 'Other',
];

export const UOM_OPTIONS = ['Unit', 'Set', 'Box', 'Pack', 'Hour', 'Day', 'Month', 'Lump Sum', 'Sqm', 'Km', 'Litre', 'Kg'];
export const PAYMENT_STATUSES: ProjectCostLine['paymentStatus'][] = ['Unpaid', 'Partially Paid', 'Paid'];
export const APPROVAL_STATUSES: ProjectApprovalStatus[] = ['Draft', 'Submitted', 'Approved', 'Rejected', 'Recorded', 'Cancelled'];

/** Cost lines still awaiting a finance decision (count towards committed). */
const COMMITTED_STATUSES: ProjectApprovalStatus[] = ['Draft', 'Submitted', 'Approved'];
/** Cost lines recognised as actual spend. */
const ACTUAL_STATUS: ProjectApprovalStatus = 'Recorded';
const VOID_STATUSES: ProjectApprovalStatus[] = ['Cancelled', 'Rejected'];

const toCents = (n: number): number => Math.round((Number(n) || 0) * 100);
const fromCents = (c: number): number => Math.round(c) / 100;

export function round2(n: number): number {
  return fromCents(toCents(n));
}

export interface CostLineInput {
  qty: number;
  unitPrice: number;
  discountPct: number;
  vatPct: number;
}

export interface CostLineTotals {
  subtotal: number;
  discountAmount: number;
  taxable: number;
  vatAmount: number;
  total: number;
}

/** Compute all derived totals for a single cost line (integer-safe). */
export function computeCostLine(input: CostLineInput): CostLineTotals {
  const qtyC = toCents(input.qty);
  const priceC = toCents(input.unitPrice);
  // subtotal = qty * unitPrice (both scaled by 100 -> divide by 100)
  const subtotalC = Math.round((qtyC * priceC) / 100);
  const discPct = Number(input.discountPct) || 0;
  const discountC = Math.round((subtotalC * discPct) / 100);
  const taxableC = subtotalC - discountC;
  const vatPct = Number(input.vatPct) || 0;
  const vatC = Math.round((taxableC * vatPct) / 100);
  return {
    subtotal: fromCents(subtotalC),
    discountAmount: fromCents(discountC),
    taxable: fromCents(taxableC),
    vatAmount: fromCents(vatC),
    total: fromCents(taxableC + vatC),
  };
}

/** Re-derive every stored total on a line from its inputs (single source of truth). */
export function normalizeCostLine(line: ProjectCostLine): ProjectCostLine {
  const t = computeCostLine({
    qty: line.qty, unitPrice: line.unitPrice,
    discountPct: line.discountPct, vatPct: line.vatPct,
  });
  return { ...line, ...t };
}

export interface CostSummary {
  count: number;
  subtotal: number;
  discount: number;
  taxable: number;
  vat: number;
  total: number;
  committed: number;
  actual: number;
  paid: number;
  unpaid: number;
  pending: number;
}

/** Aggregate a set of cost lines. Cancelled/rejected lines are excluded. */
export function summarizeCosts(lines: ProjectCostLine[]): CostSummary {
  let subtotal = 0, discount = 0, taxable = 0, vat = 0, total = 0;
  let committed = 0, actual = 0, paid = 0, unpaid = 0, pending = 0, count = 0;
  for (const raw of lines) {
    if (VOID_STATUSES.includes(raw.approvalStatus)) continue;
    const t = computeCostLine({ qty: raw.qty, unitPrice: raw.unitPrice, discountPct: raw.discountPct, vatPct: raw.vatPct });
    count += 1;
    subtotal += t.subtotal;
    discount += t.discountAmount;
    taxable += t.taxable;
    vat += t.vatAmount;
    total += t.total;
    if (ACTUAL_STATUS === raw.approvalStatus) actual += t.total;
    else if (COMMITTED_STATUSES.includes(raw.approvalStatus)) committed += t.total;
    if (raw.approvalStatus === ACTUAL_STATUS) {
      if (raw.paymentStatus === 'Paid') paid += t.total;
      else unpaid += t.total;
    } else if (COMMITTED_STATUSES.includes(raw.approvalStatus)) {
      pending += t.total;
    }
  }
  return {
    count,
    subtotal: round2(subtotal), discount: round2(discount), taxable: round2(taxable),
    vat: round2(vat), total: round2(total), committed: round2(committed), actual: round2(actual),
    paid: round2(paid), unpaid: round2(unpaid), pending: round2(pending),
  };
}

export interface BudgetSummary {
  estimated: number;
  approved: number;
  committed: number;
  actual: number;
  vat: number;
  remaining: number;      // approved - actual
  available: number;      // approved - actual - committed
  utilization: number;    // actual / approved * 100
  variance: number;       // approved - actual
  overBudget: boolean;
  currency: string;
}

/** Budget tracking rollup for a project. Zero-safe (no divide-by-zero). */
export function summarizeBudget(
  project: { estimatedBudget?: number; approvedBudget?: number; budget?: number; currency?: string },
  lines: ProjectCostLine[],
): BudgetSummary {
  const s = summarizeCosts(lines);
  const estimated = round2(project.estimatedBudget ?? project.budget ?? 0);
  const approved = round2(project.approvedBudget ?? project.budget ?? 0);
  const actual = s.actual;
  const committed = s.committed;
  const remaining = round2(approved - actual);
  const available = round2(approved - actual - committed);
  const utilization = approved > 0 ? Math.round((actual / approved) * 1000) / 10 : 0;
  return {
    estimated, approved, committed, actual, vat: s.vat,
    remaining, available, utilization,
    variance: remaining,
    overBudget: approved > 0 && actual > approved,
    currency: project.currency || DEFAULT_CURRENCY,
  };
}

export interface CostGroup { key: string; total: number; vat: number; count: number }

function groupBy(lines: ProjectCostLine[], pick: (l: ProjectCostLine) => string): CostGroup[] {
  const map = new Map<string, CostGroup>();
  for (const raw of lines) {
    if (VOID_STATUSES.includes(raw.approvalStatus)) continue;
    const t = computeCostLine({ qty: raw.qty, unitPrice: raw.unitPrice, discountPct: raw.discountPct, vatPct: raw.vatPct });
    const key = pick(raw) || 'Unspecified';
    const g = map.get(key) || { key, total: 0, vat: 0, count: 0 };
    g.total = round2(g.total + t.total);
    g.vat = round2(g.vat + t.vatAmount);
    g.count += 1;
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

export const groupByCategory = (lines: ProjectCostLine[]) => groupBy(lines, l => l.category);
export const groupBySupplier = (lines: ProjectCostLine[]) => groupBy(lines, l => l.supplier);
export const groupByMonth = (lines: ProjectCostLine[]) => groupBy(lines, l => (l.expenseDate || '').slice(0, 7) || 'Undated');

export function formatMoney(n: number, currency = DEFAULT_CURRENCY): string {
  const v = round2(n);
  return `${currency} ${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
