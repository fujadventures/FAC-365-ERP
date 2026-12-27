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
  emp: { name: 'Emma Staff', role: 'Employee', dept: 'Services' }, bob: { name: 'Bob Other', role: 'Employee', dept: 'Services' }, sam: { name: 'Sam Head', role: 'Manager', dept: 'Services' }, hana: { name: 'Hana HR', role: 'Employee', dept: 'HR' },
};
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({ username: state.username, user: { username: state.username, ...PEOPLE[state.username] } });
  return { authenticate, authenticateCsrf: authenticate };
});
vi.mock('@/lib/user-auth', async load => ({ ...await load<object>(), listResolvedUsernames: async () => Object.keys(PEOPLE), resolveSystemUser: async (username: string) => ({ username, status: 'Active', email: `${username}@example.test`, ...PEOPLE[username] }) }));

import { POST as NOTICE } from '@/app/api/hr/announcements/route';
import { GET as SEARCH } from '@/app/api/search/route';
import { BRIDGE_TABLES } from '@/lib/table-access';
import { GET as BELL } from '@/app/api/sync/notifs/route';
import { POST } from '@/app/api/workspace/records/route';
import { GET } from '@/app/api/workspace/pages/route';
import { PATCH } from '@/app/api/my-tasks/[id]/route';
import { GET as REMIND } from '@/app/api/my-tasks/reminders/route';
import { addNotification } from '@/lib/notification-store';
import { getDb } from '@/lib/db';
import { ensureHrRelations } from '@/lib/hr-relations-store';
import { dailyJourneys, sendDailyUpdates } from '@/lib/workspace-jobs';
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

/** One change in My workspace. */
async function change(who: string, body: object) {
  state.username = who;
  const response = await POST(new NextRequest('http://localhost/api/workspace/records', { method: 'POST', body: JSON.stringify({ operationId: crypto.randomUUID(), ...body }) }));
  return { status: response.status, body: await response.json() };
}

describe('My Calendar', () => {
  const entry = { action: 'entry-add', title: 'Dentist', kind: 'Appointment', from: today, to: today, start: '10:30', end: '11:30', notes: 'private words' };
  beforeAll(() => {
    db.run("INSERT INTO employees (id, name, dept, email, status) VALUES ('E3','Ida Far','IT','ida@example.test','Active')");
    db.run('CREATE TABLE IF NOT EXISTS erp_users (id TEXT PRIMARY KEY, username TEXT, email TEXT)');
    const leave = (id: string, emp: string, name: string, status: string, from: string) => db.run('INSERT INTO leave_requests (id, empId, empName, type, reason, status, startDate, endDate) VALUES (?,?,?,?,?,?,?,?)', [id, emp, name, 'Sick Leave', 'secret reason', status, from, from]);
    leave('L1', 'E902', 'Bob Other', 'Approved', today); leave('L2', 'E3', 'Ida Far', 'Approved', today); leave('L3', 'E902', 'Bob Other', 'Pending', days(3));
    db.run("INSERT INTO admin_meetings (id, title, date, time, organizer, status, data) VALUES ('M3','Planning','" + days(1) + "','09:00','Sam Head','Scheduled','" + JSON.stringify({ participants: ['Emma Staff'], endTime: '09:20' }) + "'), ('M4','Dropped','" + days(1) + "','09:00','Emma Staff','Cancelled',NULL)");
    db.run("INSERT INTO services_records (id, kind, data, createdAt) VALUES ('INS-1','inspection','" + JSON.stringify({ inspector: 'Emma Staff', holder: 'Trail Co', site: 'Wadi A', date: days(2), status: 'Scheduled' }) + "',''), ('INS-2','inspection','" + JSON.stringify({ inspector: 'Bob Other', holder: 'Other Co', date: days(2) }) + "','')");
  });
  it('shows the own items from every register, and a colleague only as away', async () => {
    const { body, items } = await read('emp', 'calendar');
    expect(items.filter(i => i.kind !== 'Team away').map(i => i.id).sort()).toEqual(['inspection:INS-1', 'meeting:M1', 'meeting:M3']);
    expect(items.find(i => i.id === 'meeting:M1')).toMatchObject({ start: '10:00', end: '11:00', assumed: true, people: 'Sam Head, Bob Other', status: 'Today' });
    expect(items.find(i => i.id === 'meeting:M3')).toMatchObject({ end: '09:20', assumed: false });
    expect(items.filter(i => i.kind === 'Team away').map(i => i.title)).toEqual(['Bob Other']);
    expect(JSON.stringify(body)).not.toMatch(/Sick|secret reason|Other Co|Ida Far/);
  });
  it('keeps an own entry private and marks the clash', async () => {
    const added = await change('emp', entry);
    expect(added.status).toBe(200);
    const { items } = await read('emp', 'calendar');
    expect(items.find(i => i.id === added.body.id)).toMatchObject({ own: true, status: 'Clash', clashes: ['Weekly'] });
    for (const who of ['bob', 'sam']) expect(JSON.stringify((await read(who, 'calendar')).body)).not.toMatch(/Dentist|private words/);
    expect(JSON.stringify(db.exec("SELECT * FROM workspace_audit_log UNION ALL SELECT id, action, module, target, actor, details, '' FROM admin_audit_logs WHERE module = 'my-workspace'"))).not.toMatch(/Dentist|private words/);
    // Nobody else can change or delete it, and nobody can write under another name.
    expect((await change('bob', { ...entry, action: 'entry-edit', id: added.body.id, title: 'Taken' })).status).toBe(404);
    expect((await change('sam', { action: 'entry-delete', id: added.body.id })).status).toBe(404);
    await change('bob', { ...entry, title: 'Bob entry', owner: 'emp', username: 'emp' });
    expect(JSON.stringify((await read('emp', 'calendar')).body)).not.toContain('Bob entry');
    expect((await change('emp', { ...entry, action: 'entry-edit', id: added.body.id, start: '12:00', end: '13:00' })).status).toBe(200);
    expect((await read('emp', 'calendar')).items.find(i => i.id === added.body.id)).toMatchObject({ status: 'Today', clashes: [] });
    expect((await change('emp', { action: 'entry-delete', id: added.body.id })).status).toBe(200);
    expect((await read('emp', 'calendar')).items.some(i => i.own)).toBe(false);
  });
  it('saves one press once and refuses times that make no sense', async () => {
    const operationId = crypto.randomUUID();
    await change('emp', { ...entry, operationId, title: 'Once' }); await change('emp', { ...entry, operationId, title: 'Once' });
    expect((await read('emp', 'calendar')).items.filter(i => i.title === 'Once')).toHaveLength(1);
    for (const bad of [{ title: '' }, { kind: 'Leave' }, { from: '2026-02-30' }, { to: days(-1) }, { end: '' }, { end: '09:00' }, { to: days(200) }]) expect((await change('emp', { ...entry, ...bad })).status, JSON.stringify(bad)).toBe(400);
  });
});

