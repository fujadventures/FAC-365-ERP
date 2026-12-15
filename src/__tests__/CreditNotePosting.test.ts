import { beforeEach, expect, it, vi } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { queryAll, upsert } from '@/lib/db';
import { ensureVATStore, saveInvoiceVATMeta } from '@/lib/vat-metadata';
import { financeVATTransactions } from '@/lib/finance-vat-source';
import { creditedFor } from '@/lib/credit-note-posting';
import { allocateCustomerReceipt } from '@/lib/receipt-posting';

const state = vi.hoisted(() => ({ db: null as Database | null, user: { username: 'h.alkendi', role: 'Manager', dept: 'Finance' } }));
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), getDb: async () => state.db, saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => {
  const auth = async () => ({ username: state.user.username, user: state.user });
  return { authenticate: auth, authenticateCsrf: auth };
});
vi.mock('@/lib/finance-close', () => ({ isFinancePostingLocked: () => false }));

import { POST as creditNotes } from '@/app/api/ar/credit-notes/route';
import { GET as aging } from '@/app/api/ar/aging/route';

const post = (body: object) => creditNotes(new NextRequest('http://localhost/api/ar/credit-notes', { method: 'POST', body: JSON.stringify(body) }));
let db: Database;

beforeEach(async () => {
  const SQL = await initSqlJs();
  state.db?.close();
  db = state.db = new SQL.Database();
  db.run(`
    CREATE TABLE chart_of_accounts(id TEXT PRIMARY KEY,code TEXT,name TEXT,type TEXT,isActive INTEGER,isControlAccount INTEGER,parentId TEXT);
    INSERT INTO chart_of_accounts(id,code,name,type,isActive) VALUES('ar','1100','Receivables','Asset',1),('cash','1000','Cash','Asset',1),('vat','2210','VAT Output','Liability',1),('rev','4000','Sales','Revenue',1);
    CREATE TABLE journal_entries(id TEXT PRIMARY KEY,entryNo TEXT,date TEXT,reference TEXT,description TEXT,lines TEXT,status TEXT,reversalOf TEXT,createdBy TEXT,createdAt TEXT,postedAt TEXT,totalDebit REAL,totalCredit REAL);
    CREATE TABLE customers(id TEXT PRIMARY KEY,name TEXT,trn TEXT);INSERT INTO customers VALUES('C','Customer','100000000000003');
    CREATE TABLE customer_invoices(id TEXT PRIMARY KEY,invoiceNo TEXT,customerId TEXT,date TEXT,dueDate TEXT,currency TEXT,subtotal REAL,vatAmount REAL,totalAmount REAL,status TEXT,updatedAt TEXT);
    CREATE TABLE invoice_lines(id TEXT PRIMARY KEY,invoiceId TEXT,description TEXT,quantity REAL,unitPrice REAL,vatRate REAL,accountId TEXT);
    CREATE TABLE receipts(id TEXT PRIMARY KEY,receiptNo TEXT,customerId TEXT,date TEXT,amount REAL,currency TEXT,paymentMethod TEXT,bankAccountId TEXT,reference TEXT,allocatedAmount REAL,status TEXT,createdBy TEXT,createdAt TEXT);
    CREATE TABLE receipt_allocations(id TEXT PRIMARY KEY,receiptId TEXT,invoiceId TEXT,amount REAL);
    CREATE TABLE credit_notes(id TEXT PRIMARY KEY,creditNo TEXT,customerId TEXT,invoiceId TEXT,date TEXT,amount REAL,reason TEXT,status TEXT DEFAULT 'Draft',createdBy TEXT,createdAt TEXT);
    CREATE TABLE vat_transactions(id TEXT PRIMARY KEY,date TEXT,type TEXT,reference TEXT,customerSupplier TEXT,taxableAmount REAL,vatRate REAL,vatAmount REAL,totalAmount REAL,journalEntryId TEXT);
    CREATE TABLE vat_returns(id TEXT PRIMARY KEY,status TEXT,periodStart TEXT,periodEnd TEXT);
  `);
  ensureVATStore(db);
  upsert(db, 'customer_invoices', { id: 'I', invoiceNo: 'SI-1', customerId: 'C', date: '2026-12-01', dueDate: '2026-12-31', currency: 'AED', subtotal: 1000, vatAmount: 50, totalAmount: 1050, status: 'Sent' });
  upsert(db, 'invoice_lines', { id: 'L', invoiceId: 'I', description: 'Kayak tour', quantity: 1, unitPrice: 1000, vatRate: 5, accountId: 'rev' });
  saveInvoiceVATMeta(db, 'customer_invoices', 'L', { taxCode: 'STANDARD', vatRate: 5, emirate: 'Fujairah', evidenceReference: 'SI-1' }, 'asma');
  upsert(db, 'journal_entries', { id: 'J', date: '2026-12-01', reference: 'AR-SI-1', lines: JSON.stringify([{ accountId: 'rev', debit: 0, credit: 1000 }, { accountId: 'vat', debit: 0, credit: 50 }, { accountId: 'ar', debit: 1050, credit: 0 }]), status: 'Posted' });
  upsert(db, 'credit_notes', { id: 'CN1', creditNo: 'CN-2026-0001', customerId: 'C', invoiceId: 'I', date: '2026-12-10', amount: 210, reason: 'Tour shortened', status: 'Draft', createdBy: 'asma', createdAt: '' });
  state.user = { username: 'h.alkendi', role: 'Manager', dept: 'Finance' };
});

