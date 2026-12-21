import { getDb, saveDb } from '@/lib/db';
import type { SystemUser } from '@/types';

/**
 * ERP account directory.
 *
 * This is the only surviving piece of the former admin panel: the ERP login
 * flow needs a server-side user table so accounts created earlier keep
 * working. Everything else (departments, modules, menus, roles, workflows,
 * settings, master data, custom fields, audit, metadata) was removed with the
 * panel.
 */

const TABLE = 'erp_users';

async function ensureUserTable(): Promise<void> {
  const db = await getDb();
  try {
    db.run(`CREATE TABLE IF NOT EXISTS ${TABLE} (
      id TEXT PRIMARY KEY, username TEXT UNIQUE, password TEXT, name TEXT, role TEXT,
      dept TEXT, email TEXT, status TEXT, lastLogin TEXT, avatar TEXT,
      managerUsername TEXT, mfaSecret TEXT, mfaEnabled INTEGER DEFAULT 0, updatedAt TEXT
    );`);
  } catch { /* table already present */ }
  try { db.run(`ALTER TABLE ${TABLE} ADD COLUMN mfaSecret TEXT;`); } catch {}
  try { db.run(`ALTER TABLE ${TABLE} ADD COLUMN mfaEnabled INTEGER DEFAULT 0;`); } catch {}
  try { db.run(`ALTER TABLE ${TABLE} ADD COLUMN managerUsername TEXT;`); } catch {}
}

/** Rename the legacy admin_users table on first use so no panel data is left behind. */
async function migrateLegacyTable(): Promise<void> {
  const db = await getDb();
  let hasLegacy = false;
  try { db.run('SELECT 1 FROM admin_users LIMIT 1;'); hasLegacy = true; } catch { hasLegacy = false; }
  if (!hasLegacy) return;
  try {
    const res = db.exec('SELECT COUNT(*) FROM admin_users');
    const count = res.length ? Number(res[0].values[0][0]) : 0;
    db.run(`INSERT OR IGNORE INTO ${TABLE} (id, username, password, name, role, dept, email, status, lastLogin, avatar, managerUsername, mfaSecret, mfaEnabled, updatedAt)
      SELECT id, username, password, name, role, dept, email, status, lastLogin, avatar, NULL, mfaSecret, mfaEnabled, updatedAt FROM admin_users;`);
    db.run('DROP TABLE admin_users;');
    saveDb();
    console.log(`[user-store] migrated ${count} account(s) out of admin_users`);
  } catch (e) {
    console.log('[user-store] legacy migration skipped:', e instanceof Error ? e.message : e);
  }
}

let _ready = false;

async function ensure(): Promise<void> {
  if (_ready) return;
  await ensureUserTable();
  await migrateLegacyTable();
  _ready = true;
}

function toUser(row: Record<string, unknown>): SystemUser {
  return {
    id: String(row.id || ''),
    username: String(row.username || ''),
    password: String(row.password || ''),
    name: String(row.name || ''),
    role: String(row.role || 'Employee'),
    dept: String(row.dept || ''),
    email: String(row.email || ''),
    status: String(row.status || 'Active'),
    lastLogin: row.lastLogin ? String(row.lastLogin) : null,
    avatar: String(row.avatar || ''),
    managerUsername: row.managerUsername ? String(row.managerUsername) : undefined,
    mfaSecret: row.mfaSecret ? String(row.mfaSecret) : undefined,
    mfaEnabled: row.mfaEnabled ? Boolean(row.mfaEnabled) : undefined,
  };
}

export async function getUsers(): Promise<SystemUser[]> {
  await ensure();
  const db = await getDb();
  const res = db.exec(`SELECT * FROM ${TABLE} ORDER BY username ASC`);
  if (!res.length) return [];
  const { columns, values } = res[0];
  return values.map(row => {
    const o: Record<string, unknown> = {};
    columns.forEach((c, i) => { o[c] = row[i]; });
    return toUser(o);
  });
}

