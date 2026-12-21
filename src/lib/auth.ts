import {departmentApiDenial} from '@/lib/access-policy';
import { beginChangeContext, type ChangeActor } from '@/lib/change-log';
import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { resolveSystemUser } from './user-auth';
import type { SystemUser } from '@/types';

const ACCESS_TOKEN_MS = 12 * 60 * 60 * 1000;
const REFRESH_TOKEN_MS = 30 * 24 * 60 * 60 * 1000;
/* The refresh cookie is scoped to /api/auth so that /api/auth/logout receives
   it and can revoke it. It used to be scoped to /api/auth/refresh, which the
   logout request never saw. */
const REFRESH_COOKIE_PATH = '/api/auth';
const LEGACY_REFRESH_COOKIE_PATH = '/api/auth/refresh';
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

/**
 * Access tokens (12 h) and refresh tokens (30 days) share one format, so the
 * signed payload carries its type. Without it a stolen refresh token worked as
 * a 30-day access token. The payload is
 *   username:expiresAt:nonce:type:issuedAt
 * and is parsed from the end, so a ':' in a username cannot shift the fields.
 * Tokens in the older format, which had no type, are no longer accepted.
 */
export type TokenType = 'access' | 'refresh';

interface DecodedToken { username: string; expiresAt: number; nonce: string; typ: TokenType; issuedAt: number }

function _makeToken(username: string, expiresAt: number, typ: TokenType): string {
  const secret = getSecret();
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = `${username}:${expiresAt}:${nonce}:${typ}:${Date.now()}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return Buffer.from(`${payload}:${sig}`).toString('base64');
}

function _decodeTokenRaw(token: string): DecodedToken | null {
  try {
    const secret = getSecret();
    const decoded = Buffer.from(token, 'base64').toString('utf-8');
    const parts = decoded.split(':');
    if (parts.length < 6) return null;
    const sig = parts.pop() as string;
    const payload = parts.join(':');
    const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    if (!safeEqual(sig, expected)) return null;
    const issuedAt = parseInt(parts.pop() as string, 10);
    const typ = parts.pop();
    const nonce = parts.pop() || '';
    const expiresAt = parseInt(parts.pop() as string, 10);
    const username = parts.join(':');
    if (typ !== 'access' && typ !== 'refresh') return null;
    if (!username || !nonce || !Number.isFinite(issuedAt)) return null;
    if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) return null;
    return { username, expiresAt, nonce, typ, issuedAt };
  } catch {
    return null;
  }
}

export function generateToken(username: string, ttlMs = ACCESS_TOKEN_MS): string {
  return _makeToken(username, Date.now() + ttlMs, 'access');
}

export function generateRefreshToken(username: string): string {
  return _makeToken(username, Date.now() + REFRESH_TOKEN_MS, 'refresh');
}

/**
 * Signature and expiry check only, for either token type. Use
 * authenticate() for API access and verifyRefreshToken() for /refresh: both
 * also check the token type and server-side revocation.
 */
export function verifyToken(token: string): string | null {
  const result = _decodeTokenRaw(token);
  return result ? result.username : null;
}

/** True when the token was signed out, or issued before a sign-out-everywhere. */
async function isTokenRevoked(decoded: DecodedToken): Promise<boolean> {
  if (revokedStore.has(decoded.nonce)) return true;
  try {
    const { isRevokedPersisted, sessionsNotBefore } = await import('./token-revocation');
    if (await isRevokedPersisted(decoded.nonce)) {
      revokedStore.set(decoded.nonce, { expiresAt: decoded.expiresAt });
      return true;
    }
    return decoded.issuedAt < await sessionsNotBefore(decoded.username);
  } catch (err) {
    // The database being unreachable fails every data route anyway; keep the
    // in-memory list as the check rather than signing everyone out.
    console.error('[auth] revocation check unavailable:', err instanceof Error ? err.message : err);
    return false;
  }
}

/**
 * Validate a refresh token for /api/auth/refresh: it must be a refresh token
 * (not an access token), unexpired and not revoked.
 */
export async function verifyRefreshToken(token: string | null | undefined): Promise<string | null> {
  if (!token) return null;
  const decoded = _decodeTokenRaw(token);
  if (!decoded || decoded.typ !== 'refresh') return null;
  if (await isTokenRevoked(decoded)) return null;
  return decoded.username;
}

/** Revoke a token server-side. Revocation is stored in the database, so it survives a restart. */
export async function revokeToken(token: string | null | undefined): Promise<void> {
  if (!token) return;
  const decoded = _decodeTokenRaw(token);
  if (!decoded || !decoded.nonce) return;
  revokedStore.set(decoded.nonce, { expiresAt: decoded.expiresAt });
  try {
    const { persistRevocation } = await import('./token-revocation');
    await persistRevocation(decoded.nonce, decoded.expiresAt);
  } catch (err) {
    console.error('[auth] could not store token revocation:', err instanceof Error ? err.message : err);
  }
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
  // Only access tokens open the API: a 30-day refresh token presented as a
  // Bearer token is refused.
  if (!decoded || decoded.typ !== 'access' || await isTokenRevoked(decoded)) {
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
    const { activeDelegatorsFor, findProfile } = await import('@/lib/approval-engine');
    for (const name of await activeDelegatorsFor(decoded.username)) {
      const absent = await findProfile(name);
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
  res.cookies.set('erp_refresh', refreshToken, { httpOnly: true, secure, sameSite: 'strict', path: REFRESH_COOKIE_PATH, maxAge: REFRESH_TOKEN_MS / 1000 });
  res.cookies.set('erp_csrf', csrfToken, { httpOnly: false, secure, sameSite: 'strict', path: '/', maxAge: ACCESS_TOKEN_MS / 1000 });
  // Drop any copy still stored under the old, narrower path. This must come
  // after every res.cookies.set: Next rewrites all Set-Cookie headers from its
  // own name-keyed map on each set, which would drop a header appended earlier.
  expireCookie(res, 'erp_refresh', LEGACY_REFRESH_COOKIE_PATH, true);
}

/*
 * A browser only removes a cookie when the deletion names the same path it was
 * set with. cookies.delete(name) always uses '/', which left the refresh cookie
 * (set under /api/auth/refresh) in place after logout. Expire each cookie at
 * its own path instead.
 */
function expireCookie(res: NextResponse, name: string, path: string, httpOnly: boolean): void {
  const secure = process.env.NODE_ENV === 'production';
  res.headers.append('Set-Cookie',
    `${name}=; Path=${path}; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Strict${secure ? '; Secure' : ''}${httpOnly ? '; HttpOnly' : ''}`);
}

export function clearAuthCookies(res: NextResponse): void {
  expireCookie(res, 'erp_token', '/', true);
  expireCookie(res, 'erp_refresh', REFRESH_COOKIE_PATH, true);
  expireCookie(res, 'erp_refresh', LEGACY_REFRESH_COOKIE_PATH, true);
  expireCookie(res, 'erp_csrf', '/', false);
}

export function unauthorized(): NextResponse {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

export { ACCESS_TOKEN_MS, REFRESH_TOKEN_MS };
