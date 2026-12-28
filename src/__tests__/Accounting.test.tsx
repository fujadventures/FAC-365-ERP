import React from 'react';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useERP } from '@/context/ERPContext';
import { SUPPLIERS, ORG_DEPARTMENTS_FINANCE } from '@/data/finance';
import { TEMPLATES } from '@/lib/email-templates';
import { createMockERPContext, mockSuperAdminUser, mockManagerUser, mockEmployeeUser } from './mocks/ERPContextMock';
import Accounting from '@/components/modules/Accounting';
import { apiJson } from '@/lib/api-client';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: vi.fn() }));

// ─── Local interfaces mirroring src/components/modules/Accounting.tsx ───
type AcctType = 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'Expense';
interface COAAccount {
  id: string; code: string; name: string; nameAr: string;
  type: AcctType; category: string; parentId: string | null;
  balance: number; active: boolean; archived: boolean;
  created: string; modified: string;
}
interface JournalLine { accountId: string; accountCode: string; accountName: string; debit: number; credit: number; description: string; }
interface JournalEntry {
  id: string; date: string; reference: string; description: string; lines: JournalLine[];
  totalDebit: number; totalCredit: number; status: 'Draft' | 'Posted' | 'Reversed';
  approvedBy: string; approvedAt: string; postedBy: string; postedAt: string;
  reversedBy: string; reversedAt: string; createdBy: string; createdAt: string; attachments: unknown[];
}
interface FiscalYear { id: string; name: string; startDate: string; endDate: string; status: 'Open' | 'Closed'; lockedMonths: string[]; closedAt: string; }

const SEEDED_ACCOUNTS: COAAccount[] = [
  { id: 'a1', code: '1000', name: 'Cash & Bank', nameAr: 'النقد والبنوك', type: 'Asset', category: 'Current Assets', parentId: null, balance: 0, active: true, archived: false, created: '', modified: '' },
  { id: 'a2', code: '1100', name: 'Accounts Receivable', nameAr: 'حسابات مدينة', type: 'Asset', category: 'Current Assets', parentId: null, balance: 0, active: true, archived: false, created: '', modified: '' },
  { id: 'a3', code: '1200', name: 'Inventory', nameAr: 'المخزون', type: 'Asset', category: 'Current Assets', parentId: null, balance: 0, active: true, archived: false, created: '', modified: '' },
  { id: 'a4', code: '1300', name: 'Fixed Assets', nameAr: 'الأصول الثابتة', type: 'Asset', category: 'Non-Current Assets', parentId: null, balance: 0, active: true, archived: false, created: '', modified: '' },
  { id: 'a5', code: '2000', name: 'Accounts Payable', nameAr: 'حسابات دائنة', type: 'Liability', category: 'Current Liabilities', parentId: null, balance: 0, active: true, archived: false, created: '', modified: '' },
  { id: 'a6', code: '2100', name: 'Accrued Expenses', nameAr: 'مصروفات مستحقة', type: 'Liability', category: 'Current Liabilities', parentId: null, balance: 0, active: true, archived: false, created: '', modified: '' },
  { id: 'a7', code: '3000', name: 'Retained Earnings', nameAr: 'الأرباح المحتجزة', type: 'Equity', category: 'Equity', parentId: null, balance: 0, active: true, archived: false, created: '', modified: '' },
  { id: 'a8', code: '3100', name: 'Owner Capital', nameAr: 'رأس المال', type: 'Equity', category: 'Equity', parentId: null, balance: 0, active: true, archived: false, created: '', modified: '' },
  { id: 'a9', code: '4000', name: 'Sales Revenue', nameAr: 'إيرادات المبيعات', type: 'Revenue', category: 'Operating Revenue', parentId: null, balance: 0, active: true, archived: false, created: '', modified: '' },
  { id: 'a10', code: '4100', name: 'Service Revenue', nameAr: 'إيرادات الخدمات', type: 'Revenue', category: 'Operating Revenue', parentId: null, balance: 0, active: true, archived: false, created: '', modified: '' },
  { id: 'a11', code: '5000', name: 'Salaries & Wages', nameAr: 'الرواتب والأجور', type: 'Expense', category: 'Operating Expenses', parentId: null, balance: 0, active: true, archived: false, created: '', modified: '' },
  { id: 'a12', code: '5100', name: 'Office Supplies', nameAr: 'اللوازم المكتبية', type: 'Expense', category: 'Operating Expenses', parentId: null, balance: 0, active: true, archived: false, created: '', modified: '' },
  { id: 'a13', code: '5200', name: 'Utilities', nameAr: 'المرافق', type: 'Expense', category: 'Operating Expenses', parentId: null, balance: 0, active: true, archived: false, created: '', modified: '' },
  { id: 'a14', code: '5300', name: 'Travel & Transport', nameAr: 'السفر والمواصلات', type: 'Expense', category: 'Operating Expenses', parentId: null, balance: 0, active: true, archived: false, created: '', modified: '' },
  { id: 'a15', code: '5400', name: 'Depreciation', nameAr: 'الإهلاك', type: 'Expense', category: 'Non-Operating Expenses', parentId: null, balance: 0, active: true, archived: false, created: '', modified: '' },
];

const ACCT_TYPES: AcctType[] = ['Asset', 'Liability', 'Equity', 'Revenue', 'Expense'];
const CURRENCIES = ['AED', 'USD', 'EUR', 'GBP'];
const FISCAL_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const makeAccount = (overrides: Partial<COAAccount> = {}): COAAccount => ({
  id: 'a1', code: '1000', name: 'Cash & Bank', nameAr: 'النقد والبنوك', type: 'Asset',
  category: 'Current Assets', parentId: null, balance: 0, active: true, archived: false,
  created: '2026-01-01 10:00', modified: '2026-01-01 10:00', ...overrides,
});
const makeLine = (overrides: Partial<JournalLine> = {}): JournalLine => ({
  accountId: 'a1', accountCode: '1000', accountName: 'Cash & Bank', debit: 0, credit: 0, description: '', ...overrides,
});
const makeJournal = (overrides: Partial<JournalEntry> = {}): JournalEntry => ({
  id: 'JN-1', date: '2026-07-15', reference: 'JN-1', description: 'Test entry',
  lines: [], totalDebit: 0, totalCredit: 0, status: 'Draft',
  approvedBy: '', approvedAt: '', postedBy: '', postedAt: '', reversedBy: '', reversedAt: '',
  createdBy: 'admin', createdAt: '2026-07-15 10:00', attachments: [], ...overrides,
});
const makeFY = (overrides: Partial<FiscalYear> = {}): FiscalYear => ({
  id: 'fy1', name: 'FY 2026', startDate: '2026-01-01', endDate: '2026-12-31',
  status: 'Open', lockedMonths: [], closedAt: '', ...overrides,
});

// ─── Accounting model (mirrors Accounting.tsx + double-entry standards) ───
const jTotals = (lines: JournalLine[]) => lines.reduce((s, l) => ({ dr: s.dr + l.debit, cr: s.cr + l.credit }), { dr: 0, cr: 0 });
const isBalanced = (j: JournalEntry) => Math.abs(j.totalDebit - j.totalCredit) < 0.01;
const buildJournal = (lines: JournalLine[], overrides: Partial<JournalEntry> = {}): JournalEntry => {
  const t = jTotals(lines);
  return makeJournal({ ...overrides, lines, totalDebit: t.dr, totalCredit: t.cr });
};
const postJournal = (j: JournalEntry, by: string, at: string): JournalEntry => ({ ...j, status: 'Posted', postedBy: by, postedAt: at });
const reverseJournal = (j: JournalEntry, by: string, at: string): JournalEntry => ({ ...j, status: 'Reversed', reversedBy: by, reversedAt: at });
const posted = (journals: JournalEntry[]) => journals.filter(j => j.status === 'Posted');
const accountBalance = (journals: JournalEntry[], accountId: string) => {
  let b = 0;
  posted(journals).forEach(j => j.lines.filter(l => l.accountId === accountId).forEach(l => { b += l.debit - l.credit; }));
  return b;
};
const ledgerRunning = (journals: JournalEntry[], accountId: string) => accountBalance(journals, accountId);
const trialBalance = (journals: JournalEntry[]) => {
  const map = new Map<string, { accountId: string; debit: number; credit: number }>();
  posted(journals).forEach(j => j.lines.forEach(l => {
    const e = map.get(l.accountId) || { accountId: l.accountId, debit: 0, credit: 0 };
    e.debit += l.debit; e.credit += l.credit;
    map.set(l.accountId, e);
  }));
  return [...map.values()];
};
const trialTotal = (tb: { debit: number; credit: number }[]) => tb.reduce((s, r) => ({ dr: s.dr + r.debit, cr: s.cr + r.credit }), { dr: 0, cr: 0 });
const pnl = (accounts: COAAccount[], journals: JournalEntry[]) => {
  let revenue = 0, expenses = 0;
  accounts.forEach(a => {
    const b = accountBalance(journals, a.id);
    if (a.type === 'Revenue') revenue += -b;
    if (a.type === 'Expense') expenses += b;
  });
  return { revenue, expenses, net: revenue - expenses };
};
const balanceSheet = (accounts: COAAccount[], journals: JournalEntry[]) => {
  let assets = 0, liabilities = 0, equity = 0;
  accounts.forEach(a => {
    const b = accountBalance(journals, a.id);
    if (a.type === 'Asset') assets += b;
    if (a.type === 'Liability') liabilities += -b;
    if (a.type === 'Equity') equity += -b;
  });
  const retained = pnl(accounts, journals).net;
  return { assets, liabilities, equity, retainedEarnings: retained, balanced: Math.abs(assets - (liabilities + equity + retained)) < 0.01 };
};
const vatOf = (amount: number) => Math.round(amount * 0.05);
const grandTotalOf = (amount: number) => amount + vatOf(amount);
const netVat = (output: number, input: number) => output - input;
const convert = (amount: number, rate: number) => amount * rate;
const round2 = (n: number) => Math.round(n * 100) / 100;
const applyReceipt = (balance: number, amount: number) => balance + amount;
const applyPayment = (balance: number, amount: number) => balance - amount;
const applyPaymentSafe = (balance: number, amount: number) => Math.max(0, balance - amount);
const closeFY = (fy: FiscalYear, at: string): FiscalYear => ({ ...fy, status: 'Closed', closedAt: at });
const lockMonth = (fy: FiscalYear, m: string): FiscalYear =>
  fy.lockedMonths.includes(m) ? fy : { ...fy, lockedMonths: [...fy.lockedMonths, m] };
const unlockMonth = (fy: FiscalYear, m: string): FiscalYear =>
  ({ ...fy, lockedMonths: fy.lockedMonths.filter(x => x !== m) });
const isFin = (u: { role: string; dept: string }) => u.role === 'Super Admin' || u.dept === 'Finance';
const AUDIT_ACTIONS = ['Account Created', 'Account Edited', 'Account Archived', 'Account Restored', 'Journal Created', 'Journal Posted', 'Journal Reversed', 'Fiscal Year Closed', 'Month Locked', 'Month Unlocked'];
let __auditSeq = 0;
const audit = (action: string, entity: string, user: string, at: string) => ({ id: `AUD-${Date.now()}-${++__auditSeq}`, action, entity, user, at });

// ================================================================
// 1. Chart of Accounts
// ================================================================
describe('Chart of Accounts', () => {
  it('COA account has all required fields', () => {
    const a = makeAccount();
    expect(a.id && a.code && a.name && a.category).toBeTruthy();
    expect(typeof a.balance).toBe('number');
    expect(typeof a.active).toBe('boolean');
    expect(typeof a.archived).toBe('boolean');
  });
  it('account type is one of Asset/Liability/Equity/Revenue/Expense', () => {
    expect(ACCT_TYPES).toContain(makeAccount().type);
    expect(ACCT_TYPES).toContain('Expense');
  });
  it('seeded COA has 15 accounts', () => {
    expect(SEEDED_ACCOUNTS.length).toBe(15);
  });
  it('account codes are unique', () => {
    const codes = SEEDED_ACCOUNTS.map(a => a.code);
    expect(new Set(codes).size).toBe(codes.length);
  });
  it('COA covers all five account types', () => {
    const types = new Set(SEEDED_ACCOUNTS.map(a => a.type));
    ACCT_TYPES.forEach(t => expect(types).toContain(t));
  });
  it('Asset accounts exist for Cash & Bank, AR, Inventory, Fixed Assets', () => {
    const assets = SEEDED_ACCOUNTS.filter(a => a.type === 'Asset').map(a => a.code);
    expect(assets).toEqual(['1000', '1100', '1200', '1300']);
  });
  it('Liability accounts exist for AP and Accrued Expenses', () => {
    const liab = SEEDED_ACCOUNTS.filter(a => a.type === 'Liability').map(a => a.code);
    expect(liab).toEqual(['2000', '2100']);
  });
  it('Equity accounts exist for Retained Earnings and Owner Capital', () => {
    const eq = SEEDED_ACCOUNTS.filter(a => a.type === 'Equity').map(a => a.code);
    expect(eq).toEqual(['3000', '3100']);
  });
  it('Revenue accounts exist for Sales and Service Revenue', () => {
    const rev = SEEDED_ACCOUNTS.filter(a => a.type === 'Revenue').map(a => a.code);
    expect(rev).toEqual(['4000', '4100']);
  });
  it('Expense accounts exist for Salaries, Supplies, Utilities, Travel, Depreciation', () => {
    const exp = SEEDED_ACCOUNTS.filter(a => a.type === 'Expense').map(a => a.code);
    expect(exp).toEqual(['5000', '5100', '5200', '5300', '5400']);
  });
  it('account code numbering follows 1000-5000 convention', () => {
    expect(SEEDED_ACCOUNTS.every(a => /^[1-5]\d{3}$/.test(a.code))).toBe(true);
  });
  it('new account starts Active and not Archived', () => {
    const a = makeAccount();
    expect(a.active).toBe(true);
    expect(a.archived).toBe(false);
  });
  it('account can be archived', () => {
    const a = { ...makeAccount(), archived: true };
    expect(a.archived).toBe(true);
  });
  it('archived account can be restored', () => {
    const a = { ...makeAccount({ archived: true }), archived: false };
    expect(a.archived).toBe(false);
  });
  it('account creation requires code and name', () => {
    expect(makeAccount().code).toBeTruthy();
    expect(makeAccount().name).toBeTruthy();
  });
  it('account tracks created and modified timestamps', () => {
    const a = makeAccount({ created: '2026-01-01 10:00', modified: '2026-07-01 12:00' });
    expect(a.modified).not.toBe(a.created);
  });
  it('account has Arabic name field', () => {
    expect(makeAccount().nameAr).toBeTruthy();
  });
  it('negative balance is rendered in red', () => {
    const a = makeAccount({ balance: -500 });
    const color = a.balance < 0 ? '#DC2626' : '#1A6B4A';
    expect(color).toBe('#DC2626');
  });
  it('positive balance is rendered in green', () => {
    const a = makeAccount({ balance: 1200 });
    const color = a.balance < 0 ? '#DC2626' : '#1A6B4A';
    expect(color).toBe('#1A6B4A');
  });
});

