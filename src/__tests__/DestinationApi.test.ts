import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/destination/pages/route';
import { POST } from '@/app/api/destination/[area]/route';
import { departmentApiDenial } from '@/lib/access-policy';
import { ensureDestinationSchema, ensureExplorationSchema, ensureTrainingSchema, queryAll, queryById } from '@/lib/db';
import { budgetLines, canAppeal, checkpointsOf, closedDays, inspectionStage, itemStage, limitsOf, maskId, missedCheckIn, overtimeOf, patrolCover, rangerStage, repeatPlaces, safeCapacity, scoreOf, SETTINGS, shiftSpan, siteStage, slotsOf, type Rec } from '@/lib/destination-rules';
import { saveDestRecord, syncStages } from '@/lib/destination-server';
import { saveRow, tableRows } from '@/lib/marketing-server';
import { BRIDGE_TABLES, tableAccessDenial } from '@/lib/table-access';

const state = vi.hoisted(() => ({ db: null as Database | null, username: 'staff', role: 'Employee', dept: 'Destination', bell: [] as { user: string; title: string; dedupeKey?: string }[] }));
const PEOPLE: Record<string, { name: string; role: string; dept: string }> = {
  staff: { name: 'Site Staff', role: 'Employee', dept: 'Destination' }, sup: { name: 'Site Supervisor', role: 'Supervisor', dept: 'Destination' }, sup2: { name: 'Second Supervisor', role: 'Supervisor', dept: 'Rangers' },
  rana: { name: 'Rana Ranger', role: 'Employee', dept: 'Rangers' }, zed: { name: 'Zed Ranger', role: 'Employee', dept: 'Rangers' }, fin: { name: 'Fin Manager', role: 'Manager', dept: 'Finance' }, omar: { name: 'Omar Main', role: 'Manager', dept: 'Management' }, hala: { name: 'Hala', role: 'Employee', dept: 'HR' },
};

vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), getDb: async () => state.db, saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({ username: state.username, user: { username: state.username, ...PEOPLE[state.username], role: state.role, dept: state.dept } });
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
const as = (username: string) => { Object.assign(state, { username, role: PEOPLE[username].role, dept: PEOPLE[username].dept }); };

async function send(area: string, body: Body) {
  const response = await POST(new NextRequest('http://localhost/api/destination/' + area, { method: 'POST', body: JSON.stringify({ operationId: randomUUID(), ...body }) }), { params: Promise.resolve({ area }) });
  return { status: response.status, body: await response.json() as Body };
}
async function ok(area: string, body: Body, who?: string): Promise<string> {
  if (who) as(who);
  const result = await send(area, body);
  expect(result.body, `${area} ${body.action}`).toMatchObject({ ok: true });
  return String(result.body.id);
}
async function refused(area: string, body: Body, status: number, words: RegExp, who?: string) {
  if (who) as(who);
  const result = await send(area, body);
  expect([result.status, String(result.body.error)]).toEqual([status, expect.stringMatching(words)]);
}
async function load(who?: string) { if (who) as(who); return (await GET(new NextRequest('http://localhost/api/destination/pages'))).json(); }
const get = (table: string, id: string) => tableRows(db(), table).find(row => row.id === id) as Rec;
const audits = (table: string) => Number(db().exec(`SELECT COUNT(*) FROM ${table}`)[0].values[0][0]);

const line = (name: string, planned: number, destId = '') => saveRow(db(), 'destination_budgets', `L-${name}-${destId}`, { category: name, planned, year, destId, status: 'Approved' });
const finance = (amount: number) => db().run("INSERT INTO finance_budgets (id, dept, fiscalYear, allocated, status, data) VALUES ('B1', 'Destination', ?, ?, 'Active', ?)", [year, amount, JSON.stringify({ id: 'B1', department: 'Destination', status: 'Active' })]);
const site = (more: Body = {}): Body => ({ action: 'create', name: 'Wadi One', type: 'Wadi', region: 'North', capacity: 100, limits: 'Car park: 40', openTime: '06:00', closeTime: '18:00', gatePoints: 'Gate', trailPoints: 'Pool\nTop', ...more });
const fine = (more: Body = {}): Body => ({ action: 'create', destId: 'S1', offence: 'Open fire', offender: 'Sam', idNo: '784-1990-1234567-1', phone: '0501234567', amount: 500, files: png, ...more });
const work = (more: Body = {}): Body => ({ action: 'create', destId: 'S1', job: 'Fix the rail', type: 'Repair', due: inDays(5), cost: 1000, closesSite: 'No', details: 'The rail is loose', ...more });
const shift = (more: Rec = {}) => { saveRow(db(), 'destination_assignments', 'SH', { destId: 'S1', destName: 'Wadi One', rangerId: 'E1', rangerName: 'Rana Ranger', scheduledDate: today, startTime: '00:00', endTime: '23:59', route: 'Full loop', status: 'Checked in', checkedInAt: ago(10), lastSeen: ago(10), createdBy: 'sup', ...more }); return 'SH'; };