describe('Announcements & Alerts', () => {
  const notice = (id: string, more: object = {}) => db.run('INSERT INTO hr_announcements (id, data, version) VALUES (?,?,1)', [id, JSON.stringify({ id, reference: id, version: 1, author: 'hr1', authorName: 'Hana HR', title: id, body: 'text', category: 'Circular', status: 'Published', audience: 'All Employees', departments: [], priority: 'Normal', requiresAcknowledgement: false, publishAt: '', expiresAt: '', reviewer: '', reviewedBy: '', reviewNote: 'inner note', replacesId: '', history: [], createdAt: today, updatedAt: today, publishedAt: today + 'T05:00:00.000Z', ...more })]);
  const status = async (who: string, id: string) => (await read(who, 'updates')).items.find(i => i.id === id)?.status;
  const bell = async (who: string) => { state.username = who; return ((await (await BELL(new NextRequest('http://localhost/api/sync/notifs'))).json()) as Item[]).filter(n => !n.muted).map(n => n.id); };
  beforeAll(async () => {
    ensureHrRelations(db);
    notice('N-plain'); notice('N-must', { requiresAcknowledgement: true }); notice('N-safe', { category: 'Safety Notice' });
    notice('N-draft', { status: 'Draft' }); notice('N-it', { audience: 'Departments', departments: ['IT'] }); notice('N-old', { expiresAt: '2020-01-01T00:00:00.000Z' });
    await addNotification({ id: 'A-exp', user: 'emp', type: 'exploration', title: 'Debrief is due', message: 'Debrief is due: M1' }, 'system');
    await addNotification({ id: 'A-safe', user: 'emp', type: 'exploration', title: 'Team needs you', message: 'Team needs you: M1' }, 'system');
    await addNotification({ id: 'A-bob', user: 'bob', type: 'services', title: 'Permit issued', message: 'Permit issued: bob only' }, 'system');
  });
  it('lists the notices sent to the person and their own alerts', async () => {
    const { body, items } = await read('emp', 'updates');
    expect(items.map(i => i.id).sort()).toEqual(['A-exp', 'A-safe', 'notice:N-must', 'notice:N-plain', 'notice:N-safe']);
    expect(items[0]).toMatchObject({ id: 'notice:N-must', status: 'Must confirm', needs: 'Confirm' });
    expect(items.filter(i => i.kind === 'Safety').map(i => i.id).sort()).toEqual(['A-safe', 'notice:N-safe']);
    expect(JSON.stringify(body)).not.toMatch(/bob only|inner note|example\.test/);
  });
  it('confirms a notice for the caller only', async () => {
    state.username = 'emp';
    const confirm = (id: string) => NOTICE(new NextRequest('http://localhost/api/hr/announcements', { method: 'POST', body: JSON.stringify({ action: 'acknowledge', id, username: 'bob', data: { username: 'bob' } }) }));
    expect((await confirm('N-must')).status).toBe(200);
    expect(await status('emp', 'notice:N-must')).toBe('Confirmed');
    expect(await status('bob', 'notice:N-must')).toBe('Must confirm');
    state.username = 'emp';
    expect((await confirm('N-it')).status).toBe(409);
  });
  it('does not let "read" stand in for confirming, and keeps read marks apart', async () => {
    expect((await change('bob', { action: 'read-notices', ids: ['N-must', 'N-it'] })).status).toBe(400);
    expect((await change('bob', { action: 'read-notices', ids: ['N-plain', 'N-must'] })).status).toBe(200);
    expect([await status('bob', 'notice:N-plain'), await status('bob', 'notice:N-must'), await status('emp', 'notice:N-plain')]).toEqual(['Read', 'Must confirm', 'Unread']);
  });
  it('takes a muted source out of the bell, never a safety alert', async () => {
    expect((await change('emp', { action: 'mute', source: 'Safety' })).status).toBe(403);
    expect((await change('emp', { action: 'mute', source: 'Exploration' })).status).toBe(200);
    expect(await bell('emp')).toEqual(['A-safe']);
    expect([await status('emp', 'A-exp'), await status('emp', 'A-safe')]).toEqual(['Muted', 'Unread']);
    expect((await read('bob', 'updates')).body.muted).toEqual([]);
    expect((await change('emp', { action: 'unmute', source: 'Exploration' })).status).toBe(200);
    expect((await bell('emp')).sort()).toEqual(['A-exp', 'A-safe']);
  });
  it('sends the daily email only to people who asked, and once a day', async () => {
    expect((await change('emp', { action: 'email', on: true })).status).toBe(409); // No mail server here.
    const mails: { to: string[]; html: string }[] = [];
    const send = async (mail: { to: string[]; html: string }) => { mails.push(mail); return { success: true }; };
    expect(await sendDailyUpdates(today, send)).toBe(0);
    db.run("INSERT INTO workspace_records (id, kind, owner, data, createdAt) VALUES ('alerts:bob','alerts','bob','{\"email\":true}','')");
    expect(await sendDailyUpdates(today, send)).toBe(1);
    expect(await sendDailyUpdates(today, send)).toBe(0);
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toEqual(['bob@example.test']);
    expect(mails[0].html).toContain('Permit issued: bob only');
    expect(mails[0].html).not.toContain('Debrief');
  });
});

