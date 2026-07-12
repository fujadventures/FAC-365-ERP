import { NextRequest, NextResponse } from 'next/server';
import { USERS } from '@/data/users';
import { verifyPassword } from '@/lib/crypto';
import { generateToken, generateRefreshToken, setAuthCookies } from '@/lib/auth';
import { verifyTOTP } from '@/lib/mfa';
import { checkRateLimit, getRemainingAttempts } from '@/lib/rate-limiter';
import { generateCsrfToken } from '@/lib/csrf';
import { recordFailedLogin } from '@/lib/security-monitor';

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || 'unknown';
    const { username, password, otp } = await req.json();
    if (!username || !password) {
      return NextResponse.json({ error: 'Username and password required' }, { status: 400 });
    }

    const rateKey = `login:${ip}`;
    if (!checkRateLimit(rateKey, 10, 60000)) {
      return NextResponse.json({ error: 'Too many attempts. Try again in 1 minute.' }, { status: 429 });
    }

    const user = USERS.find(u => u.username === username && u.status === 'Active');
    if (!user) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }
    const valid = user.password === password;
    if (!valid) {
      recordFailedLogin(username, ip);
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    if (user.mfaEnabled) {
      if (!otp) {
        return NextResponse.json({ mfaRequired: true }, { status: 200 });
      }
      if (!user.mfaSecret || !await verifyTOTP(user.mfaSecret, otp)) {
        recordFailedLogin(username, ip);
        return NextResponse.json({ error: 'Invalid MFA code' }, { status: 401 });
      }
    }

    const accessToken = generateToken(username);
    const refreshToken = generateRefreshToken(username);
    const csrfToken = generateCsrfToken();

    const res = NextResponse.json({
      ok: true,
      remaining: getRemainingAttempts(rateKey),
      csrfToken,
      sessionExpiresIn: 900000,
      user: {
        username: user.username,
        name: user.name,
        role: user.role,
        dept: user.dept,
        email: user.email,
        avatar: user.avatar,
      },
    });

    setAuthCookies(res, accessToken, refreshToken, csrfToken);
    return res;
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}