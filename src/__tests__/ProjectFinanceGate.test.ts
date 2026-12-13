import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/projects/finance/route';
import { ensureEventsSchema, ensureProjectSchema, upsert } from '@/lib/db';
import { projectBudgetGate, projectFinanceSnapshot } from '@/lib/project-finance';
import { DEFAULT_WORKFLOW, applyAction, projectRolesForUser, type Actor } from '@/lib/project-workflow';
import type { Project } from '@/types';

const state = vi.hoisted(() => ({ db: null as Database | null, username: 'officer', role: 'Employee', dept: 'Finance' }));
vi.mock('@/lib/db', async load => ({
  ...await load<typeof import('@/lib/db')>(),
  getDb: async () => state.db,
  saveDb: vi.fn(),
}));
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({
    username: state.username,
    user: { username: state.username, name: state.username, role: state.role, dept: state.dept },
  });
  return { authenticate, authenticateCsrf: authenticate };
});
vi.mock('@/app/api/sync/store', () => ({ bumpDataStamp: vi.fn() }));
vi.mock('@/lib/audit-store', () => ({ writeAudit: vi.fn(async () => {}) }));

const path = 'http://localhost/api/projects/finance';
const db = () => state.db!;
const projectId = 'PRJ-1';

function actor(username: string, dept: string, role = 'Employee') {
  Object.assign(state, { username, dept, role });
}

async function command(action: string, values: Record<string, unknown> = {}, operationId = randomUUID()) {
  const response = await POST(new NextRequest(path, {
    method: 'POST', body: JSON.stringify({ projectId, action, operationId, ...values }),
  }));
  return { status: response.status, body: await response.json(), operationId };
}

async function read() {
  const response = await GET(new NextRequest(path + '?project=' + projectId));
  expect(response.status).toBe(200);
  return response.json();
}

/** Finance has proposed a AED 25,000 ceiling taken from the annual Projects bucket. */
async function propose(amount = '25000') {
  actor('officer', 'Finance');
  expect((await command('allocate', { budgetId: 'annual', amount })).status).toBe(200);
}
async function verify() {
  actor('fmanager', 'Finance', 'Manager');
  expect((await command('verify')).status).toBe(200);
}
async function release() {
  actor('ceo', 'Management', 'Manager');
  expect((await command('release')).status).toBe(200);
}

const gate = (requested = NaN) => projectBudgetGate(db(), projectId, requested);

beforeEach(async () => {
  const SQL = await initSqlJs();
  const database = state.db = new SQL.Database();
  actor('officer', 'Finance');
  database.run(`
    CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT, desc TEXT, dept TEXT, lead TEXT, startDate TEXT,
      endDate TEXT, status TEXT, priority TEXT, budget REAL, spent REAL, progress INTEGER, notes TEXT);
    CREATE TABLE project_tasks (id TEXT PRIMARY KEY, projectId TEXT, name TEXT, assignee TEXT, startDate TEXT,
      endDate TEXT, status TEXT, priority TEXT, progress INTEGER, notes TEXT);
    CREATE TABLE finance_budgets (id TEXT PRIMARY KEY, dept TEXT, fiscalYear TEXT, allocated REAL, spent REAL,
      remaining REAL, status TEXT);
    CREATE TABLE lpos (id TEXT PRIMARY KEY, lpoNo TEXT, desc TEXT, supplier TEXT, amount REAL, dept TEXT,
      reqBy TEXT, date TEXT, status TEXT, notes TEXT, paymentStatus TEXT, data TEXT);
    CREATE TABLE finance_purchase_postings (id TEXT PRIMARY KEY, requestId TEXT, budgetId TEXT, date TEXT,
      amount REAL, department TEXT, action TEXT, description TEXT, approvedBy TEXT, projectId TEXT,
      actualInvoiceId TEXT, actualInvoiceNo TEXT, actualAmount REAL, actualDate TEXT, actualBy TEXT);
    CREATE TABLE suppliers (id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE supplier_invoices (id TEXT PRIMARY KEY, supplierId TEXT, invoiceNo TEXT, reference TEXT,
      status TEXT, totalAmount REAL);
    INSERT INTO finance_budgets VALUES ('annual','Projects','2026',100000,0,100000,'Active');
    INSERT INTO suppliers VALUES ('stage','Stage Ltd');
    INSERT INTO lpos VALUES ('lo-1','LPO-1','Staging','Stage Ltd',5000,'Projects','officer','2026-03-01',
      'Issued','','Pending','{}');
    INSERT INTO lpos VALUES ('lo-2','LPO-2','Catering','Stage Ltd',3000,'Projects','officer','2026-03-02',
      'Issued','','Pending','{"linkedInvoiceId":"inv-1"}');
    INSERT INTO supplier_invoices VALUES ('inv-1','stage','INV-1','','Paid',3000);
  `);
  ensureEventsSchema(database);
  ensureProjectSchema(database);
  upsert(database, 'projects', {
    id: projectId, name: 'Resort rollout', dept: 'Projects', status: 'Approved', workflowStage: 'finance',
    estimatedBudget: 25000, approvedBudget: 25000, currency: 'AED', spent: 0,
  });
});
afterEach(() => state.db?.close());

