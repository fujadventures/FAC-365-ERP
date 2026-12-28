import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Database } from 'sql.js';
import { NextRequest } from 'next/server';

const state = vi.hoisted(() => {
  const { mkdtempSync } = process.getBuiltinModule('node:fs');
  process.env.ERP_DATA_DIR = mkdtempSync(process.getBuiltinModule('node:path').join(process.env.ERP_DATA_DIR!, 'erp-test-data-roles-'));
  return { username: 'noor' };
});
const PEOPLE: Record<string, { name: string; role: string; dept: string }> = {
  noor: { name: 'Noor Test', role: 'Employee', dept: 'IT' }, omar: { name: 'Omar Test', role: 'Employee', dept: 'IT' }, hala: { name: 'Hala Test', role: 'Manager', dept: 'IT' },
  mona: { name: 'Mona Test', role: 'Employee', dept: 'Services' }, fay: { name: 'Fay Test', role: 'Employee', dept: 'Finance' }, gina: { name: 'Gina Test', role: 'Manager', dept: 'Management' },
};
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({ username: state.username, user: { username: state.username, email: `${state.username}@example.test`, ...PEOPLE[state.username] } });
  return { authenticate, authenticateCsrf: authenticate };
});
vi.mock('@/lib/user-auth', async load => ({ ...await load<object>(), listResolvedUsernames: async () => Object.keys(PEOPLE), resolveSystemUser: async (username: string) => ({ username, status: 'Active', email: `${username}@example.test`, ...PEOPLE[username] }) }));

import { GET } from '@/app/api/dashboard/dept/[dept]/route';
import { GET as MINE } from '@/app/api/dashboard/dept/[dept]/mine/route';
import { getDb } from '@/lib/db';
import { DEPT_DASHBOARDS } from '@/lib/dept-dash/registry';
import type { DeptData } from '@/lib/dept-dash/core';
import type { DeptMine } from '@/lib/dept-dash/mine';

const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
const back = (n: number) => new Date(Date.parse(today) - n * 86400000).toISOString().slice(0, 10);
const call = async (who: string, dept: string, route: typeof GET) => { state.username = who; return route(new NextRequest(`http://localhost/api/dashboard/dept/${dept}`), { params: Promise.resolve({ dept }) }); };
const unit = async (who: string, dept: string) => await (await call(who, dept, GET)).json() as DeptData;
const mine = async (who: string, dept: string) => await (await call(who, dept, MINE)).json() as DeptMine;
let db: Database;
const ask = (id: string, data: object) => db.run('INSERT INTO requests (id, data) VALUES (?, ?)', [id, JSON.stringify({ id, title: id, serviceId: 'S1', targetDept: 'it', submittedBy: 'mona', ...data })]);
const service = (id: string, data: object) => db.run('INSERT INTO org_records (id, kind, data, createdAt) VALUES (?,?,?,?)', [id, 'service', JSON.stringify({ dept: 'IT', who: 'All staff', live: true, ...data }), today]);

beforeAll(async () => {
  db = await getDb();
  const ticket = 'INSERT INTO tickets (id, title, status, assignee, requester, createdDate, resolutionDue) VALUES (?,?,?,?,?,?,?)';
  db.run(ticket, ['T1', 'Wi-Fi down', 'In Progress', 'Noor Test', 'Mona Test', back(4), `${back(2)} 08:00`]);
  db.run(ticket, ['T2', 'Omar secret job', 'Assigned', 'Omar Test', 'Fay Test', back(4), `${back(1)} 08:00`]);
  db.run(ticket, ['T3', 'Free job', 'New', '', 'Fay Test', back(1), '']);
  ask('RQ-hold', { status: 'On Hold' }); ask('RQ-done', { status: 'Completed', doneAt: `${today}T05:00:00Z` }); ask('RQ-hr', { targetDept: 'hr', status: 'In Progress' }); ask('RQ-other', { submittedBy: 'fay', status: 'In Progress' });
  db.exec("DELETE FROM org_records WHERE kind = 'service'");
  service('S1', { name: 'Hardware Request' }); service('S2', { name: 'Technical Support' }); service('S3', { name: 'Secret', who: 'Managers' }); service('S4', { name: 'Closed one', live: false }); service('S5', { name: 'Payroll', dept: 'Human Resources' });
  const guide = 'INSERT INTO it_kb_articles (id, title, body, status, audience, updatedDate) VALUES (?,?,?,?,?,?)';
  db.run(guide, ['K1', 'Join the meeting screen', 'Press the button', 'Published', 'Everyone', today]); db.run(guide, ['K2', 'Server passwords', 'x', 'Published', 'IT staff', today]); db.run(guide, ['K3', 'Not ready', 'x', 'Draft', 'Everyone', today]);
});

