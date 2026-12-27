import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Database } from 'sql.js';
import { NextRequest } from 'next/server';

const state = vi.hoisted(() => {
  // A new, empty database: the lines below do not depend on anybody's data.
  const { mkdtempSync } = process.getBuiltinModule('node:fs');
  process.env.ERP_DATA_DIR = mkdtempSync(process.getBuiltinModule('node:path').join(process.env.ERP_DATA_DIR!, 'erp-test-data-summary-'));
  return { username: 'emp' };
});
const PEOPLE: Record<string, { name: string; role: string; dept: string; managerUsername?: string }> = {
  emp: { name: 'Emma Staff', role: 'Employee', dept: 'IT' }, bob: { name: 'Bob Other', role: 'Employee', dept: 'IT' }, idle: { name: 'Ida Calm', role: 'Employee', dept: 'Marketing' },
  sam: { name: 'Sam Head', role: 'Manager', dept: 'IT' }, mia: { name: 'Mia Brand', role: 'Manager', dept: 'Marketing' }, gina: { name: 'Gina Top', role: 'Manager', dept: 'Management' },
};
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({ username: state.username, user: { username: state.username, ...PEOPLE[state.username] } });
  return { authenticate, authenticateCsrf: authenticate };
});
vi.mock('@/lib/user-auth', async load => ({ ...await load<object>(), listResolvedUsernames: async () => Object.keys(PEOPLE), resolveSystemUser: async (username: string) => ({ username, status: 'Active', email: `${username}@example.test`, ...PEOPLE[username] }) }));

import { GET as DASHBOARD } from '@/app/api/dashboard/dept/[dept]/route';
import { getDb } from '@/lib/db';
import { keepMonth, runMonthlyReports } from '@/lib/dept-dash/monthly';
import { DEPT_DASHBOARDS } from '@/lib/dept-dash/registry';
import { saveTask } from '@/lib/my-task-store';
import { emptyExtension } from '@/lib/my-tasks';
import { listNotifications } from '@/lib/notification-store';
import { alertSource, weekStart } from '@/lib/workspace-rules';
import { firstWorkday, lateTaskText, morningText, weeklyText } from '@/lib/workspace-summary-rules';
import { sendLateTasks, sendMorning, sendWeekly } from '@/lib/workspace-summaries';
import type { MyTask } from '@/types/my-tasks';

const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
const days = (n: number, from = today) => new Date(Date.parse(from) + n * 86400000).toISOString().slice(0, 10);
const lastWeek = days(-5, weekStart(today));
let db: Database;
const task = (id: string, more: Partial<MyTask>): MyTask => ({
  id, title: id, description: '', status: 'Not Started', priority: 'Medium', assignedTo: 'emp', assignedToName: 'Emma Staff', assignedBy: 'sam', assignedByName: 'Sam Head', dept: 'IT', startDate: '', dueDate: days(3), progress: 0, parentId: '',
  subtasks: [], comments: [], attachments: [], extension: emptyExtension(), recurrence: 'None', createdBy: 'sam', createdByName: 'Sam Head', createdAt: today, updatedAt: today, completedAt: '', auditTrail: [], ...more,
});
type Alert = { type?: string; title?: string; message?: string; messageAr?: string; link?: string; read?: boolean };
const alerts = async (who: string, type: string) => (await listNotifications(who, false) as Alert[]).filter(row => row.type === type);

beforeAll(async () => {
  db = await getDb();
  await saveTask(task('Count cards', { dueDate: days(-4), assignedToName: 'Sam Head' })); // A wrong name in the task: the account decides.
  await saveTask(task('Call the printer', { dueDate: today }));
  await saveTask(task('Fresh and late', { dueDate: days(-1) }));
  await saveTask(task('Waits for others', { dueDate: days(-9), status: 'On Hold' }));
  await saveTask(task('Private plan', { dueDate: days(-9), createdBy: 'emp', assignedBy: 'emp' }));
  await saveTask(task('Finished last week', { status: 'Completed', completedAt: `${lastWeek}T08:00:00Z` }));
  db.run('CREATE TABLE IF NOT EXISTS erp_users (username TEXT PRIMARY KEY, name TEXT, email TEXT, role TEXT, dept TEXT, managerUsername TEXT)');
  for (const who of ['emp', 'bob']) db.run('INSERT INTO erp_users (username, name, email, role, dept) VALUES (?,?,?,?,?)', [who, PEOPLE[who].name, `${who}@example.test`, PEOPLE[who].role, PEOPLE[who].dept]);
  db.run("INSERT INTO employees (id, name, dept, email, status) VALUES ('E1','Emma Staff','IT','emp@example.test','Active'), ('E2','Bob Other','IT','bob@example.test','Active')");
  db.run('INSERT INTO leave_requests (id, empId, empName, type, status, "from", "to", days) VALUES (?,?,?,?,?,?,?,?)', ['L1', 'E2', 'Bob Other', 'Sick Leave', 'Approved', weekStart(today), days(6, weekStart(today)), 5]);
  await saveTask(task('Work of Bob', { assignedTo: 'bob', assignedToName: 'Bob Other', dueDate: today }));
  db.run('INSERT INTO admin_meetings (id, title, date, time, organizer, attendees, status) VALUES (?,?,?,?,?,?,?)', ['M1', 'Weekly', today, '10:00', 'Sam Head', 'Emma Staff', 'Scheduled']);
});

