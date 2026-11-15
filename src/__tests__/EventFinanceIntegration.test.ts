import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/finance/event-finance/route';
import { POST as eventAction } from '@/app/api/events/route';
import { ensureEventsSchema, queryAll, upsert } from '@/lib/db';
import { eventBudgetHold } from '@/lib/event-finance';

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
const advanceId = '10000000-0000-0000-0000-000000000001';
const billId = '10000000-0000-0000-0000-000000000002';
const secondBill = '10000000-0000-0000-0000-000000000004';
const returnId = '10000000-0000-0000-0000-000000000003';

function actor(username: string, dept: string, role = 'Employee') {
  Object.assign(state, { username, dept, role });
}

function action(action: string, values: Record<string, unknown> = {}) {
  return POST(new NextRequest(path, {
    method: 'POST', body: JSON.stringify({ eventId: 'event-1', action, advanceId, ...values }),
  }));
}

async function totals(query = 'eventId=event-1') {
  const response = await GET(new NextRequest(path + '?' + query));
  expect(response.status).toBe(200);
  return (await response.json()).totals;
}

beforeEach(async () => {
  const SQL = await initSqlJs();
  const db = state.db = new SQL.Database();
  actor('finance', 'Finance');
  ensureEventsSchema(db);
  ensureEventsSchema(db);
  db.run(`
    CREATE TABLE finance_budgets (id TEXT PRIMARY KEY, dept TEXT, fiscalYear TEXT, allocated REAL, spent REAL, remaining REAL, status TEXT);
    CREATE TABLE lpos (id TEXT PRIMARY KEY, lpoNo TEXT, supplier TEXT, amount REAL, status TEXT, data TEXT, paymentStatus TEXT);
    CREATE TABLE finance_purchase_postings (id TEXT PRIMARY KEY, requestId TEXT, budgetId TEXT, amount REAL, actualInvoiceId TEXT, actualAmount REAL);
    CREATE TABLE suppliers (id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE supplier_invoices (id TEXT PRIMARY KEY, supplierId TEXT, invoiceNo TEXT, reference TEXT, status TEXT, totalAmount REAL);
    CREATE TABLE fiscal_periods (id TEXT PRIMARY KEY, status TEXT, startDate TEXT, endDate TEXT);
    CREATE TABLE chart_of_accounts (id TEXT PRIMARY KEY, code TEXT, name TEXT, type TEXT, isActive INTEGER);
    CREATE TABLE ledgers (id TEXT PRIMARY KEY, code TEXT, name TEXT, type TEXT, isActive INTEGER, currency TEXT);
    CREATE TABLE journal_entries (id TEXT PRIMARY KEY, entryNo TEXT, date TEXT, reference TEXT, description TEXT, lines TEXT, status TEXT, reversalOf TEXT, createdBy TEXT, createdAt TEXT, postedAt TEXT, totalDebit REAL, totalCredit REAL);
    INSERT INTO finance_budgets VALUES ('annual','Events','2026',100000,0,100000,'Active');
    INSERT INTO ledgers VALUES ('cash','1000','Cash and Bank','Asset',1,'AED'), ('petty','1050','Petty Cash','Asset',1,'AED'),
      ('adv','1320','Staff Advances','Asset',1,'AED'), ('expense','5000','Event Expense','Expense',1,'AED');
    INSERT INTO lpos VALUES ('stage','LPO-1','Stage Ltd',10000,'Issued','{}','Pending'),
      ('equipment','LPO-2','Equipment Ltd',3500,'Issued','{}','Pending');
  `);
  /* These scenarios exist to prove the money mechanics - buckets, holds,
     postings, settlement - and they commit thousands of dirhams at a time.
     The AED 1,000 LPO threshold has its own tests in
     EventPurchaseThreshold.test.ts; here it is lifted so a 3,000 advance is
     not refused before the mechanic under test is reached. */
  upsert(db, 'event_settings', { id: 'lpo-threshold', key: 'lpo_threshold', value: '50000', updatedBy: 'finance', updatedDate: '2026-11-15' });
  upsert(db, 'events', { id: 'event-1', title: 'Adventure Connect', eventManager: 'coordinator', approvalStatus: 'Approved', status: 'Planning' });
  upsert(db, 'event_requests', { id: 'request-1', requestedBy: 'employee', status: 'Converted', decision: 'Approved', convertedEventId: 'event-1' });
});
afterEach(() => state.db?.close());