describe('project budget gate', () => {
  it('reserves the Finance bucket the moment a ceiling is proposed', async () => {
    await propose();
    expect(projectFinanceSnapshot(db()).held('annual')).toBe(2500000);
    const data = await read();
    expect(data.allocation.status).toBe('Proposed');
    expect(data.totals).toMatchObject({ ceiling: 25000, committed: 0, available: 25000, released: false });
    expect(gate().blockers.join(' ')).toMatch(/awaits verification/i);
  });

  it('refuses a ceiling the Finance bucket cannot cover and a malformed amount', async () => {
    actor('officer', 'Finance');
    expect((await command('allocate', { budgetId: 'annual', amount: '200000' })).status).toBe(409);
    expect((await command('allocate', { budgetId: 'annual', amount: '0' })).status).toBe(400);
    expect((await command('allocate', { budgetId: 'missing', amount: '1000' })).status).toBe(400);
    expect(projectFinanceSnapshot(db()).allocations).toEqual([]);
  });

  it('keeps two proposed ceilings from spending the same bucket twice', async () => {
    await propose('60000');
    upsert(db(), 'projects', { id: 'PRJ-2', name: 'Second', dept: 'Projects', status: 'Approved', approvedBudget: 60000 });
    actor('officer', 'Finance');
    const second = await command('allocate', { projectId: 'PRJ-2', budgetId: 'annual', amount: '60000' });
    expect(second.status).toBe(409);
    expect(second.body.error).toMatch(/insufficient unallocated funds/i);
  });

  it('separates the Finance manager who verifies from the manager who releases', async () => {
    await propose();
    actor('officer', 'Finance');
    expect((await command('verify')).status).toBe(403);
    await verify();
    expect((await read()).allocation.status).toBe('Verified');
    expect(gate().blockers.join(' ')).toMatch(/awaits the Finance release/i);
    expect((await command('verify')).status).toBe(409);

    actor('fmanager', 'Finance', 'Manager');
    expect((await command('release')).status).toBe(403);
    await release();
    expect(gate()).toMatchObject({ released: true, ceiling: 25000, blockers: [] });
  });

  it('names a ceiling that is short of the approved project budget', async () => {
    await propose();
    await verify();
    await release();
    expect(gate(50000).blockers.join(' ')).toMatch(/below the approved project budget/i);
    expect(gate(50000).released).toBe(false);
  });

  it('returns a proposed ceiling for revision and blocks the start', async () => {
    await propose();
    actor('fmanager', 'Finance', 'Manager');
    expect((await command('return')).status).toBe(400);
    expect((await command('return', { reason: 'Breakdown missing VAT' })).status).toBe(200);
    const data = await read();
    expect(data.allocation.status).toBe('Returned');
    expect(data.history.at(-1)).toMatchObject({ status: 'Returned', reason: 'Breakdown missing VAT' });
    expect(gate().blockers.join(' ')).toMatch(/returned this budget for revision/i);
  });

  it('repeats an applied command instead of double-posting it', async () => {
    const first = await command('allocate', { budgetId: 'annual', amount: '25000' });
    expect(first.status).toBe(200);
    expect((await command('allocate', { budgetId: 'annual', amount: '25000' }, first.operationId)).body).toEqual({ ok: true });
    expect((await read()).history).toHaveLength(1);
    actor('fmanager', 'Finance', 'Manager');
    expect((await command('verify', {}, first.operationId)).status).toBe(409);
    expect((await command('verify')).status).toBe(200);
  });
});

