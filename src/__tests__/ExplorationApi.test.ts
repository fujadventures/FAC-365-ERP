import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/exploration/pages/route';
import { POST } from '@/app/api/exploration/[area]/route';
import { departmentApiDenial } from '@/lib/access-policy';
import { ensureDestinationSchema, ensureExplorationSchema, ensureMarketingSchema, ensureTrainingSchema, queryAll } from '@/lib/db';
import { dailyReminders, overdueIncidents } from '@/lib/exploration-jobs';
import { explorationReport } from '@/lib/exploration-reports';
import { alarmLevel, budgetLines, canLead, findPriority, gotWorse, gpsOf, hazardWithoutControl, isManagerTitle, kitProblem, kitStage, notCleared, readGpx, resurveyDue, routeStage, shiftMonths, surveyStage, teamStage, type Rec } from '@/lib/exploration-rules';
import { accountList, expRecords, saveExpRecord } from '@/lib/exploration-server';
import { saveRow, tableRows } from '@/lib/marketing-server';
import { cleanMedia } from '@/lib/media-privacy';
import { BRIDGE_TABLES, EXPLORATION_READ_ONLY } from '@/lib/table-access';

const state = vi.hoisted(() => ({ db: null as Database | null, username: 'ali', bell: [] as { user: string; title: string; dedupeKey?: string }[] }));
/** The manager sits in Projects; HR names the job "Exploration Office Manager". */
const PEOPLE: Record<string, { name: string; role: string; dept: string; email?: string }> = {
  ali: { name: 'Ali Field', role: 'Employee', dept: 'Exploration', email: 'ali@fac.test' }, mona: { name: 'Mona Field', role: 'Employee', dept: 'Exploration' }, sara: { name: 'Sara Field', role: 'Employee', dept: 'Exploration' },
  head: { name: 'Hadi Head', role: 'Employee', dept: 'Projects', email: 'head@fac.test' }, proj: { name: 'Pia Project', role: 'Employee', dept: 'Projects' }, fin: { name: 'Fin Manager', role: 'Manager', dept: 'Finance' },
  omar: { name: 'Omar Main', role: 'Manager', dept: 'Management' }, dest: { name: 'Dina Dest', role: 'Manager', dept: 'Destination' }, mark: { name: 'Mark Media', role: 'Manager', dept: 'Marketing' }, adm: { name: 'Ada Admin', role: 'Employee', dept: 'Administration' },
};

vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), getDb: async () => state.db, saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({ username: state.username, user: { username: state.username, ...PEOPLE[state.username] } });
  return { authenticate, authenticateCsrf: authenticate };
});
vi.mock('@/app/api/sync/store', () => ({ bumpDataStamp: vi.fn() }));
vi.mock('@/lib/approval-engine', () => ({ pickApprover: async () => null }));
vi.mock('@/lib/user-auth', () => ({ listResolvedUsernames: async () => Object.keys(PEOPLE), resolveSystemUser: async (username: string) => ({ username, status: 'Active', ...PEOPLE[username] }) }));
vi.mock('@/lib/notification-store', () => ({ addNotification: async (item: { user: string; title: string }) => { state.bell.push(item); } }));

