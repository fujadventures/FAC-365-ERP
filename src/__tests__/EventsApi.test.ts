import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/events/pages/route';
import { POST } from '@/app/api/events/[area]/route';
import { departmentApiDenial } from '@/lib/access-policy';
import { ensureEventsSchema, ensureTrainingSchema, queryAll, queryById } from '@/lib/db';
import { applyBy, dependsInCircle, eventStage, moneyStatus, noRoom, permitStage, purchaseChain, purchaseStage, riskLevel, riskScore, SETTINGS, taskStage, type EventMoney } from '@/lib/events-rules';
import { saveEventRecord } from '@/lib/events-server';
import { saveRow } from '@/lib/marketing-server';

const state = vi.hoisted(() => ({ db: null as Database | null, username: 'lead', role: 'Employee', dept: 'Events' }));

vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), getDb: async () => state.db, saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({ username: state.username, user: { username: state.username, name: state.username, role: state.role, dept: state.dept } });
  return { authenticate, authenticateCsrf: authenticate };
});
vi.mock('@/app/api/sync/store', () => ({ bumpDataStamp: vi.fn() }));
vi.mock('@/lib/approval-engine', () => ({ pickApprover: async () => null }));
vi.mock('@/lib/user-auth', () => ({ listResolvedUsernames: async () => ['lead'], resolveSystemUser: async () => ({ username: 'lead', name: 'Event Lead' }) }));

type Body = Record<string, unknown>;
const db = () => state.db!;
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
const inDays = (n: number) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);

const as = (username: string, role: string, dept: string) => () => Object.assign(state, { username, role, dept });
const lead = as('lead', 'Employee', 'Events');
const marketing = as('ramy', 'Manager', 'Marketing');
const finance = as('fin', 'Manager', 'Finance');
const boss = as('omar', 'Manager', 'Management');
const other = as('hala', 'Employee', 'HR');