describe('the words of the summaries', () => {
  it('says the morning in one line, in both languages, or nothing at all', () => {
    expect(morningText({ late: 2, due: 1, approvals: 3, meetings: [{ time: '10:00', title: 'Weekly' }] })).toEqual({
      en: '2 tasks are late, 1 is due today, 3 decisions wait for you. Meetings: 10:00 Weekly.', ar: 'مهمتان متأخرتان، مهمة واحدة مطلوبة اليوم، 3 قرارات بانتظارك. الاجتماعات: 10:00 \u2068Weekly\u2069.',
    });
    expect(morningText({ late: 0, due: 1, approvals: 0, meetings: [] })!.en).toBe('1 task is due today.');
    expect(morningText({ late: 0, due: 0, approvals: 0, meetings: [] })).toBeNull();
  });
  it('says the week of a team', () => {
    expect(weeklyText({ done: 4, late: [{ title: 'Count cards', who: 'Emma Staff' }], away: [{ name: 'Bob Other', from: '2026-12-28', to: '2027-01-01' }] })!.en)
      .toBe('4 tasks were finished last week. 1 is late now: Count cards (Emma Staff). On leave this week: Bob Other (28 Dec to 1 Jan).');
    const many = weeklyText({ done: 0, late: ['a', 'b', 'c', 'd', 'e'].map(title => ({ title, who: 'Bo' })), away: [] })!;
    expect(many.en).toBe('No task was finished last week. 5 are late now: a (Bo), b (Bo), c (Bo) and 2 more.');
    expect(weeklyText({ done: 0, late: [], away: [] })).toBeNull();
    // An English name inside Arabic keeps its own place in the line.
    expect(lateTaskText([{ title: 'a', who: 'Bo', days: 3 }]).ar).toContain('\u2068a\u2069 (\u2068Bo\u2069، 3 أيام)');
    expect(lateTaskText([{ title: 'a', who: 'Bo', days: 3 }]).en).toBe('A task you gave is late: a (Bo, 3 days).');
  });
  it('knows the first working day of a week', () => {
    const work = { weekendDays: 'Sat,Sun', holidays: ['2026-12-28'] } as never;
    expect(['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2027-01-04'].map(day => firstWorkday(day, work))).toEqual([false, false, true, false, true]);
  });
  it('gives each summary a name a person can mute', () => {
    expect(['morning', 'weekly', 'monthly-report', 'late-task'].map(type => alertSource({ type }))).toEqual(['Morning summary', 'Weekly team summary', 'Monthly report', 'My Tasks']);
  });
});