describe('My Journeys', () => {
  const step = (title: string, more: object = {}) => ({ title, kind: 'Open a page', target: 'My HR & Pay', days: 3, required: true, ...more });
  const template = { action: 'template-save', title: 'Welcome', audience: 'New staff', start: 'By hand', about: 'Your first days', steps: [step('Read the handbook'), step('Fire safety', { kind: 'Pass a course', target: 'C-fire', days: 0 }), step('Say hello', { target: '', days: null, required: false }), step('Confirm the policy', { kind: 'Confirm a notice', target: 'N-must' })] };
  const own = async (who: string) => (await read(who, 'journeys')).items;
  const alerts = async (who: string) => { state.username = who; return ((await (await BELL(new NextRequest('http://localhost/api/sync/notifs'))).json()) as Item[]).filter(n => /journey|helper/i.test(String(n.title))).map(n => n.message); };
  let guide = '';
  beforeAll(() => { db.run("INSERT INTO training_courses (id, name, status) VALUES ('C-fire','Fire safety','Published')"); });

  it('lets only HR write a journey, and checks what a step points to', async () => {
    for (const who of ['emp', 'sam']) { expect((await change(who, template)).status).toBe(403); expect((await read(who, 'journey-templates')).status).toBe(403); }
    for (const bad of [{ title: '' }, { audience: 'Cats' }, { start: 'Never' }, { steps: [] }, { steps: [step('')] }, { steps: [step('x', { kind: 'Pass a course', target: 'C-none' })] }, { steps: [step('x', { days: -1 })] }, { steps: [step('x', { target: 'https://bad.example' })] }]) expect((await change('hana', { ...template, ...bad })).status, JSON.stringify(bad)).toBe(400);
    const saved = await change('hana', template);
    expect(saved.status).toBe(200);
    guide = String(saved.body.id);
    expect((await change('hana', template)).status).toBe(409); // The title is taken.
    expect((await read('emp', 'journeys')).body).toMatchObject({ hr: false, templates: [{ id: guide, title: 'Welcome', steps: 4 }] });
  });
  it('starts for the person, and for somebody else only by HR', async () => {
    expect((await change('emp', { action: 'journey-start', template: guide, from: days(-2), person: 'bob' })).status).toBe(403);
    expect((await change('emp', { action: 'journey-start', template: guide, from: days(-2), helper: 'sam' })).status).toBe(200);
    expect((await change('emp', { action: 'journey-start', template: guide })).status).toBe(409);
    expect((await change('hana', { action: 'journey-start', template: guide, person: 'bob' })).status).toBe(200);
    const [mine] = await own('emp');
    // N-must was confirmed above, so its step is done already. The course was due on the first day.
    expect(mine).toMatchObject({ title: 'Welcome', status: 'Overdue step', done: 1, total: 4, overdue: 1, next: 'Fire safety', nextUrl: '/my-training', due: days(-2), helper: 'Sam Head', mine: true });
    expect((await own('bob'))[0]).toMatchObject({ mine: false, done: 0 });
    expect(await own('sam')).toEqual([]);
    expect(await alerts('sam')).toEqual(['You are the helper: Emma Staff, Welcome']);
    expect(await alerts('bob')).toEqual(['A journey started for you: Welcome']);
  });
  it('ticks by hand only what the ERP cannot see, and takes it back', async () => {
    const [mine] = await own('emp');
    const act = (who: string, id: string, to: string) => change(who, { action: 'journey-step', id: mine.id, step: id, state: to });
    expect((await act('bob', 's1', 'done')).status).toBe(404);
    expect((await change('hana', { action: 'journey-step', id: mine.id, step: 's1', state: 'done', person: 'emp' })).status).toBe(404); // Not even HR ticks for somebody.
    expect((await act('emp', 's4', 'open')).status).toBe(409);
    expect((await act('emp', 's1', 'skipped')).status).toBe(409);
    expect((await act('emp', 's1', 'done')).status).toBe(200);
    expect((await act('emp', 's3', 'skipped')).status).toBe(200);
    expect((await own('emp'))[0]).toMatchObject({ done: 3, next: 'Fire safety' });
    expect((await act('emp', 's3', 'open')).status).toBe(200);
    expect((await own('emp'))[0]).toMatchObject({ done: 2 });
    await act('emp', 's3', 'skipped');
  });
  it('ticks a course by itself when Training passes the person', async () => {
    const empId = String((await read('emp', 'hr')).body.id);
    expect(empId).not.toBe('undefined');
    const course = async () => ((await own('emp'))[0].steps as Item[])[1];
    expect(await course()).toMatchObject({ auto: true, doneOn: '' });
    expect((await change('emp', { action: 'journey-step', id: (await own('emp'))[0].id, step: 's2', state: 'done' })).status).toBe(409);
    db.run('INSERT INTO training_enrollments (id, studentId, courseId, status, data) VALUES (?,?,?,?,?)', ['EN-1', empId, 'C-fire', 'Passed', JSON.stringify({ passedAt: today })]);
    expect(await course()).toMatchObject({ doneOn: today });
    expect((await own('emp'))[0]).toMatchObject({ status: 'Done', done: 4, next: '' });
  });
  it('keeps the steps of a running journey when HR changes the guide, and never deletes a used one', async () => {
    expect((await change('hana', { ...template, id: guide, steps: [step('Only one')] })).status).toBe(200);
    expect((await own('bob'))[0]).toMatchObject({ total: 4 });
    expect((await change('hana', { action: 'template-delete', id: guide })).status).toBe(409);
    expect((await change('hana', { action: 'template-open', id: guide, open: false })).status).toBe(200);
    expect((await change('sam', { action: 'journey-start', template: guide })).status).toBe(400);
    const { items } = await read('hana', 'journey-templates');
    expect(items[0]).toMatchObject({ open: false, people: [{ name: 'Emma Staff', status: 'Done' }, { name: 'Bob Other', status: 'Not started' }] });
    const id = (await own('bob'))[0].id;
    expect((await change('bob', { action: 'journey-stop', id })).status).toBe(403); // HR started it.
    expect((await change('hana', { action: 'journey-stop', id, person: 'bob' })).status).toBe(200);
    expect(await own('bob')).toEqual([]);
  });
  it('starts by itself for who joins, comes back or becomes a manager, once, and never about the past', async () => {
    const auto = (title: string, start: string) => change('hana', { ...template, title, start, steps: [step('First', { target: '', days: 0 })] });
    await auto('Join', 'When somebody joins'); await auto('Back', 'Back after 30 days of leave or more'); await auto('Lead', 'When somebody becomes a manager');
    const titles = async (who: string) => (await own(who)).map(row => row.title).sort();
    const add = (id: string, who: string, join: string) => db.run('INSERT INTO employees (id, name, dept, email, status, joinDate) VALUES (?,?,?,?,?,?)', [id, PEOPLE[who].name, 'Services', `${who}@example.test`, 'Active', join]);
    add('E-sam', 'sam', today); add('E-hana', 'hana', days(-10));
    db.run('INSERT INTO leave_requests (id, empId, empName, type, status, startDate, endDate) VALUES (?,?,?,?,?,?,?)', ['L-long', 'E-sam', 'Sam Head', 'Annual', 'Approved', days(-30), days(-1)]);
    db.run('INSERT INTO leave_requests (id, empId, empName, type, status, startDate, endDate) VALUES (?,?,?,?,?,?,?)', ['L-short', 'E-hana', 'Hana HR', 'Annual', 'Approved', days(-5), days(-1)]);
    expect(await dailyJourneys(today)).toBe(2);
    expect(await dailyJourneys(today)).toBe(0);
    expect(await titles('sam')).toEqual(['Back', 'Join']); // A manager already: no "Lead".
    expect(await titles('hana')).toEqual([]);
    PEOPLE.bob.role = 'Manager';
    expect(await dailyJourneys(today)).toBe(1);
    expect(await titles('bob')).toEqual(['Lead']);
    PEOPLE.bob.role = 'Employee';
    // The next day the step of the first day is late: one message, not one each day.
    await dailyJourneys(days(1)); await dailyJourneys(days(2));
    expect((await alerts('bob')).filter(m => String(m).startsWith('A journey step is late'))).toEqual(['A journey step is late: First (Lead)']);
  });
});

