import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const who = vi.hoisted(() => {
  const { mkdtempSync } = process.getBuiltinModule('node:fs');
  process.env.ERP_DATA_DIR = mkdtempSync(process.getBuiltinModule('node:path').join(process.env.ERP_DATA_DIR!, 'erp-test-data-centre-'));
  return { role: 'Manager', dept: 'Management' };
});
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => ({ authenticate: async () => ({ username: 'gm', user: { username: 'gm', name: 'Gina Test', role: who.role, dept: who.dept } }) }));
vi.mock('@/lib/user-auth', async load => ({ ...await load<object>(), listResolvedUsernames: async () => ['noor'], resolveSystemUser: async (username: string) => ({ username, name: 'Noor Test', role: 'Employee', dept: 'IT', status: 'Active' }) }));

import { GET } from '@/app/api/dashboard/centre/route';
import { getDb } from '@/lib/db';
import { centreOf, type CentreSource } from '@/lib/dept-dash/centre';
import { missing, NO_ROWS } from '@/lib/dept-dash/centre-graphs';
import { centreCsv } from '@/lib/dept-dash/centre-csv';
import { layout } from '@/components/ui/CentreToday';
import { L, type DeptData } from '@/lib/dept-dash/core';
import { NO_MEETINGS } from '@/lib/dept-dash/meetings';
import { DEPT_DASHBOARDS } from '@/lib/dept-dash/registry';

const today = '2026-12-28', now = Date.parse('2026-12-28T15:10:00+04:00');
const dept = (id: string, more: Partial<DeptData> = {}): DeptData => ({ dept: id, today, fiscalYear: 2026, title: L(id, id), subtitle: L('', ''), kpis: [], alert: null, decisions: [], panels: [], deadlines: [], note: null, ...more });
const source = (more: Partial<CentreSource> = {}): CentreSource => ({
  today, now, depts: Object.fromEntries(Object.keys(DEPT_DASHBOARDS).map(id => [id, dept(id)])),
  destination: { sites: [], counts: [], warnings: [], incidents: [], shifts: [], inspections: [] },
  missions: [], teams: [], fieldIncidents: [], events: [], permits: [], budget: { approved: 0, spent: 0 }, cash: { now: null, before: 0, banks: 0 }, lastEntry: {}, rows: NO_ROWS, log: [], meetings: NO_MEETINGS, ...more,
});
const figure = (data: ReturnType<typeof centreOf>, key: string) => data.figures.find(f => f.key === key)!;
const line = (data: ReturnType<typeof centreOf>, id: string) => data.depts.find(d => d.id === id)!;
const sites = [{ id: 'S1', name: 'Wadi trail' }, { id: 'S2', name: 'Via ferrata' }, { id: 'S3', name: 'Beach' }];