describe('sending them', () => {
  it('sends the morning once, only to people with something to do who are at work', async () => {
    db.run("INSERT INTO workspace_records (id, kind, owner, data, createdAt) VALUES ('alerts:sam','alerts','sam','{\"muted\":[\"Morning summary\"]}','')");
    await sendMorning(today); await sendMorning(today);
    const [mine, ...more] = await alerts('emp', 'morning');
    expect(more).toEqual([]);
    expect(mine).toMatchObject({ title: 'Your day', link: '/my-work', read: false });
    expect(mine.message).toBe('Your day: 3 tasks are late, 1 is due today. Meetings: 10:00 Weekly.');
    expect(mine.messageAr).toContain('الاجتماعات: 10:00 \u2068Weekly\u2069');
    expect([await alerts('bob', 'morning'), await alerts('idle', 'morning'), await alerts('sam', 'morning')]).toEqual([[], [], []]); // on leave, nothing to do, muted
  });
  it('puts yesterday’s morning away when the new one comes', async () => {
    await sendMorning(days(1));
    expect((await alerts('emp', 'morning')).map(row => row.read)).toEqual([true, false]);
  });
  it('tells a manager about the own team, never about private to-dos or the kind of leave', async () => {
    await sendWeekly(today); await sendWeekly(today);
    const mine = await alerts('sam', 'weekly');
    expect(mine).toHaveLength(1);
    expect(mine[0].message).toMatch(/^Your team: 1 task was finished last week\. 2 are late now: .*Count cards \(Emma Staff\)/);
    expect(mine[0].message).toContain('On leave this week: Bob Other');
    expect(mine[0].message).not.toMatch(/Private plan|Sick/);
    expect([await alerts('mia', 'weekly'), await alerts('emp', 'weekly')]).toEqual([[], []]);
  });
  it('tells the manager once about a task that is three days late, and again only after a new day was given', async () => {
    await sendLateTasks(today); await sendLateTasks(days(1));
    const mine = await alerts('sam', 'late-task');
    expect(mine[0].message).toContain('Count cards (Emma Staff, 4 days)');
    expect(mine.map(row => row.message).join()).not.toMatch(/Private plan|Waits for others/);
    expect(mine.filter(row => row.message!.includes('Count cards'))).toHaveLength(1);
    await saveTask(task('Count cards', { dueDate: days(-3) }));
    await sendLateTasks(today);
    expect((await alerts('sam', 'late-task')).filter(row => row.message!.includes('Count cards'))).toHaveLength(2);
  });
});

describe('the monthly report that makes itself', () => {
  const open = async (who: string, dept: string, query = '') => { state.username = who; return DASHBOARD(new NextRequest(`http://localhost/api/dashboard/dept/${dept}${query}`), { params: Promise.resolve({ dept }) }); };
  const all = Object.keys(DEPT_DASHBOARDS).length;
  it('is made in the first week of a month, once, and never changed', async () => {
    expect(keepMonth(db, '2026-12-20', '2026-12-20T03:00:00Z')).toEqual([]);
    db.run("INSERT INTO tickets (id, title, status, createdDate, resolvedDate) VALUES ('TK1','Printer','Resolved','2026-11-02','2026-11-03')");
    expect(keepMonth(db, '2026-12-01', '2026-12-01T03:00:00Z')).toHaveLength(all);
    const before = db.exec("SELECT data FROM dept_monthly_reports WHERE month = '2026-11' AND dept = 'it'")[0].values[0][0];
    db.run("INSERT INTO tickets (id, title, status, createdDate, resolvedDate) VALUES ('TK2','Late entry','Resolved','2026-11-04','2026-11-05')");
    expect(keepMonth(db, '2026-12-02', '2026-12-02T03:00:00Z')).toEqual([]);
    expect(db.exec("SELECT data FROM dept_monthly_reports WHERE month = '2026-11' AND dept = 'it'")[0].values[0][0]).toBe(before);
    expect(JSON.parse(String(before))).toMatchObject({ dept: 'it', today: '2026-12-01', period: { key: '2026-11', running: false } });
  });
  it('tells each manager about the own department and the General Manager once', async () => {
    await runMonthlyReports('2026-10-01', '2026-10-01T03:00:00Z');
    expect((await alerts('sam', 'monthly-report')).map(row => [row.message, row.link])).toEqual([['Monthly report: Information Technology Unit, Sep 2026 is ready.', '/it#saved-reports']]);
    expect(await alerts('gina', 'monthly-report')).toHaveLength(1);
    expect(await alerts('emp', 'monthly-report')).toEqual([]);
  });
  it('is read by the manager of the department and the General Manager only', async () => {
    const list = (await (await open('sam', 'it')).json()).saved;
    expect(list).toMatchObject([{ key: '2026-11', madeOn: '2026-12-01', name: { en: 'Nov 2026' } }, { key: '2026-09' }]);
    expect(await (await open('sam', 'it', '?saved=2026-11')).json()).toMatchObject({ dept: 'it', period: { key: '2026-11' } });
    expect((await open('gina', 'marketing', '?saved=2026-11')).status).toBe(200);
    expect((await (await open('emp', 'it')).json()).saved).toBeUndefined();
    expect((await open('emp', 'it', '?saved=2026-11')).status).toBe(403);
    expect((await open('mia', 'it', '?saved=2026-11')).status).toBe(403);
    expect((await open('sam', 'it', '?saved=2020-01')).status).toBe(404);
  });
});