it('posts a credit note to the ledger, the invoice balance and the VAT return', async () => {
  const res = await post({ action: 'post', id: 'CN1' });
  expect(res.status).toBe(200);
  expect(queryAll(db, 'credit_notes')[0].status).toBe('Posted');
  const journal = queryAll(db, 'journal_entries').find(j => j.reference === 'CREDIT-CN-2026-0001')!;
  const lines = JSON.parse(String(journal.lines));
  expect(lines).toEqual(expect.arrayContaining([
    expect.objectContaining({ accountId: 'rev', debit: 200 }),
    expect.objectContaining({ accountId: 'vat', debit: 10 }),
    expect.objectContaining({ accountId: 'ar', credit: 210 }),
  ]));
  expect(creditedFor(db, 'I')).toBe(210);
  const vat = financeVATTransactions(db).find(t => t.reference === 'CN-2026-0001')!;
  expect(vat).toMatchObject({ taxableAmount: -200, vatAmount: -10, totalAmount: -210, emirate: 'Fujairah', reviewRequired: false });
  const balance = (await (await aging(new NextRequest('http://localhost/api/ar/aging?asOf=2026-12-15'))).json());
  const row = (Array.isArray(balance) ? balance : balance.aging || balance.invoices || []).find((r: { invoiceId: string }) => r.invoiceId === 'I');
  expect(row.balance).toBe(840);
});

it('keeps the maker and the poster apart', async () => {
  state.user = { username: 'asma', role: 'Manager', dept: 'Finance' };
  const res = await post({ action: 'post', id: 'CN1' });
  expect(res.status).toBe(409);
  expect((await res.json()).error).toContain('second Finance manager');
  expect(queryAll(db, 'journal_entries')).toHaveLength(1);
});

it('refuses Finance staff who are not managers', async () => {
  state.user = { username: 'clerk', role: 'Employee', dept: 'Finance' };
  expect((await post({ action: 'post', id: 'CN1' })).status).toBe(409);
});

it('never credits more than the invoice balance still open', async () => {
  db.run("UPDATE credit_notes SET amount=2000");
  const res = await post({ action: 'post', id: 'CN1' });
  expect((await res.json()).error).toContain('more than the invoice balance');
  expect(queryAll(db, 'vat_transactions')).toHaveLength(0);
});

it('counts posted credits when a receipt is allocated, and marks the invoice paid', async () => {
  await post({ action: 'post', id: 'CN1' });
  upsert(db, 'receipts', { id: 'R', customerId: 'C', date: '2026-12-11', amount: 1050, currency: 'AED', paymentMethod: 'Cash', allocatedAmount: 0, status: 'Unallocated' });
  expect(() => allocateCustomerReceipt(db, 'R', 'I', 1050, 'h.alkendi')).toThrow('exceeds');
  expect(allocateCustomerReceipt(db, 'R', 'I', 840, 'h.alkendi')).toBe('Paid');
});

it('cancels a draft but never a posted note', async () => {
  state.user = { username: 'asma', role: 'Manager', dept: 'Finance' };
  expect((await post({ action: 'cancel', id: 'CN1' })).status).toBe(200);
  expect(queryAll(db, 'credit_notes')[0].status).toBe('Cancelled');
  expect((await post({ action: 'post', id: 'CN1' })).status).toBe(409);
});

it('refuses a new draft above the open balance', async () => {
  const res = await post({ invoiceId: 'I', amount: 1100, date: '2026-12-12', reason: 'x' });
  expect(res.status).toBe(400);
});