beforeEach(async () => {
  const SQL = await initSqlJs();
  state.db = new SQL.Database();
  state.bell = [];
  db().run(`CREATE TABLE admin_audit_logs (id TEXT PRIMARY KEY, action TEXT, actor TEXT, module TEXT, target TEXT, details TEXT, ip TEXT, date TEXT);
    CREATE TABLE employees (id TEXT PRIMARY KEY, name TEXT, dept TEXT, status TEXT, phone TEXT);
    CREATE TABLE leave_requests (id TEXT PRIMARY KEY, empId TEXT, empName TEXT, status TEXT, startDate TEXT, endDate TEXT);
    CREATE TABLE suppliers (id TEXT PRIMARY KEY, name TEXT, status TEXT);
    CREATE TABLE purchase_requests (id TEXT PRIMARY KEY, item TEXT, dept TEXT, status TEXT, estCost REAL, data TEXT);
    CREATE TABLE supplier_invoices (id TEXT PRIMARY KEY, reference TEXT, status TEXT, totalAmount REAL);
    CREATE TABLE finance_budgets (id TEXT PRIMARY KEY, dept TEXT, fiscalYear TEXT, allocated REAL, status TEXT, data TEXT);
    INSERT INTO employees VALUES ('E1','Rana Ranger','Rangers','Active','050'), ('E2','Zed Ranger','Rangers','Active','051'), ('E3','Hala','HR','Active','052');`);
  ensureDestinationSchema(db());
  saveRow(db(), 'destinations', 'S1', { name: 'Wadi One', type: 'Wadi', visitorCapacity: 100, gatePoints: ['Gate'], trailPoints: ['Pool', 'Top'], status: 'Open', softDeleted: 0 });
  as('sup');
});
afterEach(() => { state.db = null; });

