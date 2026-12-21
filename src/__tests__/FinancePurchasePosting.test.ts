import { beforeEach, describe, expect, it, vi } from 'vitest';
import initSqlJs from 'sql.js';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/finance/purchase-requests/route';
import { GET as listCommitments } from '@/app/api/finance/purchase-requests/route';
import { GET as readLedger, POST as writeLedger } from '@/app/api/accounting/route';
import { GET as listPeriods, POST as managePeriod } from '@/app/api/finance/periods/route';
import { closeChecklist } from '@/lib/finance-close';
import { POST as approveInvoice } from '@/app/api/ap/invoices/[id]/route';
import { POST as syncData } from '@/app/api/data/route';
import { budgetCodec, purchaseCodec } from '@/lib/finance-datasets';
import { queryById, upsert } from '@/lib/db';
import type { FinanceBudget, PurchaseRequest } from '@/types';

const state = vi.hoisted(() => ({ db: null as Awaited<ReturnType<typeof import('@/lib/db').getDb>> | null, role: 'Manager' }));
vi.mock('@/lib/db', async load => {
  const real = await load<typeof import('@/lib/db')>();
  return { ...real, getDb: async () => state.db, saveDb: vi.fn() };
});
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({ username: 'reviewer', user: { role: state.role, dept: 'Finance', name: 'Reviewer', username: 'reviewer' } });
  return { authenticate, authenticateCsrf: authenticate };
});
vi.mock('@/lib/department-kpis', () => ({ dubaiDate: () => '2026-11-05' }));

const invoiceAction = (action: string, id = 'INV-1') => approveInvoice(new NextRequest('http://localhost/api/ap/invoices/' + id, {
  method: 'POST', body: JSON.stringify({ action }),
}), { params: Promise.resolve({ id }) });

const transition = (status: PurchaseRequest['status']) => POST(new NextRequest('http://localhost/api/finance/purchase-requests', {
  method: 'POST', body: JSON.stringify({ id: 'PR-001', status }),
}));