it('reconciles two LPOs, two bills and an advance with idempotent cash postings', async () => {
  actor('asma', 'Finance', 'Manager');
  expect((await action('allocate', { budgetId: 'annual', amount: '25000', lpoAmount: '15000', advanceAmount: '10000' })).status).toBe(200);
  expect(eventBudgetHold(state.db!, 'annual')).toBe(25000);
  actor('omar', 'Management', 'Manager');
  expect((await action('releaseAllocation')).status).toBe(200);
  actor('finance', 'Finance');
  expect((await action('linkLpo', { lpoKey: 'lpo-1' })).status).toBe(200);
  expect((await action('linkLpo', { lpoKey: 'lpo-2' })).status).toBe(200);
  expect((await action('linkLpo', { lpoKey: 'lpo-1' })).status).toBe(409);
  actor('coordinator', 'Events');
  expect((await action('request', { operationId: advanceId, purpose: 'Event supplies', amount: '3000' })).status).toBe(200);
  expect((await action('approve')).status).toBe(403);
  actor('finance', 'Finance');
  expect((await action('verify')).status).toBe(403);
  expect((await action('approve')).status).toBe(403);
  actor('asma', 'Finance', 'Manager');
  expect((await action('approve')).status).toBe(403);
  expect((await action('verify')).status).toBe(200);
  expect((await action('verify')).status).toBe(409);
  actor('omar', 'Management', 'Manager');
  expect((await action('verify')).status).toBe(403);
  expect((await action('approve')).status).toBe(200);
  actor('finance', 'Finance');
  expect((await action('issue', { cashAccount: 'petty', advanceAccount: 'adv' })).status).toBe(400);
  expect((await action('issue', { cashAccount: 'cash', advanceAccount: 'adv' })).status).toBe(200);
  expect((await action('issue', { cashAccount: 'cash', advanceAccount: 'adv' })).status).toBe(409);
  expect(await totals()).toMatchObject({ budget: 25000, committed: 13500, reserved: 3000, available: 8500,
    lpo: { allocated: 15000, consumed: 13500, available: 1500 },
    advance: { allocated: 10000, consumed: 3000, available: 7000 } });
  actor('coordinator', 'Events');
  const receipt = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.7 test').toString('base64');
  const waterBill = { operationId: billId, amount: '600', description: 'Water', fileName: 'water.pdf', fileData: receipt, invoiceNo: 'INV-W-1' };
  /* The officer who ran the event holds the receipts, so uploading is theirs
     too; the separation of duties sits on verification instead. */
  expect((await action('submitBill', { operationId: secondBill, amount: '1000', description: 'Supplies', fileName: 'supplies.pdf', fileData: receipt, invoiceNo: 'INV-W-2' })).status).toBe(200);
  actor('finance', 'Finance');
  expect((await action('submitBill', waterBill)).status).toBe(200);
  expect((await action('submitBill', { operationId: randomUUID(), amount: '100', description: 'Same paper again', fileName: 'dup.pdf', fileData: receipt, invoiceNo: 'inv-w-1' })).status).toBe(409);
  const receiptUrl = path + '?eventId=event-1&bill=' + billId;
  expect((await GET(new NextRequest(receiptUrl))).status).toBe(200);
  actor('coordinator', 'Events');
  expect((await GET(new NextRequest(receiptUrl))).status).toBe(403);
  const coordinatorView = await (await GET(new NextRequest(path + '?eventId=event-1'))).json();
  expect(coordinatorView.eventAdvances[0].receipts).toEqual([]);
  expect((await action('verifyBill', { billId, expenseAccount: 'expense' })).status).toBe(403);
  actor('finance2', 'Finance');
  expect((await action('returnCash', { operationId: returnId, amount: '1400' })).status).toBe(409);
  expect((await action('verifyBill', { billId, expenseAccount: 'expense' })).status).toBe(200);
  expect((await action('verifyBill', { billId: secondBill, expenseAccount: 'expense' })).status).toBe(200);
  expect(await totals()).toMatchObject({ actual: 1600, reserved: 1400, available: 8500 });
  const returns = await Promise.all([
    action('returnCash', { operationId: returnId, amount: '1400' }),
    action('returnCash', { operationId: returnId, amount: '1400' }),
  ]);
  expect(returns.map(result => result.status)).toEqual([200, 200]);
  expect((await action('settle')).status).toBe(200);
  const expected = { budget: 25000, actual: 1600, committed: 13500, reserved: 0, available: 9900,
    split: true, lpo: { allocated: 15000, consumed: 13500, available: 1500 },
    advance: { allocated: 10000, consumed: 1600, available: 8400 } };
  expect(await totals()).toEqual(expected);
  actor('employee', 'IT');
  expect(await totals('requestId=request-1')).toEqual(expected);
  expect((await GET(new NextRequest(path))).status).toBe(403);
  expect((await GET(new NextRequest(path + '?eventId=event-1&bill=' + billId))).status).toBe(403);
  const journals = queryAll(state.db!, 'journal_entries');
  expect(journals).toHaveLength(4);
  expect(journals.every(journal => journal.totalDebit === journal.totalCredit && !String(journal.lines).includes('petty'))).toBe(true);
});

