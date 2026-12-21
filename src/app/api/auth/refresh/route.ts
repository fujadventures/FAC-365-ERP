import { NextRequest, NextResponse } from 'next/server';
import { generateToken, generateRefreshToken, setAuthCookies, getRefreshTokenFromRequest, verifyRefreshToken, revokeToken, ACCESS_TOKEN_MS } from '@/lib/auth';
import { generateCsrfToken } from '@/lib/csrf';
import { isUserActive, resolveUser } from '@/lib/user-auth';
import { checkRateLimit } from '@/lib/rate-limiter';

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
      || req.headers.get('x-real-ip')
      || 'unknown';
    if (!checkRateLimit(`refresh:${ip}`, 30, 60000)) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    }

    const refreshToken = getRefreshTokenFromRequest(req);
    if (!refreshToken) {
      return NextResponse.json({ error: 'Refresh token required' }, { status: 401 });
    }

    // Must be a refresh token (not an access token) that was not revoked at
    // logout or by a password change.
    const username = await verifyRefreshToken(refreshToken);
    if (!username) {
      return NextResponse.json({ error: 'Invalid or expired refresh token' }, { status: 401 });
    }

    // Directory first, legacy profiles second — the same source as login.
    const user = await resolveUser(username);
    if (!user || !isUserActive(user)) {
      return NextResponse.json({ error: 'User not found or inactive' }, { status: 401 });
    }

    // Rotate: the presented refresh token is single-use from here on.
    await revokeToken(refreshToken);

    const accessToken = generateToken(username);
    const newRefreshToken = generateRefreshToken(username);
    const csrfToken = generateCsrfToken(username);

    const res = NextResponse.json({
      ok: true,
      csrfToken,
      sessionExpiresIn: ACCESS_TOKEN_MS,
    });

    setAuthCookies(res, accessToken, newRefreshToken, csrfToken, req);
    return res;
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}
