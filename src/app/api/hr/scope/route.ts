import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { coverHrScopes, resolveHrScope } from '@/lib/hr-access';

/**
 * The caller's own HR reach, as the server sees it.
 *
 * HR screens need it to decide which approval buttons to show: the directory
 * says who manages whom, and a job title that reads "Manager" proves nothing.
 * It returns only the requester's own identifiers, never anyone else's data.
 */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const scope = await resolveHrScope({ ...auth.user, username: auth.username });
  // Out of office (B4b): the teams of the managers this account covers for,
  // so their approval buttons appear. The server re-checks every decision.
  const covers = await coverHrScopes(auth.username);
  const own = new Set(scope.ownEmpIds.map(String));
  const team = new Set(scope.teamEmpIds.map(String));
  for (const c of covers) for (const id of c.scope.teamEmpIds.map(String)) if (!own.has(id) && !c.scope.ownEmpIds.map(String).includes(id)) team.add(id);
  return NextResponse.json({
    isHrAdmin: scope.isHrAdmin,
    isPayrollStaff: scope.isPayrollStaff,
    isManager: scope.isManager || covers.some(c => c.scope.isManager),
    ownEmpIds: scope.ownEmpIds,
    teamEmpIds: [...team],
    coverHrAdmin: !scope.isHrAdmin && covers.some(c => c.scope.isHrAdmin),
    coveringFor: covers.map(c => c.name),
  }, { headers: { 'cache-control': 'no-store' } });
}
