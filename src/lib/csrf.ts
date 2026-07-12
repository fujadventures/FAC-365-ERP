import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

const METHODS_REQUIRING_CSRF = ['POST', 'PUT', 'PATCH', 'DELETE'];

function getCsrfSecret(): string {
  return process.env.CSRF_SECRET || crypto.randomBytes(32).toString('hex');
}

export function generateCsrfToken(): string {
  const secret = getCsrfSecret();
  const ts = Date.now();
  const payload = `${ts}:${crypto.randomBytes(16).toString('hex')}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return Buffer.from(`${payload}:${sig}`).toString('base64url');
}

export function verifyCsrfToken(token: string): boolean {
  try {
    const secret = getCsrfSecret();
    const decoded = Buffer.from(token, 'base64url').toString('utf-8');
    const parts = decoded.split(':');
    if (parts.length < 3) return false;
    const sig = parts.pop();
    const payload = parts.join(':');
    const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    if (sig !== expected) return false;
    const ts = parseInt(parts[0], 10);
    if (Date.now() - ts > 3600000) return false;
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

