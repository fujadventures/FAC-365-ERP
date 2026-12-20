import { AsyncLocalStorage } from 'node:async_hooks';
import type { Database as SqlJsDatabase } from 'sql.js';

/**
 * Field-level change history (B4b, Dec 2026).
 *
 * Every write that goes through `upsert`, `remove` or the request store, made
 * inside a signed-in API request, records one row per changed field: who,
 * on whose behalf (out of office), when, the old value and the new value.
 *
 * The actor comes from the request's own context (set by authenticate), so a
 * route does not have to pass it. Writes outside a signed-in request (start-up
 * seeding, background sync jobs) are not recorded here; they keep their own logs.
 */

export interface ChangeActor {
  user: string | null;
  onBehalfOf: string | null;
}

const g = globalThis as unknown as { __erpChangeActor?: AsyncLocalStorage<ChangeActor> };
const store = (g.__erpChangeActor ??= new AsyncLocalStorage<ChangeActor>());

/**
 * Start a fresh actor holder for this request. Must be called synchronously at
 * the very top of the authenticate functions (before any await), so the holder
 * is visible to the route that called them.
 */
export function beginChangeContext(): ChangeActor {
  const holder: ChangeActor = { user: null, onBehalfOf: null };
  store.enterWith(holder);
  return holder;
}

export const currentChangeActor = (): ChangeActor | undefined => store.getStore();
/** Whose authority the current request is using (out of office), if not the actor's own. */
export async function currentOnBehalfOf(): Promise<string | null> { return store.getStore()?.onBehalfOf ?? null; }

/** Called when a decision is taken while covering for someone (out of office). */
export function markOnBehalfOf(username: string | null) {
  const s = store.getStore();
  if (s) s.onBehalfOf = username;
}

/* Tables that are logs, caches or security material themselves. */
const SKIP_TABLES = new Set([
  'audit_changes', 'audit_logs', 'sync_notifications', 'sync_activity', 'approval_sla_runs',
  'sessions', 'login_attempts', 'rate_limits', 'document_numbers', 'document_number_series',
  'data_stamps', 'kv_cache', 'search_index',
]);
/* Fields whose values are never copied into the history. */
const SECRET_FIELD = /pass(word)?|secret|token|mfa|otp|hash|salt|apikey|api_key|private/i;
/* Fields that change on every save and carry no business meaning. */
const NOISE_FIELD = /^(updatedAt|updated_at|lastModified|modifiedAt|syncedAt|version|rowVersion|_rev)$/;
const MAX_VALUE = 500;
const MAX_ROWS = 100000;

function show(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  let text: string;
  if (typeof value === 'string') text = value;
  else if (typeof value === 'number' || typeof value === 'boolean') text = String(value);
  else if (value instanceof Uint8Array) return '[file]';
  else { try { text = JSON.stringify(value); } catch { text = String(value); } }
  if (/^data:[^;]+;base64,/.test(text) || text.length > 20000) return '[file or long content]';
  return text.length > MAX_VALUE ? text.slice(0, MAX_VALUE) + '…' : text;
}

/** Stored values are often JSON text; compare them by meaning, not by spelling. */
function norm(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'string') {
    const t = value.trim();
    if ((t.startsWith('{') && t.endsWith('}')) || (t.startsWith('[') && t.endsWith(']'))) {
      try { return JSON.stringify(JSON.parse(t)); } catch { return t; }
    }
    return value;
  }
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (typeof value === 'number') return String(value);
  try { return JSON.stringify(value); } catch { return String(value); }
}

let ensured = new WeakSet<object>();
function ensure(db: SqlJsDatabase) {
  if (ensured.has(db)) return;
  db.run(`CREATE TABLE IF NOT EXISTS audit_changes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, actor TEXT, on_behalf_of TEXT,
    entity TEXT NOT NULL, record_id TEXT NOT NULL, op TEXT NOT NULL, field TEXT,
    old_value TEXT, new_value TEXT)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_audit_changes_record ON audit_changes(entity, record_id)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_audit_changes_actor ON audit_changes(actor)`);
  ensured.add(db);
}
/** Tests use a fresh database per case. */
export function resetChangeLogCache() { ensured = new WeakSet<object>(); }

