import { beforeEach, expect, it, vi } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { PATCH as linkBank } from '@/app/api/bank/accounts/route';
import { GET as getReconciliation, POST as reconcile } from '@/app/api/bank/reconcile/route';
import { POST as allocate } from '@/app/api/ap/payments/allocate/route';
import { POST as createInvoice } from '@/app/api/ap/invoices/route';
import { POST as updateInvoice } from '@/app/api/ap/invoices/[id]/route';
import { POST as createPayment } from '@/app/api/ap/payments/route';
import { POST as importStatement } from '@/app/api/bank/statements/route';
import { GET as cashFlow } from '@/app/api/finance/cash-flow/route';
import { GET as aging } from '@/app/api/ap/aging/route';
import { GET as report, POST as saveJournal } from '@/app/api/accounting/route';
import { postJournalEntry } from '@/lib/finance-store';

const state = vi.hoisted(() => ({ db: null as Database | null }));
vi.mock('@/lib/db', async load => ({
  ...await load<typeof import('@/lib/db')>(),
  getDb: async () => state.db,
  saveDb: vi.fn(),
}));
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({ username: 'tester', user: { username: 'tester', dept: 'Finance', role: 'Manager' } });
  return { authenticate, authenticateCsrf: authenticate };
});
vi.mock('@/lib/finance-close', () => ({ isFinancePostingLocked: () => false }));
vi.mock('@/lib/department-kpis', () => ({ dubaiDate: () => '2026-11-06' }));

const bankUrl = 'http://localhost/api/bank/reconcile';
const request = (url: string, body: object, method = 'POST') =>
  new NextRequest(url, { method, body: JSON.stringify(body) });
const reconcileAction = (action: string, fields = {}) =>
  reconcile(request(bankUrl, { action, statementId: 'S1', ...fields }));