describe('the department dashboard by role', () => {
  it('gives the manager the unit, with the work of each person', async () => {
    const data = await unit('hala', 'it');
    expect(data).toMatchObject({ manages: true, member: true, work: { unit: { late: 2 } } });
    expect(data.work!.unit!.people.map(p => p.name).sort()).toEqual(['Hala Test', 'Noor Test', 'Omar Test']);
  });
  it('tells the manager who is on approved leave today, never the kind, and only of the unit', async () => {
    const person = 'INSERT INTO employees (id, name, dept, status) VALUES (?,?,?,?)';
    db.run(person, ['E-omar', 'Omar Test', 'IT', 'Active']); db.run(person, ['E-fay', 'Fay Test', 'Finance', 'Active']); db.run(person, ['E-noor', 'Noor Test', 'IT', 'Active']);
    const leave = 'INSERT INTO leave_requests (id, empId, empName, type, startDate, endDate, status) VALUES (?,?,?,?,?,?,?)';
    db.run(leave, ['LV-omar', 'E-omar', 'Omar Test', 'Sick Leave', back(1), back(-2), 'Approved']); db.run(leave, ['LV-fay', 'E-fay', 'Fay Test', 'Annual Leave', back(1), back(-2), 'Approved']);
    db.run(leave, ['LV-noor', 'E-noor', 'Noor Test', 'Annual Leave', back(1), back(-2), 'Pending']);
    const data = await unit('hala', 'it');
    expect(data.work!.unit!.away).toEqual([{ id: 'LV-omar', name: 'Omar Test', to: back(-2) }]);
    expect((await unit('noor', 'it')).work!.unit).toBeUndefined();
  });
  it('counts the decisions this manager took for the unit, this week and last', async () => {
    const line = (id: string, more: object) => db.run('INSERT INTO org_records (id, kind, data, createdAt) VALUES (?,?,?,?)', [`WAIT:${id}`, 'waiting', JSON.stringify({ id: `WAIT:${id}`, key: id, module: 'Requests', dept: 'IT', refId: id, holders: ['hala'], firstSeen: `${back(20)}T05:00:00Z`, ...more }), today]);
    const now = `${today}T05:00:00Z`, before = `${back(7)}T05:00:00Z`;
    line('a', { endedAt: now, result: 'Approved', decidedBy: 'hala' }); line('b', { endedAt: now, result: 'Returned', decidedBy: 'hala' }); line('c', { endedAt: before, result: 'Rejected', decidedBy: 'hala' });
    line('d', { endedAt: now, result: 'Approved', decidedBy: 'gina' }); line('e', { endedAt: now, result: 'Approved', decidedBy: 'hala', dept: 'Finance' }); line('f', { endedAt: now, result: 'Withdrawn', decidedBy: 'hala' });
    line('g', {}); // the job has not closed this one yet, the audit trail has
    db.run('INSERT INTO admin_audit_logs (id, action, actor, target, details, date) VALUES (?,?,?,?,?,?)', ['AUD-g', 'Approved', 'hala', 'g', '', now]);
    expect((await unit('hala', 'it')).decided).toEqual({ week: 3, back: 1, last: 1 });
    expect((await unit('noor', 'it')).decided).toBeUndefined();
  });
  it('gives an officer their own jobs, and no job of somebody else by name', async () => {
    const data = await unit('noor', 'it');
    expect(data.manages).toBe(false);
    expect(data.work!.unit).toBeUndefined();
    expect(data.work!.mine.jobs.map(job => job.title)).toEqual(['Wi-Fi down']);
    expect(data.work!.free.map(job => job.title)).toEqual(['Free job', 'RQ-other']);
    expect(JSON.stringify(data.work)).not.toContain('Omar');
  });
  it('gives a reader of another department the figures only', async () => {
    const data = await unit('fay', 'assets');
    expect(data.kpis).toHaveLength(7);
    expect(data).toMatchObject({ member: false });
    expect(data.work).toBeUndefined();
  });
  it('works for every department', async () => {
    for (const dept of Object.keys(DEPT_DASHBOARDS)) expect([dept, !!(await unit('gina', dept)).work?.unit]).toEqual([dept, true]);
  });
});

describe('a person of another department', () => {
  it('still gets no figure of the department', async () => { expect((await call('mona', 'it', GET)).status).toBe(403); });
  it('sees where the own requests are, what needs an answer first', async () => {
    const data = await mine('mona', 'it');
    expect(data.requests.map(r => [r.key, r.needs])).toEqual([['RQ-hold', 'answer'], ['tickets:T1', ''], ['RQ-done', 'rate']]);
    expect(data).toMatchObject({ name: 'IT', open: 2, needs: 1, answered: 1, devices: { count: null } });
    expect(data.requests[0].go).toBe('/requests?mine=1&open=RQ-hold');
  });
  it('sees nothing of anybody else', async () => {
    const all = JSON.stringify(await mine('mona', 'it'));
    expect(all).not.toMatch(/RQ-other|RQ-hr|Omar|Free job/);
  });
  it('can ask for the live services open to them, help first', async () => {
    expect((await mine('mona', 'it')).ask.map(s => s.name.en)).toEqual(['Technical Support', 'Hardware Request']);
    expect((await mine('mona', 'it')).ask[0].name.ar).not.toBe('Technical Support');
  });
  it('reads only the guides written for everybody', async () => { expect((await mine('mona', 'it')).notes.map(n => n.title)).toEqual(['Join the meeting screen']); });
  it('works for every department and refuses an unknown one', async () => {
    for (const dept of Object.keys(DEPT_DASHBOARDS)) expect([dept, (await call('mona', dept, MINE)).status]).toEqual([dept, 200]);
    expect((await call('mona', 'nothing', MINE)).status).toBe(404);
  });
});
