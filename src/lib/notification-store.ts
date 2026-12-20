import { getDb, saveDb } from '@/lib/db';

/**
 * Persistent notifications and activity feed (Dec 2026).
 *
 * Before this, both lived in module-level arrays in `app/api/sync/store.ts`.
 * They were lost on every restart, and because Next bundles each route on its
 * own, a notification pushed by one route (e.g. "purchase order sent") was held
 * in that route's copy of the array and never reached the bell at all.
 * Read state was kept only in the browser, so it did not follow the user to
 * another device.
 *
 * The record shape is unchanged (the whole object is stored as JSON), so every
 * caller and the bell keep working as before.
 */

type Row = Record<string, unknown>;

const MAX_NOTIFICATIONS = 5000;
const MAX_ACTIVITY = 5000;
const MAX_BODY_CHARS = 8000;

function ensureTables(db: Awaited<ReturnType<typeof getDb>>) {
  db.run(`CREATE TABLE IF NOT EXISTS sync_notifications (
    id TEXT PRIMARY KEY,
    recipient TEXT,
    data TEXT NOT NULL,
    read INTEGER NOT NULL DEFAULT 0,
    read_at TEXT,
    created_at TEXT NOT NULL,
    created_by TEXT,
    dedupe_key TEXT
  )`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_sync_notifications_recipient ON sync_notifications(recipient, read)`);
  db.run(`CREATE UNIQUE INDEX IF NOT EXISTS idx_sync_notifications_dedupe ON sync_notifications(dedupe_key) WHERE dedupe_key IS NOT NULL`);
  db.run(`CREATE TABLE IF NOT EXISTS sync_activity (
    id TEXT PRIMARY KEY,
    actor TEXT,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_sync_activity_actor ON sync_activity(actor)`);
}

function rowsOf(db: Awaited<ReturnType<typeof getDb>>, sql: string, params: unknown[] = []): Row[] {
  const stmt = db.prepare(sql);
  stmt.bind(params as never[]);
  const out: Row[] = [];
  while (stmt.step()) out.push(stmt.getAsObject() as Row);
  stmt.free();
  return out;
}

const newId = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/* ── Notifications ─────────────────────────────────────────────────────── */

export interface NotificationInput extends Row {
  id?: string;
  user?: string;
  message?: string;
  title?: string;
  read?: boolean;
  date?: string;
  dedupeKey?: string;
}

/** Store a notification. Same id or same dedupe key twice is stored once. */
export async function addNotification(input: NotificationInput, createdBy?: string): Promise<{ ok: boolean; id: string; duplicate?: boolean }> {
  const db = await getDb();
  ensureTables(db);
  const id = String(input.id || newId('NOTIF')).slice(0, 120);
  const date = typeof input.date === 'string' && input.date ? input.date : new Date().toISOString();
  const record = { ...input, id, date, read: Boolean(input.read) };
  let json = JSON.stringify(record);
  if (json.length > MAX_BODY_CHARS) json = JSON.stringify({ ...record, message: String(record.message || '').slice(0, 2000) });
  const dedupe = input.dedupeKey ? String(input.dedupeKey).slice(0, 200) : null;
  const before = rowsOf(db, `SELECT COUNT(*) AS n FROM sync_notifications`)[0]?.n as number;
  db.run(
    `INSERT OR IGNORE INTO sync_notifications (id, recipient, data, read, created_at, created_by, dedupe_key) VALUES (?,?,?,?,?,?,?)`,
    [id, input.user ? String(input.user) : null, json, record.read ? 1 : 0, date, createdBy || null, dedupe],
  );
  const after = rowsOf(db, `SELECT COUNT(*) AS n FROM sync_notifications`)[0]?.n as number;
  if (after > MAX_NOTIFICATIONS) {
    db.run(`DELETE FROM sync_notifications WHERE id IN (SELECT id FROM sync_notifications WHERE read = 1 ORDER BY created_at ASC LIMIT ?)`, [after - MAX_NOTIFICATIONS]);
  }
  if (after !== before) saveDb();
  return { ok: true, id, duplicate: after === before };
}

/** The latest `limit`, oldest first. `all` is for organisation-level access; everyone else sees their own. */
export async function listNotifications(username: string, all: boolean, limit = 500): Promise<Row[]> {
  const db = await getDb();
  ensureTables(db);
  const rows = all
    ? rowsOf(db, `SELECT data, read, read_at FROM sync_notifications ORDER BY created_at DESC LIMIT ?`, [limit])
    : rowsOf(db, `SELECT data, read, read_at FROM sync_notifications WHERE recipient = ? ORDER BY created_at DESC LIMIT ?`, [username, limit]);
  // Oldest first, as the in-memory list returned them, so screens keep their order.
  return rows.reverse().map(r => {
    let obj: Row = {};
    try { obj = JSON.parse(String(r.data)); } catch { /* skip a damaged row */ }
    return { ...obj, read: Number(r.read) === 1, ...(r.read_at ? { readAt: r.read_at } : {}) };
  });
}

/** Mark the caller's own notifications as read: the given ids, or all of them. */
export async function markNotificationsRead(username: string, ids: string[] | 'all'): Promise<number> {
  const db = await getDb();
  ensureTables(db);
  const now = new Date().toISOString();
  if (ids === 'all') {
    db.run(`UPDATE sync_notifications SET read = 1, read_at = ? WHERE recipient = ? AND read = 0`, [now, username]);
  } else {
    const clean = ids.map(String).filter(Boolean).slice(0, 500);
    if (!clean.length) return 0;
    db.run(
      `UPDATE sync_notifications SET read = 1, read_at = ? WHERE recipient = ? AND read = 0 AND id IN (${clean.map(() => '?').join(',')})`,
      [now, username, ...clean],
    );
  }
  const changed = db.getRowsModified();
  if (changed) saveDb();
  return changed;
}

/* ── Activity feed (the sync audit shown on home and in modules) ──────── */

export async function addActivity(input: Row, actor: string, ip: string): Promise<void> {
  const db = await getDb();
  ensureTables(db);
  const id = String(input.id || newId('ACT')).slice(0, 120);
  const record: Row = { ...input, id, user: actor, ip, time: new Date().toISOString() };
  let json = JSON.stringify(record);
  if (json.length > MAX_BODY_CHARS) json = JSON.stringify({ ...record, details: String(record.details || '').slice(0, 2000) });
  db.run(`INSERT OR IGNORE INTO sync_activity (id, actor, data, created_at) VALUES (?,?,?,?)`, [id, actor, json, String(record.time)]);
  const n = rowsOf(db, `SELECT COUNT(*) AS n FROM sync_activity`)[0]?.n as number;
  if (n > MAX_ACTIVITY) db.run(`DELETE FROM sync_activity WHERE id IN (SELECT id FROM sync_activity ORDER BY created_at ASC LIMIT ?)`, [n - MAX_ACTIVITY]);
  saveDb();
}

export async function listActivity(limit = 2000): Promise<Row[]> {
  const db = await getDb();
  ensureTables(db);
  return rowsOf(db, `SELECT data FROM sync_activity ORDER BY created_at DESC LIMIT ?`, [limit]).reverse().map(r => {
    try { return JSON.parse(String(r.data)); } catch { return {}; }
  });
}
