import { readFileSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/training/[area]/route';
import { GET } from '@/app/api/training/pages/route';
import { GET as VERIFY } from '@/app/api/training/verify/route';
import { ensureAssetWorkflowSchema, ensureTrainingSchema, queryAll } from '@/lib/db';
import { saveRow, tableRows } from '@/lib/marketing-server';
import { dailyTraining, trainingSystem } from '@/lib/training-jobs';
import { dutyState, missingBeforeShift, safetyBlock, trainingCourses } from '@/lib/training-links';
import { reportDue, trainingReport } from '@/lib/training-reports';
import { addMonths, budgetLines, certStage, hoursOf, initials, invoiceStage, invoiceTotal, outcomeOf, roleRules, sessionStage, staleMaterials, text, type Rec } from '@/lib/training-rules';
import { departmentSnapshot, trainingRecords } from '@/lib/training-server';

/* The Training registers through their real routes, against a fresh in-memory database. */

const state = vi.hoisted(() => ({ db: null as Database | null, username: 'tariq', bell: [] as { user: string; title: string; dedupeKey?: string }[] }));
const PEOPLE: Record<string, { name: string; role: string; dept: string; email: string; managerUsername?: string }> = {
  tariq: { name: 'Tariq Trainer', role: 'Employee', dept: 'Training', email: 'tariq@x.ae' },
  huda: { name: 'Huda Head', role: 'Manager', dept: 'Training', email: 'huda@x.ae' },
  sara: { name: 'Sara Staff', role: 'Employee', dept: 'Events', email: 'sara@x.ae', managerUsername: 'lead' },
  adam: { name: 'Adam Staff', role: 'Employee', dept: 'Events', email: 'adam@x.ae', managerUsername: 'lead' },
  lead: { name: 'Lina Lead', role: 'Manager', dept: 'Events', email: 'lead@x.ae' },
  rana: { name: 'Rana Ranger', role: 'Employee', dept: 'Rangers', email: 'rana@x.ae' },
  fin: { name: 'Fin Manager', role: 'Manager', dept: 'Finance', email: 'fin@x.ae' },
  omar: { name: 'Omar Main', role: 'Manager', dept: 'Management', email: 'omar@x.ae' },
};
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), getDb: async () => state.db, saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => { const authenticate = async () => ({ username: state.username, user: { username: state.username, ...PEOPLE[state.username] } }); return { authenticate, authenticateCsrf: authenticate }; });
vi.mock('@/app/api/sync/store', () => ({ bumpDataStamp: vi.fn() }));
vi.mock('@/lib/approval-engine', () => ({ pickApprover: async () => null }));
vi.mock('@/lib/user-auth', () => ({ listResolvedUsernames: async () => Object.keys(PEOPLE), resolveSystemUser: async (username: string) => { const { managerUsername: _left, ...person } = PEOPLE[username]; return { username, status: 'Active', ...person }; } }));
vi.mock('@/lib/notification-store', () => ({ addNotification: async (item: { user: string; title: string }) => { state.bell.push(item); } }));
vi.mock('@/lib/rate-limiter', () => ({ checkRateLimit: () => true }));