it('keeps LPO and cash advance limits independent and reserves a pending request once', async () => {
  actor('asma', 'Finance', 'Manager');
  expect((await action('allocate', { budgetId: 'annual', amount: '25000', lpoAmount: '17500', advanceAmount: '7500' })).status).toBe(200);
  actor('omar', 'Management', 'Manager');
  expect((await action('releaseAllocation')).status).toBe(200);
  actor('finance', 'Finance');
  expect((await action('linkLpo', { lpoKey: 'lpo-1' })).status).toBe(200);
  expect((await action('linkLpo', { lpoKey: 'lpo-2' })).status).toBe(200);
  actor('coordinator', 'Events');
  expect((await action('request', { operationId: advanceId, purpose: 'Catering', amount: '7000' })).status).toBe(200);
  expect((await action('request', { operationId: secondBill, purpose: 'Signage', amount: '1000' })).status).toBe(409);
  // 4000 AED is still unspent in the LPO pool but cannot fund an advance.
  expect((await action('request', { operationId: returnId, purpose: 'Fuel', amount: '4000' })).status).toBe(409);
  expect(await totals()).toMatchObject({ available: 4500,
    lpo: { allocated: 17500, consumed: 13500, available: 4000 },
    advance: { allocated: 7500, consumed: 7000, available: 500 } });
  actor('asma', 'Finance', 'Manager');
  expect((await action('allocate', { budgetId: 'annual', amount: '20000', lpoAmount: '15000', advanceAmount: '7000' })).status).toBe(400);
  const below = await action('allocate', { budgetId: 'annual', amount: '25000', lpoAmount: '10000', advanceAmount: '7000' });
  expect(below.status).toBe(409);
  expect(await below.json()).toMatchObject({ error: expect.stringContaining('LPO allocation') });
  expect((await action('allocate', { budgetId: 'annual', amount: '25000', lpoAmount: '17500', advanceAmount: '7500' })).status).toBe(200);
  actor('omar', 'Management', 'Manager');
  expect((await action('releaseAllocation')).status).toBe(200);
  actor('finance', 'Finance');
  expect((await action('verify')).status).toBe(403);
  actor('asma', 'Finance', 'Manager');
  expect((await action('verify')).status).toBe(200);
  actor('omar', 'Management', 'Manager');
  expect((await action('approve')).status).toBe(200);
  expect((await action('approve')).status).toBe(409);
  expect(queryAll(state.db!, 'event_finance_advances').find(row => row.id === advanceId)?.status).toBe('Approved');
});

it('holds every commitment until the Main Manager releases the allocation', async () => {
  actor('finance', 'Finance');
  expect((await action('allocate', { budgetId: 'annual', amount: '25000', lpoAmount: '15000', advanceAmount: '10000' })).status).toBe(403);
  actor('asma', 'Finance', 'Manager');
  expect((await action('allocate', { budgetId: 'annual', amount: '25000', lpoAmount: '15000', advanceAmount: '10000', remarks: 'Season peak' })).status).toBe(200);
  const view = await (await GET(new NextRequest(path + '?eventId=event-1'))).json();
  expect(view.allocation).toMatchObject({ status: 'Pending', remarks: 'Season peak' });
  expect((await action('linkLpo', { lpoKey: 'lpo-1' })).status).toBe(409);
  actor('coordinator', 'Events');
  expect((await action('request', { operationId: advanceId, purpose: 'Supplies', amount: '1000' })).status).toBe(409);
  expect(queryAll(state.db!, 'event_finance_advances')).toHaveLength(0);
  actor('finance', 'Finance');
  expect((await action('releaseAllocation')).status).toBe(403);
  actor('omar', 'Management', 'Manager');
  expect((await action('returnAllocation')).status).toBe(400);
  expect((await action('returnAllocation', { reason: 'Split the signage separately' })).status).toBe(200);
  // The return is sent back to the account that prepared the proposal, with its reason.
  expect(queryAll(state.db!, 'event_notifications').find(row => row.title === 'Budget returned for revision'))
    .toMatchObject({ priority: 'High', recipient: 'asma', message: expect.stringContaining('Split the signage separately') });
  expect((await action('releaseAllocation')).status).toBe(409);
  const returned = await (await GET(new NextRequest(path + '?eventId=event-1'))).json();
  expect(returned.allocation).toMatchObject({ status: 'Returned', reviewedBy: 'omar' });
  actor('finance', 'Finance');
  expect((await action('linkLpo', { lpoKey: 'lpo-1' })).status).toBe(409);
  actor('asma', 'Finance', 'Manager');
  expect((await action('allocate', { budgetId: 'annual', amount: '25000', lpoAmount: '15000', advanceAmount: '10000' })).status).toBe(200);
  actor('omar', 'Management', 'Manager');
  expect((await action('releaseAllocation')).status).toBe(200);
  actor('finance', 'Finance');
  expect((await action('linkLpo', { lpoKey: 'lpo-1' })).status).toBe(200);
  actor('coordinator', 'Events');
  expect((await action('request', { operationId: advanceId, purpose: 'Supplies', amount: '1000' })).status).toBe(200);
});

