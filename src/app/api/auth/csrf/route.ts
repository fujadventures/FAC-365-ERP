import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { generateCsrfToken } from '@/lib/csrf';

export const dynamic = 'force-dynamic';

/**
 * Issues a fresh CSRF token to an authenticated SPA session. CSRF tokens last
 * 12 hours, the same as an access token; the client calls this to renew one
 * before mutating requests instead of failing silently.
 */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({ ok: true, csrfToken: generateCsrfToken(auth.username) });
}