beforeEach(async () => {
  const SQL = await initSqlJs();
  state.db?.close();
  const db = state.db = new SQL.Database();
  db.run(`
    CREATE TABLE chart_of_accounts (id TEXT PRIMARY KEY, code TEXT, type TEXT, isActive INTEGER, isControlAccount INTEGER, name TEXT, openingBalance REAL);
    INSERT INTO chart_of_accounts VALUES
      ('bank-gl', '1010', 'Asset', 1, 0, 'Operating bank', 0), ('other-gl', '1020', 'Asset', 1, 0, 'Other bank', 0),
      ('ap', '2000', 'Liability', 1, 1, 'Accounts Payable', 0), ('exp', '5100', 'Expense', 1, 0, 'Office Supplies', 0),
      ('income', '4100', 'Revenue', 1, 0, 'Service Revenue', 0);
    CREATE TABLE bank_accounts (id TEXT PRIMARY KEY, glAccountId TEXT, isActive INTEGER);
    INSERT INTO bank_accounts VALUES ('B1', '', 1), ('B2', 'other-gl', 1);
    CREATE TABLE bank_statements (id TEXT PRIMARY KEY, bankAccountId TEXT, status TEXT, statementDate TEXT, openingBalance REAL,
      closingBalance REAL, fileReference TEXT, uploadedBy TEXT, uploadedAt TEXT);
    INSERT INTO bank_statements (id, bankAccountId, status) VALUES ('S1', 'B1', 'Imported'), ('S2', 'B2', 'Imported'), ('S3', 'B1', 'Imported');
    CREATE TABLE statement_lines (id TEXT PRIMARY KEY, statementId TEXT, date TEXT, debit REAL, credit REAL, reconciled INTEGER, matchedEntryId TEXT,
      description TEXT, balance REAL, reference TEXT);
    INSERT INTO statement_lines (id, statementId, date, debit, credit, reconciled, matchedEntryId) VALUES
      ('L1', 'S1', '2026-11-05', 50, 0, 0, NULL),
      ('L2', 'S2', '2026-11-05', 50, 0, 0, NULL),
      ('L3', 'S3', '2026-11-05', 50, 0, 0, NULL);
    CREATE TABLE journal_entries (id TEXT PRIMARY KEY, entryNo TEXT, date TEXT, reference TEXT,
      description TEXT, lines TEXT, status TEXT, reversalOf TEXT, createdBy TEXT, createdAt TEXT,
      postedAt TEXT, totalDebit REAL, totalCredit REAL, postedBy TEXT, attachments TEXT);
    CREATE TABLE suppliers (id TEXT PRIMARY KEY, name TEXT);
    INSERT INTO suppliers VALUES ('SUP1', 'Supplier One');
    CREATE TABLE supplier_payments (id TEXT PRIMARY KEY, supplierId TEXT, bankAccountId TEXT, paymentNo TEXT, date TEXT,
      amount REAL, allocatedAmount REAL, status TEXT, currency TEXT, paymentMethod TEXT, reference TEXT, createdBy TEXT, createdAt TEXT,
      approvedBy TEXT, approvedAt TEXT);
    /* Two-person rule: P1 is pre-approved by a second Finance manager. */
    INSERT INTO supplier_payments (id, supplierId, bankAccountId, paymentNo, date, amount, allocatedAmount, status, approvedBy, approvedAt)
      VALUES ('P1', 'SUP1', 'B1', 'PAY-1', '2026-11-05', 50, 0, 'Pending Allocation', 'second.finance', '2026-11-05T10:00:00.000Z');
    CREATE TABLE supplier_invoices (id TEXT PRIMARY KEY, supplierId TEXT, invoiceNo TEXT, totalAmount REAL, paidAmount REAL,
      status TEXT, updatedAt TEXT, date TEXT, dueDate TEXT, currency TEXT, subtotal REAL, vatAmount REAL, reference TEXT, notes TEXT,
      createdBy TEXT, createdAt TEXT);
    INSERT INTO supplier_invoices (id, supplierId, invoiceNo, totalAmount, paidAmount, status, updatedAt) VALUES
      ('I1', 'SUP1', 'BILL-1', 50, 0, 'Approved', ''),
      ('I2', 'SUP2', 'BILL-2', 50, 0, 'Approved', ''),
      ('I3', 'SUP1', 'BILL-3', 50, 0, 'Submitted', '');
    CREATE TABLE supplier_payment_allocations (id TEXT PRIMARY KEY, paymentId TEXT, invoiceId TEXT, amount REAL);
    CREATE TABLE supplier_invoice_lines (id TEXT PRIMARY KEY, invoiceId TEXT, description TEXT, quantity REAL, unitPrice REAL,
      vatRate REAL, lineTotal REAL, accountId TEXT);
  `);
});

const link = () => linkBank(request('http://localhost/api/bank/accounts', { id: 'B1', glAccountId: 'bank-gl' }, 'PATCH'));
const pay = (invoiceId: string, amount = 50, allocationId?: string) => allocate(request('http://localhost/api/ap/payments/allocate', {
  paymentId: 'P1', invoiceId, amount, allocationId,
}));

it('uses bank ledger movement and direction, preserves links on retry and blocks cross-statement matches', async () => {
  expect((await reconcileAction('auto_match')).status).toBe(409);
  expect((await link()).status).toBe(200);
  expect((await link()).status).toBe(200);
  const journal = (debitAccount: string, creditAccount: string) => postJournalEntry(state.db!, {
    date: '2026-11-05', reference: 'TEST', description: 'Test', createdBy: 'tester',
    lines: [
      { accountId: debitAccount, debit: 50, credit: 0 },
      { accountId: creditAccount, debit: 0, credit: 50 },
    ],
  });
  const wrongBank = journal('ap', 'other-gl');
  const wrongDirection = journal('bank-gl', 'ap');
  const correct = journal('ap', 'bank-gl');
  expect((await reconcileAction('match', { lineId: 'L2', entryId: correct })).status).toBe(404);
  expect((await reconcileAction('unmatch', { lineId: 'L2' })).status).toBe(404);
  expect((await reconcileAction('match', { lineId: 'L1', entryId: wrongBank })).status).toBe(409);
  expect((await reconcileAction('match', { lineId: 'L1', entryId: wrongDirection })).status).toBe(409);
  const duplicate = journal('ap', 'bank-gl');
  expect(await (await reconcileAction('auto_match')).json()).toMatchObject({ matched: 0 });
  state.db!.run('DELETE FROM journal_entries WHERE id = ?', [duplicate]);
  expect(await (await reconcileAction('auto_match')).json()).toMatchObject({ matched: 1 });
  expect(await (await getReconciliation(new NextRequest(bankUrl + '?statementId=S1'))).json()).toMatchObject({
    statement: { status: 'Reconciled' }, lines: [{ matchedEntryId: correct }], summary: { openAmount: 0 },
  });
  expect((await reconcileAction('match', { statementId: 'S3', lineId: 'L3', entryId: correct })).status).toBe(409);
  expect((await reconcileAction('unmatch', { lineId: 'L1' })).status).toBe(200);
  expect(await (await getReconciliation(new NextRequest(bankUrl + '?statementId=S1'))).json()).toMatchObject({
    statement: { status: 'Imported' }, summary: { openAmount: 50 },
  });
});