describe('rules', () => {
  it('keeps a closure in force until somebody reopens the site', () => {
    const closed = { destId: 'S1', accessRestriction: 'Close site', status: 'Active', dateIdentified: '2026-01-01', reviewDate: '2026-01-03' };
    const limited = { ...closed, accessRestriction: 'Limited access' };
    expect(siteStage('S1', [closed], '2026-01-09')).toBe('Closed');
    expect([siteStage('S1', [limited], '2026-01-02'), siteStage('S1', [limited], '2026-01-09')]).toEqual(['Limited access', 'Open']);
    expect(closedDays({ ...closed, status: 'Closed', endedAt: '2026-01-05' }, '2026-01-01', '2026-12-31')).toBe(5);
  });
  it('takes the smallest limit and builds the entry times', () => {
    expect(limitsOf('Car park: 40\nBeach 120')).toEqual([{ name: 'Car park', people: 40 }, { name: 'Beach', people: 120 }]);
    expect(limitsOf('Car park')).toBeNull();
    expect(safeCapacity({ limits: 'Car park: 40', visitorCapacity: 100 })).toEqual({ name: 'Car park', people: 40 });
    expect(slotsOf({ slotPlaces: 10, slotMinutes: 120, openTime: '06:00', closeTime: '11:00' }, SETTINGS)).toEqual(['06:00', '08:00']);
  });
  it('reads a shift in Dubai time and finds a missed check-in after 45 minutes', () => {
    const night = shiftSpan({ scheduledDate: '2026-01-01', startTime: '20:00', endTime: '04:00' });
    expect((night.to - night.from) / 3600000).toBe(8);
    const planned = { scheduledDate: '2026-01-01', startTime: '06:00', endTime: '14:00', status: 'Planned' };
    const at = (time: string) => Date.parse(`2026-01-01T${time}:00+04:00`);
    expect([missedCheckIn(planned, at('06:44')), missedCheckIn(planned, at('06:46')), missedCheckIn(planned, at('14:01'))]).toEqual([false, true, false]);
    expect(rangerStage({ ...planned, status: 'On patrol', lastSeen: new Date(at('07:00')).toISOString() }, false, at('07:10'))).toBe('On patrol');
    expect(rangerStage(undefined, true, at('07:10'))).toBe('On leave');
    expect(overtimeOf({ ...planned, checkedInAt: new Date(at('06:00')).toISOString() }, new Date(at('15:40')).toISOString())).toBe(1.5);
  });
  it('counts checkpoints, scores, stock and repeat places', () => {
    const s1 = { id: 'S1', gatePoints: ['Gate'], trailPoints: ['Pool', 'Top'] };
    expect([checkpointsOf(s1), checkpointsOf(s1, 'Trail only'), checkpointsOf(s1, 'Gate and car park')]).toEqual([['Gate', 'Pool', 'Top'], ['Pool', 'Top'], ['Gate']]);
    expect(patrolCover([{ id: 'a', destId: 'S1' }], [{ shiftId: 'a', point: 'Gate' }], [s1])).toMatchObject({ done: 1, due: 3 });
    expect(scoreOf([{ text: 'a', answer: 'OK' }, { text: 'b', answer: 'Needs work' }, { text: 'c', answer: 'Not applicable' }])).toBe(75);
    expect([itemStage({ type: 'Stock', quantity: 0 }), itemStage({ type: 'Stock', quantity: 5, reorder: 5 }), itemStage({ type: 'Facility' })]).toEqual(['Out of stock', 'Low stock', 'Working']);
    expect(repeatPlaces([1, 2, 3].map(() => ({ destId: 'S1', location: 'Pool', dateTime: today })), today)[0].count).toBe(3);
    expect(inspectionStage({ status: 'Scheduled', inspectionDate: '2020-01-01' }, today)).toBe('Overdue');
    expect([maskId('784-1990-1234567-1'), canAppeal({ status: 'Confirmed', confirmedAt: inDays(-15) }, today), canAppeal({ status: 'Confirmed', confirmedAt: inDays(-14) }, today)]).toEqual(['•••• 67-1', false, true]);
  });
  it('puts money on the site line when there is one, and counts a paid invoice instead of the promise', () => {
    const budgets = [{ category: 'Site maintenance', planned: 1000, year, destId: '' }, { category: 'Site maintenance', planned: 500, year, destId: 'S1' }];
    const lines = budgetLines({ budgets, works: [{ line: 'Site maintenance', destId: 'S1', status: 'Approved', approvedCost: 450 }, { line: 'Site maintenance', destId: 'S2', status: 'Approved', approvedCost: 300, paidAmount: 280, paidAt: today }], orders: [{ status: 'Waiting approval', cost: 999 }], costs: [] }, today);
    expect(lines.map(l => [l.destId, l.committed, l.spent, l.free])).toEqual([['', 0, 280, 720], ['S1', 450, 0, 50]]);
    expect(lines[1].status).toBe('Near limit');
  });
});

describe('the map', () => {
  it('gets the exploration teams that are out, and nothing else about them', async () => {
    expect((await load('sup')).fieldTeams).toEqual([]);
    ensureExplorationSchema(db());
    const team = (id: string, more: Body) => db().run("INSERT INTO exploration_records (id, kind, data, createdAt) VALUES (?, 'team', ?, ?)", [id, JSON.stringify({ name: 'Main team', siteId: 'X1', status: 'Out', startedAt: new Date().toISOString(), lastAt: new Date().toISOString(), checkEvery: 2, dutyName: 'Secret Officer', missionName: 'Secret mission', memberIds: ['E9'], ...more }), today]);
    saveRow(db(), 'exploration_sites', 'X1', { name: 'Ridge', gpsLat: 25.1, gpsLng: 56.1, track: [[25.1, 56.1], [25.2, 56.2]] });
    saveRow(db(), 'exploration_sites', 'X2', { name: 'Secret cave', gpsLat: 25.3, gpsLng: 56.1, track: [[25.3, 56.1], [25.4, 56.2]] });
    team('T1', {}); team('T2', { lastPosition: '25.15, 56.15' }); team('T3', { status: 'Back safe' });
    const { fieldTeams } = await load('sup');
    expect(fieldTeams).toMatchObject([{ id: 'T1', name: 'Main team', latitude: 25.1, longitude: 56.1, stage: 'On time', trail: [[25.1, 56.1], [25.2, 56.2]] }, { id: 'T2', latitude: 25.15, longitude: 56.15 }]);
    expect(JSON.stringify(fieldTeams)).not.toMatch(/Secret|E9/);
    expect((await load('fin')).fieldTeams).toBeUndefined();
  });
});