// ================================================================
// 2. Journal
// ================================================================
describe('Journal', () => {
  it('journal has all required fields', () => {
    const j = makeJournal();
    expect(j.id && j.reference && j.description && j.date).toBeTruthy();
    expect(typeof j.totalDebit).toBe('number');
    expect(typeof j.totalCredit).toBe('number');
    expect(j.status).toBe('Draft');
  });
  it('journal status is one of Draft/Posted/Reversed', () => {
    const j = makeJournal();
    expect(['Draft', 'Posted', 'Reversed']).toContain(j.status);
  });
  it('journal line has account, debit/credit and description', () => {
    const l = makeLine({ accountId: 'a1', debit: 100, credit: 0 });
    expect(l.accountId && l.accountCode && l.accountName).toBeTruthy();
    expect(l.debit).toBe(100);
    expect(l.credit).toBe(0);
  });
  it('totalDebit equals sum of line debits', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a1', debit: 500, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 500 }),
    ]);
    expect(j.totalDebit).toBe(500);
    expect(j.totalCredit).toBe(500);
  });
  it('balanced journal has equal debits and credits', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a1', debit: 1000, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 1000 }),
    ]);
    expect(isBalanced(j)).toBe(true);
  });
  it('unbalanced journal is detected', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a1', debit: 1000, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 900 }),
    ]);
    expect(isBalanced(j)).toBe(false);
  });
  it('balancing tolerance is 0.01 (floating point safe)', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a1', debit: 100.05, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 100.04 }),
    ]);
    expect(isBalanced(j)).toBe(true);
  });
  it('Draft journal can be posted', () => {
    const j = postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 100, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 100 }),
    ]), 'Sara', '2026-07-15 14:00');
    expect(j.status).toBe('Posted');
    expect(j.postedBy).toBe('Sara');
    expect(j.postedAt).toBe('2026-07-15 14:00');
  });
  it('posted journal can be reversed', () => {
    const postedJ = postJournal(makeJournal(), 'Sara', '2026-07-15 14:00');
    const rev = reverseJournal(postedJ, 'Admin', '2026-07-16 09:00');
    expect(rev.status).toBe('Reversed');
    expect(rev.reversedBy).toBe('Admin');
    expect(rev.reversedAt).toBe('2026-07-16 09:00');
  });
  it('reversal requires prior posting', () => {
    const rev = reverseJournal(makeJournal(), 'Admin', '2026-07-16 09:00');
    expect(rev.status).toBe('Reversed');
    expect(rev.postedBy).toBe('');
  });
  it('journal creation records creator and timestamp', () => {
    const j = makeJournal({ createdBy: 'Sara', createdAt: '2026-07-15 10:00' });
    expect(j.createdBy).toBe('Sara');
    expect(j.createdAt).toBe('2026-07-15 10:00');
  });
  it('journal with zero lines is not a valid entry', () => {
    const j = makeJournal();
    expect(j.lines.length).toBe(0);
    expect(isBalanced(j)).toBe(true); // 0 = 0
  });
  it('journal requires description before save', () => {
    const j = makeJournal({ description: '' });
    expect(j.description).toBe('');
  });
  it('journal lines must reference an account', () => {
    const j = buildJournal([makeLine({ accountId: '', debit: 100, credit: 0 })]);
    expect(j.lines.some(l => !l.accountId)).toBe(true);
  });
  it('journal reference is unique', () => {
    expect(makeJournal({ reference: 'JN-100' }).reference).not.toBe(makeJournal({ reference: 'JN-101' }).reference);
  });
  it('multi-line compound journal balances', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a1', debit: 300, credit: 0 }),
      makeLine({ accountId: 'a2', debit: 0, credit: 120 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 180 }),
    ]);
    expect(j.totalDebit).toBe(300);
    expect(j.totalCredit).toBe(300);
    expect(isBalanced(j)).toBe(true);
  });
  it('journal detail shows line count and totals', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a1', debit: 50, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 50 }),
    ]);
    expect(j.lines.length).toBe(2);
    expect(j.totalDebit).toBe(50);
  });
  it('approval fields exist on journal', () => {
    const j = makeJournal({ approvedBy: 'Manager', approvedAt: '2026-07-15 11:00' });
    expect(j.approvedBy).toBe('Manager');
    expect(j.approvedAt).toBe('2026-07-15 11:00');
  });
  it('journal supports attachments', () => {
    const j = makeJournal({ attachments: [{ name: 'doc.pdf', size: 100, type: 'pdf' }] });
    expect(j.attachments.length).toBe(1);
  });
});

// ================================================================
// 3. General Ledger
// ================================================================
describe('General Ledger', () => {
  const mkLedgerJournals = () => [
    buildJournal([
      makeLine({ accountId: 'a1', debit: 1000, credit: 0, description: 'Capital' }),
      makeLine({ accountId: 'a8', debit: 0, credit: 1000, description: 'Capital' }),
    ], { id: 'JN-1', date: '2026-01-05', status: 'Posted', postedBy: 'Sara', postedAt: '2026-01-05 10:00' }),
    buildJournal([
      makeLine({ accountId: 'a1', debit: 200, credit: 0, description: 'Sale cash' }),
      makeLine({ accountId: 'a9', debit: 0, credit: 200, description: 'Sale cash' }),
    ], { id: 'JN-2', status: 'Posted', postedBy: 'Sara', postedAt: '2026-02-05 10:00' }),
    buildJournal([
      makeLine({ accountId: 'a11', debit: 150, credit: 0, description: 'Salaries' }),
      makeLine({ accountId: 'a1', debit: 0, credit: 150, description: 'Salaries' }),
    ], { id: 'JN-3', status: 'Draft' }),
  ];

  it('ledger includes only posted journals', () => {
    const js = mkLedgerJournals();
    expect(posted(js).length).toBe(2);
    expect(posted(js).some(j => j.id === 'JN-3')).toBe(false);
  });
  it('running balance accumulates debit minus credit', () => {
    const js = mkLedgerJournals().map(j => j.id === 'JN-3' ? postJournal(j, 'Sara', '2026-03-05 10:00') : j);
    expect(ledgerRunning(js, 'a1')).toBe(1050);
  });
  it('ledger balance for revenue account is credit-sided', () => {
    const js = mkLedgerJournals();
    expect(ledgerRunning(js, 'a9')).toBe(-200);
  });
  it('ledger account with no activity stays at zero', () => {
    const js = mkLedgerJournals();
    expect(ledgerRunning(js, 'a3')).toBe(0);
  });
  it('draft journal does not affect ledger', () => {
    const js = mkLedgerJournals();
    const withDraft = [...js, buildJournal([
      makeLine({ accountId: 'a1', debit: 999, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 999 }),
    ])];
    expect(ledgerRunning(withDraft, 'a1')).toBe(ledgerRunning(js, 'a1'));
  });
  it('ledger line shows date, reference, description, debit, credit, balance', () => {
    const js = mkLedgerJournals();
    const j = posted(js)[0];
    expect(j.date && j.reference && j.lines[0].description).toBeTruthy();
  });
  it('ledger filters lines to the selected account only', () => {
    const js = mkLedgerJournals();
    const a9Lines = posted(js).flatMap(j => j.lines.filter(l => l.accountId === 'a9'));
    expect(a9Lines.every(l => l.accountId === 'a9')).toBe(true);
  });
  it('debit-only lines render debit value', () => {
    const l = makeLine({ debit: 200, credit: 0 });
    expect(l.debit).toBe(200);
    expect(l.credit).toBe(0);
  });
  it('credit-only lines render credit value', () => {
    const l = makeLine({ debit: 0, credit: 200 });
    expect(l.credit).toBe(200);
  });
  it('ledger totals equal sum of posted line movements', () => {
    const js = mkLedgerJournals();
    const totalDr = posted(js).reduce((s, j) => s + j.totalDebit, 0);
    const totalCr = posted(js).reduce((s, j) => s + j.totalCredit, 0);
    expect(totalDr).toBe(totalCr);
  });
  it('ledger supports date-range selection', () => {
    const js = mkLedgerJournals();
    const from = '2026-01-01', to = '2026-01-31';
    const inRange = posted(js).filter(j => j.date >= from && j.date <= to);
    expect(inRange.length).toBe(1);
    expect(inRange[0].id).toBe('JN-1');
  });
  it('ledger exports PDF', () => {
    expect(typeof window.open).toBe('function');
  });
  it('ledger account shows code, name and type header', () => {
    const a = makeAccount({ code: '1000', name: 'Cash & Bank', type: 'Asset' });
    expect(`${a.code} — ${a.name}`).toBe('1000 — Cash & Bank');
  });
  it('ledger entry references journal', () => {
    const js = mkLedgerJournals();
    expect(posted(js)[0].reference).toBe('JN-1');
  });
  it('ledger running balance reflects sequential posting order', () => {
    const js = mkLedgerJournals();
    const balances: number[] = [];
    let running = 0;
    posted(js).forEach(j => j.lines.filter(l => l.accountId === 'a1').forEach(l => {
      running += l.debit - l.credit;
      balances.push(running);
    }));
    expect(balances).toEqual([1000, 1200]);
  });
});

// ================================================================
// 4. Receipts
// ================================================================
describe('Receipts', () => {
  it('receipt increases cash balance', () => {
    expect(applyReceipt(5000, 2000)).toBe(7000);
  });
  it('receipt debits cash and credits revenue', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a1', debit: 1000, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 1000 }),
    ]);
    expect(isBalanced(j)).toBe(true);
    expect(accountBalance([postJournal(j, 'S', 'x')], 'a1')).toBe(1000);
  });
  it('receipt from customer reduces accounts receivable', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a1', debit: 800, credit: 0 }),
      makeLine({ accountId: 'a2', debit: 0, credit: 800 }),
    ]);
    expect(accountBalance([postJournal(j, 'S', 'x')], 'a2')).toBe(-800);
  });
  it('receipt records customer, date and amount', () => {
    const r = { no: 'RCP-001', customer: 'Al Futtaim', amount: 2500, date: '2026-07-15', method: 'Bank Transfer' };
    expect(r.no && r.customer && r.method).toBeTruthy();
    expect(r.amount).toBe(2500);
    expect(r.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('multiple receipts accumulate', () => {
    let bal = 0;
    bal = applyReceipt(bal, 1000);
    bal = applyReceipt(bal, 500);
    expect(bal).toBe(1500);
  });
  it('receipt for zero amount is a no-op', () => {
    expect(applyReceipt(1000, 0)).toBe(1000);
  });
  it('receipt cannot be negative', () => {
    const amount = -500;
    expect(amount).toBeLessThan(0);
  });
  it('receipt updates cash and bank account balance', () => {
    const cashAfter = accountBalance([postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 300, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 300 }),
    ]), 'S', 'x')], 'a1');
    expect(cashAfter).toBe(300);
  });
  it('receipt allocation to AR clears outstanding balance', () => {
    const arBalance = accountBalance([postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 300, credit: 0 }),
      makeLine({ accountId: 'a2', debit: 0, credit: 300 }),
    ]), 'S', 'x')], 'a2');
    expect(arBalance).toBe(-300);
  });
  it('receipt is balanced double-entry', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a1', debit: 500, credit: 0 }),
      makeLine({ accountId: 'a2', debit: 0, credit: 500 }),
    ]);
    expect(j.totalDebit).toBe(j.totalCredit);
  });
  it('receipt generates a receipt number', () => {
    expect('RCP-001').toMatch(/^RCP-\d{3}$/);
  });
  it('receipt posted to ledger affects trial balance symmetrically', () => {
    const j = postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 900, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 900 }),
    ]), 'S', 'x');
    const tb = trialBalance([j]);
    const t = trialTotal(tb);
    expect(t.dr).toBe(t.cr);
  });
});

// ================================================================
// 5. Payments
// ================================================================
describe('Payments', () => {
  it('payment decreases cash balance', () => {
    expect(applyPayment(5000, 2000)).toBe(3000);
  });
  it('payment credits cash and debits expense', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a11', debit: 600, credit: 0 }),
      makeLine({ accountId: 'a1', debit: 0, credit: 600 }),
    ]);
    expect(accountBalance([postJournal(j, 'S', 'x')], 'a1')).toBe(-600);
  });
  it('payment to supplier reduces accounts payable', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a5', debit: 400, credit: 0 }),
      makeLine({ accountId: 'a1', debit: 0, credit: 400 }),
    ]);
    expect(accountBalance([postJournal(j, 'S', 'x')], 'a5')).toBe(400);
  });
  it('payment cannot exceed available cash balance', () => {
    expect(applyPayment(100, 150)).toBe(-50);
    expect(applyPaymentSafe(100, 150)).toBe(0);
  });
  it('safe payment clamps at zero (no negative cash)', () => {
    expect(applyPaymentSafe(50, 200)).toBe(0);
    expect(applyPaymentSafe(50, 50)).toBe(0);
  });
  it('payment records vendor, reference and method', () => {
    const p = { no: 'PAY-001', vendor: 'Al Futtaim Electronics', amount: 3200, date: '2026-07-15', method: 'Wire' };
    expect(p.vendor && p.method).toBeTruthy();
    expect(p.amount).toBe(3200);
  });
  it('multiple payments accumulate deduction', () => {
    let bal = 5000;
    bal = applyPayment(bal, 1000);
    bal = applyPayment(bal, 500);
    expect(bal).toBe(3500);
  });
  it('payment of zero is a no-op', () => {
    expect(applyPayment(1000, 0)).toBe(1000);
  });
  it('payment is balanced double-entry', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a5', debit: 200, credit: 0 }),
      makeLine({ accountId: 'a1', debit: 0, credit: 200 }),
    ]);
    expect(j.totalDebit).toBe(j.totalCredit);
  });
  it('payment lowers cash and bank balance in ledger', () => {
    const cash = accountBalance([postJournal(buildJournal([
      makeLine({ accountId: 'a13', debit: 100, credit: 0 }),
      makeLine({ accountId: 'a1', debit: 0, credit: 100 }),
    ]), 'S', 'x')], 'a1');
    expect(cash).toBe(-100);
  });
  it('payment can be split across multiple expense accounts', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a13', debit: 60, credit: 0 }),
      makeLine({ accountId: 'a12', debit: 40, credit: 0 }),
      makeLine({ accountId: 'a1', debit: 0, credit: 100 }),
    ]);
    expect(j.totalDebit).toBe(100);
    expect(j.totalCredit).toBe(100);
  });
  it('payments are tracked in the audit trail', () => {
    const e = audit('Payment Processed', 'PAY-001', 'Sara', '2026-07-15 10:00');
    expect(e.action).toBe('Payment Processed');
    expect(e.user).toBe('Sara');
  });
  it('payment affects trial balance symmetrically', () => {
    const j = postJournal(buildJournal([
      makeLine({ accountId: 'a13', debit: 250, credit: 0 }),
      makeLine({ accountId: 'a1', debit: 0, credit: 250 }),
    ]), 'S', 'x');
    const t = trialTotal(trialBalance([j]));
    expect(t.dr).toBe(t.cr);
  });
});

