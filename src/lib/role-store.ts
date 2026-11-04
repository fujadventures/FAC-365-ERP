import { getDb, saveDb } from '@/lib/db';

/**
 * Role + permission store (erp_roles). Permissions are stored as JSON:
 *   { "*": ["view","create",...], "finance": ["view","approve"], ... }
 * The "*" key grants the listed actions on every module.
 */
const TABLE = 'erp_roles';

export const PERM_ACTIONS = ['view', 'create', 'edit', 'delete', 'approve', 'export', 'config'] as const;
export type PermAction = typeof PERM_ACTIONS[number];

export type RolePermissions = Record<string, PermAction[]>;

export interface Role {
  id: string;
  name: string;
  description: string;
  permissions: RolePermissions;
  isSystem: boolean;
  updatedAt: string;
}

function parsePerms(s: unknown): RolePermissions {
  try {
    const o = JSON.parse(String(s || '{}'));
    return o && typeof o === 'object' ? o as RolePermissions : {};
  } catch { return {}; }
}

function sanitizePermissions(input: unknown): RolePermissions {
  const out: RolePermissions = {};
  if (!input || typeof input !== 'object') return out;
  for (const [mod, actions] of Object.entries(input as Record<string, unknown>)) {
    if (!mod || mod === '__proto__' || mod === 'constructor') continue;
    if (!Array.isArray(actions)) continue;
    const clean = actions.map(String).filter(a => (PERM_ACTIONS as readonly string[]).includes(a));
    if (clean.length) out[mod] = clean as PermAction[];
  }
  return out;
}

function toRole(o: Record<string, unknown>): Role {
  return {
    id: String(o.id || ''),
    name: String(o.name || ''),
    description: String(o.description || ''),
    permissions: parsePerms(o.permissions),
    isSystem: Number(o.isSystem) === 1 || o.isSystem === true,
    updatedAt: String(o.updatedAt || ''),
  };
}

async function ensureSeeded(): Promise<void> {
  const db = await getDb();
  let n = 0;
  try { const r = db.exec(`SELECT COUNT(*) FROM ${TABLE}`); n = r.length ? Number(r[0].values[0][0]) : 0; } catch { return; }
  if (n > 0) return;
  const now = new Date().toISOString();
  const all = JSON.stringify({ '*': [...PERM_ACTIONS] });
  const rows: [string, string, string, string, number][] = [
    ['super-admin', 'Super Admin', 'Full system access', all, 1],
    ['manager', 'Manager', 'Department manager', JSON.stringify({}), 1],
    ['employee', 'Employee', 'Standard employee', JSON.stringify({}), 1],
  ];
  for (const r of rows) {
    try {
      db.run(`INSERT OR IGNORE INTO ${TABLE} (id,name,description,permissions,isSystem,updatedAt) VALUES (?,?,?,?,?,?)`, [...r, now]);
    } catch (e) { console.error('[role-store] seed failed', e); }
  }
  saveDb();
}

export async function listRoles(): Promise<Role[]> {
  await ensureSeeded();
  const db = await getDb();
  const out: Role[] = [];
  try {
    const res = db.exec(`SELECT * FROM ${TABLE} ORDER BY isSystem DESC, name ASC`);
    if (res.length) {
      const cols = res[0].columns;
      for (const v of res[0].values) {
        const o: Record<string, unknown> = {};
        cols.forEach((c, i) => { o[c] = v[i]; });
        out.push(toRole(o));
      }
    }
  } catch (e) { console.error('[role-store] list failed', e); }
  return out;
}

export async function getRole(id: string): Promise<Role | null> {
  const all = await listRoles();
  return all.find(r => r.id === id) || null;
}

export async function getRoleByName(nameOrId: string): Promise<Role | null> {
  const all = await listRoles();
  const key = String(nameOrId || '').toLowerCase();
  return all.find(r => r.id.toLowerCase() === key || r.name.toLowerCase() === key) || null;
}

export async function upsertRole(input: { id?: string; name: string; description?: string; permissions?: unknown }): Promise<{ ok: boolean; error?: string; role?: Role }> {
  await ensureSeeded();
  const name = String(input.name || '').trim();
  if (!name) return { ok: false, error: 'Role name is required' };
  const id = String(input.id || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')).trim();
  if (!id) return { ok: false, error: 'Invalid role id' };

  const existing = await getRole(id);
  if (existing?.isSystem && existing.name !== name && id === existing.id) {
    // system roles keep their identity but may have permissions/description updated
  }
  const perms = sanitizePermissions(input.permissions);
  const db = await getDb();
  try {
    db.run(
      `INSERT INTO ${TABLE} (id,name,description,permissions,isSystem,updatedAt) VALUES (?,?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, description=excluded.description, permissions=excluded.permissions, updatedAt=excluded.updatedAt`,
      [id, name, String(input.description || ''), JSON.stringify(perms), existing?.isSystem ? 1 : 0, new Date().toISOString()]
    );
    saveDb();
    return { ok: true, role: (await getRole(id)) || undefined };
  } catch (e) {
    console.error('[role-store] upsert failed', e);
    return { ok: false, error: 'Save failed (role name may already exist)' };
  }
}

export async function deleteRole(id: string): Promise<{ ok: boolean; error?: string }> {
  await ensureSeeded();
  const role = await getRole(id);
  if (!role) return { ok: false, error: 'Role not found' };
  if (role.isSystem) return { ok: false, error: 'System roles cannot be deleted' };
  const db = await getDb();
  try {
    const r = db.exec(`SELECT COUNT(*) FROM erp_users WHERE role = ?`, [role.name]);
    const used = r.length ? Number(r[0].values[0][0]) : 0;
    if (used > 0) return { ok: false, error: `Role is assigned to ${used} user(s)` };
  } catch { /* erp_users may not exist yet */ }
  try {
    db.run(`DELETE FROM ${TABLE} WHERE id = ?`, [id]);
    saveDb();
    return { ok: true };
  } catch (e) {
    console.error('[role-store] delete failed', e);
    return { ok: false, error: 'Delete failed' };
  }
}

/** Core authorization primitive used by API guards. */
export async function roleHasPermission(roleNameOrId: string, moduleId: string, action: PermAction): Promise<boolean> {
  const role = await getRoleByName(roleNameOrId);
  if (!role) return false;
  const perms = role.permissions || {};
  const global = perms['*'] || [];
  if (global.includes(action)) return true;
  const mod = perms[moduleId] || [];
  return mod.includes(action);
}