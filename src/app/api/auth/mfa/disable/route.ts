import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf } from '@/lib/auth';
import { setUserMfa } from '@/lib/user-store';
import { writeAudit } from '@/lib/audit-store';
import { checkRateLimit } from '@/lib/rate-limiter';

export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/mfa/disable
 * Disables two-factor authentication for the authenticated user. Requires
 * CSRF token.
 */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
  if (!checkRateLimit(`mfa-disable:${auth.username.toLowerCase()}:${ip}`, 10, 60000)) {
    return NextResponse.json({ ok: false, error: 'Too many attempts. Try again in 1 minute.' }, { status: 429 });
  }

  try {
    await setUserMfa(auth.username, '', false);

    await writeAudit({
      action: 'mfa.disable', actor: auth.username, module: 'auth.mfa',
      target: auth.username, details: 'two-factor authentication disabled',
      ip: req.headers.get('x-forwarded-for') || '',
    });

    return NextResponse.json({ ok: true, mfaEnabled: false });
  } catch (err) {
    return NextResponse.json({ ok: false, error: 'Failed to disable MFA' }, { status: 500 });
  }
}