describe('Finance purchase transitions', () => {
  beforeEach(async () => {
    const SQL = await initSqlJs();
    state.db?.close();
    const db = state.db = new SQL.Database();
    state.role = 'Manager';
    db.run('CREATE TABLE finance_budgets (id TEXT PRIMARY KEY, dept TEXT, fiscalYear TEXT, allocated REAL, spent REAL, remaining REAL, status TEXT, data TEXT)');
    db.run('CREATE TABLE purchase_requests (id TEXT PRIMARY KEY, item TEXT, qty INTEGER, estCost REAL, dept TEXT, status TEXT, requester TEXT, data TEXT)');
    db.run('CREATE TABLE finance_purchase_postings (id TEXT PRIMARY KEY, requestId TEXT UNIQUE, budgetId TEXT, date TEXT, amount REAL, department TEXT, action TEXT, description TEXT, approvedBy TEXT, actualInvoiceId TEXT UNIQUE, actualInvoiceNo TEXT, actualAmount REAL, actualDate TEXT, actualBy TEXT)');
    db.run('CREATE TABLE fiscal_periods (id TEXT PRIMARY KEY, name TEXT, periodType TEXT, startDate TEXT, endDate TEXT, status TEXT, closedAt TEXT, closedBy TEXT, journalEntryId TEXT)');
    db.run('CREATE TABLE finance_close_checklist (id TEXT PRIMARY KEY, periodId TEXT, task TEXT, checkedBy TEXT, checkedAt TEXT)');
    db.run("INSERT INTO fiscal_periods VALUES ('NOV', 'November', 'Month', '2026-11-01', '2026-11-30', 'Open', '', '', '')");
    db.run('CREATE TABLE supplier_invoices (id TEXT PRIMARY KEY, invoiceNo TEXT, reference TEXT, status TEXT, date TEXT, currency TEXT, vatAmount REAL, updatedAt TEXT)');
    db.run('CREATE TABLE customer_invoices (id TEXT PRIMARY KEY, date TEXT, status TEXT)');
    db.run('CREATE TABLE statement_lines (id TEXT PRIMARY KEY, date TEXT, reconciled INTEGER)');
    db.run('CREATE TABLE depreciation_runs (id TEXT PRIMARY KEY, periodEnd TEXT, status TEXT)');
    db.run('CREATE TABLE supplier_invoice_lines (id TEXT PRIMARY KEY, invoiceId TEXT, description TEXT, quantity REAL, unitPrice REAL, vatRate REAL, accountId TEXT)');
    db.run('CREATE TABLE chart_of_accounts (id TEXT PRIMARY KEY, code TEXT, name TEXT, type TEXT, isActive INTEGER, openingBalance REAL)');
    db.run('CREATE TABLE journal_entries (id TEXT PRIMARY KEY, entryNo TEXT, date TEXT, reference TEXT, description TEXT, lines TEXT, status TEXT, reversalOf TEXT, createdBy TEXT, createdAt TEXT, postedAt TEXT, totalDebit REAL, totalCredit REAL, postedBy TEXT, attachments TEXT)');
    db.run("INSERT INTO chart_of_accounts VALUES ('AP', '2000', 'Payables', 'Liability', 1, 0), ('VAT', '1310', 'VAT', 'Asset', 1, 0), ('EXPENSE', '5000', 'Purchases', 'Expense', 1, 0)");
    db.run("INSERT INTO supplier_invoices VALUES ('INV-1', '2026-0001', 'FINANCE-PURCHASE:PR-001', 'Submitted', '2026-11-05', 'AED', 4, '')");
    db.run("INSERT INTO supplier_invoice_lines VALUES ('LINE-1', 'INV-1', 'Expense', 1, 80, 5, 'EXPENSE')");
    for (const fiscalYear of [2025, 2026]) {
      upsert(db, 'finance_budgets', budgetCodec.toRow({
        id: String(fiscalYear), fiscalYear, fiscalMonth: 11, department: 'Finance', status: 'Active',
        totalAllocated: 1000, usedAmount: 0, remainingAmount: 1000, pendingAmount: 0,
      } as FinanceBudget));
    }
    upsert(db, 'purchase_requests', purchaseCodec.toRow({
      id: 'PR-001', department: 'Finance', itemName: 'Test', quantity: 2, estimatedCost: 50,
      totalCost: 100, status: 'Pending Manager Approval',
    } as PurchaseRequest));
  });

  it('posts exactly once to the matching fiscal period, including concurrent retries', async () => {
    const results = await Promise.all([transition('Approved'), transition('Approved')]);
    expect(results.map(result => result.status)).toEqual([200, 200]);
    const body = await results[0].json();
    expect(body.request).toMatchObject({ status: 'Approved', budgetId: '2026', budgetFiscalYear: 2026, budgetFiscalMonth: 11 });
    expect(state.db!.exec('SELECT spent FROM finance_budgets ORDER BY id')[0].values).toEqual([[0], [0]]);
    const budget = budgetCodec.fromRow(queryById(state.db!, 'finance_budgets', '2026')!);
    expect(budget).toMatchObject({ usedAmount: 0, pendingAmount: 100, remainingAmount: 900 });
    expect(body.history.action).toBe('Commitment');
    expect(state.db!.exec('SELECT COUNT(*) FROM finance_purchase_postings')[0].values).toEqual([[1]]);
  });

  it('rolls back budget and request when the history write fails', async () => {
    state.db!.run('DROP TABLE finance_purchase_postings');
    expect((await transition('Approved')).status).toBe(500);
    expect(state.db!.exec('SELECT spent FROM finance_budgets ORDER BY id')[0].values).toEqual([[0], [0]]);
    expect(state.db!.exec('SELECT status FROM purchase_requests')[0].values).toEqual([['Pending Manager Approval']]);
  });

  it('rejects generic sync attempts to advance a purchase or undo a posted budget charge', async () => {
    const sync = (table: string, data: Record<string, unknown>) => syncData(new NextRequest('http://localhost/api/data', {
      method: 'POST', body: JSON.stringify({ table, data }),
    }));
    expect((await (await sync('purchase_requests', { id: 'PR-001', status: 'Ordered' })).json()).success).toBe(false);
    expect((await transition('Approved')).status).toBe(200);
    expect((await (await sync('finance_budgets', { id: '2026', spent: 0, remaining: 1000 })).json()).success).toBe(false);
    expect(state.db!.exec("SELECT remaining FROM finance_budgets WHERE id = '2026'")[0].values).toEqual([[900]]);
  });

  it('settles an AED 100 reservation with the net AED 80 posted invoice and releases AED 20', async () => {
    await transition('Approved');
    await transition('Ordered');
    expect((await invoiceAction('approve')).status).toBe(409);
    await transition('Received');
    const db = state.db!;
    expect(budgetCodec.fromRow(queryById(db, 'finance_budgets', '2026')!)).toMatchObject({
      usedAmount: 0, pendingAmount: 100, remainingAmount: 900,
    });
    state.role = 'Employee';
    expect((await invoiceAction('approve')).status).toBe(403);
    state.role = 'Manager';
    const result = await invoiceAction('approve');
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({
      budget: { usedAmount: 80, pendingAmount: 0, remainingAmount: 920 },
      commitment: { amount: 100, actualInvoiceId: 'INV-1', actualAmount: 80 },
    });
    expect((await invoiceAction('approve')).status).toBe(409);
    expect((await invoiceAction('cancel')).status).toBe(409);
    expect(db.exec('SELECT COUNT(*) FROM journal_entries')[0].values).toEqual([[1]]);
  });

  it('keeps the invoice, budget, and ledger unchanged if linked invoice posting fails', async () => {
    await transition('Approved');
    await transition('Ordered');
    await transition('Received');
    const db = state.db!;
    db.run("CREATE TRIGGER fail_settlement BEFORE UPDATE ON finance_purchase_postings BEGIN SELECT RAISE(ABORT, 'test posting failure'); END");
    expect((await invoiceAction('approve')).status).toBe(500);
    expect(budgetCodec.fromRow(queryById(db, 'finance_budgets', '2026')!)).toMatchObject({
      usedAmount: 0, pendingAmount: 100, remainingAmount: 900,
    });
    expect(queryById(db, 'supplier_invoices', 'INV-1')?.status).toBe('Submitted');
    expect(db.exec('SELECT COUNT(*) FROM journal_entries')[0].values).toEqual([[0]]);
    expect(queryById(db, 'finance_purchase_postings', 'purchase:PR-001')?.actualInvoiceId).toBeNull();
  });

  it('blocks an employee from approving or ordering', async () => {
    state.role = 'Employee';
    expect((await transition('Approved')).status).toBe(403);
    state.role = 'Manager';
    expect((await transition('Approved')).status).toBe(200);
    state.role = 'Employee';
    expect((await transition('Ordered')).status).toBe(403);
    state.role = 'Manager';
    expect((await transition('Ordered')).status).toBe(200);
    expect((await transition('Received')).status).toBe(200);
  });
  it('posts a manual journal to the same ledger used by the trial balance and offsets a reversal', async () => {
    const write = (action: string, data: unknown) => writeLedger(new NextRequest('http://localhost/api/accounting', {
      method: 'POST', body: JSON.stringify({ action, table: 'journal_entries', data }),
    }));
    const journal = { id: 'MANUAL-1', date: '2026-11-05', description: 'Manual test',
      lines: [{ accountId: 'VAT', debit: 42, credit: 0 }, { accountId: 'AP', debit: 0, credit: 42 }] };
    expect((await write('post-entry', journal)).status).toBe(200);
    expect((await write('post-entry', { id: journal.id, postNow: true })).status).toBe(200);
    const response = await readLedger(new NextRequest('http://localhost/api/accounting?action=trial-balance'));
    expect(await response.json()).toMatchObject({ totalDebit: 42, totalCredit: 42, balanced: true });
    expect((await write('reverse-entry', { id: journal.id })).status).toBe(200);
    expect((await write('reverse-entry', { id: journal.id })).status).toBe(409);
    expect(state.db!.exec("SELECT status, reversalOf FROM journal_entries ORDER BY rowid")[0].values)
      .toEqual([['Posted', ''], ['Posted', journal.id]]);
  });

  it('requires the four month-end checks and rejects backdated posting after close', async () => {
    const period = (action: string, more = {}) => managePeriod(new NextRequest('http://localhost/api/finance/periods', {
      method: 'POST', body: JSON.stringify({ action, periodId: 'NOV', ...more }),
    }));
    expect((await period('close')).status).toBe(409);
    for (const task of closeChecklist) expect((await period('check', { task: task.id, checked: true })).status).toBe(200);
    state.db!.run("INSERT INTO statement_lines VALUES ('BANK', '2026-10-31', 0), ('NEXT', '2026-12-01', 0)");
    state.db!.run("INSERT INTO depreciation_runs VALUES ('DEP', '2026-11-30', 'Draft')");
    state.db!.run("INSERT INTO customer_invoices VALUES ('AR', '2026-11-05', 'Sent')");
    state.db!.run("INSERT INTO journal_entries (id, date, status) VALUES ('DRAFT', '2026-11-05', 'Draft')");
    const snapshot = await listPeriods(new NextRequest('http://localhost/api/finance/periods'));
    expect(await snapshot.json()).toMatchObject([{ evidence: {
      bank: 1, customerInvoices: 1, depreciationDrafts: 1, depreciationPosted: 0, journalDrafts: 1,
    } }]);
    expect(await (await period('close')).json()).toMatchObject({ error: expect.stringContaining('unmatched bank') });
    state.db!.run("UPDATE statement_lines SET reconciled = 1 WHERE id = 'BANK'");
    expect(await (await period('close')).json()).toMatchObject({ error: expect.stringContaining('draft depreciation') });
    state.db!.run("UPDATE depreciation_runs SET status = 'Posted' WHERE id = 'DEP'");
    expect(await (await period('close')).json()).toMatchObject({ error: expect.stringContaining('draft journals') });
    state.db!.run("DELETE FROM journal_entries WHERE id = 'DRAFT'");
    expect((await period('close')).status).toBe(200);
    expect(state.db!.exec('SELECT COUNT(*) FROM journal_entries')[0].values).toEqual([[0]]);
    const response = await writeLedger(new NextRequest('http://localhost/api/accounting', {
      method: 'POST', body: JSON.stringify({ action: 'post-entry', table: 'journal_entries',
        data: { date: '2026-11-05', postNow: true,
          lines: [{ accountId: 'VAT', debit: 42, credit: 0 }, { accountId: 'AP', debit: 0, credit: 42 }] } }),
    }));
    expect(response.status).toBe(409);
    expect((await invoiceAction('approve')).status).toBe(409);
    expect((await period('reopen')).status).toBe(200);
    expect(state.db!.exec('SELECT COUNT(*) FROM finance_close_checklist')[0].values).toEqual([[0]]);
  });

  it('offers received open commitments that are not already linked to an invoice', async () => {
    await transition('Approved');
    const getChoices = async () => (await listCommitments(new NextRequest('http://localhost/api/finance/purchase-requests'))).json();
    expect(await getChoices()).toEqual([]);
    await transition('Ordered');
    await transition('Received');
    expect(await getChoices()).toEqual([]);
    state.db!.run("UPDATE supplier_invoices SET status = 'Cancelled'");
    expect(await getChoices()).toEqual([{ id: 'PR-001', itemName: 'Test', department: 'Finance', amount: 100 }]);
  });

});

