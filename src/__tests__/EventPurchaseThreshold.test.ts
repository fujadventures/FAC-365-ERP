import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/finance/event-finance/route';
import { ensureEventsSchema, queryAll, upsert } from '@/lib/db';
import { DEFAULT_LPO_THRESHOLD, isSupplierTrn, lpoThresholdAED, requiresLpo, vatWithin } from '@/lib/event-purchase-policy';

/*
 * The company's rule, from the Event Management requirements: a purchase above
 * the LPO threshold is committed through an LPO, and it must not be cut into
 * advance-sized pieces to get under it. The threshold is a setting, so the
 * screen and this endpoint read the same number.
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
const actor = (username: string, dept: string, role = 'Employee') => Object.assign(state, { username, dept, role });
const advance = (amount: string, extra: Record<string, unknown> = {}) =>
  POST(new NextRequest(path, { method: 'POST', body: JSON.stringify({
    eventId: 'event-1', action: 'request', operationId: randomUUID(), amount, purpose: 'Site costs', ...extra,
  }) }));
const lpo = (amount: string, extra: Record<string, unknown> = {}) =>
  POST(new NextRequest(path, { method: 'POST', body: JSON.stringify({
    eventId: 'event-1', action: 'requestLpo', amount, description: 'Stage hire', ...extra,
  }) }));

async function error(res: Response): Promise<string> {
  return String((await res.json() as { error?: string }).error || '');
}

beforeEach(async () => {
  const SQL = await initSqlJs();
  const db = state.db = new SQL.Database();
  actor('coordinator', 'Events');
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
    INSERT INTO ledgers VALUES ('cash','1000','Cash and Bank','Asset',1,'AED');
  `);
  upsert(db, 'events', { id: 'event-1', title: 'Desert Safari Gala', eventManager: 'coordinator',
    approvalStatus: 'Approved', approvalStage: 'Finance Review', status: 'Submitted for Approval' });
  actor('asma', 'Finance', 'Manager');
  expect((await POST(new NextRequest(path, { method: 'POST', body: JSON.stringify({
    eventId: 'event-1', action: 'allocate', budgetId: 'annual', amount: '25000', lpoAmount: '15000', advanceAmount: '10000',
  }) }))).status).toBe(200);
  actor('omar', 'Management', 'Manager');
  expect((await POST(new NextRequest(path, { method: 'POST', body: JSON.stringify({ eventId: 'event-1', action: 'releaseAllocation' }) }))).status).toBe(200);
  actor('coordinator', 'Events');
});
afterEach(() => state.db?.close());

it('applies the documented default and reads the configured one', () => {
  expect(DEFAULT_LPO_THRESHOLD).toBe(1000);
  expect(lpoThresholdAED('2500')).toBe(2500);
  expect(lpoThresholdAED('nonsense')).toBe(1000);
  expect(requiresLpo(1000, 1000)).toBe(false);
  expect(requiresLpo(1000.01, 1000)).toBe(true);
  expect(vatWithin(1000, 100)).toBe(true);
  expect(vatWithin(1000, 1200)).toBe(false);
  expect(isSupplierTrn('123456789012345')).toBe(true);
  expect(isSupplierTrn('12345')).toBe(false);
});

it('refuses a cash advance above the threshold and names the LPO route', async () => {
  const res = await advance('1500');
  expect(res.status).toBe(409);
  expect(await error(res)).toMatch(/must be committed through an LPO/i);
  expect(queryAll(state.db!, 'event_finance_advances')).toEqual([]);
});

it('judges the threshold on the total including VAT', async () => {
  /* The total is what the threshold reads; the tax is a part of it. */
  expect((await advance('1100', { vat: '200' })).status).toBe(409);
  expect((await advance('900', { vat: '100' })).status).toBe(200);
  expect((await advance('900', { vat: '1000' })).status).toBe(400);
  const row = queryAll(state.db!, 'event_finance_advances')[0];
  expect(row).toMatchObject({ amount: 90000, vat: 100, status: 'Requested' });
});

it('refuses to split a purchase across several advances in the same week', async () => {
  expect((await advance('600', { category: 'Transport' })).status).toBe(200);
  const second = await advance('600', { category: 'Transport' });
  expect(second.status).toBe(409);
  expect(await error(second)).toMatch(/split a purchase of AED 1,200.00/i);
  expect(queryAll(state.db!, 'event_finance_advances')).toHaveLength(1);
});

it('does not treat another person, another category or an older request as a split', async () => {
  expect((await advance('600', { category: 'Transport' })).status).toBe(200);
  /* Somebody else's advance is not this person's split. */
  state.db!.run("UPDATE event_finance_advances SET requester = 'another'");
  expect((await advance('600', { category: 'Transport' })).status).toBe(200);
  /* A different purchase in the same week is not the same purchase. */
  state.db!.run("UPDATE event_finance_advances SET requester = 'coordinator', category = 'Meals'");
  expect((await advance('600', { category: 'Transport' })).status).toBe(200);
  /* And a request from a month ago is not part of this one. */
  state.db!.run("UPDATE event_finance_advances SET category = 'Transport', date = date('now','-30 days')");
  expect((await advance('600', { category: 'Transport' })).status).toBe(200);
});

it('follows the threshold an administrator configures', async () => {
  upsert(state.db!, 'event_settings', { id: 'lpo-threshold', key: 'lpo_threshold', value: '2000', updatedBy: 'admin', updatedDate: '2026-11-15' });
  expect((await advance('1500')).status).toBe(200);
  const view = await (await GET(new NextRequest(path + '?eventId=event-1'))).json();
  expect(view.lpoThreshold).toBe(2000);
});