type Body = Record<string, unknown>;
const db = () => state.db!;
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
const year = today.slice(0, 4);
const inDays = (n: number) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);
const ago = (minutes: number) => new Date(Date.now() - minutes * 60000).toISOString();
const png = JSON.stringify([{ name: 'a.png', data: 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a0000', 'hex').toString('base64') }]);
const xml = '<gpx version="1.1"><trk><trkseg><trkpt lat="25.10" lon="56.10"/><trkpt lat="25.11" lon="56.10"/></trkseg></trk></gpx>';
const gpx = (body = xml) => JSON.stringify([{ name: 'way.gpx', data: 'data:application/gpx+xml;base64,' + Buffer.from(body).toString('base64') }]);

async function send(area: string, body: Body) {
  const response = await POST(new NextRequest('http://localhost/api/exploration/' + area, { method: 'POST', body: JSON.stringify({ operationId: randomUUID(), ...body }) }), { params: Promise.resolve({ area }) });
  return { status: response.status, body: await response.json() as Body };
}
async function ok(who: string, area: string, body: Body): Promise<string> {
  state.username = who;
  const result = await send(area, body);
  expect(result.body, `${area} ${body.action}`).toMatchObject({ ok: true });
  return String(result.body.id);
}
async function refused(who: string, area: string, body: Body, status: number, words: RegExp) {
  state.username = who;
  const result = await send(area, body);
  expect([result.status, String(result.body.error)]).toEqual([status, expect.stringMatching(words)]);
}
async function load(who: string) { state.username = who; return (await GET(new NextRequest('http://localhost/api/exploration/pages'))).json(); }
const get = (table: string, id: string) => tableRows(db(), table).find(row => row.id === id) as Rec;
const rec = (kind: string, id: string) => expRecords(db(), kind).find(row => row.id === id) as Rec;

const member = (id: string, name: string, more: Rec = {}) => saveRow(db(), 'exploration_team', id, { name, role: 'Participant', firstAid: 'WFA', aidUntil: inDays(300), ropeLevel: 'None', clearedAt: ago(1), active: 1, removed: 0, ...more });
const kitItem = (id: string, more: Rec = {}) => saveExpRecord(db(), 'kit', id, { name: id, kind: 'Satellite device', every: 'Before each mission', status: 'In store', lastCheck: today, lastResult: 'Passed', checkedSince: true, battery: 95, ...more }, ago(5));
const plan = (more: Body = {}): Body => ({
  action: 'create', title: 'North ridge survey', type: 'Survey', siteId: 'R1', leaderId: 'E1', memberIds: 'E2', startDate: today, endDate: inDays(1), hazards: 'Loose rock: helmets all day\nHeat: start at 05:00', riskLevel: 'Medium',
  emergencyPlan: 'Walk out to the gate, call 999', checkEvery: 2, deviceId: 'EXK-01', weatherLimits: 'Wind over 40 km/h', ...more,
});
const conditions = (more: Body = {}): Body => ({ action: 'check', siteId: 'R1', weather: 'Clear', heat: 28, flood: 'Low', source: 'NCM', ...more });
async function approved(more: Body = {}) {
  const id = await ok('ali', 'missions', plan(more));
  await ok('mona', 'missions', { action: 'approve', id });
  await ok('head', 'missions', { action: 'approve', id });
  return id;
}
async function inField(more: Body = {}, start: Body = {}) {
  const id = await approved(more);
  await ok('ali', 'conditions', conditions());
  await ok('ali', 'missions', { action: 'go', id, decision: 'Go', weather: 'Clear and dry' });
  await ok('ali', 'missions', { action: 'start', id, dutyOfficer: 'sara', ...start });
  return id;
}
const teamOf = (mission: string) => expRecords(db(), 'team').filter(team => team.missionId === mission);

beforeEach(async () => {
  const SQL = await initSqlJs();
  state.db = new SQL.Database();
  state.bell = [];
  db().run(`CREATE TABLE admin_audit_logs (id TEXT PRIMARY KEY, action TEXT, actor TEXT, module TEXT, target TEXT, details TEXT, ip TEXT, date TEXT);
    CREATE TABLE erp_users (username TEXT PRIMARY KEY, name TEXT, email TEXT);
    CREATE TABLE employees (id TEXT PRIMARY KEY, name TEXT, dept TEXT, status TEXT, phone TEXT, email TEXT, role TEXT, designation TEXT);
    CREATE TABLE leave_requests (id TEXT PRIMARY KEY, empId TEXT, empName TEXT, status TEXT, startDate TEXT, endDate TEXT);
    CREATE TABLE purchase_requests (id TEXT PRIMARY KEY, item TEXT, dept TEXT, status TEXT, estCost REAL, data TEXT);
    CREATE TABLE supplier_invoices (id TEXT PRIMARY KEY, reference TEXT, status TEXT, totalAmount REAL);
    CREATE TABLE finance_budgets (id TEXT PRIMARY KEY, dept TEXT, fiscalYear TEXT, allocated REAL, status TEXT, data TEXT);
    CREATE TABLE admin_letters (id TEXT PRIMARY KEY, refNo TEXT, letterNo TEXT, subject TEXT, recipient TEXT, body TEXT, category TEXT, status TEXT, date TEXT, createdBy TEXT, signature TEXT, notes TEXT, attachments TEXT, comments TEXT);
    INSERT INTO employees VALUES ('E1','Ali Field','Exploration','Active','050','ali@fac.test','Guide',''), ('E2','Mona Field','Exploration','Active','051','','Guide',''), ('E3','Sara Field','Exploration','Active','052','','Guide',''),
      ('E9','Hadi Head','Projects','Active','059','head@fac.test','Executive','Senior Projects Executive / Exploration Office Manager');`);
  for (const make of [ensureExplorationSchema, ensureDestinationSchema, ensureTrainingSchema, ensureMarketingSchema]) make(db());
  saveRow(db(), 'exploration_sites', 'R1', { name: 'North ridge', type: 'Trail', difficulty: 'Moderate', hazards: 'Loose rock', resurveyEvery: '12 months', distance: 5, gpsLat: 25.1, gpsLng: 56.1, lastSurvey: inDays(-30), status: 'Surveyed' });
  member('E1', 'Ali Field', { role: 'Leader', canLead: 'Hard' });
  member('E2', 'Mona Field');
  member('E3', 'Sara Field');
  kitItem('EXK-01');
});
afterEach(() => { state.db = null; });

describe('rules', () => {
  it('finds the manager by the HR title only', () => {
    expect(['Senior Projects Executive / Exploration Office Manager', 'Exploration Manager', 'Exploration Guide / Office Manager', 'Projects Manager'].map(isManagerTitle)).toEqual([true, true, false, false]);
  });
  it('raises the alarm at 45, 90 and 120 minutes, and at once for a call for help', () => {
    const team = { startedAt: '2026-01-01T06:00:00Z', lastAt: '2026-01-01T06:00:00Z', checkEvery: 1, status: 'Out' };
    const at = (m: number) => Date.parse('2026-01-01T07:00:00Z') + m * 60000;
    expect([-31, -30, 44, 45].map(m => teamStage(team, at(m)))).toEqual(['On time', 'Due soon', 'Due soon', 'Overdue']);
    expect([44, 45, 89, 90, 119, 120].map(m => alarmLevel(team, at(m)))).toEqual([0, 1, 1, 2, 2, 3]);
    expect([alarmLevel({ ...team, lastMessage: 'SOS' }, at(-50)), alarmLevel({ ...team, lastMessage: 'Need help' }, at(-50)), alarmLevel({ ...team, status: 'Back safe' }, at(500))]).toEqual([3, 2, 0]);
  });
  it('says why a person or an item may not go', () => {
    const good = { active: true, clearedAt: 'x', role: 'Guide', firstAid: 'WFR', aidUntil: '2026-06-30', canLead: 'Moderate' };
    expect([notCleared(good, '2026-06-30'), notCleared(good, '2026-07-01')]).toEqual(['', expect.stringMatching(/ends 2026-06-30/)]);
    expect([canLead(good, 'Moderate'), canLead(good, 'Hard'), canLead({}, 'Easy'), canLead(good, '')]).toEqual([true, false, false, true]);
    const rope = { kind: 'Rope', bought: '2021-06-30', every: '3 months', lastCheck: '2026-04-30', lastResult: 'Passed' };
    expect([kitProblem(rope, '2026-06-29'), kitProblem(rope, '2026-06-30')]).toEqual(['', expect.stringMatching(/5 years/)]);
    expect(kitProblem({ ...rope, bought: '2025-01-01' }, '2026-07-31')).toMatch(/by 2026-07-30/);
    expect(kitStage({ every: 'Before each mission', lastCheck: '2026-01-01', lastResult: 'Passed', checkedSince: false }, '2026-01-02')).toBe('Check due');
    expect(shiftMonths('2026-01-31', 1)).toBe('2026-02-28');
  });
  it('reads a GPX track and refuses anything else', () => {
    expect(readGpx(xml)).toMatchObject({ km: 1.1, latitude: 25.1 });
    for (const bad of ['<!DOCTYPE x><gpx></gpx>', '<kml/>', '<gpx></gpx>', xml.replace('25.11', '99')]) expect(typeof readGpx(bad)).toBe('string');
    expect([gpsOf('25.1, 56.1'), gpsOf('125.1, 56.1'), gpsOf('north')]).toEqual([{ latitude: 25.1, longitude: 56.1 }, null, null]);
  });
  it('closes a route for floods, storms and closures and shows caution for the rest', () => {
    const site = { id: 'A' };
    const warn = (more: Rec) => [{ siteId: 'A', status: 'Active', type: 'Heat', ...more }];
    expect([routeStage(site, [], undefined, today), routeStage(site, [], { heat: 40 }, today), routeStage(site, [], { flood: 'High' }, today), routeStage(site, warn({}), undefined, today), routeStage(site, warn({ until: inDays(-1) }), undefined, today), routeStage(site, warn({ type: 'Closure', until: inDays(-1) }), undefined, today), routeStage(site, [], undefined, today, true)])
      .toEqual(['Open', 'Caution', 'Closed', 'Caution', 'Open', 'Closed', 'Closed']);
    const rain = { id: 'A', lastSurvey: '2026-01-01', resurveyEvery: 'After heavy rain' };
    expect([resurveyDue(rain, []), resurveyDue(rain, [{ siteId: 'A', date: '2026-02-01', weather: 'Heavy rain' }]), surveyStage({ id: 'B' }, [], today)]).toEqual(['', '2026-02-01', 'New']);
  });
  it('ranks finds, notices worse ones and wants a control for each hazard', () => {
    expect([findPriority({ condition: 'Damaged' }), findPriority({ condition: 'Weathered', threats: ['Graffiti'] }), findPriority({ condition: 'Good', threats: ['Flood'] })]).toEqual(['High', 'High', 'Low']);
    expect([gotWorse({ id: 'F', firstCondition: 'Good' }, [{ findId: 'F', at: '1', condition: 'Weathered' }]), gotWorse({ id: 'F', firstCondition: 'Good' }, [])]).toEqual([true, false]);
    expect([hazardWithoutControl('Rock: helmets\nHeat'), hazardWithoutControl('Rock: helmets')]).toEqual(['Heat', '']);
  });
  it('counts a mission once on its line', () => {
    const lines = budgetLines({ lines: [{ line: 'Expeditions', year: '2026', approved: 1000 }], missions: [{ startDate: '2026-02-01', budget: 300, status: 'Approved' }, { startDate: '2026-02-01', budget: 300, actualCost: 250, status: 'Completed' }, { startDate: '2026-02-01', budget: 999, status: 'In approval' }], equipment: [], costs: [] }, '2026');
    expect(lines[0]).toMatchObject({ committed: 300, spent: 250, free: 450 });
  });
});

describe('access', () => {
  it('is for the team, the manager by title, the main manager, and Finance on what it signs', async () => {
    for (const who of ['proj', 'dest']) { await refused(who, 'missions', plan(), 403, /access is required/); expect((await load(who)).error).toMatch(/access is required/); }
    const [mine, head, omar, fin] = [await load('ali'), await load('head'), await load('omar'), await load('fin')];
    expect([mine.seats, head.seats, omar.places, fin.sites]).toEqual([['Risk review'], ['Risk review', 'Exploration Manager'], false, undefined]);
    expect(departmentApiDenial({ role: 'Employee', dept: 'Projects' }, '/api/exploration/pages')).toBeNull();
    expect((await send('nothing', { action: 'x' })).status).toBe(404);
    for (const table of ['exploration_records', 'exploration_files']) expect(BRIDGE_TABLES).not.toContain(table);
    expect(EXPLORATION_READ_ONLY).toContain('exploration_missions');
  });
  it('writes one audit line and one history line, once per operation', async () => {
    const body = { ...plan(), operationId: randomUUID() };
    await ok('ali', 'missions', body);
    await send('missions', body);
    const count = (table: string) => Number(db().exec(`SELECT COUNT(*) FROM ${table}`)[0].values[0][0]);
    expect([count('admin_audit_logs'), count('exploration_audit_log'), tableRows(db(), 'exploration_missions').length]).toEqual([1, 1, 1]);
  });
});

describe('missions', () => {
  it('cannot be sent without an emergency plan, and goes from plan to closed', async () => {
    await refused('ali', 'missions', plan({ emergencyPlan: '' }), 400, /emergency plan/);
    const id = await inField();
    expect(id).toBe(`EXP-${year}-001`);
    expect(get('exploration_missions', id)).toMatchObject({ status: 'In the field', dutyOfficer: 'sara' });
    expect(rec('kit', 'EXK-01').missionId).toBe(id);
    const [team] = teamOf(id);
    await ok('sara', 'tracking', { action: 'check-in', id: team.id, message: 'OK', position: 'Camp 1', people: 2 });
    await refused('sara', 'tracking', { action: 'back', id: team.id, people: 1 }, 409, /2 people left/);
    await ok('sara', 'tracking', { action: 'back', id: team.id, people: 2 });
    expect(get('exploration_missions', id).status).toBe('Debrief');
    await refused('ali', 'missions', { action: 'close', id, note: 'Done' }, 409, /field report/);
    const report = await ok('ali', 'reports', { action: 'create', missionId: id, summary: 'All good', lessons: 'Start earlier' });
    await refused('ali', 'reports', { action: 'approve', id: report }, 403, /Exploration Manager/);
    await ok('head', 'reports', { action: 'approve', id: report });
    await refused('ali', 'missions', { action: 'close', id, note: 'Done' }, 409, /Return the kit/);
    await ok('ali', 'kit', { action: 'bring-back', id: 'EXK-01', state: 'Good' });
    await ok('ali', 'missions', { action: 'close', id, note: 'Done' });
    expect(get('exploration_missions', id).status).toBe('Completed');
  });
  it('is stopped by certificates, leave, other missions, kit, leaders and group size', async () => {
    const tries: [() => void, RegExp, Body?][] = [
      [() => member('E2', 'Mona Field', { aidUntil: inDays(0) }), /Mona Field has a first aid certificate/],
      [() => db().run("INSERT INTO leave_requests VALUES ('L','E2','Mona Field','Approved',?,?)", [today, today]), /on leave/],
      [() => kitItem('EXK-01', { every: '3 months', lastCheck: inDays(-120) }), /must be checked again/],
      [() => member('E1', 'Ali Field', { role: 'Leader', canLead: 'Easy' }), /may not lead/],
      [() => saveRow(db(), 'exploration_sites', 'R1', { maxGroup: 1 }), /1 people at most/],
    ];
    const id = await ok('ali', 'missions', plan());
    for (const [change, words] of tries) {
      const [team, kit, site] = [tableRows(db(), 'exploration_team'), expRecords(db(), 'kit'), get('exploration_sites', 'R1')];
      change();
      await refused('mona', 'missions', { action: 'approve', id }, 409, words);
      for (const row of team) saveRow(db(), 'exploration_team', String(row.id), row);
      for (const row of kit) saveExpRecord(db(), 'kit', String(row.id), row, ago(1));
      saveRow(db(), 'exploration_sites', 'R1', { ...site, maxGroup: 0 });
      db().run('DELETE FROM leave_requests');
    }
    await refused('ali', 'missions', plan({ title: 'Second' }), 409, /already on EXP/);
  });
  it('is signed by other people, and by Finance when it costs money', async () => {
    const id = await ok('ali', 'missions', plan({ budget: 500 }));
    await refused('ali', 'missions', { action: 'approve', id }, 403, /own/i);
    await ok('mona', 'missions', { action: 'approve', id });
    await refused('mona', 'missions', { action: 'approve', id }, 403, /already signed/);
    await ok('head', 'missions', { action: 'approve', id });
    expect(get('exploration_missions', id).waitingFor).toBe('Finance');
    await refused('fin', 'missions', { action: 'approve', id }, 409, /Expeditions line has AED 0/);
    expect((await load('fin')).missions).toHaveLength(1);
    saveExpRecord(db(), 'line', 'L', { line: 'Expeditions', year, approved: 1000 }, ago(1));
    await ok('fin', 'missions', { action: 'approve', id });
    expect([get('exploration_missions', id).status, expRecords(db(), 'decision').length]).toEqual(['Approved', 3]);
  });
  it('does not leave without a go, today\'s check, an open route and a duty officer at the base', async () => {
    const id = await approved();
    await refused('ali', 'missions', { action: 'go', id, decision: 'Go', weather: 'Clear' }, 409, /today's check/);
    await ok('ali', 'conditions', conditions({ flood: 'High' }));
    await refused('ali', 'missions', { action: 'go', id, decision: 'Go', weather: 'Clear' }, 409, /closed today/);
    await refused('mona', 'missions', { action: 'go', id, decision: 'Go', weather: 'Clear' }, 403, /leader/);
    await ok('ali', 'missions', { action: 'go', id, decision: 'No-go: delay', weather: 'Flood', reason: 'Flood', newStart: inDays(3) });
    expect(get('exploration_missions', id)).toMatchObject({ startDate: inDays(3), endDate: inDays(4), status: 'Approved' });
    await refused('ali', 'missions', { action: 'start', id, dutyOfficer: 'sara' }, 409, /Record go/);
    saveRow(db(), 'exploration_missions', id, { startDate: today });
    await ok('ali', 'conditions', conditions());
    await ok('ali', 'missions', { action: 'go', id, decision: 'Go', weather: 'Clear' });
    await refused('ali', 'missions', { action: 'start', id, dutyOfficer: 'mona' }, 400, /stays at the base/);
    await ok('ali', 'missions', { action: 'start', id, dutyOfficer: 'sara' });
  });
  it('sends scouts with their own device and changes a route only with the manager', async () => {
    member('E2', 'Mona Field', { role: 'Guide', canLead: 'Moderate' });
    kitItem('EXK-02');
    const id = await inField({ kitIds: 'EXK-02' }, { scoutIds: 'E2', scoutDevice: 'EXK-02' });
    expect(teamOf(id).map(team => [team.name, team.people])).toEqual([['Main team', 1], ['Scouts', 1]]);
    await ok('sara', 'tracking', { action: 'back', id: teamOf(id)[1].id, people: 1 });
    expect(get('exploration_missions', id).status).toBe('In the field');
    saveRow(db(), 'exploration_sites', 'R2', { ...get('exploration_sites', 'R1'), id: 'R2', name: 'South wadi' });
    await ok('ali', 'missions', { action: 'reroute', id, siteId: 'R2', reason: 'Rock fall' });
    const ask = expRecords(db(), 'reroute')[0].id;
    await refused('head', 'missions', { action: 'approve', id: ask }, 409, /today's check/);
    await ok('ali', 'conditions', conditions({ siteId: 'R2' }));
    await ok('head', 'missions', { action: 'approve', id: ask });
    expect(get('exploration_missions', id).targetArea).toBe('South wadi');
  });
  it('comes back with the reason, is changed and sent again', async () => {
    const id = await ok('ali', 'missions', plan());
    await refused('mona', 'missions', { action: 'return', id }, 400, /reason/);
    await ok('mona', 'missions', { action: 'return', id, reason: 'Add a medic' });
    expect(get('exploration_missions', id)).toMatchObject({ status: 'Planning', returnReason: 'Add a medic' });
    await ok('ali', 'missions', { ...plan({ title: 'North ridge two' }), action: 'update', id, send: 'Yes' });
    expect(get('exploration_missions', id)).toMatchObject({ status: 'In approval', title: 'North ridge two', returnReason: '' });
    const draft = await ok('ali', 'missions', { action: 'draft', title: 'Idea' });
    await refused('ali', 'missions', { action: 'submit', id: draft }, 409, /Finish the plan/);
    await ok('ali', 'missions', { action: 'delete', id: draft });
  });
});

describe('check-ins', () => {
  it('tells the duty officer, then the manager, then the main manager, and makes one incident', async () => {
    const id = await inField();
    const team = String(teamOf(id)[0].id);
    const late = async (minutes: number) => { state.bell = []; saveExpRecord(db(), 'team', team, { lastAt: ago(120 + minutes) }, ago(1)); await load('ali'); return [...new Set(state.bell.map(item => item.user))].sort(); };
    expect([await late(30), await late(46), await late(91), await late(121)]).toEqual([[], ['sara'], ['head', 'sara'], ['head', 'omar', 'sara']]);
    expect([overdueIncidents(db(), new Date()), overdueIncidents(db(), new Date())]).toEqual([1, 0]);
    expect(expRecords(db(), 'incident')[0]).toMatchObject({ kind: 'Overdue team', missionId: id, auto: true });
    await ok('sara', 'tracking', { action: 'escalate', id: team, step: 'Manager told' });
    await ok('sara', 'tracking', { action: 'back', id: team, people: 2 });
    state.bell = []; await load('ali');
    expect(state.bell).toEqual([]);
  });
  it('treats a missing person as a call for help and refuses a time that cannot be', async () => {
    const team = teamOf(await inField())[0].id;
    state.bell = [];
    await ok('sara', 'tracking', { action: 'check-in', id: team, message: 'OK', people: 1 });
    expect(rec('team', String(team)).lastMessage).toBe('Need help');
    expect(state.bell.map(item => item.user).sort()).toEqual(['head', 'sara']);
    await refused('sara', 'tracking', { action: 'check-in', id: team, message: 'OK', people: 3 }, 400, /left with 2/);
    await refused('sara', 'tracking', { action: 'check-in', id: team, message: 'OK', people: 2, date: inDays(1), time: '10:00' }, 400, /future/);
  });
});

describe('sites and conditions', () => {
  it('needs a real track, and hands over only a surveyed route', async () => {
    const site: Body = { action: 'create', name: 'Coast path', type: 'Coast', grade: 'Easy', hazards: 'Tide', resurveyEvery: '24 months' };
    await refused('ali', 'sites', site, 400, /GPX/);
    await refused('ali', 'sites', { ...site, gpx: gpx('<!DOCTYPE a><gpx/>') }, 400, /not allowed/);
    const id = await ok('ali', 'sites', { ...site, gpx: gpx() });
    expect(get('exploration_sites', id)).toMatchObject({ distance: 1.1, status: 'New' });
    await refused('head', 'sites', { action: 'hand-over', id }, 409, /current survey/);
    await ok('ali', 'sites', { action: 'survey', id, gpx: gpx() });
    expect(expRecords(db(), 'survey').filter(row => row.siteId === id)).toHaveLength(1);
    await refused('ali', 'sites', { action: 'hand-over', id }, 403, /Exploration Manager/);
    await ok('head', 'sites', { action: 'hand-over', id });
    expect(get('destinations', String(get('exploration_sites', id).destId))).toMatchObject({ name: 'Coast path', type: 'Beach', status: 'Open' });
    await refused('head', 'sites', { action: 'delete', id }, 409, /Close it instead/);
  });
  it('shares a warning with Destinations without closing the site there', async () => {
    await refused('ali', 'conditions', { action: 'issue', siteId: 'R1', type: 'Closure', message: 'Rock fall', share: 'Yes' }, 409, /not handed over/);
    await ok('head', 'sites', { action: 'hand-over', id: 'R1' });
    await ok('ali', 'conditions', { action: 'issue', siteId: 'R1', type: 'Closure', message: 'Rock fall', share: 'Yes' });
    const [warning] = expRecords(db(), 'warning');
    expect(get('warnings', String(warning.sharedId))).toMatchObject({ accessRestriction: 'Warning only', status: 'Active' });
    await refused('ali', 'conditions', { action: 'lift', id: warning.id, reason: 'Clean' }, 403, /Exploration Manager/);
    await ok('head', 'conditions', { action: 'lift', id: warning.id, reason: 'Clean' });
    expect(get('warnings', String(warning.sharedId)).status).toBe('Closed');
    saveRow(db(), 'warnings', 'W9', { destId: get('exploration_sites', 'R1').destId, accessRestriction: 'Close site', status: 'Active', dateIdentified: today });
    expect((await load('ali')).closedThere).toHaveLength(1);
  });
});

describe('heritage', () => {
  const find = (more: Body = {}): Body => ({ action: 'create', title: 'Camel rider', type: 'Petroglyph', gps: '25.123456, 56.654321', place: 'North ridge', description: 'One rider', condition: 'Good', threats: 'Walkers', files: png, ...more });
  it('shows the exact place to the team only and writes it nowhere else', async () => {
    await refused('ali', 'heritage', find({ description: 'At 25.123456, 56.654321' }), 400, /GPS location only/);
    const id = await ok('ali', 'heritage', find());
    expect(id).toBe('PG-001');
    expect([(await load('mona')).finds[0].latitude, (await load('head')).finds[0].latitude, (await load('omar')).finds[0].latitude]).toEqual([25.123456, 25.123456, undefined]);
    expect(JSON.stringify(await load('omar'))).not.toContain('25.123456');
    for (const table of ['admin_audit_logs', 'exploration_audit_log', 'exploration_petroglyphs']) expect(JSON.stringify(queryAll(db(), table))).not.toContain('25.123456');
    expect(JSON.stringify(state.bell)).not.toContain('25.123456');
    await refused('omar', 'heritage', { ...find(), action: 'update', id }, 403, /team/);
  });
  it('goes from damaged to protection to a letter in Administration', async () => {
    const id = await ok('ali', 'heritage', find());
    await refused('ali', 'heritage', { action: 'verify', id }, 403, /other than the finder/);
    await ok('mona', 'heritage', { action: 'verify', id });
    await ok('ali', 'heritage', { action: 'check', id, condition: 'Damaged', threats: 'Graffiti' });
    expect(get('exploration_petroglyphs', id)).toMatchObject({ status: 'Needs protection', priority: 'High' });
    await ok('ali', 'heritage', { action: 'protect', id, text: 'Rope off', owner: 'Mona Field', due: inDays(3) });
    await ok('ali', 'heritage', { action: 'report', id, recipient: 'Tourism and Antiquities', message: 'Please help' });
    const [letter] = queryAll(db(), 'admin_letters');
    expect([letter.status, letter.recipient, String(letter.letterNo)]).toEqual(['Draft', 'Tourism and Antiquities', expect.stringMatching(/^FAC-LTR-OUT-/)]);
    expect(JSON.stringify(letter)).not.toContain('56.65');
    await ok('mona', 'heritage', { action: 'action-done', id: expRecords(db(), 'protection')[0].id });
  });
  it('takes the place out of pictures and clips', () => {
    const exif = Buffer.concat([Buffer.from([0xff, 0xe1, 0, 30]), Buffer.from('Exif\0\0', 'latin1'), Buffer.from([0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0])]);
    const jpeg = cleanMedia('a.jpg', Buffer.concat([Buffer.from([0xff, 0xd8]), exif, Buffer.from([0xff, 0xfe, 0, 6]), Buffer.from('GPS!'), Buffer.from([0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9])]));
    expect(Buffer.from(jpeg).toString('latin1')).not.toContain('GPS!');
    expect(jpeg[2 + 4 + 6 + 8 + 2 + 9]).toBe(6);
    expect([...jpeg.slice(-7)]).toEqual([2, 1, 2, 3, 0xff, 0xd9].length === 6 ? [0, 2, 1, 2, 3, 0xff, 0xd9] : []);
    const clip = cleanMedia('a.mp4', Buffer.from('....+25.1234+056.1234/....'));
    expect(Buffer.from(clip).toString()).toBe('....+00.0000+000.0000/....');
    const box = Buffer.from(cleanMedia('b.mp4', Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from('loci'), Buffer.alloc(12, 7), Buffer.from('rest')])));
    expect(box.subarray(4, 8).toString()).toBe('free');
    expect([...box.subarray(8, 20)].every(byte => byte === 0) && box.subarray(20).toString()).toBe('rest');
  });
});

describe('reports, incidents, team, kit and money', () => {
  it('sends reviewed photos to the Marketing library once', async () => {
    const id = await inField();
    const report = await ok('ali', 'reports', { action: 'create', missionId: id, summary: 'Good', lessons: 'One\nTwo', files: png });
    const file = queryAll(db(), 'exploration_files').find(row => row.recordId === report)!.id;
    await refused('ali', 'reports', { action: 'send-media', id: report, fileIds: file }, 409, /reviewed/);
    await ok('head', 'reports', { action: 'approve', id: report });
    await ok('ali', 'reports', { action: 'send-media', id: report, fileIds: file });
    await refused('ali', 'reports', { action: 'send-media', id: report, fileIds: file }, 409, /already/);
    expect(tableRows(db(), 'marketing_media')).toEqual([expect.objectContaining({ kind: 'Photo', status: 'Waiting approval' })]);
    const lesson = (get('exploration_reports', report).lessons as Rec[])[0];
    await ok('ali', 'reports', { action: 'lesson', id: report, lessonId: lesson.id, what: 'New start time' });
  });
  it('gives the picture without its place to anybody outside the team', async () => {
    const id = await inField();
    const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 16]), Buffer.from('Exif\0\0PLACE:25', 'latin1'), Buffer.from([0xff, 0xda, 0, 2, 1, 2, 0xff, 0xd9])]);
    const report = await ok('ali', 'reports', { action: 'create', missionId: id, summary: 'Good', lessons: 'One', files: JSON.stringify([{ name: 'a.jpg', data: 'data:image/jpeg;base64,' + jpg.toString('base64') }]) });
    const file = queryAll(db(), 'exploration_files').find(row => row.recordId === report)!.id;
    const open = async (who: string) => { state.username = who; const answer = await GET(new NextRequest(`http://localhost/api/exploration/pages?file=${file}`)); return [answer.status, Buffer.from(await answer.arrayBuffer()).toString('latin1').includes('PLACE')]; };
    expect([await open('mona'), await open('omar')]).toEqual([[200, true], [200, false]]);
    expect((await open('fin'))[0]).toBe(403);
  });
  it('closes a near miss after its cause and action', async () => {
    const id = await ok('mona', 'incidents', { action: 'create', what: 'Stone fell', kind: 'Near miss', where: 'R1', date: today, time: '00:00', severity: 'Minor' });
    expect(id).toBe('INC-001');
    await ok('head', 'incidents', { action: 'investigate', id, owner: 'Mona Field' });
    await refused('mona', 'incidents', { action: 'add-action', id, text: 'Net', owner: 'Mona Field', due: inDays(2) }, 400, /root cause/);
    await ok('mona', 'incidents', { action: 'add-action', id, rootCause: 'Rain', text: 'Net', owner: 'Mona Field', due: inDays(2) });
    await refused('head', 'incidents', { action: 'close', id }, 409, /Still open: Net/);
    await ok('mona', 'incidents', { action: 'action-done', id, actionId: (rec('incident', id).actions as Rec[])[0].id });
    await refused('mona', 'incidents', { action: 'close', id }, 403, /Exploration Manager/);
    await ok('head', 'incidents', { action: 'close', id });
    expect(rec('incident', id).status).toBe('Closed');
  });
  it('clears a person after the certificate copy, and again after a change', async () => {
    const add: Body = { action: 'create', outsideName: 'Omid Guest', role: 'Guide', firstAid: 'WFR', aidUntil: inDays(200), ropeLevel: 'None' };
    await refused('ali', 'team', add, 400, /certificate copy/);
    const id = await ok('ali', 'team', { ...add, files: png });
    await refused('ali', 'team', { action: 'clear', id }, 403, /Exploration Manager/);
    await ok('head', 'team', { action: 'clear', id, canLead: 'Easy' });
    expect(get('exploration_team', id)).toMatchObject({ canLead: 'Easy' });
    await ok('head', 'team', { action: 'certificate', id, firstAid: 'WFR', aidUntil: inDays(400), ropeLevel: 'None', files: png });
    expect(get('exploration_team', id).clearedAt).toBeFalsy();
  });
  it('lets a Training certificate win over the card', async () => {
    saveRow(db(), 'training_certificates', 'C1', { studentId: 'E2', courseName: 'First aid', duty: 'First aid', expiryDate: inDays(-1), status: 'Valid' });
    const mona = (await load('ali')).members.find((row: Rec) => row.id === 'E2');
    expect([mona.aidUntil, mona.aidFrom]).toEqual([inDays(-1), 'Training']);
  });
  it('retires a rope after a fall and wants a check after each return', async () => {
    const rope = await ok('ali', 'kit', { action: 'create', name: 'Rope 60 m', kind: 'Rope', bought: inDays(-100), every: '6 months' });
    await ok('ali', 'kit', { action: 'check', id: rope, result: 'Passed', fall: 'Yes' });
    expect(rec('kit', rope).status).toBe('Retired');
    await refused('ali', 'kit', { action: 'check', id: 'EXK-01', result: 'Passed' }, 400, /battery/);
  });
  it('moves money through three people, then Finance pays the equipment', async () => {
    db().run("INSERT INTO finance_budgets (id, dept, fiscalYear, allocated, status, data) VALUES ('B1','Exploration',?,5000,'Active',?)", [year, JSON.stringify({ id: 'B1', department: 'Exploration', status: 'Active' })]);
    const ask: Body = { action: 'request', from: 'Not on a line yet', to: 'Equipment', amount: 3000, reason: 'Devices' };
    await refused('ali', 'budget', { ...ask, amount: 9000 }, 409, /5,000/);
    const id = await ok('ali', 'budget', ask);
    for (const who of ['head', 'fin', 'omar']) await ok(who, 'budget', { action: 'approve', id });
    expect((await load('fin')).lines.find((l: Rec) => l.line === 'Equipment')).toMatchObject({ approved: 3000 });
    const item = await ok('ali', 'kit', { action: 'request', name: 'Beacon', quantity: 2, amount: 1200, reason: 'Old ones' });
    await ok('head', 'kit', { action: 'approve', id: item });
    await ok('fin', 'kit', { action: 'approve', id: item });
    expect(queryAll(db(), 'purchase_requests')).toHaveLength(1);
    expect((await load('head')).lines.find((l: Rec) => l.line === 'Equipment')).toMatchObject({ committed: 1200, free: 1800 });
    await refused('head', 'budget', { action: 'cost', line: 'Insurance', description: 'Policy', receiptNo: '1', amount: 10, date: today }, 409, /Insurance has AED 0/);
  });
  it('brings the old browser data in once, with nothing approved', async () => {
    const old = { action: 'import', missions: [{ id: 'm1', title: 'Old trip', status: 'Active', startDate: '2025-01-01' }], sites: [{ id: 's1', name: 'Old cave', type: 'Cave' }], petroglyphs: [{ id: 'p1', name: 'Hand', siteId: 's1', condition: 'Poor' }], fines: [{ id: 'f1', title: 'Fire', amount: 100, date: '2025-02-01' }] };
    await ok('ali', 'import', old);
    expect((await send('import', old)).body).toMatchObject({ count: 0 });
    const seen = await load('mona');
    expect([seen.missions[0].status, seen.finds[0].condition, seen.incidents[0].status]).toEqual(['Planning', 'Damaged', 'Closed']);
  });
  it('reminds people once a day and builds every report without places', async () => {
    member('E2', 'Mona Field', { aidUntil: inDays(10) });
    const { alerts } = dailyReminders(db(), await accountList(), today);
    expect(alerts.map(item => [item.title, item.users])).toContainEqual(['Certificate ends soon', ['mona', 'head']]);
    const data = await load('ali');
    for (const name of ['Missions summary', 'Safety review', 'Routes and sites', 'Heritage condition', 'Team certificates', 'Management review']) { const table = explorationReport(name, data); expect(table.rows.every(line => line.length === table.headers.length), name).toBe(true); }
  });
});
