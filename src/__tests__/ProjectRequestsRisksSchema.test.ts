import { describe, expect, it } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import { ensureProjectSchema } from '@/lib/db';

/**
 * The Projects V2 phase-1 pages read project_requests and project_risks.
 * Both tables must exist after ensureProjectSchema, with the columns the
 * API routes and pages rely on. Additive only: the DDL must not fail when
 * the tables already exist.
 */
async function freshDb(): Promise<Database> {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(`CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT, desc TEXT, dept TEXT, lead TEXT, startDate TEXT,
    endDate TEXT, status TEXT, priority TEXT, budget REAL, spent REAL, progress INTEGER, notes TEXT);`);
  return db;
}

function columnsOf(db: Database, table: string): string[] {
  const res = db.exec(`PRAGMA table_info(${table})`);
  if (!res.length) return [];
  return res[0].values.map(row => String(row[1]));
}

describe('project_requests schema', () => {
  it('is created by ensureProjectSchema with scoring and approval columns', async () => {
    const db = await freshDb();
    ensureProjectSchema(db);
    const cols = columnsOf(db, 'project_requests');
    expect(cols).toEqual(expect.arrayContaining([
      'id', 'ref', 'title', 'description', 'dept', 'requestedBy',
      'estimate', 'fitScore', 'valueScore', 'riskScore', 'urgencyScore',
      'totalScore', 'rank', 'status', 'submittedAt', 'decidedAt', 'decidedBy',
      'decisionReason', 'projectId', 'isDeleted',
    ]));
  });

  it('survives a second run (idempotent DDL)', async () => {
    const db = await freshDb();
    ensureProjectSchema(db);
    expect(() => ensureProjectSchema(db)).not.toThrow();
    expect(columnsOf(db, 'project_requests')).toContain('ref');
  });
});

describe('project_risks schema', () => {
  it('is created by ensureProjectSchema with score, escalation and decision columns', async () => {
    const db = await freshDb();
    ensureProjectSchema(db);
    const cols = columnsOf(db, 'project_risks');
    expect(cols).toEqual(expect.arrayContaining([
      'id', 'ref', 'projectId', 'type', 'title', 'description',
      'likelihood', 'impact', 'score', 'owner', 'plan', 'reviewDate',
      'escalated', 'escalatedAt', 'escalatedBy', 'status', 'decisions',
      'createdBy', 'createdDate', 'closedDate', 'isDeleted',
    ]));
  });

  it('survives a second run (idempotent DDL)', async () => {
    const db = await freshDb();
    ensureProjectSchema(db);
    expect(() => ensureProjectSchema(db)).not.toThrow();
    expect(columnsOf(db, 'project_risks')).toContain('score');
  });
});