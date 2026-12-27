import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/hr/employee-profile/route';
import { ensureAssetWorkflowSchema, ensureHRSchema, ensureTrainingSchema, queryAll, queryById, upsert } from '@/lib/db';
import { WITHDRAWN } from '@/lib/hr-profile';
import { saveHrRecord } from '@/lib/hr-record-store';
import { saveRow } from '@/lib/marketing-server';
import { hrPage } from '@/lib/workspace-hr';
import { cleanEmiratesId, completeness, masked, papersOf, paperState, serviceLength } from '@/lib/hr-profile-rules';

/* People: E001 HR officer, E002 employee, E003 their manager, E004 finance, E006 someone else. */
const PEOPLE: Record<string, { own: string; role: string; dept: string; hr?: boolean; pay?: boolean; team?: string[] }> = {
  hr: { own: 'E001', role: 'Employee', dept: 'HR', hr: true, pay: true },
  staff: { own: 'E002', role: 'Employee', dept: 'Rangers' },
  boss: { own: 'E003', role: 'Manager', dept: 'Rangers', team: ['E002'] },
  fin: { own: 'E004', role: 'Employee', dept: 'Finance', pay: true },
  other: { own: 'E006', role: 'Employee', dept: 'IT' },
};
const state = vi.hoisted(() => ({ db: null as Database | null, who: 'hr' }));
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), getDb: async () => state.db, saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({ username: state.who, user: { username: state.who, name: state.who.toUpperCase(), role: PEOPLE[state.who].role, dept: PEOPLE[state.who].dept } });
  return { authenticate, authenticateCsrf: authenticate };
});
vi.mock('@/app/api/sync/store', () => ({ bumpDataStamp: vi.fn() }));
vi.mock('@/lib/hr-access', async load => ({
  ...await load<typeof import('@/lib/hr-access')>(),
  resolveHrScope: async (actor: unknown) => {
    const me = PEOPLE[state.who];
    return { actor, isHrAdmin: !!me.hr, isPayrollStaff: !!me.pay, isManager: !!me.team, ownEmpIds: [me.own], teamEmpIds: me.team ?? [], visibleEmpIds: [me.own, ...me.team ?? []] };
  },
}));
vi.mock('@/lib/employee-doc-access', () => ({ resolveDocScope: async () => ({ ownEmpIds: [PEOPLE[state.who].own], teamEmpIds: PEOPLE[state.who].team ?? [], employees: [] }) }));

type Body = Record<string, any>;
const db = () => state.db!;
const as = (who: string) => { state.who = who; };
async function read(id: string, query = `id=${id}`) {
  const response = await GET(new NextRequest(`http://localhost/api/hr/employee-profile?${query}`));
  return { status: response.status, body: await response.json() as Body };
}
async function send(body: Body) {
  const response = await POST(new NextRequest('http://localhost/api/hr/employee-profile', { method: 'POST', body: JSON.stringify({ operationId: randomUUID(), ...body }) }));
  return { status: response.status, body: await response.json() as Body };
}
/** Saves as HR with the versions now on record. */
async function save(id: string, employee: Body, profile: Body = {}) {
  as('hr');
  const now = (await read(id)).body;
  return send({ action: 'save', id, employeeVersion: now.employee._version, profileVersion: now.profile.version, employee, profile });
}

