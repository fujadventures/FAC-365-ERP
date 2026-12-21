import { issueDocumentNumber } from '@/lib/document-number';
import {assertVATJournalUnlocked} from '@/lib/vat-metadata';
/**
 * Shared typed helpers for AR / Bank Reconciliation / Fixed Assets routes.
 *
 * `queryAll` returns `Record<string, unknown>[]`; `rows<T>` narrows that to a
 * concrete row shape so route handlers stay type-safe without repeating casts.
 */
import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll } from '@/lib/db';
import { isPostableAccount } from '@/lib/account-validation';
import type { ChartOfAccount } from '@/types';

export type { SqlJsDatabase };

/** Fetch every row of `table` narrowed to `T`. */
export function rows<T>(db: SqlJsDatabase, table: string): T[] {
  return queryAll(db, table) as unknown as T[];
}

/** Coerce a sql.js value to a number (null/undefined → 0). */
export function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Coerce a sql.js value to a string. */
export function str(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Uint8Array) return '';
  return String(v);
}

/** Today as YYYY-MM-DD. */
export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Now as ISO timestamp. */
export function nowIso(): string {
  return new Date().toISOString();
}

/** Generate a short unique id with the given prefix. */
export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

/* ── Row shapes ─────────────────────────────────────────────────────────────── */