describe('the whole centre today', () => {
  it('says what is not entered and never shows it as zero', () => {
    const data = centreOf(source());
    expect(data.figures.map(f => f.key)).toEqual(['visitors', 'sites', 'duty', 'missions', 'incidents', 'events', 'budget', 'cash']);
    expect(data.figures.every(f => f.value === null)).toBe(true);
    expect(figure(data, 'visitors').meta.en).toBe('Not entered today');
    expect(data.headline.en).toBe('Nothing about sites, missions or visitors is entered yet.');
    expect(data.depts).toHaveLength(13);
  });
  it('reads sites, visitors, rangers, incidents and teams from their own records', () => {
    const data = centreOf(source({
      destination: {
        sites, inspections: [],
        warnings: [{ id: 'W1', destId: 'S1', accessRestriction: 'Close site', status: 'Active', dateIdentified: '2026-12-27', reviewDate: '2026-12-30' }],
        counts: [{ destId: 'S2', date: today, in: 300, out: 20 }, { destId: 'S3', date: today, in: 112, out: 0 }, { destId: 'S2', date: '2026-12-21', in: 374, out: 374 }],
        incidents: [{ id: 'I1', type: 'Medical', destName: 'Via ferrata', severity: 'High', status: 'Reported', dateTime: '2026-12-28T10:00:00Z' }, { id: 'I2', type: 'Damage', severity: 'Low', status: 'Closed', dateTime: '2026-12-10T10:00:00Z', closedAt: '2026-12-24T10:00:00Z' }],
        shifts: [{ id: 'A1', destId: 'S2', rangerId: 'R1', status: 'On patrol', scheduledDate: today }, { id: 'A2', destId: 'S3', rangerId: 'R2', status: 'Planned', scheduledDate: today }],
      },
      missions: [{ id: 'M1', status: 'In the field' }],
      fieldIncidents: [{ id: 'X1', kind: 'Overdue team', severity: 'Serious', status: 'Closed', closedAt: '2026-12-01T00:00:00Z', at: '2026-12-01T00:00:00Z' }],
      teams: [{ id: 'T1', status: 'Out', missionName: 'Heritage walk', people: 4, checkEvery: 1, lastAt: '2026-12-28T09:00:00Z' }, { id: 'T2', status: 'Back safe', people: 5 }],
    }));
    expect(figure(data, 'visitors')).toMatchObject({ value: '412', meta: { en: 'Last Monday, whole day: 374' } });
    expect(figure(data, 'sites')).toMatchObject({ value: '2 of 3', meta: { en: 'Closed: Wadi trail' } });
    expect(figure(data, 'duty')).toMatchObject({ value: '1', meta: { en: '2 planned today' } });
    expect(figure(data, 'missions')).toMatchObject({ value: '1', meta: { en: '4 people out · 1 team late' } });
    // One was open a week ago and one is open now.
    expect(figure(data, 'incidents')).toMatchObject({ value: '1', meta: { en: '1 serious' }, change: { good: null } });
    expect(data.urgent.map(x => x.title.en)).toEqual(['Medical · Via ferrata', 'Heritage walk · 4 people']);
    expect(data.urgent[1].meta.en).toBe('Exploration · check-in 70 min late');
    expect(data.headline.en).toBe('2 of 3 sites are open, 1 mission is out and 412 people visited today. 2 matters cannot wait.');
    expect(line(data, 'destination')).toMatchObject({ state: 'act', line: { en: 'Wadi trail is closed until 30 Dec. 412 visitors today.' } });
    expect(data.week[0].title.en).toBe('Wadi trail: check the closure');
  });
  it('puts problems first and does not colour a department for what is true every day', () => {
    const data = centreOf(source({
      depts: { ...source().depts, it: dept('it', { alert: L('1 system is down · 2 tickets are past the SLA', 'أ · ب') }), services: dept('services', { alert: L('9 permits expire within 60 days', 'ج') }), training: dept('training', { note: L('x', 'x') }), finance: null,
        assets: dept('assets', { deadlines: [{ date: '2026-12-26', days: -2, title: 'Truck', source: L('Maintenance due', 'صيانة') }] }) },
      lastEntry: { hr: '2026-12-20', marketing: '2026-12-26' },
    }));
    const state = Object.fromEntries(data.depts.map(d => [d.id, d.state]));
    expect(state).toMatchObject({ it: 'act', assets: 'watch', services: 'ok', marketing: 'ok', hr: 'quiet', training: 'quiet', finance: 'quiet' });
    expect(data.depts[0].id).toBe('it');
    expect(line(data, 'hr').line.en).toBe('No entry by the department since 20 Dec.');
    expect(line(data, 'training').pill.en).toBe('No data yet');
    expect(line(data, 'finance').pill.en).toBe('Not available');
  });
  it('does not call a department on track when all its cards are zero, nor fill the week with daily work', () => {
    const zero = (value: number | string | null) => [{ key: 'open', label: L('Open tickets', 'x'), value, meta: L('', ''), color: '' }];
    const data = centreOf(source({ depts: { ...source().depts, assets: dept('assets', { kpis: zero(0) }), it: dept('it', { kpis: zero(3), deadlines: [{ date: today, days: 0, title: 'Printer', source: L('Ticket resolution due', 'x') }] }) } }));
    expect(line(data, 'assets').pill.en).toBe('No data yet');
    expect(line(data, 'it')).toMatchObject({ state: 'ok', line: { en: '3 tickets are open.' }, now: [{ title: { en: 'Printer' } }] });
    expect(data.week).toEqual([]);
  });
  it('shows a late team once, although the ERP also opened an incident for it', () => {
    const team = { id: 'T1', status: 'Out', missionId: 'M1', missionName: 'Heritage walk', checkEvery: 1, lastAt: '2026-12-28T09:00:00Z' };
    const incident = { id: 'X1', kind: 'Overdue team', missionId: 'M1', severity: 'Serious', status: 'Open', at: '2026-12-28T10:50:00Z' };
    expect(centreOf(source({ missions: [{ id: 'M1' }], teams: [team], fieldIncidents: [incident] })).urgent.map(x => x.key)).toEqual(['teamT1']);
    expect(centreOf(source({ missions: [{ id: 'M1' }], teams: [{ ...team, status: 'Back safe' }], fieldIncidents: [incident] })).urgent.map(x => x.key)).toEqual(['incX1']);
  });
  it('names an event of this week without its permit once, and never the kind of a leave', () => {
    const events = dept('events', { deadlines: [{ date: '2026-12-30', days: 2, title: 'Winter race', source: L('Event starts', 'بدء') }] });
    const hr = dept('hr', { deadlines: [{ date: '2026-12-29', days: 1, title: 'Employee A · Sick Leave', source: L('Leave starts', 'بدء إجازة') }], decisions: [{ key: 'lvX', title: L('Sick Leave · 2 days', 'x'), meta: 'Employee A', date: today, late: false, go: '/hr/approvals', action: L('Review', 'x'), tone: 'amb' }] });
    const data = centreOf(source({ depts: { ...source().depts, events, hr }, events: [{ id: 'E1', title: 'Winter race', startDate: '2026-12-30' }], permits: [{ eventId: 'E1', approvalStatus: 'Applied' }] }));
    expect(data.week.map(x => x.title.en)).toEqual(['Employee A', 'Winter race · permit missing']);
    expect(line(data, 'events').state).toBe('act');
    expect(JSON.stringify(data)).not.toContain('Sick');
  });
  it('compares budget with the year and cash with a week ago', () => {
    const data = centreOf(source({ budget: { approved: 12e6, spent: 7.3e6 }, cash: { now: 1.84e6, before: 1.96e6, banks: 2 } }));
    expect(figure(data, 'budget')).toMatchObject({ value: '61%', meta: { en: 'AED 7.3M of 12.0M. 99% of the year has passed' } });
    expect(figure(data, 'cash')).toMatchObject({ value: '1.8M', change: { text: { en: '▼ AED 120K on a week ago' }, good: false } });
  });
});