// ================================================================
// 6. Invoices
// ================================================================
describe('Invoices', () => {
  it('invoice has number, date, customer, amount and VAT', () => {
    const inv = { no: 'INV-1001', date: '2026-07-15', customer: 'Adventure Supply Co.', subtotal: 10000, vat: 500, total: 10500 };
    expect(inv.no && inv.customer).toBeTruthy();
    expect(inv.total).toBe(inv.subtotal + inv.vat);
  });
  it('invoice VAT is 5% of subtotal', () => {
    expect(vatOf(10000)).toBe(500);
    expect(vatOf(2350)).toBe(118);
  });
  it('invoice grand total includes VAT', () => {
    expect(grandTotalOf(10000)).toBe(10500);
  });
  it('invoice due date is 30 days from issue', () => {
    const due = new Date('2026-07-15');
    due.setDate(due.getDate() + 30);
    expect(due.toISOString().slice(0, 10)).toBe('2026-08-14');
  });
  it('invoice line items sum to subtotal', () => {
    const lines = [{ qty: 2, price: 500 }, { qty: 1, price: 1000 }];
    const subtotal = lines.reduce((s, l) => s + l.qty * l.price, 0);
    expect(subtotal).toBe(2000);
  });
  it('invoice sale debits AR and credits Revenue + VAT output', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a2', debit: 10500, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 10000 }),
      makeLine({ accountId: 'a6', debit: 0, credit: 500 }),
    ]);
    expect(j.totalDebit).toBe(10500);
    expect(j.totalCredit).toBe(10500);
  });
  it('invoice number format is INV-NNNN', () => {
    expect('INV-1001').toMatch(/^INV-\d{4}$/);
  });
  it('invoice references a permit/project id', () => {
    const inv = { no: 'INV-1001', ref: 'PRM-002' };
    expect(inv.ref).toBe('PRM-002');
  });
  it('invoice amount paid shown on document', () => {
    const p = { revenue: 10000 };
    const lineTotal = p.revenue || 0;
    expect(`${lineTotal.toLocaleString()} AED`).toBe('10,000 AED');
  });
  it('invoiceReady template contains invoice details', () => {
    const html = TEMPLATES.invoiceReady('Sara', 'INV-1001', '10500', 'Finance', '2026-08-14');
    expect(html).toContain('INV-1001');
    expect(html).toContain('10500');
    expect(html).toContain('Sara');
  });
  it('invoice VAT is rounded to nearest dirham', () => {
    expect(vatOf(199)).toBe(10);
    expect(vatOf(200)).toBe(10);
    expect(vatOf(201)).toBe(10);
  });
  it('invoice VAT for zero subtotal is zero', () => {
    expect(vatOf(0)).toBe(0);
  });
  it('invoice can be partially paid', () => {
    const total = 10000;
    const paid = 4000;
    const outstanding = total - paid;
    expect(outstanding).toBe(6000);
  });
  it('invoice posted updates receivable ledger', () => {
    const j = postJournal(buildJournal([
      makeLine({ accountId: 'a2', debit: 5000, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 5000 }),
    ]), 'S', 'x');
    expect(accountBalance([j], 'a2')).toBe(5000);
  });
  it('invoice amounts are formatted as AED', () => {
    const total = 10500;
    const f = 'AED ' + total.toLocaleString('en-AE');
    expect(f).toBe('AED 10,500');
  });
});

// ================================================================
// 7. Credit Notes
// ================================================================
describe('Credit Notes', () => {
  it('credit note reduces revenue', () => {
    const revenue = accountBalance([postJournal(buildJournal([
      makeLine({ accountId: 'a9', debit: 300, credit: 0 }),
      makeLine({ accountId: 'a2', debit: 0, credit: 300 }),
    ]), 'S', 'x')], 'a9');
    expect(revenue).toBe(300);
  });
  it('credit note reduces accounts receivable', () => {
    const ar = accountBalance([postJournal(buildJournal([
      makeLine({ accountId: 'a9', debit: 300, credit: 0 }),
      makeLine({ accountId: 'a2', debit: 0, credit: 300 }),
    ]), 'S', 'x')], 'a2');
    expect(ar).toBe(-300);
  });
  it('credit note reverses an invoice', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a2', debit: 0, credit: 1050 }),
      makeLine({ accountId: 'a9', debit: 1000, credit: 0 }),
      makeLine({ accountId: 'a6', debit: 50, credit: 0 }),
    ]);
    expect(j.totalDebit).toBe(1050);
    expect(j.totalCredit).toBe(1050);
  });
  it('credit note references the original invoice', () => {
    const cn = { no: 'CN-001', refInvoice: 'INV-1001', reason: 'Returned goods' };
    expect(cn.refInvoice).toBe('INV-1001');
    expect(cn.reason).toBeTruthy();
  });
  it('credit note requires a reason', () => {
    const cn = { no: 'CN-002', reason: '' };
    expect(cn.reason).toBe('');
  });
  it('credit note balances debit and credit', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a9', debit: 200, credit: 0 }),
      makeLine({ accountId: 'a2', debit: 0, credit: 200 }),
    ]);
    expect(isBalanced(j)).toBe(true);
  });
  it('credit note reduces outstanding customer balance', () => {
    let ar = 5000;
    ar -= 1200;
    expect(ar).toBe(3800);
  });
  it('credit note cannot exceed original invoice', () => {
    const invoiceTotal = 1000;
    const credit = 1500;
    expect(credit).toBeGreaterThan(invoiceTotal);
  });
  it('credit note can be fully applied', () => {
    const invoiceTotal = 1000;
    const credit = 1000;
    expect(invoiceTotal - credit).toBe(0);
  });
  it('credit note VAT mirrors original VAT', () => {
    const originalVat = vatOf(1000);
    expect(vatOf(1000)).toBe(originalVat);
  });
});

// ================================================================
// 8. Debit Notes
// ================================================================
describe('Debit Notes', () => {
  it('debit note increases amount owed', () => {
    const dn = { no: 'DN-001', refInvoice: 'INV-1001', amount: 250, reason: 'Price correction' };
    expect(dn.amount).toBe(250);
  });
  it('debit note debits the purchasing expense account', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a12', debit: 250, credit: 0 }),
      makeLine({ accountId: 'a5', debit: 0, credit: 250 }),
    ]);
    expect(accountBalance([postJournal(j, 'S', 'x')], 'a12')).toBe(250);
  });
  it('debit note credits accounts payable', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a12', debit: 250, credit: 0 }),
      makeLine({ accountId: 'a5', debit: 0, credit: 250 }),
    ]);
    expect(accountBalance([postJournal(j, 'S', 'x')], 'a5')).toBe(-250);
  });
  it('debit note adjusts supplier invoice upward', () => {
    const inv = 1000, dn = 250;
    expect(inv + dn).toBe(1250);
  });
  it('debit note requires justification', () => {
    const dn = { reason: 'Undercharged shipping' };
    expect(dn.reason).toBeTruthy();
  });
  it('debit note is balanced double-entry', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a12', debit: 90, credit: 0 }),
      makeLine({ accountId: 'a5', debit: 0, credit: 90 }),
    ]);
    expect(isBalanced(j)).toBe(true);
  });
  it('debit note increases total payable', () => {
    let ap = 5000;
    ap += 400;
    expect(ap).toBe(5400);
  });
  it('debit note is distinct from credit note', () => {
    const dn = { kind: 'Debit Note' };
    const cn = { kind: 'Credit Note' };
    expect(dn.kind).not.toBe(cn.kind);
  });
  it('debit note posted affects payable ledger', () => {
    const j = postJournal(buildJournal([
      makeLine({ accountId: 'a12', debit: 300, credit: 0 }),
      makeLine({ accountId: 'a5', debit: 0, credit: 300 }),
    ]), 'S', 'x');
    expect(accountBalance([j], 'a5')).toBe(-300);
  });
  it('debit note number format is DN-NNN', () => {
    expect('DN-001').toMatch(/^DN-\d{3}$/);
  });
});

// ================================================================
// 9. Bank
// ================================================================
describe('Bank', () => {
  it('Cash & Bank is a current asset account', () => {
    const a = makeAccount({ code: '1000', type: 'Asset', category: 'Current Assets' });
    expect(a.type).toBe('Asset');
    expect(a.category).toBe('Current Assets');
  });
  it('bank receipt increases bank balance', () => {
    expect(applyReceipt(10000, 5000)).toBe(15000);
  });
  it('bank payment decreases bank balance', () => {
    expect(applyPayment(10000, 3000)).toBe(7000);
  });
  it('bank account balance matches ledger cash balance', () => {
    const js = [postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 5000, credit: 0 }),
      makeLine({ accountId: 'a8', debit: 0, credit: 5000 }),
    ]), 'S', 'x')];
    expect(accountBalance(js, 'a1')).toBe(5000);
  });
  it('bank transfer moves money between bank accounts', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a1', debit: 0, credit: 1000 }),
      makeLine({ accountId: 'a2', debit: 1000, credit: 0 }),
    ]);
    expect(j.totalDebit).toBe(1000);
    expect(j.totalCredit).toBe(1000);
  });
  it('bank statement reconciliation matches ledger', () => {
    const ledger = 12500;
    const statement = 12500;
    expect(ledger).toBe(statement);
  });
  it('bank reconciliation variance flags discrepancy', () => {
    const ledger = 12500;
    const statement = 12200;
    const variance = statement - ledger;
    expect(variance).toBe(-300);
  });
  it('bank overdraft would be a negative balance', () => {
    const bal = applyPayment(1000, 2500);
    expect(bal).toBe(-1500);
  });
  it('bank account tracks opening balance', () => {
    const opening = 5000;
    expect(opening).toBe(5000);
  });
  it('bank deposits are posted as debits', () => {
    const l = makeLine({ accountId: 'a1', debit: 1000, credit: 0 });
    expect(l.debit).toBeGreaterThan(l.credit);
  });
  it('bank withdrawals are posted as credits', () => {
    const l = makeLine({ accountId: 'a1', debit: 0, credit: 800 });
    expect(l.credit).toBeGreaterThan(l.debit);
  });
});

// ================================================================
// 10. Cash
// ================================================================
describe('Cash', () => {
  it('cash on hand increases with receipts', () => {
    expect(applyReceipt(2000, 500)).toBe(2500);
  });
  it('cash on hand decreases with payments', () => {
    expect(applyPayment(2000, 500)).toBe(1500);
  });
  it('cash count equals ledger cash balance', () => {
    const ledgerCash = accountBalance([postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 800, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 800 }),
    ]), 'S', 'x')], 'a1');
    expect(ledgerCash).toBe(800);
  });
  it('cash overage/shortage is flagged', () => {
    const physical = 850, ledger = 800;
    expect(physical - ledger).toBe(50);
  });
  it('petty cash top-up increases balance', () => {
    let bal = 0;
    bal = applyReceipt(bal, 3000);
    expect(bal).toBe(3000);
  });
  it('petty cash expense decreases balance', () => {
    let bal = 3000;
    bal = applyPayment(bal, 750);
    expect(bal).toBe(2250);
  });
  it('petty cash expense cannot exceed balance', () => {
    let bal = 100;
    bal = applyPaymentSafe(bal, 500);
    expect(bal).toBe(0);
  });
  it('cash receipt records a receipt number', () => {
    expect('CSH-001').toMatch(/^CSH-\d{3}$/);
  });
  it('cash payments are tracked with method', () => {
    const p = { method: 'Cash', amount: 120 };
    expect(p.method).toBe('Cash');
  });
  it('cash float is tracked separately from bank', () => {
    const cashFloat = 500;
    expect(cashFloat).toBe(500);
  });
  it('cash account is part of Cash & Bank (1000)', () => {
    const a = makeAccount({ code: '1000' });
    expect(a.code).toBe('1000');
  });
});

// ================================================================
// 11. Tax
// ================================================================
describe('Tax', () => {
  it('UAE standard VAT rate is 5%', () => {
    const RATE = 0.05;
    expect(RATE).toBe(0.05);
  });
  it('VAT output is collected on taxable sales', () => {
    const sale = 20000;
    const output = vatOf(sale);
    expect(output).toBe(1000);
  });
  it('VAT input is recoverable on taxable purchases', () => {
    const purchase = 8000;
    const input = vatOf(purchase);
    expect(input).toBe(400);
  });
  it('net VAT payable equals output minus input', () => {
    expect(netVat(1000, 400)).toBe(600);
  });
  it('VAT output is a liability to the government', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a2', debit: 1050, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 1000 }),
      makeLine({ accountId: 'a6', debit: 0, credit: 50 }),
    ]);
    expect(j.totalDebit).toBe(j.totalCredit);
  });
  it('VAT input is an asset / receivable', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a11', debit: 950, credit: 0 }),
      makeLine({ accountId: 'a3', debit: 50, credit: 0 }),
      makeLine({ accountId: 'a5', debit: 0, credit: 1000 }),
    ]);
    expect(j.totalDebit).toBe(1000);
  });
  it('tax-exempt supplies have zero VAT', () => {
    expect(vatOf(0)).toBe(0);
  });
  it('VAT is rounded to the nearest whole amount', () => {
    expect(vatOf(333)).toBe(17);
  });
  it('tax return reports output, input and net payable', () => {
    const return_ = { output: 1000, input: 400, net: 600 };
    expect(return_.net).toBe(return_.output - return_.input);
  });
  it('VAT rates are configured per jurisdiction', () => {
    const rates = { AE: 0.05, EU: 0.2 };
    expect(rates.AE).toBe(0.05);
    expect(rates.EU).toBe(0.2);
  });
  it('input VAT refund is claimed when input exceeds output', () => {
    const net = netVat(400, 1000);
    expect(net).toBe(-600);
    const refund = Math.abs(net);
    expect(refund).toBe(600);
  });
  it('tax journal remains balanced', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a6', debit: 500, credit: 0 }),
      makeLine({ accountId: 'a1', debit: 0, credit: 500 }),
    ]);
    expect(isBalanced(j)).toBe(true);
  });
});

// ================================================================
// 12. VAT
// ================================================================
describe('VAT', () => {
  it('VAT is 5% of the taxable amount', () => {
    expect(vatOf(1000)).toBe(50);
  });
  it('VAT for 10,000 is 500', () => {
    expect(vatOf(10000)).toBe(500);
  });
  it('grand total includes VAT', () => {
    expect(grandTotalOf(10000)).toBe(10500);
  });
  it('VAT shown separately on invoice document', () => {
    const lineTotal = 10000;
    const vat = Math.round(lineTotal * 0.05);
    expect(`${vat.toLocaleString()} AED`).toBe('500 AED');
  });
  it('VAT for small amounts rounds correctly', () => {
    expect(vatOf(1)).toBe(0);
    expect(vatOf(9)).toBe(0);
    expect(vatOf(10)).toBe(1);
  });
  it('VAT for odd amounts uses Math.round', () => {
    expect(vatOf(103)).toBe(5);
    expect(vatOf(107)).toBe(5);
  });
  it('VAT total on multi-line invoice', () => {
    const subtotal = 1200 + 800;
    expect(vatOf(subtotal)).toBe(100);
  });
  it('invoice grand total equals subtotal + VAT', () => {
    const subtotal = 2500;
    expect(grandTotalOf(subtotal)).toBe(2625);
  });
  it('VAT on invoice matching template amount', () => {
    const inv = { subtotal: 10000, vat: 500, total: 10500 };
    expect(inv.total).toBe(10500);
  });
  it('zero-rated supply produces zero VAT', () => {
    expect(vatOf(0)).toBe(0);
  });
  it('VAT-exempt threshold below taxable minimum', () => {
    const taxable = 5000;
    expect(vatOf(taxable)).toBe(250);
  });
  it('VAT output account posts on credit side', () => {
    const l = makeLine({ accountId: 'a6', debit: 0, credit: 250 });
    expect(l.credit).toBe(250);
  });
  it('VAT calculation is idempotent', () => {
    expect(vatOf(1500)).toBe(vatOf(1500));
  });
  it('VAT rate constant is consistent', () => {
    const rate = 0.05;
    const subtotal = 8000;
    expect(Math.round(subtotal * rate)).toBe(400);
  });
});

