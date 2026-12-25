import { beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { strFromU8, unzipSync } from 'fflate';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { GET as PLAN, POST as CHANGE } from '@/app/api/it/plan/route';
import { GET, POST } from '@/app/api/it/plan/reports/route';
import { departmentApiDenial } from '@/lib/access-policy';
import { ensureITSchema, ensureProjectSchema, queryAll } from '@/lib/db';
import { endedPeriods, periodName, type ReportCard } from '@/lib/it-plan-report';
import { mailHead, planReportDoors } from '@/lib/it-plan-report-server';
import { monthsOf } from '@/lib/it-plan-server';
import { dayOf, slaOf, swotOf, swotWords } from '@/lib/it-plan-report-sla';
import { KINDS, type Case, type Rec, type Result } from '@/lib/it-plan-rules';
import { bullet, para, pieces, table, WordFile } from '@/lib/word-file';

/* The Word reports of the operational plan, with an invented plan. */

const PEOPLE: Record<string, { name: string; role: string; dept: string }> = {
  boss: { name: 'Ida Boss', role: 'Manager', dept: 'IT' }, tech: { name: 'Tom Tech', role: 'Employee', dept: 'IT' }, head: { name: 'Hana Head', role: 'Manager', dept: 'Support' }, out: { name: 'Olga Out', role: 'Manager', dept: 'Marketing' }, clerk: { name: 'Cai Clerk', role: 'Employee', dept: 'Support' },
};
const state = vi.hoisted(() => ({ db: null as Database | null, username: 'boss', alerts: [] as { users: string[]; title: string }[] }));
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), getDb: async () => state.db, saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({ username: state.username, user: { username: state.username, ...PEOPLE[state.username] } });
  return { authenticate, authenticateCsrf: authenticate };
});
vi.mock('@/app/api/sync/store', () => ({ bumpDataStamp: vi.fn() }));
vi.mock('@/lib/asset-server', async load => ({ ...await load<typeof import('@/lib/asset-server')>(), accountList: async () => Object.entries(PEOPLE).map(([username, person]) => ({ username, ...person })), sendAlerts: async (list: typeof state.alerts) => { state.alerts.push(...list); } }));

