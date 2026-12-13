// @vitest-environment node
import initSqlJs from 'sql.js';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/projects/workspace/route';
import { GET as budgetGet, POST as budgetPost } from '@/app/api/projects/budget/route';
import { POST as reviewPost } from '@/app/api/projects/review/route';
import { POST as legacyWrite } from '@/app/api/data/route';
import { queryById, ensureProjectSchema } from '@/lib/db';

const state = vi.hoisted(() => ({
  db: null as InstanceType<Awaited<ReturnType<typeof initSqlJs>>['Database']> | null,
  user: { username: '', name: '', dept: '', role: '' },
}));
vi.mock('@/lib/auth', () => ({
  authenticate: async () => ({ user: state.user, username: state.user.username }),
  authenticateCsrf: async () => ({ user: state.user, username: state.user.username }),
}));
vi.mock('@/lib/user-auth', () => ({
  listResolvedUsernames: async () => ['worker'],
  resolveSystemUser: async () => ({ username: 'worker', name: 'Worker', email: 'worker@example.com', status: 'Active' }),
}));
vi.mock('@/lib/db', async original => ({
  ...await original<typeof import('@/lib/db')>(), getDb: async () => state.db, saveDb: vi.fn(),
}));
vi.mock('@/lib/settings-store', () => ({ getSettings: async () => ({}) }));
vi.mock('@/lib/audit-store', () => ({ writeAudit: vi.fn() }));

let SQL: Awaited<ReturnType<typeof initSqlJs>>;
const workspace = 'http://localhost/api/projects/workspace';
const budget = 'http://localhost/api/projects/budget';
const submit = (url: string, body: object) => new NextRequest(url, { method: 'POST', body: JSON.stringify(body) });
const task = (id: string, action: string, extra = {}) => POST(submit(workspace, { kind: 'task', id, action, ...extra }));
const staff = { username: 'worker', name: 'Worker', dept: 'IT', role: 'Employee' };
const manager = { username: 'manager', name: 'Manager', dept: 'Projects', role: 'Manager' };

beforeAll(async () => { SQL = await initSqlJs(); });
beforeEach(() => {
  state.user = staff;
  state.db?.close();
  state.db = new SQL.Database();
  state.db.run(`
    CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT, dept TEXT, team TEXT, pm TEXT, status TEXT, workflowStage TEXT, currency TEXT, budgetBaseline REAL);
    CREATE TABLE project_tasks (id TEXT PRIMARY KEY, projectId TEXT, title TEXT, assignee TEXT, status TEXT, progress INTEGER, actualHrs REAL, dependencies TEXT,
      task TEXT, description TEXT, assigneeUsername TEXT, assigneeEmployeeId TEXT, assignmentVersion INTEGER DEFAULT 0, isDeleted INTEGER DEFAULT 0);
    CREATE TABLE employees (id TEXT PRIMARY KEY, name TEXT, email TEXT, status TEXT);
    INSERT INTO employees VALUES ('e1','Worker','worker@example.com','Active');
    CREATE TABLE project_workspace_records (id TEXT PRIMARY KEY, kind TEXT, recordId TEXT, projectId TEXT, data TEXT, version INTEGER);
    CREATE TABLE project_workspace_files (id TEXT PRIMARY KEY, projectId TEXT, name TEXT, type TEXT, size INTEGER, uploadedBy TEXT, uploadedAt TEXT, content BLOB);
    CREATE TABLE project_activity (id TEXT PRIMARY KEY, projectId TEXT, user TEXT, action TEXT, details TEXT, date TEXT);
    CREATE TABLE finance_purchase_postings (id TEXT PRIMARY KEY, requestId TEXT, budgetId TEXT, description TEXT, date TEXT, action TEXT, amount REAL,
      actualInvoiceId TEXT, actualInvoiceNo TEXT, actualDate TEXT, actualAmount REAL, projectId TEXT, projectLinkedBy TEXT, projectLinkedAt TEXT);
    CREATE TABLE supplier_invoices (id TEXT PRIMARY KEY, status TEXT);
    INSERT INTO projects VALUES ('p1','Project One','Projects','["Worker"]','Manager','In Progress','in-progress','AED',2000),
      ('p2','Other Project','Projects','[]','Other','In Progress','in-progress','AED',3000);
    INSERT INTO project_tasks (id, projectId, title, assignee, status, progress, actualHrs, dependencies) VALUES ('t1','p1','Survey','Worker','Assigned',0,0,'[]'),
      ('t2','p1','Install','Worker','Assigned',0,0,'[{"taskId":"t1","type":"FS"}]'),
      ('t3','p2','Private','Other','Assigned',0,0,'[]');
    INSERT INTO finance_purchase_postings (id, requestId, action, amount, description) VALUES ('post1','PR1','Commitment',500,'Supplier order');
  `);
  ensureProjectSchema(state.db);
});