it('keeps the released budget in force while a revision awaits the Main Manager', async () => {
  actor('asma', 'Finance', 'Manager');
  expect((await action('allocate', { budgetId: 'annual', amount: '25000', lpoAmount: '15000', advanceAmount: '10000' })).status).toBe(200);
  actor('omar', 'Management', 'Manager');
  expect((await action('releaseAllocation')).status).toBe(200);
  actor('finance', 'Finance');
  expect((await action('linkLpo', { lpoKey: 'lpo-1' })).status).toBe(200);
  actor('coordinator', 'Events');
  expect((await action('request', { operationId: advanceId, purpose: 'Supplies', amount: '4000' })).status).toBe(200);
  actor('asma', 'Finance', 'Manager');
  expect((await action('allocate', { budgetId: 'annual', amount: '40000', lpoAmount: '20000', advanceAmount: '20000', remarks: 'Season peak' })).status).toBe(200);
  const view = await (await GET(new NextRequest(path + '?eventId=event-1'))).json();
  expect(view.totals).toMatchObject({ budget: 25000, available: 11000,
    lpo: { allocated: 15000, consumed: 10000 }, advance: { allocated: 10000, consumed: 4000 } });
  expect(view.revision).toMatchObject({ revisionNo: 2, amount: 4000000, status: 'Pending', remarks: 'Season peak' });
  // The proposed pools are not active yet, so a 12,000 AED advance still exceeds the 6,000 left.
  actor('coordinator', 'Events');
  expect((await action('request', { operationId: secondBill, purpose: 'Catering', amount: '12000' })).status).toBe(409);
  actor('omar', 'Management', 'Manager');
  expect((await action('releaseAllocation')).status).toBe(200);
  const releasedView = await (await GET(new NextRequest(path + '?eventId=event-1'))).json();
  expect(releasedView.totals).toMatchObject({ budget: 40000 });
  expect(releasedView.revision).toBeUndefined();
  expect(releasedView.allocation).toMatchObject({ amount: 4000000, lpoAllocation: 2000000, advanceAllocation: 2000000, status: 'Approved' });
  actor('coordinator', 'Events');
  expect((await action('request', { operationId: secondBill, purpose: 'Catering', amount: '12000' })).status).toBe(200);
  const history = () => queryAll(state.db!, 'event_finance_allocation_versions')
    .sort((a, b) => Number(a.revisionNo) - Number(b.revisionNo));
  expect(history().map(row => [row.revisionNo, row.status, row.amount])).toEqual([[1, 'Approved', 2500000], [2, 'Approved', 4000000]]);
});