beforeEach(async () => {
  const SQL = await initSqlJs();
  state.db = new SQL.Database();
  as('hr');
  db().run(`CREATE TABLE admin_audit_logs (id TEXT PRIMARY KEY, action TEXT, actor TEXT, module TEXT, target TEXT, details TEXT, ip TEXT, date TEXT);
    CREATE TABLE IF NOT EXISTS employees (id TEXT PRIMARY KEY, name TEXT, dept TEXT, role TEXT, email TEXT, phone TEXT, nationality TEXT, visa TEXT, "join" TEXT, probationEnd TEXT, status TEXT, jobCode TEXT, description TEXT, avatar TEXT, tasks INTEGER, perf INTEGER, color TEXT, access TEXT, files TEXT);
    CREATE TABLE IF NOT EXISTS erp_users (username TEXT PRIMARY KEY, email TEXT, managerUsername TEXT);
    CREATE TABLE IF NOT EXISTS payroll (id TEXT PRIMARY KEY, empId TEXT, month TEXT, year INTEGER, basic REAL, allowances REAL, overtime REAL, bonus REAL, deductions REAL, netPay REAL, status TEXT, paymentDate TEXT);
    CREATE TABLE IF NOT EXISTS assets (id TEXT PRIMARY KEY, assetTag TEXT, name TEXT, cat TEXT, status TEXT, condition TEXT, location TEXT, serialNumber TEXT, custodian TEXT, assignedTo TEXT, assignedEmp TEXT, usageCount INTEGER, lastScannedAt TEXT, updatedAt TEXT, healthScore INTEGER, quarantineStatus TEXT);
    CREATE TABLE IF NOT EXISTS asset_history (id TEXT PRIMARY KEY, assetId TEXT, assetName TEXT, action TEXT, user TEXT, date TEXT, details TEXT);
    CREATE TABLE IF NOT EXISTS asset_requests (id TEXT PRIMARY KEY, empId TEXT, empName TEXT, dept TEXT, assetCat TEXT, assetType TEXT, quantity INTEGER, purpose TEXT, requiredDate TEXT, returnDate TEXT, priority TEXT, status TEXT, submittedBy TEXT, submittedDate TEXT);
    CREATE TABLE IF NOT EXISTS employee_documents (id TEXT PRIMARY KEY, empId TEXT, name TEXT, category TEXT, status TEXT, expiryDate TEXT, deletedAt TEXT);`);
  ensureHRSchema(db());
  ensureAssetWorkflowSchema(db());
  for (const [id, name, dept] of [['E001', 'Hala HR', 'HR'], ['E002', 'Sami Staff', 'Rangers'], ['E003', 'Badr Boss', 'Rangers'], ['E004', 'Fay Finance', 'Finance'], ['E006', 'Omar Other', 'IT']]) {
    upsert(db(), 'employees', { id, name, dept, role: 'Officer', email: `${id.toLowerCase()}@example.test`, nationality: 'India', visa: 'Residence', join: '2023-01-01', status: 'Active' });
  }
  upsert(db(), 'payroll', { id: 'P1', empId: 'E002', month: '6', year: 2026, basic: 9000, netPay: 9500, status: 'Paid' });
  upsert(db(), 'payroll', { id: 'P2', empId: 'E002', month: '7', year: 2026, basic: 9000, netPay: 9500, status: 'Draft' });
});
afterEach(() => { state.db?.close(); state.db = null; });

describe('rules', () => {
  it('names the state of a paper', () => {
    expect(paperState('2026-12-22', true, '2026-12-23').state).toBe('Expired');
    expect(paperState('2027-02-21', true, '2026-12-23')).toEqual({ state: 'Expiring', days: 60 });
    expect(paperState('2027-02-22', true, '2026-12-23').state).toBe('Valid');
    expect(paperState('', true, '2026-12-23').state).toBe('No date');
    expect(paperState('', false, '2026-12-23').state).toBe('Missing');
  });
  it('asks a UAE national for no visa or labour card', () => {
    expect(papersOf({ nationality: 'UAE', visa: 'Citizen' }, {}, '2026-12-23').map(p => p.key)).toEqual(['emiratesId', 'passport', 'insurance']);
    expect(papersOf({ nationality: 'India', visa: 'Residence' }, {}, '2026-12-23')).toHaveLength(5);
  });
  it('counts how complete a file is', () => {
    expect(completeness({ nationality: 'UAE' }, {}, null).missing).not.toContain('Residence visa');
    expect(completeness({ nationality: 'India' }, {}, false).missing).toEqual(expect.arrayContaining(['Residence visa', 'Labour card', 'Bank IBAN']));
    expect(completeness({}, {}, null).percent).toBe(0);
  });
  it('writes service, masks and Emirates IDs', () => {
    expect(serviceLength('2023-08-12', '2026-12-23')).toBe('3 yrs 4 mo');
    expect(serviceLength('2025-12-23', '2026-12-23')).toBe('1 yr');
    expect(serviceLength('2027-01-01', '2026-12-23')).toBe('Not started yet');
    expect(masked('784-1990-1234567-1')).toBe('•••• 5671');
    expect(cleanEmiratesId('784199012345671')).toBe('784-1990-1234567-1');
    expect(cleanEmiratesId('123')).toBeNull();
  });
});