it('shares assigned tasks, blocks dependent work, and records review and time on the server', async () => {
  const mine = await (await GET(new NextRequest(workspace + '?mine=1'))).json();
  expect(mine.tasks.map((item: { id: string }) => item.id).sort()).toEqual(['t1', 't2']);
  expect((await task('t3', 'progress', { progress: 10 })).status).toBe(404);
  expect((await task('t2', 'progress', { progress: 20 })).status).toBe(409);
  expect((await task('t2', 'start')).status).toBe(409);
  const started = await (await task('t1', 'start')).json();
  expect(started.task).toMatchObject({ status: 'In Progress', progress: 0 });
  expect(started.update.startedAt).toBeTruthy();
  expect((await task('t1', 'block', { text: 'Waiting on site access' })).status).toBe(200);
  expect((await task('t1', 'progress', { progress: 100 })).status).toBe(409);
  expect((await task('t1', 'clear-blocker')).status).toBe(200);
  expect((await task('t1', 'note', { text: 'Access granted', nextStep: 'Test Wi-Fi' })).status).toBe(200);
  expect((await task('t1', 'time', { hours: 2.5 })).status).toBe(200);
  expect(queryById(state.db!, 'project_tasks', 't1')?.actualHrs).toBe(2.5);
  expect((await task('t1', 'progress', { progress: 100 })).status).toBe(200);
  expect(queryById(state.db!, 'project_tasks', 't1')?.status).toBe('Under Review');
  expect((await task('t1', 'approve')).status).toBe(403);
  state.user = manager;
  const approved = await (await task('t1', 'approve')).json();
  expect(approved.update).toMatchObject({ startedAt: started.update.startedAt, nextStep: 'Test Wi-Fi', blocker: '', completionApproved: true });
  expect(approved.update.completedAt).toBeTruthy();
  expect((await task('t1', 'dependencies', { dependencies: ['t2'] })).status).toBe(409);
  expect((await task('t2', 'progress', { progress: 20 })).status).toBe(200);
});

it('stores and downloads file contents only for project members', async () => {
  const form = new FormData();
  form.set('projectId', 'p1');
  form.set('file', new File(['test document'], 'plan.txt'));
  const upload = await POST(new NextRequest(workspace, { method: 'POST', body: form }));
  expect(upload.status).toBe(200);
  const { id } = await upload.json();
  expect(await (await GET(new NextRequest(workspace + '?file=' + id))).text()).toBe('test document');
  state.user = { ...staff, name: 'Other Staff', username: 'other-staff' };
  expect((await GET(new NextRequest(workspace + '?file=' + id))).status).toBe(404);
});

it('lets an IT employee create an owned project and assign a task to their own account', async () => {
  const response = await POST(submit(workspace, {
    kind: 'owned-project', name: 'Office Wi-Fi Upgrade', startDate: '2026-11-01', endDate: '2026-12-01',
    pm: 'Other Employee', dept: 'Finance', status: 'Approved',
  }));
  expect(response.status).toBe(200);
  const { id } = await response.json();
  expect(queryById(state.db!, 'projects', id)).toMatchObject({ pm: 'Worker', dept: 'IT', status: 'Draft' });
  const taskId = 'TSK-33333333-3333-4333-8333-333333333333';
  const assign = await POST(submit(workspace, {
    kind: 'assignment', id: taskId, projectId: id, name: 'Test access points', assignSelf: true,
  }));
  expect(assign.status).toBe(200);
  expect(queryById(state.db!, 'project_tasks', taskId)).toMatchObject({ assigneeUsername: 'worker', status: 'Assigned' });
  const mine = await (await GET(new NextRequest(workspace + '?mine=1'))).json();
  expect(mine.ownedProjects.map((project: { id: string }) => project.id)).toContain(id);
  expect(mine.tasks.map((record: { id: string }) => record.id)).toContain(taskId);
});