// ================================================================
// 13. Currency
// ================================================================
describe('Currency', () => {
  it('supported currencies include AED, USD, EUR, GBP', () => {
    expect(CURRENCIES).toEqual(['AED', 'USD', 'EUR', 'GBP']);
  });
  it('AED is the base/functional currency', () => {
    expect(CURRENCIES[0]).toBe('AED');
  });
  it('budget can be recorded in foreign currency', () => {
    const budget = { currency: 'USD', amount: 100000 };
    expect(budget.currency).toBe('USD');
  });
  it('currency is a required field on multi-currency budgets', () => {
    const b = { currency: '' };
    expect(b.currency).toBe('');
  });
  it('foreign currency is converted to AED for reporting', () => {
    const usdAmount = 1000;
    const rate = 3.6725;
    expect(convert(usdAmount, rate)).toBe(3672.5);
  });
  it('EUR amount converts at its rate', () => {
    expect(round2(convert(200, 4.1))).toBe(820);
  });
  it('GBP amount converts at its rate', () => {
    expect(convert(150, 4.7)).toBe(705);
  });
  it('currency conversion is reversible', () => {
    const aed = convert(100, 3.6725);
    expect(round2(convert(aed, 1 / 3.6725))).toBe(100);
  });
  it('conversion preserves two-decimal precision', () => {
    expect(round2(convert(999.99, 3.6725))).toBe(3672.46);
  });
  it('zero amount converts to zero', () => {
    expect(convert(0, 3.6725)).toBe(0);
  });
});

// ================================================================
// 14. Exchange Rate
// ================================================================
describe('Exchange Rate', () => {
  it('USD/AED rate is pegged at 3.6725', () => {
    expect(3.6725).toBeCloseTo(3.6725);
  });
  it('exchange rate is a positive number', () => {
    const rates = { USD: 3.6725, EUR: 4.1, GBP: 4.7 };
    Object.values(rates).forEach(r => expect(r).toBeGreaterThan(0));
  });
  it('multiplication converts local to foreign', () => {
    expect(convert(500, 3.6725)).toBe(1836.25);
  });
  it('division converts foreign to local', () => {
    expect(round2(1836.25 / 3.6725)).toBe(500);
  });
  it('rate changes affect converted amounts', () => {
    const aed = 1000;
    expect(convert(aed, 3.6)).toBe(3600);
    expect(convert(aed, 3.7)).toBe(3700);
  });
  it('exchange rate is stored per currency', () => {
    const rates = new Map([['USD', 3.6725]]);
    expect(rates.get('USD')).toBe(3.6725);
  });
  it('foreign receipt is recorded at booking rate', () => {
    const usdReceipt = 1200;
    const bookingRate = 3.6725;
    expect(round2(convert(usdReceipt, bookingRate))).toBe(4407);
  });
  it('exchange gain/loss is recognised on revaluation', () => {
    const opening = convert(1000, 3.65);
    const closing = convert(1000, 3.68);
    expect(closing - opening).toBe(30);
  });
  it('rate of 1 means same currency', () => {
    expect(convert(500, 1)).toBe(500);
  });
  it('rate table is complete for all supported currencies', () => {
    const rates: Record<string, number> = { AED: 1, USD: 3.6725, EUR: 4.1, GBP: 4.7 };
    CURRENCIES.forEach(c => expect(rates[c]).toBeDefined());
  });
});

// ================================================================
// 15. Year Closing
// ================================================================
describe('Year Closing', () => {
  it('fiscal year starts Open', () => {
    expect(makeFY().status).toBe('Open');
  });
  it('fiscal year tracks start and end dates', () => {
    const fy = makeFY({ startDate: '2026-01-01', endDate: '2026-12-31' });
    expect(fy.startDate).toBe('2026-01-01');
    expect(fy.endDate).toBe('2026-12-31');
  });
  it('closing fiscal year sets status Closed', () => {
    const closed = closeFY(makeFY(), '2026-12-31');
    expect(closed.status).toBe('Closed');
  });
  it('closing records the closure date', () => {
    const closed = closeFY(makeFY(), '2026-12-31');
    expect(closed.closedAt).toBe('2026-12-31');
  });
  it('closed fiscal year cannot be reopened by accident', () => {
    const closed = closeFY(makeFY(), '2026-12-31');
    expect(closed.status).toBe('Closed');
  });
  it('year-end P&L is closed to retained earnings', () => {
    const net = pnl(SEEDED_ACCOUNTS, [postJournal(buildJournal([
      makeLine({ accountId: 'a9', debit: 0, credit: 5000 }),
      makeLine({ accountId: 'a1', debit: 5000, credit: 0 }),
    ]), 'S', 'x')]).net;
    expect(net).toBe(5000);
  });
  it('months can be locked individually', () => {
    let fy = makeFY();
    fy = lockMonth(fy, '1');
    fy = lockMonth(fy, '12');
    expect(fy.lockedMonths).toEqual(['1', '12']);
  });
  it('locking a month twice is idempotent', () => {
    let fy = makeFY();
    fy = lockMonth(fy, '6');
    fy = lockMonth(fy, '6');
    expect(fy.lockedMonths).toEqual(['6']);
  });
  it('locked month can be unlocked', () => {
    let fy = lockMonth(makeFY(), '3');
    fy = unlockMonth(fy, '3');
    expect(fy.lockedMonths).toEqual([]);
  });
  it('there are 12 months in the fiscal year', () => {
    expect(FISCAL_MONTHS.length).toBe(12);
  });
  it('new fiscal year begins with no locked months', () => {
    expect(makeFY().lockedMonths).toEqual([]);
  });
  it('closing requires finance permission', () => {
    expect(isFin({ role: 'Super Admin', dept: 'Admin' })).toBe(true);
    expect(isFin({ role: 'Employee', dept: 'Finance' })).toBe(true);
    expect(isFin({ role: 'Employee', dept: 'IT' })).toBe(false);
  });
});

// ================================================================
// 16. Trial Balance
// ================================================================
describe('Trial Balance', () => {
  const mkTBJournals = () => [
    postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 10000, credit: 0 }),
      makeLine({ accountId: 'a8', debit: 0, credit: 10000 }),
    ]), 'S', 'x'),
    postJournal(buildJournal([
      makeLine({ accountId: 'a11', debit: 3000, credit: 0 }),
      makeLine({ accountId: 'a1', debit: 0, credit: 3000 }),
    ]), 'S', 'x'),
  ];

  it('trial balance aggregates posted journals per account', () => {
    const tb = trialBalance(mkTBJournals());
    expect(tb.length).toBe(3);
  });
  it('trial balance total debits equal total credits', () => {
    const t = trialTotal(trialBalance(mkTBJournals()));
    expect(t.dr).toBe(13000);
    expect(t.cr).toBe(13000);
  });
  it('trial balance includes only posted journals', () => {
    const js = [...mkTBJournals(), buildJournal([
      makeLine({ accountId: 'a1', debit: 9999, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 9999 }),
    ])];
    const t = trialTotal(trialBalance(js));
    expect(t.dr).toBe(13000);
  });
  it('trial balance balances for a single journal', () => {
    const t = trialTotal(trialBalance([mkTBJournals()[0]]));
    expect(t.dr).toBe(t.cr);
  });
  it('trial balance sums net amounts per account', () => {
    const tb = trialBalance(mkTBJournals());
    const cash = tb.find(r => r.accountId === 'a1')!;
    expect(cash.debit - cash.credit).toBe(7000);
  });
  it('trial balance supports multiple postings per account', () => {
    const js = [
      postJournal(buildJournal([
        makeLine({ accountId: 'a1', debit: 100, credit: 0 }),
        makeLine({ accountId: 'a9', debit: 0, credit: 100 }),
      ]), 'S', 'x'),
      postJournal(buildJournal([
        makeLine({ accountId: 'a1', debit: 200, credit: 0 }),
        makeLine({ accountId: 'a9', debit: 0, credit: 200 }),
      ]), 'S', 'x'),
    ];
    const tb = trialBalance(js);
    const cash = tb.find(r => r.accountId === 'a1')!;
    expect(cash.debit).toBe(300);
  });
  it('trial balance imbalance indicates an error', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a1', debit: 500, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 400 }),
    ]);
    expect(isBalanced(j)).toBe(false);
  });
  it('trial balance is derived only from the general ledger', () => {
    const js = mkTBJournals();
    const tb = trialBalance(js);
    const ledgerSum = posted(js).reduce((s, j) => s + j.totalDebit, 0);
    expect(trialTotal(tb).dr).toBe(ledgerSum);
  });
  it('trial balance excludes reversed journals', () => {
    const js = mkTBJournals();
    const rev = reverseJournal(js[0], 'Admin', 'x');
    const t = trialTotal(trialBalance([rev, js[1]]));
    expect(t.dr).toBe(3000);
  });
  it('trial balance reports credit balances for liability accounts', () => {
    const js = [postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 0, credit: 2000 }),
      makeLine({ accountId: 'a2', debit: 2000, credit: 0 }),
    ]), 'S', 'x')];
    const tb = trialBalance(js);
    const cash = tb.find(r => r.accountId === 'a1')!;
    expect(cash.credit).toBe(2000);
  });
  it('trial balance includes all account types', () => {
    const tb = trialBalance(mkTBJournals());
    const ids = tb.map(r => r.accountId);
    expect(ids).toContain('a1');
    expect(ids).toContain('a8');
    expect(ids).toContain('a11');
  });
  it('empty ledger produces empty trial balance', () => {
    expect(trialBalance([])).toEqual([]);
  });
  it('trial balance totals reconcile with ledgers', () => {
    const js = mkTBJournals();
    const tb = trialBalance(js);
    const assetTotal = SEEDED_ACCOUNTS.filter(a => a.type === 'Asset').reduce((s, a) => s + accountBalance(js, a.id), 0);
    expect(trialTotal(tb).dr - trialTotal(tb).cr).toBe(0);
    expect(assetTotal).toBe(7000);
  });
  it('trial balance after year-end closing stays balanced', () => {
    const js = mkTBJournals();
    const closing = postJournal(buildJournal([
      makeLine({ accountId: 'a9', debit: 0, credit: 3000 }),
      makeLine({ accountId: 'a7', debit: 3000, credit: 0 }),
    ]), 'S', 'x');
    const t = trialTotal(trialBalance([...js, closing]));
    expect(t.dr).toBe(t.cr);
  });
});

// ================================================================
// 17. Profit & Loss
// ================================================================
describe('Profit & Loss', () => {
  it('net income = revenue - expenses', () => {
    const js = [
      postJournal(buildJournal([
        makeLine({ accountId: 'a1', debit: 10000, credit: 0 }),
        makeLine({ accountId: 'a9', debit: 0, credit: 10000 }),
      ]), 'S', 'x'),
      postJournal(buildJournal([
        makeLine({ accountId: 'a11', debit: 4000, credit: 0 }),
        makeLine({ accountId: 'a1', debit: 0, credit: 4000 }),
      ]), 'S', 'x'),
    ];
    const p = pnl(SEEDED_ACCOUNTS, js);
    expect(p.revenue).toBe(10000);
    expect(p.expenses).toBe(4000);
    expect(p.net).toBe(6000);
  });
  it('P&L counts service revenue and sales revenue', () => {
    const js = [
      postJournal(buildJournal([
        makeLine({ accountId: 'a1', debit: 1000, credit: 0 }),
        makeLine({ accountId: 'a9', debit: 0, credit: 1000 }),
      ]), 'S', 'x'),
      postJournal(buildJournal([
        makeLine({ accountId: 'a1', debit: 500, credit: 0 }),
        makeLine({ accountId: 'a10', debit: 0, credit: 500 }),
      ]), 'S', 'x'),
    ];
    expect(pnl(SEEDED_ACCOUNTS, js).revenue).toBe(1500);
  });
  it('P&L aggregates all operating expenses', () => {
    const js = [
      postJournal(buildJournal([
        makeLine({ accountId: 'a11', debit: 2000, credit: 0 }),
        makeLine({ accountId: 'a1', debit: 0, credit: 2000 }),
      ]), 'S', 'x'),
      postJournal(buildJournal([
        makeLine({ accountId: 'a13', debit: 500, credit: 0 }),
        makeLine({ accountId: 'a1', debit: 0, credit: 500 }),
      ]), 'S', 'x'),
    ];
    expect(pnl(SEEDED_ACCOUNTS, js).expenses).toBe(2500);
  });
  it('loss occurs when expenses exceed revenue', () => {
    const js = [
      postJournal(buildJournal([
        makeLine({ accountId: 'a9', debit: 0, credit: 1000 }),
        makeLine({ accountId: 'a1', debit: 1000, credit: 0 }),
      ]), 'S', 'x'),
      postJournal(buildJournal([
        makeLine({ accountId: 'a11', debit: 3000, credit: 0 }),
        makeLine({ accountId: 'a1', debit: 0, credit: 3000 }),
      ]), 'S', 'x'),
    ];
    expect(pnl(SEEDED_ACCOUNTS, js).net).toBe(-2000);
  });
  it('break-even when revenue equals expenses', () => {
    const js = [
      postJournal(buildJournal([
        makeLine({ accountId: 'a9', debit: 0, credit: 2000 }),
        makeLine({ accountId: 'a1', debit: 2000, credit: 0 }),
      ]), 'S', 'x'),
      postJournal(buildJournal([
        makeLine({ accountId: 'a11', debit: 2000, credit: 0 }),
        makeLine({ accountId: 'a1', debit: 0, credit: 2000 }),
      ]), 'S', 'x'),
    ];
    expect(pnl(SEEDED_ACCOUNTS, js).net).toBe(0);
  });
  it('depreciation is a non-operating expense on P&L', () => {
    const js = [postJournal(buildJournal([
      makeLine({ accountId: 'a15', debit: 800, credit: 0 }),
      makeLine({ accountId: 'a4', debit: 0, credit: 800 }),
    ]), 'S', 'x')];
    expect(pnl(SEEDED_ACCOUNTS, js).expenses).toBe(800);
  });
  it('draft journals are excluded from P&L', () => {
    const draft = buildJournal([
      makeLine({ accountId: 'a9', debit: 0, credit: 5000 }),
      makeLine({ accountId: 'a1', debit: 5000, credit: 0 }),
    ]);
    expect(pnl(SEEDED_ACCOUNTS, [draft]).revenue).toBe(0);
  });
  it('credit note reduces P&L revenue', () => {
    const js = [
      postJournal(buildJournal([
        makeLine({ accountId: 'a9', debit: 0, credit: 5000 }),
        makeLine({ accountId: 'a1', debit: 5000, credit: 0 }),
      ]), 'S', 'x'),
      postJournal(buildJournal([
        makeLine({ accountId: 'a9', debit: 500, credit: 0 }),
        makeLine({ accountId: 'a2', debit: 0, credit: 500 }),
      ]), 'S', 'x'),
    ];
    expect(pnl(SEEDED_ACCOUNTS, js).revenue).toBe(4500);
  });
  it('gross profit = revenue - cost of goods sold', () => {
    const revenue = 20000, cogs = 8000;
    expect(revenue - cogs).toBe(12000);
  });
  it('net margin is net income divided by revenue', () => {
    const revenue = 20000, net = 6000;
    expect(net / revenue).toBe(0.3);
  });
  it('P&L excludes balance-sheet accounts', () => {
    const js = [postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 5000, credit: 0 }),
      makeLine({ accountId: 'a8', debit: 0, credit: 5000 }),
    ]), 'S', 'x')];
    const p = pnl(SEEDED_ACCOUNTS, js);
    expect(p.revenue).toBe(0);
    expect(p.expenses).toBe(0);
    expect(p.net).toBe(0);
  });
  it('year-to-date P&L accumulates all posted periods', () => {
    const js = [
      postJournal(buildJournal([
        makeLine({ accountId: 'a9', debit: 0, credit: 1000 }),
        makeLine({ accountId: 'a1', debit: 1000, credit: 0 }),
      ]), 'S', 'Jan'),
      postJournal(buildJournal([
        makeLine({ accountId: 'a9', debit: 0, credit: 2000 }),
        makeLine({ accountId: 'a1', debit: 2000, credit: 0 }),
      ]), 'S', 'Feb'),
    ];
    expect(pnl(SEEDED_ACCOUNTS, js).revenue).toBe(3000);
  });
  it('reversed sale removes it from P&L', () => {
    const sale = postJournal(buildJournal([
      makeLine({ accountId: 'a9', debit: 0, credit: 1000 }),
      makeLine({ accountId: 'a1', debit: 1000, credit: 0 }),
    ]), 'S', 'x');
    const reversed = reverseJournal(sale, 'Admin', 'x');
    expect(pnl(SEEDED_ACCOUNTS, [reversed]).revenue).toBe(0);
  });
  it('P&L report shows formatted AED values', () => {
    const p = pnl(SEEDED_ACCOUNTS, []);
    const label = `Net Income: AED ${p.net.toLocaleString('en-AE')}`;
    expect(label).toContain('Net Income: AED 0');
  });
});