describe('courses from Training', () => {
  it('shows a finished course with its certificate, beside the ones HR typed', async () => {
    ensureTrainingSchema(db());
    saveRow(db(), 'training_courses', 'C1', { code: 'C1', name: 'First aid', hours: 8, status: 'Published', softDeleted: 0 });
    saveRow(db(), 'training_enrollments', 'N1', { studentId: 'E002', courseId: 'C1', courseName: 'First aid', status: 'Passed', passedAt: '2026-05-01' });
    saveRow(db(), 'training_certificates', 'T1', { number: 'CRT-26-001', studentId: 'E002', courseId: 'C1', courseName: 'First aid', enrollmentId: 'N1', expiryDate: '2028-05-01', status: 'Valid' });
    expect((await read('E002')).body.courses[0]).toMatchObject({ name: 'First aid', completedOn: '2026-05-01', expiresOn: '2028-05-01', certificateNo: 'CRT-26-001', source: 'Training' });
    expect((await read('E003')).body.courses).toEqual([]);
  });
});
describe('who sees what', () => {
  beforeEach(async () => {
    expect((await save('E002', {}, { birthDate: '1990-01-02', emiratesId: '784199012345671', grade: 'G5', managerId: 'E003' })).status).toBe(200);
    expect((await send({ action: 'note', id: 'E002', text: 'Keep an eye on leave' })).status).toBe(200);
  });
  it('gives HR everything', async () => {
    const { body } = await read('E002');
    expect(body).toMatchObject({ profile: { birthDate: '1990-01-02', grade: 'G5' }, manager: { id: 'E003' }, notes: [{ text: 'Keep an eye on leave' }] });
    expect(body.payroll).toHaveLength(2);
  });
  it('gives the employee their own details and released pay, never the notes', async () => {
    as('staff');
    const { status, body } = await read('E002');
    expect(status).toBe(200);
    expect(body.profile.emiratesId).toBe('784-1990-1234567-1');
    expect(body.payroll.map((row: Body) => row.id)).toEqual(['P1']);
    expect(body.notes).toEqual([]);
    expect(JSON.stringify(body)).not.toContain('Keep an eye');
  });
  it('gives the manager the job only', async () => {
    as('boss');
    const { status, body } = await read('E002');
    expect(status).toBe(200);
    expect(body.profile.grade).toBe('G5');
    expect(body).toMatchObject({ payroll: [], papers: [], notes: [], complete: null, bank: null });
    expect(JSON.stringify(body)).not.toMatch(/1990-01-02|784-1990|Keep an eye|9500/);
  });
  it('gives Finance the pay only', async () => {
    as('fin');
    const { body } = await read('E002');
    expect(body.payroll).toHaveLength(2);
    expect(body).toMatchObject({ papers: [], notes: [], attendance: [], requests: [] });
    expect(JSON.stringify(body)).not.toMatch(/1990-01-02|G5|Keep an eye/);
  });
  it('refuses everyone else, and keeps lists and counts for HR', async () => {
    as('other');
    expect((await read('E002')).status).toBe(403);
    expect((await read('', 'summary=1')).status).toBe(403);
    expect((await read('', 'lists=1')).status).toBe(403);
    as('hr');
    expect((await read('E999')).status).toBe(404);
  });
  it('keeps private values out of the open register, the audit log and the activity feed', () => {
    const open = JSON.stringify([queryAll(db(), 'employees'), queryAll(db(), 'admin_audit_logs'), queryAll(db(), 'hr_activities')]);
    expect(open).not.toMatch(/1990-01-02|784-1990|Keep an eye/);
  });
});

