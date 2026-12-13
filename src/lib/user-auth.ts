import { getUserByUsername, getUsers, setUserPassword } from '@/lib/user-store';
import { hashPassword, verifyPassword } from '@/lib/crypto';
import { USERS } from '@/data/users';
import { LEGACY_PASSWORD_HASHES, adminPasswordOverride } from '@/lib/legacy-users';
import type { SystemUser } from '@/types';

/**
 * Single source of truth for ERP user resolution.
 *
 * Users created in the Super Admin Panel live in `admin_users`; the legacy
 * static USERS array is only a fallback so existing demo accounts keep working.
 * Every login path (SPA, token bridge) uses this module so an account
 * added to the directory can immediately sign in.
 */

export interface ResolvedUser {
  username: string;
  name: string;
  role: string;
  dept: string;
  email: string;
  avatar: string;
  status: string;
  mfaEnabled: boolean;
  mfaSecret: string;
  password: string;
  source: 'admin' | 'static';
}

interface RawAdminUser {
  username?: string; name?: string; role?: string; dept?: string; email?: string;
  avatar?: string; status?: string; mfaEnabled?: number; mfaSecret?: string; password?: string;
}

export async function resolveUser(username: string): Promise<ResolvedUser | null> {
  let admin: RawAdminUser | null = null;
  try {
    admin = (await getUserByUsername(username) as RawAdminUser | null) || null;
  } catch { admin = null; }

  if (admin && admin.username) {
    return {
      username: admin.username,
      name: admin.name || admin.username,
      role: admin.role || 'Employee',
      dept: admin.dept || '',
      email: admin.email || '',
      avatar: admin.avatar || '',
      status: admin.status || 'Active',
      mfaEnabled: admin.mfaEnabled === 1 || admin.mfaEnabled === (true as unknown as number),
      mfaSecret: admin.mfaSecret || '',
      password: admin.password || '',
      source: 'admin',
    };
  }

  const legacy = USERS.find(u => u.username === username);
  if (!legacy) return null;
  // Credentials are never part of the public profile array; they live only in
  // the server-only hash map. The admin override lets an operator rotate the
  // bootstrap password without editing source.
  const override = legacy.username === 'admin' ? adminPasswordOverride() : null;
  return {
    username: legacy.username,
    name: legacy.name,
    role: legacy.role,
    dept: legacy.dept,
    email: legacy.email,
    avatar: legacy.avatar || '',
    status: legacy.status || 'Active',
    mfaEnabled: !!legacy.mfaEnabled,
    mfaSecret: legacy.mfaSecret || '',
    password: override || LEGACY_PASSWORD_HASHES[legacy.username] || '',
    source: 'static',
  };
}

const HASHED = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

/**
 * Accepts both legacy plaintext passwords (existing installs) and bcrypt /
 * legacy-SHA256 hashes (anything the panel writes from now on).
 */
export async function checkUserPassword(user: ResolvedUser, password: string): Promise<boolean> {
  const stored = user.password || '';
  if (!stored) return false;

  if (HASHED.test(stored)) {
    return verifyPassword(password, stored);
  }

  // Legacy SHA-256 hashes: accept for compatibility, then upgrade to bcrypt.
  if (/^[0-9a-f]{64}$/i.test(stored)) {
    const ok = await verifyPassword(password, stored);
    if (ok) {
      try { await setUserPassword(user.username, await hashPassword(password)); } catch { /* upgrade best-effort */ }
    }
    return ok;
  }

  // Legacy plaintext rows: compare server-side only, then upgrade to bcrypt.
  const ok = stored === password;
  if (ok) {
    try { await setUserPassword(user.username, await hashPassword(password)); } catch { /* upgrade best-effort */ }
  }
  return ok;
}

export function isUserActive(user: ResolvedUser): boolean {
  return !user.status || user.status === 'Active';
}

/** Password field must never leave the server. */
export function publicUser(u: ResolvedUser) {
  return {
    username: u.username,
    name: u.name,
    role: u.role,
    dept: u.dept,
    email: u.email,
    avatar: u.avatar,
    status: u.status,
    mfaEnabled: !!u.mfaEnabled,
  };
}

export async function listResolvedUsernames(): Promise<string[]> {
  const names = new Set<string>();
  try {
    const db = await getUsers();
    for (const u of db) if (u.username) names.add(u.username);
  } catch { /* fall through */ }
  for (const u of USERS) names.add(u.username);
  return [...names];
}

/** Resolve a user into the ERP SystemUser shape used by server auth guards. */
export async function resolveSystemUser(username: string): Promise<SystemUser | null> {
  const u = await resolveUser(username);
  if (!u) return null;
  let lastLogin: string | null = null;
  try {
    const row = await getUserByUsername(username);
    lastLogin = row?.lastLogin ?? null;
  } catch { /* optional metadata */ }
  return {
    id: u.username,
    username: u.username,
    // Never carry the credential into request-scoped objects that routes may
    // serialise. Password checks use resolveUser + checkUserPassword.
    password: '',
    name: u.name,
    role: u.role,
    dept: u.dept,
    email: u.email,
    status: u.status,
    lastLogin,
    avatar: u.avatar,
    mfaSecret: u.mfaSecret || undefined,
    mfaEnabled: u.mfaEnabled,
  };
}