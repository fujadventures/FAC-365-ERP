import { beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/projects/milestones/route';
import { ensureProjectSchema, queryAll, queryById } from '@/lib/db';

const state = vi.hoisted(() => ({ db: null as Database | null, username: 'pm1', role: 'Manager', dept: 'Projects' }));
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

const path = 'http://localhost/api/projects/milestones';
const db = () => state.db!;
const rowOf = (table: string, id: string) => queryById(db(), table, id)!;

function actor(username: string, dept: string, role = 'Employee') {
  Object.assign(state, { username, dept, role });
}

async function command(body: Record<string, unknown> = {}) {
  const response = await POST(new NextRequest(path, {
    method: 'POST', body: JSON.stringify({ operationId: randomUUID(), ...body }),
  }));
  return { status: response.status, body: await response.json() };
}

function createMilestone(overrides: Record<string, unknown> = {}) {
  return command({
    action: 'create', projectId: 'PRJ-1', name: 'Design approved',
    phase: 'M1 Design', baselineDate: '2027-01-15', owner: 'pm1',
    critical: 1, ...overrides,
  });
}

beforeEach(async () => {
  const SQL = await initSqlJs();
  const database = state.db = new SQL.Database();
  database.run(`CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT, desc TEXT, dept TEXT, lead TEXT, startDate TEXT,
    endDate TEXT, status TEXT, priority TEXT, budget REAL, spent REAL, progress INTEGER, notes TEXT, pm TEXT, baselineLocked INTEGER);`);
  database.run(`INSERT INTO projects (id, name, dept, pm, status, baselineLocked) VALUES ('PRJ-1', 'Snoopy jetty', 'Projects', 'pm1', 'In Progress', 0);`);
  database.run(`INSERT INTO projects (id, name, dept, pm, status, baselineLocked) VALUES ('PRJ-ITP', 'IT portal', 'IT', 'pm1', 'In Progress', 0);`);
  database.run(`CREATE TABLE admin_audit_logs (id TEXT PRIMARY KEY, action TEXT, actor TEXT, module TEXT, target TEXT, details TEXT, ip TEXT, date TEXT);`);
  ensureProjectSchema(database);
  actor('pm1', 'Projects', 'Manager');
});

describe('GET /api/projects/milestones', () => {
  it('lists milestones and never IT projects', async () => {
    await createMilestone();
    const response = await GET(new NextRequest(path));
    const body = await response.json();
    expect(body.milestones).toHaveLength(1);
    expect(String(body.milestones[0].projectId)).toBe('PRJ-1');
  });
});

describe('POST /api/projects/milestones — create', () => {
  it('creates a milestone with a ref and Open status', async () => {
    const { status, body } = await createMilestone();
    expect(status).toBe(200);
    const row = rowOf('project_milestones', String(body.id));
    expect(String(row.ref)).toMatch(/^PRJ-MS-\d{4}$/);
    expect(String(row.status)).toBe('Open');
    expect(Number(row.critical)).toBe(1);
  });

  it('rejects an unknown project', async () => {
    const { status } = await createMilestone({ projectId: 'PRJ-NOPE' });
    expect(status).toBe(400);
  });

  it('rejects a missing name', async () => {
    const { status } = await createMilestone({ name: '' });
    expect(status).toBe(400);
  });

  it('rejects a non-manager creating', async () => {
    actor('emp1', 'Projects', 'Employee');
    const { status } = await createMilestone();
    expect(status).toBe(403);
  });

  it('writes exactly one audit line per create', async () => {
    await createMilestone();
    const audits = queryAll(db(), 'admin_audit_logs').filter(r => String(r.module) === 'projects-milestones');
    expect(audits).toHaveLength(1);
  });
});

describe('POST /api/projects/milestones — forecast (slip)', () => {
  it('sets the forecast date on an open milestone', async () => {
    const { body } = await createMilestone();
    const { status } = await command({ action: 'forecast', id: body.id, forecastDate: '2027-02-01' });
    expect(status).toBe(200);
    expect(String(rowOf('project_milestones', String(body.id)).forecastDate)).toBe('2027-02-01');
  });

  it('rejects a forecast without a date', async () => {
    const { body } = await createMilestone();
    const { status } = await command({ action: 'forecast', id: body.id });
    expect(status).toBe(400);
  });

  it('moves the forecast but not the baseline once work has started', async () => {
    const { body } = await createMilestone();
    db().run("UPDATE projects SET baselineLocked = 'true', workflowStage = 'planned' WHERE id = 'PRJ-1'");
    const planning = await createMilestone({ name: 'Added while planning' });
    expect(planning.status).toBe(200);
    db().run("UPDATE projects SET workflowStage = 'in-progress', scheduleSetAt = '2027-01-01' WHERE id = 'PRJ-1'");
    expect((await command({ action: 'forecast', id: body.id, forecastDate: '2027-02-01' })).status).toBe(200);
    expect((await command({ action: 'update', id: body.id, baselineDate: '2027-02-01' })).status).toBe(409);
    expect((await command({ action: 'delete', id: body.id })).status).toBe(409);
    expect((await createMilestone({ name: 'Late idea' })).status).toBe(409);
    expect(rowOf('project_milestones', String(body.id))).toMatchObject({ baselineDate: '2027-01-15', forecastDate: '2027-02-01' });
  });

  it('rejects a forecast on a done milestone (409)', async () => {
    const { body } = await createMilestone();
    db().run("UPDATE project_milestones SET status = 'Done' WHERE id = ?", [body.id]);
    const { status } = await command({ action: 'forecast', id: body.id, forecastDate: '2027-02-01' });
    expect(status).toBe(409);
  });
});

describe('POST /api/projects/milestones — complete', () => {
  it('completes a milestone with the actual date', async () => {
    const { body } = await createMilestone();
    const { status } = await command({ action: 'complete', id: body.id, actualDate: '2027-01-20' });
    expect(status).toBe(200);
    const row = rowOf('project_milestones', String(body.id));
    expect(String(row.status)).toBe('Done');
    expect(String(row.actualDate)).toBe('2027-01-20');
  });

  it('rejects completing on a closed project (409)', async () => {
    const { body } = await createMilestone();
    db().run("UPDATE projects SET status = 'Completed' WHERE id = 'PRJ-1'");
    const { status } = await command({ action: 'complete', id: body.id, actualDate: '2027-01-20' });
    expect(status).toBe(409);
  });
});

describe('POST /api/projects/milestones — delete', () => {
  it('soft-deletes a milestone as a manager', async () => {
    const { body } = await createMilestone();
    const { status } = await command({ action: 'delete', id: body.id });
    expect(status).toBe(200);
    expect(Number(rowOf('project_milestones', String(body.id)).isDeleted)).toBe(1);
  });

  it('rejects a plain employee deleting', async () => {
    const { body } = await createMilestone();
    actor('emp1', 'Projects', 'Employee');
    const { status } = await command({ action: 'delete', id: body.id });
    expect(status).toBe(403);
  });
});

describe('idempotency', () => {
  it('replays the same operationId without a second row or audit line', async () => {
    const operationId = randomUUID();
    const first = await POST(new NextRequest(path, {
      method: 'POST', body: JSON.stringify({ operationId, action: 'create', projectId: 'PRJ-1', name: 'Permit issued', owner: 'pm1', baselineDate: '2027-01-15' }),
    }));
    expect(first.status).toBe(200);
    const second = await POST(new NextRequest(path, {
      method: 'POST', body: JSON.stringify({ operationId, action: 'create', projectId: 'PRJ-1', name: 'Permit issued', owner: 'pm1', baselineDate: '2027-01-15' }),
    }));
    const body = await second.json();
    expect(body.replay).toBe(true);
    expect(queryAll(db(), 'project_milestones')).toHaveLength(1);
    const audits = queryAll(db(), 'admin_audit_logs').filter(r => String(r.module) === 'projects-milestones');
    expect(audits).toHaveLength(1);
  });
});
