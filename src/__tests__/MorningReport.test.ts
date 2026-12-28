import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Database } from 'sql.js';
import { NextRequest } from 'next/server';

const who = vi.hoisted(() => {
  const { mkdtempSync } = process.getBuiltinModule('node:fs');
  process.env.ERP_DATA_DIR = mkdtempSync(process.getBuiltinModule('node:path').join(process.env.ERP_DATA_DIR!, 'erp-test-data-morning-'));
  return { username: 'gina' };
});
const PEOPLE: Record<string, { name: string; role: string; dept: string }> = {
  gina: { name: 'Gina Top', role: 'Manager', dept: 'Management' }, noor: { name: 'Noor Muted', role: 'Manager', dept: 'Management' }, away: { name: 'Adam Away', role: 'Manager', dept: 'Management' },
  hana: { name: 'Hana Head', role: 'Manager', dept: 'HR' }, root: { name: 'Root', role: 'Super Admin', dept: 'IT' },
};
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => ({ authenticate: async () => ({ username: who.username, user: { username: who.username, ...PEOPLE[who.username] } }) }));
vi.mock('@/lib/user-auth', async load => ({ ...await load<object>(), listResolvedUsernames: async () => Object.keys(PEOPLE), resolveSystemUser: async (username: string) => ({ username, status: 'Active', email: `${username}@example.test`, ...PEOPLE[username] }) }));

import { GET } from '@/app/api/dashboard/morning/route';
import { getDb } from '@/lib/db';
import { centreOf, type CentreSource } from '@/lib/dept-dash/centre';
import { NO_ROWS } from '@/lib/dept-dash/centre-graphs';
import { L, type DeptData } from '@/lib/dept-dash/core';
import { morningAlert, morningOf, type OwnWork } from '@/lib/dept-dash/morning';
import { DEPT_DASHBOARDS } from '@/lib/dept-dash/registry';
import { NO_MEETINGS, type Meeting } from '@/lib/dept-dash/meetings';
import type { EmailPayload } from '@/lib/email';
import { morningEmail, morningSubject } from '@/lib/morning-email';
import { sendMorningReports } from '@/lib/morning-jobs';
import { listNotifications } from '@/lib/notification-store';
import { sendMorning } from '@/lib/workspace-summaries';

const today = '2026-12-29', now = Date.parse('2026-12-29T07:00:00+04:00');
const dept = (id: string, more: Partial<DeptData> = {}): DeptData => ({ dept: id, today, fiscalYear: 2026, title: L(id, id), subtitle: L('', ''), kpis: [{ key: 'a', label: L('a', 'a'), value: 3, meta: L('', ''), color: '' }], alert: null, decisions: [], panels: [], deadlines: [], note: null, ...more });
const source = (more: Partial<CentreSource> = {}): CentreSource => ({
  today, now, morning: true, depts: Object.fromEntries(Object.keys(DEPT_DASHBOARDS).map(id => [id, dept(id)])),
  destination: { sites: [], counts: [], warnings: [], incidents: [], shifts: [], inspections: [] },
  missions: [], teams: [], fieldIncidents: [], events: [], permits: [], budget: { approved: 0, spent: 0 }, cash: { now: null, before: 0, banks: 0 }, lastEntry: {}, rows: NO_ROWS, log: [], meetings: NO_MEETINGS, ...more,
});
const idle: OwnWork = { approvals: [], late: 0, due: 0 };
const report = (more: Partial<CentreSource> = {}, own: Partial<OwnWork> = {}, workday = '2026-12-28') => { const src = source(more); return morningOf(src, centreOf(src), { ...idle, ...own }, workday); };
const asks = (kind: string, title: string) => ({ kind, kindAr: kind, title, from: 'People', fromAr: 'الموظفون', go: `/approvals-inbox?open=${title}` });

