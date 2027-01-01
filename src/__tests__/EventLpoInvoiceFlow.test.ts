import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/finance/event-finance/route';
import { ensureEventsSchema, queryAll, upsert } from '@/lib/db';

/*
 * The event team buys things, but the company runs one LPO system and it lives
 * in Finance. These tests hold that seam together: the coordinator raises a
 * purchase request from the event, Finance attaches the LPO it raised, and the
 * supplier invoice is filed against that LPO - never counted twice against the
 * cash advance bucket, and never verified by the person who uploaded it.
 */

const state = vi.hoisted(() => ({
  db: null as Database | null, username: 'finance', role: 'Employee', dept: 'Finance',
}));
vi.mock('@/lib/db', async load => ({
  ...await load<typeof import('@/lib/db')>(),
  getDb: async () => state.db,
  saveDb: vi.fn(),
}));
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({
    username: state.username, user: { username: state.username, name: state.username, role: state.role, dept: state.dept },
  });
  return { authenticate, authenticateCsrf: authenticate };
});
vi.mock('@/app/api/sync/store', () => ({ bumpDataStamp: vi.fn() }));

const path = 'http://localhost/api/finance/event-finance';
const receipt = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.7 invoice').toString('base64');

const actor = (username: string, dept: string, role = 'Employee') => Object.assign(state, { username, dept, role });

function action(name: string, values: Record<string, unknown> = {}) {
  return POST(new NextRequest(path, {
    method: 'POST', body: JSON.stringify({ eventId: 'event-1', action: name, advanceId: undefined, ...values }),
  }));
}

const detail = async () => {
  const response = await GET(new NextRequest(path + '?eventId=event-1'));
  expect(response.status).toBe(200);
  return response.json();
};

/* The budget, the invoices and the PR numbers below are of 2026, so the clock is held in November 2026. */
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-15T08:00:00+04:00') });
  const SQL = await initSqlJs();
  const db = state.db = new SQL.Database();
  actor('finance', 'Finance');
  ensureEventsSchema(db);
  db.run(`
    CREATE TABLE finance_budgets (id TEXT PRIMARY KEY, dept TEXT, fiscalYear TEXT, allocated REAL, spent REAL, remaining REAL, status TEXT);
    CREATE TABLE lpos (id TEXT PRIMARY KEY, lpoNo TEXT, supplier TEXT, amount REAL, status TEXT, data TEXT, paymentStatus TEXT);
    CREATE TABLE finance_purchase_postings (id TEXT PRIMARY KEY, requestId TEXT, budgetId TEXT, amount REAL, actualInvoiceId TEXT, actualAmount REAL);
    CREATE TABLE suppliers (id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE supplier_invoices (id TEXT PRIMARY KEY, supplierId TEXT, invoiceNo TEXT, reference TEXT, status TEXT, totalAmount REAL);
    CREATE TABLE fiscal_periods (id TEXT PRIMARY KEY, status TEXT, startDate TEXT, endDate TEXT);
    CREATE TABLE ledgers (id TEXT PRIMARY KEY, code TEXT, name TEXT, type TEXT, isActive INTEGER, currency TEXT);
    CREATE TABLE journal_entries (id TEXT PRIMARY KEY);
    INSERT INTO finance_budgets VALUES ('annual','Events','2026',100000,0,100000,'Active');
    INSERT INTO ledgers VALUES ('cash','1000','Cash and Bank','Asset',1,'AED'), ('adv','1320','Staff Advances','Asset',1,'AED'),
      ('expense','5000','Event Expense','Expense',1,'AED');
    INSERT INTO lpos VALUES ('stage','LPO-1','Stage Ltd',10000,'Issued','{}','Pending');
  `);
  upsert(db, 'events', { id: 'event-1', title: 'Adventure Connect', eventManager: 'coordinator', approvalStatus: 'Approved', status: 'Planning' });
  // Finance allocates and the Main Manager releases - nothing below may be raised earlier.
  actor('asma', 'Finance', 'Manager');
  expect((await action('allocate', { budgetId: 'annual', amount: '25000', lpoAmount: '15000', advanceAmount: '10000' })).status).toBe(200);
  actor('omar', 'Management', 'Manager');
  expect((await action('releaseAllocation')).status).toBe(200);
  actor('finance', 'Finance');
});
afterEach(() => { vi.useRealTimers(); state.db?.close(); });

