import { randomUUID } from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Database } from 'sql.js';
import { NextRequest } from 'next/server';

vi.hoisted(() => {
  const { mkdtempSync } = process.getBuiltinModule('node:fs');
  process.env.ERP_DATA_DIR = mkdtempSync(process.getBuiltinModule('node:path').join(process.env.ERP_DATA_DIR!, 'erp-test-data-receipt-'));
});
const state = vi.hoisted(() => ({ username: 'fin.head', role: 'Manager', dept: 'Finance', bell: [] as { user: string; message: string }[] }));
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({ username: state.username, user: { username: state.username, name: state.username, role: state.role, dept: state.dept } });
  return { authenticate, authenticateCsrf: authenticate };
});
vi.mock('@/app/api/sync/store', () => ({ bumpDataStamp: vi.fn() }));
vi.mock('@/lib/user-auth', () => ({
  listResolvedUsernames: async () => ['as.head', 'fin.head'],
  resolveSystemUser: async (username: string) => ({ username, name: username, status: 'Active', role: 'Manager', dept: username === 'as.head' ? 'Assets' : 'Finance' }),
}));
vi.mock('@/lib/notification-store', () => ({ addNotification: async (item: { user: string; message: string }) => { state.bell.push(item); } }));

import { GET, POST } from '@/app/api/finance/purchase-requests/route';
import { GET as bills, POST as newBill } from '@/app/api/ap/invoices/route';
import { POST as billAction } from '@/app/api/ap/invoices/[id]/route';
import { assetRecords } from '@/lib/asset-server';
import { getDb, queryAll, queryById, upsert } from '@/lib/db';
import { budgetCodec, purchaseCodec } from '@/lib/finance-datasets';
import { arrivedOf, paidPurchases } from '@/lib/finance-purchase-posting';
import { eventBudgetHold } from '@/lib/event-finance';
import type { FinanceBudget, PurchaseRequest } from '@/types';

