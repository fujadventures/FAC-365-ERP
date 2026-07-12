import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { USERS } from '@/data/users';
import type { SystemUser } from '@/types';

const ACCESS_TOKEN_MS = 900000;
const REFRESH_TOKEN_MS = 604800000;
const PUBLIC_PATHS = ['/api/auth/login', '/api/auth/verify', '/api/auth/refresh', '/api/seed'];
const METHODS_REQUIRING_CSRF = ['POST', 'PUT', 'PATCH', 'DELETE'];

function getSecret(): string {
  const secret = process.env.TOKEN_SECRET;
  if (!secret) {
    console.warn('TOKEN_SECRET not set — using random ephemeral secret.');
    return crypto.randomBytes(32).toString('hex');
  }
  return secret;
}

function _makeToken(username: string, expiresAt: number): string {
  const secret = getSecret();
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = `${username}:${expiresAt}:${nonce}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return Buffer.from(`${payload}:${sig}`).toString('base64');
}

function _decodeToken(token: string): { username: string; expiresAt: number } | null {
  try {
    const secret = getSecret();
    const decoded = Buffer.from(token, 'base64').toString('utf-8');
    const parts = decoded.split(':');
    if (parts.length < 4) return null;
    const sig = parts.pop();
    const payload = parts.join(':');
    const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    if (sig !== expected) return null;
    const expiresAt = parseInt(parts[1], 10);
    if (Date.now() > expiresAt) return null;
    return { username: parts[0], expiresAt };
  } catch {
    return null;
  }
}

export function generateToken(username: string): string {
  return _makeToken(username, Date.now() + ACCESS_TOKEN_MS);
}

export function generateRefreshToken(username: string): string {
  return _makeToken(username, Date.now() + REFRESH_TOKEN_MS);
}

export function verifyToken(token: string): string | null {
  const result = _decodeToken(token);
  return result ? result.username : null;
}

export function getTokenFromRequest(req: NextRequest): string | null {
  const auth = req.headers.get('authorization');
  if (auth?.startsWith('Bearer ')) return auth.slice(7);
  const cookie = req.cookies.get('erp_token');
  return cookie?.value || null;
}

export function getRefreshTokenFromRequest(req: NextRequest): string | null {
  const cookie = req.cookies.get('erp_refresh');
  return cookie?.value || null;
}

export interface AuthResult {
  user: SystemUser;
  username: string;
}

function validateOriginReferer(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  const referer = req.headers.get('referer');
  const host = req.headers.get('host');
  if (origin && host) {
    try {
      const originUrl = new URL(origin);
      if (originUrl.host !== host && !originUrl.hostname.endsWith('.localhost') && originUrl.hostname !== 'localhost' && originUrl.hostname !== '127.0.0.1') {
        return false;
      }
    } catch {
      return false;
    }
  }
  if (referer && host) {
    try {
      const refererUrl = new URL(referer);
      if (refererUrl.host !== host && !refererUrl.hostname.endsWith('.localhost') && refererUrl.hostname !== 'localhost' && refererUrl.hostname !== '127.0.0.1') {
        return false;
      }
    } catch {
      return false;
    }
  }
  return true;
}

/**
 * Authenticate (token + origin check + optional role guard).
 * Returns AuthResult on success, NextResponse (401/403) on failure.
 */
export async function authenticate(
  req: NextRequest,
  allowedRoles?: string[]
): Promise<AuthResult | NextResponse> {
  const path = req.nextUrl.pathname;
  if (PUBLIC_PATHS.some(p => path === p)) {
    const publicUser = USERS.find(u => u.username === 'public') || USERS[0];
    return { user: publicUser, username: 'public' };
  }

  if (!validateOriginReferer(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const token = getTokenFromRequest(req);
  if (!token) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const decoded = _decodeToken(token);
  if (!decoded) {
    return NextResponse.json({ error: 'Invalid or expired token' }, { status: 401 });
  }
  const user = USERS.find(u => u.username === decoded.username && u.status === 'Active');
  if (!user) {
    return NextResponse.json({ error: 'User not found or inactive' }, { status: 401 });
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return NextResponse.json({ error: 'Forbidden: insufficient permissions' }, { status: 403 });
  }

  return { user, username: decoded.username };
}

/**
 * Authenticate with CSRF protection for mutating requests.
 */
export async function authenticateCsrf(
  req: NextRequest,
  allowedRoles?: string[]
): Promise<AuthResult | NextResponse> {
  if (METHODS_REQUIRING_CSRF.includes(req.method)) {
    const csrfToken = req.headers.get('x-csrf-token');
    if (!csrfToken) {
      return NextResponse.json({ error: 'CSRF token required' }, { status: 403 });
    }
    const { verifyCsrfToken } = await import('./csrf');
    if (!verifyCsrfToken(csrfToken)) {
      return NextResponse.json({ error: 'Invalid or expired CSRF token' }, { status: 403 });
    }
  }
  return authenticate(req, allowedRoles);
}

export function setAuthCookies(
  res: NextResponse,
  accessToken: string,
  refreshToken: string,
  csrfToken: string
): void {
  res.cookies.set('erp_token', accessToken, { httpOnly: true, secure: true, sameSite: 'strict', path: '/', maxAge: ACCESS_TOKEN_MS / 1000 });
  res.cookies.set('erp_refresh', refreshToken, { httpOnly: true, secure: true, sameSite: 'strict', path: '/api/auth/refresh', maxAge: REFRESH_TOKEN_MS / 1000 });
  res.cookies.set('erp_csrf', csrfToken, { httpOnly: false, secure: true, sameSite: 'strict', path: '/', maxAge: ACCESS_TOKEN_MS / 1000 });
}

export function clearAuthCookies(res: NextResponse): void {
  res.cookies.delete('erp_token');
  res.cookies.delete('erp_refresh');
  res.cookies.delete('erp_csrf');
}

export function unauthorized(): NextResponse {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}