describe('changes', () => {
  it('only lets HR change a profile, a photo or training', async () => {
    for (const who of ['staff', 'boss', 'fin', 'other']) {
      as(who);
      for (const action of ['save', 'photo', 'course', 'note']) expect((await send({ action, id: 'E002', name: 'x', text: 'x', employee: { role: 'Boss' } })).status, `${who} ${action}`).toBe(403);
    }
    expect(queryById(db(), 'employees', 'E002')?.role).toBe('Officer');
  });
  it('adds an employee with the next number', async () => {
    const result = await send({ action: 'save', employee: { name: 'New Person', dept: 'IT', role: 'Engineer', email: 'new@example.test' }, profile: { gender: 'Female' } });
    expect(result.body.id).toBe('E007');
    expect(result.body.employee).toMatchObject({ id: 'E007', name: 'New Person' });
    expect((await read('E007')).body).toMatchObject({ employee: { name: 'New Person', status: 'Active' }, profile: { gender: 'Female' }, history: [{ title: 'Employee record created' }] });
  });
  it('keeps fields that were not sent and writes job history', async () => {
    await save('E002', {}, { gender: 'Male' });
    await save('E002', { role: 'Senior Officer' }, { grade: 'G6' });
    const { body } = await read('E002');
    expect(body).toMatchObject({ employee: { role: 'Senior Officer', phone: '', dept: 'Rangers' }, profile: { gender: 'Male', grade: 'G6' } });
    expect(body.history.map((row: Body) => `${row.title}: ${row.details}`).sort()).toEqual(['Grade changed: Not set → G6', 'Job title changed: Officer → Senior Officer']);
  });
  it('refuses a save made from an old copy', async () => {
    const old = (await read('E002')).body;
    await save('E002', { phone: '050' }, { grade: 'G1' });
    const result = await send({ action: 'save', id: 'E002', employeeVersion: old.employee._version, profileVersion: old.profile.version, employee: { phone: '051' }, profile: {} });
    expect(result.status).toBe(409);
    expect(queryById(db(), 'employees', 'E002')?.phone).toBe('050');
  });
  it.each([
    [{ name: '' }, {}, /name/], [{ email: 'E001@example.test' }, {}, /already uses/], [{ probationEnd: '2020-01-01' }, {}, /Probation/], [{ jobCode: 'NOPE' }, {}, /Job card/],
    [{}, { emiratesId: '123' }, /784/], [{}, { managerId: 'E002' }, /themself/], [{}, { managerId: 'E999' }, /Manager not found/], [{}, { birthDate: '2024-01-01' }, /date of birth/], [{}, { passportExpiry: '2026-02-30' }, /valid/],
  ])('refuses bad details %#', async (employee, profile, words) => {
    const result = await save('E002', employee, profile);
    expect(result.status).toBeGreaterThanOrEqual(400);
    expect(result.body.error).toMatch(words);
    expect((await read('E002')).body.profile.version).toBe(0);
  });
  it('refuses a circle of managers', async () => {
    await save('E002', {}, { managerId: 'E003' });
    await save('E003', {}, { managerId: 'E004' });
    expect((await save('E004', {}, { managerId: 'E002' })).body.error).toMatch(/already reports/);
  });
  it('does not let HR write a note about themself', async () => {
    expect((await send({ action: 'note', id: 'E001', text: 'x' })).status).toBe(403);
  });
  it('records and removes training, keeping the row', async () => {
    expect((await send({ action: 'course', id: 'E002', name: 'First aid', completedOn: '2099-01-01' })).body.error).toMatch(/future/);
    await send({ action: 'course', id: 'E002', name: 'First aid', completedOn: '2026-01-05', expiresOn: '2028-01-05', hours: '8' });
    const course = (await read('E002')).body.courses[0];
    expect(course).toMatchObject({ name: 'First aid', hours: '8' });
    await send({ action: 'remove-course', id: 'E002', recordId: course.id });
    expect((await read('E002')).body.courses).toEqual([]);
    expect(queryAll(db(), 'hr_employee_records').filter(row => row.kind === 'course')).toHaveLength(1);
  });
  it('sends a letter request once per operation', async () => {
    as('staff');
    const body = { operationId: randomUUID(), action: 'letter', id: 'E002', type: 'Salary Certificate', details: 'For the bank' };
    await send(body); await send(body);
    expect(queryAll(db(), 'hr_service_requests')).toMatchObject([{ id: 'SR-001', empId: 'E002', status: 'Pending', type: 'Salary Certificate' }]);
    as('other');
    expect((await send({ ...body, operationId: randomUUID() })).status).toBe(403);
  });
  it('counts expiring papers for HR', async () => {
    await save('E002', {}, { passportNo: 'A1', passportExpiry: '2020-01-01' });
    upsert(db(), 'employee_documents', { id: 'D1', empId: 'E002', name: 'Old', expiryDate: '2020-01-01', status: 'Deleted', deletedAt: '2026-01-01' });
    expect((await read('', 'summary=1')).body).toEqual({ papers: 1, byEmployee: { E002: 1 } });
  });
});

