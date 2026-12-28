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
import { L, type DeptData } from '@/lib/dept-dash/core';
import { DEPT_DASHBOARDS } from '@/lib/dept-dash/registry';

const today = '2026-12-28', now = Date.parse('2026-12-28T15:10:00+04:00');
const dept = (id: string, more: Partial<DeptData> = {}): DeptData => ({ dept: id, today, fiscalYear: 2026, title: L(id, id), subtitle: L('', ''), kpis: [], alert: null, decisions: [], panels: [], deadlines: [], note: null, ...more });
const source = (more: Partial<CentreSource> = {}): CentreSource => ({
  today, now, depts: Object.fromEntries(Object.keys(DEPT_DASHBOARDS).map(id => [id, dept(id)])),
  destination: { sites: [], counts: [], warnings: [], incidents: [], shifts: [], inspections: [] },
  missions: [], teams: [], fieldIncidents: [], events: [], permits: [], budget: { approved: 0, spent: 0 }, cash: { now: null, before: 0, banks: 0 }, lastEntry: {}, ...more,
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
