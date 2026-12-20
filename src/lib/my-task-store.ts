/**
 * Server store for My Tasks & Daily Work.
 *
 * Same pattern as the work-report store: headline columns stay queryable in
 * SQL, the whole record travels as JSON in `data`. Additive only: every table
 * is created with `IF NOT EXISTS` and no existing table is changed.
 */
import { getDb, upsert, remove, saveDb } from '@/lib/db';
import { Database as SqlJsDatabase } from 'sql.js';
import type { MyTask, StickyNote, TaskNotificationKind, TaskNotificationRecord } from '@/types/my-tasks';

export const TASK_TABLE = 'my_tasks';
export const NOTE_TABLE = 'my_sticky_notes';
export const NOTIFICATION_TABLE = 'my_task_notifications';

const DDL = [
  `CREATE TABLE IF NOT EXISTS my_tasks (
    id TEXT PRIMARY KEY, title TEXT, assignedTo TEXT, assignedBy TEXT, dept TEXT,
    status TEXT, priority TEXT, startDate TEXT, dueDate TEXT, progress INTEGER,
    parentId TEXT, createdAt TEXT, updatedAt TEXT, completedAt TEXT, data TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_mt_assigned ON my_tasks(assignedTo)`,
  `CREATE INDEX IF NOT EXISTS idx_mt_assigned_by ON my_tasks(assignedBy)`,
  `CREATE INDEX IF NOT EXISTS idx_mt_dept ON my_tasks(dept)`,
  `CREATE INDEX IF NOT EXISTS idx_mt_status ON my_tasks(status)`,
  `CREATE INDEX IF NOT EXISTS idx_mt_due ON my_tasks(dueDate)`,
  `CREATE TABLE IF NOT EXISTS my_sticky_notes (
    id TEXT PRIMARY KEY, owner TEXT, colour TEXT, pinned INTEGER, text TEXT,
    taskId TEXT, createdAt TEXT, updatedAt TEXT, data TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_msn_owner ON my_sticky_notes(owner)`,
  `CREATE TABLE IF NOT EXISTS my_task_notifications (
    id TEXT PRIMARY KEY, eventKey TEXT, kind TEXT, username TEXT, channel TEXT,
    taskId TEXT, reportId TEXT, createdAt TEXT, data TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_mtn_user ON my_task_notifications(username)`,
  `CREATE INDEX IF NOT EXISTS idx_mtn_key ON my_task_notifications(eventKey)`,
];

export function ensureMyTasksSchema(db: SqlJsDatabase) {
  for (const sql of DDL) {
    try { db.run(sql); } catch (e) { console.error('[db] my-tasks schema DDL failed:', e); }
  }
}

/** Create the tables if an API route is the first thing to touch the database. */
export async function ensureStore() {
  const db = await getDb();
  ensureMyTasksSchema(db);
  return db;
}

/* ── Tasks ───────────────────────────────────────────────────────────────────── */

function taskRow(t: MyTask): Record<string, unknown> {
  return {
    id: t.id,
    title: t.title,
    assignedTo: t.assignedTo,
    assignedBy: t.assignedBy,
    dept: t.dept,
    status: t.status,
    priority: t.priority,
    startDate: t.startDate || null,
    dueDate: t.dueDate || null,
    progress: Number(t.progress) || 0,
    parentId: t.parentId || null,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    completedAt: t.completedAt || null,
    data: JSON.stringify(t),
  };
}

export async function getAllTasks(): Promise<MyTask[]> {
  const db = await ensureStore();
  try {
    const res = db.exec(`SELECT data FROM my_tasks ORDER BY createdAt DESC`);
    if (!res.length) return [];
    const idx = res[0].columns.indexOf('data');
    return res[0].values
      .map(row => { try { return JSON.parse(String(row[idx])) as MyTask; } catch { return null; } })
      .filter((t): t is MyTask => !!t);
  } catch { return []; }
}

export async function getTaskById(id: string): Promise<MyTask | null> {
  const db = await ensureStore();
  try {
    const stmt = db.prepare(`SELECT data FROM my_tasks WHERE id = ?`);
    stmt.bind([id]);
    if (!stmt.step()) { stmt.free(); return null; }
    const raw = stmt.get()[0];
    stmt.free();
    if (!raw) return null;
    return JSON.parse(String(raw)) as MyTask;
  } catch { return null; }
}

export async function saveTask(task: MyTask): Promise<boolean> {
  const db = await ensureStore();
  const ok = upsert(db, TASK_TABLE, taskRow(task));
  saveDb();
  return ok;
}

export async function deleteTask(id: string): Promise<boolean> {
  const db = await ensureStore();
  const ok = remove(db, TASK_TABLE, id);
  /* Subtasks go with their parent. */
  try { db.run(`DELETE FROM my_tasks WHERE parentId = ?`, [id]); } catch { /* column is always present */ }
  saveDb();
  return ok;
}

