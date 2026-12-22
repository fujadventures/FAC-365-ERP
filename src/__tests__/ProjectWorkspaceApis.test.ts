import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import initSqlJs, { type Database } from 'sql.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureProjectSchema, queryAll, queryById } from '@/lib/db';
import { projectSidebarSection } from '@/data/project-navigation';

const state = vi.hoisted(() => ({ db: null as Database | null, username: 'pm1', role: 'Employee', dept: 'Projects' }));
vi.mock('@/lib/db', async original => ({ ...await original<typeof import('@/lib/db')>(), getDb: async () => state.db, saveDb: async () => undefined }));
vi.mock('@/lib/auth', () => {
  const auth = async () => ({ username: state.username, user: { username: state.username, name: state.username, role: state.role, dept: state.dept } });
  return { authenticate: auth, authenticateCsrf: auth };
});
vi.mock('@/app/api/sync/store', () => ({ bumpDataStamp: vi.fn() }));

import { POST as register } from '@/app/api/projects/register/route';
import { GET as readDeliverables, POST as deliverables } from '@/app/api/projects/deliverables/route';
import { POST as costs } from '@/app/api/projects/costs/route';
import { POST as changes } from '@/app/api/projects/change-request/route';
import { POST as reports } from '@/app/api/projects/reports/route';

type Handler = typeof register;
const db = () => state.db!;
const as = (username: string, role = 'Employee') => Object.assign(state, { username, role });
async function send(handler: Handler, body: Record<string, unknown>) {
  const response = await handler(new NextRequest('http://localhost/api/projects/x', { method: 'POST', body: JSON.stringify({ operationId: randomUUID(), ...body }) }));
  return { status: response.status, body: await response.json() };
}

beforeEach(async () => {
  const SQL = await initSqlJs();
  state.db = new SQL.Database();
  db().run(`CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT, desc TEXT, dept TEXT, lead TEXT, startDate TEXT,
    endDate TEXT, status TEXT, priority TEXT, budget REAL, spent REAL, progress INTEGER, notes TEXT);`);
  db().run('CREATE TABLE admin_audit_logs (id TEXT PRIMARY KEY, action TEXT, actor TEXT, module TEXT, target TEXT, details TEXT, ip TEXT, date TEXT);');
  ensureProjectSchema(db());
  db().run("INSERT INTO projects (id, name, dept, pm, status, workflowStage) VALUES ('PRJ-1', 'Jetty', 'Projects', 'pm1', 'In Progress', 'in-progress')");
  as('pm1');
});

describe('/api/projects/register', () => {
  const brief = { action: 'create', name: 'Trail signs', category: 'Facilities', dept: 'Projects', startDate: '2027-01-01', endDate: '2027-06-30', budget: 50000 };

  it('starts a project as a draft with no approved budget', async () => {
    const { status, body } = await send(register, brief);
    expect(status).toBe(200);
    const project = queryById(db(), 'projects', String(body.id))!;
    expect(project).toMatchObject({ status: 'Draft', workflowStage: 'draft', pm: 'pm1', estimatedBudget: 50000 });
    expect(project.approvedBudget ?? null).toBeNull();
    expect(queryAll(db(), 'admin_audit_logs')).toHaveLength(1);
    expect(queryAll(db(), 'project_activity')).toHaveLength(1);
  });

  it('refuses wrong dates, IT projects and strangers', async () => {
    expect((await send(register, { ...brief, endDate: '2026-01-01' })).status).toBe(400);
    expect((await send(register, { ...brief, dept: 'IT' })).status).toBe(400);
    as('emp2');
    expect((await send(register, { action: 'update', id: 'PRJ-1', name: 'Mine now' })).status).toBe(403);
  });

  it('freezes dates and money after submission, but not the name', async () => {
    const { body } = await send(register, brief);
    db().run("UPDATE projects SET workflowStage = 'finance' WHERE id = ?", [String(body.id)]);
    expect((await send(register, { action: 'update', id: body.id, budget: 90000 })).status).toBe(409);
    expect((await send(register, { action: 'update', id: body.id, dept: 'Marketing' })).status).toBe(409);
    expect((await send(register, { action: 'update', id: body.id, name: 'Trail signage' })).status).toBe(200);
    expect(queryById(db(), 'projects', String(body.id))).toMatchObject({ name: 'Trail signage', estimatedBudget: 50000 });
  });
});

