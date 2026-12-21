import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf } from '@/lib/auth';
import { setUserMfa } from '@/lib/user-store';
import { writeAudit } from '@/lib/audit-store';
import { checkRateLimit } from '@/lib/rate-limiter';
import { verifyTOTP } from '@/lib/mfa';
import { resolveUser } from '@/lib/user-auth';

export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/mfa/disable   body: { code: "123456" }
 * Disables two-factor authentication for the authenticated user. Requires the
 * CSRF token and a valid current code from the authenticator app, so a stolen
 * session cookie alone cannot switch MFA off.
 */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
  if (!checkRateLimit(`mfa-disable:${auth.username.toLowerCase()}:${ip}`, 10, 60000)) {
    return NextResponse.json({ ok: false, error: 'Too many attempts. Try again in 1 minute.' }, { status: 429 });
  }

  try {
    const body = await req.json().catch(() => ({})) as { code?: unknown };
    const code = String(body.code ?? '').trim();

    const user = await resolveUser(auth.username);
    if (!user) return NextResponse.json({ ok: false, error: 'User not found' }, { status: 404 });

    if (user.mfaEnabled) {
      if (!/^\d{6}$/.test(code)) {
        return NextResponse.json({ ok: false, error: 'Enter the 6-digit code from your authenticator app' }, { status: 400 });
      }
      if (!user.mfaSecret || !(await verifyTOTP(user.mfaSecret, code))) {
        return NextResponse.json({ ok: false, error: 'Invalid code. Try again.' }, { status: 401 });
      }
    }
    const saved = await setUserMfa(auth.username, '', false);
    if (!user.mfaEnabled) {
      // MFA was never switched on: this only cleared an unfinished setup.
      return NextResponse.json({ ok: true, mfaEnabled: false });
    }
    if (!saved) {
      return NextResponse.json({ ok: false, error: 'Failed to disable MFA' }, { status: 500 });
    }

    await writeAudit({
      action: 'mfa.disable', actor: auth.username, module: 'auth.mfa',
      target: auth.username, details: 'two-factor authentication disabled (code verified)',
      ip: req.headers.get('x-forwarded-for') || '',
    });

    return NextResponse.json({ ok: true, mfaEnabled: false });
  } catch (err) {
    return NextResponse.json({ ok: false, error: 'Failed to disable MFA' }, { status: 500 });
  }
}
