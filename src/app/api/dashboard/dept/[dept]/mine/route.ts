import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { dubaiDay } from '@/lib/dept-dash/daily';
import { deptMine } from '@/lib/dept-dash/mine';
import { DEPT_DASHBOARDS } from '@/lib/dept-dash/registry';

/**
 * What the signed-in person asked one department for. Everybody may read it,
 * because it holds only their own records; the figures of the department stay
 * behind /api/dashboard/dept/<id>.
 */
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store, max-age=0', Vary: 'Cookie, Authorization' };

export async function GET(req: NextRequest, { params }: { params: Promise<{ dept: string }> }) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const { dept } = await params;
  if (!Object.hasOwn(DEPT_DASHBOARDS, dept)) return NextResponse.json({ error: 'Unknown department.' }, { status: 404, headers });
  try {
    const { user, username } = auth;
    return NextResponse.json(await deptMine(await getDb(), dept, { ...user, username, name: String(user.name || username) }, dubaiDay()), { headers });
  } catch (cause) {
    console.error('[dept-mine] data unavailable', dept, cause instanceof Error ? cause.message : '');
    return NextResponse.json({ error: 'Your requests could not be loaded. Please retry.' }, { status: 503, headers });
  }
}
