import { NextRequest, NextResponse } from 'next/server';
import { hasOrganizationAccess } from '@/lib/access-policy';
import { authenticate } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { centreNow } from '@/lib/dept-dash/centre-source';

/** The whole centre today, read-only: for the organisation accounts (Super Admin and the managers of Management) only. */
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store, max-age=0', Vary: 'Cookie, Authorization' };

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const { user, username } = auth;
  if (!hasOrganizationAccess(user)) return NextResponse.json({ error: 'This page is for the General Manager.' }, { status: 403, headers });
  try {
    return NextResponse.json(await centreNow(await getDb(), { username, name: String(user.name || ''), dept: String(user.dept || ''), role: String(user.role || '') }), { headers });
  } catch (cause) {
    console.error('[centre] data unavailable', cause instanceof Error ? cause.message : '');
    return NextResponse.json({ error: 'The centre figures could not be loaded. Please try again.' }, { status: 503, headers });
  }
}
