/**
 * Server-side store + role scoping for the work-reports API routes.
 * Mirrors the `requests` row pattern (id + JSON data) but adds mirrored
 * scalar columns so duplicate/deadline checks run in SQL.
 */
import { getDb, upsert, remove, saveDb } from '@/lib/db';
import { Database as SqlJsDatabase } from 'sql.js';
import { USERS } from '@/data/users';
import type { SystemUser } from '@/types';
import type { EmployeeWorkReport, WorkReportConfig } from '@/types/work-reports';

export const DEFAULT_WR_CONFIG: WorkReportConfig = {
  id: 'default',
  weeklyDeadlineDay: 2,          // submit previous week by Tuesday 17:00
  monthlyDeadlineDay: 10,        // submit previous month by the 10th 17:00
  quarterlyDeadlineDay: 10,      // submit previous quarter by the 10th of the following quarter's first month
  yearlyDeadlineDay: 20,         // submit previous year by Jan 20
  deadlineHour: 17,
  timezone: 'Asia/Dubai',
  requireAttachments: false,
  requirePlanned: false,
  remindersEnabled: true,
  remindDaysBefore: 2,
  maxAttachments: 10,
  updatedAt: '',
};

const CONFIG_ID = 'default';
const DDL = [
  `CREATE TABLE IF NOT EXISTS work_report_config (id TEXT PRIMARY KEY, data TEXT, updatedAt TEXT, updatedBy TEXT)`,
  `CREATE TABLE IF NOT EXISTS work_reports (
    id TEXT PRIMARY KEY, reportNo TEXT, empId TEXT, dept TEXT, status TEXT,
    periodType TEXT, periodKey TEXT, periodStart TEXT, submittedAt TEXT,
    forwardedAt TEXT, decidedAt TEXT, managerUsername TEXT, updatedAt TEXT, data TEXT
  )`,
];

function ensureSchema(db: SqlJsDatabase) {
  for (const sql of DDL) { try { db.run(sql); } catch { /* already exists */ } }
}

/* ── Config ────────────────────────────────────────────────────────────────────── */

export async function getWrConfig(): Promise<WorkReportConfig> {
  const db = await getDb();
  ensureSchema(db);
  try {
    const stmt = db.prepare(`SELECT data FROM work_report_config WHERE id = ?`);
    stmt.bind([CONFIG_ID]);
    if (!stmt.step()) { stmt.free(); return { ...DEFAULT_WR_CONFIG }; }
    const raw = stmt.get()[0];
    stmt.free();
    if (raw) return { ...DEFAULT_WR_CONFIG, ...JSON.parse(String(raw)) } as WorkReportConfig;
  } catch { /* fall through to defaults */ }
  return { ...DEFAULT_WR_CONFIG };
}

export async function saveWrConfig(config: Partial<WorkReportConfig>, updatedBy: string): Promise<WorkReportConfig> {
  const db = await getDb();
  const current = await getWrConfig();
  const next: WorkReportConfig = {
    ...current,
    ...config,
    id: CONFIG_ID,
    updatedAt: new Date().toISOString(),
    updatedBy,
  };
  ensureSchema(db);
  upsert(db, 'work_report_config', {
    id: CONFIG_ID,
    data: JSON.stringify({
      weeklyDeadlineDay: next.weeklyDeadlineDay, monthlyDeadlineDay: next.monthlyDeadlineDay,
      quarterlyDeadlineDay: next.quarterlyDeadlineDay, yearlyDeadlineDay: next.yearlyDeadlineDay,
      deadlineHour: next.deadlineHour, timezone: next.timezone,
      requireAttachments: next.requireAttachments, requirePlanned: next.requirePlanned,
      remindersEnabled: next.remindersEnabled, remindDaysBefore: next.remindDaysBefore,
      maxAttachments: next.maxAttachments,
    }),
    updatedAt: next.updatedAt,
    updatedBy: next.updatedBy,
  });
  saveDb();
  return next;
}

/* ── Reports ───────────────────────────────────────────────────────────────────── */

