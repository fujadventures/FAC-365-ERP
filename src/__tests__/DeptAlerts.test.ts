import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Database } from 'sql.js';

vi.hoisted(() => {
  // A new, empty database: the lines below do not depend on anybody's data.
  const { mkdtempSync } = process.getBuiltinModule('node:fs');
  process.env.ERP_DATA_DIR = mkdtempSync(process.getBuiltinModule('node:path').join(process.env.ERP_DATA_DIR!, 'erp-test-data-deptalerts-'));
});
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), saveDb: vi.fn() }));

import { getDb, upsert } from '@/lib/db';
import { alertText, dailyFindings, sendFindings, ticketNotice, watchFindings, type Finding } from '@/lib/dept-alerts';
import type { Account } from '@/lib/exploration-server';
import { ensureLifecycle, exitChecklist } from '@/lib/hr-lifecycle';
import { listNotifications } from '@/lib/notification-store';
import { alertSource } from '@/lib/workspace-rules';

/* Every person and record here is invented, in the year 2031. 16 June 2031 is a Monday. */
const today = '2031-06-16';
const now = '2031-06-16T08:00:00.000Z';
const person = (username: string, name: string, dept: string, role = 'Employee'): Account => ({ username, name, dept, role, status: 'Active' }) as Account;
const PEOPLE = [
  person('fin.head', 'Fay Head', 'Finance', 'Manager'), person('fin.one', 'Finn One', 'Finance'), person('it.head', 'Ian Head', 'IT', 'Manager'), person('it.one', 'Ivy One', 'IT'),
  person('pm.head', 'Pam Head', 'Projects', 'Manager'), person('pm.lead', 'Leo Lead', 'Projects'), person('hr.head', 'Hana Head', 'HR', 'Manager'), person('ad.head', 'Ada Head', 'Administration', 'Manager'), person('ad.one', 'Abe One', 'Administration'),
  person('mk.head', 'Mia Head', 'Marketing', 'Manager'), person('mk.one', 'Max One', 'Marketing'), person('ev.one', 'Eva One', 'Events'),
  person('de.head', 'Dan Head', 'Destination', 'Manager'), person('de.sup', 'Sue Watch', 'Rangers', 'Supervisor'), person('de.one', 'Rob Ranger', 'Rangers'),
  person('as.head', 'Ash Head', 'Assets', 'Manager'), person('se.one', 'Sam One', 'Services'), person('ex.head', 'Eli Head', 'Exploration', 'Manager'), person('ex.lead', 'Lou Lead', 'Exploration'), person('tr.head', 'Tia Head', 'Training', 'Manager'),
  person('gm', 'Gina Top', 'Management', 'Manager'), person('admin', 'Root', 'IT', 'Super Admin'),
];
let db: Database;
const put = (table: string, row: Record<string, unknown>) => { if (!upsert(db, table, row)) throw new Error(table); };
const TABLES = ['supplier_invoices', 'customer_invoices', 'customers', 'receipt_allocations', 'lpos', 'tickets', 'it_sla_policies', 'projects', 'project_tasks', 'project_milestones', 'project_costs', 'employees', 'leave_requests', 'admin_letters', 'admin_action_items', 'events',
  'event_permits', 'event_tasks', 'event_milestones', 'event_risks', 'destinations', 'inspections', 'destination_records', 'destination_assignments', 'warnings', 'venue_bookings', 'permits', 'exploration_missions', 'exploration_sites', 'training_batches', 'hr_service_requests', 'campaigns', 'marketing_requests', 'social_posts', 'crm_leads', 'sync_notifications', 'workspace_records'];
const daily = (dept: string) => dailyFindings(db, PEOPLE, today).filter(item => item.dept === dept);
const watch = (dept: string, at = now) => watchFindings(db, PEOPLE, today, at).filter(item => item.dept === dept);
/** What each finding is about and who hears it. */
const heard = (list: Finding[]) => Object.fromEntries(list.map(item => [item.key, [...item.users].sort()]));