it('allocates only approved bills from the same supplier and posts a balanced payment to the chosen bank', async () => {
  expect((await pay('I2')).status).toBe(409);
  expect((await pay('I3')).status).toBe(409);
  expect((await pay('I1')).status).toBe(409);
  expect((await link()).status).toBe(200);
  const allocationId = 'a'.repeat(36);
  const retries = await Promise.all([pay('I1', 20, allocationId), pay('I1', 20, allocationId)]);
  expect(retries.map(r => r.status)).toEqual([200, 200]);
  expect((await pay('I1', 21, allocationId)).status).toBe(409);
  expect((await pay('I1', 31)).status).toBe(400);
  expect((await pay('I1', 30)).status).toBe(200);
  const db = state.db!;
  expect(db.exec('SELECT status, paidAmount FROM supplier_invoices WHERE id = ? ', ['I1'])[0].values)
    .toEqual([['Paid', 50]]);
  const journals = db.exec('SELECT totalDebit, totalCredit, lines FROM journal_entries ORDER BY totalDebit')[0].values;
  expect(journals.map(([dr, cr]) => [dr, cr])).toEqual([[20, 20], [30, 30]]);
  expect(JSON.parse(String(journals[0][2]))).toEqual([
    expect.objectContaining({ accountId: 'ap', debit: 20, credit: 0 }),
    expect.objectContaining({ accountId: 'bank-gl', debit: 0, credit: 20 }),
  ]);
});

it('rolls back the journal if the supplier allocation cannot be saved', async () => {
  await link();
  const db = state.db!;
  db.run(`CREATE TRIGGER reject_allocation BEFORE INSERT ON supplier_payment_allocations
    BEGIN SELECT RAISE(ABORT, 'test failure'); END`);
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    expect((await pay('I1')).status).toBe(400);
  } finally {
    error.mockRestore();
  }
  expect(db.exec('SELECT COUNT(*) FROM journal_entries')[0].values).toEqual([[0]]);
  expect(db.exec('SELECT paidAmount FROM supplier_invoices WHERE id = ?', ['I1'])[0].values).toEqual([[0]]);
});

const billAction = (id: string, action: string) =>
  updateInvoice(request('http://localhost/api/ap/invoices/' + id, { action }), { params: Promise.resolve({ id }) });
const newBill = () => createInvoice(request('http://localhost/api/ap/invoices', {
  supplierId: 'SUP1', date: '2026-11-05', dueDate: '2026-11-06', reference: 'SUP-2026-001',
  lines: [{ description: 'Office supplies', quantity: 1, unitPrice: 50, vatRate: 0 }],
}));
const accountingUrl = 'http://localhost/api/accounting';

