import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/services/pages/route';
import { GET as VERIFY } from '@/app/api/services/verify/route';
import { POST } from '@/app/api/services/[area]/route';
import { POST as DESTINATION } from '@/app/api/destination/[area]/route';
import { POST as MARKETING } from '@/app/api/marketing/[area]/route';
import { settleFines } from '@/lib/destination-fines';
import { ensureDestinationSchema, ensureMarketingSchema, ensureServicesSchema, ensureTrainingSchema, queryAll } from '@/lib/db';
import { records, saveRow, tableRows } from '@/lib/marketing-server';
import { dailyReminders } from '@/lib/services-jobs';
import { compliance, guideStage, inspectionStage, invoiceStage, needsReview, noticeStage, permitStage, requestStage, riskReasons, serviceStage, withVat, type Rec } from '@/lib/services-rules';
import { accountList } from '@/lib/exploration-server';
import { saveSvcRecord, svcRecords } from '@/lib/services-server';
import { BRIDGE_TABLES, SERVICES_READ_ONLY } from '@/lib/table-access';

const state = vi.hoisted(() => ({ db: null as Database | null, username: 'ali', bell: [] as { user: string; title: string }[] }));
const PEOPLE: Record<string, { name: string; role: string; dept: string }> = {
  ali: { name: 'Ali Desk', role: 'Employee', dept: 'Services' }, mona: { name: 'Mona Desk', role: 'Employee', dept: 'Services' }, head: { name: 'Hadi Head', role: 'Manager', dept: 'Services' },
  fin: { name: 'Fin Manager', role: 'Manager', dept: 'Finance' }, omar: { name: 'Omar Main', role: 'Manager', dept: 'Management' }, dest: { name: 'Dina Dest', role: 'Manager', dept: 'Destination' },
  mark: { name: 'Mark Media', role: 'Manager', dept: 'Marketing' }, adm: { name: 'Ada Admin', role: 'Employee', dept: 'Administration' }, it: { name: 'Ian Tech', role: 'Employee', dept: 'IT' },
};
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), getDb: async () => state.db, saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({ username: state.username, user: { username: state.username, ...PEOPLE[state.username] } });
  return { authenticate, authenticateCsrf: authenticate };
});
vi.mock('@/app/api/sync/store', () => ({ bumpDataStamp: vi.fn() }));
vi.mock('@/lib/approval-engine', () => ({ pickApprover: async () => null }));
vi.mock('@/lib/user-auth', () => ({ listResolvedUsernames: async () => Object.keys(PEOPLE), resolveSystemUser: async (username: string) => ({ username, status: 'Active', ...PEOPLE[username] }) }));
vi.mock('@/lib/notification-store', () => ({ addNotification: async (item: { user: string; title: string }) => { state.bell.push(item); } }));