beforeAll(async () => { db = await getDb(); await listNotifications('x', false); });
beforeEach(() => { for (const table of TABLES) db.run(`DELETE FROM ${table}`); });

describe('Finance', () => {
  it('tells Finance about approved bills to pay, and about nothing that is paid or not approved', () => {
    for (const [id, status, dueDate, paidAmount] of [['late', 'Approved', '2031-06-10', 0], ['soon', 'Partial', '2031-06-20', 40], ['far', 'Approved', '2031-07-20', 0], ['paid', 'Paid', '2031-06-01', 100], ['draft', 'Draft', '2031-06-01', 0]] as const)
      put('supplier_invoices', { id, invoiceNo: `S-${id}`, date: '2031-05-01', dueDate, status, totalAmount: 100, paidAmount });
    expect(heard(daily('finance'))).toEqual({ 'bill:late:2031-06-10:late': ['fin.head', 'fin.one'], 'bill:soon:2031-06-20:soon': ['fin.head', 'fin.one'] });
  });
  it('counts what a customer still owes after receipts, and speaks again at 30 and 60 days', () => {
    put('customers', { id: 'C1', name: 'Sea Club' });
    for (const [id, dueDate] of [['a', '2031-06-14'], ['b', '2031-05-10'], ['c', '2031-04-01'], ['settled', '2031-06-01']] as const) put('customer_invoices', { id, invoiceNo: `I-${id}`, customerId: 'C1', date: '2031-03-01', dueDate, totalAmount: 500, status: 'Sent' });
    put('receipt_allocations', { id: 'RA', invoiceId: 'settled', amount: 500 });
    expect(daily('finance').map(item => item.key).sort()).toEqual(['owed:a:2031-06-14:1', 'owed:b:2031-05-10:30', 'owed:c:2031-04-01:60']);
    expect(daily('finance').find(item => item.key.startsWith('owed:a'))!.en).toContain('Sea Club');
  });
  it('speaks about an approved order whose delivery day has passed', () => {
    const order = { lpoNo: 'L-1', supplier: 'Rope Shop', amount: 10, date: '2031-05-01', deliveryDate: '2031-06-10', managerApproval: 'Approved', paymentStatus: 'Pending' };
    put('lpos', { ...order, id: 'open', status: 'Approved' });
    put('lpos', { ...order, id: 'waits', status: 'Pending', managerApproval: 'Pending' });
    put('lpos', { ...order, id: 'paid', status: 'Approved', paymentStatus: 'Paid' });
    put('lpos', { ...order, id: 'billed', status: 'Approved', invoiceNo: 'X-1' });
    expect(daily('finance').map(item => item.key)).toEqual(['order:open:2031-06-10:late']);
  });
});

describe('IT', () => {
  beforeEach(() => put('it_sla_policies', { id: 'P1', name: 'High', priority: 'High', responseHours: 1, resolutionHours: 8, businessHoursOnly: 0, active: 1 }));
  const ticket = (id: string, resolutionDue: string, more = {}) => put('tickets', { id, title: `Job ${id}`, priority: 'High', status: 'In Progress', assignee: 'Ivy One', createdDate: today, resolutionDue, dueDate: resolutionDue, ...more });
  it('warns the technician when three quarters of the time are used, and the manager when it is over', () => {
    ticket('early', '2031-06-16 13:00');
    ticket('near', '2031-06-16 09:30');
    ticket('over', '2031-06-16 07:00');
    ticket('free', '2031-06-16 09:30', { assignee: '', status: 'New' });
    ticket('waits', '2031-06-16 07:00', { status: 'Pending User' });
    ticket('done', '2031-06-16 07:00', { status: 'Resolved' });
    expect(heard(watch('it'))).toEqual({ 'sla:near:2031-06-16 09:30:soon': ['it.one'], 'sla:over:2031-06-16 07:00:late': ['it.head', 'it.one'], 'sla:free:2031-06-16 09:30:soon': ['it.head'] });
  });
  it('tells the person who asked when their ticket moves, and never the person who moved it', () => {
    const before = { id: 'T1', title: 'Printer', requester: 'Max One', createdBy: 'mk.one', status: 'Assigned' };
    expect(ticketNotice(before, { status: 'Resolved' }, PEOPLE, 'it.one')).toMatchObject({ user: 'mk.one', said: { en: expect.stringContaining('Printer') } });
    expect(ticketNotice(before, { status: 'Pending User' }, PEOPLE, 'it.one')!.title.en).toBe('IT needs your answer');
    expect(ticketNotice(before, { status: 'Resolved' }, PEOPLE, 'mk.one')).toBeNull();
    expect(ticketNotice(before, { status: 'Assigned' }, PEOPLE, 'it.one')).toBeNull();
    expect(ticketNotice({ ...before, requester: 'Nobody', createdBy: '' }, { status: 'Resolved' }, PEOPLE, 'it.one')).toBeNull();
  });
});