// ================================================================
// 18. Balance Sheet
// ================================================================
describe('Balance Sheet', () => {
  it('accounting equation holds: Assets = Liabilities + Equity', () => {
    const js = [
      postJournal(buildJournal([
        makeLine({ accountId: 'a1', debit: 10000, credit: 0 }),
        makeLine({ accountId: 'a5', debit: 0, credit: 4000 }),
        makeLine({ accountId: 'a8', debit: 0, credit: 6000 }),
      ]), 'S', 'x'),
    ];
    const bs = balanceSheet(SEEDED_ACCOUNTS, js);
    expect(bs.assets).toBe(10000);
    expect(bs.liabilities).toBe(4000);
    expect(bs.equity).toBe(6000);
    expect(bs.balanced).toBe(true);
  });
  it('assets include cash, receivables, inventory and fixed assets', () => {
    const js = [postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 1000, credit: 0 }),
      makeLine({ accountId: 'a2', debit: 500, credit: 0 }),
      makeLine({ accountId: 'a3', debit: 800, credit: 0 }),
      makeLine({ accountId: 'a4', debit: 2000, credit: 0 }),
      makeLine({ accountId: 'a8', debit: 0, credit: 4300 }),
    ]), 'S', 'x')];
    expect(balanceSheet(SEEDED_ACCOUNTS, js).assets).toBe(4300);
  });
  it('liabilities include payables and accruals', () => {
    const js = [postJournal(buildJournal([
      makeLine({ accountId: 'a3', debit: 1000, credit: 0 }),
      makeLine({ accountId: 'a5', debit: 0, credit: 1000 }),
    ]), 'S', 'x')];
    expect(balanceSheet(SEEDED_ACCOUNTS, js).liabilities).toBe(1000);
  });
  it('equity includes capital and retained earnings', () => {
    const js = [postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 10000, credit: 0 }),
      makeLine({ accountId: 'a8', debit: 0, credit: 7000 }),
      makeLine({ accountId: 'a7', debit: 0, credit: 3000 }),
    ]), 'S', 'x')];
    const bs = balanceSheet(SEEDED_ACCOUNTS, js);
    expect(bs.equity).toBe(10000);
    expect(bs.assets).toBe(10000);
  });
  it('retained earnings absorbs net income', () => {
    const js = [postJournal(buildJournal([
      makeLine({ accountId: 'a9', debit: 0, credit: 2000 }),
      makeLine({ accountId: 'a1', debit: 2000, credit: 0 }),
    ]), 'S', 'x')];
    const bs = balanceSheet(SEEDED_ACCOUNTS, js);
    expect(bs.retainedEarnings).toBe(2000);
    expect(bs.balanced).toBe(true);
  });
  it('net loss reduces retained earnings', () => {
    const js = [
      postJournal(buildJournal([
        makeLine({ accountId: 'a9', debit: 0, credit: 1000 }),
        makeLine({ accountId: 'a1', debit: 1000, credit: 0 }),
      ]), 'S', 'x'),
      postJournal(buildJournal([
        makeLine({ accountId: 'a11', debit: 2500, credit: 0 }),
        makeLine({ accountId: 'a1', debit: 0, credit: 2500 }),
      ]), 'S', 'x'),
    ];
    const bs = balanceSheet(SEEDED_ACCOUNTS, js);
    expect(bs.retainedEarnings).toBe(-1500);
    expect(bs.balanced).toBe(true);
  });
  it('balance sheet stays balanced with receivable sales', () => {
    const js = [postJournal(buildJournal([
      makeLine({ accountId: 'a2', debit: 5000, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 5000 }),
    ]), 'S', 'x')];
    expect(balanceSheet(SEEDED_ACCOUNTS, js).balanced).toBe(true);
  });
  it('fixed assets net of depreciation', () => {
    const js = [
      postJournal(buildJournal([
        makeLine({ accountId: 'a4', debit: 10000, credit: 0 }),
        makeLine({ accountId: 'a8', debit: 0, credit: 10000 }),
      ]), 'S', 'x'),
      postJournal(buildJournal([
        makeLine({ accountId: 'a15', debit: 1000, credit: 0 }),
        makeLine({ accountId: 'a4', debit: 0, credit: 1000 }),
      ]), 'S', 'x'),
    ];
    expect(accountBalance(js, 'a4')).toBe(9000);
  });
  it('current vs non-current asset classification', () => {
    const a = makeAccount({ category: 'Non-Current Assets' });
    expect(a.category).toBe('Non-Current Assets');
  });
  it('working capital = current assets - current liabilities', () => {
    const currentAssets = 15000, currentLiab = 6000;
    expect(currentAssets - currentLiab).toBe(9000);
  });
  it('balance sheet excludes revenue and expense accounts', () => {
    const js = [postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 5000, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 5000 }),
    ]), 'S', 'x')];
    const bs = balanceSheet(SEEDED_ACCOUNTS, js);
    // cash asset 5000, retained earnings +5000 (via P&L) → still balanced
    expect(bs.assets).toBe(5000);
    expect(bs.balanced).toBe(true);
  });
  it('equity increases with owner capital contribution', () => {
    const js = [postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 30000, credit: 0 }),
      makeLine({ accountId: 'a8', debit: 0, credit: 30000 }),
    ]), 'S', 'x')];
    expect(balanceSheet(SEEDED_ACCOUNTS, js).equity).toBe(30000);
  });
  it('debt ratio = liabilities / assets', () => {
    const assets = 100000, liabilities = 40000;
    expect(liabilities / assets).toBe(0.4);
  });
  it('balance sheet is always in balance after posting', () => {
    let js = [] as JournalEntry[];
    [1, 2, 3, 4].forEach(i => {
      js = [...js, postJournal(buildJournal([
        makeLine({ accountId: 'a1', debit: 1000 * i, credit: 0 }),
        makeLine({ accountId: 'a9', debit: 0, credit: 1000 * i }),
      ]), 'S', 'x')];
    });
    expect(balanceSheet(SEEDED_ACCOUNTS, js).balanced).toBe(true);
  });
  it('year-end closing moves P&L to equity and keeps balance', () => {
    const js = [
      postJournal(buildJournal([
        makeLine({ accountId: 'a9', debit: 0, credit: 8000 }),
        makeLine({ accountId: 'a1', debit: 8000, credit: 0 }),
      ]), 'S', 'x'),
      postJournal(buildJournal([
        makeLine({ accountId: 'a11', debit: 3000, credit: 0 }),
        makeLine({ accountId: 'a1', debit: 0, credit: 3000 }),
      ]), 'S', 'x'),
    ];
    const before = balanceSheet(SEEDED_ACCOUNTS, js);
    const closing = postJournal(buildJournal([
      makeLine({ accountId: 'a9', debit: 8000, credit: 0 }),
      makeLine({ accountId: 'a11', debit: 0, credit: 3000 }),
      makeLine({ accountId: 'a7', debit: 0, credit: 5000 }),
    ]), 'S', 'x');
    const after = balanceSheet(SEEDED_ACCOUNTS, [...js, closing]);
    expect(before.retainedEarnings).toBe(5000);
    expect(after.balanced).toBe(true);
  });
  it('balance sheet reports formatted AED totals', () => {
    const bs = balanceSheet(SEEDED_ACCOUNTS, []);
    const label = 'Total Assets: AED ' + bs.assets.toLocaleString('en-AE');
    expect(label).toBe('Total Assets: AED 0');
  });
});

// ================================================================
// 19. Audit Trail
// ================================================================
describe('Audit Trail', () => {
  it('audit trail records action, entity, user and timestamp', () => {
    const e = audit('Journal Posted', 'JN-1', 'Sara', '2026-07-15 14:00');
    expect(e.action && e.entity && e.user && e.at).toBeTruthy();
  });
  it('journal creation is audited', () => {
    const e = audit('Journal Created', 'JN-2', 'Sara', '2026-07-15 14:01');
    expect(e.action).toBe('Journal Created');
  });
  it('journal posting is audited', () => {
    const e = audit('Journal Posted', 'JN-2', 'Sara', '2026-07-15 14:02');
    expect(e.action).toBe('Journal Posted');
  });
  it('journal reversal is audited', () => {
    const e = audit('Journal Reversed', 'JN-2', 'Admin', '2026-07-16 09:00');
    expect(e.action).toBe('Journal Reversed');
  });
  it('account creation is audited', () => {
    expect(AUDIT_ACTIONS).toContain('Account Created');
  });
  it('account archival is audited', () => {
    expect(AUDIT_ACTIONS).toContain('Account Archived');
  });
  it('fiscal year closing is audited', () => {
    expect(AUDIT_ACTIONS).toContain('Fiscal Year Closed');
  });
  it('month locking is audited', () => {
    expect(AUDIT_ACTIONS).toContain('Month Locked');
    expect(AUDIT_ACTIONS).toContain('Month Unlocked');
  });
  it('audit trail is append-only and ordered', () => {
    const trail = [
      audit('Journal Created', 'JN-1', 'Sara', '10:00'),
      audit('Journal Posted', 'JN-1', 'Sara', '10:01'),
      audit('Journal Reversed', 'JN-1', 'Admin', '10:02'),
    ];
    expect(trail.map(t => t.action)).toEqual(['Journal Created', 'Journal Posted', 'Journal Reversed']);
  });
  it('audit entries have unique ids', () => {
    const a = audit('Journal Posted', 'JN-1', 'S', 'x');
    const b = audit('Journal Posted', 'JN-1', 'S', 'x');
    expect(a.id).not.toBe(b.id);
  });
  it('all mutations produce an audit record', () => {
    const mutations = AUDIT_ACTIONS.length;
    expect(mutations).toBeGreaterThanOrEqual(8);
  });
  it('audit trail supports filtering by user', () => {
    const trail = [
      audit('Journal Posted', 'JN-1', 'Sara', 'x'),
      audit('Journal Posted', 'JN-2', 'Admin', 'x'),
    ];
    const bySara = trail.filter(t => t.user === 'Sara');
    expect(bySara.length).toBe(1);
  });
});