type Body = Record<string, unknown>;
type Route = (req: NextRequest, ctx: { params: Promise<{ area: string }> }) => Promise<Response>;
const db = () => state.db!;
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
const year = today.slice(0, 4);
const inDays = (n: number) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);
const png = JSON.stringify([{ name: 'a.png', data: 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a0000', 'hex').toString('base64') }]);

async function send(area: string, body: Body, route: Route = POST as Route) {
  const response = await route(new NextRequest('http://localhost/api/x/' + area, { method: 'POST', body: JSON.stringify({ operationId: randomUUID(), ...body }) }), { params: Promise.resolve({ area }) });
  return { status: response.status, body: await response.json() as Body };
}
async function ok(who: string, area: string, body: Body, route?: Route): Promise<string> {
  state.username = who;
  const result = await send(area, body, route);
  expect(result.body, `${area} ${body.action}`).toMatchObject({ ok: true });
  return String(result.body.id);
}
async function refused(who: string, area: string, body: Body, status: number, words: RegExp, route?: Route) {
  state.username = who;
  const result = await send(area, body, route);
  expect([result.status, String(result.body.error)]).toEqual([status, expect.stringMatching(words)]);
}
async function load(who: string) { state.username = who; const r = await GET(new NextRequest('http://localhost/api/services/pages')); return { status: r.status, ...await r.json() }; }
async function check(code: unknown) { const r = await VERIFY(new NextRequest('http://localhost/api/services/verify?code=' + code)); return { http: r.status, ...await r.json() } as Rec; }
const get = (table: string, id: string) => tableRows(db(), table).find(row => row.id === id) as Rec;
const rec = (kind: string, id: string) => svcRecords(db(), kind).find(row => row.id === id) as Rec;
const lines = (table: string) => Number(db().exec(`SELECT COUNT(*) FROM ${table}`)[0].values[0][0]);

const PAPERS = 'Trade licence,Insurance,Guide certificates,Safety plan';
const application = (more: Body = {}): Body => ({
  action: 'create', company: 'Gulf Trails', tradeLicense: 'TL-1', contact: 'Sam Contact', mobile: '0501234567', email: 'sam@trails.test', type: 'Tour operator', category: 'A', sites: 'Wadi A', startDate: today, expiryDate: inDays(364), papers: PAPERS, files: png, ...more,
});
/** Finance posts the draft and records the money, the way Receivables does it. */
function post(invoiceId: string) { db().run("UPDATE customer_invoices SET status = 'Posted', invoiceNo = ? WHERE id = ?", ['FAC-INV-' + invoiceId, invoiceId]); }
function receive(invoiceId: string, amount?: number) {
  const total = Number(queryAll(db(), 'customer_invoices').find(row => row.id === invoiceId)!.totalAmount);
  const id = randomUUID();
  db().run('INSERT INTO receipts (id, receiptNo, date, amount, paymentMethod) VALUES (?,?,?,?,?)', [id, 'RCPT-' + id.slice(0, 4), today, amount ?? total, 'Bank transfer']);
  db().run('INSERT INTO receipt_allocations (id, receiptId, invoiceId, amount) VALUES (?,?,?,?)', [randomUUID(), id, invoiceId, amount ?? total]);
  const paid = Number(db().exec('SELECT SUM(amount) FROM receipt_allocations WHERE invoiceId = ?', [invoiceId])[0].values[0][0]);
  db().run('UPDATE customer_invoices SET status = ? WHERE id = ?', [paid >= total ? 'Paid' : 'Partial', invoiceId]);
  settleFines(db(), invoiceId);
}
async function approved(more: Body = {}, fee: Body = { fee: 1000, vat: 'Standard 5%' }) {
  const id = await ok('ali', 'permits', application(more));
  await ok('mona', 'permits', { action: 'check', id, papers: PAPERS });
  await ok('head', 'permits', { action: 'approve', id, ...fee });
  return id;
}
const issued = (more: Body = {}) => approved(more, { fee: 0, vat: 'Outside VAT' });
async function failedCheck(permitId: string) {
  const id = await ok('ali', 'inspections', { action: 'create', permitId, site: 'Wadi A', date: today, inspector: 'Ali Desk', checklist: 'Guided group' });
  const names = ['Permit is shown', 'Guide holds a valid licence', 'Group size is within the permit', 'First aid kit is carried', 'Guests have water and suitable shoes', 'Group stays on the trail'];
  await ok('ali', 'inspections', { action: 'result', id, answers: names.map((item, i) => ({ item, answer: i ? 'OK' : 'Problem' })), note: 'No permit on the bus', followUp: inDays(5), files: png });
  return id;
}
const FINE = { severity: 'Serious', offence: 'Driving in the wadi bed', offender: 'Gulf Trails', idNo: 'TL-1', phone: '050', note: 'Waste left', amount: 500, files: png };
const operator = (more: Body = {}): Body => ({ action: 'create', name: 'Gulf Trails', licenseNo: 'TL-1', contact: 'Sam Contact', email: 'sam@trails.test', licenseExpiry: inDays(200), insuranceExpiry: inDays(200), files: png, ...more });
const guide = (more: Body = {}): Body => ({ action: 'create', name: 'Gina Guide', company: 'Gulf Trails', languages: 'Arabic,English', aidLevel: 'WFA', aidUntil: inDays(100), aidFile: png, idFile: png, photoFile: png, ...more });

beforeEach(async () => {
  const SQL = await initSqlJs();
  state.db = new SQL.Database();
  state.bell = [];
  db().run(`CREATE TABLE admin_audit_logs (id TEXT PRIMARY KEY, action TEXT, actor TEXT, module TEXT, target TEXT, details TEXT, ip TEXT, date TEXT);
    CREATE TABLE erp_users (username TEXT PRIMARY KEY, name TEXT, email TEXT);
    CREATE TABLE erp_settings (key TEXT PRIMARY KEY, value TEXT, updatedAt TEXT, updatedBy TEXT);
    CREATE TABLE employees (id TEXT PRIMARY KEY, name TEXT, dept TEXT, status TEXT, phone TEXT, email TEXT, role TEXT, designation TEXT);
    CREATE TABLE leave_requests (id TEXT PRIMARY KEY, empId TEXT, empName TEXT, status TEXT, startDate TEXT, endDate TEXT);
    CREATE TABLE purchase_requests (id TEXT PRIMARY KEY, item TEXT, dept TEXT, status TEXT, estCost REAL, data TEXT);
    CREATE TABLE supplier_invoices (id TEXT PRIMARY KEY, reference TEXT, status TEXT, totalAmount REAL);
    CREATE TABLE finance_budgets (id TEXT PRIMARY KEY, dept TEXT, fiscalYear TEXT, allocated REAL, status TEXT, data TEXT);
    CREATE TABLE customers (id TEXT PRIMARY KEY, code TEXT UNIQUE, name TEXT, nameAr TEXT, email TEXT, phone TEXT, address TEXT, trn TEXT, creditLimit REAL, paymentTerms TEXT, currency TEXT, status TEXT, createdAt TEXT, updatedAt TEXT);
    CREATE TABLE customer_invoices (id TEXT PRIMARY KEY, invoiceNo TEXT UNIQUE, customerId TEXT, date TEXT, dueDate TEXT, currency TEXT, subtotal REAL, vatAmount REAL, totalAmount REAL, status TEXT, reference TEXT, notes TEXT, createdBy TEXT, createdAt TEXT, updatedAt TEXT);
    CREATE TABLE invoice_lines (id TEXT PRIMARY KEY, invoiceId TEXT, description TEXT, quantity REAL, unitPrice REAL, vatRate INTEGER, lineTotal REAL, accountId TEXT);
    CREATE TABLE receipts (id TEXT PRIMARY KEY, receiptNo TEXT, customerId TEXT, date TEXT, amount REAL, paymentMethod TEXT);
    CREATE TABLE receipt_allocations (id TEXT PRIMARY KEY, receiptId TEXT, invoiceId TEXT, amount REAL);
    CREATE TABLE credit_notes (id TEXT PRIMARY KEY, creditNo TEXT UNIQUE, customerId TEXT, invoiceId TEXT, date TEXT, amount REAL, reason TEXT, status TEXT, createdBy TEXT, createdAt TEXT);
    CREATE TABLE admin_letters (id TEXT PRIMARY KEY, refNo TEXT, letterNo TEXT, subject TEXT, recipient TEXT, body TEXT, category TEXT, status TEXT, date TEXT, createdBy TEXT, signature TEXT, notes TEXT, attachments TEXT, comments TEXT, data TEXT);`);
  for (const make of [ensureServicesSchema, ensureDestinationSchema, ensureTrainingSchema, ensureMarketingSchema]) make(db());
});
afterEach(() => { state.db = null; });

describe('rules', () => {
  it('says where a permit stands from its status and its dates', () => {
    const p = { status: 'Issued', startDate: '2026-01-01', expiryDate: '2026-12-31' };
    expect(permitStage(p, '2026-06-01')).toBe('Issued');
    expect(permitStage(p, '2026-11-01')).toBe('Renewal due');
    expect(permitStage(p, '2026-12-31')).toBe('Renewal due');
    expect(permitStage(p, '2027-01-01')).toBe('Expired');
    expect(permitStage(p, '2027-01-05', 7)).not.toBe('Expired');
    expect(permitStage({ ...p, startDate: '2026-12-29' }, '2026-12-30')).toBe('Issued');
    expect(['2026-10-31', '2026-11-01', '2026-12-01', '2026-12-24', '2027-01-01'].map(at => noticeStage(p, at))).toEqual([0, 60, 30, 7, 0]);
  });
  it('pauses a guide by the dates and opens the licence again by itself', () => {
    const g = { status: 'Licensed', aidUntil: '2026-06-30', expiryDate: '2026-12-31' };
    expect(guideStage(g, '2026-06-30')).toBe('Licensed');
    expect(guideStage(g, '2026-07-01')).toBe('Suspended');
    expect(guideStage({ ...g, aidUntil: '2027-06-30' }, '2026-07-01')).toBe('Licensed');
    expect(guideStage({ status: 'Applied' }, '2026-07-01')).toBe('Applied');
  });
  it('never invents a result where nothing is recorded', () => {
    expect(compliance({}, [], [], today)).toBeNull();
    expect(serviceStage([], 5)).toBe('Not measured');
    expect([serviceStage([1, 1, 9], 5), serviceStage([1, 1, 1, 9], 5), serviceStage([5], 5)]).toEqual(['Failing', 'Below standard', 'Meets standard']);
    expect(riskReasons({ stage: 'Issued', inspections: [], violations: [] }, today)).toEqual(['Never checked']);
  });
  it('counts two serious violations of 12 months, without cancelled fines', () => {
    const v = (more: Rec) => ({ severity: 'Serious', date: today, status: 'Open', ...more });
    expect(needsReview([v({}), v({})], today)).toBe(true);
    expect(needsReview([v({}), v({ status: 'Cancelled' })], today)).toBe(false);
    expect(needsReview([v({}), v({ date: inDays(-400) }), v({ severity: 'Minor' })], today)).toBe(false);
  });
  it('reads invoices, letters and follow-ups in the words of the pages', () => {
    expect(['Draft', 'Posted', 'Partial', 'Paid', 'Cancelled'].map(status => invoiceStage({ status, dueDate: inDays(3) }, today))).toEqual(['With Finance', 'Sent', 'Part paid', 'Paid', 'Cancelled']);
    expect(invoiceStage({ status: 'Partial', dueDate: inDays(-1) }, today)).toBe('Overdue');
    expect(requestStage({ status: 'Received' }, { status: 'Pending Manager Approval' }, today)).toBe('Waiting sign-off');
    expect(requestStage({ status: 'Received', due: inDays(-1) }, { status: 'Sent' }, today)).toBe('Answered');
    expect(inspectionStage({ status: 'Failed', followUp: inDays(20) }, today)).toBe('Failed');
    expect(inspectionStage({ status: 'Failed', followUp: inDays(2) }, today)).toBe('Follow-up due');
    expect([withVat(1000, 'Standard 5%'), withVat(1000, 'Exempt')]).toEqual([1050, 1000]);
  });
});

describe('permits', () => {
  it('goes from a missing document to an issued permit, and only after the full payment', async () => {
    const id = await ok('ali', 'permits', application({ papers: 'Trade licence,Insurance' }));
    expect(permitStage(get('permits', id), today)).toBe('Applied');
    await refused('mona', 'permits', { action: 'check', id, papers: 'Trade licence,Insurance' }, 409, /Still missing: Guide certificates, Safety plan/);
    await ok('mona', 'permits', { action: 'return', id, reason: 'Safety plan is missing' });
    expect(get('permits', id).returnReason).toBe('Safety plan is missing');
    await ok('ali', 'permits', application({ action: 'update', id }));
    expect(get('permits', id).returnReason).toBe('');
    await ok('mona', 'permits', { action: 'check', id, papers: PAPERS });
    expect(state.bell.some(b => b.user === 'head' && b.title === 'Permit waiting for you')).toBe(true);
    await refused('mona', 'permits', { action: 'approve', id, fee: 1000, vat: 'Standard 5%' }, 403, /Services Manager/);
    await refused('head', 'permits', { action: 'approve', id, fee: 1000 }, 400, /VAT/);
    await ok('head', 'permits', { action: 'approve', id, fee: 1000, vat: 'Standard 5%' });
    await refused('ali', 'permits', { action: 'issue', id }, 409, /Ask Finance for the invoice first/);
    await ok('ali', 'permits', { action: 'invoice', id });
    await refused('ali', 'permits', { action: 'invoice', id }, 409, /already has an invoice/);
    const invoiceId = String(get('permits', id).invoiceId);
    expect(queryAll(db(), 'customer_invoices').find(row => row.id === invoiceId)).toMatchObject({ status: 'Draft', totalAmount: 1050, vatAmount: 50 });
    await refused('ali', 'permits', { action: 'issue', id }, 409, /not paid yet/);
    post(invoiceId);
    receive(invoiceId, 500);
    await refused('ali', 'permits', { action: 'issue', id }, 409, /Only AED 500 of AED 1,050/);
    receive(invoiceId, 550);
    await ok('ali', 'permits', { action: 'issue', id });
    expect(get('permits', id)).toMatchObject({ status: 'Issued', permitNo: `PMT-${year}-001`, revenue: 1000, paymentDate: today });
    expect(await check(get('permits', id).code)).toMatchObject({ http: 200, holder: 'Gulf Trails', number: `PMT-${year}-001`, status: 'Issued' });
  });
  it('does not let anybody decide their own application', async () => {
    const id = await ok('head', 'permits', application());
    await ok('mona', 'permits', { action: 'check', id, papers: PAPERS });
    await refused('head', 'permits', { action: 'approve', id, fee: 0, vat: 'Exempt' }, 403, /own|yourself|another/i);
    await ok('omar', 'permits', { action: 'approve', id, fee: 0, vat: 'Exempt' });
  });
  it('confirms a decision that is not an approval to the manager who made it', async () => {
    const permit = async () => { const id = await ok('ali', 'permits', application()); await ok('mona', 'permits', { action: 'check', id, papers: PAPERS }); return id; };
    state.username = 'ali';
    const [first, second] = [await permit(), await permit()];
    const person = await ok('ali', 'guides', guide());
    state.username = 'head';
    expect((await send('permits', { action: 'return', id: first, reason: 'One page is missing' })).body).toMatchObject({ ok: true, message: 'Permit returned' });
    expect((await send('permits', { action: 'reject', id: second, reason: 'Site closed' })).body).toMatchObject({ ok: true, message: 'Permit rejected' });
    expect((await send('guides', { action: 'reject', id: person, reason: 'The ID does not match' })).body).toMatchObject({ ok: true, message: 'Guide rejected' });
  });
  it('shows no contact on the public check and only knows real codes', async () => {
    const id = await issued();
    const words = JSON.stringify(await check(get('permits', id).code));
    for (const secret of ['0501234567', 'sam@trails.test', 'Sam Contact', 'TL-1']) expect(words).not.toContain(secret);
    expect((await check('0'.repeat(24))).http).toBe(404);
    expect((await check(id)).http).toBe(404);
  });
  it('says Expired after the last day, and Suspended at once', async () => {
    const id = await issued();
    const { code } = get('permits', id);
    saveRow(db(), 'permits', id, { expiryDate: inDays(-1) });
    expect((await check(code)).status).toBe('Expired');
    saveRow(db(), 'permits', id, { expiryDate: inDays(100) });
    await refused('ali', 'permits', { action: 'suspend', id, reason: 'x' }, 403, /Services Manager/);
    await ok('head', 'permits', { action: 'suspend', id, reason: 'No insurance' });
    expect((await check(code)).status).toBe('Suspended');
    await ok('head', 'permits', { action: 'lift', id, reason: 'Insurance is back' });
    expect((await check(code)).status).toBe('Issued');
  });
  it('writes one notice, renews once and closes the old permit when the new one is issued', async () => {
    const id = await issued();
    await refused('ali', 'permits', { action: 'notice', id }, 409, /does not need/);
    saveRow(db(), 'permits', id, { startDate: inDays(-320), expiryDate: inDays(45) });
    const alerts = dailyReminders(db(), await accountList(), today).filter(a => a.title === 'Send a renewal notice');
    expect(alerts).toHaveLength(1);
    expect(alerts[0].dedupeKey).toContain(':60');
    await ok('ali', 'permits', { action: 'notice', id });
    await ok('ali', 'permits', { action: 'notice', id });
    expect(svcRecords(db(), 'notice')).toHaveLength(1);
    const next = application({ action: 'renew', id, startDate: inDays(46), expiryDate: inDays(410) });
    await refused('ali', 'permits', { ...next, expiryDate: inDays(40), startDate: today }, 400, /after the present one/);
    await refused('ali', 'permits', { ...next, company: 'Somebody Else' }, 400, /same company/);
    const renewal = await ok('ali', 'permits', next);
    await refused('ali', 'permits', next, 409, /already the renewal/);
    await ok('mona', 'permits', { action: 'check', id: renewal, papers: PAPERS });
    await ok('head', 'permits', { action: 'approve', id: renewal, fee: 0, vat: 'Exempt' });
    expect(permitStage(get('permits', id), today)).toBe('Renewed');
    expect(get('permits', renewal)).toMatchObject({ expiryDate: inDays(410), renewalOf: id });
  });
  it('lets the author delete only what nobody checked', async () => {
    const id = await ok('ali', 'permits', application({ action: 'draft', files: '', papers: '' }));
    await refused('mona', 'permits', { action: 'delete', id }, 403, /owner/);
    await ok('ali', 'permits', { action: 'delete', id });
    expect(get('permits', id)).toBeUndefined();
    const kept = await approved();
    await refused('ali', 'permits', { action: 'delete', id: kept }, 409, /stays in the register/);
  });
  it('runs one action once, with one audit line and one history line', async () => {
    const body = { ...application(), operationId: randomUUID() };
    const [audit, history] = [lines('admin_audit_logs'), lines('services_audit_log')];
    await ok('ali', 'permits', body);
    await send('permits', body);
    expect(tableRows(db(), 'permits')).toHaveLength(1);
    expect([lines('admin_audit_logs') - audit, lines('services_audit_log') - history]).toEqual([1, 1]);
  });
});

describe('site checks and fines', () => {
  it('keeps one fine in Destinations, invoices it after it is confirmed and marks it paid once', async () => {
    const permit = await issued();
    const visit = await failedCheck(permit);
    await ok('ali', 'inspections', { action: 'fine', id: visit, ...FINE });
    const [violation] = svcRecords(db(), 'violation');
    const fineId = String(violation.fineId);
    expect(tableRows(db(), 'fines')).toHaveLength(1);
    expect(get('fines', fineId)).toMatchObject({ status: 'Issued', source: 'Services', inspectionRef: visit });
    await refused('ali', 'inspections', { action: 'invoice', id: visit, violationId: violation.id, vat: 'Outside VAT' }, 409, /confirm the fine first/);
    saveRow(db(), 'fines', fineId, { status: 'Confirmed', confirmedAt: today });
    await ok('ali', 'inspections', { action: 'invoice', id: visit, violationId: violation.id, vat: 'Outside VAT' });
    await refused('ali', 'inspections', { action: 'invoice', id: visit, violationId: violation.id, vat: 'Outside VAT' }, 409, /already has an invoice/);
    await refused('dest', 'fines', { action: 'pay', id: fineId, receiptNo: 'R1' }, 409, /Finance collects this fine/, DESTINATION as Route);
    await refused('dest', 'fines', { action: 'cancel', id: fineId, reason: 'x' }, 409, /cancel invoice/, DESTINATION as Route);
    const invoiceId = String(get('fines', fineId).invoiceId);
    post(invoiceId);
    receive(invoiceId);
    expect(get('fines', fineId)).toMatchObject({ status: 'Paid', paidAmount: 500, paymentDate: today });
    expect(settleFines(db())).toBe(0);
    await ok('ali', 'fees', { action: 'refund', id: invoiceId, reason: 'Appeal accepted' });
    await ok('fin', 'fees', { action: 'approve', id: invoiceId, reference: 'BT-9' });
    expect(get('fines', fineId)).toMatchObject({ status: 'Confirmed', paymentStatus: 'Refunded', invoiceId: '' });
    expect(settleFines(db())).toBe(0);
  });
  it('opens one review at the second serious violation and shows the suspension on the certificate', async () => {
    const permit = await issued();
    const visit = await failedCheck(permit);
    await ok('ali', 'inspections', { action: 'fine', id: visit, ...FINE });
    expect(svcRecords(db(), 'review')).toHaveLength(0);
    await ok('ali', 'inspections', { action: 'warning', id: visit, severity: 'Serious', reason: 'No first aid kit' });
    await ok('ali', 'inspections', { action: 'warning', id: visit, severity: 'Serious', reason: 'Too many guests' });
    const reviews = svcRecords(db(), 'review');
    expect(reviews).toHaveLength(1);
    await refused('mona', 'inspections', { action: 'approve', id: reviews[0].id }, 403, /Services Manager/);
    await ok('head', 'inspections', { action: 'approve', id: reviews[0].id });
    expect((await check(get('permits', permit).code)).status).toBe('Suspended');
  });
  it('keeps the offender papers out of the shared records', async () => {
    const visit = await failedCheck(await issued());
    await ok('ali', 'inspections', { action: 'fine', id: visit, ...FINE, idNo: '784-1111-2222222-3', phone: '0559998888' });
    const all = JSON.stringify([tableRows(db(), 'fines'), await load('ali')]);
    expect(all).not.toContain('784-1111-2222222-3');
    expect(all).not.toContain('0559998888');
  });
  it('asks for every answer, a photo and a follow-up day', async () => {
    const permitId = await issued();
    const id = await ok('ali', 'inspections', { action: 'create', permitId, site: 'Wadi A', date: today, inspector: 'Ali Desk', checklist: 'Filming' });
    await refused('ali', 'inspections', { action: 'result', id, answers: [{ item: 'Permit is shown', answer: 'OK' }] }, 400, /every point/);
    await refused('ali', 'inspections', { action: 'warning', id, severity: 'Minor', reason: 'x' }, 409, /failed check/);
    const pending = await ok('ali', 'permits', application({ company: 'New One' }));
    await refused('ali', 'inspections', { action: 'create', permitId: pending, site: 'Wadi A', date: today, inspector: 'Ali Desk', checklist: 'Filming' }, 409, /issued permit/);
  });
});

describe('operators and guides', () => {
  it('refuses a blocked operator everywhere', async () => {
    const id = await ok('ali', 'operators', operator());
    await ok('mona', 'operators', { action: 'check', id });
    const waiting = await ok('ali', 'permits', application());
    const unpaid = await approved();
    await refused('ali', 'operators', { action: 'block', id, reason: 'x' }, 403, /Services Manager/);
    await ok('head', 'operators', { action: 'block', id, reason: 'Unpaid fines' });
    await refused('ali', 'permits', application({ company: ' gulf  trails ' }), 409, /blocked: Unpaid fines/);
    await refused('mona', 'permits', { action: 'check', id: waiting, papers: PAPERS }, 409, /blocked/);
    const person = await ok('ali', 'guides', guide());
    await refused('head', 'guides', { action: 'approve', id: person, expiryDate: inDays(300) }, 409, /blocked/);
    const invoice = await ok('ali', 'permits', { action: 'invoice', id: unpaid }).then(() => String(get('permits', unpaid).invoiceId));
    post(invoice); receive(invoice);
    await refused('ali', 'permits', { action: 'issue', id: unpaid }, 409, /blocked/);
    await ok('head', 'operators', { action: 'unblock', id, reason: 'Paid' });
    await ok('ali', 'permits', { action: 'issue', id: unpaid });
  });
  it('keeps a company once and never deletes one with permits', async () => {
    const id = await ok('ali', 'operators', operator());
    await refused('ali', 'operators', operator({ name: 'GULF TRAILS' }), 409, /already in the register/);
    await ok('ali', 'permits', application());
    await refused('ali', 'operators', { action: 'delete', id }, 409, /has permits/);
    await ok('ali', 'operators', { ...operator({ name: 'Gulf Trails LLC' }), action: 'update', id });
    expect(tableRows(db(), 'permits')[0].operatorId).toBe(id);
  });
  it('stops a guide whose first aid ends and starts again with a new certificate', async () => {
    const id = await ok('ali', 'guides', guide());
    await refused('ali', 'guides', { action: 'approve', id, expiryDate: inDays(300) }, 403, /Services Manager/);
    await ok('head', 'guides', { action: 'approve', id, expiryDate: inDays(300) });
    const { code } = get('service_guides', id);
    expect(await check(code)).toMatchObject({ kind: 'guide', status: 'Licensed' });
    saveRow(db(), 'service_guides', id, { aidUntil: inDays(-1) });
    expect(await check(code)).toMatchObject({ status: 'Suspended', why: expect.stringMatching(/First aid/) });
    expect(dailyReminders(db(), await accountList(), today).some(a => a.title === 'Guide licence paused')).toBe(true);
    await refused('ali', 'guides', { action: 'first-aid', id, aidLevel: 'WFA', aidUntil: inDays(-2), files: png }, 400, /has ended/);
    await ok('ali', 'guides', { action: 'first-aid', id, aidLevel: 'WFR', aidUntil: inDays(400), files: png });
    expect((await check(code)).status).toBe('Licensed');
    await refused('head', 'guides', { action: 'renew', id, expiryDate: inDays(600) }, 409, /0 training hours .* needs 12/);
    await ok('ali', 'guides', { action: 'hours', id, course: 'Rescue', hours: 12, date: today });
    await ok('head', 'guides', { action: 'renew', id, expiryDate: inDays(600) });
    expect(get('service_guides', id).expiryDate).toBe(inDays(600));
  });
});

describe('fees', () => {
  it('tells Finance about a payment without calling the invoice paid, and lets only Finance refund', async () => {
    const id = await approved();
    await ok('ali', 'permits', { action: 'invoice', id });
    const invoiceId = String(get('permits', id).invoiceId);
    const pay = { action: 'payment', id: invoiceId, method: 'Bank transfer', reference: 'BT-1', amount: 1050, date: today };
    await refused('ali', 'fees', pay, 409, /not sent this invoice/);
    post(invoiceId);
    await ok('ali', 'fees', pay);
    expect((await load('ali')).invoices[0].status).toBe('Posted');
    await refused('ali', 'fees', { action: 'refund', id: invoiceId, reason: 'x' }, 409, /Only a paid/);
    receive(invoiceId);
    await ok('ali', 'fees', { action: 'refund', id: invoiceId, reason: 'Trip cancelled' });
    await refused('ali', 'fees', { action: 'approve', id: invoiceId, reference: 'R' }, 403, /Finance/);
    await ok('fin', 'fees', { action: 'approve', id: invoiceId, reference: 'BT-2' });
    expect(queryAll(db(), 'credit_notes')).toHaveLength(1);
    await refused('fin', 'fees', { action: 'approve', id: invoiceId, reference: 'BT-3' }, 409, /No refund/);
    await refused('ali', 'permits', { action: 'issue', id }, 409, /invoice first/);
  });
  it('stops an issued permit when its fee is refunded', async () => {
    const id = await approved();
    await ok('ali', 'permits', { action: 'invoice', id });
    const invoiceId = String(get('permits', id).invoiceId);
    post(invoiceId);
    receive(invoiceId);
    await ok('ali', 'permits', { action: 'issue', id });
    await ok('ali', 'fees', { action: 'refund', id: invoiceId, reason: 'Trip cancelled' });
    await ok('fin', 'fees', { action: 'approve', id: invoiceId, reference: 'BT-9' });
    expect(permitStage(get('permits', id), today)).toBe('Suspended');
    await refused('head', 'permits', { action: 'lift', id, reason: 'x' }, 409, /refunded/);
    await refused('ali', 'permits', { action: 'certificate', id }, 409, /refunded/);
  });
  it('keeps the fee schedule with the manager', async () => {
    const rule = { action: 'rule', type: 'Camping', amount: 300, vat: 'Exempt', documents: 'Camp plan\nInsurance' };
    await refused('ali', 'fees', rule, 403, /Services Manager/);
    await ok('head', 'fees', rule);
    const id = await ok('ali', 'permits', application({ type: 'Camping', papers: 'Insurance' }));
    await refused('ali', 'permits', { action: 'check', id, papers: 'Insurance' }, 409, /Camp plan/);
  });
});

describe('the desk', () => {
  it('answers a government request when Administration sends its letter', async () => {
    const id = await ok('ali', 'government', { action: 'create', entity: 'Police', subject: 'List of guides', incomingNo: 'P-77', due: inDays(5), assignedTo: 'Mona Desk' });
    await ok('mona', 'government', { action: 'letter', id, recipient: 'Captain Noor', message: 'The list is attached.' });
    await refused('mona', 'government', { action: 'letter', id, recipient: 'Captain Noor', message: 'Again' }, 409, /already in Administration/);
    await refused('ali', 'government', { action: 'delete', id }, 409, /reply letter/);
    const letterId = String(get('service_gov_requests', id).letterId);
    expect(db().exec("SELECT COUNT(*) FROM fac_document_numbers WHERE reference LIKE 'FAC-LTR-%'")[0].values[0][0]).toBe(1); // one letter, one number
    const stage = async () => { const r = (await load('ali')).government[0]; return requestStage(r, r.letter, today); };
    expect(await stage()).toBe('In progress');
    db().run("UPDATE admin_letters SET status = 'Pending Manager Approval' WHERE id = ?", [letterId]);
    expect(await stage()).toBe('Waiting sign-off');
    db().run("UPDATE admin_letters SET status = 'Sent' WHERE id = ?", [letterId]);
    expect(await stage()).toBe('Answered');
  });
  it('shows a Marketing complaint once and closes it in both places', async () => {
    const message = await ok('mark', 'inbox', { action: 'create', source: 'Google review', from: 'Guest', message: 'The guide was late', rating: 1 }, MARKETING as Route);
    await ok('mark', 'inbox', { action: 'team', id: message, team: 'Services', note: 'Please check the guide' }, MARKETING as Route);
    expect(tableRows(db(), 'service_complaints')).toHaveLength(0);
    const { feedback } = await load('ali');
    expect(feedback).toHaveLength(1);
    expect(feedback[0]).toMatchObject({ ref: 'CMP-0001', kind: 'Complaint', fromMarketing: true, status: 'New' });
    expect(feedback[0].due > today).toBe(true);
    expect(state.bell.some(b => b.user === 'ali' && b.title === 'Guest message for Services')).toBe(true);
    await refused('ali', 'complaints', { action: 'close', id: message }, 409, /Reply first/);
    await refused('ali', 'complaints', { action: 'delete', id: message }, 409, /Marketing inbox/);
    await ok('ali', 'complaints', { action: 'reply', id: message, reply: 'We are sorry.' });
    await ok('ali', 'complaints', { action: 'close', id: message, note: 'Spoke to the guide' });
    expect(records(db(), 'message').find(m => m.id === message)).toMatchObject({ status: 'Closed', reply: 'We are sorry.' });
    const own = await ok('ali', 'complaints', { action: 'create', kind: 'Complaint', name: 'Walk In', channel: 'Walk-in', description: 'Slow desk' });
    expect(own).toBe('CMP-0002');
  });
  it('measures real times, without the days a customer took to pay', async () => {
    const id = await approved();
    await ok('ali', 'permits', { action: 'invoice', id });
    const invoiceId = String(get('permits', id).invoiceId);
    post(invoiceId); receive(invoiceId);
    await ok('ali', 'permits', { action: 'issue', id });
    // Sent on Monday, approved on Wednesday, paid on the next Monday, issued on Tuesday: 2 + 1 working days.
    saveRow(db(), 'permits', id, { sentAt: `${year}-01-05T06:00:00Z`, approvedAt: `${year}-01-07T06:00:00Z`, issuedAt: `${year}-01-13T06:00:00Z` });
    db().run('UPDATE receipts SET date = ?', [`${year}-01-12`]);
    const service = (await load('ali')).services.find((s: Rec) => s.id === 'permit');
    if (year === '2026') expect(service).toMatchObject({ count: 1, actual: 3, onTime: 1, status: 'Meets standard' });
    expect((await load('ali')).services.find((s: Rec) => s.id === 'guide')).toMatchObject({ count: 0, actual: null, status: 'Not measured' });
  });
  it('keeps readings and visits honest', async () => {
    await refused('ali', 'complaints', { action: 'meter', channel: 'Phone', date: inDays(1), happy: 1, neutral: 0, unhappy: 0 }, 400, /future/);
    await refused('ali', 'complaints', { action: 'meter', channel: 'Phone', date: today, happy: 0, neutral: 0, unhappy: 0 }, 400, /how many/);
    await ok('ali', 'complaints', { action: 'meter', channel: 'Phone', date: today, happy: 9, neutral: 1, unhappy: 0 });
    const reading = svcRecords(db(), 'meter')[0];
    await refused('mona', 'complaints', { action: 'meter-delete', id: reading.id }, 403, /owner/);
    await ok('ali', 'complaints', { action: 'meter-delete', id: reading.id });
    await refused('ali', 'performance', { action: 'mystery', id: 'permit', score: 6, date: today, note: 'x' }, 400, /score/);
    await refused('ali', 'performance', { action: 'standard', id: 'permit', target: 2 }, 403, /Services Manager/);
  });
});

describe('budget', () => {
  const give = (amount: number) => db().run('INSERT INTO finance_budgets (id, dept, fiscalYear, allocated, status, data) VALUES (?,?,?,?,?,?)', ['B1', 'Services', year, amount, 'Active', '{}']);
  it('moves money after every signature and never the same person twice', async () => {
    give(10000);
    const ask = { action: 'request', from: 'Not on a line yet', to: 'Inspections', amount: 4000, reason: 'Site checks' };
    await refused('ali', 'budget', { ...ask, amount: 20000 }, 409, /already on the lines/);
    const id = await ok('ali', 'budget', ask);
    expect(rec('budget-change', id).chain).toEqual(['Services Manager', 'Finance', 'General Manager']);
    await refused('fin', 'budget', { action: 'approve', id }, 403, /Services Manager/);
    await ok('head', 'budget', { action: 'approve', id });
    await ok('fin', 'budget', { action: 'approve', id });
    expect((await load('ali')).lines.find((l: Rec) => l.line === 'Inspections').approved).toBe(0);
    await ok('omar', 'budget', { action: 'approve', id });
    expect((await load('ali')).lines.find((l: Rec) => l.line === 'Inspections')).toMatchObject({ approved: 4000, free: 4000 });
    await ok('head', 'budget', { action: 'purchase', line: 'Inspections', description: 'Cameras', amount: 1500, reason: 'Evidence' });
    await refused('head', 'budget', { action: 'cost', line: 'Inspections', description: 'Fuel', amount: 2600, receiptNo: 'R', date: today }, 409, /AED 2,500 free/);
    await ok('head', 'budget', { action: 'cost', line: 'Inspections', description: 'Fuel', amount: 500, receiptNo: 'R', date: today });
    expect((await load('ali')).lines.find((l: Rec) => l.line === 'Inspections')).toMatchObject({ committed: 1500, spent: 500, free: 2000 });
  });
});

describe('access', () => {
  it('keeps other departments out and gives Finance the money only', async () => {
    await approved();
    expect((await load('it')).status).toBe(403);
    await refused('it', 'permits', application(), 403, /Services access/);
    await refused('fin', 'permits', application(), 403, /Services access/);
    const finance = await load('fin');
    expect(finance.lines).toHaveLength(3);
    for (const key of ['permits', 'guides', 'operators', 'feedback', 'government', 'inspections']) expect(finance[key]).toBeUndefined();
  });
  it('does not list the private registers for the shared data route and closes the old write path', () => {
    for (const table of ['services_records', 'services_files', 'services_audit_log']) expect(BRIDGE_TABLES).not.toContain(table);
    for (const table of ['permits', 'service_guides', 'service_tourism_companies', 'service_gov_requests', 'service_complaints']) expect(SERVICES_READ_ONLY).toContain(table);
  });
  it('brings old browser rows in as applications, never as issued', async () => {
    state.username = 'ali';
    const body = { action: 'import', permits: [{ id: 'P-OLD', type: 'new', company: 'Old Co', status: 'Issued', permitNo: 'X1' }], guides: [{ id: 'G-OLD', name: 'Old Guide', status: 'Approved' }], events: [{ id: 'E-OLD', eventName: 'Run', organizer: 'Runner Co', eventDate: today, status: 'Approved' }] };
    expect((await send('import', body)).body.count).toBe(3);
    expect((await send('import', body)).body.count).toBe(0);
    expect(get('permits', 'P-OLD')).toMatchObject({ status: 'Applied', notes: expect.stringContaining('X1') });
    expect(get('permits', 'E-OLD')).toMatchObject({ type: 'Event on site', status: 'Applied' });
    expect(guideStage(get('service_guides', 'G-OLD'), today)).toBe('Applied');
    saveSvcRecord(db(), 'settings', 'settings', { grace: 3 }, new Date().toISOString());
    expect((await load('ali')).settings).toEqual({ grace: 3 });
  });
});
