// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { generate } from 'otplib';

/*
 * Session and MFA hardening:
 * - a refresh token is not accepted as an access token;
 * - logout revokes both tokens, clears the refresh cookie at its own path, and
 *   the revocation survives a restart;
 * - a refresh token is single-use and an access token cannot be used to refresh;
 * - a password change (session reset) ends older sessions;
 * - MFA cannot be switched off, or overwritten by setup, without a valid code.
 */

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erp-auth-'));
const env = { ...process.env };

type AuthMod = typeof import('@/lib/auth');
let auth: AuthMod;

function resetProcessState() {
  const g = globalThis as unknown as Record<string, unknown>;
  delete g.__erpDbState;
  delete g.__erpRevokedTokens;
  vi.resetModules();
}

async function load() {
  resetProcessState();
  auth = await import('@/lib/auth');
}

const req = (url: string, init: { method?: string; headers?: Record<string, string>; body?: unknown } = {}) =>
  new NextRequest(`http://localhost${url}`, {
    method: init.method || 'GET',
    headers: { 'content-type': 'application/json', ...(init.headers || {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });

const isOk = (r: unknown) => !(r instanceof NextResponse);

beforeAll(async () => {
  process.env.ERP_DATA_DIR = dir;
  process.env.TOKEN_SECRET = 'auth-session-safety-secret';
  process.env.CSRF_SECRET = 'auth-session-safety-csrf';
  await load();
});

afterAll(() => {
  process.env = env;
  resetProcessState();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('Token types', () => {
  it('accepts an access token and refuses a refresh token as Bearer', async () => {
    const access = auth.generateToken('admin');
    const refresh = auth.generateRefreshToken('admin');
    expect(isOk(await auth.authenticate(req('/api/notifications', { headers: { authorization: `Bearer ${access}` } })))).toBe(true);
    const refused = await auth.authenticate(req('/api/notifications', { headers: { authorization: `Bearer ${refresh}` } }));
    expect(refused).toBeInstanceOf(NextResponse);
    expect((refused as NextResponse).status).toBe(401);
  });

  it('refuses a token in the old format that carried no type', async () => {
    const crypto = await import('crypto');
    const payload = `admin:${Date.now() + 60_000}:abcdef0123456789abcdef01`;
    const sig = crypto.createHmac('sha256', process.env.TOKEN_SECRET as string).update(payload).digest('hex');
    const legacy = Buffer.from(`${payload}:${sig}`).toString('base64');
    const r = await auth.authenticate(req('/api/notifications', { headers: { authorization: `Bearer ${legacy}` } }));
    expect((r as NextResponse).status).toBe(401);
  });

  it('only accepts a refresh token at /refresh, and only once', async () => {
    const { POST: refresh } = await import('@/app/api/auth/refresh/route');
    const access = auth.generateToken('admin');
    const asRefresh = await refresh(req('/api/auth/refresh', { method: 'POST', headers: { cookie: `erp_refresh=${access}` } }));
    expect(asRefresh.status).toBe(401);

    const token = auth.generateRefreshToken('admin');
    const first = await refresh(req('/api/auth/refresh', { method: 'POST', headers: { cookie: `erp_refresh=${token}` } }));
    expect(first.status).toBe(200);
    expect(first.headers.getSetCookie().some(c => c.startsWith('erp_refresh=') && /Path=\/api\/auth(;|$)/.test(c) && !/Max-Age=0/.test(c))).toBe(true);
    const second = await refresh(req('/api/auth/refresh', { method: 'POST', headers: { cookie: `erp_refresh=${token}` } }));
    expect(second.status).toBe(401);
  });
});

describe('Logout', () => {
  it('revokes both tokens, clears the refresh cookie at its paths, and survives a restart', async () => {
    const access = auth.generateToken('admin');
    const refresh = auth.generateRefreshToken('admin');
    const { POST: logout } = await import('@/app/api/auth/logout/route');
    const res = await logout(req('/api/auth/logout', {
      method: 'POST',
      headers: { authorization: `Bearer ${access}`, cookie: `erp_token=${access}; erp_refresh=${refresh}` },
    }));
    expect(res.status).toBe(200);
    const cleared = res.headers.getSetCookie().filter(c => c.startsWith('erp_refresh=') && /Max-Age=0/.test(c));
    expect(cleared.some(c => /Path=\/api\/auth(;|$)/.test(c))).toBe(true);
    expect(cleared.some(c => /Path=\/api\/auth\/refresh(;|$)/.test(c))).toBe(true);

    const check = async () => {
      const a = await auth.authenticate(req('/api/notifications', { headers: { authorization: `Bearer ${access}` } }));
      const { POST: refreshRoute } = await import('@/app/api/auth/refresh/route');
      const r = await refreshRoute(req('/api/auth/refresh', { method: 'POST', headers: { cookie: `erp_refresh=${refresh}` } }));
      return [(a as NextResponse).status, r.status];
    };
    expect(await check()).toEqual([401, 401]);

    // Simulate a server restart: in-memory revocations are gone, the database stays.
    await load();
    expect(await check()).toEqual([401, 401]);
  });

  it('a session reset (password change) ends tokens issued before it', async () => {
    const before = auth.generateToken('admin');
    await new Promise(r => setTimeout(r, 5));
    const { resetSessions } = await import('@/lib/token-revocation');
    await resetSessions('admin');
    await new Promise(r => setTimeout(r, 5));
    const after = auth.generateToken('admin');
    expect((await auth.authenticate(req('/api/notifications', { headers: { authorization: `Bearer ${before}` } })) as NextResponse).status).toBe(401);
    expect(isOk(await auth.authenticate(req('/api/notifications', { headers: { authorization: `Bearer ${after}` } })))).toBe(true);
  });
});

describe('MFA', () => {
  const username = 'mfa.tester';
  let secret = '';
  let headers: Record<string, string> = {};

  beforeAll(async () => {
    const { saveUser } = await import('@/lib/user-store');
    const { generateSecret } = await import('@/lib/mfa');
    const { generateCsrfToken } = await import('@/lib/csrf');
    secret = generateSecret();
    await saveUser({
      id: 'u_mfa', username, password: '', name: 'MFA Tester', role: 'Super Admin', dept: 'Management',
      email: '', status: 'Active', lastLogin: null, avatar: '', mfaSecret: secret, mfaEnabled: true,
    } as never);
    headers = { authorization: `Bearer ${auth.generateToken(username)}`, 'x-csrf-token': generateCsrfToken(username) };
  });

  const state = async () => {
    const { resolveUser } = await import('@/lib/user-auth');
    const u = await resolveUser(username);
    return { enabled: u?.mfaEnabled, secret: u?.mfaSecret };
  };

  it('setup is refused while MFA is on and leaves the secret alone', async () => {
    const { POST } = await import('@/app/api/auth/mfa/setup/route');
    const res = await POST(req('/api/auth/mfa/setup', { method: 'POST', headers }));
    expect(res.status).toBe(409);
    expect(await state()).toEqual({ enabled: true, secret });
  });

  it('disable needs a valid current code', async () => {
    const { POST } = await import('@/app/api/auth/mfa/disable/route');
    const noCode = await POST(req('/api/auth/mfa/disable', { method: 'POST', headers, body: {} }));
    expect(noCode.status).toBe(400);
    const wrong = await POST(req('/api/auth/mfa/disable', { method: 'POST', headers, body: { code: '000000' === await generate({ secret }) ? '111111' : '000000' } }));
    expect(wrong.status).toBe(401);
    expect((await state()).enabled).toBe(true);

    const ok = await POST(req('/api/auth/mfa/disable', { method: 'POST', headers, body: { code: await generate({ secret }) } }));
    expect(ok.status).toBe(200);
    expect((await state()).enabled).toBe(false);
  });
});
