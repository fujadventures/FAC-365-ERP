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
  return { status: response.status, items: (body.items || []) as Item[], meetings: (body.meetings || []) as Item[] };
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
