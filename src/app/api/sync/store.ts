import { recordChanges, shouldRecord } from '@/lib/change-log';
import { getDb, queryAll, queryById, upsert, remove, saveDb } from '@/lib/db';

// Notifications and the activity feed are stored in the database:
// see src/lib/notification-store.ts.

// Global + per-table data-revision stamps so the ERP frontend knows which
// server tables changed (Admin Panel edits, another user's session, etc.)
// and can re-pull only the tables that actually changed.
let _dataStamp = 0;
const _tableStamps: Record<string, number> = {};

export function bumpDataStamp(...tables: string[]): number {
  _dataStamp += 1;
  for (const t of tables) {
    _tableStamps[t] = (_tableStamps[t] || 0) + 1;
  }
  if (Object.keys(_tableStamps).length > 60) {
    const oldest = Object.keys(_tableStamps).shift();
    if (oldest) delete _tableStamps[oldest];
  }
  return _dataStamp;
}

export function getDataStamp(): { stamp: number; tables: string[]; perTable: Record<string, number> } {
  return { stamp: _dataStamp, tables: Object.keys(_tableStamps), perTable: { ..._tableStamps } };
}

// Database-backed requests (persistent)
export async function getAllRequests() {
  const db = await getDb();
  try {
    const stmt = db.exec(`SELECT id, data FROM requests ORDER BY rowid DESC`);
    if (!stmt.length) return [];
    const { columns, values } = stmt[0];
    return values.map(row => {
      const obj: Record<string, unknown> = {};
      columns.forEach((col, i) => {
        if (col === 'data') {
          try { Object.assign(obj, JSON.parse(row[i] as string)); } catch {}
        } else {
          obj[col] = row[i];
        }
      });
      return obj;
    });
  } catch { return []; }
}

export async function getRequestById(id: string) {
  const db = await getDb();
  try {
    const stmt = db.prepare(`SELECT id, data FROM requests WHERE id = ?`);
    stmt.bind([id]);
    if (!stmt.step()) { stmt.free(); return null; }
    const cols = stmt.getColumnNames();
    const vals = stmt.get();
    stmt.free();
    const obj: Record<string, unknown> = {};
    cols.forEach((col, i) => {
      if (col === 'data') {
        try { Object.assign(obj, JSON.parse(vals[i] as string)); } catch {}
      } else {
        obj[col] = vals[i];
      }
    });
    return obj;
  } catch { return null; }
}

export async function saveRequest(id: string, data: Record<string, unknown>) {
  const db = await getDb();
  try {
    // Read existing row
    let existing: string | null = null;
    const sel = db.prepare(`SELECT data FROM requests WHERE id = ?`);
    sel.bind([id]);
    if (sel.step()) { const r = sel.get(); existing = r[0] as string; }
    sel.free();
    // Merge existing data with new updates
    let merged = data;
    if (existing) {
      try { merged = { ...JSON.parse(existing), ...data }; } catch {}
    }
    const json = JSON.stringify(merged);
    db.run(`INSERT INTO requests (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = ?`, [id, json, json]);
    // Field-level history (B4b). History and comments are their own trail.
    if (shouldRecord('requests')) {
      let before: Record<string, unknown> | null = null;
      try { before = existing ? JSON.parse(existing) : null; } catch {}
      const { history: _h, comments: _c, ...fields } = data as Record<string, unknown>;
      recordChanges(db, 'requests', id, before, fields);
    }
    saveDb();
    return true;
  } catch { return false; }
}

export async function deleteRequest(id: string) {
  return deleteById('requests', id);
}

// Database-backed CRUD for persistent data
export async function getAll(table: string) {
  const db = await getDb();
  return queryAll(db, table);
}

export async function getById(table: string, id: string) {
  const db = await getDb();
  return queryById(db, table, id);
}

export async function createOrUpdate(table: string, data: Record<string, unknown>) {
  const db = await getDb();
  const result = upsert(db, table, data);
  saveDb();
  return result;
}

export async function deleteById(table: string, id: string) {
  const db = await getDb();
  const result = remove(db, table, id);
  saveDb();
  return result;
}
