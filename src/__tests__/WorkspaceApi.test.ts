import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Database } from 'sql.js';
import { NextRequest } from 'next/server';

const state = vi.hoisted(() => {
  // A new, empty database: the lines below do not depend on anybody's data.
  const { mkdtempSync } = process.getBuiltinModule('node:fs');
  process.env.ERP_DATA_DIR = mkdtempSync(process.getBuiltinModule('node:path').join(process.env.ERP_DATA_DIR!, 'erp-test-data-ws-'));
  return { username: 'emp' };
});
const PEOPLE: Record<string, { name: string; role: string; dept: string }> = {
  emp: { name: 'Emma Staff', role: 'Employee', dept: 'Services' }, bob: { name: 'Bob Other', role: 'Employee', dept: 'Services' }, sam: { name: 'Sam Head', role: 'Manager', dept: 'Services' },
};
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({ username: state.username, user: { username: state.username, ...PEOPLE[state.username] } });
  return { authenticate, authenticateCsrf: authenticate };
});
vi.mock('@/lib/user-auth', async load => ({ ...await load<object>(), listResolvedUsernames: async () => Object.keys(PEOPLE), resolveSystemUser: async (username: string) => ({ username, status: 'Active', ...PEOPLE[username] }) }));

import { GET } from '@/app/api/workspace/pages/route';
import { PATCH } from '@/app/api/my-tasks/[id]/route';
import { GET as REMIND } from '@/app/api/my-tasks/reminders/route';
import { addNotification } from '@/lib/notification-store';
import { getDb } from '@/lib/db';
import { recordNotification, saveTask } from '@/lib/my-task-store';
import { emptyExtension } from '@/lib/my-tasks';
import type { MyTask } from '@/types/my-tasks';

type Item = Record<string, unknown>;
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
const days = (n: number) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);
let db: Database;
const task = (id: string, more: Partial<MyTask>): MyTask => ({
  id, title: id, description: '', status: 'Not Started', priority: 'Medium', assignedTo: 'emp', assignedToName: 'Emma Staff', assignedBy: 'emp', assignedByName: 'Emma Staff', dept: 'Services', startDate: '', dueDate: days(3), progress: 0, parentId: '',
  subtasks: [], comments: [], attachments: [], extension: emptyExtension(), recurrence: 'None', createdBy: 'emp', createdByName: 'Emma Staff', createdAt: today, updatedAt: today, completedAt: '', auditTrail: [], ...more,
});
async function read(who: string, page = 'planner') {
  state.username = who;
  const response = await GET(new NextRequest('http://localhost/api/workspace/pages?page=' + page));
  const body = await response.json();
  return { status: response.status, body, items: (body.items || []) as Item[], meetings: (body.meetings || []) as Item[] };
}
const patch = async (who: string, id: string, body: object) => { state.username = who; return (await PATCH(new NextRequest('http://localhost/api/my-tasks/' + id, { method: 'PATCH', body: JSON.stringify(body) }), { params: Promise.resolve({ id }) })).status; };

beforeAll(async () => {
  db = await getDb();
  await saveTask(task('T-own', {}));
  await saveTask(task('T-given', { assignedBy: 'sam', assignedByName: 'Sam Head', createdBy: 'sam', dueDate: days(-1) }));
  await saveTask(task('T-bob', { assignedTo: 'bob', assignedToName: 'Bob Other', createdBy: 'bob', assignedBy: 'bob' }));
  await saveTask(task('T-old', { status: 'Completed', completedAt: days(-60) + 'T08:00:00Z' }));
  await saveTask(task('T-cancelled', { status: 'Cancelled' }));
  db.run("INSERT INTO projects (id, name, status) VALUES ('P1', 'Trail signs', 'Active'), ('P2', 'Gone', 'Active')");
  if (!(db.exec('PRAGMA table_info(projects)')[0].values.some(column => column[1] === 'isDeleted'))) db.run('ALTER TABLE projects ADD COLUMN isDeleted INTEGER');
  db.run("UPDATE projects SET isDeleted = 1 WHERE id = 'P2'");
  const project = (id: string, on: string, who: string, status: string) => db.run('INSERT INTO project_tasks (id, projectId, name, assignee, endDate, status, priority) VALUES (?,?,?,?,?,?,?)', [id, on, id, who, days(1), status, 'High']);
  project('PT-mine', 'P1', 'Emma Staff', 'In Progress');
  project('PT-review', 'P1', 'emp', 'Under Review');
  project('PT-bob', 'P1', 'Bob Other', 'In Progress');
  project('PT-gone', 'P2', 'Emma Staff', 'In Progress');
  const ask = (id: string, data: object) => db.run('INSERT INTO requests (id, data) VALUES (?, ?)', [id, JSON.stringify({ id, title: id, serviceId: 'S1', targetDept: 'IT', ...data })]);
  ask('R-answer', { submittedBy: 'emp', status: 'On Hold' });
  ask('R-rate', { submittedBy: 'emp', status: 'Completed', doneAt: today });
  ask('R-do', { submittedBy: 'bob', assignedTo: 'emp', status: 'In Progress', dueDate: today });
  ask('R-bob', { submittedBy: 'bob', status: 'On Hold' });
  db.run("INSERT INTO admin_meetings (id, title, date, time, organizer, attendees, status) VALUES ('M1','Weekly','" + today + "','10:00','Sam Head','Emma Staff, Bob Other','Scheduled'), ('M2','Private','" + today + "','11:00','Sam Head','Bob Other','Scheduled')");
});
afterAll(() => { state.username = 'emp'; });