describe('Projects', () => {
  beforeEach(() => put('projects', { id: 'P', name: 'Trail', dept: 'Projects', lead: 'Leo Lead', status: 'Active', approvedBudget: 1000 }));
  it('tells the project lead and the manager about late tasks, and only the lead about a milestone that is near', () => {
    put('project_tasks', { id: 'T1', projectId: 'P', name: 'Gate', status: 'In Progress', dueDate: '2031-06-10', assignee: 'Ivy One' });
    put('project_tasks', { id: 'T2', projectId: 'P', name: 'Sign', status: 'Completed', dueDate: '2031-06-10' });
    put('project_milestones', { id: 'M1', projectId: 'P', name: 'Opening', baselineDate: '2031-06-20', status: 'Open' });
    put('project_milestones', { id: 'M2', projectId: 'P', name: 'Permit', baselineDate: '2031-06-01', forecastDate: '2031-06-12', status: 'Open' });
    expect(heard(daily('projects'))).toEqual({ 'task:T1:2031-06-10:late': ['pm.head', 'pm.lead'], 'milestone:M1:2031-06-20:soon': ['pm.lead'], 'milestone:M2:2031-06-12:late': ['pm.head', 'pm.lead'] });
  });
  it('speaks once at 90% of the budget and once above it, from approved costs only', () => {
    put('project_costs', { id: 'C1', projectId: 'P', total: 920, approvalStatus: 'Approved' });
    put('project_costs', { id: 'C2', projectId: 'P', total: 500, approvalStatus: 'Submitted' });
    expect(daily('projects').map(item => item.key)).toEqual(['budget:P:1000:90']);
    put('project_costs', { id: 'C3', projectId: 'P', total: 100, approvalStatus: 'Approved' });
    expect(daily('projects').map(item => [item.key, item.late])).toEqual([['budget:P:1000:100', true]]);
  });
  it('leaves closed projects alone', () => {
    put('projects', { id: 'P', name: 'Trail', lead: 'Leo Lead', status: 'Closed', approvedBudget: 1000 });
    put('project_tasks', { id: 'T1', projectId: 'P', name: 'Gate', status: 'In Progress', dueDate: '2031-06-10' });
    expect(daily('projects')).toEqual([]);
  });
});

