import {departmentApiDenial} from '@/lib/access-policy';
import { beginChangeContext, type ChangeActor } from '@/lib/change-log';
import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { resolveSystemUser } from './user-auth';
import type { SystemUser } from '@/types';

const ACCESS_TOKEN_MS = 12 * 60 * 60 * 1000;
const REFRESH_TOKEN_MS = 30 * 24 * 60 * 60 * 1000;
const PUBLIC_PATHS = ['/api/auth/login', '/api/auth/verify', '/api/auth/refresh', '/api/auth/check-creds', '/api/auth/token'];
const METHODS_REQUIRING_CSRF = ['POST', 'PUT', 'PATCH', 'DELETE'];

let _ephemeralSecret: string | null = null;

function getSecret(): string {
  const secret = process.env.TOKEN_SECRET;
  if (secret) return secret;
  /* Production must not fall back to a per-process secret: every restart would
     silently sign everybody out, and two workers would reject each other's
     tokens with no clue why. Development keeps the fallback so a fresh clone
     still runs. */
  if (process.env.NODE_ENV === 'production') {
    throw new Error('TOKEN_SECRET is not set. Sessions cannot be issued without it - copy .env.example to .env.local and set a fixed secret.');
  }
  if (!_ephemeralSecret) {
    console.warn('TOKEN_SECRET not set — using random ephemeral secret (development only).');
    _ephemeralSecret = crypto.randomBytes(32).toString('hex');
  }
  return _ephemeralSecret;
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

const revokedStore: Map<string, { expiresAt: number }> = (() => {
  const g = globalThis as unknown as { __erpRevokedTokens?: Map<string, { expiresAt: number }> };
  if (!g.__erpRevokedTokens) g.__erpRevokedTokens = new Map();
  return g.__erpRevokedTokens;
})();

function _makeToken(username: string, expiresAt: number): string {
  const secret = getSecret();
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = `${username}:${expiresAt}:${nonce}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return Buffer.from(`${payload}:${sig}`).toString('base64');
}

function _decodeTokenRaw(token: string): { username: string; expiresAt: number; nonce: string } | null {
  try {
    const secret = getSecret();
    const decoded = Buffer.from(token, 'base64').toString('utf-8');
    const parts = decoded.split(':');
    if (parts.length < 4) return null;
    const sig = parts.pop() as string;
    const payload = parts.join(':');
    const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    if (!safeEqual(sig, expected)) return null;
    const expiresAt = parseInt(parts[1], 10);
    if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) return null;
    return { username: parts[0], expiresAt, nonce: parts[2] || '' };
  } catch {
    return null;
  }
}

export function generateToken(username: string, ttlMs = ACCESS_TOKEN_MS): string {
  return _makeToken(username, Date.now() + ttlMs);
}

export function generateRefreshToken(username: string): string {
  return _makeToken(username, Date.now() + REFRESH_TOKEN_MS);
}

export function verifyToken(token: string): string | null {
  const result = _decodeTokenRaw(token);
  return result ? result.username : null;
}

export function revokeToken(token: string | null | undefined): void {
  if (!token) return;
  const decoded = _decodeTokenRaw(token);
  if (!decoded || !decoded.nonce) return;
  revokedStore.set(decoded.nonce, { expiresAt: decoded.expiresAt });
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
  const host = req.headers.get('x-forwarded-host')?.split(',')[0].trim() || req.headers.get('host');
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

const PUBLIC_USER: SystemUser = {
  id: 'public',
  username: 'public',
  password: '',
  name: 'Public',
  role: 'Public',
  dept: '',
  email: '',
  status: 'Active',
  lastLogin: null,
  avatar: '',
};

export async function authenticate(
  req: NextRequest,
  allowedRoles?: string[]
): Promise<AuthResult | NextResponse> {
  // Synchronously, before any await: gives this request its own holder for the
  // change history, visible to the route after `await authenticate(...)`.
  return authenticateWith(req, allowedRoles, beginChangeContext());
}

async function authenticateWith(
  req: NextRequest,
  allowedRoles: string[] | undefined,
  holder: ChangeActor,
): Promise<AuthResult | NextResponse> {
  const path = req.nextUrl.pathname;
  if (PUBLIC_PATHS.some(p => path === p)) {
    return { user: PUBLIC_USER, username: 'public' };
  }

  if (!validateOriginReferer(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const token = getTokenFromRequest(req);
  if (!token) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const decoded = _decodeTokenRaw(token);
  if (!decoded || revokedStore.has(decoded.nonce)) {
    return NextResponse.json({ error: 'Invalid or expired token' }, { status: 401 });
  }
  const user = await resolveSystemUser(decoded.username);
  if (!user || user.status !== 'Active') {
    return NextResponse.json({ error: 'User not found or inactive' }, { status: 401 });
  }

  let departmentDenial=departmentApiDenial(user,path);
  // Out of office (B4b): while covering for someone, their department's
  // services open too, so the waiting decisions can be reached. Each route
  // still decides what the account may do there.
  if(departmentDenial){
    const { activeDelegatorsFor, findProfile, itemGrantsFor } = await import('@/lib/approval-engine');
    for (const name of await activeDelegatorsFor(decoded.username)) {
      const absent = await findProfile(name);
      if (absent && !departmentApiDenial(absent as never, path)) { departmentDenial = null; break; }
    }
    // One item given to this account: only the decision itself, never the department's lists.
    if (departmentDenial && req.method !== 'GET') for (const grant of await itemGrantsFor(decoded.username)) {
      const absent = await findProfile(grant.from);
      if (absent && !departmentApiDenial(absent as never, path)) { departmentDenial = null; break; }
    }
  }
  if(departmentDenial)return NextResponse.json({error:departmentDenial},{status:403});

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return NextResponse.json({ error: 'Forbidden: insufficient permissions' }, { status: 403 });
  }

  holder.user = decoded.username;
  return { user, username: decoded.username };
}

export async function authenticateCsrf(
  req: NextRequest,
  allowedRoles?: string[]
): Promise<AuthResult | NextResponse> {
  const holder = beginChangeContext(); // see authenticate()
  if (METHODS_REQUIRING_CSRF.includes(req.method)) {
    const csrfToken = req.headers.get('x-csrf-token');
    if (!csrfToken) {
      return NextResponse.json({ error: 'CSRF token required' }, { status: 403 });
    }
    const token = getTokenFromRequest(req);
    const decoded = token ? _decodeTokenRaw(token) : null;
    if (!decoded) {
      return NextResponse.json({ error: 'Invalid or expired token' }, { status: 401 });
    }
    const { verifyCsrfToken } = await import('./csrf');
    if (!verifyCsrfToken(csrfToken, decoded.username)) {
      return NextResponse.json({ error: 'Invalid or expired CSRF token' }, { status: 403 });
    }
  }
  return authenticateWith(req, allowedRoles, holder);
}

export function setAuthCookies(
  res: NextResponse,
  accessToken: string,
  refreshToken: string,
  csrfToken: string,
  req?: NextRequest
): void {
  const secure = process.env.NODE_ENV === 'production';
  res.cookies.set('erp_token', accessToken, { httpOnly: true, secure, sameSite: 'strict', path: '/', maxAge: ACCESS_TOKEN_MS / 1000 });
  res.cookies.set('erp_refresh', refreshToken, { httpOnly: true, secure, sameSite: 'strict', path: '/api/auth/refresh', maxAge: REFRESH_TOKEN_MS / 1000 });
  res.cookies.set('erp_csrf', csrfToken, { httpOnly: false, secure, sameSite: 'strict', path: '/', maxAge: ACCESS_TOKEN_MS / 1000 });
}

export function clearAuthCookies(res: NextResponse): void {
  res.cookies.delete('erp_token');
  res.cookies.delete('erp_refresh');
  res.cookies.delete('erp_csrf');
}

export function unauthorized(): NextResponse {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

export { ACCESS_TOKEN_MS, REFRESH_TOKEN_MS };
