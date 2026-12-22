import { beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/projects/risks/route';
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

const path = 'http://localhost/api/projects/risks';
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

function createRisk(overrides: Record<string, unknown> = {}) {
  return command({
    action: 'create', projectId: 'PRJ-1', type: 'Risk',
    title: 'Jetty concrete delay', likelihood: 'High', impact: 'High',
    owner: 'pm1', plan: 'Second supplier quoted', reviewDate: '2027-01-15',
    ...overrides,
  });
}

beforeEach(async () => {
  const SQL = await initSqlJs();
  const database = state.db = new SQL.Database();
  database.run(`CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT, desc TEXT, dept TEXT, lead TEXT, startDate TEXT,
    endDate TEXT, status TEXT, priority TEXT, budget REAL, spent REAL, progress INTEGER, notes TEXT, pm TEXT);`);
  database.run(`INSERT INTO projects (id, name, dept, pm, status) VALUES ('PRJ-1', 'Snoopy jetty', 'Projects', 'pm1', 'In Progress');`);
  database.run(`CREATE TABLE admin_audit_logs (id TEXT PRIMARY KEY, action TEXT, actor TEXT, module TEXT, target TEXT, details TEXT, ip TEXT, date TEXT);`);
  ensureProjectSchema(database);
  actor('pm1', 'Projects', 'Manager');
});

describe('POST /api/projects/risks — create', () => {
  it('creates a risk with a computed score (High×High = 25)', async () => {
    const { status, body } = await createRisk();
    expect(status).toBe(200);
    const row = rowOf('project_risks', String(body.id));
    expect(row.status).toBe('Open');
    expect(Number(row.score)).toBe(25);
    expect(String(row.ref)).toMatch(/^PRJ-RSK-\d{4}$/);
  });

  it('scores Medium×Medium as 9 and Low×Low as 1', async () => {
    const a = await createRisk({ likelihood: 'Medium', impact: 'Medium' });
    expect(Number(rowOf('project_risks', String(a.body.id)).score)).toBe(9);
    const b = await createRisk({ likelihood: 'Low', impact: 'Low' });
    expect(Number(rowOf('project_risks', String(b.body.id)).score)).toBe(1);
  });

  it('scores an issue as certain (it already happened), times its impact', async () => {
    const { body } = await createRisk({ type: 'Issue', likelihood: 'Low', impact: 'Low' });
    expect(rowOf('project_risks', String(body.id))).toMatchObject({ likelihood: 'High', impact: 'Low', score: 5 });
  });

  it('rejects an unknown project', async () => {
    const { status } = await createRisk({ projectId: 'PRJ-NOPE' });
    expect(status).toBe(400);
  });

  it('rejects a missing title', async () => {
    const { status } = await createRisk({ title: '' });
    expect(status).toBe(400);
  });

  it('writes exactly one audit line per create', async () => {
    await createRisk();
    const audits = queryAll(db(), 'admin_audit_logs').filter(r => String(r.module) === 'projects-risks');
    expect(audits).toHaveLength(1);
  });
});

describe('POST /api/projects/risks — escalate', () => {
  it('escalates an open risk as a manager', async () => {
    const { body } = await createRisk();
    const { status } = await command({ action: 'escalate', id: body.id, reason: 'Owner unresponsive' });
    expect(status).toBe(200);
    const row = rowOf('project_risks', String(body.id));
    expect(Number(row.escalated)).toBe(1);
    expect(String(row.escalatedBy)).toBe('pm1');
  });

  it('rejects escalating without a reason', async () => {
    const { body } = await createRisk();
    const { status } = await command({ action: 'escalate', id: body.id });
    expect(status).toBe(400);
  });

  it('rejects escalating a closed item', async () => {
    const { body } = await createRisk();
    db().run("UPDATE project_risks SET status = 'Closed' WHERE id = ?", [body.id]);
    const { status } = await command({ action: 'escalate', id: body.id, reason: 'too late' });
    expect(status).toBe(409);
  });

  it('rejects a plain employee escalating', async () => {
    actor('staff1', 'Projects');
    const { body } = await createRisk();
    actor('staff1', 'Projects');
    const { status } = await command({ action: 'escalate', id: body.id, reason: 'x' });
    expect(status).toBe(403);
  });
});

describe('POST /api/projects/risks — close', () => {
  it('closes an item with a resolution note', async () => {
    const { body } = await createRisk();
    const { status } = await command({ action: 'close', id: body.id, resolution: 'Supplier replaced' });
    expect(status).toBe(200);
    const row = rowOf('project_risks', String(body.id));
    expect(row.status).toBe('Closed');
    expect(String(row.closedDate)).not.toBe('');
  });

  it('rejects closing twice', async () => {
    const { body } = await createRisk();
    await command({ action: 'close', id: body.id, resolution: 'done' });
    const { status } = await command({ action: 'close', id: body.id, resolution: 'again' });
    expect(status).toBe(409);
  });
});

describe('POST /api/projects/risks — decision log', () => {
  it('appends a decision without changing status', async () => {
    const { body } = await createRisk();
    const { status } = await command({ action: 'decision', id: body.id, note: 'Chose supplier B' });
    expect(status).toBe(200);
    const row = rowOf('project_risks', String(body.id));
    expect(String(row.decisions)).toContain('Chose supplier B');
    expect(row.status).toBe('Open');
  });
});

describe('GET /api/projects/risks', () => {
  it('lists risks for an authenticated user', async () => {
    await createRisk();
    const response = await GET(new NextRequest(path));
    expect(response.status).toBe(200);
    const { risks } = await response.json();
    expect(risks).toHaveLength(1);
  });
});

describe('one activity line per action', () => {
  it('writes one project_activity line per risk action', async () => {
    const { body } = await createRisk();
    await command({ action: 'escalate', id: body.id, reason: 'x' });
    await command({ action: 'decision', id: body.id, note: 'y' });
    const lines = queryAll(db(), 'project_activity').filter(r => String(r.projectId) === 'PRJ-1');
    expect(lines).toHaveLength(3);
  });
});