describe('access', () => {
  it('is for the department, its approvers, and Finance on the budget only', async () => {
    await refused('incidents', { action: 'create' }, 403, /access is required/, 'hala');
    as('hala');
    expect((await GET(new NextRequest('http://localhost/api/destination/pages'))).status).toBe(403);
    const money = await load('fin');
    expect(money.lines).toBeDefined();
    expect(money.fines).toBeUndefined();
    await refused('fines', fine(), 403, /access is required/, 'fin');
    expect((await send('nothing', { action: 'x' })).status).toBe(404);
    const user = (dept: string) => ({ username: 'x', role: 'Manager', dept });
    expect(departmentApiDenial(user('Finance'), '/api/destination/pages')).toBeNull();
    expect(departmentApiDenial(user('Finance'), '/api/destination/fines')).toBeTruthy();
    expect(departmentApiDenial(user('HR'), '/api/destination/pages')).toBeTruthy();
  });
  it('shows the full identity number to supervisors only, and keeps it out of the shared data route', async () => {
    const id = await ok('fines', fine(), 'staff');
    expect((await load('rana')).fines[0]).toMatchObject({ idNo: '•••• 67-1', phone: '' });
    expect((await load('sup')).fines[0]).toMatchObject({ idNo: '784-1990-1234567-1', phone: '0501234567' });
    expect(JSON.stringify(queryById(db(), 'fines', id))).not.toMatch(/1234567/);
    for (const table of ['destination_records', 'destination_files']) expect(BRIDGE_TABLES).not.toContain(table);
    expect(tableAccessDenial({ username: 'x', role: 'Employee', dept: 'HR' }, 'fines', 'read')).toBeTruthy();
  });
  it('writes one audit line and one history line, once per operation', async () => {
    const body = { ...site({ name: 'Wadi Two' }), operationId: randomUUID() };
    const [a, b] = [audits('admin_audit_logs'), audits('destination_audit_log')];
    await ok('sites', body);
    await send('sites', body);
    expect([audits('admin_audit_logs') - a, audits('destination_audit_log') - b]).toEqual([1, 1]);
    expect(queryAll(db(), 'destinations')).toHaveLength(2);
  });
});

describe('sites and visitors', () => {
  it('adds a site, refuses a second one with the name, and deletes only an unused one', async () => {
    await refused('sites', site({ name: 'Other' }), 403, /Only a supervisor/, 'staff');
    const id = await ok('sites', site({ name: 'Beach' }), 'sup');
    await refused('sites', site({ name: ' beach ' }), 409, /already exists/);
    await refused('sites', site({ name: 'X', limits: 'Car park' }), 400, /name and a number/);
    await refused('sites', { action: 'delete', id }, 403, /Destinations manager/);
    await ok('sites', { action: 'delete', id }, 'omar');
    await ok('sites', { action: 'count', id: 'S1', in: 5 });
    await refused('sites', { action: 'delete', id: 'S1' }, 409, /already has records/);
  });
  it('closes a site and reopens it through the head', async () => {
    await ok('sites', { action: 'close', id: 'S1', type: 'Flash flood', message: 'Water is rising' }, 'staff');
    expect(get('destinations', 'S1').status).toBe('Closed');
    const warning = String(queryAll(db(), 'warnings')[0].id);
    await refused('warnings', { action: 'end', id: warning, reason: 'x' }, 409, /Use Reopen/);
    const ask = await ok('sites', { action: 'reopen', id: 'S1', reason: 'Water is down' }, 'sup');
    await refused('sites', { action: 'approve', id: ask }, 403, /waits for|own request/);
    expect(get('destinations', 'S1').status).toBe('Closed');
    await ok('sites', { action: 'approve', id: ask }, 'omar');
    expect(get('destinations', 'S1').status).toBe('Open');
  });
  it('counts visitors and keeps timed entry inside its places', async () => {
    await refused('sites', { action: 'count', id: 'S1', out: 2 }, 409, /More people left/);
    await ok('sites', { action: 'count', id: 'S1', in: 9 });
    const id = await ok('sites', site({ name: 'Slots', slotPlaces: 5, slotMinutes: 60 }));
    const entry = { action: 'entry', id, date: inDays(1), slot: '07:00', people: 4, name: 'Mona' };
    await ok('sites', entry);
    await refused('sites', entry, 409, /Only 1 places/);
    await refused('sites', { ...entry, slot: '07:30' }, 400, /entry times/);
  });
  it('ends a dated warning by itself but never a closure', () => {
    saveRow(db(), 'warnings', 'W1', { destId: 'S1', accessRestriction: 'Limited access', status: 'Active', dateIdentified: inDays(-5), reviewDate: inDays(-1) });
    saveRow(db(), 'warnings', 'W2', { destId: 'S1', accessRestriction: 'Close site', status: 'Active', dateIdentified: inDays(-5), reviewDate: inDays(-1) });
    syncStages(db(), today, new Date().toISOString());
    expect([get('warnings', 'W1').status, get('warnings', 'W2').status, get('destinations', 'S1').status]).toEqual(['Closed', 'Active', 'Closed']);
  });
});

