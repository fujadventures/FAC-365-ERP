import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getUsers, saveUser, setUserPassword, deleteUser } from '@/lib/user-store';
import { resetSessions } from '@/lib/token-revocation';
import { USERS } from '@/data/users';
import { hashPassword } from '@/lib/crypto';
import { writeAudit } from '@/lib/audit-store';

export const dynamic = 'force-dynamic';

const ADMIN_ROLES = ['Super Admin'];

function publicUser(u: Record<string, unknown> & { source?: string }) {
  return {
    id: String(u.id || ''),
    username: String(u.username || ''),
    name: String(u.name || ''),
    role: String(u.role || 'Employee'),
    dept: String(u.dept || ''),
    email: String(u.email || ''),
    status: String(u.status || 'Active'),
    lastLogin: u.lastLogin ? String(u.lastLogin) : null,
    avatar: String(u.avatar || ''),
    mfaEnabled: !!u.mfaEnabled,
    managerUsername: u.managerUsername ? String(u.managerUsername) : '',
    source: u.source || 'db',
  };
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req, ADMIN_ROLES);
  if (auth instanceof NextResponse) return auth;
  const dbUsers = await getUsers().catch(() => []);
  const merged = new Map<string, Record<string, unknown> & { source: string }>();
  for (const u of dbUsers) merged.set(u.username, { ...u, source: 'db' });
  for (const u of USERS) {
    if (!merged.has(u.username)) merged.set(u.username, { ...u, source: 'static' });
  }
  const users = Array.from(merged.values())
    .map(publicUser)
    .sort((a, b) => a.name.localeCompare(b.name));
  return NextResponse.json({ ok: true, users });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req, ADMIN_ROLES);
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json();
    const username = String(body?.username || '').trim().slice(0, 64);
    const name = String(body?.name || '').trim().slice(0, 120);
    const role = String(body?.role || 'Employee').trim().slice(0, 40);
    const dept = String(body?.dept || '').trim().slice(0, 80);
    const email = String(body?.email || '').trim().slice(0, 160);
    const status = String(body?.status || 'Active').trim();
    const avatar = String(body?.avatar || name.charAt(0).toUpperCase()).trim().slice(0, 8);
    const managerUsername = body?.managerUsername ? String(body.managerUsername).trim().slice(0, 64) : undefined;
    const password = body?.password == null ? '' : String(body.password);
    if (!username || !name) {
      return NextResponse.json({ ok: false, error: 'Username and name are required' }, { status: 400 });
    }
    if (!/^[A-Za-z0-9._@-]+$/.test(username)) {
      return NextResponse.json({ ok: false, error: 'Username contains invalid characters' }, { status: 400 });
    }
    if (!['Active', 'Inactive'].includes(status)) {
      return NextResponse.json({ ok: false, error: 'Invalid status' }, { status: 400 });
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ ok: false, error: 'Invalid email address' }, { status: 400 });
    }
    const dbUsers = await getUsers().catch(() => []);
    const existing = dbUsers.find(u => u.username === username);
    const isNew = !existing;
    if (isNew && !password) {
      return NextResponse.json({ ok: false, error: 'Password is required for new users' }, { status: 400 });
    }
    if (password && (password.length < 10 || password.length > 128)) {
      return NextResponse.json({ ok: false, error: 'Password must be 10-128 characters' }, { status: 400 });
    }
    const user = {
      id: existing?.id || `u_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      username,
      password: existing?.password || '',
      name,
      role,
      dept,
      email,
      status,
      lastLogin: existing?.lastLogin || null,
      avatar,
      managerUsername,
      mfaSecret: existing?.mfaSecret,
      mfaEnabled: existing?.mfaEnabled,
    };
    const ok = await saveUser(user);
    if (!ok) return NextResponse.json({ ok: false, error: 'Save failed' }, { status: 500 });
    if (password) {
      const hashed = await hashPassword(password);
      if (!(await setUserPassword(username, hashed))) {
        return NextResponse.json({ ok: false, error: 'Password could not be saved' }, { status: 500 });
      }
      // A new password signs the account out of every existing session.
      await resetSessions(username);
    }
    await writeAudit({
      action: isNew ? 'user.create' : 'user.update', actor: auth.username, module: 'admin.users',
      target: username, details: isNew ? 'created user' : 'updated user profile',
      ip: req.headers.get('x-forwarded-for') || '',
    });
    return NextResponse.json({ ok: true, user: publicUser({ ...user, source: 'db' }) });
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request body' }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await authenticateCsrf(req, ADMIN_ROLES);
  if (auth instanceof NextResponse) return auth;
  const username = req.nextUrl.searchParams.get('username');
  if (!username) return NextResponse.json({ ok: false, error: 'username is required' }, { status: 400 });
  if (username === auth.username) {
    return NextResponse.json({ ok: false, error: 'You cannot delete your own account' }, { status: 400 });
  }
  if (USERS.some(u => u.username === username)) {
    return NextResponse.json({ ok: false, error: 'Built-in users cannot be deleted' }, { status: 400 });
  }
  const ok = await deleteUser(username);
  if (!ok) return NextResponse.json({ ok: false, error: 'Delete failed' }, { status: 500 });
  await writeAudit({
    action: 'user.delete', actor: auth.username, module: 'admin.users', target: username,
    details: 'deleted user account', ip: req.headers.get('x-forwarded-for') || '',
  });
  return NextResponse.json({ ok: true });
}