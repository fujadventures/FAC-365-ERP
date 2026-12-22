import { beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/projects/site/route';
import { ensureProjectSchema, queryAll } from '@/lib/db';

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

const path = 'http://localhost/api/projects/site';
const db = () => state.db!;

function actor(username: string, dept: string, role = 'Employee') {
  Object.assign(state, { username, dept, role });
}

async function command(body: Record<string, unknown> = {}) {
  const response = await POST(new NextRequest(path, {
    method: 'POST', body: JSON.stringify({ operationId: randomUUID(), ...body }),
  }));
  return { status: response.status, body: await response.json() };
}

/** Read one site record's stored data blob. */
function recordData(recordId: string): Record<string, unknown> {
  const row = queryAll(db(), 'project_workspace_records')
    .find(r => String(r.kind) === 'site' && String(r.recordId) === recordId);
  return row ? JSON.parse(String(row.data)) : {};
}

function addRecord(overrides: Record<string, unknown> = {}) {
  return command({
    action: 'create', projectId: 'PRJ-1', type: 'Snag',
    title: 'Handrail loose at pier 2', location: 'Pier 2', due: '2027-01-10',
    photos: 'IMG_001.jpg', ...overrides,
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

describe('POST /api/projects/site — create', () => {
  it('creates a snag record with a SITE ref and Open status', async () => {
    const { status, body } = await addRecord();
    expect(status).toBe(200);
    const data = recordData(String(body.recordId));
    expect(String(body.recordId)).toMatch(/^SITE-\d{4}$/);
    expect(String(data.status)).toBe('Open');
    expect(String(data.type)).toBe('Snag');
  });

  it('stores every supported type', async () => {
    for (const type of ['Daily log', 'Snag', 'Question to designer', 'Inspection', 'Safety inspection']) {
      const { status } = await addRecord({ type });
      expect(status).toBe(200);
    }
  });

  it('rejects an unknown type', async () => {
    const { status } = await addRecord({ type: 'Newsletter' });
    expect(status).toBe(400);
  });

  it('rejects a missing title', async () => {
    const { status } = await addRecord({ title: '' });
    expect(status).toBe(400);
  });

  it('rejects an unknown project', async () => {
    const { status } = await addRecord({ projectId: 'PRJ-NOPE' });
    expect(status).toBe(400);
  });

  it('lets anyone in Projects raise a record from the site', async () => {
    actor('emp1', 'Projects', 'Employee');
    const { status } = await addRecord();
    expect(status).toBe(200);
  });

  it('writes exactly one audit line per create', async () => {
    await addRecord();
    const audits = queryAll(db(), 'admin_audit_logs').filter(r => String(r.module) === 'projects-site');
    expect(audits).toHaveLength(1);
  });
});

describe('POST /api/projects/site — fix, check and reopen', () => {
  const statusOf = (id: unknown) => String(recordData(String(id)).status);

  it('needs someone else to check the fix before it closes', async () => {
    actor('emp1', 'Projects', 'Employee');
    const { body: { recordId: id } } = await addRecord();
    expect((await command({ action: 'close', id })).status).toBe(409);
    expect((await command({ action: 'fix', id })).status).toBe(400);
    expect((await command({ action: 'fix', id, note: 'Bolt tightened' })).status).toBe(200);
    expect((await command({ action: 'fix', id, note: 'Again' })).status).toBe(409);
    expect((await command({ action: 'close', id })).status).toBe(403);
    actor('pm1', 'Projects', 'Manager');
    expect((await command({ action: 'close', id })).status).toBe(200);
    expect(statusOf(id)).toBe('Closed');
  });

  it('reopens a finished record only with a reason', async () => {
    const { body: { recordId: id } } = await addRecord();
    await command({ action: 'fix', id, note: 'Done' });
    expect((await command({ action: 'reopen', id })).status).toBe(400);
    expect((await command({ action: 'reopen', id, reason: 'Still loose' })).status).toBe(200);
    expect(statusOf(id)).toBe('Open');
  });

  it('rejects a stranger fixing or assigning', async () => {
    const { body: { recordId: id } } = await addRecord();
    actor('emp2', 'Projects', 'Employee');
    expect((await command({ action: 'fix', id, note: 'Done' })).status).toBe(403);
    expect((await command({ action: 'assign', id, assignee: 'emp2', due: '2027-01-10' })).status).toBe(403);
  });

  it('closes a daily log at once and never reopens it', async () => {
    const { body: { recordId: id } } = await addRecord({ type: 'Daily log' });
    expect(statusOf(id)).toBe('Closed');
    expect((await command({ action: 'reopen', id, reason: 'Edit' })).status).toBe(409);
  });
});

describe('GET /api/projects/site', () => {
  it('lists only site records', async () => {
    await addRecord();
    db().run(`INSERT INTO project_workspace_records (id, kind, recordId, projectId, data, version)
      VALUES ('w1', 'milestone', 'MS-1', 'PRJ-1', '{}', 1)`);
    const body = await (await GET(new NextRequest(path))).json();
    expect(body.records).toHaveLength(1);
    expect(String(body.records[0].id)).toMatch(/^SITE-/);
  });
});

describe('idempotency', () => {
  it('replays the same operationId without a second record or audit line', async () => {
    const operationId = randomUUID();
    const first = await POST(new NextRequest(path, {
      method: 'POST', body: JSON.stringify({ operationId, action: 'create', projectId: 'PRJ-1', type: 'Snag', title: 'Loose bolt' }),
    }));
    expect(first.status).toBe(200);
    const second = await POST(new NextRequest(path, {
      method: 'POST', body: JSON.stringify({ operationId, action: 'create', projectId: 'PRJ-1', type: 'Snag', title: 'Loose bolt' }),
    }));
    const body = await second.json();
    expect(body.replay).toBe(true);
    expect(queryAll(db(), 'project_workspace_records').filter(r => String(r.kind) === 'site')).toHaveLength(1);
    const audits = queryAll(db(), 'admin_audit_logs').filter(r => String(r.module) === 'projects-site');
    expect(audits).toHaveLength(1);
  });
});