describe('rangers', () => {
  const plan = (more: Body = {}): Body => ({ action: 'shift', rangerId: 'E1', destId: 'S1', date: inDays(1), from: '06:00', to: '14:00', ...more });
  it('plans no shift on a day of approved leave, today or later', async () => {
    db().run("INSERT INTO leave_requests VALUES ('L1', 'E1', 'Rana Ranger', 'Approved', ?, ?), ('L2', 'E2', 'Zed Ranger', 'Pending', ?, ?)", [inDays(3), inDays(5), inDays(3), inDays(5)]);
    await refused('rangers', plan({ date: inDays(4) }), 409, /Rana Ranger is on leave from .* to /, 'sup');
    await ok('rangers', plan({ date: inDays(6) }));
    await ok('rangers', plan({ date: inDays(4), rangerId: 'E2' }));
  });
  it('plans no shift after the first aid certificate in Training has ended', async () => {
    ensureTrainingSchema(db());
    const aid = (id: string, expiryDate: string) => saveRow(db(), 'training_certificates', id, { number: id, studentId: 'E1', courseId: 'C1', courseName: 'First aid', duty: 'First aid', issueDate: '2024-01-01', expiryDate, status: 'Valid' });
    aid('OLD', inDays(3));
    await refused('rangers', plan({ date: inDays(5) }), 409, /First aid certificate of Rana Ranger ends on/);
    await ok('rangers', plan({ date: inDays(2) }));
    aid('NEW', inDays(300));
    await ok('rangers', plan({ date: inDays(5) }));
  });
  it('plans a shift for a person of the Rangers department without a clash', async () => {
    await refused('rangers', plan(), 403, /Only a supervisor/, 'rana');
    await refused('rangers', plan({ rangerId: 'E3' }), 400, /Choose the ranger/, 'sup');
    await ok('rangers', plan());
    await refused('rangers', plan({ from: '13:00', to: '20:00' }), 409, /already has a shift/);
    expect(state.bell.some(b => b.user === 'rana' && b.title === 'New shift')).toBe(true);
  });
  it('scans checkpoints of the route once, by the ranger or a supervisor', async () => {
    const id = shift();
    await refused('rangers', { action: 'scan', id, point: 'Gate' }, 403, /Only the ranger/, 'zed');
    await ok('rangers', { action: 'scan', id, point: 'gate' }, 'rana');
    await refused('rangers', { action: 'scan', id, point: 'Gate' }, 409, /already scanned/);
    await refused('rangers', { action: 'scan', id, point: 'Moon' }, 400, /not a checkpoint/);
    expect(get('destination_assignments', id).status).toBe('On patrol');
  });
  it('sends the hours beyond the shift for approval, and pays them from the overtime line only', async () => {
    const id = shift({ startTime: '00:00', endTime: '00:30', checkedInAt: ago(150), lastSeen: ago(5) });
    await ok('rangers', { action: 'checkout', id }, 'rana');
    const item = (await load('omar')).overtime[0];
    expect(item).toMatchObject({ hours: 2, status: 'Waiting approval' });
    await refused('overtime', { action: 'approve', id: item.id }, 403, /waits for/, 'sup');
    await refused('overtime', { action: 'approve', id: item.id, amount: 200 }, 409, /budget change/, 'omar');
    line('Ranger overtime', 1000);
    await ok('overtime', { action: 'approve', id: item.id, amount: 200 });
    expect((await load()).lines.find((l: Rec) => l.line === 'Ranger overtime').spent).toBe(200);
  });
  it('tells the supervisors about a missed check-in when a page is opened', async () => {
    shift({ lastSeen: ago(60) });
    await load('staff');
    const missed = state.bell.filter(b => b.title === 'Missed check-in');
    expect(missed.map(b => b.user).sort()).toEqual(['sup', 'sup2']);
    expect(missed[0].dedupeKey).toContain('dest-missed:SH');
  });
  it('tells the Main Manager and the nearest ranger when there is no supervisor', async () => {
    const kept = { sup: PEOPLE.sup, sup2: PEOPLE.sup2 };
    delete PEOPLE.sup; delete PEOPLE.sup2;
    try {
      shift({ lastSeen: ago(60) });
      saveRow(db(), 'destination_assignments', 'SH2', { ...get('destination_assignments', 'SH'), id: 'SH2', rangerId: 'E2', rangerName: 'Zed Ranger', lastSeen: ago(1) });
      await load('staff');
      expect(state.bell.filter(b => b.title === 'Missed check-in').map(b => b.user).sort()).toEqual(['omar', 'zed']);
    } finally { Object.assign(PEOPLE, kept); }
  });
});