describe('the graphs of the centre', () => {
  const graph = (data: ReturnType<typeof centreOf>, id: string) => line(data, id).graph as any;
  it('says what to enter when there are no records, for every department and chart', () => {
    const data = centreOf(source());
    expect(data.depts.every(d => d.graph.kind === 'none' && d.graph.add.en && d.graph.add.ar && d.graph.go.startsWith('/'))).toBe(true);
    expect(Object.values(data.charts).every(missing)).toBe(true);
    expect(data.kpis).toEqual({});
    expect(data.chips.every(c => c.value === null)).toBe(true);
    expect(data.feed).toEqual([]);
  });
  it('adds the visitors up by the hour they were entered, and leaves a day without a count empty', () => {
    const counts = [
      { id: 'C1', destId: 'S2', date: today, in: 30, out: 0, at: '2026-12-28T05:10:00Z' }, { id: 'C2', destId: 'S3', date: today, in: 70, out: 0, at: '2026-12-28T10:10:00Z' },
      { id: 'C3', destId: 'S2', date: '2026-12-21', in: 50, out: 0, at: '2026-12-21T06:00:00Z' }, { id: 'C4', destId: 'S2', date: '2025-12-29', in: 80, out: 0 },
      // Written the next morning for the day before: it counts for the day, but its hour is not known.
      { id: 'C5', destId: 'S2', date: '2026-12-27', in: 40, out: 0, at: '2026-12-28T05:00:00Z' },
    ];
    const data = centreOf(source({ destination: { sites, counts, warnings: [], incidents: [], shifts: [], inspections: [] } })), g = graph(data, 'destination');
    // 08:00 to now (15:10): 30 after nine, 100 after two in the afternoon.
    expect(g).toMatchObject({ kind: 'day', from: '08:00', to: '18:00', now: [0, 0, 30, 30, 30, 30, 30, 100, 100] });
    expect(g.before.at(-1)).toBe(50);
    const { visitors, bySite, heat } = data.charts as any;
    expect(visitors.days.at(-1)).toMatchObject({ value: 100, before: 80 });
    expect(visitors.days.at(-2).value).toBe(40);
    expect(visitors.days.at(-3).value).toBeNull();
    expect(visitors.hours.reduce((sum: number, h: any) => sum + h.value, 0)).toBe(100);
    expect(bySite.map((p: any) => p.value)).toEqual([70, 30]);
    expect(heat.rows[6].cells.every((v: number) => v === 0)).toBe(true);
    expect(Math.max(...heat.rows[0].cells)).toBe(1);
    expect(data.feed.map(f => [f.at, f.title.en])).toEqual([['14:10', '70 visitors came in, Beach'], ['09:10', '30 visitors came in, Via ferrata']]);
  });
  it('draws each department from its own records', () => {
    const hr = dept('hr', { kpis: [{ key: 'emp', label: L('E', 'E'), value: 23, meta: L('', ''), color: '' }, { key: 'present', label: L('P', 'P'), value: 21, meta: L('', ''), color: '' }] });
    const data = centreOf(source({
      depts: { ...source().depts, hr },
      events: [{ id: 'E1', title: 'Winter race', startDate: '2026-12-30' }], permits: [{ eventId: 'E1', permitType: 'Police', approvalStatus: 'Applied' }],
      teams: [{ id: 'T1', status: 'Out', missionName: 'Cave survey', people: 5, checkEvery: 2, lastAt: '2026-12-28T10:10:00Z' }],
      rows: { ...NO_ROWS,
        milestones: [{ eventId: 'E1', title: 'Venue', dueDate: '2026-12-01', status: 'Completed' }, { eventId: 'E1', title: 'Kit', dueDate: '2026-12-20', status: 'Pending' }],
        leads: [{ createdAt: '2026-05-01', status: 'New' }, { createdAt: '2026-05-01', status: 'Proposal' }, { createdAt: '2026-05-01', status: 'Closed Won' }, { createdAt: '2025-05-01', status: 'New' }],
        checks: [{ date: '2026-12-02', status: 'Passed' }, { date: '2026-12-29', status: 'Scheduled' }],
        sessions: [{ id: 'B1', courseName: 'Rope', startDate: '2027-01-05', capacity: 15, status: 'Planned' }], seats: [{ batchId: 'B1', status: 'Enrolled' }, { batchId: 'B1', status: 'Waitlisted' }],
        projects: [{ id: 'P1', name: 'Trail signs', status: 'Active', startDate: '2026-12-18', endDate: '2027-01-07', progress: 10 }],
        tickets: [{ createdDate: '2026-12-20', status: 'Open' }, { createdDate: '2026-12-01', status: 'Closed', closedDate: '2026-12-27' }, { createdDate: '2026-12-01', status: 'Closed' }],
        letters: [{ date: '2026-12-05', status: 'Sent' }, { date: '2026-12-06', status: 'Received', direction: 'Incoming' }, { date: '2026-12-06', status: 'Draft' }],
      },
    }));
    expect(graph(data, 'events').steps.map((s: any) => s.state)).toEqual(['done', 'late', 'late']);
    expect(graph(data, 'exploration').rows[0]).toMatchObject({ at: 50, late: false, note: { en: 'Check-in 16:10' } });
    expect(graph(data, 'marketing').rows.map((r: any) => r.value)).toEqual([3, 2, 2, 1]);
    expect(graph(data, 'assets')).toMatchObject({ kind: 'gauge', pct: 50, tick: 90, tone: 'amb' });
    expect(graph(data, 'hr')).toMatchObject({ kind: 'people', all: 23, on: 21 });
    expect(graph(data, 'training')).toMatchObject({ kind: 'squares', all: 15, on: 1 });
    // Half the time has passed and a tenth of the work is done.
    expect(graph(data, 'projects').rows[0]).toMatchObject({ late: true, done: 10 });
    expect(graph(data, 'it').values.slice(-3)).toEqual([2, 1, 1]);
    expect(graph(data, 'administration').parts.map((p: any) => p.value)).toEqual([1, 1]);
  });
  it('shows money by month, and the budget beside the part of the year that has passed', () => {
    const budget = { approved: 100, spent: 120, committed: 0, status: 'over', go: '/finance/budget' } as any;
    const data = centreOf(source({ depts: { ...source().depts, events: dept('events', { budget }) }, cash: { now: 70, before: 100, banks: 1 }, rows: { ...NO_ROWS, opening: 50, moves: [{ date: '2026-11-03', in: 50, out: 0 }, { date: '2026-12-24', in: 0, out: 30 }] } }));
    expect((data.charts.cash as any).slice(-2)).toMatchObject([{ in: 50, out: 0 }, { in: 0, out: 30 }]);
    expect(data.kpis.cash!.at(0)).toBe(100);
    expect(data.kpis.cash!.at(-1)).toBe(70);
    expect(data.charts.budgets).toMatchObject({ passed: 99, rows: [{ id: 'events', pct: 120, tone: 'red' }] });
  });
  it('tells today from the log without names, details or system work, and groups the same work', () => {
    const row = (id: string, module: string, action: string, date: string) => ({ id, module, action, date });
    const data = centreOf(source({ log: [
      row('1', 'hr', 'hr.leave.update', '2026-12-28T06:00:00Z'), row('2', 'HR', 'hr.leave.update', '2026-12-28T06:10:00Z'), row('3', 'auth.mfa', 'login', '2026-12-28T06:00:00Z'), row('4', 'destination-sites', 'count', '2026-12-28T06:00:00Z'),
      row('5', 'projects-milestones', 'create', '2026-12-28T07:00:00Z'), row('6', 'it', 'approve', '2026-12-27T07:00:00Z'), row('7', 'services-permits', 'issue', '2026-12-27T21:00:00Z'),
    ] }));
    expect(data.feed.map(f => `${f.at} ${f.dept} ${f.title.en}`)).toEqual(['11:00 projects Milestones: added', '10:10 hr Leave: updated, 2 times', '01:00 services Permits: added']);
  });
  it('fills every row of cards, whatever the number in each state', () => {
    for (let act = 0; act <= 13; act++) for (let watch = 0; watch <= 13 - act; watch++) {
      const wide = layout(Array.from({ length: 13 }, (_, i) => ({ state: i < act ? 'act' : i < act + watch ? 'watch' : 'ok' })) as any);
      let row = 0;
      for (const w of wide) { row += w; expect(row).toBeLessThanOrEqual(12); if (row === 12) row = 0; }
      expect([wide.length, row]).toEqual([13, 0]);
    }
  });
  it('gives the page as a table that Excel opens safely', () => {
    const text = centreCsv(centreOf(source({ rows: { ...NO_ROWS, projects: [{ id: 'P1', name: '=1+1', status: 'Active', startDate: '2026-12-18', endDate: '2027-01-07' }] } })), false);
    expect(text.split('\n')[1]).toBe('"Centre figures","Visitors today","","Not entered today"');
    expect(text).toContain(`"'=1+1"`);
  });
});

