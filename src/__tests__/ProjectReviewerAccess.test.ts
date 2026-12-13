import initSqlJs from 'sql.js';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/projects/review/route';
import { ensureProjectSchema, queryById } from '@/lib/db';

const state = vi.hoisted(() => ({
  db: null as InstanceType<Awaited<ReturnType<typeof initSqlJs>>['Database']> | null,
}));
const auth = { username: 'finance-reviewer', user: { name: 'Finance Reviewer', role: 'Manager', dept: 'Finance' } };
vi.mock('@/lib/auth', () => ({ authenticate: async () => auth, authenticateCsrf: async () => auth }));
vi.mock('@/lib/db', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/db')>(),
  getDb: async () => state.db,
  saveDb: vi.fn(),
}));
vi.mock('@/lib/settings-store', () => ({ getSettings: async () => ({ projectApprovalThreshold: '0' }) }));
vi.mock('@/lib/audit-store', () => ({ writeAudit: vi.fn() }));

let SQL: Awaited<ReturnType<typeof initSqlJs>>;
beforeAll(async () => { SQL = await initSqlJs(); });
beforeEach(() => {
  state.db?.close();
  state.db = new SQL.Database();
  state.db.run(`
    CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT, workflowStage TEXT, status TEXT,
      assignedApprover TEXT, submittedBy TEXT, budget REAL, workflowHistory TEXT);
    CREATE TABLE project_reviews (id TEXT PRIMARY KEY, projectId TEXT, stageId TEXT, stageName TEXT,
      action TEXT, actor TEXT, actorRole TEXT, reason TEXT, comment TEXT, fromStage TEXT, toStage TEXT,
      fromStatus TEXT, toStatus TEXT, date TEXT, prevValue TEXT, newValue TEXT);
    INSERT INTO projects VALUES
      ('eligible', 'In queue', 'finance', 'Finance Review', '', 'Project Owner', 100, '[]'),
      ('other', 'Assigned elsewhere', 'finance', 'Finance Review', 'another-user', 'Project Owner', 100, '[]'),
      ('strategy', 'Strategy only', 'strategic', 'Strategic Review', '', 'Project Owner', 100, '[]'),
      ('own', 'Own submission', 'finance', 'Finance Review', '', 'Finance Reviewer', 100, '[]');
  `);
  ensureProjectSchema(state.db);
});

const url = 'http://localhost/api/projects/review';
const decide = (projectId: string, action = 'Return') => POST(new NextRequest(url, {
  method: 'POST',
  body: JSON.stringify({
    projectId, action, reason: 'Please clarify the quote', expectedStage: 'finance',
    expectedStatus: 'Finance Review', expectedHistoryLength: 0,
  }),
}));

it('gives Finance only its eligible decisions and rejects direct actions outside the queue', async () => {
  const rows = await (await GET(new NextRequest(url))).json();
  expect(rows.map((row: { project: { id: string } }) => row.project.id)).toEqual(['eligible']);
  expect((await decide('other')).status).toBe(403);
  expect((await decide('eligible', 'Hold')).status).toBe(403);
  expect((await decide('eligible')).status).toBe(200);
  expect(queryById(state.db!, 'projects', 'eligible')?.workflowStage).toBe('returned');
  expect(state.db!.exec('SELECT COUNT(*) FROM project_reviews')[0].values[0][0]).toBe(1);
  expect((await decide('eligible')).status).toBe(403);
});

it('rolls back the decision if the review record cannot be saved', async () => {
  state.db!.run('DROP TABLE project_reviews');
  expect((await decide('eligible')).status).toBe(500);
  expect(queryById(state.db!, 'projects', 'eligible')?.workflowStage).toBe('finance');
});