export function shouldRecord(table: string): boolean {
  const s = store.getStore();
  return !!s?.user && !SKIP_TABLES.has(table);
}

/**
 * Record the difference between `before` and `after` for one record.
 * `after` may be a partial row (an update of some fields): only the fields it
 * carries are compared. `after === null` records a deletion.
 */
export function recordChanges(
  db: SqlJsDatabase, entity: string, recordId: string,
  before: Record<string, unknown> | null, after: Record<string, unknown> | null,
): number {
  const s = store.getStore();
  if (!s?.user || SKIP_TABLES.has(entity) || !recordId) return 0;
  try {
    ensure(db);
    const at = new Date().toISOString();
    const rows: [string, string | null, string | null, string | null][] = [];
    if (!before && after) {
      rows.push(['create', null, null, null]);
    } else if (before && !after) {
      rows.push(['delete', null, show(Object.fromEntries(Object.entries(before).filter(([k]) => !SECRET_FIELD.test(k)))), null]);
    } else if (before && after) {
      for (const key of Object.keys(after)) {
        if (key === 'id' || NOISE_FIELD.test(key)) continue;
        const a = before[key], b = after[key];
        if (b === undefined || norm(a) === norm(b)) continue;
        if (SECRET_FIELD.test(key)) rows.push(['update', key, a ? '[hidden]' : null, b ? '[hidden]' : null]);
        else rows.push(['update', key, show(a), show(b)]);
      }
    }
    for (const [op, field, oldV, newV] of rows) {
      db.run(`INSERT INTO audit_changes (at, actor, on_behalf_of, entity, record_id, op, field, old_value, new_value) VALUES (?,?,?,?,?,?,?,?,?)`,
        [at, s.user, s.onBehalfOf, entity, recordId, op, field, oldV, newV]);
    }
    if (rows.length && Math.random() < 0.01) {
      db.run(`DELETE FROM audit_changes WHERE id <= (SELECT MAX(id) FROM audit_changes) - ?`, [MAX_ROWS]);
    }
    return rows.length;
  } catch {
    return 0; // history must never block the business write
  }
}

export interface ChangeRow {
  id: number; at: string; actor: string | null; onBehalfOf: string | null;
  entity: string; recordId: string; op: string; field: string | null; oldValue: string | null; newValue: string | null;
}

export function listChanges(db: SqlJsDatabase, filter: { entity?: string; recordId?: string; actor?: string; limit?: number; offset?: number }): ChangeRow[] {
  ensure(db);
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (filter.entity) { where.push('entity = ?'); params.push(filter.entity); }
  if (filter.recordId) { where.push('record_id = ?'); params.push(filter.recordId); }
  if (filter.actor) { where.push('(actor = ? OR on_behalf_of = ?)'); params.push(filter.actor, filter.actor); }
  params.push(Math.min(Math.max(filter.limit ?? 200, 1), 1000), Math.max(filter.offset ?? 0, 0));
  const stmt = db.prepare(`SELECT * FROM audit_changes ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT ? OFFSET ?`);
  stmt.bind(params);
  const out: ChangeRow[] = [];
  while (stmt.step()) {
    const r = stmt.getAsObject() as Record<string, unknown>;
    out.push({
      id: Number(r.id), at: String(r.at), actor: r.actor ? String(r.actor) : null, onBehalfOf: r.on_behalf_of ? String(r.on_behalf_of) : null,
      entity: String(r.entity), recordId: String(r.record_id), op: String(r.op), field: r.field ? String(r.field) : null,
      oldValue: r.old_value === null ? null : String(r.old_value), newValue: r.new_value === null ? null : String(r.new_value),
    });
  }
  stmt.free();
  return out;
}