export async function getUserByUsername(username: string): Promise<SystemUser | null> {
  await ensure();
  const db = await getDb();
  try {
    const res = db.exec(`SELECT * FROM ${TABLE} WHERE username = ? LIMIT 1`, [username]);
    if (!res.length || !res[0].values.length) return null;
    const { columns, values } = res[0];
    const o: Record<string, unknown> = {};
    columns.forEach((c, i) => { o[c] = values[0][i]; });
    return toUser(o);
  } catch {
    return null;
  }
}

export async function getUserById(id: string): Promise<SystemUser | null> {
  await ensure();
  const db = await getDb();
  try {
    const res = db.exec(`SELECT * FROM ${TABLE} WHERE id = ? LIMIT 1`, [id]);
    if (!res.length || !res[0].values.length) return null;
    const { columns, values } = res[0];
    const o: Record<string, unknown> = {};
    columns.forEach((c, i) => { o[c] = values[0][i]; });
    return toUser(o);
  } catch {
    return null;
  }
}

export async function saveUser(user: SystemUser): Promise<boolean> {
  await ensure();
  const db = await getDb();
  try {
    db.run(
      `INSERT INTO ${TABLE} (id, username, password, name, role, dept, email, status, lastLogin, avatar, managerUsername, mfaSecret, mfaEnabled, updatedAt)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(username) DO UPDATE SET name=excluded.name, role=excluded.role, dept=excluded.dept,
         email=excluded.email, status=excluded.status, avatar=excluded.avatar,
         managerUsername=excluded.managerUsername, mfaEnabled=excluded.mfaEnabled, updatedAt=excluded.updatedAt`,
      [user.id, user.username, user.password || '', user.name, user.role, user.dept, user.email,
        user.status, user.lastLogin, user.avatar, user.managerUsername || null,
        user.mfaSecret || null, user.mfaEnabled ? 1 : 0, new Date().toISOString()]
    );
    saveDb();
    return true;
  } catch {
    return false;
  }
}

export async function setUserPassword(username: string, hashed: string): Promise<boolean> {
  await ensure();
  const db = await getDb();
  try {
    db.run(`UPDATE ${TABLE} SET password = ?, updatedAt = ? WHERE username = ?`, [hashed, new Date().toISOString(), username]);
    // A built-in account with no erp_users row matches nothing. Report that
    // instead of claiming success.
    if (db.getRowsModified() === 0) return false;
    saveDb();
    return true;
  } catch {
    return false;
  }
}

export async function setUserLastLogin(username: string, when: string): Promise<void> {
  await ensure();
  const db = await getDb();
  try {
    db.run(`UPDATE ${TABLE} SET lastLogin = ? WHERE username = ?`, [when, username]);
    saveDb();
  } catch { /* non critical */ }
}

export async function setUserMfa(username: string, secret: string, enabled: boolean): Promise<boolean> {
  await ensure();
  const db = await getDb();
  try {
    db.run(`UPDATE ${TABLE} SET mfaSecret = ?, mfaEnabled = ? WHERE username = ?`, [secret, enabled ? 1 : 0, username]);
    if (db.getRowsModified() === 0) return false;
    saveDb();
    return true;
  } catch {
    return false;
  }
}

/**
 * Login history. The admin panel's dedicated login log table was removed with
 * the panel, so sign-in events now land in the ERP audit trail.
 */
export async function recordLogin(
  username: string, ip: string, userAgent: string, success: boolean, reason: string, mfa = false
): Promise<void> {
  try {
    const db = await getDb();
    db.run(
      `INSERT INTO audit_logs (id, action, user, date, details, module) VALUES (?,?,?,?,?,?)`,
      [
        `login-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        success ? 'Login Success' : 'Login Failed',
        username,
        new Date().toISOString(),
        `${reason}${mfa ? ' [mfa]' : ''} | ip=${ip} | ua=${String(userAgent).slice(0, 160)}`,
        'Authentication',
      ]
    );
    saveDb();
  } catch { /* auditing must never block a login */ }
}

export async function deleteUser(username: string): Promise<boolean> {
  await ensure();
  const db = await getDb();
  try {
    db.run(`DELETE FROM ${TABLE} WHERE username = ?`, [username]);
    saveDb();
    return true;
  } catch {
    return false;
  }
}