it('archives a released allocation the first time it is revised', async () => {
  const db = state.db!;
  // A row created before version history existed: released figures, no versions.
  db.run("INSERT INTO event_finance_allocations (eventId, budgetId, amount, lpoAllocation, advanceAllocation) " +
    "VALUES ('event-1','annual',2500000,1500000,1000000)");
  actor('finance', 'Finance');
  expect((await action('linkLpo', { lpoKey: 'lpo-1' })).status).toBe(200);
  actor('asma', 'Finance', 'Manager');
  expect((await action('allocate', { budgetId: 'annual', amount: '30000', lpoAmount: '20000', advanceAmount: '10000' })).status).toBe(200);
  expect(queryAll(db, 'event_finance_allocation_versions')
    .sort((a, b) => Number(a.revisionNo) - Number(b.revisionNo))
    .map(row => [row.revisionNo, row.status, row.amount])).toEqual([[1, 'Approved', 2500000], [2, 'Pending', 3000000]]);
  actor('omar', 'Management', 'Manager');
  expect((await action('returnAllocation', { reason: 'Show the signage pool separately' })).status).toBe(200);
  expect(queryAll(db, 'event_finance_allocation_versions').find(row => row.revisionNo === 2))
    .toMatchObject({ status: 'Returned', reason: 'Show the signage pool separately', reviewedBy: 'omar' });
  // The returned revision never touched the released allocation, so spending continues.
  const view = await (await GET(new NextRequest(path + '?eventId=event-1'))).json();
  expect(view.allocation).toMatchObject({ amount: 2500000, status: 'Approved' });
  expect(view.revision).toBeUndefined();
  actor('finance', 'Finance');
  expect((await action('linkLpo', { lpoKey: 'lpo-2' })).status).toBe(200);
});

it('blocks financial closure until every advance and LPO is settled', async () => {
  actor('asma', 'Finance', 'Manager');
  expect((await action('allocate', { budgetId: 'annual', amount: '25000', lpoAmount: '15000', advanceAmount: '10000' })).status).toBe(200);
  actor('omar', 'Management', 'Manager');
  expect((await action('releaseAllocation')).status).toBe(200);
  actor('finance', 'Finance');
  expect((await action('linkLpo', { lpoKey: 'lpo-1' })).status).toBe(200);
  actor('coordinator', 'Events');
  expect((await action('request', { operationId: advanceId, purpose: 'Supplies', amount: '3000' })).status).toBe(200);
  actor('asma', 'Finance', 'Manager');
  expect((await action('verify')).status).toBe(200);
  actor('omar', 'Management', 'Manager');
  expect((await action('approve')).status).toBe(200);
  actor('finance', 'Finance');
  expect((await action('issue', { cashAccount: 'cash', advanceAccount: 'adv' })).status).toBe(200);
  actor('coordinator', 'Events');
  expect((await action('closeEvent')).status).toBe(403);
  expect((await action('completeOperations')).status).toBe(200);
  actor('finance', 'Finance');
  actor('omar', 'Management', 'Manager');
  expect((await action('closeEvent')).status).toBe(403);
  actor('asma', 'Finance', 'Manager');
  const blocked = await action('closeEvent');
  expect(blocked.status).toBe(409);
  expect(await blocked.json()).toMatchObject({ error: expect.stringContaining('not settled') });
  const receipt = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.7 test').toString('base64');
  actor('finance', 'Finance');
  expect((await action('submitBill', { operationId: billId, amount: '2000', description: 'Water', fileName: 'water.pdf', fileData: receipt, invoiceNo: 'INV-C-1' })).status).toBe(200);
  expect((await action('verifyBill', { billId, expenseAccount: 'expense' })).status).toBe(403);
  actor('finance2', 'Finance');
  expect((await action('verifyBill', { billId, expenseAccount: 'expense' })).status).toBe(200);
  actor('finance', 'Finance');
  expect((await action('returnCash', { operationId: returnId, amount: '1000' })).status).toBe(200);
  expect((await action('settle')).status).toBe(200);
  actor('coordinator', 'Events');
  /* Already signed off as run - repeating it must not reopen the record. */
  expect((await action('completeOperations')).status).toBe(409);
  actor('asma', 'Finance', 'Manager');
  const unpaid = await action('closeEvent');
  expect(unpaid.status).toBe(409);
  expect(await unpaid.json()).toMatchObject({ error: expect.stringContaining('unpaid') });
  state.db!.run("UPDATE lpos SET paymentStatus='Paid' WHERE id='stage'");
  expect((await action('closeEvent')).status).toBe(200);
  expect((await action('closeEvent')).status).toBe(409);
  const view = await (await GET(new NextRequest(path + '?eventId=event-1'))).json();
  expect(view.settlement).toMatchObject({ closed: true, closedBy: 'asma', openAdvances: 0, unpaidLpos: 0,
    actualLpo: 10000, actualCash: 2000, totalActual: 12000 });
  actor('finance', 'Finance');
  expect((await action('linkLpo', { lpoKey: 'lpo-2' })).status).toBe(409);
  actor('coordinator', 'Events');
  expect((await action('request', { operationId: secondBill, purpose: 'Fuel', amount: '500' })).status).toBe(409);
});

