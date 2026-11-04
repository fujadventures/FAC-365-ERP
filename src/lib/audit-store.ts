import { getDb, saveDb } from '@/lib/db';

/**
 * Persistent, append-only administrative audit trail (admin_audit_logs).
 * Every administrative action should be recorded here. Secrets (passwords,
 * tokens) must never be written to `details`.
 */
const TABLE = 'admin_audit_logs';

export interface AuditEvent {
  id: string;
  action: string;
  actor: string;
  module: string;
  target: string;
  details: string;
  ip: string;
  date: string;
}

export interface AuditInput {
  action: string;
  actor?: string;
  module?: string;
  target?: string;
  details?: string;
  ip?: string;
}

export interface AuditQuery {
  q?: string;
  module?: string;
  actor?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

function rid(): string {
  return 'aud-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

export async function writeAudit(e: AuditInput): Promise<void> {
  try {
    const db = await getDb();
    db.run(
      `INSERT INTO ${TABLE} (id, action, actor, module, target, details, ip, date) VALUES (?,?,?,?,?,?,?,?)`,
      [rid(), String(e.action || 'unknown'), String(e.actor || 'system'), String(e.module || ''),
       String(e.target || ''), String(e.details || ''), String(e.ip || ''), new Date().toISOString()]
    );
    saveDb();
  } catch (err) {
    // Auditing must never break the primary operation.
    console.error('[audit-store] write failed', err);
  }
}

export async function queryAudit(q: AuditQuery = {}): Promise<{ rows: AuditEvent[]; total: number }> {
  const db = await getDb();
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (q.module) { where.push('module = ?'); params.push(q.module); }
  if (q.actor) { where.push('actor = ?'); params.push(q.actor); }
  if (q.from) { where.push('date >= ?'); params.push(q.from); }
  if (q.to) { where.push('date <= ?'); params.push(q.to); }
  if (q.q) {
    where.push('(action LIKE ? OR details LIKE ? OR target LIKE ? OR actor LIKE ?)');
    const like = `%${q.q}%`;
    params.push(like, like, like, like);
  }
  const clause = where.length ? ` WHERE ${where.join(' AND ')}` : '';
  const limit = Math.min(Math.max(Number(q.limit) || 100, 1), 500);
  const offset = Math.max(Number(q.offset) || 0, 0);
  try {
    const totalRes = db.exec(`SELECT COUNT(*) FROM ${TABLE}${clause}`, params);
    const total = totalRes.length ? Number(totalRes[0].values[0][0]) : 0;
    const res = db.exec(`SELECT * FROM ${TABLE}${clause} ORDER BY date DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);
    const rows: AuditEvent[] = [];
    if (res.length) {
      const cols = res[0].columns;
      for (const v of res[0].values) {
        const o: Record<string, unknown> = {};
        cols.forEach((c, i) => { o[c] = v[i]; });
        rows.push(o as unknown as AuditEvent);
      }
    }
    return { rows, total };
  } catch (e) {
    console.error('[audit-store] query failed', e);
    return { rows: [], total: 0 };
  }
}