it('posts a draft receipt and supplier payment, reconciles the bank, and reports the resulting balances', async () => {
  state.db!.run('DELETE FROM supplier_invoices');
  await link();
  const draft = {
    id: 'receipt', date: '2026-11-05', reference: 'DEP-1', description: 'Service income',
    lines: [{ accountId: 'bank-gl', debit: 125, credit: 0 }, { accountId: 'income', debit: 0, credit: 125 }],
  };
  const save = (data: object) => saveJournal(request(accountingUrl, { action: 'post-entry', table: 'journal_entries', data }));
  const pnl = () => report(new NextRequest(accountingUrl + '?action=pnl&from=2026-11-01&to=2026-11-30'));
  expect(await (await save(draft)).json()).toMatchObject({ status: 'Draft' });
  expect(await (await pnl()).json()).toMatchObject({ totalRevenue: 0 });
  expect(await (await save({ id: draft.id, postNow: true })).json()).toMatchObject({ status: 'Posted' });

  const created = await newBill();
  expect(created.status).toBe(201);
  const { invoice } = await created.json();
  expect(invoice).toMatchObject({ totalAmount: 50, vatAmount: 0, status: 'Draft' });
  expect((await newBill()).status).toBe(409);
  expect((await billAction(invoice.id, 'submit')).status).toBe(200);
  const agingRequest = () => aging(new NextRequest('http://localhost/api/ap/aging?asOf=2026-11-06'));
  expect(await (await agingRequest()).json()).toMatchObject({ totals: { totalBalance: 0 } });
  expect((await billAction(invoice.id, 'approve')).status).toBe(200);
  expect(await (await agingRequest()).json()).toMatchObject({ totals: { totalBalance: 50 } });
  const flow = () => cashFlow(new NextRequest('http://localhost/api/finance/cash-flow?from=2026-11-01&to=2026-11-30'));
  expect(await (await flow()).json()).toMatchObject({ netOperating: 125, closingCash: 125 });
  const paymentResponse = await createPayment(request('http://localhost/api/ap/payments', {
    supplierId: 'SUP1', bankAccountId: 'B1', date: '2026-11-05', amount: 50, paymentMethod: 'Bank Transfer',
  }));
  expect(paymentResponse.status).toBe(201);
  const { payment } = await paymentResponse.json();
  // Two-person rule: a second Finance manager approves before allocation.
  state.db!.run("UPDATE supplier_payments SET approvedBy = 'second.finance' WHERE id = ?", [payment.id]);
  expect((await allocate(request('http://localhost/api/ap/payments/allocate', {
    paymentId: payment.id, invoiceId: invoice.id, amount: 50,
  }))).status).toBe(200);
  expect(await (await agingRequest()).json()).toMatchObject({ totals: { totalBalance: 0 } });

  const statementRequest = (closingBalance: number) => importStatement(request('http://localhost/api/bank/statements', {
    bankAccountId: 'B1', statementDate: '2026-11-05', openingBalance: 0, closingBalance,
    lines: [{ date: '2026-11-05', credit: 125 }, { date: '2026-11-05', debit: 50 }],
  }));
  expect((await statementRequest(80)).status).toBe(400);
  const imported = await statementRequest(75);
  expect(imported.status).toBe(201);
  const { statement } = await imported.json();
  expect(await (await reconcileAction('auto_match', { statementId: statement.id })).json()).toMatchObject({ matched: 2 });
  expect(await (await pnl()).json()).toMatchObject({ totalRevenue: 125, totalExpenses: 50, netProfit: 75 });
  expect(await (await flow()).json()).toMatchObject({ netOperating: 75, closingCash: 75, balanced: true });
  expect(await (await report(new NextRequest(accountingUrl + '?action=trial-balance'))).json()).toMatchObject({ balanced: true });
  expect(await (await report(new NextRequest(accountingUrl + '?action=balance-sheet&asOf=2026-11-04'))).json())
    .toMatchObject({ totalAssets: 0, balanced: true });
});

it('reverses a posted unpaid bill when it is cancelled', async () => {
  const { invoice } = await (await newBill()).json();
  expect((await billAction(invoice.id, 'submit')).status).toBe(200);
  expect((await billAction(invoice.id, 'approve')).status).toBe(200);
  expect(await (await billAction(invoice.id, 'cancel')).json()).toMatchObject({ status: 'Cancelled' });
  const journals = state.db!.exec('SELECT id, reversalOf, lines FROM journal_entries ORDER BY date')[0].values;
  expect(journals).toHaveLength(2);
  expect(journals[1][1]).toBe(journals[0][0]);
  expect(JSON.parse(String(journals[1][2]))).toEqual([
    expect.objectContaining({ accountId: 'exp', debit: 0, credit: 50 }),
    expect.objectContaining({ accountId: 'ap', debit: 50, credit: 0 }),
  ]);
});