it('moves a linked purchase from commitments to posted cost without counting it twice', async () => {
  const link = (projectId: string) => budgetPost(submit(budget, { projectId, postingId: 'post1' }));
  expect((await link('p1')).status).toBe(403);
  state.user = { username: 'finance', name: 'Finance', dept: 'Finance', role: 'Employee' };
  expect((await link('p1')).status).toBe(200);
  expect((await link('p2')).status).toBe(409);
  const lines = async () => (await (await budgetGet(new NextRequest(budget + '?project=p1'))).json()).lines;
  expect((await lines())[0]).toMatchObject({ committed: 500, actual: 0 });
  state.db!.run("INSERT INTO supplier_invoices VALUES ('i1','Approved'); UPDATE finance_purchase_postings SET actualInvoiceId='i1', actualAmount=450 WHERE id='post1'");
  expect((await lines())[0]).toMatchObject({ committed: 0, actual: 450 });
});

it('requires a current Finance sign-off and saves a stable final report', async () => {
  const db = state.db!;
  // The closure columns and project_reviews come from ensureProjectSchema.
  db.run(`
    UPDATE projects SET workflowStage='closure', status='Closure', finalDeliverables='Access points configured',
      acceptanceEvidence='Coverage report', sponsorSignOff='IT manager accepted', lessonsLearned='Test coverage early' WHERE id='p1';
    UPDATE project_tasks SET status='Completed' WHERE projectId='p1';
    UPDATE finance_purchase_postings SET projectId='p1', actualInvoiceId='bill', actualInvoiceNo='INV-17', actualAmount=450;
    INSERT INTO supplier_invoices VALUES ('bill', 'Approved');
  `);
  const closure = () => reviewPost(submit('http://localhost/api/projects/review', {
    projectId: 'p1', action: 'Approve Closure', expectedStage: 'closure', expectedStatus: 'Closure', expectedHistoryLength: 0,
  }));
  state.user = { username: 'exec', name: 'Executive', dept: 'Management', role: 'Manager' };
  expect((await closure()).status).toBe(409);
  state.user = { username: 'finance', name: 'Finance', dept: 'Finance', role: 'Employee' };
  const financeState = async () => (await (await budgetGet(new NextRequest(budget + '?project=p1'))).json()).financeCloseout;
  const sign = (fingerprint: string) => budgetPost(submit(budget, { projectId: 'p1', action: 'sign-closeout', fingerprint }));
  const first = await financeState();
  expect(first.total).toBe(450);
  expect((await sign(first.fingerprint)).status).toBe(200);
  db.run("UPDATE finance_purchase_postings SET actualAmount=460");
  expect((await sign(first.fingerprint)).status).toBe(409);
  expect((await sign((await financeState()).fingerprint)).status).toBe(200);
  state.user = { username: 'exec', name: 'Executive', dept: 'Management', role: 'Manager' };
  expect((await closure()).status).toBe(200);
  expect(queryById(db, 'projects', 'p1')?.actualFinalCost).toBe(460);
  const url = workspace + '?closeoutReport=p1';
  const report = await (await GET(new NextRequest(url))).json();
  expect(report.subtitle).toContain('Final report');
  expect(report.summary).toContainEqual({ label: 'Recorded final cost', value: 'AED 460.00' });
  db.run("UPDATE finance_purchase_postings SET actualAmount=470");
  expect(await (await GET(new NextRequest(url))).json()).toEqual(report);
  state.user = staff;
  expect((await GET(new NextRequest(url))).status).toBe(404);
});