it('routes every alert to the account that must act next', async () => {
  const alert = (title: string) => queryAll(state.db!, 'event_notifications').find(row => row.title === title);
  actor('asma', 'Finance', 'Manager');
  expect((await action('allocate', { budgetId: 'annual', amount: '25000', lpoAmount: '15000', advanceAmount: '10000' })).status).toBe(200);
  expect(alert('Budget allocated')).toMatchObject({ recipient: 'omar.zain', recipientRole: 'Main Manager', priority: 'Normal' });
  actor('omar', 'Management', 'Manager');
  expect((await action('releaseAllocation')).status).toBe(200);
  expect(alert('Budget released by the Main Manager')).toMatchObject({ recipient: 'asma', recipientRole: 'Finance Operations' });
  actor('coordinator', 'Events');
  expect((await action('request', { operationId: advanceId, purpose: 'Event supplies', amount: '3000' })).status).toBe(200);
  expect(alert('Advance requested')).toMatchObject({ recipient: 'asma', recipientRole: 'Finance Manager' });
  actor('finance', 'Finance');
  expect((await action('verify')).status).toBe(403);
  actor('asma', 'Finance', 'Manager');
  expect((await action('verify')).status).toBe(200);
  expect(alert('Advance verified by Finance')).toMatchObject({ recipient: 'omar.zain', recipientRole: 'Main Manager' });
});

it('refuses a silent rejection and sends the reason back to the requester', async () => {
  const alert = (title: string) => queryAll(state.db!, 'event_notifications').find(row => row.title === title);
  actor('asma', 'Finance', 'Manager');
  expect((await action('allocate', { budgetId: 'annual', amount: '25000', lpoAmount: '15000', advanceAmount: '10000' })).status).toBe(200);
  actor('omar', 'Management', 'Manager');
  expect((await action('releaseAllocation')).status).toBe(200);
  actor('coordinator', 'Events');
  expect((await action('request', { operationId: advanceId, purpose: 'Event supplies', amount: '3000' })).status).toBe(200);
  actor('asma', 'Finance', 'Manager');
  expect((await action('verify')).status).toBe(200);
  expect((await action('rejectAdvance')).status).toBe(400);
  expect(queryAll(state.db!, 'event_finance_advances').find(row => row.id === advanceId)?.status).toBe('Verified');
  expect((await action('rejectAdvance', { reason: 'The supplier invoice is not raised yet' })).status).toBe(200);
  expect(queryAll(state.db!, 'event_finance_advances').find(row => row.id === advanceId)).toMatchObject({
    status: 'Rejected', reason: 'The supplier invoice is not raised yet', decisionBy: 'asma',
  });
  expect(alert('Advance rejected')).toMatchObject({ recipient: 'coordinator', recipientRole: 'Event Coordinator', priority: 'High' });
  expect(String(alert('Advance rejected')!.message)).toContain('Reason: The supplier invoice is not raised yet');
  const logged = queryAll(state.db!, 'event_audit_log').find(row => row.action === 'rejectAdvance');
  expect(JSON.parse(String(logged!.details)).reason).toBe('The supplier invoice is not raised yet');
  actor('finance', 'Finance');
  const view = await (await GET(new NextRequest(path + '?eventId=event-1'))).json();
  expect(view.eventAdvances[0]).toMatchObject({ status: 'Rejected', reason: 'The supplier invoice is not raised yet' });
});

it('records why a bill was rejected and returns it to the requester', async () => {
  const alert = (title: string) => queryAll(state.db!, 'event_notifications').find(row => row.title === title);
  const receipt = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.7 test').toString('base64');
  actor('asma', 'Finance', 'Manager');
  expect((await action('allocate', { budgetId: 'annual', amount: '25000', lpoAmount: '15000', advanceAmount: '10000' })).status).toBe(200);
  actor('omar', 'Management', 'Manager');
  expect((await action('releaseAllocation')).status).toBe(200);
  actor('coordinator', 'Events');
  expect((await action('request', { operationId: advanceId, purpose: 'Site water', amount: '2000' })).status).toBe(200);
  actor('asma', 'Finance', 'Manager');
  expect((await action('verify')).status).toBe(200);
  actor('omar', 'Management', 'Manager');
  expect((await action('approve')).status).toBe(200);
  actor('finance', 'Finance');
  expect((await action('issue', { cashAccount: 'cash', advanceAccount: 'adv' })).status).toBe(200);
  expect((await action('submitBill', {
    operationId: billId, amount: '600', description: 'Water', fileName: 'water.pdf', fileData: receipt, invoiceNo: 'INV-R-1',
  })).status).toBe(200);
  expect((await action('rejectBill', { billId })).status).toBe(400);
  expect((await action('rejectBill', { billId, reason: 'The receipt is illegible' })).status).toBe(200);
  expect(queryAll(state.db!, 'event_finance_bills').find(row => row.id === billId))
    .toMatchObject({ status: 'Rejected', reason: 'The receipt is illegible' });
  expect(alert('Bill rejected')).toMatchObject({ recipient: 'coordinator', recipientRole: 'Event Coordinator', priority: 'High' });
});

