import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/strategy/pages/route';
import { POST } from '@/app/api/strategy/[area]/route';
import { ensureDestinationSchema, ensureEventsSchema, ensureExplorationSchema, ensureMarketingSchema, ensureProjectSchema, ensureStrategySchema, ensureTrainingSchema, queryAll } from '@/lib/db';
import { saveRow, tableRows } from '@/lib/marketing-server';
import { dailyStrategy } from '@/lib/strategy-jobs';
import { strategyReport } from '@/lib/strategy-reports';
import { FINANCE, GM, measure, OWNER, periodOf, PILLARS, STRATEGY, WAITING, type Rec } from '@/lib/strategy-rules';
import { accountList } from '@/lib/asset-server';
import { saveStRecord, strategyDoors, strategyRows, stRecords } from '@/lib/strategy-server';
import { BRIDGE_TABLES, STRATEGY_READ_ONLY } from '@/lib/table-access';

const state = vi.hoisted(() => ({ db: null as Database | null, username: 'sho', bell: [] as { user: string; title: string; dedupeKey?: string }[] }));
const PEOPLE: Record<string, { name: string; role: string; dept: string; email?: string }> = {
  sho: { name: 'Shorouq Plan', role: 'Employee', dept: 'Strategy' }, bai: { name: 'Bainah Plan', role: 'Employee', dept: 'Strategy' },
  omar: { name: 'Omar Main', role: 'Manager', dept: 'Management' }, fin: { name: 'Fin Manager', role: 'Manager', dept: 'Finance' },
  ram: { name: 'Ramy Market', role: 'Manager', dept: 'Marketing' }, emp: { name: 'Emp Other', role: 'Employee', dept: 'IT' }, adm: { name: 'Ada Admin', role: 'Super Admin', dept: 'IT' },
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
const inDays = (n: number) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);
const year = today.slice(0, 4);
const png = JSON.stringify([{ name: 'a.png', data: 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a0000', 'hex').toString('base64') }]);

async function send(area: string, body: Body) {
  const response = await POST(new NextRequest('http://localhost/api/strategy/' + area, { method: 'POST', body: JSON.stringify({ operationId: randomUUID(), ...body }) }), { params: Promise.resolve({ area }) });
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
const read = (who: string, query = '') => { state.username = who; return GET(new NextRequest('http://localhost/api/strategy/pages' + query)); };
const load = async (who: string) => (await read(who)).json();
const get = (table: string, id: string) => tableRows(db(), table).find(row => row.id === id) as Rec;
const rec = (kind: string, id: string) => stRecords(db(), kind).find(row => row.id === id) as Rec;
const all = () => strategyRows(db(), today);

const goal = (more: Body = {}): Body => ({ action: 'create', title: 'Lead adventure tourism', level: 'Strategic', pillar: PILLARS[0], owner: 'Omar Main', startDate: `${year}-01-01`, endDate: `${Number(year) + 1}-12-31`, measures: 'Visitors and marks', ...more });
async function liveGoal(more: Body = {}) {
  const id = await ok('sho', 'goals', goal(more));
  await ok('bai', 'goals', { action: 'approve', id });
  await ok('omar', 'goals', { action: 'approve', id });
  return id;
}
const kpi = (goalId: string, more: Body = {}): Body => ({ action: 'create', name: 'Survey mark', kind: 'Outcome', unit: '%', source: 'Entered by owner', formula: 'Good answers over all answers', frequency: 'Monthly', measure: 'The newest reading counts', higher: true, goalId, owner: 'Ramy Market', target: 80, ...more });
async function liveKpi(goalId: string, more: Body = {}) {
  const id = await ok('sho', 'scorecard', kpi(goalId, more));
  await ok('bai', 'scorecard', { action: 'approve', id: stRecords(db(), 'target').find(row => row.kpiId === id)!.id });
  return id;
}
const plan = (goalId: string, more: Body = {}): Body => ({ action: 'create', name: 'Night trails', benefit: 'More evening visitors', goalId, lead: 'Ramy Market', benefitOwner: 'Omar Main', budget: 50000, startDate: today, endDate: inDays(90), ...more });
async function liveInitiative(goalId: string, more: Body = {}) {
  const id = await ok('sho', 'initiatives', plan(goalId, more));
  for (const who of ['bai', 'fin', 'omar']) await ok(who, 'initiatives', { action: 'approve', id });
  return id;
}

beforeEach(async () => {
  const SQL = await initSqlJs();
  state.db = new SQL.Database();
  state.bell = [];
  db().run(`CREATE TABLE admin_audit_logs (id TEXT PRIMARY KEY, action TEXT, actor TEXT, module TEXT, target TEXT, details TEXT, ip TEXT, date TEXT);
    CREATE TABLE erp_users (username TEXT PRIMARY KEY, name TEXT, email TEXT);
    CREATE TABLE employees (id TEXT PRIMARY KEY, name TEXT, dept TEXT, status TEXT, phone TEXT, email TEXT, role TEXT, designation TEXT, managerId TEXT);
    CREATE TABLE survey_responses (id TEXT PRIMARY KEY, rating REAL, submittedAt TEXT, date TEXT);
    CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT, status TEXT);
    INSERT INTO employees (id, name, dept, status) VALUES ('E1','Shorouq Plan','Strategy','Active'), ('E2','Ramy Market','Marketing','Active');`);
  for (const make of [ensureStrategySchema, ensureProjectSchema, ensureMarketingSchema, ensureEventsSchema, ensureDestinationSchema, ensureExplorationSchema, ensureTrainingSchema]) make(db());
});
afterEach(() => { state.db = null; });

describe('Arrows of the strategy map', () => {
  const pillar = (part: string) => PILLARS.find(name => name.includes(part))!;
  it('are drawn by the Strategy office between goals in force, upwards only', async () => {
    const money = await liveGoal({ title: 'Own income', pillar: pillar('Financial') });
    const work = await liveGoal({ title: 'Permits on time', pillar: pillar('Safety') });
    const draft = await ok('sho', 'goals', goal({ title: 'Later', pillar: pillar('Financial'), draft: true }));
    await refused('ram', 'goals', { action: 'arrows', id: work, helps: [money] }, 403, /Strategy office/);
    await refused('sho', 'goals', { action: 'arrows', id: work, helps: [draft] }, 400, /in force/);
    await refused('sho', 'goals', { action: 'arrows', id: money, helps: [work] }, 400, /row above/);
    await refused('sho', 'goals', { action: 'arrows', id: draft, helps: [money] }, 409, /in force/);
    await refused('sho', 'goals', { action: 'arrows', id: work, helps: 'x' }, 400, /list/);
    const before = queryAll(db(), 'admin_audit_logs').length;
    await ok('sho', 'goals', { action: 'arrows', id: work, helps: [money, money] });
    expect(get('strategy_goals', work)).toMatchObject({ helps: [money], status: 'Active' });
    expect(queryAll(db(), 'admin_audit_logs')).toHaveLength(before + 1);
    await ok('sho', 'goals', { action: 'arrows', id: work, helps: [] });
    expect(get('strategy_goals', work).helps).toEqual([]);
  });
});

describe('Goals', () => {
  it('pass the Strategy review and the General Manager before they are in force', async () => {
    const id = await ok('sho', 'goals', goal());
    expect(id).toBe('SG-01');
    expect(get('strategy_goals', id)).toMatchObject({ status: WAITING, waitingFor: STRATEGY, sentBy: 'sho' });
    await refused('sho', 'goals', { action: 'approve', id }, 403, /own|yourself|sent/i);
    await refused('ram', 'goals', { action: 'approve', id }, 403, /Strategy/);
    await ok('bai', 'goals', { action: 'approve', id });
    await refused('bai', 'goals', { action: 'approve', id }, 403, /General Manager/);
    await ok('omar', 'goals', { action: 'approve', id });
    expect(get('strategy_goals', id).status).toBe('Active');
    await refused('sho', 'goals', { action: 'delete', id }, 409, /Close it/);
  });
  it('need a link to the strategy, and keep it', async () => {
    await refused('sho', 'goals', goal({ level: 'Department' }), 400, /link to the strategy/);
    const top = await liveGoal();
    const under = await liveGoal({ level: 'Department', title: 'More visitors', owner: 'Ramy Market', parentId: top });
    expect(under).toBe('UG-01');
    await refused('sho', 'goals', { action: 'close', id: top, reason: 'x' }, 409, /serve this one/);
    await refused('sho', 'goals', { action: 'achieve', id: top, reason: 'x' }, 409, /Nothing measures/);
  });
  it('keep the approved plan while a change waits', async () => {
    const id = await liveGoal();
    await ok('sho', 'goals', { ...goal({ title: 'Lead in the region', endDate: `${Number(year) + 2}-12-31` }), action: 'update', id });
    expect(get('strategy_goals', id)).toMatchObject({ title: 'Lead in the region', status: 'Active', endDate: `${Number(year) + 1}-12-31` });
    await ok('bai', 'goals', { action: 'approve', id });
    await ok('omar', 'goals', { action: 'approve', id });
    expect(get('strategy_goals', id).endDate).toBe(`${Number(year) + 2}-12-31`);
  });
  it('are written only by the office, once per press of the button', async () => {
    await refused('ram', 'goals', goal(), 403, /Strategy office/);
    const body = { ...goal(), operationId: randomUUID() };
    await ok('sho', 'goals', body);
    await ok('sho', 'goals', body);
    expect(all().goals).toHaveLength(1);
    expect(queryAll(db(), 'admin_audit_logs')).toHaveLength(1);
    expect(queryAll(db(), 'strategy_audit_log')).toHaveLength(1);
  });
});

describe('KPIs', () => {
  it('get a target only after somebody else approves it, and the old one counts meanwhile', async () => {
    const top = await liveGoal();
    const id = await ok('sho', 'scorecard', kpi(top));
    const ask = stRecords(db(), 'target')[0].id;
    expect(get('strategy_kpis', id).targetValue).toBe(0);
    await refused('sho', 'scorecard', { action: 'approve', id: ask }, 403, /own|yourself|sent/i);
    await ok('bai', 'scorecard', { action: 'approve', id: ask });
    expect(get('strategy_kpis', id).targetValue).toBe(80);
    await refused('sho', 'scorecard', { action: 'target', id, target: 60 }, 400, /reason/);
    await ok('sho', 'scorecard', { action: 'target', id, target: 60, reason: 'New survey' });
    expect(get('strategy_kpis', id).targetValue).toBe(80);
  });
  it('take a figure from the owner with proof, reviewed by another person', async () => {
    const top = await liveGoal();
    const id = await liveKpi(top);
    const period = periodOf(today, 'Monthly');
    const figure = { action: 'submit', sourceId: id, period, value: 40, note: 'Rain closed two sites' };
    await refused('ram', 'updates', figure, 400, /evidence/);
    await refused('emp', 'updates', { ...figure, files: png }, 403, /owner/);
    await ok('ram', 'updates', { ...figure, files: png });
    expect(get('strategy_kpis', id).lastReading).toBeFalsy();
    const update = `${id}:${period}`;
    await refused('ram', 'updates', { action: 'approve', id: update }, 403, /Strategy/);
    await refused('sho', 'updates', { action: 'return', id: update }, 400, /reason/);
    await ok('sho', 'updates', { action: 'approve', id: update });
    expect(get('strategy_kpis', id)).toMatchObject({ currentValue: 40, achievementPct: 50 });
    expect(measure(all(), today).progress.get(top)).toBe(50);
    expect(state.bell.some(item => item.user === 'ram' && item.title === 'Corrective action needed')).toBe(true);
    await refused('ram', 'updates', { ...figure, files: png }, 409, /already approved/);
  });
  it('fill themselves from ERP records and are then never typed', async () => {
    const top = await liveGoal();
    db().run('INSERT INTO survey_responses VALUES (?,?,?,?), (?,?,?,?)', ['S1', 5, today, today, 'S2', 4, today, today]);
    const id = await liveKpi(top, { name: 'Visitor satisfaction', source: 'Automatic from ERP', autoSource: 'Visitor satisfaction', target: 4 });
    expect(get('strategy_kpis', id)).toMatchObject({ currentValue: 4.5, unit: 'Score' });
    await refused('ram', 'updates', { action: 'submit', sourceId: id, period: periodOf(today, 'Monthly'), value: 5, note: 'x', files: png }, 409, /fills itself/);
  });
});

describe('Initiatives', () => {
  it('with money also pass Finance, then make one project', async () => {
    const top = await liveGoal();
    const id = await ok('sho', 'initiatives', plan(top));
    expect(get('strategy_initiatives', id).chain).toEqual([STRATEGY, FINANCE, GM]);
    await ok('bai', 'initiatives', { action: 'approve', id });
    await refused('omar', 'initiatives', { action: 'approve', id }, 403, /Finance/);
    await ok('fin', 'initiatives', { action: 'approve', id });
    await ok('omar', 'initiatives', { action: 'approve', id });
    await ok('sho', 'initiatives', { action: 'project', id, department: 'Marketing' });
    const item = get('strategy_initiatives', id);
    const project: Rec = queryAll(db(), 'projects').find(row => row.id === item.projectId)!;
    expect([project.name, project.status, project.pm]).toEqual(['Night trails', 'Draft', 'Ramy Market']);
    expect(item.status).toBe('In progress');
    await refused('sho', 'initiatives', { action: 'project', id, department: 'Marketing' }, 409, /already has project/);
  });
  it('without money skip Finance, and finish only at 100%', async () => {
    const top = await liveGoal();
    const id = await ok('sho', 'initiatives', plan(top, { budget: 0 }));
    expect(get('strategy_initiatives', id).chain).toEqual([STRATEGY, GM]);
    for (const who of ['bai', 'omar']) await ok(who, 'initiatives', { action: 'approve', id });
    await ok('ram', 'initiatives', { action: 'start', id });
    await refused('ram', 'initiatives', { action: 'complete', id }, 409, /100%/);
    const period = periodOf(today, 'Monthly');
    await ok('ram', 'updates', { action: 'submit', sourceId: id, period, value: 100, note: 'Opened', files: png });
    await ok('sho', 'updates', { action: 'approve', id: `${id}:${period}` });
    expect(get('strategy_initiatives', id)).toMatchObject({ status: 'Completed', progress: 100 });
    await ok('omar', 'initiatives', { action: 'benefit', id, note: 'Evening visits up', state: 'On track', amount: 1000 });
  });
});

describe('Risks and actions', () => {
  it('score, treat, escalate to the General Manager and close when the work is done', async () => {
    const top = await liveGoal();
    const id = await ok('sho', 'risks', { action: 'create', name: 'Heat season', mitigation: 'Evening hours', goalId: top, likelihood: 4, impact: 3, owner: 'Ramy Market', reviewDate: inDays(30) });
    expect(get('risks', id)).toMatchObject({ level: 'High', probability: 4, impact: 3 });
    const act = await ok('ram', 'risks', { action: 'add-action', fromType: 'risk', fromId: id, actionTitle: 'Move the hours', actionOwner: 'Emp Other', actionDue: inDays(5) });
    expect(rec('action', act)).toMatchObject({ goalId: top, status: 'Open' });
    await refused('sho', 'risks', { action: 'close', id, reason: 'x' }, 409, /still open/);
    await ok('ram', 'risks', { action: 'escalate', id, reason: 'Needs money' });
    await refused('sho', 'risks', { action: 'answer', id, reason: 'x' }, 403, /General Manager/);
    await ok('omar', 'risks', { action: 'answer', id, reason: 'Approved' });
    await refused('ram', 'risks', { action: 'close', id: act, reason: 'x' }, 403, /owner/);
    await ok('emp', 'risks', { action: 'close', id: act, reason: 'Hours moved' });
    await ok('sho', 'risks', { action: 'close', id, reason: 'Season over' });
  });
});

describe('Excellence, processes and reviews', () => {
  it('need proof before a score is sent, and a gap keeps its open action', async () => {
    const id = all().criteria[0].key as string;
    await ok('sho', 'excellence', { action: 'lead', id, lead: 'Ramy Market' });
    await ok('ram', 'excellence', { action: 'score', id, score: 60, gaps: 'No survey yet' });
    await refused('ram', 'excellence', { action: 'send', id }, 409, /evidence/i);
    await ok('ram', 'excellence', { action: 'evidence', criterion: id, title: 'Plan', shows: 'We plan', files: png });
    await ok('ram', 'excellence', { action: 'action', id, gapId: 'No survey yet', actionTitle: 'Start a survey', actionOwner: 'Emp Other', actionDue: inDays(9) });
    await refused('ram', 'excellence', { action: 'score', id, score: 70, gaps: '' }, 409, /open action/);
    await ok('ram', 'excellence', { action: 'send', id });
    await ok('sho', 'excellence', { action: 'approve', id });
    expect(all().criteria.find(row => row.key === id)!.status).toBe('Done');
  });
  it('have a process checked by its owner, then the office', async () => {
    const id = await ok('sho', 'processes', { action: 'create', name: 'Permit renewal', kind: 'Service', department: 'Services', owner: 'Ramy Market', steps: 'Apply\nCheck\nIssue', targetTime: 2, unit: 'days' });
    expect(get('biz_processes', id).waitingFor).toBe(OWNER);
    await refused('bai', 'processes', { action: 'approve', id }, 403, /owner/);
    await ok('ram', 'processes', { action: 'approve', id });
    await ok('bai', 'processes', { action: 'approve', id });
    expect(get('biz_processes', id).status).toBe('Documented');
    await ok('ram', 'processes', { action: 'time', id, nowTime: 4 });
    expect(get('biz_processes', id).slaCompliance).toBe(50);
  });
  it('freeze the pack, turn a decision into an action and have the chair sign the minutes', async () => {
    await liveGoal();
    const id = await ok('sho', 'reviews', { action: 'create', title: 'Q4 review', kind: 'Quarterly', date: today, chair: 'Omar Main' });
    await ok('sho', 'reviews', { action: 'pack', id });
    expect((rec('review', id).pack as Rec).goals).toHaveLength(1);
    await refused('sho', 'reviews', { action: 'minutes', id, minutes: 'x' }, 409, /decided first/);
    await ok('sho', 'reviews', { action: 'decision', id, text: 'Open at night', withAction: true, actionTitle: 'Open at night', actionOwner: 'Ramy Market', actionDue: inDays(10) });
    expect(all().actions).toHaveLength(1);
    await ok('sho', 'reviews', { action: 'minutes', id, minutes: 'We met.' });
    await refused('bai', 'reviews', { action: 'approve', id }, 403, /chair/);
    await ok('omar', 'reviews', { action: 'approve', id });
    await refused('sho', 'reviews', { action: 'decision', id, text: 'Late one' }, 409, /no longer change/);
  });
});

describe('Who sees what', () => {
  it('gives an owner only their own rows and files, and nobody else anything', async () => {
    const top = await liveGoal();
    const mine = await liveKpi(top);
    await liveKpi(top, { name: 'Secret figure', owner: 'Omar Main' });
    await ok('ram', 'updates', { action: 'submit', sourceId: mine, period: periodOf(today, 'Monthly'), value: 70, note: 'ok', files: png });
    const own = await load('ram');
    expect([own.staff, own.kpis.length, own.goals.length, own.old, own.projects]).toEqual([false, 1, 0, [], []]);
    expect(JSON.stringify(own)).not.toContain('Secret figure');
    const file = String(queryAll(db(), 'strategy_files')[0].id);
    expect((await read('ram', '?file=' + file)).status).toBe(200);
    expect((await read('emp')).status).toBe(403);
    expect((await read('emp', '?file=' + file)).status).toBe(403);
    expect((await load('sho')).kpis).toHaveLength(2);
    await refused('emp', 'notes', { action: 'comment', recordId: mine, text: 'x' }, 404, /not found/);
  });
  it('opens only the pages that hold something of theirs', async () => {
    const door = (who: string) => strategyDoors(db(), { username: who, ...PEOPLE[who] });
    expect(door('ram')).toEqual([]);
    const top = await liveGoal();
    await liveKpi(top);
    expect(door('ram')).toEqual(['strategy-kpis-enter-readings']);
    await liveInitiative(top);
    expect(door('ram')).toEqual(['strategy-initiatives', 'strategy-kpis-enter-readings']);
    expect(door('fin')).toEqual(['strategy-initiatives']);
    expect(door('emp')).toEqual([]);
    expect(door('sho')).toEqual([]);
  });
  it('closes the generic data route to these registers', () => {
    for (const table of ['strategy_goals', 'strategy_initiatives', 'strategy_kpis', 'risks', 'biz_processes']) expect(STRATEGY_READ_ONLY).toContain(table);
    for (const table of ['strategy_records', 'strategy_files', 'strategy_audit_log']) expect(BRIDGE_TABLES).not.toContain(table);
  });
});

describe('The daily job', () => {
  it('reminds an owner once for each stage and prepares the pack a week before', async () => {
    const top = await liveGoal();
    const id = await liveKpi(top);
    db().run('UPDATE strategy_kpis SET data = json_set(coalesce(data, ?), ?, ?) WHERE id = ?', ['{}', '$.targetSince', inDays(-70), id]);
    saveStRecord(db(), 'review', 'R1', { title: 'Q', date: inDays(6), chair: 'Omar Main', status: 'Planned', decisions: [] }, today);
    const accounts = await accountList();
    const now = new Date().toISOString();
    const first = dailyStrategy(db(), accounts, today, now);
    expect(first.alerts.filter(item => item.title === 'Figures are late' && item.users.includes('ram'))).toHaveLength(1);
    expect(rec('review', 'R1').status).toBe('Pack ready');
    const again = dailyStrategy(db(), accounts, today, now);
    expect(again.alerts.filter(item => /Figures|pack/.test(item.title))).toEqual([]);
  });
});

describe('Reports and old records', () => {
  it('lists every report without sample numbers for an empty register', async () => {
    const data = await load('sho');
    for (const name of ['Balanced scorecard', 'Board pack', 'Initiatives and benefits', 'Alignment report', 'Excellence readiness', 'Strategy audit trail']) {
      const table = strategyReport(name, data);
      expect(table.headers.length, name).toBeGreaterThan(3);
      for (const line of table.rows) expect(line.length, name).toBe(table.headers.length);
    }
  });
  it('brings an old line in once, and keeps planner lines with their owner', async () => {
    const rows = [{ register: 'Goals', title: 'Old goal', details: 'x' }, { register: 'My planner', title: 'Call Ali', details: '' }];
    await ok('sho', 'import', { action: 'import', rows });
    await ok('sho', 'import', { action: 'import', rows });
    expect((await load('sho')).old).toHaveLength(2);
    expect((await load('bai')).old.map((row: Rec) => row.title)).toEqual(['Old goal']);
  });
});