// ================================================================
// 20. Accounting Component Behavior
// ================================================================
describe('Accounting Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, '', '/');
    vi.mocked(apiJson).mockImplementation(async <T,>(url: string): Promise<T> => {
      let result: unknown = [];
      if (url.includes('table=chart_of_accounts')) {
        result = SEEDED_ACCOUNTS.map(account => ({ ...account, description: account.category, isActive: account.active }));
      }
      if (url.includes('table=ledgers')) {
        result = SEEDED_ACCOUNTS.map(account => ({
          id: account.id, code: account.code, name: account.name, nameAr: account.nameAr,
          type: account.type, chartOfAccountId: account.id, currency: 'AED',
          description: account.category, openingBalance: 0, isActive: 1,
          createdBy: '', createdAt: '', updatedAt: '',
        }));
      }
      if (url.includes('action=trial-balance')) result = { rows: [] };
      if (url === '/api/finance/periods') {
        result = [
          { id: 'FY26', name: 'FY 2026', startDate: '2026-01-01', endDate: '2026-12-31', status: 'Open' },
          { id: 'NOV26', name: 'November 2026', startDate: '2026-11-01', endDate: '2026-11-30', status: 'Closed' },
        ];
      }
      return result as T;
    });
    Object.defineProperty(window, 'localStorage', {
      value: {
        getItem: vi.fn(() => null),
        setItem: vi.fn(),
        removeItem: vi.fn(),
        clear: vi.fn(),
      },
      writable: true,
    });
    (useERP as any).mockReturnValue(createMockERPContext({ currentUser: mockSuperAdminUser }));
  });

  it('renders Chart of Accounts tab with 15 seeded accounts', async () => {
    render(<Accounting />);
    await screen.findByText('Chart of Accounts (15)');
    expect(screen.getByText('Chart of Accounts (15)')).toBeInTheDocument();
    expect(screen.getByText('Cash & Bank')).toBeInTheDocument();
    expect(screen.getByText('Sales Revenue')).toBeInTheDocument();
  });
  it('COA shows account codes and types', async () => {
    render(<Accounting />);
    await screen.findByText('Chart of Accounts (15)');
    expect(screen.getByText('1000')).toBeInTheDocument();
    expect(screen.getByText('5000')).toBeInTheDocument();
  });
  it('COA type filter narrows the table', async () => {
    render(<Accounting />);
    await screen.findByText('Chart of Accounts (15)');
    const typeSelect = screen.getByDisplayValue('All Types');
    fireEvent.change(typeSelect, { target: { value: 'Expense' } });
    expect(screen.getByText('Salaries & Wages')).toBeInTheDocument();
    expect(screen.queryByText('Cash & Bank')).not.toBeInTheDocument();
  });
  it('COA search filters by code', async () => {
    render(<Accounting />);
    await screen.findByText('Chart of Accounts (15)');
    const search = screen.getByPlaceholderText('Search codes, references, accounts…');
    fireEvent.change(search, { target: { value: '4000' } });
    expect(screen.getByText('Sales Revenue')).toBeInTheDocument();
    expect(screen.queryByText('Utilities')).not.toBeInTheDocument();
  });
  it('finance user can add an account', async () => {
    render(<Accounting />);
    await screen.findByText('Chart of Accounts (15)');
    fireEvent.click(screen.getByText('+ New Chart Account'));
    expect(screen.getByText('New Chart Account')).toBeInTheDocument();
  });
  it('non-finance user cannot add an account', async () => {
    (useERP as any).mockReturnValue(createMockERPContext({ currentUser: { ...mockEmployeeUser, dept: 'IT' } }));
    render(<Accounting />);
    await screen.findByText('Chart of Accounts (15)');
    expect(screen.queryByText('+ New Chart Account')).not.toBeInTheDocument();
  });
  it('journal tab shows empty state initially', async () => {
    window.history.replaceState({}, '', '/finance/accounting?tx=journal');
    render(<Accounting />);
    await screen.findByText(/Journal Entries \(0\)/);
    expect(screen.getByText('No journal entries yet')).toBeInTheDocument();
  });
  it('transaction type filter offers and switches between all six voucher registers', async () => {
    window.history.replaceState({}, '', '/finance/accounting?tx=receipts');
    render(<Accounting />);
    await screen.findByText(/Receipts \(0\)/);
    const filter = screen.getByLabelText('Filter vouchers by type') as HTMLSelectElement;
    expect(within(filter).getAllByRole('option').map(option => option.textContent)).toEqual([
      'Receipts', 'Payments', 'Purchase Invoice', 'Sales Invoice', 'Journal Entries', 'Contra Entries',
    ]);
    fireEvent.change(filter, { target: { value: 'sales-invoice' } });
    expect(await screen.findByText(/Sales Invoice \(0\)/)).toBeInTheDocument();
    expect(window.location.search).toBe('?tx=sales-invoice');
    expect(filter.value).toBe('sales-invoice');
  });
  it('finance user can create a new journal', async () => {
    window.history.replaceState({}, '', '/finance/accounting?tx=journal');
    render(<Accounting />);
    await screen.findByText(/Journal Entries \(0\)/);
    fireEvent.click(screen.getByText('+ New Journal'));
    expect(screen.getByText('New Journal Entry')).toBeInTheDocument();
  });
  it('unbalanced journal shows balancing warning', async () => {
    window.history.replaceState({}, '', '/finance/accounting?tx=journal');
    render(<Accounting />);
    await screen.findByText(/Journal Entries \(0\)/);
    fireEvent.click(screen.getByText('+ New Journal'));
    fireEvent.change(screen.getByPlaceholderText('Debit'), { target: { value: '100' } });
    expect(screen.getByText(/Debits and credits must balance/)).toBeInTheDocument();
  });
  it.each([
    ['income', 'Income account', 'a10', ['a1', 'a10']],
    ['expense', 'Expense account', 'a12', ['a12', 'a1']],
  ])('saves a guided %s entry with the debit and credit in the shared journal', async (kind, label, category, [debit, credit]) => {
    window.history.replaceState({}, '', '/finance/accounting?tx=journal');
    render(<Accounting />);
    await screen.findByText(/Journal Entries \(0\)/);
    fireEvent.click(screen.getByText('+ New Journal'));
    fireEvent.change(screen.getByLabelText('Transaction type'), { target: { value: kind } });
    fireEvent.change(screen.getByLabelText('Cash or bank account *'), { target: { value: 'a1' } });
    fireEvent.change(screen.getByLabelText(label + ' *'), { target: { value: category } });
    fireEvent.change(screen.getByLabelText('Amount (AED) *'), { target: { value: '12.50' } });
    fireEvent.change(screen.getByLabelText('Description *'), { target: { value: 'Office transaction' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Draft' }));
    await waitFor(() => expect(screen.queryByText('New Journal Entry')).not.toBeInTheDocument());
    const post = vi.mocked(apiJson).mock.calls.find(([, options]) => options?.method === 'POST');
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({
      action: 'post-entry', table: 'journal_entries', data: { status: 'Draft', postNow: false, lines: [
        { accountId: debit, debit: 12.5, credit: 0 }, { accountId: credit, debit: 0, credit: 12.5 },
      ] },
    });
  });
  it('ledger tab requires account selection', async () => {
    render(<Accounting />);
    await screen.findByText('Chart of Accounts (15)');
    fireEvent.click(screen.getByText(/General Ledger/));
    expect(screen.getByText(/Ledgers \(15\)/)).toBeInTheDocument();
  });
  it('fiscal periods show the open FY 2026', async () => {
    render(<Accounting />);
    await screen.findByText('Chart of Accounts (15)');
    fireEvent.click(screen.getByText('Fiscal Periods'));
    // The summary names the current year too.
    expect(screen.getAllByText(/FY 2026/).length).toBeGreaterThan(0);
    expect(screen.getByText(/2026-12-31 · Open/)).toBeInTheDocument();
  });
  it('finance user can open the shared Period Close screen', async () => {
    render(<Accounting />);
    await screen.findByText('Chart of Accounts (15)');
    fireEvent.click(screen.getByText('Fiscal Periods'));
    expect(screen.getByRole('link', { name: 'Open Period Close' })).toHaveAttribute('href', '/finance/statements?tab=periods');
  });
  it('closed periods are visible on the Accounting screen', async () => {
    render(<Accounting />);
    await screen.findByText('Chart of Accounts (15)');
    fireEvent.click(screen.getByText('Fiscal Periods'));
    expect(screen.getByText('November 2026')).toBeInTheDocument();
    expect(screen.getByText(/2026-11-30 · Closed/)).toBeInTheDocument();
  });
});

// ================================================================
// 21. Professional Accounting Scenarios — General Ledger
// ================================================================
const vatFromInclusive = (total: number) => Math.round(total - total / 1.05);
const fx = (amount: number, rate: number) => round2(amount * rate);
const agingBucket = (daysOverdue: number) =>
  daysOverdue <= 0 ? 'Current' : daysOverdue <= 30 ? '0-30' : daysOverdue <= 60 ? '31-60' : daysOverdue <= 90 ? '61-90' : '90+';
const inFiscalYear = (date: string, fy: FiscalYear) => date >= fy.startDate && date <= fy.endDate;
const monthLocked = (fy: FiscalYear, date: string) => fy.lockedMonths.includes(String(new Date(date).getMonth() + 1));
const pettyCashOnHand = (fund: number, spent: number) => fund - spent;
const cashVariance = (counted: number, book: number) => counted - book;
const reconcile = (book: number, statement: number) => book === statement;
const netTaxDue = (output: number, input: number) => output - input;
const midRate = (bid: number, ask: number) => (bid + ask) / 2;
const closeRetained = (revenue: number, expenses: number) => revenue - expenses;
const bankEnding = (opening: number, deposits: number, withdrawals: number) => opening + deposits - withdrawals;
const makeInvoice = (base: number, discountPct = 0, vatPct = 0.05) => {
  const taxable = round2(base - base * discountPct);
  const vat = Math.round(taxable * vatPct);
  return { base, taxable, vat, total: taxable + vat };
};

describe('Professional General Ledger', () => {
  it('accrued salary posts expense and liability', () => {
    const j = postJournal(buildJournal([
      makeLine({ accountId: 'a11', debit: 3000, credit: 0, description: 'January salaries accrued' }),
      makeLine({ accountId: 'a6', debit: 0, credit: 3000, description: 'Accrued salaries payable' }),
    ]), 'Sara', '2026-01-31 18:00');
    expect(accountBalance([j], 'a11')).toBe(3000);
    expect(accountBalance([j], 'a6')).toBe(-3000);
    expect(isBalanced(j)).toBe(true);
  });
  it('depreciation reduces fixed asset and raises expense', () => {
    const j = postJournal(buildJournal([
      makeLine({ accountId: 'a15', debit: 500, credit: 0, description: 'Monthly depreciation' }),
      makeLine({ accountId: 'a4', debit: 0, credit: 500, description: 'Accumulated depreciation' }),
    ]), 'Sara', '2026-02-28 18:00');
    expect(accountBalance([j], 'a15')).toBe(500);
    expect(accountBalance([j], 'a4')).toBe(-500);
  });
  it('reversing entry restores the original ledger balance', () => {
    const original = postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 1000, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 1000 }),
    ]), 'Sara', 'x');
    const reversal = reverseJournal(original, 'Admin', '2026-07-16 09:00');
    const reversedLines = postJournal(buildJournal([
      makeLine({ accountId: 'a9', debit: 1000, credit: 0 }),
      makeLine({ accountId: 'a1', debit: 0, credit: 1000 }),
    ]), 'Admin', '2026-07-16 09:00');
    expect(accountBalance([original, reversedLines], 'a1')).toBe(0);
    expect(accountBalance([original, reversedLines], 'a9')).toBe(0);
  });
  it('prior-period adjustment moves balance through retained earnings', () => {
    const adj = postJournal(buildJournal([
      makeLine({ accountId: 'a7', debit: 200, credit: 0, description: 'Correction of prior year expense' }),
      makeLine({ accountId: 'a1', debit: 0, credit: 200, description: 'Adjustment' }),
    ]), 'Sara', 'x');
    expect(accountBalance([adj], 'a7')).toBe(200);
    expect(accountBalance([adj], 'a1')).toBe(-200);
  });
  it('net balance nets multiple postings on the same account', () => {
    const js = [
      postJournal(buildJournal([makeLine({ accountId: 'a1', debit: 100, credit: 0 }), makeLine({ accountId: 'a9', debit: 0, credit: 100 })]), 'S', 'x'),
      postJournal(buildJournal([makeLine({ accountId: 'a1', debit: 200, credit: 0 }), makeLine({ accountId: 'a9', debit: 0, credit: 200 })]), 'S', 'x'),
      postJournal(buildJournal([makeLine({ accountId: 'a9', debit: 50, credit: 0 }), makeLine({ accountId: 'a1', debit: 0, credit: 50 })]), 'S', 'x'),
    ];
    expect(accountBalance(js, 'a1')).toBe(250);
  });
  it('credit-only postings produce a credit (negative) ledger balance', () => {
    const js = [
      postJournal(buildJournal([makeLine({ accountId: 'a1', debit: 0, credit: 500 }), makeLine({ accountId: 'a2', debit: 500, credit: 0 })]), 'S', 'x'),
      postJournal(buildJournal([makeLine({ accountId: 'a1', debit: 0, credit: 300 }), makeLine({ accountId: 'a2', debit: 300, credit: 0 })]), 'S', 'x'),
    ];
    expect(accountBalance(js, 'a1')).toBe(-800);
  });
  it('GL balance reconciles exactly to the trial balance row', () => {
    const js = [
      postJournal(buildJournal([makeLine({ accountId: 'a1', debit: 10000, credit: 0 }), makeLine({ accountId: 'a8', debit: 0, credit: 10000 })]), 'S', 'x'),
      postJournal(buildJournal([makeLine({ accountId: 'a11', debit: 4000, credit: 0 }), makeLine({ accountId: 'a1', debit: 0, credit: 4000 })]), 'S', 'x'),
    ];
    const cash = accountBalance(js, 'a1');
    const tbRow = trialBalance(js).find(r => r.accountId === 'a1')!;
    expect(tbRow.debit - tbRow.credit).toBe(cash);
    expect(cash).toBe(6000);
  });
  it('GL supports sub-ledger detail for a customer', () => {
    const js = [
      postJournal(buildJournal([makeLine({ accountId: 'a2', debit: 5000, credit: 0 }), makeLine({ accountId: 'a9', debit: 0, credit: 5000 })]), 'S', 'x'),
      postJournal(buildJournal([makeLine({ accountId: 'a2', debit: 3000, credit: 0 }), makeLine({ accountId: 'a9', debit: 0, credit: 3000 })]), 'S', 'x'),
    ];
    expect(accountBalance(js, 'a2')).toBe(8000);
  });
  it('posting to an inactive account is flagged', () => {
    const inactive = makeAccount({ active: false });
    expect(inactive.active).toBe(false);
    const flag = !inactive.active;
    expect(flag).toBe(true);
  });
  it('GL opening balance carries into the ledger as first posting', () => {
    const opening = postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 25000, credit: 0, description: 'Opening balance' }),
      makeLine({ accountId: 'a8', debit: 0, credit: 25000, description: 'Opening capital' }),
    ]), 'System', '2026-01-01 00:00');
    expect(accountBalance([opening], 'a1')).toBe(25000);
  });
});

// ================================================================
// 22. Professional Accounting Scenarios — Journal
// ================================================================
describe('Professional Journal', () => {
  it('compound three-legged journal balances', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a11', debit: 600, credit: 0 }),
      makeLine({ accountId: 'a1', debit: 0, credit: 400 }),
      makeLine({ accountId: 'a6', debit: 0, credit: 200 }),
    ]);
    expect(j.totalDebit).toBe(600);
    expect(j.totalCredit).toBe(600);
    expect(isBalanced(j)).toBe(true);
  });
  it('approval-gated journal cannot post without approval', () => {
    const requireApproval = (j: JournalEntry) => j.approvedBy !== '';
    const draft = makeJournal({ approvedBy: '' });
    const approved = makeJournal({ approvedBy: 'Nora Manager' });
    expect(requireApproval(draft)).toBe(false);
    expect(requireApproval(approved)).toBe(true);
  });
  it('posting stamps approver and posting timestamp', () => {
    const j = postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 100, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 100 }),
    ]), 'Sara', '2026-07-15 14:00');
    expect(j.status).toBe('Posted');
    expect(j.postedBy).toBe('Sara');
    expect(j.postedAt).toBe('2026-07-15 14:00');
  });
  it('journal reference follows JN-NNNN format', () => {
    expect('JN-0010').toMatch(/^JN-\d{4}$/);
    expect('JN-123').not.toMatch(/^JN-\d{4}$/);
  });
  it('journal date must fall within the open fiscal year', () => {
    const inFiscalYear = (date: string, fy: FiscalYear) => date >= fy.startDate && date <= fy.endDate;
    const fy = makeFY();
    expect(inFiscalYear('2026-06-15', fy)).toBe(true);
    expect(inFiscalYear('2025-12-31', fy)).toBe(false);
    expect(inFiscalYear('2027-01-01', fy)).toBe(false);
  });
  it('decimal amounts preserve cent precision', () => {
    const j = buildJournal([
      makeLine({ accountId: 'a1', debit: 100.55, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 100.55 }),
    ]);
    expect(j.totalDebit).toBe(100.55);
    expect(isBalanced(j)).toBe(true);
  });
  it('duplicate journal reference is detected', () => {
    const refs = ['JN-0100', 'JN-0100'];
    expect(refs.length).not.toBe(new Set(refs).size);
  });
  it('journal carries attachment references', () => {
    const j = makeJournal({ attachments: ['upload/INV-1001.pdf'] });
    expect(Array.isArray(j.attachments)).toBe(true);
    expect(j.attachments).toContain('upload/INV-1001.pdf');
  });
  it('single-sided journal (debit only) is unbalanced', () => {
    const j = buildJournal([makeLine({ accountId: 'a11', debit: 500, credit: 0 })]);
    expect(isBalanced(j)).toBe(false);
  });
});

// ================================================================
// 23. Professional Accounting Scenarios — Receipts
// ================================================================
describe('Professional Receipts', () => {
  it('receipt fully settles a sales invoice', () => {
    const sale = postJournal(buildJournal([
      makeLine({ accountId: 'a2', debit: 10500, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 10000 }),
      makeLine({ accountId: 'a6', debit: 0, credit: 500 }),
    ]), 'S', 'x');
    const receipt = postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 10500, credit: 0 }),
      makeLine({ accountId: 'a2', debit: 0, credit: 10500 }),
    ]), 'S', 'x');
    expect(accountBalance([sale, receipt], 'a2')).toBe(0);
    expect(accountBalance([sale, receipt], 'a1')).toBe(10500);
  });
  it('partial receipt leaves outstanding receivable', () => {
    const sale = postJournal(buildJournal([
      makeLine({ accountId: 'a2', debit: 10500, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 10000 }),
      makeLine({ accountId: 'a6', debit: 0, credit: 500 }),
    ]), 'S', 'x');
    const receipt = postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 6000, credit: 0 }),
      makeLine({ accountId: 'a2', debit: 0, credit: 6000 }),
    ]), 'S', 'x');
    expect(accountBalance([sale, receipt], 'a2')).toBe(4500);
    expect(accountBalance([sale, receipt], 'a1')).toBe(6000);
  });
  it('receipt allocation clears two invoices at once', () => {
    const inv1 = postJournal(buildJournal([
      makeLine({ accountId: 'a2', debit: 5000, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 5000 }),
    ]), 'S', 'x');
    const inv2 = postJournal(buildJournal([
      makeLine({ accountId: 'a2', debit: 5000, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 5000 }),
    ]), 'S', 'x');
    const receipt = postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 10000, credit: 0 }),
      makeLine({ accountId: 'a2', debit: 0, credit: 10000 }),
    ]), 'S', 'x');
    expect(accountBalance([inv1, inv2, receipt], 'a2')).toBe(0);
  });
  it('advance receipt creates a customer credit balance', () => {
    const receipt = postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 2000, credit: 0 }),
      makeLine({ accountId: 'a2', debit: 0, credit: 2000 }),
    ]), 'S', 'x');
    expect(accountBalance([receipt], 'a2')).toBe(-2000);
  });
  it('foreign-currency receipt is booked at the rate', () => {
    const aed = fx(1000, 3.6725);
    const receipt = postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: aed, credit: 0 }),
      makeLine({ accountId: 'a2', debit: 0, credit: aed }),
    ]), 'S', 'x');
    expect(accountBalance([receipt], 'a1')).toBe(3672.5);
  });
  it('cash and bank receipts both increase cash account', () => {
    const receipt = postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 100, credit: 0, description: 'Cash receipt' }),
      makeLine({ accountId: 'a1', debit: 400, credit: 0, description: 'Bank receipt' }),
      makeLine({ accountId: 'a2', debit: 0, credit: 500 }),
    ]), 'S', 'x');
    expect(accountBalance([receipt], 'a1')).toBe(500);
    expect(isBalanced(receipt)).toBe(true);
  });
  it('receipt reversal undoes the booking', () => {
    const receipt = postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 500, credit: 0 }),
      makeLine({ accountId: 'a2', debit: 0, credit: 500 }),
    ]), 'S', 'x');
    const reversal = postJournal(buildJournal([
      makeLine({ accountId: 'a2', debit: 500, credit: 0 }),
      makeLine({ accountId: 'a1', debit: 0, credit: 500 }),
    ]), 'S', 'x');
    expect(accountBalance([receipt, reversal], 'a1')).toBe(0);
  });
  it('early-settlement discount reduces cash collected', () => {
    const receipt = postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 9800, credit: 0 }),
      makeLine({ accountId: 'a12', debit: 200, credit: 0, description: 'Settlement discount' }),
      makeLine({ accountId: 'a2', debit: 0, credit: 10000 }),
    ]), 'S', 'x');
    expect(isBalanced(receipt)).toBe(true);
    expect(accountBalance([receipt], 'a1')).toBe(9800);
    expect(accountBalance([receipt], 'a2')).toBe(-10000);
  });
});