describe('assets', () => {
  beforeEach(() => {
    upsert(db(), 'assets', { id: 'A1', assetTag: 'IT-1', name: 'Laptop', status: 'Active' });
    upsert(db(), 'assets', { id: 'A2', assetTag: 'IT-2', name: 'Radio', status: 'Active', assignedEmp: 'نعم', assignedTo: 'سامي  أحمد' });
  });
  it('finds what a person holds through the Arabic name', async () => {
    expect((await read('E002')).body.assets).toEqual([]);
    await save('E002', {}, { nameAr: 'سامي أحمد' });
    expect((await read('E002')).body.assets.map((row: Body) => row.id)).toEqual(['A2']);
  });
  it('leaves handing out to people with asset access', async () => {
    expect((await send({ action: 'give-asset', id: 'E002', assetId: 'A1' })).status).toBe(403);
    expect((await send({ action: 'ask-asset', id: 'E002', what: 'Laptop', purpose: 'Reports' })).status).toBe(200);
    expect((await read('E002')).body.assetRequests).toHaveLength(1);
  });
  it('gives an asset, refuses it twice and takes it back', async () => {
    as('fin');
    expect((await send({ action: 'give-asset', id: 'E002', assetId: 'A1' })).status).toBe(200);
    expect((await send({ action: 'give-asset', id: 'E006', assetId: 'A1' })).body.error).toMatch(/Sami Staff holds/);
    expect((await send({ action: 'give-asset', id: 'E006', assetId: 'A2' })).status).toBe(409);
    expect(queryById(db(), 'assets', 'A1')).toMatchObject({ status: 'Issued', custodian: 'Sami Staff' });
    expect((await send({ action: 'return-asset', id: 'E002', assetId: 'A1', condition: 'Good' })).status).toBe(200);
    expect(queryById(db(), 'assets', 'A1')).toMatchObject({ status: 'Active', custodian: '' });
    expect(queryAll(db(), 'asset_history').map(row => row.action).sort()).toEqual(['Issued', 'Returned']);
  });
});

