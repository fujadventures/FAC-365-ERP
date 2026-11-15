import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/finance/event-finance/route';
import { POST as sweep } from '@/app/api/finance/event-finance/sweep/route';
import { ensureEventsSchema, queryAll, upsert } from '@/lib/db';

/*
 * Cash handed out for an event is borrowed money: it needs a date by which the
 * receipts and any leftover cash come back. Without that date nothing is ever
 * late, and an advance that is never settled is an expense nobody approved.
 * These tests also cover the two alerts that time produces, because nothing in
 * the ERP runs on a clock of its own.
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
const advanceId = '20000000-0000-0000-0000-000000000001';
const actor = (username: string, dept: string, role = 'Employee') => Object.assign(state, { username, dept, role });
const action = (name: string, values: Record<string, unknown> = {}) => POST(new NextRequest(path, {
  method: 'POST', body: JSON.stringify({ eventId: 'event-1', action: name, advanceId, ...values }),
}));
const detail = async () => (await (await GET(new NextRequest(path + '?eventId=event-1'))).json());
const dayOffset = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

beforeEach(async () => {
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
    CREATE TABLE journal_entries (id TEXT PRIMARY KEY, entryNo TEXT, date TEXT, reference TEXT, description TEXT, lines TEXT, status TEXT, reversalOf TEXT, createdBy TEXT, createdAt TEXT, postedAt TEXT, totalDebit REAL, totalCredit REAL);
    CREATE TABLE erp_users (username TEXT PRIMARY KEY, name TEXT, role TEXT, dept TEXT, status TEXT);
    INSERT INTO finance_budgets VALUES ('annual','Events','2026',100000,0,100000,'Active');
    INSERT INTO ledgers VALUES ('cash','1000','Cash and Bank','Asset',1,'AED'), ('adv','1320','Staff Advances','Asset',1,'AED');
    INSERT INTO lpos VALUES ('stage','LPO-1','Stage Ltd',10000,'Issued','{}','Pending');
    INSERT INTO erp_users VALUES ('coordinator','Coordinator','Employee','Events','Active');
    INSERT INTO erp_users VALUES ('finance','Finance Officer','Employee','Finance','Active');
    INSERT INTO erp_users VALUES ('asma','Asma Ali','Manager','Finance','Active');
    INSERT INTO erp_users VALUES ('omar','Omar','Manager','Management','Active');
  `);
  upsert(db, 'events', { id: 'event-1', title: 'Desert Safari Gala', eventManager: 'coordinator',
    approvalStatus: 'Approved', approvalStage: 'Finance Review', status: 'Submitted for Approval' });
  // The threshold is lifted here: these tests are about dates, not about limits.
  upsert(db, 'event_settings', { id: 'lpo-threshold', key: 'lpo_threshold', value: '50000', updatedBy: 'finance', updatedDate: '2026-11-15' });
  actor('asma', 'Finance', 'Manager');
  expect((await action('allocate', { budgetId: 'annual', amount: '15000', lpoAmount: '10000', advanceAmount: '5000' })).status).toBe(200);
  actor('omar', 'Management', 'Manager');
  expect((await action('releaseAllocation')).status).toBe(200);
  actor('coordinator', 'Events');
});
afterEach(() => state.db?.close());

/** Requested → verified → approved → issued, the way Finance actually moves it. */
async function issueCash(amount: string, settlementDue: string) {
  expect((await action('request', { operationId: advanceId, amount, purpose: 'Local transport', settlementDue })).status).toBe(200);
  actor('asma', 'Finance', 'Manager');
  expect((await action('verify')).status).toBe(200);
  actor('omar', 'Management', 'Manager');
  expect((await action('approve')).status).toBe(200);
  actor('finance', 'Finance');
  expect((await action('issue', { cashAccount: 'cash', advanceAccount: 'adv' })).status).toBe(200);
}

it('refuses a settlement date that has already gone by', async () => {
  const res = await action('request', { operationId: randomUUID(), amount: '500', purpose: 'Tea and water', settlementDue: dayOffset(-3) });
  expect(res.status).toBe(400);
  expect((await detail()).eventAdvances).toEqual([]);
});

it('keeps the deadline and tells the officer the cash is ready to collect', async () => {
  await issueCash('900', dayOffset(14));
  const view = await detail();
  expect(view.eventAdvances[0]).toMatchObject({ status: 'Issued', settlementDue: dayOffset(14), overdue: false });
  const alert = queryAll(state.db!, 'event_notifications').find(row => String(row.title) === 'Cash ready for collection');
  expect(alert).toMatchObject({ recipient: 'coordinator', recipientRole: 'Event Coordinator' });
  expect(String(alert?.message)).toContain('Settle it by');
});

it('marks an unsettled advance overdue and blocks the closure on it', async () => {
  await issueCash('900', dayOffset(1));
  state.db!.run('UPDATE event_finance_advances SET settlementDue = ?', [dayOffset(-1)]);
  const view = await detail();
  expect(view.eventAdvances[0].overdue).toBe(true);
  expect(view.settlement.overdueAdvances).toBe(1);
  expect(view.settlement.blockers.join(' ')).toMatch(/past their settlement deadline/i);
});

