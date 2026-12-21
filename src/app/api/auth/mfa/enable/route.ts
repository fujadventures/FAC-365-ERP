import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf } from '@/lib/auth';
import { verifyTOTP } from '@/lib/mfa';
import { setUserMfa } from '@/lib/user-store';
import { writeAudit } from '@/lib/audit-store';
import { checkRateLimit } from '@/lib/rate-limiter';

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
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
    const key = `mfa-enable:${auth.username.toLowerCase()}:${ip}`;
    if (!checkRateLimit(key, 10, 60000)) {
      return NextResponse.json({ ok: false, error: 'Too many attempts. Try again in 1 minute.' }, { status: 429 });
    }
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

    if (!(await setUserMfa(auth.username, user.mfaSecret, true))) {
      return NextResponse.json({ ok: false, error: 'Failed to enable MFA' }, { status: 500 });
    }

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
