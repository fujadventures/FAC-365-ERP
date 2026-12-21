import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf } from '@/lib/auth';
import { generateSecret, getOtpAuthURI } from '@/lib/mfa';
import { setUserMfa } from '@/lib/user-store';
import { checkRateLimit } from '@/lib/rate-limiter';
import { resolveUser } from '@/lib/user-auth';

export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/mfa/setup
 * Generates a TOTP secret + otpauth:// URI for the authenticated user and
 * stores it (disabled) so the user can scan the QR code with Microsoft
 * Authenticator / Google Authenticator, then verify via /api/auth/mfa/enable.
 * The secret is only marked enabled after a valid code is presented.
 *
 * Refused while two-factor is already on: setup used to overwrite the active
 * secret with a disabled one, so a stolen session could switch MFA off without
 * a code. Turning it off now goes through /api/auth/mfa/disable, which needs a
 * valid code.
 */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
  if (!checkRateLimit(`mfa-setup:${auth.username.toLowerCase()}:${ip}`, 10, 60000)) {
    return NextResponse.json({ ok: false, error: 'Too many attempts. Try again in 1 minute.' }, { status: 429 });
  }

  try {
    // Read the stored state, not the session copy, so the check is current.
    const current = await resolveUser(auth.username);
    if (current?.mfaEnabled) {
      return NextResponse.json(
        { ok: false, error: 'Two-factor authentication is already on. Turn it off with a code from your authenticator app first.' },
        { status: 409 },
      );
    }

    const secret = generateSecret();
    const uri = getOtpAuthURI(secret, auth.user.username, 'Fujairah ERP');

    // Persist the secret in disabled state until the user verifies a code.
    const saved = await setUserMfa(auth.user.username, secret, false);
    if (!saved) {
      return NextResponse.json(
        { ok: false, error: 'Two-factor authentication cannot be set up for this account yet. Ask an administrator to set a new password for it in the user admin panel, then try again.' },
        { status: 409 },
      );
    }

    return NextResponse.json({
      ok: true,
      secret,
      uri,
      qr: uri, // Microsoft Authenticator can scan this otpauth:// URL
    });
  } catch (err) {
    return NextResponse.json({ ok: false, error: 'Failed to generate MFA setup' }, { status: 500 });
  }
}
