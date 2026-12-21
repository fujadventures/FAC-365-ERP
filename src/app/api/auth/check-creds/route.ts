import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit } from '@/lib/rate-limiter';
import { recordFailedLogin } from '@/lib/security-monitor';
import { checkUserPassword, isUserActive, publicUser, resolveUser } from '@/lib/user-auth';
import { logError } from '@/lib/logger';
import { lockedMessage, lockoutRemaining, recordPasswordFailure, takePasswordAttempt } from '@/lib/login-guard';

export const dynamic = 'force-dynamic';

/**
 * Public credential check for the ERP SPA login.
 * Resolves users from the Super Admin-managed user table first, then the
 * legacy static list. Never returns the password field.
 * Rate-limited like /api/auth/login so it cannot be used to brute-force
 * passwords outside that endpoint's limiter.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
      || req.headers.get('x-real-ip')
      || 'unknown';
    const body = await req.json();
    const username = String(body?.username || '');
    const password = String(body?.password || '');
    if (!username || !password) {
      return NextResponse.json({ error: 'Username and password required' }, { status: 400 });
    }
    if (username.length > 128 || password.length > 128) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }
    const ipKey = `check-creds:ip:${ip}`;
    if (lockoutRemaining(username) > 0 || !takePasswordAttempt(username) || !checkRateLimit(ipKey, 30, 60000)) {
      return NextResponse.json({ error: lockedMessage(username) }, { status: 429 });
    }

    const user = await resolveUser(username);
    if (!user) {
      recordPasswordFailure(username);
      recordFailedLogin(username, ip);
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }
    if (!isUserActive(user)) {
      return NextResponse.json({ error: 'Account is inactive. Contact your administrator.' }, { status: 403 });
    }
    if (!await checkUserPassword(user, password)) {
      recordPasswordFailure(username);
      recordFailedLogin(username, ip);
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    return NextResponse.json({ ok: true, user: publicUser(user) });
  } catch (err) {
    // Never swallow silently: this catch used to hide the real cause.
    logError('api.auth.check-creds', err);
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}