describe('Human Resources', () => {
  it('names a probation that ends within 30 days to HR and to the manager of the person', () => {
    put('employees', { id: 'E1', name: 'Finn One', dept: 'Finance', status: 'Active', probationEnd: '2031-07-10' });
    put('employees', { id: 'E2', name: 'Gone One', dept: 'Finance', status: 'Resigned', probationEnd: '2031-07-10' });
    put('employees', { id: 'E3', name: 'Later One', dept: 'Finance', status: 'Active', probationEnd: '2031-09-10' });
    expect(heard(daily('hr'))).toEqual({ 'probation:E1:2031-07-10:30': ['fin.head', 'hr.head'] });
  });
  it('tells the General Manager that peak season leave waits, and nobody about other reviewed leave', () => {
    put('leave_requests', { id: 'P1', empName: 'Finn One', type: 'Annual', from: '2031-12-20', to: '2031-12-22', status: 'HR Reviewed' });
    put('leave_requests', { id: 'P2', empName: 'Finn One', type: 'Annual', from: '2031-08-01', to: '2031-08-05', status: 'HR Reviewed' });
    const found = heard(watch('hr'));
    expect(Object.keys(found)).toEqual(['leave-gm:P1']);
    expect(found['leave-gm:P1'].length).toBeGreaterThan(0);
  });
  it('tells HR at once that a leave request came in', () => {
    put('leave_requests', { id: 'L1', empName: 'Finn One', type: 'Annual', from: '2031-07-01', to: '2031-07-05', status: 'Pending' });
    put('leave_requests', { id: 'L2', empName: 'Finn One', type: 'Annual', from: '2031-08-01', to: '2031-08-05', status: 'Approved' });
    expect(heard(watch('hr'))).toEqual({ 'leave:L1': ['hr.head'] });
  });
});

describe('Administration', () => {
  it('follows the reply day of an incoming letter and late actions of a meeting', () => {
    const letter = (id: string, dueDate: string, more = {}) => put('admin_letters', { id, letterNo: id, subject: `Letter ${id}`, status: 'Received', date: '2031-06-01', data: JSON.stringify({ direction: 'Incoming', dueDate, assignTo: 'Abe One', ...more }) });
    letter('IN-1', '2031-06-18');
    letter('IN-2', '2031-06-12');
    letter('IN-3', '2031-06-12', { archivedAt: '2031-06-11' });
    put('admin_action_items', { id: 'A1', meetingId: 'M1', description: 'Send minutes', assignee: 'Abe One', dueDate: '2031-06-12', status: 'Open' });
    put('admin_action_items', { id: 'A2', meetingId: 'M1', description: 'Book room', assignee: 'Abe One', dueDate: '2031-06-12', status: 'Done' });
    expect(heard(daily('administration'))).toEqual({ 'letter:IN-1:2031-06-18:soon': ['ad.one'], 'letter:IN-2:2031-06-12:late': ['ad.head', 'ad.one'], 'action:A1:2031-06-12:late': ['ad.head'] });
  });
});

describe('Events', () => {
  beforeEach(() => put('events', { id: 'EV', title: 'Sea day', status: 'Planning', approvalStatus: 'Approved', startDate: '2031-06-25', endDate: '2031-06-25', eventManager: 'Eva One' }));
  it('names the last day to apply for a permit, and an event that is near and not ready', () => {
    put('event_permits', { id: 'PE', eventId: 'EV', permitType: 'Police', issuingAuthority: 'Fujairah Police', approvalStatus: 'Pending', responsibleEmployee: 'Eva One', data: JSON.stringify({ neededBy: '2031-06-20' }) });
    const found = daily('events');
    expect(found.map(item => item.key.replace(/\d{4}-\d\d-\d\d/, 'DAY')).sort()).toEqual(['permit:PE:DAY:late', 'ready:EV:DAY:14']);
    expect(found.find(item => item.key.startsWith('ready'))).toMatchObject({ en: expect.stringContaining('33% ready, 4 open') });
    for (const item of found) expect([...item.users].sort()).toEqual(['ev.one', 'mk.head']);
  });
  it('says nothing about a cancelled event or one that is ready', () => {
    put('venue_bookings', { id: 'VB', eventId: 'EV', venueName: 'Hall', status: 'Approved', startDate: '2031-06-25', endDate: '2031-06-25' });
    put('event_tasks', { id: 'ET', eventId: 'EV', title: 'Tents', status: 'Completed' });
    db.run('INSERT OR REPLACE INTO event_records (id, kind, data, createdAt) VALUES (?,?,?,?)', ['EWX', 'weather', JSON.stringify({ eventId: 'EV', at: now, decision: 'Go' }), now]);
    expect(daily('events')).toEqual([]);
    db.run("DELETE FROM event_records WHERE id = 'EWX'");
    expect(daily('events').map(item => item.en)).toEqual([expect.stringContaining('83% ready, 1 open')]);
    put('events', { id: 'EV', title: 'Sea day', status: 'Cancelled', approvalStatus: 'Pending', startDate: '2031-06-25' });
    expect(daily('events')).toEqual([]);
  });
});