it('raises the overdue alert once, to the officer and to Finance', async () => {
  await issueCash('900', dayOffset(1));
  state.db!.run('UPDATE event_finance_advances SET settlementDue = ?', [dayOffset(-1)]);
  actor('finance', 'Finance');
  const first = await sweep(new NextRequest(path + '/sweep', { method: 'POST', body: '{}' }));
  expect(first.status).toBe(200);
  expect((await first.json()).overdueAlerts).toBe(1);
  const alerts = queryAll(state.db!, 'event_notifications').filter(row => String(row.title) === 'Cash advance overdue');
  expect(alerts.map(row => row.recipient).sort()).toEqual(['asma', 'coordinator']);
  const again = await sweep(new NextRequest(path + '/sweep', { method: 'POST', body: '{}' }));
  expect((await again.json()).overdueAlerts).toBe(0);
  expect(queryAll(state.db!, 'event_notifications').filter(row => String(row.title) === 'Cash advance overdue')).toHaveLength(2);
});

it('warns Finance before an event bucket runs out', async () => {
  /* Commit the whole LPO allocation, then let the sweep notice it. */
  actor('finance', 'Finance');
  expect((await action('linkLpo', { lpoKey: 'lpo-1' })).status).toBe(200);
  const before = await detail();
  expect(before.totals.lpo.consumed / before.totals.lpo.allocated).toBeGreaterThanOrEqual(0.9);
  /* Opening the event as Finance already ran today's sweep - which is the
     point - so the alert exists before the endpoint is ever called. */
  const raisedByTheRead = queryAll(state.db!, 'event_notifications')
    .filter(row => String(row.title).includes('nearly exhausted'));
  expect(raisedByTheRead).toHaveLength(1);
  expect(raisedByTheRead[0]).toMatchObject({ recipient: 'asma', recipientRole: 'Finance Manager' });

  /* Running the sweep again raises nothing, even with the day's marker cleared,
     because the week's warning has already been given. */
  state.db!.run("DELETE FROM event_settings WHERE key = 'alert_sweep_date'");
  const res = await sweep(new NextRequest(path + '/sweep', { method: 'POST', body: '{}' }));
  expect(res.status).toBe(200);
  expect((await res.json()).budgetAlerts).toBe(0);
  expect(queryAll(state.db!, 'event_notifications')
    .filter(row => String(row.title).includes('nearly exhausted'))).toHaveLength(1);

  /* And when the warning is no longer on record, the next sweep gives it again. */
  state.db!.run("DELETE FROM event_notifications WHERE title LIKE '%nearly exhausted%'");
  const again = await sweep(new NextRequest(path + '/sweep', { method: 'POST', body: '{}' }));
  expect((await again.json()).budgetAlerts).toBe(1);
});

it('refuses the sweep to anyone outside Finance', async () => {
  actor('coordinator', 'Events');
  expect((await sweep(new NextRequest(path + '/sweep', { method: 'POST', body: '{}' }))).status).toBe(403);
});

/*
 * A commitment is not an expense and an expense is not a payment. The deck
 * keeps them apart: supplier payments come from Accounts Payable, cash handed
 * out is the advance net of what came back, and utilisation is measured
 * against the approved budget.
 */
it('reports payments, utilisation and variance from the same records', async () => {
  await issueCash('900', dayOffset(14));
  let view = await detail();
  expect(view.settlement).toMatchObject({ supplierPayments: 0, cashDisbursed: 900, paymentsMade: 900 });
  expect(view.settlement.variance).toBe(15000);

  /* Returning part of the cash reduces what has actually been paid out. */
  actor('finance', 'Finance');
  expect((await action('returnCash', { operationId: randomUUID(), amount: '400' })).status).toBe(200);
  view = await detail();
  expect(view.settlement).toMatchObject({ cashDisbursed: 500, paymentsMade: 500 });

  /* The budget is 15,000: nothing spent yet means 0% used, full variance. */
  expect(view.settlement.utilisation).toBe(0);
  expect(view.totals.budget).toBe(15000);
});

/* The procedure's names for the life of an advance; the stored status stays. */
it('names each stage of a cash advance the way the procedure does', async () => {
  const { advanceStageName } = await import('@/components/modules/events/shared');
  expect(advanceStageName({ status: 'Requested' })).toBe('Pending Finance Review');
  expect(advanceStageName({ status: 'Verified' })).toBe('Pending Additional Approval');
  expect(advanceStageName({ status: 'Approved' })).toBe('Ready for Collection');
  expect(advanceStageName({ status: 'Issued', approved: 0, outstanding: 900 })).toBe('Disbursed');
  expect(advanceStageName({ status: 'Issued', approved: 750, outstanding: 150 })).toBe('Partially settled');
  expect(advanceStageName({ status: 'Issued', approved: 900, outstanding: 0 })).toBe('Pending settlement verification');
  expect(advanceStageName({ status: 'Issued', approved: 900, outstanding: 0, overdue: true })).toBe('Overdue');
  expect(advanceStageName({ status: 'Settled' })).toBe('Settled');
});
