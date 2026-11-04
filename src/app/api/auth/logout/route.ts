import { NextRequest, NextResponse } from 'next/server';
import { clearAuthCookies, getRefreshTokenFromRequest, getTokenFromRequest, revokeToken } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * Logout: revoke both tokens server-side and clear the auth cookies.
 * Idempotent — a missing/expired token still clears browser state.
 */
export async function POST(req: NextRequest) {
  revokeToken(getTokenFromRequest(req));
  revokeToken(getRefreshTokenFromRequest(req));
  const res = NextResponse.json({ ok: true });
  clearAuthCookies(res);
  return res;
}