/** Scalar mirror columns — derived from the report object for SQL filtering. */
export function reportToRow(r: EmployeeWorkReport): Record<string, unknown> {
  return {
    id: r.id,
    reportNo: r.reportNo,
    empId: r.empId,
    dept: r.empDept,
    status: r.status,
    periodType: r.periodType,
    periodKey: r.periodKey,
    periodStart: r.periodStart,
    submittedAt: r.submittedAt || null,
    forwardedAt: r.forwardedAt || null,
    decidedAt: r.decidedAt || null,
    managerUsername: r.managerUsername || null,
    updatedAt: r.updatedAt,
    data: JSON.stringify(r),
  };
}

/** All reports (newest submission first). */
export async function getAllReports(): Promise<EmployeeWorkReport[]> {
  const db = await getDb();
  ensureSchema(db);
  try {
    const stmt = db.exec(`SELECT data FROM work_reports ORDER BY submittedAt DESC, updatedAt DESC`);
    if (!stmt.length) return [];
    const { columns, values } = stmt[0];
    const dataIdx = columns.indexOf('data');
    return values.map(row => {
      try { return JSON.parse(String(row[dataIdx])) as EmployeeWorkReport; } catch { return null; }
    }).filter((r): r is EmployeeWorkReport => !!r);
  } catch { return []; }
}

export async function getReportById(id: string): Promise<EmployeeWorkReport | null> {
  const db = await getDb();
  ensureSchema(db);
  try {
    const stmt = db.prepare(`SELECT data FROM work_reports WHERE id = ?`);
    stmt.bind([id]);
    if (!stmt.step()) { stmt.free(); return null; }
    const raw = stmt.get()[0];
    stmt.free();
    if (!raw) return null;
    return JSON.parse(String(raw)) as EmployeeWorkReport;
  } catch { return null; }
}

/** True when another ACTIVE report covers the same employee+type+period. */
export async function hasActiveDuplicate(r: EmployeeWorkReport): Promise<{ id: string; reportNo: string } | null> {
  const db = await getDb();
  ensureSchema(db);
  try {
    const stmt = db.prepare(`SELECT id, reportNo FROM work_reports WHERE empId = ? AND periodType = ? AND periodKey = ? AND id <> ? AND status <> 'Draft'`);
    stmt.bind([r.empId, r.periodType, r.periodKey, r.id]);
    if (!stmt.step()) { stmt.free(); return null; }
    const vals = stmt.get();
    stmt.free();
    return { id: String(vals[0]), reportNo: String(vals[1] || '') };
  } catch { return null; }
}

export async function upsertReport(r: EmployeeWorkReport) {
  const db = await getDb();
  ensureSchema(db);
  upsert(db, 'work_reports', reportToRow(r));
  saveDb();
}

export async function deleteReport(id: string) {
  const db = await getDb();
  ensureSchema(db);
  const ok = remove(db, 'work_reports', id);
  saveDb();
  return ok;
}

/**
 * Resolve the assigned manager for an employee (the ERP reporting hierarchy):
 * the employee's recorded managerUsername, else the Manager/Super Admin of
 * their department, else the Super Admin.
 */
export interface WRAssignment {
  managerUsername: string;
  managerName: string;
}

export function assignedManagerFor(dept: string, empUsername: string, empManagerUsername?: string | null, users: Pick<SystemUser, 'username' | 'name' | 'role' | 'dept' | 'status'>[] = USERS as SystemUser[]): WRAssignment {
  if (empManagerUsername) {
    const u = users.find(x => x.username === empManagerUsername && x.username !== empUsername);
    if (u) return { managerUsername: u.username, managerName: u.name };
  }
  const deptMgr = users.find(u => u.dept === dept && (u.role === 'Manager' || u.role === 'Super Admin') && u.username !== empUsername)
    || users.find(u => u.role === 'Super Admin' && u.username !== empUsername);
  return { managerUsername: deptMgr?.username || empUsername, managerName: deptMgr?.name || 'Super Admin' };
}
