import { NextRequest, NextResponse } from 'next/server';
import { generateToken, generateRefreshToken, setAuthCookies, ACCESS_TOKEN_MS } from '@/lib/auth';
import { generateCsrfToken } from '@/lib/csrf';
import { checkRateLimit } from '@/lib/rate-limiter';
import { verifyTOTP } from '@/lib/mfa';
import { recordFailedLogin } from '@/lib/security-monitor';
import { checkUserPassword, isUserActive, resolveUser } from '@/lib/user-auth';
import { logError } from '@/lib/logger';
import { clearPasswordFailures, lockedMessage, lockoutRemaining, recordPasswordFailure, takePasswordAttempt } from '@/lib/login-guard';

export const dynamic = 'force-dynamic';

/**
 * Issued to the ERP SPA after its in-app login succeeds. Uses the same merged
 * user source as /api/auth/check-creds so the frontend gets a valid server
 * token it can attach as `Authorization: Bearer` (plus a CSRF token) for the
 * shared data store (/api/data, /api/sync/stamp). Password is checked again.
 * Accounts with MFA enabled must also present a valid TOTP code here — this
 * endpoint is the only way the SPA acquires API credentials, so skipping the
 * check would let MFA be bypassed.
 */
export async function POST(req: NextRequest) {
  try {
    const xff = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
      || req.headers.get('x-real-ip')
      || 'unknown';
    const { username, password, otp } = await req.json();
    if (!username || !password) {
      return NextResponse.json({ error: 'Username and password required' }, { status: 400 });
    }
    if (String(username).length > 128 || String(password).length > 128) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    // Rate-limit per account first (cannot be spoofed via headers), with the
    // client address as a secondary key for broad credential stuffing.
    const ipKey = `token:ip:${xff}`;
    if (lockoutRemaining(username) > 0 || !takePasswordAttempt(username) || !checkRateLimit(ipKey, 30, 60000)) {
      return NextResponse.json({ error: lockedMessage(username) }, { status: 429 });
    }

    const user = await resolveUser(username);
    if (!user) {
      recordPasswordFailure(username);
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }
    if (!isUserActive(user)) {
      return NextResponse.json({ error: 'Account is inactive' }, { status: 403 });
    }
    if (!await checkUserPassword(user, password)) {
      recordPasswordFailure(username);
      recordFailedLogin(username, xff);
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }
    if (user.mfaEnabled) {
      if (!otp) {
        return NextResponse.json({ ok: false, mfaRequired: true }, { status: 200 });
      }
      if (!user.mfaSecret || !await verifyTOTP(user.mfaSecret, String(otp))) {
        recordPasswordFailure(username);
        recordFailedLogin(username, xff);
        return NextResponse.json({ error: 'Invalid MFA code' }, { status: 401 });
      }
    }

    clearPasswordFailures(username);
    const accessToken = generateToken(username);
    const refreshToken = generateRefreshToken(username);
    const csrfToken = generateCsrfToken(username);
    const res = NextResponse.json({
      ok: true,
      accessToken,
      csrfToken,
      expiresIn: ACCESS_TOKEN_MS,
    });
    setAuthCookies(res, accessToken, refreshToken, csrfToken, req);
    return res;
  } catch (err) {
    logError('api.auth.token', err);
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}