describe('fines', () => {
  it('needs a photo, a second person to confirm, and a receipt', async () => {
    await refused('fines', fine({ files: '' }), 400, /photo/);
    expect(queryAll(db(), 'fines')).toHaveLength(0);
    const id = await ok('fines', fine());
    await refused('fines', { action: 'approve', id }, 403, /own request/);
    await refused('fines', { action: 'pay', id, receiptNo: 'R1' }, 409, /confirmed/, 'sup2');
    await ok('fines', { action: 'approve', id });
    await refused('fines', { action: 'pay', id }, 400, /receipt/);
    await ok('fines', { action: 'pay', id, receiptNo: 'R1' });
    expect(get('fines', id)).toMatchObject({ status: 'Paid', paidAmount: 500, receiptNo: 'R1' });
  });
  it('comes back for changes without losing the hidden number', async () => {
    const id = await ok('fines', fine(), 'staff');
    await ok('fines', { action: 'return', id, reason: 'Wrong amount' }, 'sup');
    await refused('fines', { action: 'approve', id }, 409, /sent back/);
    await ok('fines', { ...fine({ amount: 300, idNo: '•••• 67-1', phone: '', files: '' }), action: 'update', id }, 'staff');
    expect((await load('sup')).fines[0]).toMatchObject({ amount: 300, idNo: '784-1990-1234567-1', phone: '0501234567' });
    await ok('fines', { action: 'approve', id });
  });
  it('gives an appeal to the head, who cannot be the one who confirmed', async () => {
    const id = await ok('fines', fine(), 'staff');
    await ok('fines', { action: 'approve', id }, 'omar');
    await ok('fines', { action: 'appeal', id, reason: 'It was not me' }, 'staff');
    await refused('fines', { action: 'reject', id, reason: 'Photo is clear' }, 403, /own request/, 'omar');
    await refused('fines', { action: 'reject', id, reason: 'Photo is clear' }, 403, /waits for/, 'sup');
    PEOPLE.boss = { name: 'Second Main', role: 'Manager', dept: 'Management' };
    await refused('fines', { action: 'approve', id, result: 'Amount reduced', amount: 500 }, 400, /lower/, 'boss');
    await ok('fines', { action: 'approve', id, result: 'Amount reduced', amount: 100 });
    delete PEOPLE.boss;
    expect(get('fines', id)).toMatchObject({ status: 'Confirmed', amount: 100, originalAmount: 500, appealStatus: 'Amount reduced' });
  });
});

