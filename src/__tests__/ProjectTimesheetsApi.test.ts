import { beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/projects/timesheets/route';
import { ensureProjectSchema, queryAll, queryById } from '@/lib/db';

const state = vi.hoisted(() => ({ db: null as Database | null, username: 'emp1', role: 'Employee', dept: 'Projects' }));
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

const path = 'http://localhost/api/projects/timesheets';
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

function logTime(overrides: Record<string, unknown> = {}) {
  return command({
    action: 'create', projectId: 'PRJ-1', taskId: 'TSK-1',
    weekStart: '2026-12-21', hours: 8, description: 'Site survey',
    ...overrides,
  });
}

beforeEach(async () => {
  const SQL = await initSqlJs();
  const database = state.db = new SQL.Database();
  database.run(`CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT, desc TEXT, dept TEXT, lead TEXT, startDate TEXT,
    endDate TEXT, status TEXT, priority TEXT, budget REAL, spent REAL, progress INTEGER, notes TEXT, pm TEXT);`);
  database.run(`INSERT INTO projects (id, name, dept, pm, status) VALUES ('PRJ-1', 'Snoopy jetty', 'Projects', 'pm1', 'In Progress');`);
  database.run(`CREATE TABLE project_tasks (id TEXT PRIMARY KEY, projectId TEXT, name TEXT, assignee TEXT, status TEXT, actualHrs REAL);`);
  database.run(`INSERT INTO project_tasks (id, projectId, name, assignee, status, actualHrs) VALUES ('TSK-1', 'PRJ-1', 'Survey', 'emp1', 'In Progress', 0);`);
  database.run(`CREATE TABLE admin_audit_logs (id TEXT PRIMARY KEY, action TEXT, actor TEXT, module TEXT, target TEXT, details TEXT, ip TEXT, date TEXT);`);
  ensureProjectSchema(database);
  actor('emp1', 'Projects', 'Employee');
});

describe('POST /api/projects/timesheets — create', () => {
  it('creates a draft entry owned by the current user', async () => {
    const { status, body } = await logTime();
    expect(status).toBe(200);
    const row = rowOf('project_timesheets', String(body.id));
    expect(String(row.person)).toBe('emp1');
    expect(String(row.status)).toBe('Draft');
    expect(String(row.ref)).toMatch(/^PRJ-TS-\d{4}$/);
  });

  it('accepts a full week and rejects hours above 80', async () => {
    expect((await logTime({ hours: 81 })).status).toBe(400);
    expect((await logTime({ hours: 40 })).status).toBe(200);
  });

  it('rejects an unknown project', async () => {
    const { status } = await logTime({ projectId: 'PRJ-NOPE' });
    expect(status).toBe(400);
  });

  it('rejects an unknown task', async () => {
    const { status } = await logTime({ taskId: 'TSK-NOPE' });
    expect(status).toBe(400);
  });

  it('writes exactly one audit line per create', async () => {
    await logTime();
    const audits = queryAll(db(), 'admin_audit_logs').filter(r => String(r.module) === 'projects-timesheets');
    expect(audits).toHaveLength(1);
  });
});

describe('POST /api/projects/timesheets — update', () => {
  it('lets the owner edit their own draft', async () => {
    const { body } = await logTime();
    const { status } = await command({ action: 'update', id: body.id, hours: 6, description: 'Shorter day' });
    expect(status).toBe(200);
    const row = rowOf('project_timesheets', String(body.id));
    expect(Number(row.hours)).toBe(6);
  });

  it('rejects editing someone else\u2019s entry', async () => {
    const { body } = await logTime();
    actor('emp2', 'Projects', 'Employee');
    const { status } = await command({ action: 'update', id: body.id, hours: 4 });
    expect(status).toBe(403);
  });

  it('rejects editing a submitted entry (409)', async () => {
    const { body } = await logTime();
    db().run("UPDATE project_timesheets SET status = 'Submitted' WHERE id = ?", [body.id]);
    const { status } = await command({ action: 'update', id: body.id, hours: 4 });
    expect(status).toBe(409);
  });
});

describe('POST /api/projects/timesheets — submit', () => {
  it('moves a draft to submitted', async () => {
    const { body } = await logTime();
    const { status } = await command({ action: 'submit', id: body.id });
    expect(status).toBe(200);
    expect(String(rowOf('project_timesheets', String(body.id)).status)).toBe('Submitted');
  });

  it('rejects submitting a non-draft (409)', async () => {
    const { body } = await logTime();
    db().run("UPDATE project_timesheets SET status = 'Approved' WHERE id = ?", [body.id]);
    const { status } = await command({ action: 'submit', id: body.id });
    expect(status).toBe(409);
  });
});

describe('POST /api/projects/timesheets — approve', () => {
  it('adds the hours to the task actualHrs on approve', async () => {
    const { body } = await logTime();
    await command({ action: 'submit', id: body.id });
    actor('pm1', 'Projects', 'Manager');
    const { status } = await command({ action: 'approve', id: body.id });
    expect(status).toBe(200);
    const row = rowOf('project_timesheets', String(body.id));
    expect(String(row.status)).toBe('Approved');
    expect(String(row.approvedBy)).toBe('pm1');
    expect(Number(rowOf('project_tasks', 'TSK-1').actualHrs)).toBe(8);
  });

  it('does not double-count on a replayed approve (409, no second audit)', async () => {
    const operationId = randomUUID();
    const { body } = await logTime();
    await command({ action: 'submit', id: body.id });
    actor('pm1', 'Projects', 'Manager');
    const first = await POST(new NextRequest(path, {
      method: 'POST', body: JSON.stringify({ operationId, action: 'approve', id: body.id }),
    }));
    expect(first.status).toBe(200);
    const second = await POST(new NextRequest(path, {
      method: 'POST', body: JSON.stringify({ operationId, action: 'approve', id: body.id }),
    }));
    const secondBody = await second.json();
    expect(secondBody.replay).toBe(true);
    expect(Number(rowOf('project_tasks', 'TSK-1').actualHrs)).toBe(8);
    const audits = queryAll(db(), 'admin_audit_logs').filter(r => String(r.module) === 'projects-timesheets' && String(r.action) === 'approve');
    expect(audits).toHaveLength(1);
  });

  it('rejects a plain employee approving', async () => {
    const { body } = await logTime();
    await command({ action: 'submit', id: body.id });
    actor('emp2', 'Projects', 'Employee');
    const { status } = await command({ action: 'approve', id: body.id });
    expect(status).toBe(403);
  });

  it('rejects approving a non-submitted entry (409)', async () => {
    const { body } = await logTime();
    actor('pm1', 'Projects', 'Manager');
    const { status } = await command({ action: 'approve', id: body.id });
    expect(status).toBe(409);
  });

  it('rejects approving an entry whose hours were zeroed out', async () => {
    const { body } = await logTime();
    db().run('UPDATE project_timesheets SET hours = 0 WHERE id = ?', [body.id]);
    await command({ action: 'submit', id: body.id });
    actor('pm1', 'Projects', 'Manager');
    const { status } = await command({ action: 'approve', id: body.id });
    expect(status).toBe(400);
  });
});

describe('GET /api/projects/timesheets', () => {
  it('shows an employee only their own entries', async () => {
    await logTime();
    db().run("INSERT INTO project_timesheets (id, ref, projectId, taskId, person, weekStart, hours, status) VALUES ('TS-2', 'PRJ-TS-0002', 'PRJ-1', 'TSK-1', 'emp2', '2026-12-21', 4, 'Draft')");
    actor('emp1', 'Projects', 'Employee');
    const body = await (await GET(new NextRequest(path))).json();
    expect(body.timesheets).toHaveLength(1);
    expect(String(body.timesheets[0].person)).toBe('emp1');
  });

  it('shows a manager all entries', async () => {
    await logTime();
    actor('pm1', 'Projects', 'Manager');
    const body = await (await GET(new NextRequest(path))).json();
    expect(body.timesheets.length).toBeGreaterThanOrEqual(1);
  });
});

describe('the weekly limit', () => {
  it('is checked again when a returned entry is sent back', async () => {
    const first = await logTime({ hours: 40 });
    db().run("UPDATE project_timesheets SET status = 'Rejected' WHERE id = ?", [first.body.id]);
    expect((await logTime({ hours: 80 })).status).toBe(200);
    expect((await command({ action: 'submit', id: first.body.id })).status).toBe(400);
  });
});