describe('/api/dashboard/centre', () => {
  const call = () => GET(new NextRequest('http://localhost/api/dashboard/centre'));
  it('answers the General Manager with all thirteen departments from the real tables', async () => {
    const db = await getDb();
    db.run('INSERT INTO destinations (id, name, status) VALUES (?,?,?)', ['S1', 'Wadi trail', 'Open']);
    db.run('INSERT INTO admin_audit_logs (id, action, actor, target, details, date) VALUES (?,?,?,?,?,?)', ['A1', 'Saved', 'noor', 'T', '', '2026-12-28T21:00:00Z']);
    const answer = await call();
    expect(answer.status).toBe(200);
    const data = await answer.json();
    expect(data.depts).toHaveLength(13);
    expect(data.depts.some((d: { pill: { en: string } }) => d.pill.en === 'Not available')).toBe(false);
    expect(data.depts.find((d: { id: string }) => d.id === 'it').last).toBe('2026-12-29');
    expect(data.figures.find((f: { key: string }) => f.key === 'sites').value).toBe('1 of 1');
  });
  it.each([['Manager', 'HR'], ['Employee', 'Management']])('refuses a %s of %s', async (role, unit) => {
    Object.assign(who, { role, dept: unit });
    expect((await call()).status).toBe(403);
  });
});
