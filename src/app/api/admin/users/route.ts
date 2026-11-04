import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getUsers, saveUser, setUserPassword, deleteUser } from '@/lib/user-store';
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
    const username = String(body?.username || '').trim();
    const name = String(body?.name || '').trim();
    if (!username || !name) {
      return NextResponse.json({ ok: false, error: 'Username and name are required' }, { status: 400 });
    }
    const dbUsers = await getUsers().catch(() => []);
    const existing = dbUsers.find(u => u.username === username);
    const isNew = !existing;
    if (isNew && !body?.password) {
      return NextResponse.json({ ok: false, error: 'Password is required for new users' }, { status: 400 });
    }
    const user = {
      id: existing?.id || `u_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      username,
      password: existing?.password || '',
      name,
      role: String(body?.role || 'Employee'),
      dept: String(body?.dept || ''),
      email: String(body?.email || ''),
      status: String(body?.status || 'Active'),
      lastLogin: existing?.lastLogin || null,
      avatar: String(body?.avatar || name.charAt(0).toUpperCase()),
      managerUsername: body?.managerUsername ? String(body.managerUsername) : undefined,
      mfaSecret: existing?.mfaSecret,
      mfaEnabled: existing?.mfaEnabled,
    };
    const ok = await saveUser(user);
    if (!ok) return NextResponse.json({ ok: false, error: 'Save failed' }, { status: 500 });
    if (body?.password) {
      const hashed = await hashPassword(String(body.password));
      await setUserPassword(username, hashed);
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