import type { Database as SqlJsDatabase } from 'sql.js';
import { getDb, saveDb } from '@/lib/db';

/*
 * Server-side session revocation that survives a restart.
 *
 * - auth_revoked_tokens: one row per signed-out token (by its nonce), kept
 *   until the token would have expired anyway.
 * - auth_session_resets: a per-user cut-off. Any token issued before it is
 *   refused, which is how a password change signs the account out everywhere.
 *
 * The in-memory map in auth.ts stays as a fast first check; these tables are
 * the durable copy.
 */

const ready = new WeakSet<SqlJsDatabase>();

function ensure(db: SqlJsDatabase): void {
  if (ready.has(db)) return;
  db.run('CREATE TABLE IF NOT EXISTS auth_revoked_tokens (nonce TEXT PRIMARY KEY, expiresAt INTEGER NOT NULL)');
  db.run('CREATE TABLE IF NOT EXISTS auth_session_resets (username TEXT PRIMARY KEY, notBefore INTEGER NOT NULL)');
  ready.add(db);
}

export async function persistRevocation(nonce: string, expiresAt: number): Promise<void> {
  if (!nonce) return;
  const db = await getDb();
  ensure(db);
  db.run('DELETE FROM auth_revoked_tokens WHERE expiresAt < ?', [Date.now()]);
  db.run('INSERT OR REPLACE INTO auth_revoked_tokens (nonce, expiresAt) VALUES (?, ?)', [nonce, expiresAt]);
  saveDb();
}

export async function isRevokedPersisted(nonce: string): Promise<boolean> {
  if (!nonce) return false;
  const db = await getDb();
  ensure(db);
  const res = db.exec('SELECT 1 FROM auth_revoked_tokens WHERE nonce = ? LIMIT 1', [nonce]);
  return res.length > 0 && res[0].values.length > 0;
}

/** Tokens issued before this time (ms) are refused. 0 when no reset is recorded. */
export async function sessionsNotBefore(username: string): Promise<number> {
  const db = await getDb();
  ensure(db);
  const res = db.exec('SELECT notBefore FROM auth_session_resets WHERE username = ? LIMIT 1', [username]);
  return res.length && res[0].values.length ? Number(res[0].values[0][0]) || 0 : 0;
}

/** Sign an account out of every session, for example after a password change. */
export async function resetSessions(username: string): Promise<void> {
  const db = await getDb();
  ensure(db);
  db.run('INSERT OR REPLACE INTO auth_session_resets (username, notBefore) VALUES (?, ?)', [username, Date.now()]);
  saveDb();
}
