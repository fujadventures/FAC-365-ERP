import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { hasOrganizationAccess, isSystemAdministrator } from '@/lib/access-policy';
import { listChanges } from '@/lib/change-log';
import { getRequestById } from '@/app/api/sync/store';
import { canSeeRequest } from '@/lib/request-delegation';

export const dynamic = 'force-dynamic';

/**
 * Field-level change history: who changed which field, from what, to what.
 * Administrators and organisation-level managers can read all of it; anyone
 * who can open a centre-wide request can read that request's history.
 */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const sp = req.nextUrl.searchParams;
  const entity = sp.get('entity') || undefined;
  const recordId = sp.get('id') || undefined;
  const actor = sp.get('actor') || undefined;
  const wide = isSystemAdministrator(auth.user) || hasOrganizationAccess(auth.user);
  if (!wide) {
    if (entity !== 'requests' || !recordId) {
      return NextResponse.json({ error: 'Only administrators and the Director’s office can read the full change history.' }, { status: 403 });
    }
    const row = await getRequestById(recordId);
    if (!row || !(await canSeeRequest({ ...auth.user, username: auth.username }, row))) {
      return NextResponse.json({ error: 'Request access denied.' }, { status: 403 });
    }
  }
  const num = (v: string | null, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);
  const db = await getDb();
  const changes = listChanges(db, { entity, recordId, actor, limit: num(sp.get('limit'), 200), offset: num(sp.get('offset'), 0) });
  return NextResponse.json({ changes });
}
