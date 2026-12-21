import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

const METHODS_REQUIRING_CSRF = ['POST', 'PUT', 'PATCH', 'DELETE'];
const CSRF_TOKEN_MAX_AGE_MS = 12 * 60 * 60 * 1000; // same lifetime as an access token (src/lib/auth.ts)

// Memoize the ephemeral fallback so generate/verify within the same process
// always agree on the secret (per-call randomness broke every token).
let _ephemeralSecret: string | null = null;

function getCsrfSecret(): string {
  if (process.env.CSRF_SECRET) return process.env.CSRF_SECRET;
  /* Same rule as the session secret: an ephemeral CSRF key silently breaks
     writes after a restart, so production refuses to start without one. */
  if (process.env.NODE_ENV === 'production') {
    throw new Error('CSRF_SECRET is not set. Write requests cannot be protected without it.');
  }
  if (!_ephemeralSecret) _ephemeralSecret = crypto.randomBytes(32).toString('hex');
  return _ephemeralSecret;
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function encodeUser(username: string): string {
  return Buffer.from(String(username || 'anonymous'), 'utf-8').toString('base64url');
}

/**
 * Issue a CSRF token bound to a specific account. The account name is part of
 * the signed payload, so a token minted for one user cannot be replayed by
 * another authenticated user.
 */
export function generateCsrfToken(username = 'anonymous'): string {
  const secret = getCsrfSecret();
  const ts = Date.now();
  const payload = `${ts}:${encodeUser(username)}:${crypto.randomBytes(16).toString('hex')}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return Buffer.from(`${payload}:${sig}`).toString('base64url');
}

/**
 * Verify a CSRF token. When `username` is supplied the token must have been
 * issued for that exact account.
 */
export function verifyCsrfToken(token: string, username?: string): boolean {
  try {
    const secret = getCsrfSecret();
    const decoded = Buffer.from(token, 'base64url').toString('utf-8');
    const parts = decoded.split(':');
    if (parts.length < 4) return false;
    const sig = parts.pop() as string;
    const payload = parts.join(':');
    const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    if (!safeEqual(sig, expected)) return false;
    const ts = parseInt(parts[0], 10);
    if (!Number.isFinite(ts) || Date.now() - ts > CSRF_TOKEN_MAX_AGE_MS) return false;
    if (username !== undefined) {
      const bound = Buffer.from(parts[1], 'base64url').toString('utf-8');
      if (bound !== username) return false;
    }
    return true;
  } catch {
    return false;
  }
}

function getClientIp(req: NextRequest): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || req.headers.get('x-real-ip')
    || 'unknown';
}

export async function csrfProtect(req: NextRequest): Promise<NextResponse | null> {
  if (!METHODS_REQUIRING_CSRF.includes(req.method)) return null;
  const token = req.headers.get('x-csrf-token');
  if (!token) {
    return NextResponse.json({ error: 'CSRF token required' }, { status: 403 });
  }
  if (!verifyCsrfToken(token)) {
    return NextResponse.json({ error: 'Invalid or expired CSRF token' }, { status: 403 });
  }
  return null;
}