describe('Destinations', () => {
  beforeEach(() => put('destinations', { id: 'D', name: 'Wadi', status: 'Open', visitorCapacity: 100, lastInspection: '2031-06-01' }));
  it('follows a planned inspection that was not made, and a site nobody inspected for 90 days', () => {
    put('inspections', { id: 'I1', destId: 'D', destName: 'Wadi', inspectionType: 'Safety', inspector: 'Rob Ranger', inspectionDate: '2031-06-12', status: 'Scheduled' });
    put('destinations', { id: 'OLD', name: 'Cave', status: 'Open', lastInspection: '2031-03-01' });
    put('destinations', { id: 'SHUT', name: 'Cliff', status: 'Closed', lastInspection: '2031-03-01' });
    expect(heard(daily('destination'))).toEqual({ 'inspection:I1:2031-06-12:late': ['de.head', 'de.one', 'de.sup'], 'cycle:OLD:2031-03-01': ['de.head', 'de.sup'] });
  });
  it('warns the supervisors at 85% of the safe number of visitors, and again when the site is full', () => {
    const count = (id: string, came: number) => db.run('INSERT INTO destination_records (id, kind, data, createdAt) VALUES (?,?,?,?)', [id, 'count', JSON.stringify({ destId: 'D', date: today, in: came, out: 0 }), now]);
    count('c1', 80);
    expect(watch('destination')).toEqual([]);
    count('c2', 6);
    expect(heard(watch('destination'))).toEqual({ [`crowd:D:${today}:85`]: ['de.head', 'de.sup'] });
    count('c3', 20);
    expect(watch('destination').map(item => [item.key, item.late])).toEqual([[`crowd:D:${today}:100`, true]]);
  });
});

describe('Marketing', () => {
  it('follows content requests, posts, campaigns and leads', () => {
    put('marketing_requests', { id: 'R1', title: 'Banner', status: 'In Progress', requiredDate: '2031-06-17', assignedTo: 'Max One' });
    put('marketing_requests', { id: 'R2', title: 'Film', status: 'In Progress', requiredDate: '2031-06-12', assignedTo: 'Max One' });
    put('social_posts', { id: 'S1', title: 'Sunset', platform: 'X', status: 'Approved', scheduledDate: '2031-06-14', owner: 'Max One' });
    put('social_posts', { id: 'S2', title: 'Out', platform: 'X', status: 'Posted', scheduledDate: '2031-06-14', owner: 'Max One' });
    put('campaigns', { id: 'K1', name: 'Summer', status: 'Pending Approval', startDate: '2031-06-18', endDate: '2031-08-01', owner: 'Max One' });
    put('campaigns', { id: 'K2', name: 'Spring', status: 'Active', startDate: '2031-04-01', endDate: '2031-06-20', owner: 'Max One' });
    put('crm_leads', { id: 'L1', company: 'School A', status: 'New', owner: 'Max One', createdAt: '2031-06-12T08:00:00Z' });
    put('crm_leads', { id: 'L2', company: 'School B', status: 'Proposal', owner: 'Max One', createdAt: '2031-05-01T08:00:00Z', lastContacted: '2031-05-20T08:00:00Z' });
    put('crm_leads', { id: 'L3', company: 'School C', status: 'Closed Won', owner: 'Max One', createdAt: '2031-05-01T08:00:00Z' });
    expect(heard(daily('marketing'))).toEqual({
      'request:R1:2031-06-17:soon': ['mk.one'], 'request:R2:2031-06-12:late': ['mk.head', 'mk.one'], 'post:S1:2031-06-14:late': ['mk.head', 'mk.one'],
      'start:K1:2031-06-18': ['mk.head'], 'end:K2:2031-06-20': ['mk.one'], 'lead:L1:new': ['mk.one'], 'lead:L2:2031-05-20': ['mk.one'],
    });
  });
});