const YEAR = 2025;
const JAN = `${YEAR}-01`;
const PDF = JSON.stringify([{ name: 'order.pdf', data: 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4 x').toString('base64') }]);
const MAIL = JSON.stringify([{ name: 'note.eml', data: 'data:;base64,' + Buffer.from('From: backup@example.test\r\nSubject: =?UTF-8?B?' + Buffer.from('نجح النسخ').toString('base64') + '?=\r\nDate: Sat, 04 Jan 2025 01:30:00 +0400\r\n\r\nbody').toString('base64') }]);
const JPG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');
const id = (no: number) => `PLAN-${YEAR}-${String(no).padStart(2, '0')}`;
const lines = [{ no: 1, kind: 'maintenance', frequency: 'Monthly' }, { no: 2, kind: 'coordination', frequency: 'Monthly' }, { no: 3, kind: 'count', frequency: 'Quarterly' }]
  .map(line => ({ name: `Work ${line.no}`, nameAr: `عمل ${line.no}`, process: 'Area', processAr: 'مجال', kpi: `Measure ${line.no}`, kpiAr: `مؤشر ${line.no}`, formula: '', formulaAr: '', evidence: '', evidenceAr: '', owner: '', lower: false, target: 0.9, weight: 1, sub: 0.3, ...line }));

type Handler = typeof POST;
async function call(handler: Handler, who: string, body: Rec) {
  state.username = who;
  const response = await handler(new NextRequest('http://localhost/api/it/plan/reports', { method: 'POST', body: JSON.stringify({ operationId: randomUUID(), ...body }) }));
  return { status: response.status, body: await response.json() as Rec };
}
async function ok(who: string, body: Rec, handler: Handler = POST) { const result = await call(handler, who, body); expect(result.body).toMatchObject({ ok: true }); return result.body; }
async function refused(who: string, body: Rec, status: number, words: RegExp, handler: Handler = POST) { const result = await call(handler, who, body); expect([result.status, String(result.body.error)]).toEqual([status, expect.stringMatching(words)]); }
const read = (who: string, query = 'mine') => { state.username = who; return GET(new NextRequest(`http://localhost/api/it/plan/reports?${query}`)); };
const list = async (who = 'boss') => (await (await read(who)).json()) as { reports: ReportCard[]; free: string[]; approvers: { id: string }[]; manager: boolean };
const enter = (no: number, values: Rec, files = PDF, month = JAN) => ({ action: 'save', kpiId: id(no), month, values, files });
const task = (day: string, done = day, what = 'Clean the rack') => ({ what, where: 'Room 1', due: day, done });
const follow = { party: 'Provider', what: 'Line speed', due: `${JAN}-10`, done: `${JAN}-09` };
const plan = async (month: string) => { state.username = 'boss'; return (await (await PLAN(new NextRequest(`http://localhost/api/it/plan?year=${YEAR}&month=${month}`))).json()) as { rows: { kpi: { no: number }; result: Result }[]; closed: Rec | null }; };
const xmlOf = (docx: Uint8Array) => strFromU8(unzipSync(docx)['word/document.xml']);
const wordsOf = (docx: Uint8Array) => xmlOf(docx).replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '');

async function january() {
  await ok('tech', enter(1, task(`${JAN}-06`)), CHANGE);
  await ok('tech', enter(2, follow, MAIL), CHANGE);
  return text(await ok('tech', { action: 'make', period: JAN, work: 'New cables in the hall\n- Second line', summary: 'A calm month.' }));
}
const text = (body: Rec) => String(body.id);
const send = (report: string, more: Rec = {}) => ({ action: 'send', id: report, approver: 'head', approverTitle: 'رئيس القسم', ...more });

beforeEach(async () => {
  state.db = new (await initSqlJs()).Database();
  state.alerts.length = 0;
  ensureProjectSchema(state.db); ensureITSchema(state.db);
  state.db.run('CREATE TABLE IF NOT EXISTS admin_audit_logs (id TEXT PRIMARY KEY, action TEXT, actor TEXT, module TEXT, target TEXT, details TEXT, ip TEXT, date TEXT)');
  await ok('boss', { action: 'import', year: YEAR, lines }, CHANGE);
});

describe('periods', () => {
  it('knows the months of a period and which ones have ended', () => {
    expect(monthsOf('2027-Q2')).toEqual(['2027-04', '2027-05', '2027-06']);
    expect(monthsOf('2027-H2')).toHaveLength(6);
    expect(monthsOf('2027')).toHaveLength(12);
    expect(endedPeriods(2027, '2027-04-01')).toEqual(['2027-03', '2027-Q1', '2027-02', '2027-01']);
    expect(endedPeriods(2027, '2027-01-31')).toEqual([]);
    expect(periodName('2027-Q1', true)).toBe('الربع الأول 2027');
  });
});

describe('the Word writer', () => {
  it('keeps numbers and references readable inside Arabic', () => {
    expect(pieces('من 01/02/2027 إلى IT-OP-2027-01.')).toEqual([{ text: 'من ', rtl: true }, { text: '01/02/2027', rtl: false }, { text: ' إلى ', rtl: true }, { text: 'IT-OP-2027-01', rtl: false }, { text: '.', rtl: true }]);
  });
  it('writes safe XML', () => {
    const files = unzipSync(new WordFile({ title: 'A & B', top: 'T', foot: 'F' }).build([para('a <b> \u0001 & "c"'), bullet('x'), table(['h'], [['1']], [1])]));
    expect(strFromU8(files['word/document.xml'])).toContain('a &lt;b&gt;  &amp; &quot;c&quot;');
    expect(strFromU8(files['docProps/core.xml'])).toContain('A &amp; B');
  });
  it('reads a mail header', () => {
    expect(mailHead(Buffer.from('Subject: =?utf-8?Q?Backup_=E2=9C=93?=\r\n =?utf-8?Q?_done?=\r\nFrom: a@example.test\r\nDate: Fri, 01 Jan 2027 02:00:00 +0400\r\n\r\nSubject: no'))).toEqual({ subject: 'Backup ✓ done', from: 'a@example.test', date: '01/01/2027 02:00' });
  });
});

describe('from draft to approval', () => {
  it('makes a draft, sends it, approves it and keeps the Word file', async () => {
    const report = await january();
    expect((await list()).reports[0]).toMatchObject({ ref: `IT-OP-${JAN}`, status: 'Draft', version: 1, score: 1, due: 2, missing: [], unexplained: [] });
    await refused('tech', { action: 'make', period: JAN }, 409, /already has a report/);
    await refused('tech', { action: 'make', period: '2099-01' }, 400, /has ended/);
    await refused('tech', send(report), 403, /IT manager/);
    await refused('boss', send(report, { approver: 'boss' }), 403, /your own/);
    await refused('boss', send(report, { approver: 'clerk' }), 400, /who approves/);
    await ok('boss', send(report));
    expect(state.alerts.at(-1)).toMatchObject({ users: ['head'] });
    await refused('out', { action: 'approve', id: report }, 404, /not found/);
    await refused('boss', { action: 'approve', id: report }, 403, /Only Hana Head/);
    await ok('head', { action: 'approve', id: report });
    expect(state.alerts.at(-1)).toMatchObject({ users: ['boss'], title: 'IT plan report approved' });
    const response = await read('head', `docx=${report}`);
    expect(response.headers.get('content-disposition')).toContain(encodeURIComponent(`IT-OP-${JAN} v1.docx`));
    const said = wordsOf(new Uint8Array(await response.arrayBuffer()));
    for (const words of [`IT-OP-${JAN}`, 'معتمد إلكترونيًا', 'Hana Head', 'رئيس القسم', 'E01-001', 'order.pdf', 'نجح النسخ', 'New cables in the hall', 'Second line', '04/01/2025 01:30']) expect(said).toContain(words);
    expect(said).not.toContain('مسودة');
    await refused('head', { action: 'approve', id: report }, 409, /now "Approved"/);
    expect(queryAll(state.db!, 'it_audit_log').filter(row => row.entity === 'it_plan_report')).toHaveLength(3);
  });

  it('shows a report only to IT and to the person it was sent to', async () => {
    const report = await january();
    expect((await list('head')).reports).toEqual([]);
    expect((await read('head', `docx=${report}`)).status).toBe(403);
    await ok('boss', send(report));
    expect((await list('head'))).toMatchObject({ manager: false, free: [], approvers: [], reports: [{ id: report }] });
    expect((await list('out')).reports).toEqual([]);
    expect([planReportDoors(state.db!, 'head'), planReportDoors(state.db!, 'out')]).toEqual([['it-plan-reports'], []]);
    expect((await read('out', `evidence=${report}`)).status).toBe(403);
    expect(departmentApiDenial(PEOPLE.head, '/api/it/plan/reports')).toBeNull();
    expect(departmentApiDenial(PEOPLE.head, '/api/it/plan')).toMatch(/restricted/);
  });

  it('asks for the reason of a KPI below target and for missing results', async () => {
    await ok('tech', enter(1, task(`${JAN}-06`, `${JAN}-09`)), CHANGE);
    const report = text(await ok('tech', { action: 'make', period: JAN }));
    await refused('boss', send(report), 400, /reason and the action first for KPI 1/);
    await ok('tech', { action: 'reason', kpiId: id(1), month: JAN, reason: 'Late part', fix: 'Keep a spare', who: 'Tom', due: `${YEAR}-02-20` }, CHANGE);
    await refused('boss', send(report), 400, /KPI 2 has no result/);
    await ok('boss', send(report, { missingOk: 'Yes' }));
    const said = wordsOf(new Uint8Array(await (await read('boss', `docx=${report}`)).arrayBuffer()));
    for (const words of ['Late part', 'Keep a spare', '20/02/2025', 'مؤشرات لم يكتمل إدخال بياناتها', 'بانتظار الاعتماد']) expect(said).toContain(words);
  });

  it('returns a report with a note, and takes one back', async () => {
    const report = await january();
    await ok('boss', send(report));
    await refused('head', { action: 'return', id: report }, 400, /what must be changed/);
    await ok('head', { action: 'return', id: report, note: 'Add the invoice' });
    expect((await list()).reports[0]).toMatchObject({ status: 'Returned', note: 'Add the invoice' });
    await ok('tech', enter(1, task(`${JAN}-07`)), CHANGE);
    await ok('boss', send(report));
    await ok('boss', { action: 'withdraw', id: report });
    await refused('head', { action: 'approve', id: report }, 409, /now "Draft"/);
  });
});

describe('the lock', () => {
  it('refuses every change to a sent or approved month, and only that month', async () => {
    const report = await january();
    await ok('boss', send(report));
    const locked = /is waiting for approval, so 2025-01 is locked/;
    await refused('tech', enter(1, task(`${JAN}-07`)), 409, locked, CHANGE);
    const entry = queryAll(state.db!, 'it_plan_records').find(row => row.ref === 'E01-001')!;
    await refused('tech', { action: 'cancel', id: entry.id, reason: 'x' }, 409, locked, CHANGE);
    await refused('tech', { ...enter(1, task(`${YEAR}-02-07`)), id: entry.id }, 409, locked, CHANGE);
    expect(queryAll(state.db!, 'it_plan_records').filter(row => !row.voidedAt)).toHaveLength(2);
    await ok('tech', enter(1, task(`${YEAR}-02-07`), PDF, `${YEAR}-02`), CHANGE);
    // The quarterly count is not in the January report.
    await ok('tech', enter(3, { what: 'Store', date: `${JAN}-20`, all: '10', good: '10' }), CHANGE);
    await ok('head', { action: 'approve', id: report });
    await refused('tech', enter(2, { ...follow, what: 'Other' }), 409, /is approved, so 2025-01 is locked/, CHANGE);
  });

  it('keeps the approved figures when the plan or a register changes later', async () => {
    const report = await january();
    await ok('boss', send(report)); await ok('head', { action: 'approve', id: report });
    await ok('boss', { action: 'change', kpiId: id(1), month: JAN, target: 0.5, weight: 0.4, sub: 0.3, reason: 'New weights approved' }, CHANGE);
    expect((await list()).reports[0]).toMatchObject({ score: 1, status: 'Approved' });
    const { rows, closed } = await plan(JAN);
    expect(closed).toMatchObject({ ref: `IT-OP-${JAN}`, status: 'Approved' });
    expect(rows.find(row => row.kpi.no === 1)).toMatchObject({ kpi: { target: 0.9 } });
    expect((await plan(`${YEAR}-02`)).rows.find(row => row.kpi.no === 1)).toMatchObject({ kpi: { target: 0.5 } });
  });

  it('opens a correction as a new version and keeps the approved one', async () => {
    const first = await january();
    await ok('boss', send(first)); await ok('head', { action: 'approve', id: first });
    const before = Buffer.from(await (await read('boss', `docx=${first}`)).arrayBuffer());
    await refused('tech', { action: 'correct', id: first, reason: 'x' }, 403, /IT manager/);
    const second = text(await ok('boss', { action: 'correct', id: first, reason: 'One task was forgotten' }));
    await refused('boss', { action: 'correct', id: first, reason: 'x' }, 409, /already open/);
    await ok('tech', enter(1, task(`${JAN}-08`, `${JAN}-08`, 'Forgotten task')), CHANGE);
    await ok('boss', send(second));
    expect((await list()).reports.map(row => [row.version, row.status])).toEqual([[2, 'Waiting approval'], [1, 'Approved']]);
    await ok('head', { action: 'approve', id: second });
    expect((await list()).reports.map(row => [row.version, row.status])).toEqual([[2, 'Approved'], [1, 'Replaced']]);
    expect(Buffer.from(await (await read('boss', `docx=${first}`)).arrayBuffer()).equals(before)).toBe(true);
    const said = wordsOf(new Uint8Array(await (await read('boss', `docx=${second}`)).arrayBuffer()));
    expect(said).toContain('One task was forgotten'); expect(said).toContain('Forgotten task');
  });

  it('locks the month again when the correction is cancelled', async () => {
    const first = await january();
    await ok('boss', send(first)); await ok('head', { action: 'approve', id: first });
    const second = text(await ok('boss', { action: 'correct', id: first, reason: 'x' }));
    await ok('boss', { action: 'cancel', id: second, reason: 'Not needed' });
    await refused('tech', enter(1, task(`${JAN}-07`)), 409, /locked/, CHANGE);
    expect(queryAll(state.db!, 'it_plan_reports')).toHaveLength(2);
  });
});

describe('longer reports and evidence', () => {
  it('adds the months of a quarter from their reports', async () => {
    const report = await january();
    await ok('boss', send(report)); await ok('head', { action: 'approve', id: report });
    await ok('tech', enter(1, task(`${YEAR}-02-07`, `${YEAR}-02-09`), PDF, `${YEAR}-02`), CHANGE);
    await ok('tech', { action: 'reason', kpiId: id(1), month: `${YEAR}-02`, reason: 'Late part', fix: 'Keep a spare', who: 'Tom', due: `${YEAR}-03-20` }, CHANGE);
    await ok('tech', enter(3, { what: 'Store', date: `${JAN}-20`, all: '10', good: '10' }), CHANGE);
    const quarter = text(await ok('tech', { action: 'make', period: `${YEAR}-Q1` }));
    const card = (await list()).reports.find(row => row.id === quarter)!;
    // Work 1: one of two on time. Work 2: one of one. Work 3: all.
    expect(card).toMatchObject({ type: 'Quarterly', due: 3, counts: { 'Below target': 1, 'On target': 2 }, unexplained: [], missing: [] });
    const said = wordsOf(new Uint8Array(await (await read('boss', `docx=${quarter}`)).arrayBuffer()));
    expect(said).toContain('النتائج حسب الشهر'); expect(said).toContain(`التقارير الشهرية IT-OP-${JAN}`); expect(said).toContain('50%');
    expect(said).toContain('E01-002'); expect(said).not.toContain('E01-001');
  });

  it('draws proof pages once and packs the originals', async () => {
    const report = await january();
    const files = (await (await read('tech', `pages=${report}`)).json() as { files: { id: string; name: string }[] }).files;
    expect(files.map(file => file.name)).toEqual(['order.pdf']);
    await refused('tech', { action: 'pages', id: report, pages: [{ fileId: files[0].id, page: 1, width: 10, height: 10, data: 'data:image/jpeg;base64,AAAA' }] }, 400, /not valid/);
    await ok('tech', { action: 'pages', id: report, pages: [{ fileId: files[0].id, page: 1, width: 900, height: 1300, data: JPG }, { fileId: 'someone-else', page: 1, width: 9, height: 9, data: JPG }] });
    expect((await (await read('tech', `pages=${report}`)).json() as { files: unknown[] }).files).toEqual([]);
    expect(queryAll(state.db!, 'it_plan_pages')).toHaveLength(1);
    const zip = unzipSync(new Uint8Array(await (await read('boss', `evidence=${report}`)).arrayBuffer()));
    expect(Object.keys(zip).sort()).toEqual(['Contents.txt', `IT-OP-${JAN} v1.docx`, 'KPI 01/E01-001 - order.pdf', 'KPI 02/E02-001 - note.eml']);
    expect(unzipSync(zip[`IT-OP-${JAN} v1.docx`])['word/document.xml']).toBeTruthy();
    expect(Object.keys(unzipSync(zip[`IT-OP-${JAN} v1.docx`])).some(name => name.endsWith('.jpeg'))).toBe(true);
  });

  it('has a work log for every kind of work', async () => {
    const { default: source } = await import('node:fs').then(fs => ({ default: fs.readFileSync('src/lib/it-plan-report-doc.ts', 'utf8') }));
    for (const kind of Object.keys(KINDS)) expect(source).toMatch(new RegExp(`\\b${kind}: `));
  });
});

describe('service level and SWOT', () => {
  const item = (ref: string, ok = true): Case => ({ ref, title: ref, due: '2025-01-05', done: '2025-01-05', ok, state: '', source: 'ERP', proof: ref });
  it('judges the first answer and the solution of each ticket', () => {
    const tickets = [
      { id: 'T1', priority: 'High', responseDue: '2025-01-04 08:00', firstResponded: '2025-01-04T07:59:30.000Z' }, { id: 'T2', priority: 'Low', responseDue: '2025-01-04 08:00', firstResponded: '2025-01-04T08:01:00.000Z', rootCause: 'Part', resolutionNotes: 'Stock' }, { id: 'T3', priority: 'High', responseDue: '2025-01-04 08:00' },
    ];
    const sla = slaOf([item('T1'), item('T2', false), item('REQ-3'), item('REQ-4')], tickets, [{ requestNo: 'REQ-3', fulfilmentRef: 'T3' }], [{ priority: 'Low', responseHours: 24, resolutionHours: 120, businessHoursOnly: 1, active: 1 }, { priority: 'High', active: 0 }]);
    expect(sla.tickets.map(row => [row.ref, row.priority, row.response, row.ok])).toEqual([['T1', 'High', 'met', true], ['T2', 'Low', 'late', false], ['REQ-3', 'High', 'none', true]]);
    expect(sla.tickets[1]).toMatchObject({ cause: 'Part', fix: 'Stock' });
    expect(sla.policies).toEqual([{ priority: 'Low', response: 24, resolution: 120, business: true }]);
  });
  it('reads days and actions', () => {
    expect(['31/12/2027', '5/1/2027', '2027-12-31', '31/02/2027', 'soon'].map(dayOf)).toEqual(['2027-12-31', '2027-01-05', '2027-12-31', '', '']);
    expect(swotWords({ swotActions: 'Do it | Tom | 31/12/2027\n' }, []).actions).toEqual([{ action: 'Do it', who: 'Tom', due: '31/12/2027' }]);
    expect(swotOf([])).toEqual({ strengths: [], weaknesses: [] });
  });
  const words = { opportunities: 'Link the monitor', threats: 'One provider', swotActions: 'Second line | Tom | 31/03/2026' };
  it('needs a SWOT in a longer report and follows the results', async () => {
    await ok('tech', enter(1, task(`${JAN}-06`)), CHANGE);
    const quarter = text(await ok('tech', { action: 'make', period: `${YEAR}-Q1` }));
    const send3 = { ...send(quarter), missingOk: 'Yes' };
    await refused('boss', send3, 400, /Complete the SWOT first/);
    await refused('tech', { action: 'swot', id: quarter, ...words, swotActions: 'Second line, Tom' }, 400, /action \| who \| date/);
    const own = (await list()).reports[0].swot;
    expect(own.strengths).toEqual(['مؤشر 1: 100% (المؤشر 1)']);
    // The suggestion comes back unchanged from the form, so it is not stored.
    await ok('tech', { action: 'swot', id: quarter, ...words, strengths: own.strengths.join('\n'), weaknesses: 'My own weakness' });
    expect((await list()).reports[0].words).toMatchObject({ strengths: '', weaknesses: 'My own weakness', threats: 'One provider' });
    await ok('boss', send3);
    const said = wordsOf(new Uint8Array(await (await read('boss', `docx=${quarter}`)).arrayBuffer()));
    for (const part of ['التحليل الرباعي', 'مؤشر 1: 100%', 'My own weakness', 'Link the monitor', 'Second line', '31/03/2026']) expect(said).toContain(part);
  });
  it('shows a SWOT in a monthly report only when asked', async () => {
    const report = await january();
    const said = async () => wordsOf(new Uint8Array(await (await read('boss', `docx=${report}`)).arrayBuffer()));
    expect(await said()).not.toContain('التحليل الرباعي');
    await ok('tech', { action: 'swot', id: report, ...words, swot: 'Yes' });
    expect(await said()).toContain('التحليل الرباعي');
    await ok('tech', { action: 'swot', id: report, ...words, swot: 'No' });
    expect(await said()).not.toContain('التحليل الرباعي');
    await ok('boss', send(report));
    await refused('tech', { action: 'swot', id: report, ...words }, 409, /Waiting approval/);
  });
  it('has an icon for every kind of work and carries the font', async () => {
    const { existsSync } = await import('node:fs');
    expect(Object.keys(KINDS).filter(kind => !existsSync(`public/brand/report/${kind}.png`))).toEqual([]);
    const report = await january();
    const files = unzipSync(new Uint8Array(await (await read('boss', `docx=${report}`)).arrayBuffer()));
    expect(files['word/fonts/font1.odttf'].length).toBeGreaterThan(50000);
    expect(strFromU8(files['word/fontTable.xml'])).toContain('w:embedBold');
  });
});

describe('Arabic', () => {
  it('has the words of the reports page', async () => {
    const { planWordAr } = await import('@/i18n/it-plan-ar');
    const source = (await import('node:fs')).readFileSync('src/components/modules/it/PlanReportsV2.tsx', 'utf8');
    const words = [...source.matchAll(/(?:label|title|submit|note|listSub|purpose|flowNote|createLabel|legend): '([^']+)'/g)].map(match => match[1]);
    const known = ['No.', 'Type', 'Status', 'Year', 'IT', 'Reports', 'None', 'Period', 'Note'];
    expect(words.length).toBeGreaterThan(50);
    expect([...new Set(words)].filter(word => !known.includes(word) && !planWordAr(word, true))).toEqual([]);
  });
});