describe('My Tasks', () => {
  const ids = (items: Item[]) => items.map(item => item.id);
  it('brings the work of one person from every register, and nothing of anybody else', async () => {
    const { items, meetings } = await read('emp');
    expect(ids(items).sort()).toEqual(['T-given', 'T-own', 'answer:R-answer', 'project:PT-mine', 'project:PT-review', 'rate:R-rate', 'request:R-do'].sort());
    expect(meetings.map(m => m.id)).toEqual(['M1']);
    expect((await read('bob')).items.map(i => i.id)).toEqual(expect.arrayContaining(['T-bob', 'project:PT-bob', 'answer:R-bob']));
    expect(JSON.stringify((await read('bob')).items)).not.toMatch(/T-own|PT-mine|R-answer/);
  });
  it('keeps the earliest due first and says what waits for others', async () => {
    const { items } = await read('emp');
    expect(ids(items).slice(0, 2)).toEqual(['T-given', 'request:R-do']);
    expect(items.find(i => i.id === 'project:PT-review')).toMatchObject({ state: 'Waiting', from: 'Projects', ref: 'Trail signs', own: false, task: false, url: '/projects/mytasks' });
    expect(items.find(i => i.id === 'T-given')).toMatchObject({ own: false, task: true, from: 'Sam Head' });
  });
  it('shows a task as done once it is finished in its own place', async () => {
    expect(await patch('bob', 'T-own', { status: 'Completed' })).toBe(403);
    expect(await patch('emp', 'T-own', { status: 'Completed' })).toBe(200);
    db.run("UPDATE requests SET data = json_set(data, '$.status', 'Completed', '$.doneAt', ?) WHERE id = 'R-do'", [today]);
    const { items } = await read('emp');
    for (const id of ['T-own', 'request:R-do']) expect(items.find(i => i.id === id)).toMatchObject({ state: 'Done', doneOn: today });
  });
  it('gives the manager a line when somebody asks for more time', async () => {
    expect(await patch('emp', 'T-given', { action: 'request-extension', requestedDue: days(5), reason: 'Waiting for paint' })).toBe(200);
    expect((await read('sam')).items.find(i => i.id === 'more-time:T-given')).toMatchObject({ approval: true, asked: 'Emma Staff', notes: 'Waiting for paint' });
    expect(ids((await read('emp')).items)).not.toContain('more-time:T-given');
  });
  it('puts an alert in the bell once', async () => {
    const alerts = async () => { state.username = 'sam'; return (await (await REMIND(new NextRequest('http://localhost/api/my-tasks/reminders'))).json()).alerts as { key: string; message: string }[]; };
    await recordNotification({ id: 'N1', eventKey: 'task-comment:T-given:sam', kind: 'task-comment', username: 'sam', channel: 'in-app', taskId: 'T-given', createdAt: new Date().toISOString(), data: JSON.stringify({ message: 'A new comment' }) });
    const first = await alerts();
    expect(first.map(a => a.key)).toContain('task-comment:T-given:sam');
    for (const a of first) await addNotification({ message: a.message, user: 'sam', requestId: `alert:${a.key}` }, 'sam');
    expect(await alerts()).toEqual([]);
  });
  it('knows only its own pages', async () => { expect((await read('emp', 'payslips')).status).toBe(400); });
});

