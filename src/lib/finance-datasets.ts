/**
 * Column codecs for the Finance datasets that live in component state.
 *
 * Each screen keeps a richer record than its table has columns, so the full
 * object travels in the `data` JSON column while the headline fields are also
 * written to real columns for the Admin Panel and cross-module readers
 * (department pulse, fixed-asset reports). On the way back the columns win,
 * so an Admin Panel edit is not hidden by the stale blob.
 */

import type {
  FinanceActivity, FinanceBudget, FinanceCalendarEvent, PettyCashEntry, PettyCashReconciliation, PurchaseRequest,
} from '@/types';
import type { DatasetCodec } from '@/lib/use-server-dataset';

const str = (v: unknown, fallback = ''): string =>
  v === null || v === undefined || v === '' ? fallback : String(v);
const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const blob = <T,>(v: unknown): Partial<T> => {
  if (typeof v !== 'string' || !v) return {};
  try { return JSON.parse(v) as Partial<T>; } catch { return {}; }
};

export const FIN_TABLES = {
  BUDGETS: 'finance_budgets',
  ACTIVITIES: 'finance_activities',
  PURCHASES: 'purchase_requests',
  PETTY: 'finance_petty_cash',
  PETTY_RECON: 'finance_petty_reconciliations',
  CALENDAR: 'finance_calendar',
} as const;

/** Only ERP-authored rows carry the full record; ignore legacy/other stores. */
const ownedByBlob = (raw: Record<string, unknown>) => typeof raw.data === 'string' && raw.data !== '';

export const budgetCodec: DatasetCodec<FinanceBudget> = {
  toRow: b => ({
    id: b.id,
    dept: b.department,
    fiscalYear: String(b.fiscalYear ?? ''),
    allocated: b.totalAllocated,
    spent: b.usedAmount,
    remaining: b.remainingAmount,
    status: b.status,
    notes: b.description,
    data: JSON.stringify(b),
  }),
  fromRow: raw => {
    const saved = blob<FinanceBudget>(raw.data);
    return {
      ...saved,
      id: str(raw.id),
      department: str(raw.dept, saved.department ?? ''),
      fiscalYear: num(raw.fiscalYear) || saved.fiscalYear || new Date().getFullYear(),
      totalAllocated: num(raw.allocated),
      usedAmount: num(raw.spent),
      remainingAmount: num(raw.remaining),
      status: (raw.status ? str(raw.status) : saved.status) as FinanceBudget['status'],
      description: str(raw.notes, saved.description ?? ''),
    } as FinanceBudget;
  },
  idOf: b => b.id,
  owns: ownedByBlob,
};

export const activityCodec: DatasetCodec<FinanceActivity> = {
  toRow: a => ({
    id: a.id,
    date: a.date,
    type: a.type,
    amount: a.amount,
    dept: a.department,
    description: a.description,
    paidBy: a.user,
    notes: a.details,
  }),
  fromRow: raw => ({
    id: str(raw.id),
    date: str(raw.date),
    type: str(raw.type) as FinanceActivity['type'],
    description: str(raw.description),
    department: str(raw.dept),
    amount: num(raw.amount),
    user: str(raw.paidBy),
    details: str(raw.notes),
  }),
  idOf: a => a.id,
};

export const purchaseCodec: DatasetCodec<PurchaseRequest> = {
  toRow: p => ({
    id: p.id,
    item: p.itemName,
    desc: p.description,
    qty: p.quantity,
    estCost: p.estimatedCost,
    dept: p.department,
    requester: p.requestedBy,
    date: p.requestedDate,
    priority: p.priority,
    status: p.status,
    notes: p.notes,
    attachments: JSON.stringify(p.attachments ?? []),
    data: JSON.stringify(p),
  }),
  fromRow: raw => {
    const saved = blob<PurchaseRequest>(raw.data);
    const attachments = typeof raw.attachments === 'string'
      ? (() => { try { return JSON.parse(raw.attachments as string); } catch { return saved.attachments ?? []; } })()
      : saved.attachments ?? [];
    return {
      ...saved,
      id: str(raw.id),
      itemName: str(raw.item, saved.itemName ?? ''),
      description: str(raw.desc, saved.description ?? ''),
      quantity: num(raw.qty),
      estimatedCost: num(raw.estCost),
      totalCost: num(raw.qty) * num(raw.estCost),
      department: str(raw.dept, saved.department ?? ''),
      requestedBy: str(raw.requester, saved.requestedBy ?? ''),
      requestedDate: str(raw.date, saved.requestedDate ?? ''),
      priority: (raw.priority ? str(raw.priority) : saved.priority) as PurchaseRequest['priority'],
      status: (raw.status ? str(raw.status) : saved.status) as PurchaseRequest['status'],
      notes: str(raw.notes, saved.notes ?? ''),
      attachments,
    } as PurchaseRequest;
  },
  idOf: p => p.id,
  owns: ownedByBlob,
};

