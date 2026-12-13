import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { resolveHrScope } from '@/lib/hr-access';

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
  return NextResponse.json({
    isHrAdmin: scope.isHrAdmin,
    isPayrollStaff: scope.isPayrollStaff,
    isManager: scope.isManager,
    ownEmpIds: scope.ownEmpIds,
    teamEmpIds: scope.teamEmpIds,
  }, { headers: { 'cache-control': 'no-store' } });
}