describe('My Work Reports', () => {
  const add = (id: string, empId: string, more: object = {}) => db.run('INSERT INTO work_reports (id, empId, status, data) VALUES (?,?,?,?)', [id, empId, 'Draft', JSON.stringify({
    id, reportNo: id, periodType: 'monthly', periodKey: '2020-01', periodLabel: 'January 2020', periodStart: '2020-01-01', periodEnd: '2020-01-31', empId, empName: empId, managerUsername: 'sam', managerName: 'Sam Head',
    responsibilities: '', activities: '', achievements: '', pending: '', planned: '', attachments: [], status: 'Draft', history: [], revisionCount: 0, ...more })]);
  it('gives the own reports only, without the notes of Administration', async () => {
    add('WR-emp', 'emp', { status: 'Returned by Manager', returnReason: 'Add numbers', firstSubmittedAt: '2020-02-01T08:00:00Z', attachments: [{ name: 'a.pdf', size: 5, type: 'application/pdf', data: 'data:secret' }], history: [
      { action: 'Returned', comment: 'Add numbers', actorName: 'Sam Head', date: today, visibility: 'all' }, { action: 'Note', comment: 'internal words', actorName: 'Adam', date: today, visibility: 'internal' }] });
    add('WR-bob', 'bob', { status: 'Pending Manager Approval' });
    const { body } = await read('emp', 'reports');
    expect(body.reports).toHaveLength(1);
    expect(body.reports[0]).toMatchObject({ id: 'WR-emp', stage: 'Returned', reason: 'Add numbers', onTime: true, hours: null, files: [{ name: 'a.pdf', size: 5 }] });
    expect(JSON.stringify(body)).not.toMatch(/WR-bob|internal words|data:secret/);
    expect(body).toMatchObject({ reviews: 0, reviewer: false });
    expect((await read('sam', 'reports')).body).toMatchObject({ reviews: 1, reviewer: true });
  });
  it('fills a new report from the finished tasks and counts approved hours only', async () => {
    const monday = days(-((new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7));
    const sheet = (id: string, status: string, person: string) => db.run('INSERT INTO project_timesheets (id, projectId, taskId, person, weekStart, hours, status) VALUES (?,?,?,?,?,?,?)', [id, 'P1', 'PT-mine', person, monday, 6, status]);
    sheet('S1', 'Approved', 'emp'); sheet('S2', 'Submitted', 'emp'); sheet('S3', 'Approved', 'bob');
    await saveTask(task('Paint the gate', { status: 'Completed', completedAt: new Date().toISOString() }));
    const { body } = await read('emp', 'reports');
    const week = body.periods.find((p: Item) => p.type === 'weekly' && !p.last);
    expect(week.hours).toBe(6);
    expect(week.fill.responsibilities).toContain('- Paint the gate');
    expect(week.fill.pending).toContain('T-given');
    expect(week.fill.responsibilities).not.toContain('T-bob');
    add('WR-week', 'emp', { periodType: 'weekly', periodKey: week.key, periodStart: week.from, periodEnd: week.to, responsibilities: week.fill.responsibilities });
    const next = (await read('emp', 'reports')).body;
    const row = next.reports.find((r: Item) => r.id === 'WR-week');
    expect(row.filled).toBe(row.done);
    expect(row.done).toBeGreaterThan(0);
    // One report for each period.
    expect(next.periods.some((p: Item) => p.key === week.key)).toBe(false);
  });
});

describe('My HR & Pay', () => {
  it('reads the record of the account and nobody else, and says so when there is none', async () => {
    expect((await read('emp', 'hr')).body).toEqual({ linked: false });
    db.run('CREATE TABLE IF NOT EXISTS erp_users (username TEXT PRIMARY KEY, name TEXT, email TEXT, role TEXT, dept TEXT, managerUsername TEXT)');
    db.run("INSERT INTO erp_users (username, name, email, role, dept) VALUES ('emp','Emma Staff','emma@example.test','Employee','Services')");
    db.run("INSERT INTO employees (id, name, dept, email) VALUES ('E901','Emma Staff','Services','emma@example.test'), ('E902','Bob Other','Services','bob@example.test')");
    db.run("INSERT INTO payroll (id, empId, month, year, netPay, status) VALUES ('PE','E901','11',2026,7000,'Paid'), ('PD','E901','12',2026,7100,'Draft'), ('PB','E902','11',2026,8123,'Paid')");
    const { body } = await read('emp', 'hr&id=E902');
    expect(body).toMatchObject({ linked: true, id: 'E901', lastPay: { net: 7000, month: '2026-11' } });
    expect(JSON.stringify(body)).not.toMatch(/8123|7100|E902/);
  });
  it('knows no other page', async () => { expect((await read('emp', 'constructor')).status).toBe(400); });
});