describe('inspections, works and stock', () => {
  const answers = (list: string[]) => list.map(answer => ({ answer }));
  const inspect = async () => ok('inspections', { action: 'create', destId: 'S1', checklist: 'Facilities', inspector: 'Site Supervisor', date: today }, 'sup');
  it('is not passed while it is only planned, and needs answers and a photo', async () => {
    const planned = await ok('inspections', { action: 'create', destId: 'S1', checklist: 'Facilities', inspector: 'Site Supervisor', date: inDays(3) });
    expect(get('inspections', planned).status).toBe('Scheduled');
    expect(queryById(db(), 'inspections', planned)?.result || '').toBe('');
    const id = await inspect();
    await refused('inspections', { action: 'pass', id, files: png }, 409, /every check/);
    await ok('inspections', { action: 'answer', id, answers: answers(['OK', 'OK', 'OK', 'OK', 'OK', 'OK']) });
    await refused('inspections', { action: 'pass', id }, 409, /photo/);
    await ok('inspections', { action: 'pass', id, files: png });
    expect(get('inspections', id)).toMatchObject({ status: 'Passed', score: 100 });
  });
  it('a failed one closes the site and opens a job per finding; checked jobs close it', async () => {
    const id = await inspect();
    await ok('inspections', { action: 'answer', id, answers: answers(['Failed', 'Needs work', 'OK', 'OK', 'OK', 'OK']) });
    await refused('inspections', { action: 'pass', id, files: png }, 409, /need work/);
    await ok('inspections', { action: 'fail', id, files: png });
    expect(get('destinations', 'S1').status).toBe('Closed');
    const jobs = queryAll(db(), 'destination_work_orders').map(w => String(w.id));
    expect(jobs).toHaveLength(2);
    as('omar');
    for (const job of jobs) for (const action of ['approve', 'complete', 'check']) await ok('maintenance', { action, id: job });
    expect(get('inspections', id).status).toBe('Actions closed');
    await ok('sites', { action: 'reopen', id: 'S1', reason: 'All repaired' });
  });
  it('approves work only inside its budget line, by the head', async () => {
    const id = await ok('maintenance', work(), 'sup');
    await refused('maintenance', { action: 'approve', id }, 403, /waits for/);
    await refused('maintenance', { action: 'approve', id }, 409, /budget change/, 'omar');
    line('Site maintenance', 1500);
    await ok('maintenance', { action: 'approve', id });
    const second = await ok('maintenance', work({ job: 'Second' }), 'sup');
    await refused('maintenance', { action: 'approve', id: second }, 409, /AED 500 left/, 'omar');
    await refused('maintenance', { action: 'complete', id, cost: 1200 }, 403, /higher cost/, 'sup');
  });
  it('sends contractor work to Finance once and takes the paid invoice as the cost', async () => {
    line('Site maintenance', 5000);
    await ok('maintenance', { action: 'contractor', name: 'Stone Co', service: 'Walls' });
    const id = await ok('maintenance', work({ contractor: 'Stone Co' }));
    await ok('maintenance', { action: 'approve', id }, 'omar');
    await ok('maintenance', { action: 'lpo', id }, 'sup');
    await refused('maintenance', { action: 'lpo', id }, 409, /already sent/);
    const [purchase] = queryAll(db(), 'purchase_requests');
    expect(purchase).toMatchObject({ dept: 'Destination', estCost: 1000 });
    db().run("INSERT INTO supplier_invoices VALUES ('i', ?, 'Paid', 900)", ['FINANCE-PURCHASE:' + purchase.id]);
    const data = await load();
    expect(data.works[0].finance).toBe('Paid');
    expect(data.lines[0]).toMatchObject({ spent: 900, committed: 0 });
  });
  it('keeps a site closed while work that closes it is running', async () => {
    const id = await ok('maintenance', work({ closesSite: 'Yes', cost: 0 }));
    await ok('maintenance', { action: 'approve', id }, 'omar');
    expect(get('destinations', 'S1').status).toBe('Closed');
    await refused('sites', { action: 'reopen', id: 'S1', reason: 'x' }, 409, /not finished/);
  });
  it('orders stock with approval and adds what arrives', async () => {
    const item = await ok('facilities', { action: 'create', destId: 'S1', name: 'Water', kind: 'Stock', quantity: 5, reorder: 10 }, 'staff');
    expect(get('destination_facilities', item)).toMatchObject({ quantity: 5 });
    const order = await ok('facilities', { action: 'order', itemId: item, quantity: 50, cost: 200, supplier: 'Aqua' });
    await refused('facilities', { action: 'receive', id: order, quantity: 50 }, 409, /not on its way/);
    line('Visitor supplies', 1000);
    await ok('facilities', { action: 'approve', id: order }, 'omar');
    await ok('facilities', { action: 'receive', id: order, quantity: 48 }, 'staff');
    expect(get('destination_facilities', item)).toMatchObject({ quantity: 53, status: 'In stock' });
  });
  it('a reported problem opens one repair job, and checking it repairs the item', async () => {
    const id = await ok('facilities', { action: 'create', destId: 'S1', name: 'Toilet', kind: 'Facility', quantity: 1 });
    for (const state of ['Needs repair', 'Out of order']) await ok('facilities', { action: 'problem', id, state, problem: 'Leak', askWork: 'Yes' });
    const jobs = queryAll(db(), 'destination_work_orders');
    expect(jobs).toHaveLength(1);
    as('omar');
    for (const action of ['approve', 'complete', 'check']) await ok('maintenance', { action, id: jobs[0].id });
    expect(get('destination_facilities', id).status).toBe('Working');
  });
});

