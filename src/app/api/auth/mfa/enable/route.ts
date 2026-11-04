import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf } from '@/lib/auth';
import { verifyTOTP } from '@/lib/mfa';
import { setUserMfa } from '@/lib/user-store';
import { writeAudit } from '@/lib/audit-store';

export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/mfa/enable
 * Verifies a 6-digit TOTP code against the stored secret, then marks MFA as
 * enabled for the authenticated user. Requires CSRF token.
 */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  try {
    const { code } = await req.json();
    if (!code || String(code).length !== 6) {
      return NextResponse.json({ ok: false, error: 'Enter a 6-digit code' }, { status: 400 });
    }

    // Re-resolve the user to get the stored mfaSecret (not from the token).
    const { resolveUser } = await import('@/lib/user-auth');
    const user = await resolveUser(auth.username);
    if (!user || !user.mfaSecret) {
      return NextResponse.json({ ok: false, error: 'No MFA setup found. Run setup first.' }, { status: 400 });
    }

    const valid = await verifyTOTP(user.mfaSecret, String(code));
    if (!valid) {
      return NextResponse.json({ ok: false, error: 'Invalid code. Try again.' }, { status: 401 });
    }

    await setUserMfa(auth.username, user.mfaSecret, true);

    await writeAudit({
      action: 'mfa.enable', actor: auth.username, module: 'auth.mfa',
      target: auth.username, details: 'two-factor authentication enabled',
      ip: req.headers.get('x-forwarded-for') || '',
    });

    return NextResponse.json({ ok: true, mfaEnabled: true });
  } catch (err) {
    return NextResponse.json({ ok: false, error: 'Failed to enable MFA' }, { status: 500 });
  }
}