it('moves an LPO commitment to actual spending and offsets a parent budget charge once', async () => {
  const db = state.db!;
  db.run("UPDATE lpos SET data = '{\"requestId\":\"purchase\"}' WHERE id='stage'");
  db.run("UPDATE finance_budgets SET remaining=90000");
  db.run("INSERT INTO finance_purchase_postings VALUES ('p','purchase','annual',10000,NULL,NULL)");
  expect((await action('allocate', { budgetId: 'annual', amount: '25000', lpoAmount: '10000', advanceAmount: '0' })).status).toBe(403);
  actor('asma', 'Finance', 'Manager');
  expect((await action('allocate', { budgetId: 'annual', amount: '25000', lpoAmount: '10000', advanceAmount: '0' })).status).toBe(200);
  actor('omar', 'Management', 'Manager');
  expect((await action('releaseAllocation')).status).toBe(200);
  actor('finance', 'Finance');
  expect((await action('linkLpo', { lpoKey: 'lpo-1' })).status).toBe(200);
  expect(eventBudgetHold(db, 'annual')).toBe(15000);
  expect(await totals()).toMatchObject({ actual: 0, committed: 10000, available: 15000 });
  db.run("INSERT INTO supplier_invoices VALUES ('inv',NULL,'INV-1',NULL,'Paid',10000)");
  db.run("UPDATE finance_purchase_postings SET actualInvoiceId='inv',actualAmount=10000");
  upsert(db, 'event_expenses', { id: 'legacy-exp', eventId: 'event-1', invoiceRef: 'INV-1', paidAmount: 10000, paymentStatus: 'Paid' });
  expect(eventBudgetHold(db, 'annual')).toBe(15000);
  expect(await totals()).toMatchObject({ actual: 10000, committed: 0, available: 15000 });
});

it('converts an approved request once and exposes the same finance totals through its request detail', async () => {
  const db = state.db!;
  upsert(db, 'event_requests', { id: 'new-request', title: 'New event', status: 'Approved', decision: 'Approved' });
  actor('events-manager', 'Events', 'Event Manager');
  const convert = (id: string) => eventAction(new NextRequest('http://localhost/api/events?action=convert-request', {
    method: 'POST', body: JSON.stringify({ id: 'new-request', event: { id } }),
  }));
  expect((await convert('new-event')).status).toBe(200);
  expect((await convert('new-event')).status).toBe(200);
  expect((await convert('duplicate')).status).toBe(409);
  actor('finance', 'Finance');
  expect((await action('allocate', { eventId: 'new-event', budgetId: 'annual', amount: '25000', lpoAmount: '20000', advanceAmount: '5000' })).status).toBe(403);
  actor('asma', 'Finance', 'Manager');
  expect((await action('allocate', { eventId: 'new-event', budgetId: 'annual', amount: '25000', lpoAmount: '20000', advanceAmount: '5000' })).status).toBe(200);
  expect(await totals('requestId=new-request')).toMatchObject({ budget: 25000, available: 25000 });
});


/* Marketing signs the event and hands it to Finance; the General Manager's
   release is the step that follows. Finance must be able to prepare the budget
   at that moment - the screen used to keep its button disabled until the whole
   chain was already finished. */
it('lets Finance prepare the budget as soon as Marketing hands the event on', async () => {
  upsert(state.db!, 'events', {
    id: 'event-1', title: 'Adventure Connect', eventManager: 'coordinator',
    status: 'Submitted for Approval', approvalStatus: 'Pending Review', approvalStage: 'Finance Review',
  });
  actor('asma', 'Finance', 'Manager');
  expect((await action('allocate', { budgetId: 'annual', amount: '25000', lpoAmount: '15000', advanceAmount: '10000' })).status).toBe(200);
  const view = await (await GET(new NextRequest(path + '?eventId=event-1'))).json();
  expect(view.approved).toBe(true);
  expect(view.allocation).toMatchObject({ status: 'Pending', amount: 2500000 });

  // Nobody has signed this one off yet, so the same step is refused.
  state.db!.run("DELETE FROM event_requests; UPDATE events SET approvalStatus='Not Submitted', approvalStage=''");
  expect((await action('allocate', { budgetId: 'annual', amount: '25000' })).status).toBe(409);
  const refused = await (await GET(new NextRequest(path + '?eventId=event-1'))).json();
  expect(refused.approved).toBe(false);
});