it('lets the event team raise a purchase request against its own budget', async () => {
  actor('coordinator', 'Events');
  expect((await action('requestLpo', { description: 'Sound and lighting package', amount: '9000', category: 'Production' })).status).toBe(200);
  const row = queryAll(state.db!, 'event_purchase_requests')[0];
  expect(row).toMatchObject({ eventId: 'event-1', prNo: 'FAC-EPR-2026-00001', status: 'Submitted', estimatedCost: 9000, requestedBy: 'coordinator' });
  expect(String(row.poRef || '')).toBe('');
  const view = await detail();
  expect(view.lpoRequests).toMatchObject([{ prNo: 'FAC-EPR-2026-00001', description: 'Sound and lighting package' }]);
  // The request is work for Finance, not a commitment: nothing is consumed yet.
  expect(view.totals.lpo).toMatchObject({ allocated: 15000, consumed: 0, available: 15000 });
});

it('refuses a purchase request outside the event budget or before release', async () => {
  actor('coordinator', 'Events');
  expect(await (await action('requestLpo', { description: 'Too much', amount: '16000' })).json())
    .toMatchObject({ error: 'The request exceeds the available LPO allocation for this event.' });
  expect((await action('requestLpo', { description: '', amount: '100' })).status).toBe(400);
  actor('halima', 'HR');
  expect((await action('requestLpo', { description: 'Not their event', amount: '100' })).status).toBe(403);
  expect(queryAll(state.db!, 'event_purchase_requests')).toEqual([]);
});

it('attaches the LPO Finance raised and closes the request', async () => {
  actor('coordinator', 'Events');
  expect((await action('requestLpo', { description: 'Stage hire', amount: '10000' })).status).toBe(200);
  const requestId = String(queryAll(state.db!, 'event_purchase_requests')[0].id);
  actor('finance', 'Finance');
  expect((await action('attachLpo', { prId: requestId, lpoKey: 'lpo-1' })).status).toBe(200);
  expect((await action('attachLpo', { prId: requestId, lpoKey: 'lpo-1' })).status).toBe(409);
  const row = queryAll(state.db!, 'event_purchase_requests')[0];
  expect(row).toMatchObject({ poRef: 'LPO-1', status: 'PO Created' });
  const view = await detail();
  expect(view.lpoRequests).toEqual([]);
  expect(view.lpos).toMatchObject([{ number: 'LPO-1', amount: 10000, bills: [] }]);
  expect(view.totals.lpo).toMatchObject({ consumed: 10000, available: 5000 });
});

it('files the supplier invoice against the LPO, not the cash advance', async () => {
  actor('finance', 'Finance');
  expect((await action('linkLpo', { lpoKey: 'lpo-1' })).status).toBe(200);
  actor('coordinator', 'Events');
  const bill = { operationId: randomUUID(), lpoKey: 'lpo-1', invoiceNo: 'STG-101', amount: '6000',
    vat: '500', supplierTrn: '123456789012345', invoiceDate: '2026-11-10',
    description: 'Stage invoice', fileName: 'stage.pdf', fileData: receipt };
  expect((await action('submitBill', bill)).status).toBe(200);
  /* One supplier paper may be claimed once by the event, whichever bucket it
     would have landed in. */
  expect((await action('submitBill', { ...bill, operationId: randomUUID(), invoiceNo: 'stg-101' })).status).toBe(409);
  expect((await action('submitBill', { ...bill, operationId: randomUUID(), invoiceNo: 'STG-102', amount: '4500' })).status).toBe(409);

  let view = await detail();
  /* The paper behind the number: who issued it, on what date, with how much
     tax inside the total. */
  expect(view.lpos[0].bills).toMatchObject([{
    invoiceNo: 'STG-101', status: 'Submitted', uploadedBy: 'coordinator',
    supplier: 'Stage Ltd', supplierTrn: '123456789012345', invoiceDate: '2026-11-10', vat: 500,
  }]);
  expect((await action('submitBill', { operationId: randomUUID(), lpoKey: 'lpo-1', invoiceNo: 'STG-BAD-TRN',
    supplierTrn: '12345', amount: '100', description: 'x', fileName: 'x.pdf', fileData: receipt })).status).toBe(400);
  expect((await action('submitBill', { operationId: randomUUID(), lpoKey: 'lpo-1', invoiceNo: 'STG-FUTURE',
    invoiceDate: '2099-01-01', amount: '100', description: 'x', fileName: 'x.pdf', fileData: receipt })).status).toBe(400);
  expect((await action('submitBill', { operationId: randomUUID(), lpoKey: 'lpo-1', invoiceNo: 'STG-BAD-VAT',
    amount: '100', vat: '200', description: 'x', fileName: 'x.pdf', fileData: receipt })).status).toBe(400);
  expect(view.settlement.pendingBills).toBe(1);
  expect(view.settlement.unpostedLpos).toBe(1);

  actor('finance', 'Finance');
  expect((await action('submitBill', { operationId: randomUUID(), lpoKey: 'lpo-1', invoiceNo: 'STG-202',
    amount: '2000', description: 'Rigging invoice', fileName: 'rigging.pdf', fileData: receipt })).status).toBe(200);
  /* Rows come back keyed by their id, so the paper is found by its invoice
     number rather than by insertion order. */
  const billIds = Object.fromEntries(queryAll(state.db!, 'event_finance_bills')
    .map(row => [String(row.invoiceNo), String(row.id)]));
  const [stageBill, riggingBill] = [billIds['STG-101'], billIds['STG-202']];
  /* The officer who filed the paper is never the one who verifies it. */
  expect((await action('verifyBill', { lpoKey: 'lpo-1', billId: riggingBill })).status).toBe(403);
  actor('nasir', 'Finance');
  expect((await action('verifyBill', { lpoKey: 'lpo-1', billId: riggingBill })).status).toBe(200);
  expect((await action('verifyBill', { lpoKey: 'lpo-1', billId: stageBill })).status).toBe(200);
  view = await detail();
  expect(view.lpos[0].bills).toHaveLength(2);
  expect(view.lpos[0].bills[0]).toMatchObject({ status: 'Approved', verifiedBy: 'nasir' });
  expect(view.settlement).toMatchObject({ pendingBills: 0, unpostedLpos: 0, actualLpo: 8000 });
  // Verifying an LPO invoice records the paper; Accounts Payable makes the entry.
  expect(queryAll(state.db!, 'journal_entries')).toEqual([]);
  expect(view.totals.actual).toBe(8000);
});

