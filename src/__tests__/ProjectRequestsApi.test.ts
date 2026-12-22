import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/projects/requests/route';
import { ensureProjectSchema, queryAll, queryById } from '@/lib/db';

const state = vi.hoisted(() => ({
  db: null as Database | null,
  username: 'staff1',
  role: 'Employee',
  dept: 'Projects',
  threshold: '0',
}));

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
vi.mock('@/lib/settings-store', () => ({
  getSettings: async () => ({ projectApprovalThreshold: state.threshold }),
}));

const path = 'http://localhost/api/projects/requests';
const db = () => state.db!;
const rowOf = (table: string, id: string) => queryById(db(), table, id)!;

function actor(username: string, dept: string, role = 'Employee') {
  Object.assign(state, { username, dept, role });
}

async function command(body: Record<string, unknown> = {}) {
  const response = await POST(new NextRequest(path, {
    method: 'POST',
    body: JSON.stringify({ operationId: randomUUID(), ...body }),
  }));
  return { status: response.status, body: await response.json() };
}

async function read() {
  const response = await GET(new NextRequest(path));
  expect(response.status).toBe(200);
  return response.json();
}

function createRequest(overrides: Record<string, unknown> = {}) {
  return command({
    action: 'create',
    title: 'Wadi camp solar power',
    description: 'Solar panels for the wadi camp',
    dept: 'Projects',
    estimate: 120000,
    ...overrides,
  });
}

function scoreRequest(id: string, scores: Record<string, unknown> = {}) {
  return command({
    action: 'score', id,
    fitScore: 20, valueScore: 15, riskScore: 10, urgencyScore: 25,
    ...scores,
  });
}

beforeEach(async () => {
  const SQL = await initSqlJs();
  const database = state.db = new SQL.Database();
  database.run(`CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT, desc TEXT, dept TEXT, lead TEXT, startDate TEXT,
    endDate TEXT, status TEXT, priority TEXT, budget REAL, spent REAL, progress INTEGER, notes TEXT);`);
  database.run(`CREATE TABLE admin_audit_logs (id TEXT PRIMARY KEY, action TEXT, actor TEXT, module TEXT, target TEXT, details TEXT, ip TEXT, date TEXT);`);
  ensureProjectSchema(database);
  actor('staff1', 'Projects');
  state.threshold = '0';
});

afterEach(() => { state.db = null; });

describe('POST /api/projects/requests — create', () => {
  it('creates a Draft request with a ref, requester and zero scores', async () => {
    const { status, body } = await createRequest();
    expect(status).toBe(200);
    const row = queryById(db(), 'project_requests', body.id)!;
    expect(row).toBeTruthy();
    expect(row.status).toBe('Draft');
    expect(String(row.ref)).toMatch(/^PRJ-REQ-\d{4}$/);
    expect(row.requestedBy).toBe('staff1');
    expect(Number(row.estimate)).toBe(120000);
    expect(Number(row.totalScore)).toBe(0);
  });

  it('rejects a missing title', async () => {
    const { status } = await createRequest({ title: '  ' });
    expect(status).toBe(400);
  });

  it('rejects a negative estimate', async () => {
    const { status } = await createRequest({ estimate: -5 });
    expect(status).toBe(400);
  });

  it('writes exactly one audit line per create', async () => {
    await createRequest();
    const audits = queryAll(db(), 'admin_audit_logs').filter(r => String(r.module) === 'projects-requests');
    expect(audits).toHaveLength(1);
  });
});

describe('POST /api/projects/requests — score', () => {
  it('computes totalScore and rank for a manager', async () => {
    actor('mgr1', 'Projects', 'Manager');
    const { body } = await createRequest();
    const { status } = await scoreRequest(String(body.id));
    expect(status).toBe(200);
    const row = rowOf('project_requests', String(body.id));
    expect(Number(row!.totalScore)).toBe(70); // 20+15+10+25
    expect(Number(row!.rank)).toBe(1);
  });

  it('rejects scoring by a plain employee', async () => {
    actor('staff1', 'Projects');
    const { body } = await createRequest();
    const { status } = await scoreRequest(String(body.id));
    expect(status).toBe(403);
  });

  it('rejects a score outside 0..25', async () => {
    actor('mgr1', 'Projects', 'Manager');
    const { body } = await createRequest();
    const { status } = await scoreRequest(String(body.id), { fitScore: 30 });
    expect(status).toBe(400);
  });

  it('ranks a higher-scoring request first', async () => {
    actor('mgr1', 'Projects', 'Manager');
    const low = await createRequest({ title: 'Low' });
    const high = await createRequest({ title: 'High' });
    await scoreRequest(String(low.body.id), { fitScore: 5, valueScore: 5, riskScore: 5, urgencyScore: 5 });
    await scoreRequest(String(high.body.id), { fitScore: 25, valueScore: 25, riskScore: 25, urgencyScore: 25 });
    const rows = queryAll(db(), 'project_requests');
    const highRow = rows.find(r => r.id === high.body.id)!;
    const lowRow = rows.find(r => r.id === low.body.id)!;
    expect(Number(highRow.totalScore)).toBe(100);
    expect(Number(highRow.rank)).toBe(1);
    expect(Number(lowRow.rank)).toBe(2);
    // A parked request gives its place to the next open one.
    expect((await command({ action: 'park', id: high.body.id, reason: 'Next year' })).status).toBe(200);
    expect(Number(rowOf('project_requests', String(low.body.id)).rank)).toBe(1);
  });

  it('rejects scoring a request that is not in Draft or Scoring', async () => {
    actor('mgr1', 'Projects', 'Manager');
    const { body } = await createRequest();
    db().run("UPDATE project_requests SET status = 'Approved' WHERE id = ?", [body.id]);
    const { status } = await scoreRequest(String(body.id));
    expect(status).toBe(409);
  });
});