describe('/api/projects/deliverables', () => {
  it('moves from progress to review to accepted, never by its owner', async () => {
    db().run("INSERT INTO project_milestones (id, projectId, name) VALUES ('MS-1', 'PRJ-1', 'Design')");
    const add = { action: 'create', projectId: 'PRJ-1', title: 'Survey', milestoneId: 'MS-1', owner: 'emp1', due: '2027-01-15', criteria: 'Signed' };
    expect((await send(deliverables, { ...add, milestoneId: 'MS-9' })).status).toBe(400);
    const id = (await send(deliverables, add)).body.id;
    as('emp1');
    expect((await send(deliverables, { action: 'review', id })).status).toBe(409);
    expect((await send(deliverables, { action: 'progress', id, progress: 60 })).status).toBe(200);
    expect((await send(deliverables, { action: 'review', id })).status).toBe(200);
    expect((await send(deliverables, { action: 'accept', id })).status).toBe(403);
    as('pm1');
    expect((await send(deliverables, { action: 'accept', id })).status).toBe(200);
    const list = await (await readDeliverables(new NextRequest('http://localhost/api/projects/deliverables'))).json();
    expect(list.deliverables).toMatchObject([{ id, status: 'Accepted', progress: 100 }]);
  });
});

describe('/api/projects/costs', () => {
  it('keeps invoices within the LPO and holds retention until it is released', async () => {
    const id = (await send(costs, { action: 'create', projectId: 'PRJ-1', description: 'Piling', category: 'Contractor', budget: 100000, retentionPct: 10, vatPct: 5 })).body.id;
    expect((await send(costs, { action: 'invoice', id, invoiceRef: 'INV-1', amount: 10 })).status).toBe(409);
    expect((await send(costs, { action: 'lpo', id, poRef: 'LPO-1', amount: 80000, supplier: 'Al Sahel' })).status).toBe(200);
    expect((await send(costs, { action: 'invoice', id, invoiceRef: 'INV-1', amount: 90000 })).status).toBeGreaterThanOrEqual(400);
    expect((await send(costs, { action: 'invoice', id, invoiceRef: 'INV-1', amount: 80000 })).status).toBe(200);
    as('emp2');
    expect((await send(costs, { action: 'release', id })).status).toBe(403);
    as('pm1');
    expect((await send(costs, { action: 'release', id })).status).toBe(200);
  });
});

describe('Projects menu', () => {
  it('lights the page a view belongs to', () => {
    expect(['', 'dashboard', 'board', 'mytasks', 'calendar', 'workflow', 'workspace', 'unknown'].map(projectSidebarSection))
      .toEqual(['dashboard', 'dashboard', 'tasks', 'tasks', 'gantt', 'settings', 'workspace', 'projects']);
  });
});

describe('/api/projects/change-request', () => {
  it('refuses to approve a cut larger than the budget that is left', async () => {
    db().run("UPDATE projects SET budget = 100000, approvedBudget = 100000, baselineLocked = 'true' WHERE id = 'PRJ-1'");
    const cut = { action: 'create', projectId: 'PRJ-1', type: 'Budget', title: 'Cut', costImpact: -60000, timeImpact: 0 };
    const first = await send(changes, cut);
    const second = await send(changes, cut);
    as('boss', 'Manager');
    expect((await send(changes, { action: 'decide', id: first.body.id, decision: 'Approved' })).status).toBe(200);
    expect((await send(changes, { action: 'decide', id: second.body.id, decision: 'Approved' })).status).toBe(409);
    expect(queryById(db(), 'project_change_requests', String(second.body.id))!.status).toBe('Pending');
    expect(Number(queryById(db(), 'projects', 'PRJ-1')!.approvedBudget)).toBe(40000);
  });
});

describe('/api/projects/reports', () => {
  it('never gives a new report the id of a deleted one', async () => {
    const report = { action: 'create', name: 'Mine', source: 'Closeout' };
    const first = await send(reports, report);
    expect((await send(reports, { action: 'delete', id: first.body.id })).status).toBe(200);
    expect((await send(reports, report)).body.id).not.toBe(first.body.id);
  });
});