/*
 * Technical administration is not authority over public money. An
 * administrator may still see the figures, and may still stand in for the
 * Marketing seat on the event itself, but committing, disbursing, verifying
 * and closing belong to the Finance department.
 */
it('refuses every financial action to an administrator who is not Finance', async () => {
  actor('root', 'Management', 'Super Admin');
  expect((await action('allocate', { budgetId: 'annual', amount: '25000', lpoAmount: '0', advanceAmount: '0' })).status).toBe(403);
  expect((await action('linkLpo', { lpoKey: 'lpo-1' })).status).toBe(403);
  expect((await action('attachLpo', { prId: randomUUID(), lpoKey: 'lpo-1' })).status).toBe(403);
  expect((await action('submitBill', { operationId: randomUUID(), lpoKey: 'lpo-1', invoiceNo: 'ADM-1',
    amount: '100', description: 'x', fileName: 'x.pdf',
    fileData: 'data:application/pdf;base64,' + Buffer.from('%PDF-1.7 x').toString('base64') })).status).toBe(403);
  console.log('DEBUG', 'allocate', (await action('allocate', { budgetId: 'annual', amount: '25000' })).status,
    'link', (await action('linkLpo', { lpoKey: 'lpo-1' })).status,
    'attach', (await action('attachLpo', { prId: randomUUID(), lpoKey: 'lpo-1' })).status,
    'bill', (await action('submitBill', { operationId: randomUUID(), lpoKey: 'lpo-1', invoiceNo: 'ADM-9',
      amount: '100', description: 'x', fileName: 'x.pdf', fileData: 'data:application/pdf;base64,' + Buffer.from('%PDF-1.7 x').toString('base64') })).status,
    'verify', (await action('verifyBill', { billId: randomUUID() })).status,
    'close', (await action('closeEvent')).status);

  /* Closure has no allocation to refuse against, so the gate is the first
     thing the request meets. */
  expect((await action('closeEvent')).status).toBe(403);

  // Reading the portfolio is still theirs - seeing is not signing.
  const view = await (await GET(new NextRequest(path + '?eventId=event-1'))).json();
  expect(view.finance).toBe(true);
});

/*
 * The emergency exception: a real deadline may not wait for Marketing, but it
 * may not be taken quietly either - only the Finance Manager may use it, it
 * must say why, the reason is kept, and the Main Manager is told.
 */
it('allows an emergency allocation only with a stated reason from the Finance Manager', async () => {
  state.db!.run("DELETE FROM event_requests; UPDATE events SET approvalStatus='Not Submitted', approvalStage='', status='Draft'");
  actor('finance', 'Finance');
  expect((await action('allocate', { budgetId: 'annual', amount: '25000', lpoAmount: '0', advanceAmount: '0' })).status).toBe(403);
  expect((await action('allocate', { budgetId: 'annual', amount: '25000', lpoAmount: '0', advanceAmount: '0',
    exceptionReason: 'Permit issued this morning' })).status).toBe(403);
  actor('asma', 'Finance', 'Manager');
  expect((await action('allocate', { budgetId: 'annual', amount: '25000', lpoAmount: '15000', advanceAmount: '10000',
    exceptionReason: 'Permit issued this morning; the event is in nine days' })).status).toBe(200);
  const revision = queryAll(state.db!, 'event_finance_allocation_versions')[0];
  expect(String(revision.reason)).toContain('Permit issued this morning');
  expect(String(queryAll(state.db!, 'event_finance_allocations')[0].remarks)).toContain('EMERGENCY');
  const alert = queryAll(state.db!, 'event_notifications').find(row => String(row.title).startsWith('Emergency budget'));
  expect(String(alert?.recipient)).toBeTruthy();
  expect(alert).toMatchObject({ recipientRole: 'Main Manager', priority: 'High' });
  /* The exception prepares the budget; it does not release the money. */
  actor('coordinator', 'Events');
  expect((await action('request', { operationId: randomUUID(), amount: '500', purpose: 'Tea' })).status).toBe(409);
});