describe('POST /api/projects/requests — submit', () => {
  it('moves a scored Draft to In approval for the owner', async () => {
    const { body } = await createRequest();
    actor('mgr1', 'Projects', 'Manager');
    await scoreRequest(String(body.id));
    actor('staff1', 'Projects');
    const { status } = await command({ action: 'submit', id: body.id });
    expect(status).toBe(200);
    expect(rowOf('project_requests', String(body.id)).status).toBe('In approval');
  });

  it('rejects submitting an already-submitted request', async () => {
    const { body } = await createRequest();
    actor('mgr1', 'Projects', 'Manager');
    await scoreRequest(String(body.id));
    actor('staff1', 'Projects');
    await command({ action: 'submit', id: body.id });
    const { status } = await command({ action: 'submit', id: body.id });
    expect(status).toBe(409);
  });

  it('rejects submitting an unscored request', async () => {
    const { body } = await createRequest();
    const { status } = await command({ action: 'submit', id: body.id });
    expect(status).toBe(409);
  });
});

describe('POST /api/projects/requests — approve creates a project', () => {
  /** A scored request raised by staff1, waiting for mgr1's decision. */
  async function waitingRequest() {
    actor('staff1', 'Projects');
    const { body } = await createRequest();
    actor('mgr1', 'Projects', 'Manager');
    await scoreRequest(String(body.id));
    await command({ action: 'submit', id: body.id });
    return String(body.id);
  }

  it('creates a draft project without approving its money', async () => {
    const id = await waitingRequest();
    const { status } = await command({ action: 'approve', id });
    expect(status).toBe(200);
    const row = rowOf('project_requests', id);
    expect(row.status).toBe('Approved');
    const project = rowOf('projects', String(row.projectId));
    expect(project).toMatchObject({ name: 'Wadi camp solar power', status: 'Draft', workflowStage: 'draft', pm: 'staff1' });
    expect(Number(project.estimatedBudget)).toBe(120000);
    expect(project.approvedBudget ?? null).toBeNull();
    expect(queryAll(db(), 'project_activity').filter(r => r.projectId === row.projectId)).toHaveLength(1);
    expect((await command({ action: 'park', id })).status).toBe(409);
  });

  it('stops a manager approving their own request', async () => {
    actor('mgr1', 'Projects', 'Manager');
    const { body } = await createRequest();
    await scoreRequest(String(body.id));
    await command({ action: 'submit', id: body.id });
    expect((await command({ action: 'approve', id: body.id })).status).toBe(403);
    expect(rowOf('project_requests', String(body.id)).status).toBe('In approval');
  });

  it('rejects approving without a score', async () => {
    actor('mgr1', 'Projects', 'Manager');
    const { body } = await createRequest();
    const { status } = await command({ action: 'approve', id: body.id });
    expect(status).toBe(409);
  });

  it('rejects a plain employee approving', async () => {
    actor('staff1', 'Projects');
    const { body } = await createRequest();
    actor('mgr1', 'Projects', 'Manager');
    await scoreRequest(String(body.id));
    actor('staff1', 'Projects');
    await command({ action: 'submit', id: body.id });
    const { status } = await command({ action: 'approve', id: body.id });
    expect(status).toBe(403);
  });
});

describe('POST /api/projects/requests — reject and park', () => {
  it('parks a scored draft', async () => {
    actor('mgr1', 'Projects', 'Manager');
    const { body } = await createRequest();
    await scoreRequest(String(body.id));
    const { status } = await command({ action: 'park', id: body.id });
    expect(status).toBe(200);
    expect(rowOf('project_requests', String(body.id)).status).toBe('Parked');
  });

  it('rejects a reject without a reason', async () => {
    actor('mgr1', 'Projects', 'Manager');
    const { body } = await createRequest();
    await scoreRequest(String(body.id));
    await command({ action: 'submit', id: body.id });
    const { status } = await command({ action: 'reject', id: body.id });
    expect(status).toBe(400);
  });
});

describe('GET /api/projects/requests', () => {
  it('lists requests for an authenticated user', async () => {
    await createRequest();
    const { requests } = await read();
    expect(requests).toHaveLength(1);
  });
});

describe('idempotency', () => {
  it('replays the same operationId without duplicating the request', async () => {
    const operationId = randomUUID();
    const first = await POST(new NextRequest(path, {
      method: 'POST', body: JSON.stringify({ operationId, action: 'create', title: 'Dup check', estimate: 100 }),
    }));
    expect(first.status).toBe(200);
    const second = await POST(new NextRequest(path, {
      method: 'POST', body: JSON.stringify({ operationId, action: 'create', title: 'Dup check', estimate: 100 }),
    }));
    expect(second.status).toBe(200);
    expect(queryAll(db(), 'project_requests')).toHaveLength(1);
  });
});