/* Every name here is invented. */
type Body = Record<string, unknown>;
let db: Database;
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
const inDays = (n: number) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);
const png = JSON.stringify([{ name: 'note.png', data: 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a0000', 'hex').toString('base64') }]);
const url = 'http://localhost/api/finance/purchase-requests';
const call = async (body: Body) => { const r = await POST(new NextRequest(url, { method: 'POST', body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; };
const arrive = (quantity: number, more: Body = {}) => call({ id: 'PR-1', status: 'Received', receipt: { operationId: randomUUID(), quantity, date: today, note: 'DN-1', ...more } });
const bill = async (price: number, more: Body = {}) => {
  const r = await newBill(new NextRequest('http://localhost/api/ap/invoices', { method: 'POST', body: JSON.stringify({
    supplierId: 'SUP', purchaseRequestId: 'PR-1', supplierInvoiceNo: randomUUID().slice(0, 8), date: today, dueDate: today, lines: [{ description: 'Phones', quantity: 1, unitPrice: price, vatRate: 5 }], ...more,
  }) }));
  return { status: r.status, body: await r.json() };
};
const act = async (id: string, action: string) => { const r = await billAction(new NextRequest('http://localhost/api/ap/invoices/' + id, { method: 'POST', body: JSON.stringify({ action }) }), { params: Promise.resolve({ id }) }); return { status: r.status, body: await r.json() }; };
const post = async (id: string) => { await act(id, 'submit'); return act(id, 'approve'); };
const choices = async () => (await GET(new NextRequest(url))).json();
const purchase = () => purchaseCodec.fromRow(queryById(db, 'purchase_requests', 'PR-1')!);
const budget = () => { const b = budgetCodec.fromRow(queryById(db, 'finance_budgets', 'B1')!); return [b.usedAmount, b.pendingAmount, b.remainingAmount]; };

beforeAll(async () => { db = await getDb(); });
beforeEach(async () => {
  Object.assign(state, { username: 'fin.head', role: 'Manager', dept: 'Finance', bell: [] });
  for (const table of ['purchase_requests', 'finance_purchase_postings', 'finance_budgets', 'supplier_invoices', 'supplier_invoice_lines', 'journal_entries', 'asset_records', 'suppliers', 'ledgers', 'chart_of_accounts', 'fiscal_periods', 'lpos', 'event_finance_allocations', 'event_finance_lpos', 'admin_audit_logs']) db.run(`DELETE FROM ${table}`);
  db.run("INSERT INTO suppliers (id, name) VALUES ('SUP', 'Test Supplier')");
  for (const [id, code, type] of [['AP', '2000', 'Liability'], ['VAT', '1310', 'Asset'], ['EXP', '5100', 'Expense']]) upsert(db, 'chart_of_accounts', { id, code, name: id, type, isActive: 1 });
  upsert(db, 'finance_budgets', budgetCodec.toRow({ id: 'B1', fiscalYear: Number(today.slice(0, 4)), fiscalMonth: Number(today.slice(5, 7)), department: 'Services', status: 'Active', totalAllocated: 50000, usedAmount: 0, pendingAmount: 0, remainingAmount: 50000 } as FinanceBudget));
  upsert(db, 'purchase_requests', purchaseCodec.toRow({ id: 'PR-1', department: 'Services', itemName: 'Satellite phone', description: '', quantity: 5, estimatedCost: 3200, totalCost: 16000, priority: 'High', status: 'Pending Manager Approval', requestedBy: 'Test Ali', requestedDate: today, approvedBy: '', approvedDate: '', attachments: [], notes: '' }));
  expect((await call({ id: 'PR-1', status: 'Approved' })).status).toBe(200);
  expect((await call({ id: 'PR-1', status: 'Ordered' })).status).toBe(200);
});

describe('Recording what arrived', () => {
  it('keeps the order open until everything has arrived', async () => {
    expect((await arrive(3)).body.request.status).toBe('Ordered');
    expect(purchase().receipts).toMatchObject([{ quantity: 3, date: today, note: 'DN-1', by: 'fin.head' }]);
    expect((await arrive(2)).body.request.status).toBe('Received');
    expect(arrivedOf(purchase())).toBe(5);
    expect(budget()).toEqual([0, 16000, 34000]);
    expect(queryAll(db, 'admin_audit_logs').filter(row => row.action === 'finance.goods.receipt')).toHaveLength(2);
  });
  it('refuses more than was ordered, nothing at all, a day to come, and a stranger', async () => {
    for (const [quantity, more] of [[6, {}], [0, {}], [-1, {}], [1, { date: inDays(1) }], [1, { date: 'soon' }]] as [number, Body][]) expect((await arrive(quantity, more)).status).toBe(400);
    state.role = 'Employee';
    expect((await arrive(1)).status).toBe(403);
    expect(purchase().receipts).toBeUndefined();
  });
  it('records a receipt once when the button is pressed twice', async () => {
    const operationId = randomUUID();
    await Promise.all([arrive(2, { operationId }), arrive(2, { operationId })]);
    expect(purchase().receipts).toHaveLength(1);
  });
  it('keeps the delivery note and gives it only to Finance', async () => {
    await arrive(1, { files: png });
    const file = purchase().receipts![0].files[0];
    expect(file.name).toBe('note.png');
    expect((await GET(new NextRequest(url + '?file=' + file.id))).status).toBe(200);
    expect((await arrive(1, { files: JSON.stringify([{ name: 'x.png', data: 'data:,AAAA' }]) })).status).toBe(415);
    Object.assign(state, { role: 'Employee', dept: 'Services' });
    expect((await GET(new NextRequest(url + '?file=' + file.id))).status).toBe(403);
  });
  it('still takes the old button: everything arrived today', async () => {
    expect((await call({ id: 'PR-1', status: 'Received' })).body.request.status).toBe('Received');
    expect(arrivedOf(purchase())).toBe(5);
  });
});

describe('Assets to keep', () => {
  it('opens one draft for each piece and tells the Assets manager', async () => {
    await arrive(3, { assets: true });
    const drafts = assetRecords(db, 'asset-draft');
    expect(drafts).toHaveLength(3);
    expect(drafts[0]).toMatchObject({ name: 'Satellite phone', purchaseCost: '3200', purchaseDate: today, purchaseId: 'PR-1' });
    expect(queryAll(db, 'assets').filter(row => row.name === 'Satellite phone')).toEqual([]);
    expect(state.bell.map(item => item.user)).toEqual(['as.head']);
  });
  it('opens none without the tick', async () => { await arrive(3); expect(assetRecords(db, 'asset-draft')).toEqual([]); });
});

describe('The supplier bill follows what arrived', () => {
  it('takes no bill before the first delivery', async () => {
    expect((await bill(100)).status).toBe(409);
    expect(await choices()).toEqual([]);
  });
  it('limits the bill to the part that arrived and keeps the rest reserved', async () => {
    await arrive(3);
    expect(await choices()).toMatchObject([{ id: 'PR-1', amount: 9600 }]);
    const over = await bill(9600.01);
    expect([over.status, over.body.error]).toEqual([409, expect.stringContaining('9,600')]);
    const first = await bill(9500);
    expect(first.status).toBe(201);
    expect((await bill(101)).status).toBe(409);
    expect((await post(first.body.invoice.id)).status).toBe(200);
    expect(budget()).toEqual([9500, 6500, 34000]);
    expect(paidPurchases(queryAll(db, 'supplier_invoices')).size).toBe(0);
    await arrive(2);
    const last = await bill(6400);
    expect((await post(last.body.invoice.id)).status).toBe(200);
    expect(budget()).toEqual([15900, 0, 34100]);
    db.run("UPDATE supplier_invoices SET status = 'Paid'");
    expect(paidPurchases(queryAll(db, 'supplier_invoices')).get('PR-1')?.totalAmount).toBe(16695);
    expect(queryAll(db, 'journal_entries')).toHaveLength(2);
  });
  it('waits with the last bill until the first one is posted or cancelled', async () => {
    await arrive(3);
    const first = await bill(9600);
    await arrive(2);
    expect((await bill(6400)).status).toBe(409);
    expect(await choices()).toEqual([]);
    await act(first.body.invoice.id, 'cancel');
    expect((await bill(16000)).status).toBe(201);
  });
  it('keeps the bill file, and refuses one that is not a real file', async () => {
    await arrive(5);
    expect((await bill(16000, { files: JSON.stringify([{ name: 'x.png', data: 'data:,AAAA' }]) })).status).toBe(415);
    const saved = await bill(16000, { files: png });
    const list = await (await bills(new NextRequest('http://localhost/api/ap/invoices'))).json();
    expect(list).toMatchObject([{ id: saved.body.invoice.id, files: [{ name: 'note.png' }] }]);
  });
  it('does not cancel a posted part bill', async () => {
    await arrive(3);
    const first = await bill(9600);
    await post(first.body.invoice.id);
    expect((await act(first.body.invoice.id, 'cancel')).status).toBe(409);
  });
  it('counts both bills once against the budget an event holds', async () => {
    upsert(db, 'event_finance_allocations', { eventId: 'EV', budgetId: 'B1', amount: 1600000, status: 'Approved' });
    upsert(db, 'lpos', { id: 'L1', lpoNo: 'L-1', supplier: 'Test Supplier', amount: 16000, status: 'Approved', requestId: 'PR-1', data: JSON.stringify({ requestId: 'PR-1' }) });
    db.run("INSERT INTO event_finance_lpos (eventId, lpoKey) VALUES ('EV', 'l-1')");
    expect(eventBudgetHold(db, 'B1')).toBe(0);
    await arrive(3);
    expect((await post((await bill(9600)).body.invoice.id)).status).toBe(200);
    expect(eventBudgetHold(db, 'B1')).toBe(0);
    await arrive(2);
    expect((await post((await bill(6400)).body.invoice.id)).status).toBe(200);
    expect(eventBudgetHold(db, 'B1')).toBe(0);
  });
});

describe('When the rest never comes', () => {
  it('gives the unused money back after the part bill is posted', async () => {
    await arrive(3);
    const first = await bill(9500);
    expect((await arrive(0, { last: true })).status).toBe(409);
    await post(first.body.invoice.id);
    expect((await arrive(0, { last: true })).body.request.status).toBe('Received');
    expect(budget()).toEqual([9500, 0, 40500]);
    expect(await choices()).toEqual([]);
    expect(queryAll(db, 'finance_purchase_postings')).toMatchObject([{ id: 'purchase:PR-1', actualInvoiceId: first.body.invoice.id, actualAmount: 9500 }]);
    db.run("UPDATE supplier_invoices SET status = 'Paid'");
    expect(paidPurchases(queryAll(db, 'supplier_invoices')).has('PR-1')).toBe(true);
  });
  it('waits for the bill of what arrived, up to that value', async () => {
    await arrive(3, { last: true });
    expect(purchase().status).toBe('Received');
    expect((await bill(9601)).status).toBe(409);
    expect((await post((await bill(9600)).body.invoice.id)).status).toBe(200);
    expect(budget()).toEqual([9600, 0, 40400]);
  });
  it('is not a way to close an order that never arrived', async () => { expect((await arrive(0, { last: true })).status).toBe(400); });
});
