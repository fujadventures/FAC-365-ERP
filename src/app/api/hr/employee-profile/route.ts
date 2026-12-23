import { NextResponse, type NextRequest } from 'next/server';
import { PROFILE_ACTIONS, profileLists, profileReach, profileSnapshot, profileSummary } from '@/lib/hr-profile';
import { projectCommand, projectRead, refuse } from '@/lib/project-records';

const DENIED = 'This profile is open to HR, the employee and their manager.';

/**
 * One employee's profile (`?id=`), HR's count of papers that need attention (`?summary=1`),
 * or what HR chooses from in the employee form (`?lists=1`).
 */
export async function GET(req: NextRequest) {
  return projectRead(req, async (db, { user, username }) => {
    const query = req.nextUrl.searchParams;
    const reach = await profileReach(db, { ...user, username });
    const lists = query.get('lists');
    if (lists || query.get('summary')) return reach.hr ? (lists ? profileLists(db) : profileSummary(db)) : NextResponse.json({ error: 'HR access is required.' }, { status: 403 });
    const id = query.get('id') || reach.own[0] || '';
    const can = reach.can(id);
    if (!can.open) return NextResponse.json({ error: DENIED }, { status: 403 });
    return profileSnapshot(db, id, can, reach) ?? NextResponse.json({ error: 'Employee not found.' }, { status: 404 });
  });
}

/** One change to a profile: { operationId, action, id, ... }. */
export async function POST(req: NextRequest) {
  let reach: Awaited<ReturnType<typeof profileReach>>;
  return projectCommand(req, 'HR profile', cmd => {
    const run = Object.hasOwn(PROFILE_ACTIONS, cmd.action) ? PROFILE_ACTIONS[cmd.action] : refuse('Unknown action.');
    return run(cmd, reach);
  }, async cmd => { reach = await profileReach(cmd.db, { ...cmd.user, username: cmd.username }); });
}