describe('one alert for all', () => {
  const finding = (key: string, late = false): Finding => ({ dept: 'finance', key, users: ['fin.one'], late, en: `Bill ${key}`, ar: `فاتورة ${key}`, link: `/finance/payables?open=${key}` });
  it('puts everything of one department in one line, late first, three by name', () => {
    const text = alertText('finance', [finding('1'), finding('2', true), finding('3'), finding('4'), finding('5')]);
    expect(text.title.en).toBe('Financial Resources: 5 things to look at, 1 late');
    expect(text.said.en).toBe('Bill 2; Bill 1; Bill 3; and 2 more.');
    expect(text.said.ar).toContain('فاتورة 2');
    expect(text.link).toBe('/finance/payables?open=2');
  });
  it('tells each thing once, and later only what is new', async () => {
    expect(await sendFindings(db, [finding('1'), finding('2')], now, PEOPLE)).toBe(1);
    expect(await sendFindings(db, [finding('1'), finding('2')], now, PEOPLE)).toBe(0);
    expect(await sendFindings(db, [finding('1'), finding('3')], now, PEOPLE)).toBe(1);
    const got = await listNotifications('fin.one', false);
    expect(got).toHaveLength(2);
    expect(got.some(row => String(row.message).includes('Bill 3') && !String(row.message).includes('Bill 1'))).toBe(true);
  });
  it('opens the page only for a person who may open it, and the own alerts for others', async () => {
    const event = { ...finding('9'), dept: 'events', link: '/events/all?open=9', users: ['ev.one', 'fin.one', 'gm'] };
    expect(await sendFindings(db, [event], now, PEOPLE)).toBe(3);
    const link = async (user: string) => (await listNotifications(user, false))[0].link;
    expect([await link('ev.one'), await link('gm'), await link('fin.one')]).toEqual(['/events/all?open=9', '/events/all?open=9', '/notifications']);
  });
  it('stays quiet for a department the person muted', async () => {
    db.run('INSERT INTO workspace_records (id, kind, owner, data, createdAt) VALUES (?,?,?,?,?)', ['alerts:fin.one', 'alerts', 'fin.one', JSON.stringify({ muted: ['Finance'] }), now]);
    expect(await sendFindings(db, [finding('1')], now, PEOPLE)).toBe(0);
  });
  it('gives the general manager what belongs to a department without a manager', () => {
    put('supplier_invoices', { id: 'x', invoiceNo: 'S', date: '2031-05-01', dueDate: '2031-06-10', status: 'Approved', totalAmount: 100, paidAmount: 0 });
    expect(dailyFindings(db, PEOPLE.filter(one => one.dept !== 'Finance'), today)[0].users).toEqual(['gm']);
  });
  it('has a name for each source in the alert settings', () => { expect(alertSource({ type: 'administration' })).toBe('Administration'); });
});