async function send(area: string, body: Body) {
  const response = await POST(new NextRequest('http://localhost/api/events/' + area, { method: 'POST', body: JSON.stringify({ operationId: randomUUID(), ...body }) }), { params: Promise.resolve({ area }) });
  return { status: response.status, body: await response.json() as Body };
}
async function ok(area: string, body: Body): Promise<string> {
  const result = await send(area, body);
  expect(result.body, `${area} ${body.action}`).toMatchObject({ ok: true });
  return String(result.body.id);
}
const refused = async (area: string, body: Body, status: number, words: RegExp) => {
  const result = await send(area, body);
  expect([result.status, String(result.body.error)]).toEqual([status, expect.stringMatching(words)]);
};
const load = async (query = '') => (await GET(new NextRequest('http://localhost/api/events/pages' + query))).json();
const png = JSON.stringify([{ name: 'a.png', data: 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a0000', 'hex').toString('base64') }]);

const input = (more: Body = {}): Body => ({ action: 'create', title: 'Family camp', type: 'Camp', venue: 'Wadi', startDate: inDays(30), endDate: inDays(31), capacity: 4, eventManager: 'lead', budget: 50000, ticketPrice: 100, purpose: 'Fun outside', ...more });
/** An approved event with a released budget of AED 40,000. */
function approved(id = 'EV-1', more: Body = {}) {
  saveRow(db(), 'events', id, { title: 'Family camp', type: 'Camp', startDate: inDays(10), endDate: inDays(11), maxCapacity: 4, budget: 40000, ticketPrice: 100, eventManager: 'lead', createdBy: 'lead', status: 'Planning', approvalStatus: 'Approved', approvalStage: 'Approved', softDeleted: 0, ...more });
  db().run("INSERT INTO event_finance_allocations (eventId, budgetId, amount, lpoAllocation, advanceAllocation, status, remarks, reviewedBy, reviewDate) VALUES (?, 'B1', 4000000, 3000000, 1000000, 'Approved', '', 'omar', ?)", [id, today]);
  return id;
}
const guest = (more: Body = {}): Body => ({ action: 'create', eventId: 'EV-1', name: 'Sara', phone: '0501234567', ticket: 'Adult', people: 2, waiver: 'Yes', ...more });
const purchase = (more: Body = {}): Body => ({ action: 'create', eventId: 'EV-1', item: 'Tents', service: 'Tents', vendor1: 'A', amount1: 9000, vendor2: 'B', amount2: 8000, vendor3: 'C', amount3: 9500, chosen: 'B', files: png, ...more });

beforeEach(async () => {
  const SQL = await initSqlJs();
  state.db = new SQL.Database();
  db().run(`CREATE TABLE admin_audit_logs (id TEXT PRIMARY KEY, action TEXT, actor TEXT, module TEXT, target TEXT, details TEXT, ip TEXT, date TEXT);
    CREATE TABLE users (username TEXT PRIMARY KEY, data TEXT);
    CREATE TABLE finance_budgets (id TEXT PRIMARY KEY, data TEXT);`);
  ensureEventsSchema(db());
  lead();
});
afterEach(() => { state.db = null; });

describe('rules', () => {
  it('names stages, risk levels and permit dates as the design does', () => {
    expect(eventStage({ status: 'Planning', approvalStatus: 'Approved' })).toBe('Approved');
    expect(eventStage({ status: 'Planning', approvalStatus: 'Approved', operationalStatus: 'Completed' })).toBe('Completed');
    expect(eventStage({ status: 'Submitted for Approval', approvalStatus: 'Pending Review' })).toBe('In approval');
    expect([riskScore({ likelihood: 'Medium', impact: 'High' }), riskLevel(6), riskLevel(3), riskLevel(2)]).toEqual([6, 'High', 'Medium', 'Low']);
    expect(applyBy({ issuingAuthority: 'Civil Defence' }, { startDate: '2027-01-15' })).toBe('2027-01-01');
    expect(permitStage({ submissionStatus: 'Applied', approvalStatus: 'Approved' })).toBe('Approved');
  });
  it('blocks a task behind a late one and finds circles', () => {
    const rows = [{ id: 'a', dueDate: '2020-01-01', status: 'Not Started', dependencies: '' }, { id: 'b', status: 'Not Started', dependencies: 'a' }];
    expect(taskStage(rows[1], rows, today)).toBe('Blocked');
    expect([dependsInCircle(rows, 'a', 'b'), dependsInCircle(rows, 'b', 'a')]).toEqual([true, false]);
  });
  it('picks approvers by amount and reads the purchase from Finance', () => {
    expect(purchaseChain(1000, { ...SETTINGS, financeReview: 'Above AED 20K' })).toEqual(['Marketing Manager']);
    expect(purchaseChain(60000, SETTINGS)).toEqual(['Marketing Manager', 'Finance Manager', 'Main Manager']);
    expect(purchaseStage({ status: 'Approved' }, { status: 'PO Created', poRef: 'L1' }, { number: 'L1', paymentStatus: 'Paid', invoiced: true }).status).toBe('Settled');
  });
  it('counts people, ticket limits and money', () => {
    expect(noRoom({ id: 'x', people: 2 }, [{ id: 'y', people: 3, registrationStatus: 'Registered' }], 4, [], [])).toMatch(/full/);
    const money = { budget: 100, spent: 50, committed: 45, reserved: 0, open: 0, closed: false } as EventMoney;
    expect([moneyStatus(money), moneyStatus({ ...money, open: 10 }), moneyStatus({ ...money, closed: true })]).toEqual(['Watch', 'Over budget', 'Closed']);
  });
});

describe('access', () => {
  it('lets every department propose, and nothing more', async () => {
    approved();
    other();
    const id = await ok('requests', { action: 'create', title: 'HR day', dept: 'HR', date: inDays(40), people: 30, cost: 5000, purpose: 'Team' });
    await refused('events', input(), 403, /access is required/);
    await refused('requests', { action: 'review', id }, 403, /event team/);
    const data = await load();
    expect(data.requests).toHaveLength(1);
    expect(data.events).toBeUndefined();
    as('noor', 'Employee', 'IT')();
    expect((await load()).requests).toEqual([]);
    await refused('requests', { action: 'update', id }, 404, /not found/);
    await refused('notes', { action: 'comment', area: 'requests', recordId: 'EV-1', text: 'Hi' }, 404, /not found/);
    expect(departmentApiDenial({ role: 'Employee', dept: 'HR' }, '/api/events/requests')).toBeNull();
    expect(departmentApiDenial({ role: 'Employee', dept: 'HR' }, '/api/events/venues')).toBeTruthy();
  });
  it('refuses unknown registers and gives Finance only money', async () => {
    expect((await send('constructor', {})).status).toBe(404);
    approved();
    finance();
    const data = await load();
    expect(data.money).toHaveLength(1);
    expect(data.attendees).toBeUndefined();
  });
});

describe('events', () => {
  it('saves a draft, copies a plan with moved dates and writes one line of each kind', async () => {
    approved();
    const first = await ok('tasks', { action: 'create', eventId: 'EV-1', title: 'Book bus', area: 'Logistics', assignee: 'lead', dueDate: inDays(5) });
    await ok('tasks', { action: 'create', eventId: 'EV-1', title: 'Load bus', area: 'Logistics', assignee: 'lead', dueDate: inDays(6), dependsOn: first });
    await ok('safety', { action: 'create', eventId: 'EV-1', type: 'Permit', name: 'Camp permit', owner: 'Municipality', due: inDays(9) });
    const id = await ok('events', { action: 'duplicate', templateId: 'EV-1', title: 'Camp two', startDate: inDays(40) });
    const copied = queryAll(db(), 'event_tasks').filter(row => row.eventId === id);
    expect(copied.map(row => row.dueDate).sort()).toEqual([inDays(35), inDays(36)]);
    expect(copied.map(row => row.id)).toContain(copied.find(row => row.title === 'Load bus')!.dependencies);
    expect(queryAll(db(), 'event_permits')).toHaveLength(2);
    expect(eventStage(queryById(db(), 'events', id)!)).toBe('Proposal');
    expect(queryAll(db(), 'event_audit_log').filter(row => row.entityId === id)).toHaveLength(1);
    expect(queryAll(db(), 'admin_audit_logs').filter(row => row.target === id)).toHaveLength(1);
  });
  it('refuses wrong dates, changes in approval and a new budget after approval', async () => {
    await refused('events', input({ endDate: inDays(1) }), 400, /end date/);
    const id = await ok('events', input());
    saveRow(db(), 'events', id, { status: 'Submitted for Approval', approvalStatus: 'Pending Review' });
    await refused('events', { ...input(), action: 'update', id }, 409, /in approval/);
    approved();
    await refused('events', { ...input({ budget: 90000 }), action: 'update', id: 'EV-1' }, 409, /Request budget/);
  });
  it('goes live only with permits approved and high risks controlled', async () => {
    approved();
    const permit = await ok('safety', { action: 'create', eventId: 'EV-1', type: 'Permit', name: 'Camp permit', owner: 'Municipality', due: inDays(9) });
    const risk = await ok('safety', { action: 'create', eventId: 'EV-1', type: 'Risk', name: 'Flood', owner: 'lead', likelihood: 'Medium', impact: 'High', due: inDays(9) });
    await refused('events', { action: 'go-live', id: 'EV-1' }, 409, /permit is not started.*Flood/);
    await refused('safety', { action: 'granted', id: permit, files: png }, 409, /Apply/);
    await ok('safety', { action: 'apply', id: permit, date: today });
    await refused('safety', { action: 'granted', id: permit }, 400, /Attach/);
    await ok('safety', { action: 'granted', id: permit, files: png });
    await ok('safety', { action: 'control', id: risk, control: 'Watch the weather' });
    await ok('events', { action: 'weather', id: 'EV-1', forecast: 'Rain', source: 'NCM', decision: 'No-go' });
    await refused('events', { action: 'go-live', id: 'EV-1' }, 409, /No-go/);
    await ok('events', { action: 'weather', id: 'EV-1', forecast: 'Clear', source: 'NCM', decision: 'Go' });
    await ok('events', { action: 'go-live', id: 'EV-1' });
    await refused('events', { action: 'complete', id: 'EV-1' }, 409, /not started/);
  });
  it('gives no safety task to somebody whose first aid certificate has ended', async () => {
    approved();
    ensureTrainingSchema(db());
    db().run("CREATE TABLE IF NOT EXISTS employees (id TEXT PRIMARY KEY, name TEXT, email TEXT, dept TEXT, status TEXT); CREATE TABLE IF NOT EXISTS erp_users (username TEXT PRIMARY KEY, email TEXT, managerUsername TEXT)");
    db().run("INSERT OR REPLACE INTO employees (id, name, email, dept, status) VALUES ('E77', 'Lina Long Name', 'lina@x.ae', 'Events', 'Active')");
    db().run("INSERT OR REPLACE INTO erp_users (username, email) VALUES ('lina', 'lina@x.ae')");
    saveRow(db(), 'training_certificates', 'T1', { number: 'T1', studentId: 'E77', courseId: 'C1', courseName: 'First aid', duty: 'First aid', expiryDate: inDays(2), status: 'Valid' });
    const task = (more: Body = {}): Body => ({ action: 'create', eventId: 'EV-1', title: 'First aid post', area: 'Safety', assignee: 'Lina Long Name', dueDate: inDays(5), ...more });
    await refused('tasks', task(), 409, /First aid certificate of Lina Long Name ends/);
    await refused('tasks', task({ assignee: 'lina' }), 409, /Renew it in Training/);
    await ok('tasks', task({ area: 'Logistics' }));
    await ok('tasks', task({ dueDate: inDays(1) }));
  });
  it('keeps the order of tasks', async () => {
    approved();
    const a = await ok('tasks', { action: 'create', eventId: 'EV-1', title: 'A', area: 'Safety', assignee: 'lead', dueDate: inDays(5) });
    const b = await ok('tasks', { action: 'create', eventId: 'EV-1', title: 'B', area: 'Safety', assignee: 'lead', dueDate: inDays(5), dependsOn: a });
    await refused('tasks', { action: 'start', id: b }, 409, /done first/);
    await refused('tasks', { action: 'update', id: a, title: 'A', area: 'Safety', assignee: 'lead', dueDate: inDays(5), dependsOn: b }, 400, /wait for each other/);
    await refused('tasks', { action: 'delete', id: a }, 409, /waits/);
    await ok('tasks', { action: 'done', id: a });
    await ok('tasks', { action: 'start', id: b });
  });
});

describe('proposals', () => {
  it('turns an approved proposal into one event', async () => {
    const id = await ok('requests', { action: 'create', title: 'Beach day', dept: 'Events', date: inDays(40), people: 30, cost: 5000, purpose: 'Team' });
    await ok('requests', { action: 'review', id });
    await refused('requests', { action: 'convert', id }, 409, /approved/);
    saveRow(db(), 'event_requests', id, { status: 'Approved', decision: 'Approved' });
    await ok('requests', { action: 'convert', id });
    await refused('requests', { action: 'convert', id }, 409, /approved/);
    expect(queryAll(db(), 'events')).toHaveLength(1);
  });
});

describe('registrations', () => {
  it('fills the event, keeps a waitlist and moves it up in order', async () => {
    approved();
    const first = await ok('registrations', guest({ people: 3 }));
    const waits = await ok('registrations', guest({ name: 'Two', people: 2 }));
    const small = await ok('registrations', guest({ name: 'Three', people: 3 }));
    const status = (id: string) => queryById(db(), 'event_attendees', id)!.registrationStatus;
    expect([status(first), status(waits), status(small)]).toEqual(['Registered', 'Waitlisted', 'Waitlisted']);
    await refused('registrations', guest({ people: 1 }), 409, /already registered/);
    const result = await send('registrations', { action: 'cancel', id: first, reason: 'Ill' });
    expect(result.body.moved).toEqual(['Two']);
    expect(status(small)).toBe('Waitlisted');
  });
  it('checks in only on the day, paid and with a waiver, once', async () => {
    approved('EV-1', { startDate: today, endDate: today });
    const id = await ok('registrations', guest({ waiver: 'No' }));
    const ticketNo = queryById(db(), 'event_attendees', id)!.registrationNo;
    expect(ticketNo).toBeTruthy();
    await refused('registrations', { action: 'checkin', ticketNo }, 409, /waiver/);
    await ok('registrations', { action: 'waiver', id });
    await refused('registrations', { action: 'checkin', ticketNo }, 409, /AED 200/);
    await refused('registrations', { action: 'pay', id, method: 'Cash', amount: 300 }, 400, /up to/);
    await ok('registrations', { action: 'pay', id, method: 'Cash', amount: 200 });
    await ok('registrations', { action: 'checkin', ticketNo });
    await refused('registrations', { action: 'checkin', ticketNo }, 409, /already checked in/);
    expect(queryAll(db(), 'event_checkins')).toHaveLength(1);
  });
});

describe('venues', () => {
  it('stops a double booking, set-up days included, and remembers it', async () => {
    approved();
    const id = await ok('venues', { action: 'create', name: 'Camp ground', owner: 'FAC', capacity: 100, cost: 500 });
    await ok('venues', { action: 'book', venueId: id, eventId: 'EV-1', from: inDays(10), to: inDays(11), setup: inDays(8) });
    const clash = await send('venues', { action: 'book', venueId: id, eventId: 'EV-1', from: inDays(7), to: inDays(8) });
    expect(String(clash.body.refused)).toMatch(/already booked/);
    expect(queryAll(db(), 'venue_bookings')).toHaveLength(1);
    expect((await load()).clashes).toHaveLength(1);
    await refused('venues', { action: 'delete', id }, 409, /bookings/);
  });
});

describe('purchases and budget', () => {
  it('needs three quotes or a reason, and passes each seat once', async () => {
    approved();
    await refused('purchases', purchase({ vendor3: '', amount3: '' }), 400, /3 quotes/);
    await refused('purchases', purchase({ chosen: 'A' }), 400, /cheapest/);
    await refused('purchases', purchase({ amount1: 40000, amount2: 39000, amount3: 41000 }), 409, /left for LPOs/);
    const id = await ok('purchases', purchase());
    await refused('purchases', { action: 'approve', id }, 403, /waits for the Marketing Manager/);
    marketing();
    await ok('purchases', { action: 'approve', id });
    await refused('purchases', { action: 'approve', id }, 403, /Finance Manager/);
    finance();
    await ok('purchases', { action: 'approve', id });
    const [row] = (await load()).purchases;
    expect([row.status, row.step, row.stored]).toEqual(['Waiting approval', 'Send to Finance', 'Approved']);
    saveRow(db(), 'event_purchase_requests', 'PR', { eventId: 'EV-1', notes: `Quotes ${id}`, status: 'Rejected' });
    expect((await load()).purchases.map((p: Body) => p.status)).toEqual(['Rejected']);
  });
  it('sends a large purchase to the Main Manager and never lets a person decide their own', async () => {
    approved();
    saveEventRecord(db(), 'purchase', 'EPQ-9', { eventId: 'EV-1', item: 'Stage', amount: 60000, status: 'Waiting approval', chain: ['Marketing Manager', 'Main Manager'], waitingFor: 'Marketing Manager', createdBy: 'ramy' }, today);
    marketing();
    await refused('purchases', { action: 'approve', id: 'EPQ-9' }, 403, /own|you/i);
    saveEventRecord(db(), 'purchase', 'EPQ-9', { waitingFor: 'Main Manager' }, today);
    boss();
    await refused('purchases', { action: 'return', id: 'EPQ-9' }, 400, /reason/);
    await ok('purchases', { action: 'return', id: 'EPQ-9', reason: 'Too dear' });
  });
  it('asks for more budget once and records what sponsors pay', async () => {
    approved();
    const id = await ok('budget', { action: 'request', eventId: 'EV-1', amount: 5000, split: 'Safety', reason: 'Medics' });
    await refused('budget', { action: 'request', eventId: 'EV-1', amount: 1, split: 'Safety', reason: 'x' }, 409, /already waiting/);
    marketing();
    await ok('budget', { action: 'approve', id });
    lead();
    await ok('budget', { action: 'sponsor', eventId: 'EV-1', name: 'Bank', tier: 'Gold', cash: 1000, deliverables: 'Logo on stage\nTwo posts' });
    const [deal] = (await load()).sponsorships;
    await ok('budget', { action: 'deliverable', sponsorshipId: deal.id, index: 1 });
    await refused('budget', { action: 'received', sponsorshipId: deal.id, amount: 1500 }, 400, /up to/);
    await ok('budget', { action: 'received', sponsorshipId: deal.id, amount: 400 });
    await refused('budget', { action: 'sponsor-remove', sponsorshipId: deal.id }, 409, /already received/);
    const [after] = (await load()).sponsorships;
    expect([after.cashContribution, after.deliverables.map((d: Body) => d.done)]).toEqual([400, [false, true]]);
  });
});

describe('reports and settings', () => {
  it('takes replies only while a survey is open', async () => {
    approved();
    const id = await ok('reports', { action: 'survey', eventId: 'EV-1', name: 'Camp survey', owner: 'lead', format: 'Paper', opensOn: today, closesOn: inDays(5) });
    await ok('reports', { action: 'reply', id, rating: 5, again: 'Yes', comment: 'Great' });
    await refused('reports', { action: 'reply', id, rating: 6, again: 'Yes' }, 400, /1 to 5/);
    await ok('reports', { action: 'close', id });
    await refused('reports', { action: 'reply', id, rating: 5, again: 'Yes' }, 409, /not open/);
    await refused('reports', { action: 'post-event', eventId: 'EV-1', worked: 'a', lessons: 'b', next: 'c' }, 409, /completed/);
  });
  it('lets only the Marketing Manager change settings, and uses them', async () => {
    const values = { action: 'save', financeReview: 'Above AED 20K', gmAbove: 70000, defaultCapacity: 60, waitlistOn: false };
    await refused('settings', values, 403, /Marketing Manager/);
    marketing();
    await ok('settings', values);
    expect((await load()).settings).toEqual({ financeReview: 'Above AED 20K', gmAbove: 70000, defaultCapacity: 60, waitlistOn: false });
    approved();
    lead();
    await ok('registrations', guest({ people: 4 }));
    await refused('registrations', guest({ name: 'Late' }), 409, /waitlist is off/);
  });
});
