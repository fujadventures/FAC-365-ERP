import { beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/it/plan/route';
import { ensureITSchema, ensureProjectSchema, queryAll } from '@/lib/db';
import { readPlan, type PlanLine } from '@/lib/it-plan-import';
import { daysOf, formOf, guessKind, isWorkday, KINDS, markOf, markText, measure, periodFor, planScore, type PlanKpi, type PlanRecord, type Rec, type Result } from '@/lib/it-plan-rules';

/* The operational plan, with an invented plan: the real one is imported by the owner and is not kept in the code. */

const state = vi.hoisted(() => ({ db: null as Database | null, username: 'boss' }));
const PEOPLE: Record<string, { name: string; role: string; dept: string }> = {
  boss: { name: 'Ida Boss', role: 'Manager', dept: 'IT' }, tech: { name: 'Tom Tech', role: 'Employee', dept: 'IT' }, out: { name: 'Olga Out', role: 'Manager', dept: 'Marketing' },
};
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), getDb: async () => state.db, saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({ username: state.username, user: { username: state.username, ...PEOPLE[state.username] } });
  return { authenticate, authenticateCsrf: authenticate };
});
vi.mock('@/app/api/sync/store', () => ({ bumpDataStamp: vi.fn() }));

const db = () => state.db!;
const YEAR = 2025; // a finished year, so every period is over
const PDF = JSON.stringify([{ name: 'proof.pdf', data: 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4 x').toString('base64') }]);
const line = (no: number, kind: string, more: Partial<PlanLine> = {}): PlanLine => ({ no, name: `Work ${no}`, nameAr: '', process: 'Area A', processAr: '', kpi: `Measure ${no}`, kpiAr: '', formula: '', formulaAr: '', evidence: '', evidenceAr: '', owner: '', lower: kind === 'incidents', target: kind === 'incidents' ? 0 : 0.95, frequency: 'Monthly', kind, ...more });

async function send(body: Rec) {
  const response = await POST(new NextRequest('http://localhost/api/it/plan', { method: 'POST', body: JSON.stringify({ operationId: randomUUID(), ...body }) }));
  return { status: response.status, body: await response.json() as Rec };
}
async function ok(who: string, body: Rec) { state.username = who; const result = await send(body); expect(result.body).toMatchObject({ ok: true }); return result.body; }
async function refused(who: string, body: Rec, status: number, words: RegExp) { state.username = who; const result = await send(body); expect([result.status, String(result.body.error)]).toEqual([status, expect.stringMatching(words)]); }
async function load(month: string) { const response = await GET(new NextRequest(`http://localhost/api/it/plan?year=${YEAR}&month=${month}`)); return response.json() as Promise<{ rows: { kpi: PlanKpi; result: Result }[]; files: Rec[]; months: Rec[]; records: PlanRecord[] }>; }
const result = async (no: number, month = `${YEAR}-03`) => (await load(month)).rows.find(row => row.kpi.no === no)!.result;
const id = (no: number) => `PLAN-${YEAR}-${String(no).padStart(2, '0')}`;
const save = (no: number, values: Rec, more: Rec = {}) => ({ action: 'save', kpiId: id(no), month: `${YEAR}-03`, values, ...more });

const KIND_LIST = Object.keys(KINDS);
const NO = Object.fromEntries(KIND_LIST.map((kind, i) => [kind, i + 1]));

beforeEach(async () => {
  state.db = new (await initSqlJs()).Database();
  ensureProjectSchema(db()); ensureITSchema(db());
  db().run('CREATE TABLE IF NOT EXISTS admin_audit_logs (id TEXT PRIMARY KEY, action TEXT, actor TEXT, module TEXT, target TEXT, details TEXT, ip TEXT, date TEXT)');
  await ok('boss', { action: 'import', year: YEAR, lines: KIND_LIST.map(kind => line(NO[kind], kind)) });
});

describe('periods and guesses', () => {
  it('finds the period of a month and when it is due', () => {
    expect(periodFor('2027-02', 'Monthly')).toEqual({ key: '2027-02', from: '2027-02-01', to: '2027-02-28', dueNow: true });
    expect(periodFor('2027-02', 'Quarterly')).toMatchObject({ key: '2027-Q1', from: '2027-01-01', to: '2027-03-31', dueNow: false });
    expect(periodFor('2027-12', 'Semi-annual')).toMatchObject({ key: '2027-H2', from: '2027-07-01', dueNow: true });
    expect(periodFor('2027-06', 'Annual')).toMatchObject({ key: '2027', to: '2027-12-31', dueNow: false });
  });
  it('gives every kind its own form', () => {
    expect(guessKind('Success rate of backup tasks')).toBe('backup');
    expect(guessKind('Backup tasks whose result was verified')).toBe('verify');
    expect(guessKind('Something else')).toBe('general');
    const forms = KIND_LIST.filter(kind => formOf(kind).length).map(kind => formOf(kind).map(field => field.label).join('|'));
    expect(new Set(forms).size).toBe(forms.length);
  });
});

describe('reading the workbook', () => {
  const EN = ['#', 'Main process', 'Initiative / project / process name', 'Relative weight', 'Performance indicators', 'Indicator direction', 'Target', 'Main process weight', 'Measurement frequency'];
  const AR = ['#', 'العملية الرئيسية', 'اسم المبادرة', 'الوزن النسبي', 'مؤشرات الاداء', 'اتجاه المؤشر', 'المستهدف', 'وزن العملية الرئيسية', 'دورية القياس'];
  const en = [['Plan'], EN, [1, 'Area', 'Copies', 0.4, 'Backup success', '▲', 0.99, 0.1, 'Monthly'], [], [2, 'Area', 'Safety', 0.6, 'Number of critical security incidents', '▼', '0 incidents', 0.1, 'Semi-annual']];
  const ar = [AR, [1, 'مجال', 'نسخ', 0.4, 'مؤشر', '▲', 0.99, 0.1, 'شهري'], [2, 'مجال', 'أمن', 0.6, 'مؤشر', '▼', '0 حادث', 0.1, 'نصف سنوي']];
  it('joins the two languages', () => {
    const { lines, problems } = readPlan([{ name: 'A', rows: ar }, { name: 'E', rows: en }]);
    expect(problems).toEqual([]);
    expect(lines).toMatchObject([{ no: 1, name: 'Copies', nameAr: 'نسخ', kind: 'backup', target: 0.99, frequency: 'Monthly', lower: false }, { no: 2, kind: 'incidents', target: 0, frequency: 'Semi-annual', lower: true }]);
  });
  it('stops when the sheets disagree or there is no plan', () => {
    const wrong = ar.map((row, i) => i === 1 ? row.map(cell => cell === 0.99 ? 0.9 : cell) : row);
    expect(readPlan([{ name: 'A', rows: wrong }, { name: 'E', rows: en }]).problems.join()).toMatch(/different targets \(numbers 1\)/);
    expect(readPlan([{ name: 'x', rows: [['a']] }]).problems.join()).toMatch(/not found/);
  });
});

describe('access and import', () => {
  it('is for IT staff; only the manager changes the plan', async () => {
    state.username = 'out';
    expect((await GET(new NextRequest('http://localhost/api/it/plan'))).status).toBe(403);
    await refused('out', save(NO.general, {}), 403, /IT access/);
    await refused('tech', { action: 'import', year: YEAR, lines: [line(1, 'general')] }, 403, /IT manager/);
    await refused('tech', { action: 'change', kpiId: id(1) }, 403, /IT manager/);
  });
  it('updates by number, hides a removed line and keeps its entries', async () => {
    await ok('tech', save(NO.general, { what: 'A', due: `${YEAR}-03-05`, proofRef: 'R1' }));
    await refused('boss', { action: 'import', year: YEAR, lines: [line(NO.general, 'backup')] }, 409, /already has entries/);
    await ok('boss', { action: 'import', year: YEAR, lines: [line(1, KIND_LIST[0], { target: 0.5 })] });
    expect((await load(`${YEAR}-03`)).rows.map(row => [row.kpi.no, row.kpi.target])).toEqual([[1, 0.5]]);
    expect(queryAll(db(), 'it_plan_records')).toHaveLength(1);
  });
  it('changes a target with a reason', async () => {
    await refused('boss', { action: 'change', kpiId: id(1), target: 0.9 }, 400, /reason/);
    await ok('boss', { action: 'change', kpiId: id(1), target: 0.9, reason: 'Approved by the head' });
    await refused('boss', { action: 'change', kpiId: id(1), target: 0.9, reason: 'Again' }, 400, /Nothing was changed/);
    expect((await load(`${YEAR}-03`)).rows.filter(row => row.kpi.target === 0.9)).toHaveLength(1);
  });
  it('writes one audit line and one history line, and replays nothing', async () => {
    const before = [queryAll(db(), 'admin_audit_logs').length, queryAll(db(), 'it_audit_log').length];
    const body = { ...save(NO.general, { what: 'A', due: `${YEAR}-03-05`, done: `${YEAR}-03-04`, proofRef: 'R1' }), operationId: randomUUID() };
    await ok('tech', body); await ok('tech', body);
    expect(queryAll(db(), 'it_plan_records')).toHaveLength(1);
    expect([queryAll(db(), 'admin_audit_logs').length - before[0], queryAll(db(), 'it_audit_log').length - before[1]]).toEqual([1, 1]);
  });
});

describe('work typed by hand', () => {
  it('counts on time work with proof only', async () => {
    const no = NO.maintenance;
    const task = (more: Rec) => ({ what: 'Clean rack', where: 'Room 1', due: `${YEAR}-03-10`, ...more });
    expect((await result(no)).status).toBe('Missing');
    await ok('tech', save(no, task({ done: `${YEAR}-03-10` }), { files: PDF }));
    await ok('tech', save(no, task({ done: `${YEAR}-03-12`, proofRef: 'WO-2' })));
    const bare = await ok('tech', save(no, task({ done: `${YEAR}-03-09` })));
    expect(bare.message).toMatch(/does not count until/);
    const now = await result(no);
    expect([now.part, now.whole, now.status, now.cases.map(item => item.state).sort()]).toEqual([1, 3, 'Below target', ['Done late', 'Done on time', 'No proof']]);
    // The proof comes later, on the same entry.
    await ok('tech', save(no, task({ done: `${YEAR}-03-09` }), { id: bare.id, files: PDF }));
    expect((await result(no)).part).toBe(2);
    expect((await result(no, `${YEAR}-04`)).status).toBe('Missing');
  });
  it('refuses dates that cannot be true', async () => {
    await refused('tech', save(NO.maintenance, { what: 'x', where: 'y', due: `${YEAR}-13-01` }), 400, /valid date/);
    await refused('tech', save(NO.maintenance, { what: 'x', where: 'y', due: `${YEAR + 1}-01-01` }), 400, new RegExp(`plan is for ${YEAR}`));
    await refused('tech', save(NO.maintenance, { what: 'x', where: 'y', due: `${YEAR}-03-01`, done: '2099-01-01' }), 400, /future/);
    await refused('tech', save(NO.tickets, { what: 'x' }), 400, /comes from IT tickets/);
  });
  it('cancels an entry without deleting it, and never reuses its number', async () => {
    const first = await ok('tech', save(NO.general, { what: 'A', due: `${YEAR}-03-05`, done: `${YEAR}-03-05`, proofRef: 'R' }));
    await refused('tech', { action: 'cancel', id: first.id }, 400, /reason/);
    await ok('tech', { action: 'cancel', id: first.id, reason: 'Typed twice' });
    expect((await result(NO.general)).cases).toHaveLength(0);
    expect(queryAll(db(), 'it_plan_records')[0]).toMatchObject({ voidReason: 'Tom Tech: Typed twice' });
    const second = await ok('tech', save(NO.general, { what: 'B', due: `${YEAR}-03-05` }));
    expect(second.ref).not.toBe(first.ref);
  });
  it('says nothing was due only when that is true', async () => {
    await refused('tech', { action: 'nothing', kpiId: id(NO.daily), month: `${YEAR}-03`, reason: 'x' }, 400, /every period/);
    await ok('tech', { action: 'nothing', kpiId: id(NO.restore), month: `${YEAR}-03`, reason: 'Nobody asked' });
    expect(await result(NO.restore)).toMatchObject({ status: 'Nothing due', nothing: 'Nobody asked' });
    expect((await result(NO.restore, `${YEAR}-04`)).status).toBe('Missing');
  });
  it('keeps the reason and the action of a low result', async () => {
    await ok('tech', { action: 'reason', kpiId: id(NO.general), month: `${YEAR}-03`, reason: 'Late part', fix: 'Keep stock', who: 'Tom', due: `${YEAR}-04-01` });
    expect((await result(NO.general)).reason).toMatchObject({ reason: 'Late part', action: 'Keep stock' });
  });
  it('takes saved emails and refuses other files', async () => {
    const file = (name: string, body: string) => JSON.stringify([{ name, data: 'data:x;base64,' + Buffer.from(body).toString('base64') }]);
    const values = { what: 'A', due: `${YEAR}-03-05`, done: `${YEAR}-03-05` };
    await refused('tech', save(NO.general, values, { files: file('a.eml', '<html>') }), 415, /not a real saved email/);
    await refused('tech', save(NO.general, values, { files: file('a.exe', 'MZ') }), 415, /PDF/);
    expect(queryAll(db(), 'it_plan_records')).toHaveLength(0);
    await ok('tech', save(NO.general, values, { files: file('a.eml', 'From: a@example.test\r\nSubject: Done\r\n\r\nOK') }));
    const { files } = await load(`${YEAR}-03`);
    expect(files).toMatchObject([{ name: 'a.eml', uploadedBy: 'Tom Tech' }]);
    const stored = await GET(new NextRequest('http://localhost/api/it/plan?file=' + files[0].id));
    expect([stored.status, stored.headers.get('content-type'), stored.headers.get('content-disposition')]).toEqual([200, 'application/octet-stream', expect.stringContaining('attachment')]);
  });
});

describe('uptime, daily checks and backups', () => {
  it('works out uptime from outages, once the monitoring report is there', async () => {
    const no = NO.network;
    await ok('tech', save(no, { entry: 'Outage', what: 'Office', from: `${YEAR}-03-14T10:00`, to: `${YEAR}-03-14T11:30`, cause: 'Provider' }));
    expect((await result(no)).status).toBe('Missing');
    await refused('tech', save(no, { entry: 'Monitoring report' }), 400, /Attach the monitoring report/);
    await ok('tech', save(no, { entry: 'Monitoring report' }, { files: PDF }));
    await refused('tech', save(no, { entry: 'Monitoring report', proofRef: 'again' }), 409, /already has/);
    const now = await result(no);
    expect([now.part, now.whole, now.status]).toEqual([742.5, 744, 'On target']);
    await refused('tech', save(no, { entry: 'Outage', what: 'Office', from: `${YEAR}-03-14T10:00`, to: `${YEAR}-03-14T09:00`, cause: 'x' }), 400, /after it stopped/);
  });
  it('splits an outage over two months', async () => {
    const no = NO.website;
    await ok('tech', save(no, { entry: 'Outage', what: 'Site', from: `${YEAR}-03-31T23:00`, to: `${YEAR}-04-01T02:00`, cause: 'Host' }));
    await ok('tech', save(no, { entry: 'Monitoring report', proofRef: 'M3' }));
    await ok('tech', { ...save(no, { entry: 'Monitoring report', proofRef: 'M4' }), month: `${YEAR}-04` });
    expect((await result(no)).part).toBe(743);
    expect((await result(no, `${YEAR}-04`)).part).toBe(718);
  });
  it('counts a working day without a check, but not a public holiday', async () => {
    const no = NO.daily;
    const checks = JSON.stringify(Object.fromEntries(KINDS.daily.fields.find(field => field.name === 'checks')!.options!.map(item => [item, 'OK'])));
    await refused('tech', save(no, { date: `${YEAR}-03-03`, day: 'Working day', time: '07:45', checks: '{}' }), 400, /every item/);
    await refused('tech', save(no, { date: `${YEAR}-03-03`, day: 'Working day', time: '07:45', checks: checks.replace('"OK"', '"Problem"') }), 400, /what was wrong/);
    await ok('tech', save(no, { date: `${YEAR}-03-03`, day: 'Working day', time: '07:45', checks }));
    await refused('tech', save(no, { date: `${YEAR}-03-03`, day: 'Working day', time: '08:00', checks }), 409, /already has a check/);
    await ok('tech', save(no, { date: `${YEAR}-03-04`, day: 'Public holiday' }));
    const workdays = daysOf(`${YEAR}-03-01`, `${YEAR}-03-31`).filter(isWorkday).length;
    const now = await result(no);
    expect([now.part, now.whole]).toEqual([1, workdays - 1]);
  });
  it('adds the same backup result for many days, counts the empty days and checks runs once', async () => {
    const no = NO.backup;
    await ok('tech', save(no, { system: 'Files', date: `${YEAR}-03-01`, until: `${YEAR}-03-29`, result: 'Success' }, { files: PDF }));
    await refused('tech', save(no, { system: 'files', date: `${YEAR}-03-05`, result: 'Failed', found: 'x' }), 409, /already has a result/);
    await refused('tech', save(no, { system: 'Files', date: `${YEAR}-03-30`, result: 'Failed' }), 400, /why it failed/);
    await ok('tech', save(no, { system: 'Files', date: `${YEAR}-03-30`, result: 'Failed', found: 'Disk full' }));
    const now = await result(no);
    expect([now.part, now.whole, now.cases.at(-1)!.state]).toEqual([29, 31, 'No entry']);
    const refs = (await load(`${YEAR}-03`)).records.filter(record => record.kind === 'backup').map(record => record.ref);
    const check = { runs: `${refs[0]}, ${refs[1]}`, date: `${YEAR}-04-01`, how: 'Opened a file from the copy', result: 'Good' };
    await ok('tech', save(NO.verify, check));
    await refused('tech', save(NO.verify, check), 409, /already checked/);
    expect(await result(NO.verify)).toMatchObject({ part: 2, whole: 30 });
    const run = (await load(`${YEAR}-03`)).records.find(record => record.ref === refs[0])!;
    await refused('tech', { action: 'cancel', id: run.id, reason: 'x' }, 409, /Cancel that check first/);
  });
  it('adds parts and totals, and refuses a part above its total', async () => {
    await refused('tech', save(NO.survey, { what: 'S', date: `${YEAR}-03-30`, answers: '10', top: '5', good: '60', proofRef: 'x' }), 400, /larger than the total/);
    await ok('tech', save(NO.survey, { what: 'S', date: `${YEAR}-03-30`, answers: '100', top: '5', good: '450', proofRef: 'x' }));
    expect(await result(NO.survey)).toMatchObject({ part: 450, whole: 500, status: 'Below target' });
  });
});

describe('results from the ERP registers', () => {
  const put = (table: string, row: Rec) => db().run(`INSERT INTO ${table} (${Object.keys(row).map(key => `"${key}"`).join(',')}) VALUES (${Object.keys(row).map(() => '?').join(',')})`, Object.values(row) as string[]);
  beforeEach(() => { db().run("CREATE TABLE IF NOT EXISTS tickets (id TEXT PRIMARY KEY, title TEXT, category TEXT, status TEXT, createdDate TEXT, resolvedDate TEXT, dueDate TEXT, resolutionDue TEXT, slaStatus TEXT, closedDate TEXT)"); });
  it('counts faults, requests, starters and folders once each', async () => {
    const D = (day: string) => `${YEAR}-03-${day}`;
    put('tickets', { id: 'T1', title: 'Screen', category: 'Hardware Issue', status: 'Closed', dueDate: D('05'), resolvedDate: D('05'), slaStatus: 'Met' });
    put('tickets', { id: 'T2', title: 'Printer', category: 'Printer Issue', status: 'New', dueDate: D('06') });
    put('tickets', { id: 'T3', title: 'Reset', category: 'Password Reset', status: 'Resolved', dueDate: D('07'), resolvedDate: D('07') });
    put('tickets', { id: 'T4', title: 'Linked', category: 'New starter', status: 'Closed', dueDate: D('08'), resolvedDate: D('08') });
    put('tickets', { id: 'T5', title: 'No date', category: 'Other', status: 'New' });
    put('it_requests', { id: 'R1', requestNo: 'REQ-1', type: 'New starter', status: 'Closed', dueDate: D('08'), fulfilmentRef: 'T4', checklist: JSON.stringify([{ step: 'Laptop', done: true }, { step: 'Email', done: false }]) });
    put('it_requests', { id: 'R2', requestNo: 'REQ-2', type: 'Shared Folder Access', status: 'Rejected', dueDate: D('08') });
    const faults = await result(NO.tickets);
    expect([faults.part, faults.whole, faults.cases.map(item => item.state)]).toEqual([1, 2, ['Done on time', 'Late, still open']]);
    expect(faults.notes.join()).toMatch(/1 record has no due date/);
    expect(await result(NO.requests)).toMatchObject({ part: 1, whole: 1, status: 'On target' });
    expect(await result(NO.starters)).toMatchObject({ part: 0, whole: 1, status: 'Below target' });
    expect(await result(NO.folders)).toMatchObject({ status: 'Nothing due' });
  });
  it('needs the alert log before zero incidents counts', async () => {
    expect((await result(NO.incidents)).status).toBe('Missing');
    await ok('tech', save(NO.incidents, { date: `${YEAR}-04-02`, alerts: '12', summary: 'Nothing critical', proofRef: 'LOG-3' }));
    expect(await result(NO.incidents)).toMatchObject({ actual: 0, status: 'On target' });
    put('it_security_incidents', { id: 'S1', incidentNo: 'SEC-1', type: 'Malware', severity: 'Critical', detectionTime: `${YEAR}-03-10 08:00`, status: 'Closed' });
    expect(await result(NO.incidents)).toMatchObject({ actual: 1, status: 'Below target' });
  });
  it('lets a typed renewal answer for the register line', async () => {
    put('it_licences', { id: 'L1', name: 'Antivirus', renewalDate: `${YEAR}-03-25` });
    expect(await result(NO.licences)).toMatchObject({ part: 0, whole: 1 });
    await ok('tech', save(NO.licences, { what: 'Antivirus', due: `${YEAR}-03-25`, done: `${YEAR}-03-15`, until: `${YEAR + 1}-03-25`, proofRef: 'INV-9' }));
    expect(await result(NO.licences)).toMatchObject({ part: 1, whole: 1, status: 'On target' });
  });
});

describe('the plan score', () => {
  const kpi = (more: Partial<PlanKpi>): PlanKpi => ({ ...line(1, 'general'), id: 'x', year: YEAR, ...more });
  const row = (target: number, actual: number | null, status: Result['status'], more: Partial<PlanKpi> = {}) => ({ kpi: kpi({ target, ...more }), result: { status, actual } as Result });
  it('gives each KPI its own mark out of 100, and the average as the score', () => {
    const rows = [row(0.5, 1, 'On target'), row(1, 0.5, 'Below target'), row(1, null, 'Missing')];
    expect(rows.map(markOf)).toEqual([1, 0.5, null]);
    expect(planScore(rows)).toBe(0.75);
    expect(planScore([row(1, null, 'Missing')])).toBeNull();
    expect([row(0, 0, 'On target', { kind: 'incidents', lower: true }), row(0, 1, 'Below target', { kind: 'incidents', lower: true })].map(markOf)).toEqual([1, 0]);
    expect([markText(0.9167 / 0.95), markText(0.99999), markText(1), markText(null)]).toEqual(['96.49', '99.99', '100', '—']);
  });
  it('waits for the last month of a quarter, and for the future', () => {
    const quarter = kpi({ frequency: 'Quarterly' });
    const record: PlanRecord = { id: '1', ref: 'E', kpiId: 'x', kind: 'general', period: '', data: { what: 'A', due: '2027-01-10', done: '2027-01-09', proofRef: 'R' }, by: '', at: '', files: 0 };
    expect(measure({ kpi: quarter, month: '2027-01', today: '2027-01-20', records: [record] })).toMatchObject({ status: 'Not due', part: 1 });
    expect(measure({ kpi: quarter, month: '2027-03', today: '2027-04-02', records: [record] }).status).toBe('On target');
    expect(measure({ kpi: quarter, month: '2027-06', today: '2027-01-20', records: [] }).status).toBe('Not due');
    expect(measure({ kpi: kpi({}), month: '2027-01', today: '2027-01-20', records: [] }).status).toBe('Open');
  });
});

describe('Arabic', () => {
  it('has every word of the forms, and works through the shapes', async () => {
    const { planWordAr } = await import('@/i18n/it-plan-ar');
    const words = Object.values(KINDS).flatMap(kind => [kind.label, kind.button, kind.proof, kind.counts, ...kind.fields.flatMap(field => [field.label, ...field.options || []])]).filter(Boolean);
    expect([...new Set(words)].filter(word => !planWordAr(word, true))).toEqual([]);
    expect(planWordAr('Printer · Done late · 5 Nov', true)).toBe('Printer · أُنجز متأخرًا · 5 Nov');
    expect(planWordAr('46 of 50', true)).toBe('46 من 50');
    expect(planWordAr('Open')).toBeNull();
  });
});