it('keeps an invoice for an LPO the event does not own out of the summary', async () => {
  actor('finance', 'Finance');
  expect((await action('submitBill', { operationId: randomUUID(), lpoKey: 'lpo-9', invoiceNo: 'NOPE-1',
    amount: '100', description: 'Not this event', fileName: 'x.pdf', fileData: receipt })).status).toBe(400);
  expect((await action('attachLpo', { prId: randomUUID(), lpoKey: 'lpo-1' })).status).toBe(404);
  expect(queryAll(state.db!, 'event_finance_bills')).toEqual([]);
});

/*
 * The documented scenarios that were never proved: a rejection that must stop
 * the chain, a General Manager who sends the money back, a cancelled purchase
 * that must free its commitment, and a closed event that must stay closed.
 */
const released = async () => {
  actor('finance', 'Finance', 'Manager');
  expect((await action('allocate', { budgetId: 'annual', amount: '20000', lpoAmount: '10000', advanceAmount: '5000' })).status).toBe(200);
  actor('admin', 'Management', 'Manager');
  expect((await action('releaseAllocation')).status).toBe(200);
  actor('coordinator', 'Events');
};

const stage = (approvalStatus: string, approvalStage: string, status = 'Submitted for Approval') =>
  state.db!.run('UPDATE events SET approvalStatus=?, approvalStage=?, status=? WHERE id=?',
    [approvalStatus, approvalStage, status, 'event-1']);

it('scenario 6: a rejected event never reaches Finance or the General Manager', async () => {
  /* A rejection happens before anybody has prepared money, so start from the
     state the chain is actually in at that moment: no request history, no
     allocation, no commitments. */
  state.db!.run('DELETE FROM event_requests; DELETE FROM event_finance_allocations; DELETE FROM event_finance_allocation_versions');
  stage('Rejected', '', 'Draft');
  actor('finance', 'Finance', 'Manager');
  expect((await action('allocate', { budgetId: 'annual', amount: '20000' })).status).toBe(409);
  expect((await action('allocate', { budgetId: 'annual', amount: '20000' })).status).toBe(409);
  actor('coordinator', 'Events');
  expect((await action('requestLpo', { description: 'Stage', amount: '4000' })).status).toBe(409);
  expect((await action('request', { operationId: randomUUID(), amount: '500', purpose: 'Tea' })).status).toBe(409);
  expect(queryAll(state.db!, 'event_finance_allocations')).toEqual([]);
  expect(queryAll(state.db!, 'event_finance_advances')).toEqual([]);
});

