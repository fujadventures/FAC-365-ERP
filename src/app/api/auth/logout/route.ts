import { NextRequest, NextResponse } from 'next/server';
import { clearAuthCookies, getRefreshTokenFromRequest, getTokenFromRequest, revokeToken } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * Logout: revoke both tokens server-side and clear the auth cookies.
 * Idempotent — a missing/expired token still clears browser state.
 *
 * The refresh cookie is scoped to /api/auth, so this request now receives it
 * and revokes it. Revocations are stored in the database and survive a restart.
 */
export async function POST(req: NextRequest) {
  await revokeToken(getTokenFromRequest(req));
  await revokeToken(getRefreshTokenFromRequest(req));
  const res = NextResponse.json({ ok: true });
  clearAuthCookies(res);
  return res;
}