describe('project workflow consumption of the money gate', () => {
  const financeActor: Actor = {
    name: 'fmanager', role: 'Manager', dept: 'Finance',
    roles: projectRolesForUser({ role: 'Manager', dept: 'Finance' }),
  };
  const project = () => ({
    id: projectId, name: 'Resort rollout', dept: 'Projects', status: 'Pending Approval', workflowStage: 'finance',
    estimatedBudget: 25000, currency: 'AED', submittedBy: 'officer', fundingSource: 'Dept OPEX',
    costType: 'Operating', budgetBreakdown: '[{"item":"Staging","amount":25000}]',
  }) as Partial<Project>;

  it('holds the Finance stage until the ceiling is released and clears once it is', async () => {
    await propose();
    const blocked = applyAction({ project: project(), action: 'Approve', actor: financeActor, config: DEFAULT_WORKFLOW, budgetGate: gate() });
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toMatch(/budget check incomplete/i);

    await verify();
    await release();
    const allowed = applyAction({ project: project(), action: 'Approve', actor: financeActor, config: DEFAULT_WORKFLOW, budgetGate: gate() });
    expect(allowed.ok).toBe(true);
    expect(allowed.toStage).toBe('final');
  });
});

describe('project LPO view', () => {
  it('links an LPO only after Finance releases the ceiling', async () => {
    await propose();
    actor('officer', 'Finance');
    expect((await command('linkLpo', { lpoKey: 'lpo-1' })).status).toBe(409);
    await verify();
    await release();
    expect((await command('linkLpo', { lpoKey: 'lpo-1' })).status).toBe(200);
    expect((await command('linkLpo', { lpoKey: 'lpo-1' })).body.error).toMatch(/already linked to a project/i);

    const data = await read();
    expect(data.lpos).toEqual([expect.objectContaining({ number: 'LPO-1', amount: 5000, committed: 5000, actual: 0 })]);
    expect(data.totals).toMatchObject({ committed: 5000, available: 20000 });
    expect(data.availableLpos.map((row: { number: string }) => row.number)).toEqual(['LPO-2']);
  });

  it('never lets a purchase counted against an event serve a project too', async () => {
    db().run('INSERT INTO event_finance_lpos VALUES (?, ?)', ['lpo-1', 'event-1']);
    await propose();
    await verify();
    await release();
    actor('officer', 'Finance');
    expect((await command('linkLpo', { lpoKey: 'lpo-1' })).body.error).toMatch(/already belongs to an event/i);
    expect((await read()).availableLpos.map((row: { number: string }) => row.number)).toEqual(['LPO-2']);
  });

  it('refuses an LPO larger than the available ceiling', async () => {
    await propose('4000');
    await verify();
    await release();
    actor('officer', 'Finance');
    expect((await command('linkLpo', { lpoKey: 'lpo-1' })).body.error).toMatch(/exceeds the available project budget/i);
  });

  it('unlinks only with a reason', async () => {
    await propose();
    await verify();
    await release();
    actor('officer', 'Finance');
    await command('linkLpo', { lpoKey: 'lpo-1' });
    expect((await command('unlinkLpo', { lpoKey: 'lpo-1' })).status).toBe(400);
    expect((await command('unlinkLpo', { lpoKey: 'lpo-2', reason: 'Wrong project' })).body.error)
      .toMatch(/not linked to the project/i);
    expect((await command('unlinkLpo', { lpoKey: 'lpo-1', reason: 'Wrong project' })).status).toBe(200);
    expect((await read()).totals.committed).toBe(0);
  });
});

describe('project financial closure', () => {
  it('refuses to close while a linked LPO is still unpaid', async () => {
    await propose();
    await verify();
    await release();
    actor('officer', 'Finance');
    await command('linkLpo', { lpoKey: 'lpo-1' });
    actor('fmanager', 'Finance', 'Manager');
    const closure = await command('close');
    expect(closure.status).toBe(409);
    expect(closure.body.error).toMatch(/no supplier invoice recorded/i);
  });

  it('closes a settled project and freezes every later money move', async () => {
    await propose();
    await verify();
    await release();
    actor('officer', 'Finance');
    await command('linkLpo', { lpoKey: 'lpo-2' });
    const settled = await read();
    expect(settled.totals).toMatchObject({ actual: 3000, committed: 0, available: 22000 });
    expect(settled.settlement.blockers).toEqual([]);

    actor('fmanager', 'Finance', 'Manager');
    expect((await command('close')).status).toBe(200);
    const closed = await read();
    expect(closed.allocation).toMatchObject({ settlementStatus: 'Closed', closedBy: 'fmanager' });
    expect(gate().blockers.join(' ')).toMatch(/financially closed/i);

    expect((await command('allocate', { budgetId: 'annual', amount: '30000' })).body.error).toMatch(/financially closed/i);
    expect((await command('linkLpo', { lpoKey: 'lpo-1' })).status).toBe(409);
  });
});
