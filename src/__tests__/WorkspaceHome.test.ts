import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Database } from 'sql.js';
import { NextRequest } from 'next/server';

const state = vi.hoisted(() => {
  // A new, empty database: the lines below do not depend on anybody's data.
  const { mkdtempSync } = process.getBuiltinModule('node:fs');
  process.env.ERP_DATA_DIR = mkdtempSync(process.getBuiltinModule('node:path').join(process.env.ERP_DATA_DIR!, 'erp-test-data-home-'));
  return { username: 'emp' };
});
const PEOPLE: Record<string, { name: string; role: string; dept: string }> = {
  emp: { name: 'Emma Staff', role: 'Employee', dept: 'Services' }, bob: { name: 'Bob Other', role: 'Employee', dept: 'Services' },
  sam: { name: 'Sam Head', role: 'Manager', dept: 'Services' }, gina: { name: 'Gina Top', role: 'Manager', dept: 'Management' }, fay: { name: 'Fay Money', role: 'Manager', dept: 'Finance' },
};
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({ username: state.username, user: { username: state.username, email: `${state.username}@example.test`, ...PEOPLE[state.username] } });
  return { authenticate, authenticateCsrf: authenticate };
});
vi.mock('@/lib/user-auth', async load => ({ ...await load<object>(), listResolvedUsernames: async () => Object.keys(PEOPLE), resolveSystemUser: async (username: string) => ({ username, status: 'Active', email: `${username}@example.test`, ...PEOPLE[username] }) }));

import { GET as MANAGER_HOME } from '@/app/api/dashboard/home/route';
import { GET } from '@/app/api/workspace/pages/route';
import { getDb } from '@/lib/db';
import { ensureHrRelations } from '@/lib/hr-relations-store';
import { saveTask } from '@/lib/my-task-store';
import { emptyExtension } from '@/lib/my-tasks';
import type { HomeData } from '@/lib/workspace-home';
import { homeMonth, requestTrack } from '@/lib/workspace-rules';
import type { MyTask } from '@/types/my-tasks';

const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
const days = (n: number, from = today) => new Date(Date.parse(from) + n * 86400000).toISOString().slice(0, 10);
let db: Database;
const task = (id: string, more: Partial<MyTask>): MyTask => ({
  id, title: id, description: '', status: 'Not Started', priority: 'Medium', assignedTo: 'emp', assignedToName: 'Emma Staff', assignedBy: 'emp', assignedByName: 'Emma Staff', dept: 'Services', startDate: '', dueDate: days(3), progress: 0, parentId: '',
  subtasks: [], comments: [], attachments: [], extension: emptyExtension(), recurrence: 'None', createdBy: 'emp', createdByName: 'Emma Staff', createdAt: today, updatedAt: today, completedAt: '', auditTrail: [], ...more,
});
const home = async (who: string) => { state.username = who; return await (await GET(new NextRequest('http://localhost/api/workspace/pages?page=home'))).json() as HomeData; };
const ask = (id: string, data: object) => db.run('INSERT INTO requests (id, data) VALUES (?, ?)', [id, JSON.stringify({ id, title: id, serviceId: 'S1', targetDept: 'IT', submittedBy: 'emp', ...data })]);