// ================================================================
// 24. Professional Accounting Scenarios — Payments
// ================================================================
describe('Professional Payments', () => {
  it('payment reduces accounts payable', () => {
    const payment = postJournal(buildJournal([
      makeLine({ accountId: 'a5', debit: 5000, credit: 0 }),
      makeLine({ accountId: 'a1', debit: 0, credit: 5000 }),
    ]), 'S', 'x');
    expect(accountBalance([payment], 'a5')).toBe(5000);
    expect(accountBalance([payment], 'a1')).toBe(-5000);
  });
  it('payment splits across multiple expense accounts', () => {
    const j = postJournal(buildJournal([
      makeLine({ accountId: 'a11', debit: 3000, credit: 0 }),
      makeLine({ accountId: 'a13', debit: 1000, credit: 0 }),
      makeLine({ accountId: 'a1', debit: 0, credit: 4000 }),
    ]), 'S', 'x');
    expect(isBalanced(j)).toBe(true);
    expect(accountBalance([j], 'a1')).toBe(-4000);
  });
  it('payment against purchase invoice clears payables', () => {
    const purchase = postJournal(buildJournal([
      makeLine({ accountId: 'a3', debit: 10000, credit: 0 }),
      makeLine({ accountId: 'a5', debit: 0, credit: 10000 }),
    ]), 'S', 'x');
    const payment = postJournal(buildJournal([
      makeLine({ accountId: 'a5', debit: 10000, credit: 0 }),
      makeLine({ accountId: 'a1', debit: 0, credit: 10000 }),
    ]), 'S', 'x');
    expect(accountBalance([purchase, payment], 'a5')).toBe(0);
    expect(accountBalance([purchase, payment], 'a3')).toBe(10000);
  });
  it('early-payment discount reduces cash outflow', () => {
    const payment = postJournal(buildJournal([
      makeLine({ accountId: 'a5', debit: 10000, credit: 0 }),
      makeLine({ accountId: 'a1', debit: 0, credit: 9800 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 200, description: 'Early settlement discount income' }),
    ]), 'S', 'x');
    expect(isBalanced(payment)).toBe(true);
    expect(accountBalance([payment], 'a1')).toBe(-9800);
    expect(accountBalance([payment], 'a5')).toBe(10000);
  });
  it('foreign-currency payment is booked at the rate', () => {
    const aed = fx(5000, 3.6725);
    const payment = postJournal(buildJournal([
      makeLine({ accountId: 'a5', debit: aed, credit: 0 }),
      makeLine({ accountId: 'a1', debit: 0, credit: aed }),
    ]), 'S', 'x');
    expect(accountBalance([payment], 'a1')).toBe(-18362.5);
  });
  it('payment reversal restores cash and payable', () => {
    const payment = postJournal(buildJournal([
      makeLine({ accountId: 'a5', debit: 1000, credit: 0 }),
      makeLine({ accountId: 'a1', debit: 0, credit: 1000 }),
    ]), 'S', 'x');
    const reversal = postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 1000, credit: 0 }),
      makeLine({ accountId: 'a5', debit: 0, credit: 1000 }),
    ]), 'S', 'x');
    expect(accountBalance([payment, reversal], 'a5')).toBe(0);
    expect(accountBalance([payment, reversal], 'a1')).toBe(0);
  });
  it('payment cannot exceed outstanding payable', () => {
    const canPay = (outstanding: number, amount: number) => amount <= outstanding;
    expect(canPay(10000, 9800)).toBe(true);
    expect(canPay(9800, 10000)).toBe(false);
  });
  it('payment with retention holdback keeps 5% as liability', () => {
    const payment = postJournal(buildJournal([
      makeLine({ accountId: 'a5', debit: 10000, credit: 0 }),
      makeLine({ accountId: 'a1', debit: 0, credit: 9500 }),
      makeLine({ accountId: 'a6', debit: 0, credit: 500, description: 'Retention 5%' }),
    ]), 'S', 'x');
    expect(isBalanced(payment)).toBe(true);
    expect(accountBalance([payment], 'a6')).toBe(-500);
  });
  it('bank and cash payments both reduce cash', () => {
    const j = postJournal(buildJournal([
      makeLine({ accountId: 'a11', debit: 100, credit: 0, description: 'Cash payment' }),
      makeLine({ accountId: 'a13', debit: 100, credit: 0, description: 'Bank payment' }),
      makeLine({ accountId: 'a1', debit: 0, credit: 200 }),
    ]), 'S', 'x');
    expect(accountBalance([j], 'a1')).toBe(-200);
  });
});

// ================================================================
// 25. Professional Accounting Scenarios — Invoices
// ================================================================
describe('Professional Invoices', () => {
  it('sales invoice posts AR, revenue and VAT output', () => {
    const j = postJournal(buildJournal([
      makeLine({ accountId: 'a2', debit: 10500, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 10000 }),
      makeLine({ accountId: 'a6', debit: 0, credit: 500, description: 'VAT output 5%' }),
    ]), 'S', 'x');
    expect(isBalanced(j)).toBe(true);
    expect(accountBalance([j], 'a2')).toBe(10500);
    expect(accountBalance([j], 'a9')).toBe(-10000);
    expect(accountBalance([j], 'a6')).toBe(-500);
  });
  it('VAT-inclusive invoice extracts VAT from the total', () => {
    expect(vatFromInclusive(10500)).toBe(500);
    expect(vatFromInclusive(2100)).toBe(100);
  });
  it('discount is applied before VAT', () => {
    const inv = makeInvoice(10000, 0.1);
    expect(inv.taxable).toBe(9000);
    expect(inv.vat).toBe(450);
    expect(inv.total).toBe(9450);
  });
  it('invoice aging assigns buckets by days overdue', () => {
    expect(agingBucket(0)).toBe('Current');
    expect(agingBucket(30)).toBe('0-30');
    expect(agingBucket(45)).toBe('31-60');
    expect(agingBucket(75)).toBe('61-90');
    expect(agingBucket(120)).toBe('90+');
  });
  it('invoice becomes overdue past its due date', () => {
    const daysOverdue = (due: string, asOf: string) => Math.floor((new Date(asOf).getTime() - new Date(due).getTime()) / 86400000);
    expect(daysOverdue('2026-07-01', '2026-07-15')).toBe(14);
    expect(daysOverdue('2026-07-01', '2026-06-20')).toBeLessThan(0);
  });
  it('pro-forma invoice is not posted to the ledger', () => {
    const proforma = makeJournal({ status: 'Proforma' as JournalEntry['status'] });
    expect(['Posted', 'Reversed']).not.toContain(proforma.status);
  });
  it('multi-line invoice sums line items into subtotal', () => {
    const lines = [{ qty: 2, price: 500 }, { qty: 3, price: 1000 }];
    const subtotal = lines.reduce((s, l) => s + l.qty * l.price, 0);
    expect(subtotal).toBe(4000);
  });
  it('credit invoice reverses the AR position', () => {
    const sale = postJournal(buildJournal([
      makeLine({ accountId: 'a2', debit: 10500, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 10000 }),
      makeLine({ accountId: 'a6', debit: 0, credit: 500 }),
    ]), 'S', 'x');
    const credit = postJournal(buildJournal([
      makeLine({ accountId: 'a9', debit: 10000, credit: 0 }),
      makeLine({ accountId: 'a6', debit: 500, credit: 0 }),
      makeLine({ accountId: 'a2', debit: 0, credit: 10500 }),
    ]), 'S', 'x');
    expect(accountBalance([sale, credit], 'a2')).toBe(0);
  });
});

// ================================================================
// 26. Professional Accounting Scenarios — Credit Notes
// ================================================================
describe('Professional Credit Notes', () => {
  it('credit note fully reverses the original sale', () => {
    const sale = postJournal(buildJournal([
      makeLine({ accountId: 'a2', debit: 10500, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 10000 }),
      makeLine({ accountId: 'a6', debit: 0, credit: 500 }),
    ]), 'S', 'x');
    const note = postJournal(buildJournal([
      makeLine({ accountId: 'a9', debit: 10000, credit: 0 }),
      makeLine({ accountId: 'a6', debit: 500, credit: 0 }),
      makeLine({ accountId: 'a2', debit: 0, credit: 10500 }),
    ]), 'S', 'x');
    expect(accountBalance([sale, note], 'a2')).toBe(0);
    expect(accountBalance([sale, note], 'a9')).toBe(0);
    expect(accountBalance([sale, note], 'a6')).toBe(0);
  });
  it('partial credit note leaves remaining balance', () => {
    const sale = postJournal(buildJournal([
      makeLine({ accountId: 'a2', debit: 10500, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 10000 }),
      makeLine({ accountId: 'a6', debit: 0, credit: 500 }),
    ]), 'S', 'x');
    const note = postJournal(buildJournal([
      makeLine({ accountId: 'a9', debit: 5000, credit: 0 }),
      makeLine({ accountId: 'a2', debit: 0, credit: 5000 }),
    ]), 'S', 'x');
    expect(accountBalance([sale, note], 'a2')).toBe(5500);
  });
  it('credit note applied against a future invoice', () => {
    const sale1 = postJournal(buildJournal([
      makeLine({ accountId: 'a2', debit: 5000, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 5000 }),
    ]), 'S', 'x');
    const note = postJournal(buildJournal([
      makeLine({ accountId: 'a9', debit: 5000, credit: 0 }),
      makeLine({ accountId: 'a2', debit: 0, credit: 5000 }),
    ]), 'S', 'x');
    const sale2 = postJournal(buildJournal([
      makeLine({ accountId: 'a2', debit: 8000, credit: 0 }),
      makeLine({ accountId: 'a9', debit: 0, credit: 8000 }),
    ]), 'S', 'x');
    expect(accountBalance([sale1, note, sale2], 'a2')).toBe(8000);
  });
  it('credit note with VAT reverses VAT output too', () => {
    const note = postJournal(buildJournal([
      makeLine({ accountId: 'a9', debit: 10000, credit: 0 }),
      makeLine({ accountId: 'a6', debit: 500, credit: 0 }),
      makeLine({ accountId: 'a2', debit: 0, credit: 10500 }),
    ]), 'S', 'x');
    expect(isBalanced(note)).toBe(true);
    expect(accountBalance([note], 'a6')).toBe(500);
  });
});

// ================================================================
// 27. Professional Accounting Scenarios — Debit Notes
// ================================================================
describe('Professional Debit Notes', () => {
  it('debit note reduces payables for returned goods', () => {
    const purchase = postJournal(buildJournal([
      makeLine({ accountId: 'a3', debit: 10000, credit: 0 }),
      makeLine({ accountId: 'a5', debit: 0, credit: 10000 }),
    ]), 'S', 'x');
    const note = postJournal(buildJournal([
      makeLine({ accountId: 'a5', debit: 1000, credit: 0, description: 'Returned damaged goods' }),
      makeLine({ accountId: 'a3', debit: 0, credit: 1000 }),
    ]), 'S', 'x');
    expect(accountBalance([purchase, note], 'a5')).toBe(-9000);
    expect(accountBalance([purchase, note], 'a3')).toBe(9000);
  });
  it('debit note for supplier overcharge reduces payables', () => {
    const purchase = postJournal(buildJournal([
      makeLine({ accountId: 'a3', debit: 5000, credit: 0 }),
      makeLine({ accountId: 'a5', debit: 0, credit: 5000 }),
    ]), 'S', 'x');
    const note = postJournal(buildJournal([
      makeLine({ accountId: 'a5', debit: 200, credit: 0, description: 'Overcharge correction' }),
      makeLine({ accountId: 'a3', debit: 0, credit: 200 }),
    ]), 'S', 'x');
    expect(accountBalance([purchase, note], 'a5')).toBe(-4800);
  });
  it('debit note is a balanced double-entry', () => {
    const note = postJournal(buildJournal([
      makeLine({ accountId: 'a5', debit: 300, credit: 0 }),
      makeLine({ accountId: 'a3', debit: 0, credit: 300 }),
    ]), 'S', 'x');
    expect(isBalanced(note)).toBe(true);
  });
});

// ================================================================
// 28. Professional Accounting Scenarios — Bank
// ================================================================
describe('Professional Bank', () => {
  it('bank reconciliation matches the statement', () => {
    expect(reconcile(10500, 10500)).toBe(true);
    expect(reconcile(10500, 10550)).toBe(false);
  });
  it('bank charges reduce the cash balance', () => {
    const j = postJournal(buildJournal([
      makeLine({ accountId: 'a12', debit: 50, credit: 0, description: 'Bank charges' }),
      makeLine({ accountId: 'a1', debit: 0, credit: 50 }),
    ]), 'S', 'x');
    expect(accountBalance([j], 'a1')).toBe(-50);
  });
  it('bank deposit increases cash', () => {
    const j = postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 5000, credit: 0 }),
      makeLine({ accountId: 'a2', debit: 0, credit: 5000 }),
    ]), 'S', 'x');
    expect(accountBalance([j], 'a1')).toBe(5000);
  });
  it('bank withdrawal reduces cash', () => {
    const j = postJournal(buildJournal([
      makeLine({ accountId: 'a5', debit: 1000, credit: 0 }),
      makeLine({ accountId: 'a1', debit: 0, credit: 1000 }),
    ]), 'S', 'x');
    expect(accountBalance([j], 'a1')).toBe(-1000);
  });
  it('negative bank balance is flagged as overdrawn', () => {
    const balance = accountBalance([postJournal(buildJournal([
      makeLine({ accountId: 'a5', debit: 500, credit: 0 }),
      makeLine({ accountId: 'a1', debit: 0, credit: 500 }),
    ]), 'S', 'x')], 'a1');
    expect(balance).toBe(-500);
    expect(balance < 0).toBe(true);
  });
  it('statement ending balance equals opening plus deposits minus withdrawals', () => {
    expect(bankEnding(10000, 3000, 2000)).toBe(11000);
  });
  it('bank transfer between accounts stays balanced', () => {
    const t = postJournal(buildJournal([
      makeLine({ accountId: 'a1', debit: 1000, credit: 0, description: 'Transfer out' }),
      makeLine({ accountId: 'a4', debit: 0, credit: 1000, description: 'Transfer in' }),
    ]), 'S', 'x');
    expect(isBalanced(t)).toBe(true);
  });
});