describe('My HR & Pay: own leave and details', () => {
  const IBAN = 'AE070331234567890123456';
  const own = async () => (await read('E002')).body;
  beforeEach(() => {
    db().run('CREATE TABLE IF NOT EXISTS leave_requests (id TEXT PRIMARY KEY, empId TEXT, empName TEXT, dept TEXT, type TEXT, "from" TEXT, "to" TEXT, days INTEGER, reason TEXT, description TEXT, status TEXT, managerApproval TEXT, hrReview TEXT, submittedBy TEXT, submittedDate TEXT, files TEXT)');
    upsert(db(), 'leave_balances', { id: 'B2', empId: 'E002', year: String(new Date().getFullYear()), annual: JSON.stringify({ total: 5, used: 1, pending: 0 }), sick: '{"total":10,"used":0,"pending":0}', emergency: '{"total":3,"used":0,"pending":0}', unpaid: '{"total":0,"used":0,"pending":0}' });
    as('staff');
  });
  const day = (n: string) => `${new Date().getFullYear()}-07-${n}`;
  const leave = (more: Body = {}) => send({ action: 'leave', id: 'E002', type: 'Annual Leave', from: day('06'), to: day('08'), reason: 'Family visit', ...more });

  it('reserves the days, refuses too many and gives them back on withdrawal', async () => {
    expect((await leave()).status).toBe(200);
    const row = (await own()).leaves[0];
    expect(row).toMatchObject({ days: 3, status: 'Pending', empId: 'E002' });
    expect(JSON.parse(queryById(db(), 'leave_balances', 'B2')!.annual as string)).toMatchObject({ used: 1, pending: 3 });
    expect((await leave({ from: day('13'), to: day('15') })).body.error).toMatch(/Insufficient/);
    expect((await leave()).body.error).toMatch(/overlapping/);
    as('boss');
    expect((await send({ action: 'withdraw-leave', id: 'E002', leaveId: row.id })).status).toBe(403);
    as('staff');
    expect((await send({ action: 'withdraw-leave', id: 'E002', leaveId: row.id })).status).toBe(200);
    expect(JSON.parse(queryById(db(), 'leave_balances', 'B2')!.annual as string)).toMatchObject({ used: 1, pending: 0 });
    const page = hrPage(await own(), WITHDRAWN);
    expect(page.items.find(item => item.kind === 'Leave')).toMatchObject({ status: 'Withdrawn', pending: false });
  });
  it('lets nobody apply in the name of somebody else, HR and the manager included', async () => {
    for (const who of ['other', 'boss', 'hr', 'fin']) { as(who); expect((await leave()).status).toBe(403); }
    expect(queryAll(db(), 'leave_requests')).toHaveLength(0);
  });
  it('changes nothing on the record until HR approves', async () => {
    const asked = await send({ action: 'change', id: 'E002', changes: { personalPhone: '+971 50 000 0000', bankName: 'Test Bank', iban: IBAN } });
    expect(asked.status).toBe(200);
    expect((await own()).profile.personalPhone).toBe('');
    expect(queryAll(db(), 'hr_payroll_banks')).toHaveLength(0);
    expect((await send({ action: 'change', id: 'E002', changes: { address: 'New street' } })).status).toBe(409);
    const [change] = (await own()).changes;
    // The person, the manager and Finance cannot approve it.
    for (const who of ['staff', 'boss', 'fin', 'other']) { as(who); expect((await send({ action: 'decide-change', id: 'E002', changeId: change.id, decision: 'approve', checked: 'Yes' })).status).toBe(403); }
    // The manager reads the request, but not the values.
    as('boss');
    const seen = JSON.stringify((await read('E002')).body);
    expect(seen).toMatch(/Personal phone, Bank name, UAE IBAN/);
    expect(seen).not.toMatch(/AE07|971 50/);
    as('hr');
    // Closing the request by hand would leave the record unchanged.
    expect(() => saveHrRecord(db(), 'hr_service_requests', { id: change.requestId, status: 'Completed', _version: 1 }, queryById(db(), 'hr_service_requests', change.requestId), true)).toThrow(/employee profile/);
    expect((await send({ action: 'decide-change', id: 'E002', changeId: change.id, decision: 'approve' })).body.error).toMatch(/bank letter/);
    expect((await read('E002')).body.profile.personalPhone).toBe('');
    expect((await send({ action: 'decide-change', id: 'E002', changeId: change.id, decision: 'approve', checked: 'Yes' })).status).toBe(200);
    const after = (await read('E002')).body;
    expect(after).toMatchObject({ changes: [], profile: { personalPhone: '+971 50 000 0000' }, bank: { iban: IBAN, bankName: 'Test Bank' } });
    expect(queryById(db(), 'hr_service_requests', change.requestId)).toMatchObject({ status: 'Completed' });
    expect((await send({ action: 'decide-change', id: 'E002', changeId: change.id, decision: 'approve', checked: 'Yes' })).status).toBe(409);
    expect(JSON.stringify([queryAll(db(), 'admin_audit_logs'), queryAll(db(), 'hr_activities')])).not.toMatch(/AE07|971 50/);
  });
  it('keeps the record when HR refuses, and tells the reason', async () => {
    await send({ action: 'change', id: 'E002', changes: { emiratesId: '784199012345671' } });
    const [change] = (await own()).changes;
    as('hr');
    expect((await send({ action: 'decide-change', id: 'E002', changeId: change.id, decision: 'refuse' })).status).toBe(400);
    expect((await send({ action: 'decide-change', id: 'E002', changeId: change.id, decision: 'refuse', reason: 'Bring the card' })).status).toBe(200);
    as('staff');
    const now = await own();
    expect(now.profile.emiratesId).toBe('');
    expect(hrPage(now, WITHDRAWN).items.find(item => item.title === 'Data Update')).toMatchObject({ status: 'Rejected', lines: expect.arrayContaining([['Answer', 'Bring the card']]) });
  });
  it('refuses a wrong value, an unknown field and an HR officer deciding their own', async () => {
    expect((await send({ action: 'change', id: 'E002', changes: { iban: 'AE12', bankName: 'X' } })).body.error).toMatch(/IBAN/);
    expect((await send({ action: 'change', id: 'E002', changes: { role: 'Director' } })).status).toBe(400);
    expect((await send({ action: 'change', id: 'E002', changes: { address: '' } })).body.error).toMatch(/Nothing is different/);
    as('hr');
    await send({ action: 'change', id: 'E001', changes: { address: 'Street 1' } });
    const [change] = (await read('E001')).body.changes;
    expect((await send({ action: 'decide-change', id: 'E001', changeId: change.id, decision: 'approve' })).status).toBe(403);
  });
  it('builds the page from the own record: released pay only, and no other person', async () => {
    const page = hrPage(await own(), WITHDRAWN);
    expect(page.items.filter(item => item.kind === 'Payslip').map(item => [item.month, item.pay])).toEqual([['2026-06', 9500]]);
    expect(page.lastPay).toEqual({ net: 9500, month: '2026-06' });
    expect(page.balance.find(b => b.key === 'annual')).toMatchObject({ total: 5, used: 1, left: 4 });
    as('other');
    expect((await read('E002')).status).toBe(403);
  });
});