type Body = Record<string, unknown>;
const db = () => state.db!;
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
const inDays = (n: number) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);
const png = JSON.stringify([{ name: 'a.png', data: 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a0000', 'hex').toString('base64') }]);
const accounts = Object.entries(PEOPLE).map(([username, { managerUsername: _left, ...person }]) => ({ username, ...person }));

async function send(area: string, body: Body, who = 'tariq', operationId: string = randomUUID()) {
  state.username = who;
  const response = await POST(new NextRequest('http://localhost/api/training/' + area, { method: 'POST', body: JSON.stringify({ operationId, ...body }) }), { params: Promise.resolve({ area }) });
  return { status: response.status, body: await response.json() as Body };
}
async function ok(area: string, body: Body, who?: string): Promise<string> {
  const result = await send(area, body, who);
  expect(result.body, `${area} ${body.action}`).toMatchObject({ ok: true });
  return String(result.body.id);
}
async function refused(area: string, body: Body, status: number, words: RegExp, who?: string) {
  const result = await send(area, body, who);
  expect([result.status, String(result.body.error)]).toEqual([status, expect.stringMatching(words)]);
}
async function load(who = 'tariq', query = ''): Promise<Record<string, Rec[]> & Rec> { state.username = who; return (await GET(new NextRequest('http://localhost/api/training/pages' + query))).json(); }
const rows = (table: string) => tableRows(db(), table);
const get = (table: string, id: string) => rows(table).find(row => row.id === id) as Rec;
const daily = (day = today) => { const cmd = trainingSystem(db(), accounts, day, `${day}T08:00:00.000Z`); const result = dailyTraining(cmd); return { ...result, alerts: cmd.alerts }; };
const person = (name: string) => String(queryAll(db(), 'employees').find(row => row.name === name)!.id);

const course = (id: string, more: Rec = {}) => saveRow(db(), 'training_courses', id, { code: id, name: `Course ${id}`, category: 'Certification', hours: 8, capacity: 10, passMark: 0, validMonths: 24, status: 'Published', softDeleted: 0, createdBy: 'tariq', ...more });
const trainer = (id: string, more: Rec = {}) => saveRow(db(), 'training_trainers', id, { name: `Trainer ${id}`, kind: 'Outside', teaches: [], qualificationExpiry: inDays(400), practicalAuthorized: 1, status: 'Active', softDeleted: 0, ...more });
const session = (id: string, more: Rec = {}) => saveRow(db(), 'training_batches', id, { code: id, courseId: 'C1', courseName: 'Course C1', startDate: inDays(5), endDate: inDays(5), capacity: 2, trainerId: 'T1', trainerName: 'Trainer T1', venue: 'Training room', status: 'Open', outside: true, ...more });
const enrolled = (id: string, who: string, more: Rec = {}) => saveRow(db(), 'training_enrollments', id, { studentId: person(who), studentName: who, kind: 'Staff', courseId: 'C1', courseName: 'Course C1', batchId: 'S1', batchName: 'S1', status: 'Enrolled', certMonths: 24, createdBy: 'tariq', createdDate: today, enrollDate: today, ...more });
const cert = (id: string, who: string, expiry: string, more: Rec = {}) => saveRow(db(), 'training_certificates', id, { number: `N-${id}`, studentId: person(who), studentName: who, kind: 'Staff', courseId: 'C1', courseName: 'Course C1', issueDate: '2024-01-01', expiryDate: expiry, status: 'Valid', code: 'a'.repeat(24), ...more });
const plan = (more: Body = {}): Body => ({ action: 'create', courseId: 'C1', trainerId: 'T1', start: inDays(3), end: inDays(4), place: 'Training room', seats: 2, outside: 'Yes', weather: 'No', openNow: 'Yes', ...more });
const visitor = (more: Body = {}): Body => ({ action: 'outside', name: 'Vera Visitor', idNumber: '784-1990-1234567-1', mobile: '0501234567', email: 'vera@x.com', nationality: 'Other', emergencyContact: 'Sam 0507654321', courseId: 'C1', vat: '5', due: inDays(10), ...more });

let SQL: Awaited<ReturnType<typeof initSqlJs>>;
let schema: string[];
beforeAll(async () => {
  SQL = await initSqlJs();
  const source = readFileSync(path.join(process.cwd(), 'src/lib/db.ts'), 'utf8');
  schema = ['employees', 'assets', 'asset_requests', 'asset_history', 'work_orders', 'hr_employee_profiles'].map(name => source.match(new RegExp(`CREATE TABLE IF NOT EXISTS ${name} \\([\\s\\S]*?\\);?\``))![0].replace(/`$/, ''));
});
beforeEach(() => {
  state.db = new SQL.Database();
  state.bell = [];
  schema.forEach(sql => db().run(sql));
  db().run(`CREATE TABLE admin_audit_logs (id TEXT PRIMARY KEY, action TEXT, actor TEXT, module TEXT, target TEXT, details TEXT, ip TEXT, date TEXT);
    CREATE TABLE erp_users (username TEXT PRIMARY KEY, email TEXT, managerUsername TEXT);
    CREATE TABLE leave_requests (id TEXT PRIMARY KEY, empId TEXT, empName TEXT, "from" TEXT, "to" TEXT, status TEXT);
    CREATE TABLE suppliers (id TEXT PRIMARY KEY, name TEXT, status TEXT);
    CREATE TABLE purchase_requests (id TEXT PRIMARY KEY, item TEXT, dept TEXT, status TEXT, estCost REAL, data TEXT);
    CREATE TABLE supplier_invoices (id TEXT PRIMARY KEY, reference TEXT, status TEXT, totalAmount REAL);
    CREATE TABLE finance_budgets (id TEXT PRIMARY KEY, dept TEXT, fiscalYear TEXT, allocated REAL, status TEXT, data TEXT);`);
  ensureAssetWorkflowSchema(db());
  ensureTrainingSchema(db());
  for (const [i, one] of accounts.entries()) db().run('INSERT INTO employees (id, name, email, dept, role, status) VALUES (?,?,?,?,?,?)', [`E${i + 1}`, one.name, one.email, one.dept, one.username === 'rana' ? 'Ranger' : 'Staff', 'Active']);
  for (const [username, one] of Object.entries(PEOPLE)) db().run('INSERT INTO erp_users VALUES (?,?,?)', [username, one.email, one.managerUsername ?? null]);
  course('C1');
  trainer('T1');
  trainer('T2', { kind: 'Staff', empId: person('Tariq Trainer'), name: 'Tariq Trainer' });
});
afterEach(() => { state.db = null; });

describe('end to end', () => {
  it('1: takes a nomination through the manager and the Training Manager to a seat', async () => {
    session('S1');
    const id = await ok('enrolments', { action: 'nominate', studentId: person('Sara Staff'), courseId: 'C1', sessionId: 'S1', reason: 'Needs it' });
    expect(get('training_enrollments', id)).toMatchObject({ status: 'Requested', waitingFor: 'Manager', managerUser: 'lead' });
    await refused('enrolments', { action: 'approve', id }, 403, /waits for Lina Lead/, 'huda');
    await ok('enrolments', { action: 'approve', id }, 'lead');
    expect(get('training_enrollments', id)).toMatchObject({ status: 'Manager approved', waitingFor: 'Training Manager' });
    await refused('enrolments', { action: 'approve', id }, 403, /Training Manager/, 'tariq');
    await ok('enrolments', { action: 'approve', id }, 'huda');
    expect(get('training_enrollments', id)).toMatchObject({ status: 'Enrolled', batchId: 'S1' });
    expect(get('training_batches', 'S1').enrolledCount).toBe(1);
    expect(state.bell.map(item => `${item.user}:${item.title}`)).toEqual(expect.arrayContaining(['lead:Training request waits for you', 'huda:Enrolment waits for you', 'sara:You are enrolled']));
  });
  it('2: moves the first person of the waiting list up when somebody cancels', async () => {
    session('S1', { capacity: 1 });
    enrolled('A', 'Sara Staff');
    const id = await ok('enrolments', { action: 'nominate', studentId: person('Adam Staff'), courseId: 'C1', sessionId: 'S1', reason: 'Team' }, 'lead');
    await ok('enrolments', { action: 'approve', id }, 'huda');
    expect(get('training_enrollments', id)).toMatchObject({ status: 'Waitlisted', batchId: 'S1' });
    state.bell = [];
    await ok('enrolments', { action: 'cancel', id: 'A', reason: 'Sick' }, 'sara');
    expect(get('training_enrollments', id).status).toBe('Enrolled');
    expect(state.bell).toEqual(expect.arrayContaining([expect.objectContaining({ user: 'adam', title: 'You are enrolled' })]));
  });
  it('3: refuses an enrolment while the first course, the swim test or the class days are in the way', async () => {
    course('C2', { prerequisites: 'C1' });
    course('C3', { prerequisites: 'Swim test 400 m' });
    session('S1'); session('S2', { courseId: 'C3', courseName: 'Course C3' });
    const ask = (courseId: string, more: Body = {}) => ({ action: 'nominate', studentId: person('Sara Staff'), courseId, reason: 'x', ...more });
    await refused('enrolments', ask('C2'), 409, /must finish "Course C1"/);
    await refused('enrolments', ask('C3'), 409, /must finish "Swim test/);
    await ok('trainees', { action: 'fitness', studentId: person('Sara Staff'), type: 'Swim test 400 m', date: today, validUntil: inDays(300), passed: 'Yes' });
    enrolled('A', 'Sara Staff');
    await refused('enrolments', ask('C3', { sessionId: 'S2' }), 409, /already in S1/);
    await refused('enrolments', ask('C1'), 409, /open enrolment/);
    await ok('enrolments', ask('C3'));
  });
  it('4: counts logbook hours only after the trainer signs, then passes, issues the certificate and answers the QR', async () => {
    course('C1', { practicalHours: 10, duty: 'Rope access' });
    session('S1', { startDate: inDays(-3), endDate: inDays(-3) });
    enrolled('A', 'Sara Staff');
    await ok('sessions', { action: 'attendance', id: 'S1', date: inDays(-3), marks: [{ id: 'A', status: 'Present' }] });
    expect(get('training_enrollments', 'A').status).toBe('Enrolled');
    const first = await ok('assessments', { action: 'log-hours', courseId: 'C1', hours: 6, date: today, place: 'Wall', notes: 'Rescue' }, 'sara');
    await refused('assessments', { action: 'sign', id: first }, 403, /Only a trainer/, 'sara');
    await ok('assessments', { action: 'sign', id: first }, 'tariq');
    expect(get('training_enrollments', 'A').status).toBe('Enrolled');
    const second = await ok('assessments', { action: 'log-hours', courseId: 'C1', hours: 4, date: inDays(-1), place: 'Wall', notes: 'Drill' }, 'sara');
    await refused('assessments', { action: 'sign', id: second, trainerId: 'T1', files: png }, 403, /Training Manager/, 'tariq');
    await ok('assessments', { action: 'sign', id: second, trainerId: 'T1', files: png }, 'huda');
    expect(get('training_enrollments', 'A')).toMatchObject({ status: 'Passed', passedAt: today });
    await refused('certificates', { action: 'issue', ids: ['A'] }, 403, /Training Manager/, 'tariq');
    await ok('certificates', { action: 'issue', ids: ['A'] }, 'huda');
    const made = rows('training_certificates')[0];
    expect(made).toMatchObject({ number: `FAC-C-${today.slice(2, 4)}-0001`, expiryDate: addMonths(today, 24), signedBy: 'Huda Head', duty: 'Rope access' });
    const check = async (code: string) => { const response = await VERIFY(new NextRequest('http://localhost/api/training/verify?code=' + code)); return { status: response.status, body: await response.json() }; };
    expect(await check(String(made.code))).toMatchObject({ status: 200, body: { name: 'Sara Staff', status: 'Valid' } });
    expect((await check(String(made.number))).status).toBe(404);
    expect(trainingRecords(db(), 'qr-check')[0]).toMatchObject({ count: 1 });
    await ok('certificates', { action: 'revoke', id: made.id, reason: 'Wrong person' }, 'huda');
    expect((await check(String(made.code))).body).toMatchObject({ status: 'Revoked' });
    expect(trainingCourses(db(), person('Sara Staff'))).toMatchObject([{ name: 'Course C1', provider: 'FAC Training', certificateNo: '' }]);
  });
  it('5: books the renewal by itself before a certificate ends, once, and retires the old one', async () => {
    session('S1');
    cert('OLD', 'Sara Staff', inDays(40));
    const run = daily();
    const item = rows('training_enrollments')[0];
    expect([item.why, item.status, item.batchId, item.auto]).toEqual(['Certificate expiring', 'Enrolled', 'S1', true]);
    expect(run.alerts).toEqual(expect.arrayContaining([expect.objectContaining({ title: 'Your certificate ends soon', users: ['sara'] })]));
    expect(daily().changed).toBe(0);
    expect(rows('training_enrollments')).toHaveLength(1);
    saveRow(db(), 'training_enrollments', String(item.id), { status: 'Passed', passedAt: today });
    await ok('certificates', { action: 'issue', ids: [item.id] }, 'huda');
    expect(get('training_certificates', 'OLD').status).toBe('Renewed');
    expect(daily().changed).toBe(0);
  });
  it('6: keeps an outside trainee out until the last part of the fee is paid', async () => {
    course('C1', { price: 1000 });
    session('S1');
    const id = await ok('enrolments', visitor({ sessionId: 'S1' }));
    const invoice = rows('training_invoices')[0];
    expect([invoice.invoiceNo, invoice.amount, get('training_enrollments', id).status]).toEqual([`TINV-${today.slice(2, 4)}-001`, 1050, 'Manager approved']);
    const pay = (amount: number, reference: string) => ({ action: 'pay', id: invoice.id, amount, method: 'Card', reference, date: today });
    await ok('budget', pay(400, 'R1'));
    expect([get('training_invoices', String(invoice.id)).status, get('training_enrollments', id).status]).toEqual(['Part paid', 'Manager approved']);
    await refused('budget', pay(700, 'R2'), 400, /Only AED 650/);
    await refused('budget', pay(100, 'R1'), 409, /already recorded/);
    await ok('budget', pay(650, 'R2'));
    expect([get('training_invoices', String(invoice.id)).status, get('training_enrollments', id).status]).toEqual(['Paid', 'Enrolled']);
    await refused('enrolments', visitor({ name: 'Copy' }), 409, /already registered/);
  });
  it('7: refuses a trainer who teaches elsewhere, whose qualification ends, or who has too many people', async () => {
    session('S1', { startDate: inDays(3), endDate: inDays(6) });
    await refused('sessions', plan(), 409, /already teaches S1/);
    trainer('T3', { qualificationExpiry: inDays(3) });
    await refused('sessions', plan({ trainerId: 'T3' }), 409, /before the class is over/);
    trainer('T4', { teaches: ['C9'] });
    await refused('sessions', plan({ trainerId: 'T4' }), 409, /does not teach/);
    course('C1', { ratio: 6 });
    await refused('sessions', plan({ trainerId: 'T2', seats: 8 }), 409, /2 trainers/);
    trainer('T5');
    const id = await ok('sessions', plan({ trainerId: 'T2', helperIds: ['T5'], seats: 8 }));
    expect(get('training_batches', id)).toMatchObject({ code: `CC-${inDays(3).slice(2, 4)}-01`, status: 'Open', helperNames: ['Trainer T5'] });
    await refused('sessions', plan({ trainerId: 'T5' }), 409, /already teaches/);
  });
});

describe('courses', () => {
  const input = (more: Body = {}): Body => ({ action: 'create', name: 'First aid & CPR', type: 'Certification', hours: 8, capacity: 12, fee: 450, validMonths: 24, outline: 'Basics', passMark: 75, practicalSignoff: 'Yes', audience: 'Nobody', ...more });
  it('publishes only with the Training Manager, and never one own course', async () => {
    const id = await ok('courses', input());
    expect(get('training_courses', id)).toMatchObject({ code: 'CRS-101', status: 'In approval' });
    await refused('courses', { action: 'approve', id }, 403, /Training Manager/);
    await ok('courses', { action: 'approve', id }, 'huda');
    await refused('courses', input(), 409, /already exists/);
    const own = await ok('courses', input({ name: 'Own' }), 'huda');
    await refused('courses', { action: 'approve', id: own }, 403, /own request/, 'huda');
    await ok('courses', { action: 'approve', id: own }, 'omar');
  });
  it('keeps the published version until the new one is approved', async () => {
    await ok('courses', { ...input({ name: 'Course C1', hours: 16 }), action: 'version', id: 'C1' });
    expect(get('training_courses', 'C1')).toMatchObject({ status: 'Published', hours: 8 });
    await ok('courses', { action: 'approve', id: 'C1' }, 'huda');
    expect(get('training_courses', 'C1')).toMatchObject({ hours: 16, version: 1 });
    expect(get('training_courses', 'C1').pending).toBeFalsy();
  });
  it('refuses a circle of courses and archives only without a class', async () => {
    course('C2', { prerequisites: 'C1' });
    await refused('courses', { ...input({ name: 'Course C1', needs: 'C2' }), action: 'version', id: 'C1' }, 400, /each need the other/);
    session('S1');
    await refused('courses', { action: 'archive', id: 'C1' }, 409, /still has to run/);
  });
});

describe('classes', () => {
  it('refuses check-in on a No-go day, a foreign code and a stranger', async () => {
    session('S1', { startDate: today, endDate: today, weatherCheck: true, trainerId: 'T2' });
    enrolled('A', 'Sara Staff');
    await refused('sessions', { action: 'check-in-mode', id: 'S1' }, 409, /weather check/);
    await ok('sessions', { action: 'weather', id: 'S1', result: 'Go', note: 'Clear' });
    const code = String((await send('sessions', { action: 'check-in-mode', id: 'S1' })).body.code);
    expect(code).toMatch(/^[a-f0-9]{24}$/);
    await refused('sessions', { action: 'check-in', code }, 403, /not enrolled/, 'adam');
    await ok('sessions', { action: 'check-in', code }, 'sara');
    expect(rows('training_attendance')).toMatchObject([{ status: 'Present', date: today }]);
    await ok('sessions', { action: 'weather', id: 'S1', result: 'No-go', note: 'Storm' });
    await refused('sessions', { action: 'check-in', code }, 409, /No-go/, 'sara');
    expect(JSON.stringify(await load())).not.toContain(code);
    expect(JSON.stringify(await load('sara', '?view=mine'))).not.toContain(code);
  });
  it('sends everybody to the next class when one is cancelled', async () => {
    session('S1'); session('S2', { startDate: inDays(9), endDate: inDays(9), capacity: 1 });
    enrolled('A', 'Sara Staff'); enrolled('B', 'Adam Staff');
    await ok('sessions', { action: 'cancel', id: 'S1', why: 'Weather' });
    expect(['A', 'B'].map(id => [get('training_enrollments', id).batchId, get('training_enrollments', id).status])).toEqual([['S2', 'Enrolled'], ['S2', 'Waitlisted']].sort((a, b) => a[1].localeCompare(b[1])).map(x => expect.arrayContaining([x[0]])));
    expect(rows('training_enrollments').filter(item => item.status === 'Enrolled')).toHaveLength(1);
  });
  it('lets the trainer finish a class on its last day once everybody is marked', async () => {
    session('S1', { startDate: inDays(-1), endDate: today, trainerId: 'T2' });
    enrolled('A', 'Sara Staff'); enrolled('B', 'Adam Staff');
    await ok('sessions', { action: 'attendance', id: 'S1', date: inDays(-1), marks: [{ id: 'A', status: 'Present' }, { id: 'B', status: 'Present' }] });
    await ok('sessions', { action: 'attendance', id: 'S1', date: today, marks: [{ id: 'A', status: 'Present' }] });
    await refused('sessions', { action: 'finish', id: 'S1' }, 403, /./, 'sara');
    await refused('sessions', { action: 'finish', id: 'S1' }, 409, /first: Adam Staff/, 'tariq');
    expect(get('training_enrollments', 'A').status).toBe('Enrolled');
    await ok('sessions', { action: 'attendance', id: 'S1', date: today, marks: [{ id: 'B', status: 'Absent' }] });
    await ok('sessions', { action: 'finish', id: 'S1' }, 'tariq');
    expect([get('training_batches', 'S1').status, get('training_enrollments', 'A').status, get('training_enrollments', 'B').status]).toEqual(['Completed', 'Passed', 'Failed']);
    await refused('sessions', { action: 'finish', id: 'S1' }, 409, /not running/);
    session('S3', { startDate: inDays(-2), endDate: today }); enrolled('C', 'Sara Staff', { batchId: 'S3' });
    await ok('sessions', { action: 'attendance', id: 'S3', date: today, marks: [{ id: 'C', status: 'Present' }] });
    await refused('sessions', { action: 'finish', id: 'S3' }, 409, /or say there was no class/);
    session('S2', { startDate: today, endDate: inDays(1) });
    await refused('sessions', { action: 'finish', id: 'S2' }, 409, /last day/);
  });
  it('fails a person below the attendance and lets the class close itself', async () => {
    session('S1', { startDate: inDays(-4), endDate: inDays(-1) });
    enrolled('A', 'Sara Staff'); enrolled('B', 'Adam Staff');
    for (const [day, adam] of [[-4, 'Present'], [-3, 'Absent']] as const) await ok('sessions', { action: 'attendance', id: 'S1', date: inDays(day), marks: [{ id: 'A', status: 'Present' }, { id: 'B', status: adam }] });
    daily();
    // Two of the four days are still unmarked, so nobody has passed or failed yet.
    expect([get('training_batches', 'S1').status, get('training_enrollments', 'A').status, get('training_enrollments', 'B').status]).toEqual(['Completed', 'Enrolled', 'Enrolled']);
    await refused('sessions', { action: 'attendance', id: 'S1', date: inDays(-3), noClass: true }, 409, /already marked/);
    await ok('sessions', { action: 'attendance', id: 'S1', date: inDays(-2), noClass: true, days: [inDays(-1)] });
    expect([get('training_enrollments', 'A').status, get('training_enrollments', 'B').status, get('training_enrollments', 'B').outcome]).toEqual(['Passed', 'Failed', 'Attendance 50%, 90% is needed']);
    await ok('sessions', { action: 'attendance', id: 'S1', date: inDays(-3), marks: [{ id: 'B', status: 'Late' }] });
    expect(get('training_enrollments', 'B').status).toBe('Passed');
  });
  it('asks Assets for the gear and takes the request back with the class', async () => {
    saveRow(db(), 'assets', 'A1', { name: 'Harness', cat: 'Tools', status: 'Active', condition: 'Good', location: 'Store' });
    saveRow(db(), 'asset_kits', 'K1', { name: 'Rope kit', status: 'Active' });
    db().run("INSERT INTO asset_kit_items (id, kitId, assetId, qty) VALUES ('KI','K1','A1',1)");
    const id = await ok('sessions', plan({ trainerId: 'T2', kitId: 'K1' }));
    const request = rows('asset_requests')[0];
    expect(request).toMatchObject({ kitId: 'K1', empName: 'Tariq Trainer', status: 'Submitted', requiredDate: inDays(3) });
    await ok('sessions', { action: 'cancel', id, why: 'Weather' });
    expect(rows('asset_requests')[0].status).toBe('Cancelled');
  });
});

describe('rules by role', () => {
  it('enrols a role once, respects "needs first", and pulls the waiting people into a new class', async () => {
    course('C2', { prerequisites: 'C1' });
    await ok('rules', { action: 'save', role: 'Rangers', courseId: 'C1', beforeShift: 'Yes' });
    await ok('rules', { action: 'save', role: 'Rangers', courseId: 'C2' });
    expect(rows('training_enrollments')).toMatchObject([{ studentName: 'Rana Ranger', courseId: 'C1', status: 'Waitlisted', auto: true }]);
    expect(missingBeforeShift(db(), 'Rana Ranger', today)).toEqual(['Course C1']);
    expect(safetyBlock(db(), 'Rana Ranger', today)).toMatch(/before the first shift/);
    await ok('sessions', plan());
    expect(rows('training_enrollments')[0].status).toBe('Enrolled');
    const id = String(rows('training_enrollments')[0].id);
    await ok('enrolments', { action: 'cancel', id, reason: 'On leave' });
    expect(daily().changed).toBe(0);
    await refused('rules', { action: 'save', role: 'Rangers', courseId: 'C1' }, 409, /already needs/);
  });
  it('blocks a safety task only for a certificate that has ended', () => {
    cert('X', 'Rana Ranger', inDays(3), { duty: 'First aid' });
    expect(safetyBlock(db(), 'Rana Ranger', today)).toBe('');
    expect(safetyBlock(db(), 'Rana Ranger', inDays(4))).toMatch(/Renew it in Training/);
    expect(dutyState(db(), 'Sara Staff', 'First aid', today).state).toBe('none');
    const bare = new SQL.Database();
    expect([safetyBlock(bare, 'x', today), trainingCourses(bare, 'x')]).toEqual(['', []]);
  });
});

describe('tests', () => {
  it('gives one resit and then fails', async () => {
    course('C1', { passMark: 70 });
    session('S1', { startDate: inDays(-2), endDate: inDays(-2) });
    enrolled('A', 'Sara Staff');
    const record = (score: number): Body => ({ action: 'record', studentId: person('Sara Staff'), courseId: 'C1', type: 'Written', score });
    const first = await ok('assessments', record(50));
    expect(get('training_assessment_results', first).status).toBe('Resit');
    await ok('assessments', { action: 'resit', id: first, date: inDays(2) });
    const second = await ok('assessments', record(60));
    expect(get('training_assessment_results', second)).toMatchObject({ status: 'Failed', attempt: 2 });
    await refused('assessments', record(90), 409, /failed twice/);
    expect(get('training_enrollments', 'A').status).toBe('Failed');
  });
  it('lets nobody sign their own practical', async () => {
    course('C1', { practicalHours: 5 });
    session('S1');
    enrolled('A', 'Tariq Trainer');
    const id = await ok('assessments', { action: 'log-hours', courseId: 'C1', hours: 5, date: today, place: 'Wall', notes: 'x' });
    await refused('assessments', { action: 'sign', id }, 403, /own practical/);
  });
});

describe('money', () => {
  const finance = (amount: number) => db().run("INSERT INTO finance_budgets (id, dept, fiscalYear, allocated, status, data) VALUES ('B1', 'Training', ?, ?, 'Active', ?)", [today.slice(0, 4), amount, JSON.stringify({ id: 'B1', department: 'Training', status: 'Active' })]);
  const move = (more: Body = {}): Body => ({ action: 'transfer', from: 'New money from Finance', to: 'External trainers', amount: 5000, reason: 'Year plan', ...more });
  it('adds money through three seats and spends only what the line has', async () => {
    finance(6000);
    const id = await ok('budget', move());
    await refused('budget', { action: 'approve', id }, 403, /Training Manager/, 'fin');
    await ok('budget', { action: 'approve', id }, 'huda');
    await ok('budget', { action: 'approve', id }, 'fin');
    await ok('budget', { action: 'approve', id }, 'omar');
    expect(rows('training_budgets')).toMatchObject([{ line: 'External trainers', planned: 5000 }]);
    const cost = (amount: number): Body => ({ action: 'cost', item: 'Rope trainer', line: 'External trainers', supplier: 'Yousef', amount, date: today });
    const big = await ok('budget', cost(6000));
    await refused('budget', { action: 'approve', id: big }, 409, /AED 5,000 left/, 'huda');
    const small = await ok('budget', cost(2000));
    await ok('budget', { action: 'approve', id: small }, 'huda');
    expect(queryAll(db(), 'purchase_requests')).toHaveLength(1);
    await refused('budget', move({ from: 'External trainers', to: 'Certification fees', amount: 4000 }), 409, /AED 3,000 free/);
    const over = await ok('budget', move());
    await ok('budget', { action: 'approve', id: over }, 'huda');
    await refused('budget', { action: 'approve', id: over }, 409, /Finance has given Training AED 6,000/, 'fin');
  });
});

describe('who sees what', () => {
  it('gives the department to Training, the money to Finance and only their own to everybody else', async () => {
    session('S1');
    enrolled('A', 'Sara Staff'); enrolled('B', 'Adam Staff');
    expect((await load('sara')).error).toMatch(/Training workspace/);
    const money = await load('fin');
    expect([money.staff, 'enrollments' in money, 'trainees' in money, Array.isArray(money.invoices)]).toEqual([false, false, false, true]);
    const mine = await load('sara', '?view=mine');
    expect(mine.enrollments.map(item => item.id)).toEqual(['A']);
    expect(JSON.stringify(mine)).not.toContain('Adam Staff');
    expect((await load('lead', '?view=mine')).teamEnrollments).toHaveLength(2);
    await refused('courses', { action: 'archive', id: 'C1' }, 403, /Training workspace/, 'sara');
    await refused('enrolments', { action: 'nominate', studentId: person('Adam Staff'), courseId: 'C1', reason: 'x' }, 403, /Only their manager/, 'sara');
  });
  it('takes one feedback after the class, without a name in the reports', async () => {
    session('S9', { startDate: inDays(3), endDate: inDays(4) });
    enrolled('Z', 'Sara Staff', { batchId: 'S9' });
    await refused('evaluation', { action: 'feedback', id: 'Z', rating: 5 }, 409, /last day of the class/, 'sara');
    session('S1', { startDate: inDays(-1), endDate: today });
    enrolled('A', 'Sara Staff');
    await refused('evaluation', { action: 'feedback', id: 'A', rating: 5 }, 403, /Only the trainee/, 'tariq');
    await ok('evaluation', { action: 'feedback', id: 'A', rating: 5, text: 'Good' }, 'sara');
    await refused('evaluation', { action: 'feedback', id: 'A', rating: 1 }, 409, /already answered/, 'sara');
    const seen = await load();
    expect(seen.feedback).toMatchObject([{ rating: 5, courseId: 'C1' }]);
    expect(seen.feedback[0]).not.toHaveProperty('enrollmentId');
    expect(seen.enrollments.find(item => item.id === 'A')?.answered).toBe(true);
  });
  it('limits own requests, writes one audit line, and ignores a repeated click', async () => {
    await ok('settings', { action: 'save', remindDays: 60, notifyManager: 'Yes', managerApproval: 'Yes', maxPerYear: 1, minAttendance: 90 }, 'huda');
    course('C2');
    const op = randomUUID();
    const ask = { action: 'request', courseId: 'C1', reason: 'My work' };
    await send('enrolments', ask, 'sara', op);
    expect((await send('enrolments', ask, 'sara', op)).body).toMatchObject({ replay: true });
    expect(rows('training_enrollments')).toHaveLength(1);
    await refused('enrolments', { ...ask, courseId: 'C2' }, 409, /limit is 1/, 'sara');
    expect(rows('training_audit_log').filter(row => row.action === 'request')).toHaveLength(1);
  });
});

describe('records kept by staff', () => {
  const kids = (n: number, from = 0): Rec[] => Array.from({ length: n }, (_, i) => ({ name: `Child ${from + i}`, birthDate: '2014-03-0' + (1 + (from + i) % 9), guardian: 'Parent', guardianPhone: '0501112233' }));
  const booking = (rowsOf: Rec[], more: Body = {}): Body => ({ action: 'book', school: 'Al Noor School', contact: 'Ms Teacher', phone: '0509998877', email: 'school@x.ae', courseId: 'C1', sessionId: 'S1', rows: rowsOf, vat: '5', due: inDays(10), ...more });
  const live = (table: string) => rows(table).filter(item => item.status !== 'Cancelled');
  const outside = (id: string, name: string, more: Rec = {}) => { saveRow(db(), 'training_students', `P-${id}`, { name, status: 'Active', softDeleted: 0 }); saveRow(db(), 'training_enrollments', id, { studentId: `P-${id}`, studentName: name, kind: 'Outside', group: 'Al Noor School', courseId: 'C1', courseName: 'Course C1', batchId: 'S1', batchName: 'S1', status: 'Enrolled', certMonths: 24, createdBy: 'tariq', createdDate: today, enrollDate: today, ...more }); };

  it('books a school with one invoice, and nobody passes before it is paid', async () => {
    course('C1', { price: 100 });
    session('S1', { capacity: 5, startDate: today, endDate: today });
    const id = await ok('groups', booking(kids(3), { files: png }));
    const [invoice] = rows('training_invoices');
    expect(invoice).toMatchObject({ studentName: 'Al Noor School', amount: 315, people: 3, bookingId: id });
    const members = rows('training_enrollments');
    expect(members.map(item => [item.status, item.invoiceId, item.group, !!item.consentAt])).toEqual(Array(3).fill(['Enrolled', invoice.id, 'Al Noor School', true]));
    expect(get('training_batches', 'S1').enrolledCount).toBe(3);
    await ok('sessions', { action: 'attendance', id: 'S1', date: today, marks: members.map(item => ({ id: item.id, status: 'Present' })) });
    await ok('sessions', { action: 'finish', id: 'S1' });
    expect(rows('training_enrollments').map(item => item.status)).toEqual(['Enrolled', 'Enrolled', 'Enrolled']);
    await ok('budget', { action: 'pay', id: invoice.id, amount: 315, method: 'Bank transfer', reference: 'B1', date: today });
    expect(rows('training_enrollments').map(item => item.status)).toEqual(['Passed', 'Passed', 'Passed']);
  });
  it('refuses the whole list for one wrong row, and a group that does not fit', async () => {
    session('S1', { capacity: 2 });
    await refused('groups', booking([...kids(1), { name: 'No Date', row: 7 }]), 400, /Row 7 \(No Date\): Enter the date of birth/);
    await refused('groups', booking([...kids(1), ...kids(1)]), 400, /twice/);
    await refused('groups', booking(kids(3)), 409, /has 2 free seats and the group has 3/);
    expect([rows('training_students').length, rows('training_enrollments').length, trainingRecords(db(), 'booking').length]).toEqual([0, 0, 0]);
    await refused('groups', booking(kids(1)), 403, /Training workspace/, 'sara');
  });
  it('counts class hours only for the days already marked', () => {
    const source = { courses: [{ id: 'C', hours: 16 }], results: [], sessions: [{ id: 'S', startDate: '2026-12-23', endDate: '2026-12-24' }], attendance: [{ sessionId: 'S', studentId: 'A', date: '2026-12-23', status: 'Present' }] };
    expect(hoursOf({ id: 'E', courseId: 'C', batchId: 'S', studentId: 'A', status: 'Enrolled' }, source)).toBe(8);
    expect(hoursOf({ id: 'E', courseId: 'C', batchId: 'S', studentId: 'A', status: 'Enrolled' }, { ...source, attendance: [...source.attendance, { sessionId: 'S', studentId: 'A', date: '2026-12-24', status: 'Present' }] })).toBe(16);
  });
  it('makes a new invoice when nothing is paid, and leaves a paid one alone when one child leaves', async () => {
    course('C1', { price: 100 });
    session('S1', { capacity: 9 });
    const id = await ok('groups', booking(kids(3)));
    const leave = (name: string) => ok('enrolments', { action: 'cancel', id: rows('training_enrollments').find(item => item.studentName === name)!.id, reason: 'Sick' });
    await leave('Child 0');
    expect(live('training_invoices')).toMatchObject([{ people: 2, amount: 210 }]);
    const [paid] = live('training_invoices');
    await ok('budget', { action: 'pay', id: paid.id, amount: 210, method: 'Bank transfer', reference: 'B1', date: today });
    await leave('Child 1');
    expect(live('training_invoices')).toMatchObject([{ id: paid.id, people: 2, amount: 210, paid: 210 }]);
    expect(rows('training_enrollments').find(item => item.studentName === 'Child 2')).toMatchObject({ status: 'Enrolled', invoiceId: paid.id });
    await ok('groups', { action: 'add', id, rows: kids(2, 5) });
    expect(live('training_invoices').filter(item => item.id !== paid.id)).toMatchObject([{ people: 2, amount: 210, paid: 0 }]);
    expect(rows('training_enrollments').find(item => item.studentName === 'Child 2')!.invoiceId).toBe(paid.id);
  });
  it('asks a part-paid school only for the children who are still there', async () => {
    course('C1', { price: 100 });
    session('S1', { capacity: 9 });
    await ok('groups', booking(kids(3)));
    const [invoice] = rows('training_invoices');
    await ok('budget', { action: 'pay', id: invoice.id, amount: 100, method: 'Bank transfer', reference: 'B1', date: today });
    await ok('enrolments', { action: 'cancel', id: rows('training_enrollments')[0].id, reason: 'Sick' });
    expect(get('training_invoices', String(invoice.id))).toMatchObject({ people: 2, amount: 210, outstanding: 110, status: 'Part paid' });
    expect(rows('training_invoices')).toHaveLength(1);
  });
  it('keeps a group together when its class is cancelled, and moves it as one', async () => {
    session('S1', { capacity: 9 }); session('S2', { capacity: 9, startDate: inDays(8), endDate: inDays(8) });
    const id = await ok('groups', booking(kids(3)));
    await ok('sessions', { action: 'cancel', id: 'S1', why: 'Weather' });
    expect(rows('training_enrollments').map(item => [item.status, text(item.batchId)])).toEqual(Array(3).fill(['Waitlisted', '']));
    daily();
    expect(rows('training_enrollments').map(item => item.status)).toEqual(Array(3).fill('Waitlisted'));
    await refused('enrolments', { action: 'move', id: rows('training_enrollments')[0].id, sessionId: 'S2' }, 409, /stays together/);
    await ok('groups', { action: 'move', id, sessionId: 'S2' });
    expect(rows('training_enrollments').map(item => [item.status, item.batchId])).toEqual(Array(3).fill(['Enrolled', 'S2']));
    await ok('groups', { action: 'cancel', id, reason: 'School trip' });
    expect(rows('training_enrollments').map(item => item.status)).toEqual(Array(3).fill('Cancelled'));
    expect(trainingRecords(db(), 'booking')[0].status).toBe('Cancelled');
  });
  it('writes a child without an ID, email or phone, but not without a guardian', async () => {
    const child = { action: 'create', name: 'Mini Child', birthDate: '2015-05-05', nationality: 'Emirati' };
    await refused('trainees', child, 400, /guardian/);
    await ok('trainees', { ...child, guardian: 'Mum', guardianPhone: '0501112233' });
    await ok('trainees', { ...child, name: 'Second Child', guardian: 'Mum', guardianPhone: '0501112233' });
    await refused('trainees', { ...child, guardian: 'Mum', guardianPhone: '0501112233' }, 409, /already registered/);
    await refused('trainees', { ...child, name: 'Grown Up', birthDate: '1990-01-01' }, 400, /Emirates ID/);
    await refused('trainees', { ...child, name: 'Young One', birthDate: '', idNumber: '784201512345671' }, 400, /may be a child/);
    expect(rows('training_students')).toHaveLength(2);
    await ok('trainees', { action: 'import', school: 'Al Noor School', rows: [{ name: 'Mini Child', birthDate: '2015-05-05' }, ...kids(2)] });
    expect(rows('training_students')).toHaveLength(4);
  });
  it('sends money back through the Finance Manager and never calls the invoice overdue', async () => {
    course('C1', { price: 100 });
    session('S1', { capacity: 5 });
    await ok('enrolments', visitor({ sessionId: 'S1', due: today }));
    const [invoice] = rows('training_invoices');
    const id = String(invoice.id);
    await ok('budget', { action: 'pay', id, amount: 60, method: 'Bank transfer', reference: 'B1', date: today });
    await ok('enrolments', { action: 'cancel', id: rows('training_enrollments')[0].id, reason: 'Moved away' });
    expect(invoiceStage(get('training_invoices', id), inDays(30))).toBe('Closed');
    await refused('budget', { action: 'refund', id, amount: 61, reason: 'x' }, 409, /Only AED 60/);
    const refund = await ok('budget', { action: 'refund', id, amount: 60, reason: 'Moved away' });
    await refused('budget', { action: 'refund', id, amount: 1, reason: 'x' }, 409, /Nothing can go back/);
    await refused('budget', { action: 'approve', id: refund }, 403, /Training Manager/, 'fin');
    await ok('budget', { action: 'approve', id: refund }, 'huda');
    expect((await load('fin')).refunds).toMatchObject([{ id: refund, waitingFor: 'Finance Manager' }]);
    await refused('budget', { action: 'approve', id: refund, date: today }, 400, /payment method/, 'fin');
    await ok('budget', { action: 'approve', id: refund, method: 'Bank transfer', reference: 'R9', date: today, files: png }, 'fin');
    expect(get('training_invoices', id)).toMatchObject({ paid: 60, refunded: 60 });
    expect(invoiceStage(get('training_invoices', id), inDays(30))).toBe('Refunded');
    await refused('budget', { action: 'pay', id, amount: 10, method: 'Bank transfer', reference: 'B2', date: today }, 409, /Nothing more/);
  });
  it('lets nobody pay back a refund they asked for', async () => {
    course('C1', { price: 100 });
    session('S1');
    await ok('enrolments', visitor({ sessionId: 'S1' }));
    const id = String(rows('training_invoices')[0].id);
    await ok('budget', { action: 'pay', id, amount: 105, method: 'Bank transfer', reference: 'B1', date: today });
    const refund = await ok('budget', { action: 'refund', id, amount: 50, reason: 'x' }, 'huda');
    await refused('budget', { action: 'approve', id: refund }, 403, /Finance Manager|own request/, 'huda');
    await ok('budget', { action: 'reject', id: refund, reason: 'No' }, 'fin');
    expect(get('training_invoices', id).refunded ?? 0).toBe(0);
    await refused('budget', { action: 'withdraw-refund', id: refund }, 409, /already decided/, 'huda');
  });
  it('works the score out from the steps of the checklist', async () => {
    course('C1', { category: 'Practical', checklist: ['Knot', 'Belay', 'Rescue'], passMark: 60 });
    trainer('T3', { kind: 'Staff', empId: person('Rana Ranger'), name: 'Rana Ranger' });
    session('S1', { trainerId: 'T3', startDate: today, endDate: today });
    outside('A', 'Omar Kid');
    const steps = (...pass: boolean[]) => ['Knot', 'Belay', 'Rescue'].map((name, i) => ({ text: name, pass: pass[i] }));
    const result = { action: 'record', studentId: 'P-A', courseId: 'C1', type: 'Practical', date: today };
    await refused('assessments', { ...result, score: 100 }, 400, /Mark Pass or Fail for "Knot"/, 'rana');
    const id = await ok('assessments', { ...result, score: 100, steps: steps(true, false, false) }, 'rana');
    expect(get('training_assessment_results', id)).toMatchObject({ marks: 33, status: 'Resit' });
    const next = await ok('assessments', { action: 'resit', id, date: today });
    expect(get('training_assessment_results', next).steps).toBeUndefined();
    await ok('assessments', { ...result, steps: steps(true, true, false), photos: png }, 'rana');
    expect(get('training_assessment_results', next)).toMatchObject({ marks: 66, status: 'Passed' });
    expect((await load('rana', '?view=mine')).courses.find(item => item.id === 'C1')?.checklist).toHaveLength(3);
    course('C1', { passMark: 0 });
    outside('B', 'Second Kid');
    expect(get('training_assessment_results', await ok('assessments', { ...result, studentId: 'P-B', steps: steps(true, true, false) }, 'rana')).status).toBe('Resit');
  });
  it('lets the trainer write the day, an injury and what the students said', async () => {
    trainer('T3', { kind: 'Staff', empId: person('Rana Ranger'), name: 'Rana Ranger' });
    session('S1', { trainerId: 'T3', startDate: today, endDate: today });
    outside('A', 'Omar Kid'); enrolled('E', 'Adam Staff');
    const day = { action: 'daily', id: 'S1', day: today, topics: 'Knots', from: '09:00', to: '11:00', place: 'Wall', photos: png };
    await refused('sessions', day, 403, /trainer of this class/, 'sara');
    await refused('sessions', { ...day, to: '08:00' }, 400, /after the start/, 'rana');
    await ok('sessions', day, 'rana');
    await ok('sessions', { ...day, topics: 'Knots and belay', photos: '' }, 'rana');
    expect(trainingRecords(db(), 'daily')).toMatchObject([{ topics: 'Knots and belay', by: 'Rana Ranger' }]);
    state.bell = [];
    const injury = await ok('sessions', { action: 'injury', id: 'S1', day: today, time: '10:15', enrolmentId: 'A', level: 'Sent to a clinic or hospital', what: 'Fell from the wall', injury: 'Broken arm', aid: 'Splint', told: 'Not yet', files: png }, 'rana');
    expect(trainingRecords(db(), 'injury')).toMatchObject([{ ref: expect.stringMatching(/^INJ-/), who: 'Omar Kid', status: 'Open' }]);
    expect(state.bell.map(item => item.user)).toContain('huda');
    expect(JSON.stringify([state.bell, rows('training_audit_log'), queryAll(db(), 'admin_audit_logs')])).not.toMatch(/Omar Kid|Broken arm|Fell from/);
    await refused('sessions', { action: 'injury-close', id: 'S1', injuryId: injury, outcome: 'Healed', prevention: 'Mat', told: 'Yes' }, 403, /Training workspace/, 'rana');
    await refused('sessions', { action: 'injury-close', id: 'S1', injuryId: injury, outcome: 'Healed', prevention: 'Mat', told: 'Not yet' }, 409, /Tell the family/);
    await ok('sessions', { action: 'injury-close', id: 'S1', injuryId: injury, outcome: 'Healed', prevention: 'Mat', told: 'Yes' });
    const say = (id: string) => ({ action: 'class-feedback', sessionId: 'S1', answers: [{ id, rating: 4, text: 'Fun' }] });
    await refused('evaluation', say('A'), 409, /did not come/, 'rana');
    await ok('sessions', { action: 'attendance', id: 'S1', date: today, marks: [{ id: 'A', status: 'Present' }, { id: 'E', status: 'Present' }] }, 'rana');
    await refused('evaluation', say('E'), 409, /answers in My training/, 'rana');
    await refused('evaluation', say('A'), 403, /trainer of this class/, 'sara');
    await ok('evaluation', say('A'), 'rana');
    await refused('evaluation', say('A'), 409, /already written/, 'rana');
    const mine = await load('rana', '?view=mine');
    expect([mine.daily.length, mine.injuries.length, mine.files.length, mine.pupils.find(item => item.id === 'A')?.answered]).toEqual([1, 1, 2, true]);
    expect((await load('sara', '?view=mine')).injuries).toHaveLength(0);
    const data = departmentSnapshot(db(), accounts, true);
    expect(trainingReport('Students by school and month', data)).toMatchObject({ headers: ['Month', 'School / company', 'Course', 'Students', 'Came', 'Student hours'], rows: [[today.slice(0, 7), 'Al Noor School', 'Course C1', 1, 1, 8]] });
    expect(trainingReport('Daily training reports', data)).toMatchObject({ headers: expect.arrayContaining(['Taught']), rows: [expect.arrayContaining(['Knots and belay', 2])] });
    expect(trainingReport('Injury records', data).rows[0]).toEqual(expect.arrayContaining(['Omar Kid', 'Closed']));
  });
  it('refuses a trainer on approved leave, and tells Training when leave comes later', async () => {
    const leave = (id: string, status: string, from: number, to: number) => db().run('INSERT INTO leave_requests VALUES (?,?,?,?,?,?)', [id, person('Tariq Trainer'), 'Tariq Trainer', inDays(from), inDays(to), status]);
    leave('L1', 'Pending', 3, 4);
    await ok('sessions', plan({ trainerId: 'T2' }));
    leave('L2', 'Approved', 4, 6);
    await refused('sessions', plan({ trainerId: 'T2', start: inDays(6), end: inDays(7) }), 409, /Tariq Trainer is on leave from/);
    await ok('sessions', plan({ trainerId: 'T2', start: inDays(7), end: inDays(8) }));
    expect(daily().alerts.filter(item => item.title === 'Trainer is on leave')).toHaveLength(1);
    expect((await load()).trainers.find(item => item.id === 'T2')?.leave).toEqual([{ from: inDays(4), to: inDays(6) }]);
  });
});

describe('rules without a database', () => {
  it('knows the words of a class, a certificate and a course', () => {
    const one = { status: 'Open', startDate: '2026-01-10', endDate: '2026-01-11', capacity: 2 };
    expect([sessionStage(one, 1, '2026-01-01'), sessionStage(one, 2, '2026-01-01'), sessionStage(one, 2, '2026-01-10'), sessionStage(one, 2, '2026-01-12')]).toEqual(['Open', 'Full', 'Running', 'Completed']);
    expect([certStage({ expiryDate: '2026-02-01' }, '2026-01-01'), certStage({ expiryDate: '2026-02-01' }, '2026-02-02'), certStage({ expiryDate: '2027-02-01' }, '2026-01-01'), certStage({}, '2026-01-01')]).toEqual(['Expiring soon', 'Expired', 'Valid', 'Valid']);
    expect([addMonths('2024-02-29', 12), addMonths('2026-08-31', 6)]).toEqual(['2025-02-28', '2027-02-28']);
    expect(staleMaterials('C', [{ courseId: 'C', title: 'A', version: 1, reviewBy: '2020-01-01' }, { courseId: 'C', title: 'a', version: 2 }], '2026-01-01')).toHaveLength(0);
    expect([initials('First aid & CPR'), initials('Wilderness first responder'), initials('Lifeguard')]).toEqual(['FA', 'WFR', 'LI']);
    expect(invoiceTotal(1000, 10, 5)).toEqual({ net: 900, tax: 45, total: 945 });
  });
  it('names everything that is still missing', () => {
    const base = { enrolment: { id: 'E', studentId: 'P' }, session: { id: 'S', startDate: '2026-01-01', endDate: '2026-01-02', status: 'Open' }, attendance: [], results: [], minAttendance: 90, today: '2026-01-05' };
    expect(outcomeOf({ ...base, course: { passMark: 70, practicalSignoff: 1, practicalHours: 5 }, owing: 100 }).missing).toEqual(['Attendance not marked', 'Written test', 'Practical test', 'Logbook 0 of 5 hours signed', 'Fee not fully paid']);
  });
  it('gives no result while a day of the class is unmarked', () => {
    const base = { course: {}, enrolment: { id: 'E', studentId: 'P' }, results: [], owing: 0, minAttendance: 90, today: '2026-01-10' };
    const klass = { id: 'S', startDate: '2026-01-05', endDate: '2026-01-07', status: 'Completed' };
    const came = (date: string, status = 'Present') => ({ sessionId: 'S', studentId: 'P', date, status });
    expect(outcomeOf({ ...base, session: klass, attendance: [came('2026-01-07')] })).toMatchObject({ status: 'Enrolled', missing: ['Attendance not marked for 5 Jan, 6 Jan'] });
    expect(outcomeOf({ ...base, session: klass, attendance: [came('2026-01-07', 'Absent')] }).status).toBe('Enrolled');
    expect(outcomeOf({ ...base, session: { ...klass, offDays: ['2026-01-05', '2026-01-06'] }, attendance: [came('2026-01-07')] }).status).toBe('Passed');
  });
  it('puts written rules before "Who must take it", and money on its line', () => {
    const courses = [{ id: 'C', status: 'Published', audience: 'All staff' }];
    expect(roleRules([], courses)).toMatchObject([{ role: 'All staff', own: false }]);
    expect(roleRules([{ id: 'R', role: 'All staff', courseId: 'C', beforeShift: true }], courses)).toMatchObject([{ id: 'R', own: true }]);
    expect(budgetLines([{ line: 'Certification fees', fiscalYear: '2026', planned: 100 }], [{ category: 'Certification fees', amount: 60, status: 'Approved', date: '2026-02-02' }], '2026')[1]).toMatchObject({ approved: 100, committed: 60, free: 40 });
  });
  it('builds every report and knows when one is due', async () => {
    session('S1'); enrolled('A', 'Sara Staff'); cert('X', 'Sara Staff', inDays(10));
    const data = departmentSnapshot(db(), accounts, true);
    for (const name of ['Training hours', 'Certificate expiry', 'Compliance by role', 'Course feedback', 'Training impact', 'Fees and spend per trainee', 'Students by school and month', 'Daily training reports', 'Injury records', 'Training audit trail']) { const table = trainingReport(name, data); expect(table.rows.every(line => line.length === table.headers.length), name).toBe(true); }
    expect(trainingReport('Certificate expiry', data).rows).toHaveLength(1);
    expect([reportDue({ schedule: 'Weekly', owner: 'x', since: '2026-01-01' }, [], '2026-01-08'), reportDue({ schedule: 'Weekly', owner: 'x', lastRun: '2026-01-05' }, [], '2026-01-08'), reportDue({ schedule: 'On demand', owner: 'x', since: '2026-01-01' }, [], '2027-01-01')]).toEqual([true, false, false]);
  });
});
