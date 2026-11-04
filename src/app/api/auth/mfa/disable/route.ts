import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf } from '@/lib/auth';
import { setUserMfa } from '@/lib/user-store';
import { writeAudit } from '@/lib/audit-store';

export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/mfa/disable
 * Disables two-factor authentication for the authenticated user. Requires
 * CSRF token.
 */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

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