export interface CustomerRow {
  id: string;
  code: string;
  name: string;
  nameAr: string;
  email: string;
  phone: string;
  address: string;
  trn: string;
  creditLimit: number;
  paymentTerms: string;
  currency: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceRow {
  id: string;
  invoiceNo: string;
  customerId: string;
  date: string;
  dueDate: string;
  currency: string;
  subtotal: number;
  vatAmount: number;
  totalAmount: number;
  status: string;
  reference: string;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceLineRow {
  id: string;
  invoiceId: string;
  description: string;
  quantity: number;
  unitPrice: number;
  vatRate: number;
  lineTotal: number;
  accountId: string;
}

export interface ReceiptRow {
  id: string;
  receiptNo: string;
  customerId: string;
  date: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  reference: string;
  allocatedAmount: number;
  status: string;
  createdBy: string;
  createdAt: string;
}

export interface ReceiptAllocationRow {
  id: string;
  receiptId: string;
  invoiceId: string;
  amount: number;
}

export interface CreditNoteRow {
  id: string;
  creditNo: string;
  customerId: string;
  invoiceId: string;
  date: string;
  amount: number;
  reason: string;
  status: string;
  createdBy: string;
  createdAt: string;
}

export interface BankAccountRow {
  id: string;
  code: string;
  name: string;
  bankName: string;
  accountNumber: string;
  iban: string;
  currency: string;
  glAccountId: string;
  openingBalance: number;
  currentBalance: number;
  isActive: number;
  createdAt: string;
}

export interface BankStatementRow {
  id: string;
  bankAccountId: string;
  statementDate: string;
  openingBalance: number;
  closingBalance: number;
  fileReference: string;
  uploadedBy: string;
  uploadedAt: string;
  status: string;
}

export interface StatementLineRow {
  id: string;
  statementId: string;
  date: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
  reference: string;
  reconciled: number;
  matchedEntryId: string | null;
}

export interface FixedAssetRow {
  id: string;
  assetNo: string;
  name: string;
  category: string;
  costCenter: string;
  purchaseDate: string;
  purchaseCost: number;
  salvageValue: number;
  usefulLife: number;
  depreciationMethod: string;
  depreciationRate: number;
  accumulatedDepreciation: number;
  netBookValue: number;
  location: string;
  custodian: string;
  status: string;
  glAssetAccountId: string;
  glDepreciationAccountId: string;
  glAccumDepAccountId: string;
  createdAt: string;
  updatedAt: string;
}

export interface DepreciationRunRow {
  id: string;
  runDate: string;
  periodStart: string;
  periodEnd: string;
  totalDepreciation: number;
  status: string;
  journalEntryId: string;
  createdBy: string;
  createdAt: string;
}

export interface DepreciationLineRow {
  id: string;
  runId: string;
  assetId: string;
  depreciationAmount: number;
  accumulatedDepreciation: number;
  netBookValue: number;
}

/** Compute straight-line (or declining balance) depreciation for a period. */
export function periodDepreciation(
  asset: FixedAssetRow,
  periodStart: string,
  periodEnd: string,
): number {
  const cost = num(asset.purchaseCost) - num(asset.salvageValue);
  if (cost <= 0) return 0;

  const start = new Date(asset.purchaseDate);
  const pStart = new Date(periodStart);
  const pEnd = new Date(periodEnd);
  if (start > pEnd) return 0;

  const effStart = start > pStart ? start : pStart;
  const daysInPeriod = (pEnd.getTime() - effStart.getTime()) / 86400000 + 1;
  if (daysInPeriod <= 0) return 0;

  const life = num(asset.usefulLife) || 5;
  let annual = 0;
  if (asset.depreciationMethod === 'DecliningBalance') {
    annual = cost * (2 / life);
  } else {
    annual = cost / life;
  }
  const amount = Math.round(annual * (daysInPeriod / 365) * 100) / 100;
  const remaining = cost - num(asset.accumulatedDepreciation);
  return Math.min(amount, Math.max(0, remaining));
}

/* ═════════════════════════════════════════════════════════════════════════════════
   PHASE 2 — row shapes (AP, FX, cost centers, fiscal periods, dunning)
═════════════════════════════════════════════════════════════════════════════════ */

export interface SupplierRow {
  id: string;
  code: string;
  name: string;
  nameAr: string;
  email: string;
  phone: string;
  address: string;
  trn: string;
  iban: string;
  bankName: string;
  paymentTerms: string;
  currency: string;
  glAccountId: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  /* Added for the approved Suppliers page (additive columns). */
  category?: string;
  documents?: string;
  eInvoiceId?: string;
  comments?: string;
}

export interface SupplierInvoiceRow {
  supplierInvoiceNo?: string;
  id: string;
  invoiceNo: string;
  supplierId: string;
  date: string;
  dueDate: string;
  currency: string;
  subtotal: number;
  vatAmount: number;
  totalAmount: number;
  paidAmount: number;
  status: string; // Draft, Submitted, Approved, Partial, Paid, Overdue, Cancelled
  reference: string;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierInvoiceLineRow {
  id: string;
  invoiceId: string;
  description: string;
  quantity: number;
  unitPrice: number;
  vatRate: number;
  lineTotal: number;
  accountId: string;
}

export interface SupplierPaymentRow {
  id: string;
  paymentNo: string;
  supplierId: string;
  date: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  bankAccountId: string;
  reference: string;
  allocatedAmount: number;
  status: string; // Unallocated, Partially Allocated, Allocated
  createdBy: string;
  createdAt: string;
  approvedBy?: string;
  approvedAt?: string;
}

export interface SupplierPaymentAllocationRow {
  id: string;
  paymentId: string;
  invoiceId: string;
  amount: number;
}

export interface ExchangeRateRow {
  id: string;
  baseCurrency: string;
  quoteCurrency: string;
  rate: number;
  rateDate: string;
  source: string;
  createdAt: string;
}

export interface CostCenterRow {
  id: string;
  code: string;
  name: string;
  department: string;
  manager: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface FiscalPeriodRow {
  id: string;
  name: string;
  periodType: string; // Month, Quarter, Year
  startDate: string;
  endDate: string;
  status: string; // Open, Closing, Closed
  closedAt: string;
  closedBy: string;
  journalEntryId: string;
  createdAt: string;
}

export interface DunningLetterRow {
  id: string;
  letterNo: string;
  customerId: string;
  invoiceId: string;
  level: number;
  sentDate: string;
  status: string;
  notes: string;
  createdBy: string;
  createdAt: string;
}

/** Journal-entry row as stored in the accounting schema (lines are JSON). */
export interface JournalEntryRow {
  id: string;
  entryNo: string;
  date: string;
  reference: string;
  description: string;
  lines: string; // JSON.stringify of JournalLine[]
  status: string;
  reversalOf: string;
  createdBy: string;
  createdAt: string;
  postedAt: string;
  totalDebit: number;
  totalCredit: number;
}

export interface ChartOfAccountRow {
  id: string;
  code: string;
  name: string;
  nameAr?: string;
  type: string; // Asset, Liability, Equity, Revenue, Expense
  parentId: string | null;
  currency: string;
  description: string;
  openingBalance: number;
  isControlAccount: number;
  isActive: number;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

/** Operational ledger row. Journal lines reference ledger.id. */
export interface LedgerRow {
  id: string;
  code: string;
  name: string;
  nameAr: string;
  type: string;
  chartOfAccountId: string;
  currency: string;
  description: string;
  openingBalance: number;
  isActive: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

/** Default GL account codes used by sub-ledger → GL posting. Override via body. */
export const GL_DEFAULTS = {
  cash: '1000',
  bank: '1000',
  ar: '1100',
  ap: '2000',
  salesRevenue: '4000',
  serviceRevenue: '4100',
  vatOutput: '2210',
  vatInput: '1310',
  badDebt: '5450',
  retainedEarnings: '3000',
} as const;

/** The active operational ledgers. Falls back to the chart of accounts on
 *  databases created before the ledger layer existed. */
export function postingLedgers(db: SqlJsDatabase): LedgerRow[] {
  const ledgers = rows<LedgerRow>(db, 'ledgers');
  if (ledgers.length) return ledgers;
  return rows<ChartOfAccountRow>(db, 'chart_of_accounts').map(account => ({
    id: str(account.id),
    code: str(account.code),
    name: str(account.name),
    nameAr: str(account.nameAr),
    type: str(account.type),
    chartOfAccountId: str(account.id),
    currency: str(account.currency) || 'AED',
    description: str(account.description),
    openingBalance: num(account.openingBalance),
    isActive: Number(account.isActive ?? 1) || 1,
    createdBy: str(account.createdBy),
    createdAt: str(account.createdAt),
    updatedAt: str(account.updatedAt),
  }));
}

/** Find a ledger by code (preferred) or a legacy chart-of-accounts row. */
export function findAccountByCode(db: SqlJsDatabase, code: string): ChartOfAccountRow | LedgerRow | null {
  const ledger = rows<LedgerRow>(db, 'ledgers').find(a => str(a.code) === code);
  if (ledger) return ledger;
  return rows<ChartOfAccountRow>(db, 'chart_of_accounts').find(a => str(a.code) === code) || null;
}

/** Post a balanced journal entry into journal_entries. Returns the entry id. */
export function postJournalEntry(
  db: SqlJsDatabase,
  opts: {
    date: string;
    reference: string;
    description: string;
    lines: { accountId: string; debit: number; credit: number; description?: string }[];
    createdBy: string;
    prefix?: string;
  },
): string | null {
  const clean = opts.lines
    .map(l => ({
      accountId: l.accountId,
      debit: round2Money(l.debit),
      credit: round2Money(l.credit),
      description: l.description || opts.description,
    }))
    .filter(l => l.debit !== 0 || l.credit !== 0);
  if (clean.length < 2) return null;
  // A line carries a positive amount on one side only; anything else would let
  // an unbalanced or sign-flipped entry pass the totals check below.
  if (clean.some(l => !Number.isFinite(l.debit) || !Number.isFinite(l.credit)
    || l.debit < 0 || l.credit < 0 || (l.debit !== 0 && l.credit !== 0))) return null;
  // Postings must target an active operational ledger. Group accounts and
  // inactive ledgers never receive entries, including the shared postings
  // written by AR, AP, petty cash and banking routes.
  const ledgers = rows<LedgerRow>(db, 'ledgers');
  const accounts = rows<ChartOfAccount>(db, 'chart_of_accounts');
  for (const line of clean) {
    if (ledgers.length) {
      const ledger = ledgers.find(item => item.id === line.accountId || item.code === line.accountId);
      if (!ledger || Number(ledger.isActive ?? 1) === 0) return null;
      continue;
    }
    const account = accounts.find(item => item.id === line.accountId || item.code === line.accountId);
    if (!account || !isPostableAccount(account, accounts)) return null;
  }
  const totalDebit = round2Money(clean.reduce((s, l) => s + l.debit, 0));
  const totalCredit = round2Money(clean.reduce((s, l) => s + l.credit, 0));
  if (totalDebit !== totalCredit) return null;

  assertVATJournalUnlocked(db,opts.date,clean);
  const now = nowIso();
  const id = newId(opts.prefix || 'JE');
  const saved = upsertJournal(db, {
    id,
    entryNo: issueDocumentNumber(db, 'JV', opts.date, 'journal:' + id),
    date: opts.date,
    reference: opts.reference,
    description: opts.description,
    lines: JSON.stringify(clean),
    status: 'Posted',
    reversalOf: '',
    createdBy: opts.createdBy,
    createdAt: now,
    postedAt: now,
    totalDebit,
    totalCredit,
  });
  return saved ? id : null;
}

function round2Money(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function upsertJournal(db: SqlJsDatabase, entry: JournalEntryRow): boolean {
  try {
    db.run(
      `INSERT INTO journal_entries (id, entryNo, date, reference, description, lines, status, reversalOf, createdBy, createdAt, postedAt, totalDebit, totalCredit)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET date=excluded.date, reference=excluded.reference,
         description=excluded.description, lines=excluded.lines, status=excluded.status,
         postedAt=excluded.postedAt, totalDebit=excluded.totalDebit, totalCredit=excluded.totalCredit`,
      [
        entry.id, entry.entryNo, entry.date, entry.reference, entry.description,
        entry.lines, entry.status, entry.reversalOf, entry.createdBy, entry.createdAt,
        entry.postedAt, entry.totalDebit, entry.totalCredit,
      ],
    );
    return true;
  } catch (e) {
    console.error('[finance-store] journal insert failed:', e);
    return false;
  }
}