describe('incidents', () => {
  it('tells the right people, times the answer and closes with a cause', async () => {
    const create = { action: 'create', destId: 'S1', type: 'Fire', severity: 'High', description: 'Smoke at the camp', location: 'Camp' };
    const id = await ok('incidents', create, 'rana');
    expect(new Set(state.bell.map(b => b.user))).toEqual(new Set(['sup', 'sup2', 'omar']));
    await ok('incidents', { action: 'respond', id, ranger: 'Zed Ranger' });
    await refused('incidents', { action: 'close', id, cause: 'a', prevention: 'b' }, 403, /Only a supervisor/);
    await refused('incidents', { action: 'close', id, cause: 'a' }, 400, /happening again/, 'sup');
    await ok('incidents', { action: 'close', id, cause: 'Camp stove', prevention: 'Signs' });
    await refused('incidents', { action: 'respond', id, ranger: 'Zed Ranger' }, 409, /closed/);
    await refused('incidents', { ...create, date: inDays(1), time: '10:00' }, 400, /future/);
  });
});

describe('budget, settings and notes', () => {
  const change: Body = { action: 'request', line: 'Signs and safety', amount: 4000, reason: 'New signs' };
  it('goes Finance then Main Manager when the department has no manager, inside what Finance gave', async () => {
    finance(5000);
    const id = await ok('budget', change, 'sup');
    expect((await load('fin')).budgetChanges[0]).toMatchObject({ chain: ['Finance Manager', 'Main Manager'], waitingFor: 'Finance Manager' });
    await refused('budget', { action: 'approve', id }, 403, /waits for/, 'sup');
    await ok('budget', { action: 'approve', id }, 'fin');
    await ok('budget', { action: 'approve', id }, 'omar');
    expect((await load()).lines[0]).toMatchObject({ line: 'Signs and safety', approved: 4000 });
    const more = await ok('budget', change, 'sup');
    await refused('budget', { action: 'approve', id: more }, 409, /Add to the department budget/, 'fin');
  });
  it('starts with the department manager when there is one', async () => {
    PEOPLE.head = { name: 'Dest Head', role: 'Manager', dept: 'Destination' };
    await ok('budget', change, 'sup');
    const data = await load();
    delete PEOPLE.head;
    expect([data.ownHead, data.budgetChanges[0].waitingFor]).toEqual([true, 'Destinations manager']);
  });
  it('records a small cost only when the line has money', async () => {
    const cost = { action: 'cost', line: 'Signs and safety', description: 'Paint', receiptNo: 'R', amount: 50, date: today };
    await refused('budget', cost, 409, /has AED 0 left/, 'sup');
    line('Signs and safety', 100);
    await ok('budget', cost);
    await refused('budget', { ...cost, amount: 60 }, 409, /has AED 50 left/);
  });
  it('lets only the head save settings, and they take effect', async () => {
    const next = { action: 'save', openTime: '07:00', closeTime: '17:00', heatAbove: 44, supervisorConfirms: 'false', paymentDays: 20 };
    await refused('settings', next, 403, /Destinations manager/, 'sup');
    await ok('settings', next, 'omar');
    const id = await ok('fines', fine(), 'staff');
    expect(get('fines', id).status).toBe('Confirmed');
    expect((await load()).settings).toMatchObject({ openTime: '07:00', supervisorConfirms: false, paymentDays: 20 });
  });
  it('lets Finance write on a budget change and on nothing else', async () => {
    const id = await ok('budget', change, 'sup');
    saveDestRecord(db(), 'order', 'DPO-1', { item: 'x' }, new Date().toISOString());
    await ok('notes', { action: 'comment', recordId: id, text: 'Which signs?' }, 'fin');
    await refused('notes', { action: 'comment', recordId: 'DPO-1', text: 'Hi' }, 404, /not found/);
    await ok('notes', { action: 'comment', recordId: 'Signs and safety|', text: 'Hi' }, 'sup');
  });
});