describe('Search in the header', () => {
  const search = async (who: string, q: string) => { state.username = who; return (await (await SEARCH(new NextRequest('http://localhost/api/search?q=' + encodeURIComponent(q)))).json()).results as Item[]; };
  const urls = async (who: string, q: string) => (await search(who, q)).map(row => row.url);

  it('finds the own work and opens that record', async () => {
    expect(await urls('emp', 'T-own')).toEqual(['/planner?open=T-own']);
    expect(await urls('emp', 'r-answer')).toContain('/requests?mine=1&open=R-answer');
    expect(await urls('emp', 'N-must')).toContain('/notifications?open=notice%3AN-must');
  });
  it('never finds the work of somebody else', async () => {
    const other = { id: 'R-secret', title: 'Private salary matter', serviceId: 'S1', submittedBy: 'zed', submittedDept: 'Finance', targetDept: 'HR', status: 'In Progress', description: 'hiddenword' };
    db.run('INSERT INTO requests (id, data) VALUES (?, ?)', [other.id, JSON.stringify(other)]);
    expect(await search('emp', 'Private salary')).toEqual([]);
    expect(await urls('hana', 'Private salary')).toEqual(['/requests?open=R-secret']); // It was sent to her department.
    expect(await search('hana', 'hiddenword')).toEqual([]); // Only what the list shows is searched.
    expect(await search('emp', 'T-bob')).toEqual([]);
    expect(await search('bob', 'T-own')).toEqual([]);
  });
  it('finds the registers of the own department only', async () => {
    expect((await search('hana', 'Sam Head')).some(row => row.type === 'employees')).toBe(true);
    expect((await search('emp', 'Sam Head')).some(row => row.type === 'employees')).toBe(false);
    expect((await search('emp', 'Trail signs')).some(row => row.type === 'projects')).toBe(false);
  });
  it('needs two letters', async () => { expect(await search('emp', ' r ')).toEqual([]); });
  it('keeps the private tables out of the general data route', () => {
    for (const table of ['workspace_records', 'workspace_audit_log', 'my_tasks', 'work_reports', 'sync_notifications', 'requests']) expect(BRIDGE_TABLES, table).not.toContain(table);
  });
});
