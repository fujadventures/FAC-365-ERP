import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf } from '@/lib/auth';
import { generateSecret, getOtpAuthURI } from '@/lib/mfa';
import { setUserMfa } from '@/lib/user-store';
import { checkRateLimit } from '@/lib/rate-limiter';

export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/mfa/setup
 * Generates a TOTP secret + otpauth:// URI for the authenticated user and
 * stores it (disabled) so the user can scan the QR code with Microsoft
 * Authenticator / Google Authenticator, then verify via /api/auth/mfa/enable.
 * The secret is only marked enabled after a valid code is presented.
 */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
  if (!checkRateLimit(`mfa-setup:${auth.username.toLowerCase()}:${ip}`, 10, 60000)) {
    return NextResponse.json({ ok: false, error: 'Too many attempts. Try again in 1 minute.' }, { status: 429 });
  }

  try {
    const secret = generateSecret();
    const uri = getOtpAuthURI(secret, auth.user.username, 'Fujairah ERP');

    // Persist the secret in disabled state until the user verifies a code.
    await setUserMfa(auth.user.username, secret, false);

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