describe('Leave against planned work', () => {
  const away = (id: string, empId: string, status = 'Approved') => put('leave_requests', { id, empId, empName: 'Rob Ranger', type: 'Annual', from: '2031-06-20', to: '2031-06-24', status });
  it('tells the supervisors about a planned shift on a day of approved leave', () => {
    const shift = { destId: 'S1', destName: 'Wadi One', rangerId: 'E1', rangerName: 'Rob Ranger', startTime: '06:00', status: 'Planned' };
    put('destination_assignments', { ...shift, id: 'in', scheduledDate: '2031-06-21' });
    put('destination_assignments', { ...shift, id: 'out', scheduledDate: '2031-06-25' });
    put('destination_assignments', { ...shift, id: 'off', scheduledDate: '2031-06-21', status: 'Cancelled' });
    away('L1', 'E1', 'Pending');
    expect(watch('destination')).toEqual([]);
    away('L1', 'E1');
    expect(heard(watch('destination'))).toEqual({ 'away:in:2031-06-20': ['de.head', 'de.sup'] });
    expect(watch('destination')[0].en).toBe('On approved leave on the day of a shift: Rob Ranger (Wadi One), 21 Jun');
  });
  it('tells the leader and the head of a mission about a member on leave', () => {
    put('employees', { id: 'E1', name: 'Rob Ranger', dept: 'Exploration', status: 'Active' });
    const mission = { title: 'Cave survey', teamLead: 'Lou Lead', startDate: '2031-06-18', endDate: '2031-06-20', data: JSON.stringify({ leaderId: 'E9', memberIds: ['E1'] }) };
    put('exploration_missions', { ...mission, id: 'M1', status: 'Approved' });
    put('exploration_missions', { ...mission, id: 'M2', status: 'Completed' });
    away('L1', 'E1');
    expect(heard(watch('exploration'))).toEqual({ 'away:M1:E1:2031-06-20': ['ex.head', 'ex.lead'] });
  });
});

describe('A closed site', () => {
  const close = (more = {}) => put('warnings', { id: 'W', destId: 'S1', destName: 'Wadi One', accessRestriction: 'Close site', status: 'Active', dateIdentified: today, ...more });
  beforeEach(() => {
    put('destinations', { id: 'S1', name: 'Wadi One', status: 'Active', lastInspection: '2031-06-10' });
    put('events', { id: 'V1', title: 'Night Run', venue: 'wadi one ', startDate: '2031-06-28', status: 'Planned', eventManager: 'Eva One' });
    put('events', { id: 'V2', title: 'Far Run', venue: 'Wadi One', startDate: '2031-09-28', status: 'Planned', eventManager: 'Eva One' });
    put('events', { id: 'V3', title: 'Booked Run', venue: 'To be decided', startDate: '2031-06-20', status: 'Planned', eventManager: 'Eva One' });
    put('venue_bookings', { id: 'B', eventId: 'V3', venueName: 'Wadi One', startDate: '2031-06-20', status: 'Confirmed' });
    put('events', { id: 'V4', title: 'Hall Night', venue: 'Town Hall', startDate: '2031-06-20', status: 'Planned', eventManager: 'Eva One' });
    put('permits', { id: 'P1', type: 'Camping', company: 'Sea Club', status: 'Issued', issuedDate: '2031-01-01', expiryDate: '2031-12-31', data: JSON.stringify({ sites: ['Wadi One'] }) });
    put('permits', { id: 'P2', type: 'Camping', company: 'Old Club', status: 'Issued', issuedDate: '2030-01-01', expiryDate: '2030-12-31', data: JSON.stringify({ sites: ['Wadi One'] }) });
    put('exploration_sites', { id: 'X1', name: 'Upper Wadi', data: JSON.stringify({ destId: 'S1' }) });
    put('exploration_missions', { id: 'M1', title: 'Cave survey', status: 'Approved', teamLead: 'Lou Lead', startDate: '2031-06-18', endDate: '2031-06-20', data: JSON.stringify({ siteId: 'X1' }) });
    put('training_batches', { id: 'T1', name: 'Rope day', courseName: 'Ropes', venue: 'Wadi One', startDate: '2031-06-19', endDate: '2031-06-19', status: 'Planned' });
  });
  const all = () => heard(watchFindings(db, PEOPLE, today, now).filter(item => item.key.startsWith('closed:')));
  it('is heard by the events, permits, missions and training that need the place', () => {
    expect(all()).toEqual({});
    close();
    expect(all()).toEqual({ 'closed:W:V1': ['ev.one', 'mk.head'], 'closed:W:V3': ['ev.one', 'mk.head'], 'closed:W:P1': ['se.one'], 'closed:W:M1': ['ex.head', 'ex.lead'], 'closed:W:T1': ['tr.head'] });
  });
  it('counts from its first day, and ends when the site is open again', () => {
    close({ dateIdentified: '2031-06-25' });
    expect(Object.keys(all()).sort()).toEqual(['closed:W:P1', 'closed:W:V1']);
    close({ status: 'Closed' });
    expect(all()).toEqual({});
    close({ status: 'Active', accessRestriction: 'Limited access' });
    expect(all()).toEqual({});
  });
});