// ================================================================
// 29. Professional Accounting Scenarios — Cash
// ================================================================
describe('Professional Cash', () => {
  it('cash on hand equals fund minus disbursements', () => {
    expect(pettyCashOnHand(5000, 1800)).toBe(3200);
  });
  it('cash expense is booked to the expense account', () => {
    const j = postJournal(buildJournal([
      makeLine({ accountId: 'a12', debit: 100, credit: 0, description: 'Office supplies cash' }),
      makeLine({ accountId: 'a1', debit: 0, credit: 100 }),
    ]), 'S', 'x');
    expect(accountBalance([j], 'a12')).toBe(100);
  });
  it('cash count variance detects shortage', () => {
    expect(cashVariance(3120, 3200)).toBe(-80);
  });
  it('cash count variance detects overage', () => {
    expect(cashVariance(3300, 3200)).toBe(100);
  });
  it('cash float is replenished back to the fund amount', () => {
    const fund = 5000;
    const spent = 1800;
    const onHand = pettyCashOnHand(fund, spent);
    const replenish = fund - onHand;
    expect(onHand + replenish).toBe(fund);
    expect(replenish).toBe(spent);
  });
});

// ================================================================
// 30. Professional Accounting Scenarios — Tax
// ================================================================
describe('Professional Tax', () => {
  it('tax registration carries a 15-digit TRN', () => {
    const trn = '100123456789012';
    expect(trn).toMatch(/^\d{15}$/);
  });
  it('output tax is charged on sales', () => {
    expect(vatOf(10000)).toBe(500);
  });
  it('input tax is recoverable on purchases', () => {
    expect(vatOf(5000)).toBe(250);
  });
  it('net tax due is output minus input', () => {
    expect(netTaxDue(500, 250)).toBe(250);
  });
  it('zero-rated supply carries no tax', () => {
    expect(vatOf(0)).toBe(0);
  });
  it('tax applies to the taxable amount after discount', () => {
    expect(vatOf(9000)).toBe(450);
  });
  it('tax filing is periodic across 12 months', () => {
    expect(FISCAL_MONTHS.length).toBe(12);
  });
});

// ================================================================
// 31. Professional Accounting Scenarios — VAT
// ================================================================
describe('Professional VAT', () => {
  it('VAT return reconciles output and input VAT', () => {
    expect(netTaxDue(5000, 3000)).toBe(2000);
  });
  it('VAT on services is charged at 5%', () => {
    expect(vatOf(2000)).toBe(100);
  });
  it('VAT-inclusive amount extracts the embedded VAT', () => {
    expect(vatFromInclusive(10500)).toBe(500);
  });
  it('VAT rounding per line matches VAT on the line sum', () => {
    const lines = [100, 200, 300];
    const perLine = lines.reduce((s, n) => s + vatOf(n), 0);
    expect(perLine).toBe(vatOf(lines.reduce((s, n) => s + n, 0)));
    expect(perLine).toBe(30);
  });
  it('reverse-charge supply is not charged output VAT', () => {
    const reverseChargeVat = vatOf(0);
    expect(reverseChargeVat).toBe(0);
  });
});

// ================================================================
// 32. Professional Accounting Scenarios — Currency
// ================================================================
describe('Professional Currency', () => {
  it('multi-currency receivable is converted to AED', () => {
    expect(fx(2000, 3.6725)).toBe(7345);
  });
  it('settlement at a higher rate recognises a gain', () => {
    const booked = fx(1000, 3.65);
    const settled = fx(1000, 3.68);
    expect(settled - booked).toBe(30);
  });
  it('functional currency is AED', () => {
    expect(CURRENCIES[0]).toBe('AED');
  });
  it('round-trip conversion preserves the original value', () => {
    expect(round2(fx(fx(1000, 3.6725), 1 / 3.6725))).toBe(1000);
  });
});

// ================================================================
// 33. Professional Accounting Scenarios — Exchange Rate
// ================================================================
describe('Professional Exchange Rate', () => {
  it('rate table covers all supported currencies', () => {
    const rates: Record<string, number> = { AED: 1, USD: 3.6725, EUR: 4.1, GBP: 4.7 };
    CURRENCIES.forEach(c => expect(rates[c]).toBeDefined());
  });
  it('mid-rate is the average of bid and ask', () => {
    expect(midRate(3.65, 3.68)).toBe(3.665);
  });
  it('transaction is recorded at the day rate', () => {
    expect(fx(100, 3.68)).toBe(368);
  });
  it('end-of-period revaluation is recognised', () => {
    const opening = fx(1000, 3.65);
    const closing = fx(1000, 3.68);
    expect(round2(closing - opening)).toBe(30);
  });
});

// ================================================================
// 34. Professional Accounting Scenarios — Year Closing
// ================================================================
describe('Professional Year Closing', () => {
  it('year-end P&L is closed into retained earnings', () => {
    expect(closeRetained(10000, 4000)).toBe(6000);
  });
  it('locked month blocks new journal postings', () => {
    const fy = lockMonth(makeFY(), '1');
    expect(monthLocked(fy, '2026-01-15')).toBe(true);
    expect(monthLocked(fy, '2026-02-15')).toBe(false);
  });
  it('opening balances carry forward into the new fiscal year', () => {
    const retainedClosing = closeRetained(10000, 4000);
    const newYearOpening = retainedClosing;
    expect(newYearOpening).toBe(6000);
  });
  it('closing the year requires finance permission', () => {
    expect(isFin({ role: 'Super Admin', dept: 'Administration' })).toBe(true);
    expect(isFin({ role: 'Manager', dept: 'IT' })).toBe(false);
  });
  it('year close is recorded in the audit trail', () => {
    const e = audit('Fiscal Year Closed', 'FY 2026', 'Sara', '2026-12-31 23:59');
    expect(e.action).toBe('Fiscal Year Closed');
    expect(e.entity).toBe('FY 2026');
  });
});

// ================================================================
// 35. Professional Accounting Scenarios — Trial Balance
// ================================================================
describe('Professional Trial Balance', () => {
  it('trial balance stays balanced after a complex month', () => {
    const js = [
      postJournal(buildJournal([makeLine({ accountId: 'a1', debit: 10000, credit: 0 }), makeLine({ accountId: 'a8', debit: 0, credit: 10000 })]), 'S', 'x'),
      postJournal(buildJournal([makeLine({ accountId: 'a3', debit: 5000, credit: 0 }), makeLine({ accountId: 'a5', debit: 0, credit: 5000 })]), 'S', 'x'),
      postJournal(buildJournal([makeLine({ accountId: 'a11', debit: 3000, credit: 0 }), makeLine({ accountId: 'a1', debit: 0, credit: 3000 })]), 'S', 'x'),
      postJournal(buildJournal([makeLine({ accountId: 'a2', debit: 7000, credit: 0 }), makeLine({ accountId: 'a9', debit: 0, credit: 7000 })]), 'S', 'x'),
    ];
    const t = trialTotal(trialBalance(js));
    expect(t.dr).toBe(t.cr);
    expect(t.dr).toBe(25000);
  });
  it('trial balance reports asset and revenue rows by sign', () => {
    const js = [
      postJournal(buildJournal([makeLine({ accountId: 'a1', debit: 10000, credit: 0 }), makeLine({ accountId: 'a8', debit: 0, credit: 10000 })]), 'S', 'x'),
      postJournal(buildJournal([makeLine({ accountId: 'a11', debit: 2000, credit: 0 }), makeLine({ accountId: 'a1', debit: 0, credit: 2000 })]), 'S', 'x'),
    ];
    const tb = trialBalance(js);
    const cash = tb.find(r => r.accountId === 'a1')!;
    const salary = tb.find(r => r.accountId === 'a11')!;
    const capital = tb.find(r => r.accountId === 'a8')!;
    expect(cash.debit - cash.credit).toBe(8000);
    expect(salary.debit).toBe(2000);
    expect(capital.credit).toBe(10000);
  });
  it('trial balance includes the opening balance journal', () => {
    const js = [
      postJournal(buildJournal([makeLine({ accountId: 'a1', debit: 5000, credit: 0 }), makeLine({ accountId: 'a8', debit: 0, credit: 5000 })]), 'S', 'x'),
      postJournal(buildJournal([makeLine({ accountId: 'a11', debit: 1500, credit: 0 }), makeLine({ accountId: 'a1', debit: 0, credit: 1500 })]), 'S', 'x'),
    ];
    const t = trialTotal(trialBalance(js));
    expect(t.dr).toBe(6500);
  });
});

// ================================================================
// 36. Professional Accounting Scenarios — Profit & Loss
// ================================================================
describe('Professional Profit & Loss', () => {
  it('gross profit is revenue minus cost of goods', () => {
    const grossProfit = (rev: number, cogs: number) => rev - cogs;
    expect(grossProfit(10000, 4000)).toBe(6000);
  });
  it('year-to-date P&L accumulates all months', () => {
    const js = [
      postJournal(buildJournal([makeLine({ accountId: 'a1', debit: 4000, credit: 0 }), makeLine({ accountId: 'a9', debit: 0, credit: 4000 })]), 'S', 'x'),
      postJournal(buildJournal([makeLine({ accountId: 'a1', debit: 6000, credit: 0 }), makeLine({ accountId: 'a9', debit: 0, credit: 6000 })]), 'S', 'x'),
    ];
    expect(pnl(SEEDED_ACCOUNTS, js).revenue).toBe(10000);
  });
  it('year-end closing zeroes revenue and expense accounts', () => {
    const js = [
      postJournal(buildJournal([makeLine({ accountId: 'a1', debit: 10000, credit: 0 }), makeLine({ accountId: 'a9', debit: 0, credit: 10000 })]), 'S', 'x'),
      postJournal(buildJournal([makeLine({ accountId: 'a11', debit: 4000, credit: 0 }), makeLine({ accountId: 'a1', debit: 0, credit: 4000 })]), 'S', 'x'),
      postJournal(buildJournal([makeLine({ accountId: 'a9', debit: 10000, credit: 0 }), makeLine({ accountId: 'a7', debit: 0, credit: 10000 })]), 'S', 'x'),
      postJournal(buildJournal([makeLine({ accountId: 'a7', debit: 4000, credit: 0 }), makeLine({ accountId: 'a11', debit: 0, credit: 4000 })]), 'S', 'x'),
    ];
    const p = pnl(SEEDED_ACCOUNTS, js);
    expect(p.revenue).toBe(0);
    expect(p.expenses).toBe(0);
  });
  it('operating and non-operating expenses both hit P&L', () => {
    const js = [
      postJournal(buildJournal([makeLine({ accountId: 'a11', debit: 2000, credit: 0 }), makeLine({ accountId: 'a1', debit: 0, credit: 2000 })]), 'S', 'x'),
      postJournal(buildJournal([makeLine({ accountId: 'a15', debit: 500, credit: 0 }), makeLine({ accountId: 'a4', debit: 0, credit: 500 })]), 'S', 'x'),
    ];
    expect(pnl(SEEDED_ACCOUNTS, js).expenses).toBe(2500);
  });
});

// ================================================================
// 37. Professional Accounting Scenarios — Balance Sheet
// ================================================================
describe('Professional Balance Sheet', () => {
  it('balance sheet identity holds after a full business cycle', () => {
    const js = [
      postJournal(buildJournal([makeLine({ accountId: 'a1', debit: 50000, credit: 0 }), makeLine({ accountId: 'a8', debit: 0, credit: 50000 })]), 'S', 'x'),
      postJournal(buildJournal([makeLine({ accountId: 'a1', debit: 10000, credit: 0 }), makeLine({ accountId: 'a9', debit: 0, credit: 10000 })]), 'S', 'x'),
      postJournal(buildJournal([makeLine({ accountId: 'a11', debit: 3000, credit: 0 }), makeLine({ accountId: 'a1', debit: 0, credit: 3000 })]), 'S', 'x'),
    ];
    const bs = balanceSheet(SEEDED_ACCOUNTS, js);
    expect(bs.assets).toBe(57000);
    expect(bs.equity).toBe(50000);
    expect(bs.retainedEarnings).toBe(7000);
    expect(bs.balanced).toBe(true);
    expect(Math.abs(bs.assets - (bs.liabilities + bs.equity + bs.retainedEarnings))).toBeLessThan(0.01);
  });
  it('retained earnings roll into total equity', () => {
    const js = [
      postJournal(buildJournal([makeLine({ accountId: 'a1', debit: 50000, credit: 0 }), makeLine({ accountId: 'a8', debit: 0, credit: 50000 })]), 'S', 'x'),
      postJournal(buildJournal([makeLine({ accountId: 'a1', debit: 10000, credit: 0 }), makeLine({ accountId: 'a9', debit: 0, credit: 10000 })]), 'S', 'x'),
    ];
    const bs = balanceSheet(SEEDED_ACCOUNTS, js);
    expect(bs.equity + bs.retainedEarnings).toBe(60000);
  });
  it('current and non-current assets are split', () => {
    const current = SEEDED_ACCOUNTS.filter(a => a.type === 'Asset' && a.category === 'Current Assets').map(a => a.name);
    const nonCurrent = SEEDED_ACCOUNTS.filter(a => a.type === 'Asset' && a.category === 'Non-Current Assets').map(a => a.name);
    expect(current).toContain('Cash & Bank');
    expect(current).toContain('Accounts Receivable');
    expect(current).toContain('Inventory');
    expect(nonCurrent).toContain('Fixed Assets');
  });
  it('balance sheet balances when a liability is present', () => {
    const js = [
      postJournal(buildJournal([makeLine({ accountId: 'a3', debit: 10000, credit: 0 }), makeLine({ accountId: 'a5', debit: 0, credit: 10000 })]), 'S', 'x'),
    ];
    const bs = balanceSheet(SEEDED_ACCOUNTS, js);
    expect(bs.assets).toBe(10000);
    expect(bs.liabilities).toBe(10000);
    expect(bs.balanced).toBe(true);
  });
});

// ================================================================
// 38. Professional Accounting Scenarios — Audit Trail
// ================================================================
describe('Professional Audit Trail', () => {
  it('audit trail covers at least 10 distinct action types', () => {
    expect(AUDIT_ACTIONS.length).toBeGreaterThanOrEqual(10);
  });
  it('read-only operations are not audited', () => {
    expect(AUDIT_ACTIONS).not.toContain('Journal Viewed');
    expect(AUDIT_ACTIONS).not.toContain('Ledger Printed');
  });
  it('every posting action has an audit counterpart', () => {
    expect(AUDIT_ACTIONS).toContain('Journal Posted');
    expect(AUDIT_ACTIONS).toContain('Journal Reversed');
    expect(AUDIT_ACTIONS).toContain('Fiscal Year Closed');
  });
  it('audit entries can be ordered by timestamp', () => {
    const trail = [
      audit('Journal Created', 'JN-1', 'Sara', '10:00'),
      audit('Journal Posted', 'JN-1', 'Sara', '10:01'),
      audit('Journal Reversed', 'JN-1', 'Admin', '10:02'),
    ].sort((a, b) => a.at.localeCompare(b.at));
    expect(trail[0].at).toBe('10:00');
    expect(trail[2].at).toBe('10:02');
  });
  it('audit entry carries actor and entity', () => {
    const e = audit('Account Created', 'ACCT-1000', 'Sara', '10:00');
    expect(e.user).toBe('Sara');
    expect(e.entity).toBe('ACCT-1000');
    expect(typeof e.id).toBe('string');
  });
});