it('routes a purchase above the threshold through the LPO request instead', async () => {
  expect((await advance('4000')).status).toBe(409);
  expect((await lpo('4000', { vat: '500', supplier: 'Fujairah Stage Trading', category: 'Production' })).status).toBe(200);
  expect((await lpo('', { quantity: '20', unitPrice: '150', supplier: 'Catering Ltd' })).status).toBe(200);
  expect((await lpo('4000', { quantity: '20', unitPrice: '150' })).status).toBe(400);
  const bySupplier = (name: string) => queryAll(state.db!, 'event_purchase_requests')
    .find(row => row.supplier === name);
  /* The commitment is the gross figure, with the quantity detail Finance needs
     to raise the LPO without asking again. */
  expect(bySupplier('Fujairah Stage Trading')).toMatchObject({
    status: 'Submitted', estimatedCost: 4000, vat: 500,
  });
  expect(bySupplier('Catering Ltd')).toMatchObject({ estimatedCost: 3000, quantity: 20, unitPrice: 150 });
});

it('leaves genuinely small advances alone', async () => {
  /* Several small advances that never reach the threshold between them are
     simply small advances - the rule is about dodging the threshold, not about
     counting requests. */
  expect((await advance('300', { category: 'Transport' })).status).toBe(200);
  expect((await advance('300', { category: 'Transport' })).status).toBe(200);
  expect((await advance('300', { category: 'Transport' })).status).toBe(200);
  expect(queryAll(state.db!, 'event_finance_advances')).toHaveLength(3);
  expect((await advance('300', { category: 'Transport' })).status).toBe(409);
});

/* The quotation the event team worked from belongs to the request, so Finance
   prices it without asking for it again by email. */
it('carries the supporting quotation with the request', async () => {
  const pdf = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.7 stage quotation').toString('base64');
  expect((await lpo('4000', { supplier: 'Fujairah Stage Trading', fileName: 'quotation.pdf', fileData: pdf })).status).toBe(200);
  const request = queryAll(state.db!, 'event_purchase_requests')[0];
  expect(String(request.attachments)).toContain('quotation.pdf');
  const view = await (await GET(new NextRequest(path + '?eventId=event-1'))).json();
  expect(view.lpoRequests[0]).toMatchObject({ quotation: ['quotation.pdf'] });

  const file = await GET(new NextRequest(path + '?eventId=event-1&quotation=' + String(request.id)));
  expect(file.status).toBe(200);
  expect(file.headers.get('content-type')).toBe('application/pdf');
  expect(file.headers.get('content-disposition')).toContain('attachment; filename="quotation.pdf"');
  expect(Buffer.from(await file.arrayBuffer()).toString()).toContain('%PDF-1.7');

  /* Somebody outside the event and Finance cannot read it. */
  actor('halima', 'HR');
  expect((await GET(new NextRequest(path + '?eventId=event-1&quotation=' + String(request.id)))).status).toBe(403);
});

it('refuses a file that is not the document it claims to be', async () => {
  const fake = 'data:application/pdf;base64,' + Buffer.from('not a pdf at all').toString('base64');
  expect((await lpo('1200', { fileName: 'fake.pdf', fileData: fake })).status).toBe(400);
  expect(queryAll(state.db!, 'event_purchase_requests')).toEqual([]);
});

/* A purchase does not come with one piece of paper. */
it('carries every document filed with a purchase request', async () => {
  const pdf = (marker: string) => 'data:application/pdf;base64,' + Buffer.from('%PDF-1.7 ' + marker).toString('base64');
  const attachments = [
    { name: 'quotation.pdf', type: 'application/pdf', data: pdf('quotation') },
    { name: 'comparison.pdf', type: 'application/pdf', data: pdf('comparison') },
    { name: 'delivery-note.pdf', type: 'application/pdf', data: pdf('delivery') },
  ];
  expect((await lpo('4000', { supplier: 'Fujairah Stage Trading', attachments })).status).toBe(200);
  const request = queryAll(state.db!, 'event_purchase_requests')[0];
  expect(JSON.parse(String(request.attachments)).map((file: { name: string }) => file.name))
    .toEqual(['quotation.pdf', 'comparison.pdf', 'delivery-note.pdf']);

  const view = await (await GET(new NextRequest(path + '?eventId=event-1'))).json();
  expect(view.lpoRequests[0].quotation).toEqual(['quotation.pdf', 'comparison.pdf', 'delivery-note.pdf']);

  const second = await GET(new NextRequest(`${path}?eventId=event-1&quotation=${String(request.id)}&part=1`));
  expect(second.status).toBe(200);
  expect(second.headers.get('content-disposition')).toContain('comparison.pdf');
  expect(Buffer.from(await second.arrayBuffer()).toString()).toContain('%PDF-1.7 comparison');

  /* More than five documents is refused, and nothing is half-saved. */
  const before = queryAll(state.db!, 'event_purchase_requests').length;
  const tooMany = await lpo('4000', { description: 'Too many papers', amount: '4000',
    attachments: Array.from({ length: 6 }, (_, index) => ({ ...attachments[0], name: `page-${index}.pdf` })) });
  expect(tooMany.status).toBe(400);
  expect(queryAll(state.db!, 'event_purchase_requests')).toHaveLength(before);
});