describe('Somebody who leaves', () => {
  const resign = (more = {}) => put('hr_service_requests', { id: 'R1', empId: 'E5', empName: 'Max One', dept: 'Marketing', type: 'Resignation', status: 'Manager Approved', submittedDate: '2031-06-01', managerApproval: JSON.stringify({ by: 'Mia Head', date: '2031-06-14' }), ...more });
  const leaving = () => heard(watchFindings(db, PEOPLE, today, now).filter(item => item.key.startsWith('leaver:')));
  beforeEach(() => { ensureLifecycle(db); db.run('DELETE FROM hr_lifecycle_reviews'); });
  it('is private until the manager approves, then IT, Assets, Finance and HR each hear their part', () => {
    resign({ status: 'Pending' });
    expect(leaving()).toEqual({});
    resign();
    expect(leaving()).toEqual({ 'leaver:R1:IT:new': ['it.head'], 'leaver:R1:Assets:new': ['as.head'], 'leaver:R1:Finance:new': ['fin.head'], 'leaver:R1:Documents:new': ['hr.head'] });
  });
  it('stops for a part that is cleared, and tells HR too after a week', () => {
    resign({ managerApproval: JSON.stringify({ by: 'Mia Head', date: '2031-06-09' }) });
    for (const kind of ['IT', 'Assets', 'Documents']) put('hr_lifecycle_reviews', { id: kind, empId: 'E5', requestId: 'R1', kind: `Resignation ${kind}`, decision: 'Cleared' });
    expect(leaving()).toEqual({ 'leaver:R1:Finance:late': ['fin.head', 'hr.head'] });
  });
  it('shows HR the four parts, what is done, and how long the others wait', () => {
    db.run("DELETE FROM employees WHERE id = 'E5'");
    put('employees', { id: 'E5', name: 'Max One', dept: 'Marketing', status: 'Active' });
    put('assets', { id: 'HELD', name: 'Radio', status: 'Active', assignedEmp: 'E5', custodian: 'Max One' });
    resign({ status: 'Pending' });
    expect(exitChecklist(db, today)).toEqual([]);
    resign({ managerApproval: JSON.stringify({ by: 'Mia Head', date: '2031-06-08' }) });
    put('hr_lifecycle_reviews', { id: 'D', empId: 'E5', requestId: 'R1', kind: 'Resignation Documents', decision: 'Cleared' });
    expect(exitChecklist(db, today)).toEqual([{ id: 'R1', name: 'Max One', dept: 'Marketing', parts: [
      { part: 'Documents', done: true, days: 8, late: false, held: 0 }, { part: 'IT', done: false, days: 8, late: true, held: 0 },
      { part: 'Assets', done: false, days: 8, late: true, held: 1 }, { part: 'Finance', done: false, days: 8, late: true, held: 0 }] }]);
    resign({ status: 'Completed' });
    expect(exitChecklist(db, today)).toEqual([]);
    db.run("DELETE FROM assets WHERE id = 'HELD'"); db.run("DELETE FROM employees WHERE id = 'E5'");
  });
  it('tells IT about an ERP account that is still open for somebody who left', () => {
    put('employees', { id: 'E5', name: 'Max One', dept: 'Marketing', status: 'Resigned' });
    expect(heard(daily('it'))).toEqual({ 'account:mk.one': ['it.head'] });
    put('employees', { id: 'E6', name: 'Max One', dept: 'Marketing', status: 'Active' });
    expect(daily('it')).toEqual([]);
  });
});
