import { NextRequest, NextResponse } from 'next/server';
import { generateToken, generateRefreshToken, setAuthCookies, ACCESS_TOKEN_MS } from '@/lib/auth';
import { verifyTOTP } from '@/lib/mfa';
import { checkRateLimit, getRemainingAttempts } from '@/lib/rate-limiter';
import { generateCsrfToken } from '@/lib/csrf';
import { recordFailedLogin } from '@/lib/security-monitor';
import { checkUserPassword, isUserActive, publicUser, resolveUser } from '@/lib/user-auth';
import { recordLogin } from '@/lib/user-store';
import { logError } from '@/lib/logger';
import { PASSWORD_ATTEMPTS_PER_MINUTE, clearPasswordFailures, lockedMessage, lockoutRemaining, recordPasswordFailure, takePasswordAttempt } from '@/lib/login-guard';

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
      || req.headers.get('x-real-ip')
      || 'unknown';
    const { username, password, otp } = await req.json();
    if (!username || !password) {
      return NextResponse.json({ error: 'Username and password required' }, { status: 400 });
    }
    if (String(username).length > 128 || String(password).length > 128) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    // Account-keyed limits cannot be bypassed by spoofing x-forwarded-for, and
    // the budget is shared with /api/auth/token and /api/auth/check-creds.
    const userKey = `password:user:${String(username).trim().toLowerCase()}`;
    const ipKey = `login:ip:${ip}`;
    if (lockoutRemaining(username) > 0 || !takePasswordAttempt(username) || !checkRateLimit(ipKey, 30, 60000)) {
      return NextResponse.json({ error: lockedMessage(username) }, { status: 429 });
    }

    const ua = req.headers.get('user-agent') || 'unknown';
    const user = await resolveUser(username);
    if (!user || !isUserActive(user)) {
      if (!user) recordPasswordFailure(username);
      await recordLogin(username, ip, ua, false, user ? 'inactive-account' : 'unknown-user');
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }
    if (!await checkUserPassword(user, password)) {
      recordPasswordFailure(username);
      recordFailedLogin(username, ip);
      await recordLogin(username, ip, ua, false, 'wrong-password');
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    if (user.mfaEnabled) {
      if (!otp) {
        return NextResponse.json({ mfaRequired: true }, { status: 200 });
      }
      if (!user.mfaSecret || !await verifyTOTP(user.mfaSecret, otp)) {
        recordPasswordFailure(username);
        recordFailedLogin(username, ip);
        await recordLogin(username, ip, ua, false, 'bad-mfa-code', true);
        return NextResponse.json({ error: 'Invalid MFA code' }, { status: 401 });
      }
    }

    clearPasswordFailures(username);
    const accessToken = generateToken(username);
    const refreshToken = generateRefreshToken(username);
    const csrfToken = generateCsrfToken(username);
    await recordLogin(username, ip, ua, true, user.mfaEnabled ? 'erp-mfa' : 'erp', user.mfaEnabled);

    const res = NextResponse.json({
      ok: true,
      remaining: getRemainingAttempts(userKey, PASSWORD_ATTEMPTS_PER_MINUTE),
      csrfToken,
      sessionExpiresIn: ACCESS_TOKEN_MS,
      user: publicUser(user),
    });

    setAuthCookies(res, accessToken, refreshToken, csrfToken, req);
    return res;
  } catch (err) {
    logError('api.auth.login', err);
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}