const meet = (start: string, title: string, mine: boolean): Meeting => ({ id: title, title, date: today, start, end: '', assumed: false, place: 'Main office', people: [], agenda: '', mine, held: false, go: '' });
const full = () => report({
  destination: {
    sites: [{ id: 'S1', name: 'Via ferrata' }, { id: 'S2', name: 'Beach' }], warnings: [], shifts: [], inspections: [],
    counts: [{ destId: 'S1', date: '2026-12-28', in: 300, out: 0 }, { destId: 'S2', date: '2026-12-28', in: 112, out: 0 }, { destId: 'S1', date: '2026-12-21', in: 368, out: 0 }, { destId: 'S1', date: '2026-12-26', in: 90, out: 0 }],
    incidents: [{ id: 'I1', type: 'Medical', destName: 'Via ferrata', severity: 'High', status: 'Reported', dateTime: '2026-12-28T10:00:00Z' }],
  },
  teams: [{ id: 'T1', status: 'Back safe', startedAt: '2026-12-28T05:00:00Z', backAt: '2026-12-28T12:00:00Z' }, { id: 'T2', status: 'Out', missionName: 'Cave survey', startedAt: '2026-12-28T06:00:00Z', lastAt: '2026-12-29T02:00:00Z', checkEvery: 8 }],
  cash: { now: 100, before: 0, banks: 1 }, rows: { ...NO_ROWS, moves: [{ date: '2026-12-28', in: 86000, out: 41000 }, { date: '2026-12-27', in: 5, out: 5 }] },
  events: [{ id: 'E1', title: 'Winter race', startDate: '2026-12-30' }, { id: 'E2', title: 'Beach day', startDate: today, startTime: '09:30' }], permits: [{ eventId: 'E1', approvalStatus: 'Pending' }],
  lastEntry: { finance: '2026-12-28T08:00:00Z', it: '2026-12-26T08:00:00Z' },
  meetings: { ...NO_MEETINGS, list: [meet('11:00', 'Management meeting', true), meet('13:00', 'Supplier visit', false)] },
  // Administration has the same meeting among its dates: it must not come twice.
  depts: { ...source().depts, administration: dept('administration', { deadlines: [{ date: today, days: 0, title: 'Management meeting', source: L('Meeting', 'اجتماع') }] }) },
}, { approvals: [asks('Leave request', 'Sam Secret'), asks('Leave request', 'Bo Secret'), asks('Purchase order', 'Rescue ropes')], late: 2 });

describe('the morning report', () => {
  it('leaves out what nobody entered, and never writes a zero for it', () => {
    const empty = report();
    expect(empty).toMatchObject({ figures: [], visitors: null, needs: [], plan: [], summary: { en: 'Nothing waits for you this morning.' } });
    expect(report({ destination: { ...source().destination, sites: [{ id: 'S1', name: 'Beach' }] } }).summary.en).toMatch(/^The visitors of yesterday were not entered\./);
    expect(morningSubject(empty, 'en')).toBe('Morning report');
  });
  it('counts yesterday from the records of each department', () => {
    const m = full();
    expect(m.date.en).toBe('Tuesday 29 Dec 2026');
    expect(m.figures.map(f => [f.key, f.value.en, f.label.en, f.note.en])).toEqual([
      ['visitors', '412', 'Visitors', '12% more than last Monday'], ['incidents', '1', 'Serious incident', 'Via ferrata, still open'], ['teams', '1 of 2', 'Teams back safely', '1 still out'], ['money', 'AED 86K', 'Money in', 'AED 41K went out'],
    ]);
    expect(m.visitors!.map(x => x.value)).toEqual([null, null, null, null, 90, null, 412]);
    expect(m.plan.map(x => [x.time, x.title.en])).toEqual([['09:30', 'Beach day starts'], ['11:00', 'Management meeting'], ['13:00', 'Supplier visit'], ['14:00', 'Cave survey: next check-in']].sort((a, b) => a[0].localeCompare(b[0])));
  });
  it('puts what needs the General Manager first and does not name who asked for leave', () => {
    const m = full();
    expect(m.needs.map(x => x.title.en)).toEqual(['Medical · Via ferrata', 'Winter race · permit missing', 'Leave request: 2 wait for your approval', 'Rescue ropes', 'Your tasks: 2 late']);
    expect(JSON.stringify(m)).not.toMatch(/Secret/);
    expect(JSON.stringify(report({}, { approvals: [asks('Leave request', 'x')] }).needs[0].title)).not.toContain('"x"');
    expect(m.summary.en).toBe('412 visitors came yesterday. 1 serious incident is open. 5 matters need you today.');
    expect(morningAlert(m).en).toContain('Yesterday: 1 serious incident.');
    expect(morningSubject(m, 'en')).toBe('Morning report: 5 matters need you today');
  });
  it('tells the same state as the dashboard, says nothing of visitors before the gates open, and knows the weekend', () => {
    const m = full();
    expect(m.depts.map(d => [d.name.en, d.state])).toEqual([['Events', 'act'], ['Destinations', 'act']]);
    expect(m.depts.map(d => d.line.en).join(' ')).not.toMatch(/today/);
    expect(m.calm.map(x => x.en)).toEqual(['Finance']);
    expect(m.silent.label.en).toBe('No entry yesterday');
    expect(m.silent.names.map(x => x.en)).toContain('IT');
    const monday = report({ lastEntry: { it: '2026-12-26T08:00:00Z' } }, {}, '2026-12-25');
    expect(monday.silent.label.en).toBe('No entry since 25 Dec');
    expect(monday.calm.map(x => x.en)).toContain('IT');
  });
  it('makes one page for a mailbox, in both languages, with nothing a record could break', () => {
    const m = report({}, { approvals: [asks('Purchase order', '<img src=x onerror=1> & "ropes"')] });
    const mail = morningEmail(m, 'en', path => `https://erp.example.test${path}`);
    expect(mail).not.toMatch(/<img src=x|<script|<style/);
    expect(mail).toContain('&lt;img src=x onerror=1&gt; &amp; &quot;ropes&quot;');
    expect(mail).toContain('href="https://erp.example.test/dashboard"');
    expect(morningEmail(m, 'en', () => '')).not.toContain('<a '); // the server address is not known: no dead button
    expect(morningEmail(m, 'ar', path => path)).toContain('dir="rtl"');
    for (const size of mail.match(/font-size:(\d+)px/g)!.map(x => Number(x.replace(/\D/g, ''))).filter(Boolean)) expect(size).toBeGreaterThanOrEqual(12);
  });
});