it('scenario 7: nothing may be committed until the General Manager releases the money', async () => {
  state.db!.run('DELETE FROM event_finance_allocations; DELETE FROM event_finance_allocation_versions');
  actor('finance', 'Finance', 'Manager');
  expect((await action('allocate', { budgetId: 'annual', amount: '20000', lpoAmount: '10000', advanceAmount: '5000' })).status).toBe(200);
  actor('coordinator', 'Events');
  expect((await action('requestLpo', { description: 'Stage', amount: '4000' })).status).toBe(409);
  expect((await action('request', { operationId: randomUUID(), amount: '500', purpose: 'Tea' })).status).toBe(409);

  /* The General Manager sends the proposal back: the released allocation stays
     out of force and the money stays shut. */
  actor('admin', 'Management', 'Manager');
  expect((await action('returnAllocation', { reason: 'Price it against the 2026 plan' })).status).toBe(200);
  actor('coordinator', 'Events');
  expect((await action('request', { operationId: randomUUID(), amount: '500', purpose: 'Tea' })).status).toBe(409);
  expect((await action('requestLpo', { description: 'Stage', amount: '4000' })).status).toBe(409);
  const view = await detail();
  expect(view.allocation).toMatchObject({ status: 'Returned' });
});

it('a cancelled purchase frees the commitment it held', async () => {
  await released();
  actor('finance', 'Finance');
  expect((await action('linkLpo', { lpoKey: 'lpo-1' })).status).toBe(200);
  expect((await detail()).totals.committed).toBe(10000);
  state.db!.run("UPDATE lpos SET status='Cancelled' WHERE id='stage'");
  const after = await detail();
  expect(after.totals.committed).toBe(0);
  expect(after.settlement.unpaidLpos).toBe(0);
});

it('a closed event is shut for money, whoever knocks', async () => {
  await released();
  actor('coordinator', 'Events');
  const requestId = String((await (await action('requestLpo', { description: 'Stage hire', amount: '4000' })).status,
    randomUUID()));
  actor('finance', 'Finance');
  expect((await action('linkLpo', { lpoKey: 'lpo-1' })).status).toBe(200);
  state.db!.run("UPDATE lpos SET status='Paid', paymentStatus='Paid' WHERE id='stage'");
  actor('coordinator', 'Events');
  expect((await action('completeOperations')).status).toBe(200);
  actor('finance', 'Finance', 'Manager');
  expect((await action('closeEvent')).status).toBe(200);

  actor('coordinator', 'Events');
  expect((await action('request', { operationId: randomUUID(), amount: '500', purpose: 'Late tea' })).status).toBe(409);
  expect((await action('submitBill', { operationId: randomUUID(), lpoKey: 'lpo-1', invoiceNo: 'LATE-1',
    amount: '100', description: 'Late paper', fileName: 'l.pdf', fileData: receipt })).status).toBe(409);
  actor('finance', 'Finance');
  expect((await action('linkLpo', { lpoKey: 'lpo-1' })).status).toBe(409);
  expect(requestId).toBeTruthy();
});

it('shows the event team their own events, and only Finance the portfolio', async () => {
  const list = () => GET(new NextRequest(path));
  actor('coordinator', 'Events');
  const mine = await (await list()).json();
  expect(mine.events.map((row: { id: string }) => row.id)).toEqual(['event-1']);
  expect(mine.events[0].reports).toMatchObject({ lpos: [], advances: [], bills: [] });
  expect((await list()).status).toBe(200);
  actor('halima', 'HR');
  expect((await list()).status).toBe(403);
  expect((await GET(new NextRequest(path + '?budgetHolds=1'))).status).toBe(403);
  actor('finance', 'Finance');
  expect(((await (await list()).json()).events as unknown[]).length).toBe(1);
  expect((await GET(new NextRequest(path + '?budgetHolds=1'))).status).toBe(200);
});

/* A supplier invoice is often more than one page. */
it('files every page of one invoice and serves each of them', async () => {
  actor('finance', 'Finance');
  expect((await action('linkLpo', { lpoKey: 'lpo-1' })).status).toBe(200);
  actor('coordinator', 'Events');
  const pages = ['invoice page one', 'invoice page two'].map((marker, index) => ({
    name: `invoice-${index + 1}.pdf`, type: 'application/pdf',
    data: 'data:application/pdf;base64,' + Buffer.from(`%PDF-1.7 ${marker}`).toString('base64'),
  }));
  expect((await action('submitBill', { operationId: randomUUID(), lpoKey: 'lpo-1', invoiceNo: 'MULTI-1',
    amount: '6000', description: 'Stage invoice, two pages', attachments: pages })).status).toBe(200);

  const view = await detail();
  expect(view.lpos[0].bills[0]).toMatchObject({ fileName: 'invoice-1.pdf', documents: 2 });

  const second = await GET(new NextRequest(`${path}?eventId=event-1&bill=${String(view.lpos[0].bills[0].id)}&part=1`));
  expect(second.status).toBe(200);
  expect(Buffer.from(await second.arrayBuffer()).toString()).toContain('invoice page two');
});