beforeAll(async () => {
  db = await getDb();
  await saveTask(task('T-late', { dueDate: days(-1) }));
  await saveTask(task('T-today', { dueDate: today }));
  await saveTask(task('T-done', { status: 'Completed', dueDate: today, completedAt: today + 'T08:00:00Z' }));
  await saveTask(task('T-bob', { assignedTo: 'bob', assignedToName: 'Bob Other', createdBy: 'bob', assignedBy: 'bob' }));
  db.run('CREATE TABLE IF NOT EXISTS erp_users (username TEXT PRIMARY KEY, name TEXT, email TEXT, role TEXT, dept TEXT, managerUsername TEXT)');
  for (const who of ['emp', 'bob']) db.run('INSERT INTO erp_users (username, name, email, role, dept) VALUES (?,?,?,?,?)', [who, PEOPLE[who].name, `${who}@example.test`, PEOPLE[who].role, PEOPLE[who].dept]);
  db.run("INSERT INTO employees (id, name, dept, email, status) VALUES ('E1','Emma Staff','Services','emp@example.test','Active'), ('E2','Bob Other','Services','bob@example.test','Active')");
  db.run('INSERT INTO attendance (id, empId, empName, date, checkIn, status) VALUES (?,?,?,?,?,?), (?,?,?,?,?,?)', ['A1', 'E1', 'Emma Staff', today, '07:52', 'Present', 'A2', 'E2', 'Bob Other', today, '09:30', 'Late']);
  db.run('INSERT INTO leave_balances (id, empId, year, annual) VALUES (?,?,?,?)', ['B1', 'E1', today.slice(0, 4), JSON.stringify({ total: 30, used: 12, pending: 0 })]);
  db.run('INSERT INTO leave_requests (id, empId, empName, type, status, "from", "to", days, appliedDate) VALUES (?,?,?,?,?,?,?,?,?), (?,?,?,?,?,?,?,?,?)',
    ['L1', 'E1', 'Emma Staff', 'Annual Leave', 'Approved', days(20), days(24), 5, days(-2), 'L2', 'E1', 'Emma Staff', 'Annual Leave', 'Manager Approved', days(60), days(61), 2, today]);
  db.run('INSERT INTO employee_documents (id, empId, name, category, expiryDate, status) VALUES (?,?,?,?,?,?)', ['D1', 'E1', 'First aid certificate', 'Certificate', days(12), 'Valid']);
  db.run('INSERT INTO admin_meetings (id, title, date, time, location, organizer, attendees, status) VALUES (?,?,?,?,?,?,?,?), (?,?,?,?,?,?,?,?)',
    ['M1', 'Weekly', today, '10:00', 'Room 2', 'Sam Head', 'Emma Staff', 'Scheduled', 'M2', 'Private', today, '11:00', '', 'Sam Head', 'Bob Other', 'Scheduled']);
  ask('R-approve', { status: 'Submitted', chain: ['Manager', 'Department head'], waitingFor: 'Department head', dueDate: days(2), sentAt: days(-1) });
  ask('R-doing', { status: 'In Progress', chain: [], assignedTo: 'bob', sentAt: days(-2) });
  ask('R-bob', { status: 'Submitted', submittedBy: 'bob' });
  // Two older requests, from before the catalogue: one waits for Sam's yes, one is Bob's to do.
  ask('R-yes', { serviceId: undefined, submittedBy: 'gina', status: 'Pending Manager Approval', managerApproval: 'Pending', managerName: 'Sam Head' });
  ask('R-task', { serviceId: undefined, submittedBy: 'gina', status: 'In Progress', assignedOfficer: 'bob', dueDate: days(1) });
  ask('R-closed', { serviceId: undefined, submittedBy: 'gina', status: 'Completed', assignedOfficer: 'bob' });
  ask('R-old', { status: 'Completed', doneAt: days(-60) });
  ensureHrRelations(db);
  const notice = (id: string, more: object) => db.run('INSERT INTO hr_announcements (id, data, version) VALUES (?,?,1)', [id, JSON.stringify({ id, reference: id, version: 1, author: 'hr1', authorName: 'Hana HR', title: id, body: 'text', category: 'Circular', status: 'Published', audience: 'All Employees', departments: [], priority: 'Normal', requiresAcknowledgement: false, publishAt: '', expiresAt: '', reviewer: '', reviewerName: '', reviewComment: '', publishedAt: today, updatedAt: today, createdAt: today, history: [], ...more })]);
  notice('N-must', { requiresAcknowledgement: true });
  notice('N-new', {});
});

