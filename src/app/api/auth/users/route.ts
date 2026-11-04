import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { getUsers } from '@/lib/user-store';
import { USERS } from '@/data/users';

export const dynamic = 'force-dynamic';

/**
 * Staff directory for an authenticated session.
 *
 * This used to be public, which exposed every employee's name, department and
 * role to anyone who could reach the port. It is now token-gated; the sign-in
 * screen uses a username field instead of a dropdown.
 *
 * Only non-sensitive fields are returned and credentials are never included.
 */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const dbUsers = await getUsers().catch(() => []);

  const merged = new Map<string, { username: string; name: string; dept: string; role: string }>();
  const add = (u: { username?: string; name?: string; dept?: string; role?: string; status?: string } | null) => {
    if (!u || !u.username || (u.status && u.status !== 'Active')) return;
    if (!merged.has(u.username)) {
      merged.set(u.username, {
        username: u.username,
        name: u.name || u.username,
        dept: u.dept || '',
        role: u.role || '',
      });
    }
  };
  dbUsers.forEach(add);
  USERS.filter(u => u.status === 'Active').forEach(add);

  const list = Array.from(merged.values())
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, 200);

  return NextResponse.json({ ok: true, users: list });
}
