import { describe, expect, it } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import { ensureProjectSchema } from '@/lib/db';

/**
 * The Projects V2 phase-2 pages read project_milestones (baseline vs forecast,
 * slip days) and project_timesheets (weekly hours that feed task actualHrs).
 * Both tables must exist after ensureProjectSchema with the columns the API
 * routes and pages rely on. Additive only: the DDL must not fail when the
 * tables already exist.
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

describe('project_milestones schema', () => {
  it('is created by ensureProjectSchema with baseline, forecast and critical columns', async () => {
    const db = await freshDb();
    ensureProjectSchema(db);
    const cols = columnsOf(db, 'project_milestones');
    expect(cols).toEqual(expect.arrayContaining([
      'id', 'ref', 'projectId', 'name', 'phase', 'baselineDate', 'forecastDate',
      'actualDate', 'owner', 'status', 'critical', 'isDeleted',
    ]));
  });

  it('survives a second run (idempotent DDL)', async () => {
    const db = await freshDb();
    ensureProjectSchema(db);
    expect(() => ensureProjectSchema(db)).not.toThrow();
    expect(columnsOf(db, 'project_milestones')).toContain('baselineDate');
  });
});

describe('project_timesheets schema', () => {
  it('is created by ensureProjectSchema with week, hours and approval columns', async () => {
    const db = await freshDb();
    ensureProjectSchema(db);
    const cols = columnsOf(db, 'project_timesheets');
    expect(cols).toEqual(expect.arrayContaining([
      'id', 'ref', 'projectId', 'taskId', 'person', 'weekStart', 'hours',
      'description', 'status', 'approvedBy', 'approvedAt', 'isDeleted',
    ]));
  });

  it('survives a second run (idempotent DDL)', async () => {
    const db = await freshDb();
    ensureProjectSchema(db);
    expect(() => ensureProjectSchema(db)).not.toThrow();
    expect(columnsOf(db, 'project_timesheets')).toContain('weekStart');
  });
});