/* ── Sticky notes ────────────────────────────────────────────────────────────── */

function noteRow(n: StickyNote): Record<string, unknown> {
  return {
    id: n.id,
    owner: n.owner,
    colour: n.colour,
    pinned: n.pinned ? 1 : 0,
    text: n.text,
    taskId: n.taskId || null,
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
    data: JSON.stringify(n),
  };
}

export async function getAllNotes(): Promise<StickyNote[]> {
  const db = await ensureStore();
  try {
    const res = db.exec(`SELECT data FROM my_sticky_notes ORDER BY updatedAt DESC`);
    if (!res.length) return [];
    const idx = res[0].columns.indexOf('data');
    return res[0].values
      .map(row => { try { return JSON.parse(String(row[idx])) as StickyNote; } catch { return null; } })
      .filter((n): n is StickyNote => !!n);
  } catch { return []; }
}

export async function getNoteById(id: string): Promise<StickyNote | null> {
  const db = await ensureStore();
  try {
    const stmt = db.prepare(`SELECT data FROM my_sticky_notes WHERE id = ?`);
    stmt.bind([id]);
    if (!stmt.step()) { stmt.free(); return null; }
    const raw = stmt.get()[0];
    stmt.free();
    return raw ? (JSON.parse(String(raw)) as StickyNote) : null;
  } catch { return null; }
}

export async function saveNote(note: StickyNote): Promise<boolean> {
  const db = await ensureStore();
  const ok = upsert(db, NOTE_TABLE, noteRow(note));
  saveDb();
  return ok;
}

export async function deleteNote(id: string): Promise<boolean> {
  const db = await ensureStore();
  const ok = remove(db, NOTE_TABLE, id);
  saveDb();
  return ok;
}

/* ── Notification log (stops the same reminder twice) ────────────────────────── */

export async function notificationAlreadySent(eventKey: string, channel: TaskNotificationRecord['channel']): Promise<boolean> {
  const db = await ensureStore();
  try {
    const stmt = db.prepare(`SELECT id FROM my_task_notifications WHERE eventKey = ? AND channel = ?`);
    stmt.bind([eventKey, channel]);
    const found = stmt.step();
    stmt.free();
    return found;
  } catch { return false; }
}

export async function recordNotification(rec: TaskNotificationRecord): Promise<void> {
  const db = await ensureStore();
  upsert(db, NOTIFICATION_TABLE, {
    id: rec.id,
    eventKey: rec.eventKey,
    kind: rec.kind,
    username: rec.username,
    channel: rec.channel,
    taskId: rec.taskId || null,
    reportId: rec.reportId || null,
    createdAt: rec.createdAt,
    data: rec.data ?? '',
  });
  saveDb();
}

/** In-app alerts for one person, newest first (used by the page and reminders). */
export async function listInAppNotifications(username: string, sinceIso: string, limit = 50): Promise<TaskNotificationRecord[]> {
  const db = await ensureStore();
  try {
    const stmt = db.prepare(`SELECT id, eventKey, kind, username, channel, taskId, reportId, createdAt, data FROM my_task_notifications WHERE username = ? AND channel = 'in-app' AND createdAt >= ? ORDER BY createdAt DESC LIMIT ?`);
    stmt.bind([username, sinceIso, limit]);
    const out: TaskNotificationRecord[] = [];
    while (stmt.step()) {
      const [id, eventKey, kind, user, channel, taskId, reportId, createdAt, data] = stmt.get();
      out.push({
        id: String(id), eventKey: String(eventKey), kind: String(kind) as TaskNotificationRecord['kind'],
        username: String(user), channel: 'in-app',
        taskId: taskId ? String(taskId) : undefined, reportId: reportId ? String(reportId) : undefined,
        createdAt: String(createdAt), data: data == null ? undefined : String(data),
      });
    }
    stmt.free();
    return out;
  } catch { return []; }
}

/** Reminder keys already delivered to a person, for one day. */
export async function sentKeysFor(username: string, dayStamp: string): Promise<Set<string>> {
  const db = await ensureStore();
  const keys = new Set<string>();
  try {
    const stmt = db.prepare(`SELECT eventKey FROM my_task_notifications WHERE username = ? AND createdAt LIKE ?`);
    stmt.bind([username, `${dayStamp}%`]);
    while (stmt.step()) keys.add(String(stmt.get()[0]));
    stmt.free();
  } catch { /* empty set */ }
  return keys;
}

export function makeNotificationId(eventKey: string, channel: string): string {
  return `NTF-${channel}-${eventKey}`.replace(/[^A-Za-z0-9:_-]/g, '-');
}

export type { TaskNotificationKind };