describe('sending it', () => {
  let db: Database;
  const day = '2026-12-29', at = new Date(now);
  const bell = async (name: string) => (await listNotifications(name, false) as { type?: string; link?: string; message?: string; messageAr?: string; read?: boolean }[]).filter(row => row.type === 'morning-report');
  beforeAll(async () => {
    db = await getDb();
    db.run("INSERT INTO workspace_records (id, kind, owner, data, createdAt) VALUES ('alerts:noor','alerts','noor','{\"muted\":[\"Morning report\"]}','')");
    db.run("INSERT INTO employees (id, name, dept, email, status) VALUES ('E1','Adam Away','Management','away@example.test','Active')");
    db.run('INSERT INTO leave_requests (id, empId, empName, type, status, "from", "to", days) VALUES (?,?,?,?,?,?,?,?)', ['L1', 'E1', 'Adam Away', 'Annual Leave', 'Approved', day, day, 1]);
  });
  it('goes once to the General Manager only, and an email that failed is tried again', async () => {
    const mails: EmailPayload[] = [];
    let works = false;
    const send = async (mail: EmailPayload) => { mails.push(mail); return works ? { success: true } : { success: false, error: 'down' }; };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await sendMorningReports(day, at, send, true)).toBe(1);
    works = true;
    expect(await sendMorningReports(day, at, send, true)).toBe(0);
    await sendMorningReports(day, at, send, true);
    expect(mails.map(mail => mail.to)).toEqual([['gina@example.test'], ['gina@example.test']]);
    expect(mails[0].attachments![0]).toMatchObject({ cid: 'fac-logo', encoding: 'base64' });
    expect(await bell('gina')).toMatchObject([{ link: '/dashboard', read: false }]);
    for (const name of ['noor', 'away', 'hana', 'root']) expect(await bell(name)).toEqual([]); // muted, on leave, not the General Manager
  });
  it('works without a mail server, puts the old one away and rests at the weekend', async () => {
    expect(await sendMorningReports('2027-01-02', new Date('2027-01-02T03:00:00Z'), undefined, false)).toBe(0); // Saturday
    expect(await sendMorningReports('2026-12-30', new Date('2026-12-30T03:00:00Z'), undefined, false)).toBe(2);
    expect((await bell('gina')).map(row => row.read)).toEqual([true, false]);
  });
  it('takes the place of the short morning summary', async () => {
    await sendMorning(day);
    expect((await listNotifications('gina', false) as { type?: string }[]).filter(row => row.type === 'morning')).toEqual([]);
  });
  it('opens as a page for the General Manager and refuses others', async () => {
    const open = (lang: string) => GET(new NextRequest(`http://localhost/api/dashboard/morning?lang=${lang}`));
    const page = await open('ar');
    expect([page.status, page.headers.get('content-type')]).toEqual([200, 'text/html; charset=utf-8']);
    expect(await page.text()).toContain('صباح الخير');
    who.username = 'hana';
    expect((await open('en')).status).toBe(403);
  });
});
