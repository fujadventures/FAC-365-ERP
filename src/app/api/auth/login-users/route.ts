import { NextResponse } from 'next/server';
import { getUsers } from '@/lib/user-store';
import { USERS } from '@/data/users';
import { checkRateLimit } from '@/lib/rate-limiter';

export const dynamic = 'force-dynamic';

/**
 * Sign-in picker: the login screen lists the accounts so a person can choose
 * their own name instead of typing a username.
 *
 * It is reachable before sign-in, so it returns the minimum that makes the
 * picker usable: a username and a name. Roles and departments used to travel
 * with it, which handed anyone standing at the door a map of who approves
 * what. Requests are rate limited for the same reason.
 */
export async function GET() {
  if (!checkRateLimit('login-users', 120)) {
    return NextResponse.json({ error: 'Too many requests. Try again in a minute.' }, { status: 429 });
  }
  const dbUsers = await getUsers().catch(() => []);
  const merged = new Map<string, { username: string; name: string; role?: string; dept?: string; avatar?: string; status: string }>();
  for (const u of dbUsers) {
    merged.set(u.username, {
      username: u.username,
      name: u.name || u.username,
      role: u.role || 'Employee',
      dept: u.dept || '',
      avatar: u.avatar || '',
      status: u.status || 'Active',
    });
  }
  for (const u of USERS) {
    if (!merged.has(u.username)) {
      merged.set(u.username, {
        username: u.username,
        name: u.name,
        status: u.status || 'Active',
      } as never);
    }
  }
  const users = [...merged.values()]
    .filter(u => !u.status || u.status === 'Active')
    .map(({ username, name }) => ({ username, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return NextResponse.json({ ok: true, users });
}
