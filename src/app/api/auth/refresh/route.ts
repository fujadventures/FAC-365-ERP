import { NextRequest, NextResponse } from 'next/server';
import { generateToken, generateRefreshToken, setAuthCookies, getRefreshTokenFromRequest, verifyToken } from '@/lib/auth';
import { generateCsrfToken } from '@/lib/csrf';
import { USERS } from '@/data/users';
import { checkRateLimit } from '@/lib/rate-limiter';

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || 'unknown';
    if (!checkRateLimit(`refresh:${ip}`, 20, 60000)) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    }

    const refreshToken = getRefreshTokenFromRequest(req);
    if (!refreshToken) {
      return NextResponse.json({ error: 'Refresh token required' }, { status: 401 });
    }

    const username = verifyToken(refreshToken);
    if (!username) {
      return NextResponse.json({ error: 'Invalid or expired refresh token' }, { status: 401 });
    }

    const user = USERS.find(u => u.username === username && u.status === 'Active');
    if (!user) {
      return NextResponse.json({ error: 'User not found or inactive' }, { status: 401 });
    }

    const accessToken = generateToken(username);
    const newRefreshToken = generateRefreshToken(username);
    const csrfToken = generateCsrfToken();

    const res = NextResponse.json({
      ok: true,
      csrfToken,
      sessionExpiresIn: 900000,
    });

    setAuthCookies(res, accessToken, newRefreshToken, csrfToken);
    return res;
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}