describe('the Home of an employee', () => {
  it('counts the same open work as My Tasks', async () => {
    const data = await home('emp');
    expect(data.items.map(item => item.id).slice(0, 2)).toEqual(['T-late', 'T-today']);
    expect(data.items.some(item => item.state === 'Done' || item.id === 'T-bob')).toBe(false);
  });
  it('keeps older requests in the work of the person who has them', async () => {
    expect((await home('sam')).items.find(item => item.ref === 'R-yes')).toMatchObject({ approval: true, url: '/requests?open=R-yes' });
    expect((await home('bob')).items.filter(item => /^R-(yes|task|closed)/.test(item.ref)).map(item => [item.ref, item.due, !!item.approval])).toEqual([['R-task', days(1), false]]);
  });
  it('puts the day in order: checked in, meetings, then what is due', async () => {
    const { day } = await home('emp');
    expect(day.map(line => [line.kind, line.time, line.title])).toEqual([['check-in', '07:52', ''], ['Meeting', '10:00', 'Weekly'], ['due', '', 'T-today']]);
    expect(day[0].late).toBe(false);
    expect((await home('bob')).day[0]).toMatchObject({ kind: 'check-in', time: '09:30', late: true });
  });
  it('shows the leave left, the next approved leave and the paper that runs out', async () => {
    const data = await home('emp');
    expect(data.leave).toEqual({ left: 18, total: 30 });
    expect(data.nextLeave).toEqual({ from: days(20), to: days(24) });
    expect(data.papers).toEqual([{ id: 'doc:D1', title: 'First aid certificate', days: 12 }]);
  });
  it('gives no leave figure when HR has set none', async () => {
    const data = await home('bob');
    expect(data.linked).toBe(true);
    expect(data.leave).toBeNull();
  });
  it('says so when the account has no employee record', async () => {
    expect(await home('gina')).toMatchObject({ linked: false, leave: null, papers: [], nextLeave: null });
  });
  it('lists the notice to confirm first', async () => {
    expect((await home('emp')).notices.map(n => [n.id, n.must])).toEqual([['notice:N-must', true], ['notice:N-new', false]]);
  });
  it('follows only the own requests and shows where each one is', async () => {
    const { requests } = await home('emp');
    expect(requests.map(r => r.ref).sort()).toEqual(['L2', 'R-approve', 'R-doing']);
    expect(requests.find(r => r.ref === 'R-approve')).toMatchObject({ steps: ['Sent', 'Manager', 'Department head', 'In progress', 'Done'], at: 2, due: days(2) });
    expect(requests.find(r => r.ref === 'R-doing')).toMatchObject({ steps: ['Sent', 'In progress', 'Done'], at: 1, holder: 'Bob Other' });
    expect(requests.find(r => r.ref === 'L2')).toMatchObject({ steps: ['Sent', 'Manager', 'HR', 'Done'], at: 2, holder: 'HR' });
  });
  it('keeps nothing of another person', async () => { expect(JSON.stringify(await home('emp'))).not.toMatch(/T-bob|R-bob|Private|09:30/); });
});

describe('the calculations', () => {
  it('compares the month with the one before and leaves on time empty when nothing had a date', () => {
    const done = (doneOn: string, due: string) => ({ id: doneOn + due, title: '', from: '', ref: '', due, priority: '', state: 'Done' as const, doneOn, url: '', own: true });
    expect(homeMonth([done('2026-12-02', '2026-12-05'), done('2026-12-09', '2026-12-08'), done('2026-12-10', ''), done('2026-11-30', '2026-11-30')], '2026-12-27')).toEqual({ done: 3, before: 1, onTime: 50 });
    expect(homeMonth([done('2026-12-10', '')], '2026-12-27')).toEqual({ done: 1, before: 0, onTime: null });
    expect(homeMonth([done('2026-12-31', ''), done('2027-01-02', '')], '2027-01-03')).toEqual({ done: 1, before: 1, onTime: null });
  });
  it('knows the step of a request in every state', () => {
    const at = (r: Record<string, unknown>) => { const t = requestTrack(r); return [t.steps[t.at], t.end]; };
    expect(at({ status: 'Submitted', chain: ['Manager'], waitingFor: 'Manager' })).toEqual(['Manager', '']);
    expect(at({ status: 'On Hold', chain: ['Manager'] })).toEqual(['In progress', '']);
    expect(at({ status: 'Returned for Correction', chain: ['Manager'] })).toEqual(['Sent', '']);
    expect(at({ status: 'Completed', chain: ['Manager'] })).toEqual(['Done', '']);
    expect(at({ status: 'Rejected', chain: ['Manager'] })).toEqual(['Sent', 'Rejected']);
    // An older request without a chain waits for an approval.
    expect(requestTrack({ status: 'Pending Manager Approval' })).toEqual({ steps: ['Sent', 'Approval', 'In progress', 'Done'], at: 1, end: '' });
  });
});

describe('the Home of a manager', () => {
  const read = async (who: string) => { state.username = who; return await (await MANAGER_HOME(new NextRequest('http://localhost/api/dashboard/home'))).json(); };
  beforeAll(() => {
    db.run("INSERT INTO finance_budgets (id, dept, fiscalYear, allocated, spent, status) VALUES ('FB1','Services',?,1000,0,'Active'), ('FB2','Finance',?,50000,0,'Active')", [today.slice(0, 4), today.slice(0, 4)]);
    db.run("INSERT INTO leave_requests (id, empId, empName, dept, type, status, appliedDate) VALUES ('L-far','E9','Zed Far','Finance','Annual Leave','Pending',?)", [today]);
  });
  it('shows a department manager the own department only', async () => {
    const data = await read('sam');
    expect(data.scope).toBe('unit');
    expect(JSON.stringify(data)).not.toMatch(/Zed Far|50000/);
  });
  it('shows the whole centre to the organization only', async () => { expect((await read('gina')).scope).toBe('centre'); });
});
