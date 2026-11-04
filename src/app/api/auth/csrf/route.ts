import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { generateCsrfToken } from '@/lib/csrf';

export const dynamic = 'force-dynamic';

/**
 * Issues a fresh CSRF token to an authenticated SPA session. CSRF tokens
 * expire after 8 hours while API tokens last 30 days, so the client calls
 * this to renew before mutating requests instead of failing silently.
 */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({ ok: true, csrfToken: generateCsrfToken(auth.username) });
}