it('confirms assignment, scopes it to the account, and requires manager completion review', async () => {
  const id = 'TSK-11111111-1111-4111-8111-111111111111';
  const draft = { kind: 'assignment', id, name: 'Check trail equipment', projectId: 'p1', dueDate: '2026-12-12' };
  const assign = (fields: object) => POST(submit(workspace, { ...draft, ...fields }));
  expect((await assign({ assign: false })).status).toBe(403);
  state.user = manager;
  expect((await assign({ assign: true })).status).toBe(400);
  expect((await assign({ assign: false })).status).toBe(200);
  expect(queryById(state.db!, 'project_tasks', id)).toMatchObject({ status: 'Not Started', assignmentVersion: 1 });
  expect((await assign({ assign: true, assigneeId: 'e1', edit: true, version: 0 })).status).toBe(409);
  expect((await assign({ assign: true, assigneeId: 'e1', edit: true, version: 1 })).status).toBe(200);
  expect(queryById(state.db!, 'project_tasks', id)).toMatchObject({ status: 'Assigned', assigneeUsername: 'worker', assignmentVersion: 2 });

  for (const taskId of [id, 't1']) {
    await legacyWrite(submit('http://localhost/api/data', { table: 'project_tasks', data: { id: taskId, status: 'Completed', progress: 100 } }));
    expect(queryById(state.db!, 'project_tasks', taskId)?.status).toBe('Assigned');
  }

  state.user = { ...staff, username: 'another-worker' };
  const ownIds = async () => ((await (await GET(new NextRequest(workspace + '?mine=1'))).json()).tasks as { id: string }[]).map(item => item.id);
  expect(await ownIds()).not.toContain(id);
  state.user = staff;
  expect(await ownIds()).toContain(id);
  expect((await task(id, 'progress', { progress: 100 })).status).toBe(200);
  expect(queryById(state.db!, 'project_tasks', id)?.status).toBe('Under Review');
  expect((await task(id, 'approve')).status).toBe(403);
  state.user = manager;
  expect((await task(id, 'approve')).status).toBe(200);
  expect(queryById(state.db!, 'project_tasks', id)?.status).toBe('Completed');
});

it('shares planning records and rejects a stale risk update', async () => {
  state.user = manager;
  const plan = (kind: string, id: string, record: object, version = 0) => POST(submit(workspace, { kind, id, record, version }));
  expect((await plan('calendar', 'event-1', { title: 'Review', date: '2026-12-12', type: 'Review', projectId: 'p1' })).status).toBe(200);
  expect((await plan('template', 'template-1', { name: 'Trail inspection', data: { dept: 'Projects', pm: 'Private draft value' } })).status).toBe(200);
  const risk = { projectId: 'p1', name: 'Late delivery', owner: 'Worker', dueDate: '2026-12-12', severity: 'High', status: 'Open' };
  expect((await plan('risk', 'risk-1', risk)).status).toBe(200);
  expect((await plan('risk', 'risk-1', { ...risk, status: 'Resolved' })).status).toBe(409);
  expect((await plan('capacity', 'e1', { hours: 35 })).status).toBe(200);
  const result = await (await GET(new NextRequest(workspace))).json();
  expect(result.calendar[0].title).toBe('Review');
  expect(result.templates[0].data).toEqual({ dept: 'Projects' });
  expect(result.risks[0].status).toBe('Open');
  expect(result.capacity[0].hours).toBe(35);
});

it('reconciles costs only through Finance and retains voided records', async () => {
  const record = { action: 'confirm-cost', projectId: 'p1', reference: 'PAY-001', description: 'Crew allocation', category: 'Labor', date: '2026-12-12', amount: 120 };
  const change = (payload: object) => budgetPost(submit(budget, payload));
  expect((await change(record)).status).toBe(403);
  state.user = { username: 'finance', name: 'Finance', dept: 'Finance', role: 'Employee' };
  const saved = await change(record);
  expect(saved.status).toBe(200);
  const { id } = await saved.json();
  expect((await change(record)).status).toBe(409);
  expect((await change({ action: 'void-cost', projectId: 'p1', id, reason: 'Duplicate allocation' })).status).toBe(200);
  const result = await (await budgetGet(new NextRequest(budget + '?project=p1'))).json();
  expect(result.costs).toEqual([expect.objectContaining({ reference: 'PAY-001', amount: 120, voidedBy: 'finance' })]);
});