/** Petty cash entries predating server persistence have no id; derive a stable one. */
export const pettyId = (e: PettyCashEntry): string =>
  e.id || `PC-${e.date}-${e.receiptNo || e.amount}-${e.description.slice(0, 12).replace(/\s+/g, '-')}`;

export const pettyCodec: DatasetCodec<PettyCashEntry> = {
  toRow: e => ({
    id: pettyId(e),
    type: e.type,
    amount: e.amount,
    description: e.description,
    date: e.date,
    category: e.category,
    receiptNo: e.receiptNo,
    dept: e.department ?? '',
    files: JSON.stringify(e.files ?? []),
    createdBy: e.submittedBy || '',
    data: JSON.stringify(e),
  }),
  fromRow: raw => {
    const saved = blob<PettyCashEntry>(raw.data);
    const files = typeof raw.files === 'string'
      ? (() => { try { return JSON.parse(raw.files as string); } catch { return []; } })()
      : (saved.files ?? []);
    return {
      ...saved,
      id: str(raw.id, saved.id ?? ''),
      type: str(raw.type) === 'topup' ? 'topup' : 'expense',
      amount: num(raw.amount),
      description: str(raw.description, saved.description ?? ''),
      date: str(raw.date, saved.date ?? ''),
      category: str(raw.category, saved.category ?? ''),
      receiptNo: str(raw.receiptNo, saved.receiptNo ?? ''),
      department: str(raw.dept, saved.department ?? ''),
      files,
      status: saved.status ?? 'Approved',
      custodian: saved.custodian ?? '',
      source: saved.source,
      submittedBy: saved.submittedBy ?? str(raw.createdBy),
      approvedBy: saved.approvedBy ?? '',
      approvedDate: saved.approvedDate ?? '',
      rejectionReason: saved.rejectionReason ?? '',
      ledgerAccountId: saved.ledgerAccountId,
      receiptHash: saved.receiptHash,
    };
  },
  idOf: pettyId,
};

export const reconCodec: DatasetCodec<PettyCashReconciliation> = {
  toRow: r => ({
    id: r.id || 'PCR-' + r.month,
    month: r.month,
    countedCash: r.countedCash,
    systemBalance: r.systemBalance,
    difference: r.difference,
    signedOffBy: r.signedOffBy ?? '',
    signedOffDate: r.signedOffDate ?? '',
    notes: r.notes ?? '',
    // A month signed off again after a reopen reuses its id, so the row has
    // to clear the reopen's tombstone or it stays hidden after a reload.
    isDeleted: 0,
  }),
  fromRow: raw => ({
    id: str(raw.id),
    month: str(raw.month),
    countedCash: num(raw.countedCash),
    systemBalance: num(raw.systemBalance),
    difference: num(raw.difference),
    signedOffBy: str(raw.signedOffBy),
    signedOffDate: str(raw.signedOffDate),
    notes: str(raw.notes),
  }),
  idOf: r => r.id || 'PCR-' + r.month,
};

export const calendarCodec: DatasetCodec<FinanceCalendarEvent> = {
  toRow: e => ({
    id: e.id,
    title: e.title,
    description: e.description,
    date: e.date,
    type: e.type,
    dept: e.department,
    amount: e.amount,
    status: e.status,
  }),
  fromRow: raw => ({
    id: str(raw.id),
    title: str(raw.title),
    description: str(raw.description),
    date: str(raw.date),
    type: str(raw.type) as FinanceCalendarEvent['type'],
    department: str(raw.dept),
    amount: num(raw.amount),
    status: str(raw.status) as FinanceCalendarEvent['status'],
  }),
  idOf: e => e.id,
};
