import { beforeEach, describe, it, expect, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

/*
 * The leave policy HR Settings shows and edits.
 *
 * The settings store is replaced by an in-memory fixture, so these checks never
 * read or write the real erp_settings table.
 */

const mock = vi.hoisted(() => ({
  read: vi.fn(),
  write: vi.fn(),
  settings: {} as Record<string, string>,
  writes: [] as { entries: Record<string, string>; by: string }[],
  saveOk: true,
  audit: [] as Record<string, unknown>[],
}));

vi.mock('@/lib/auth', () => ({ authenticate: mock.read, authenticateCsrf: mock.write }));

vi.mock('@/lib/settings-store', () => ({
  getPublicSettings: async () => ({ ...mock.settings }),
  setSettings: async (entries: Record<string, string>, by: string) => {
    mock.writes.push({ entries: { ...entries }, by });
    if (!mock.saveOk) return false;
    Object.assign(mock.settings, entries);
    return true;
  },
}));

vi.mock('@/lib/audit-store', () => ({
  writeAudit: async (e: Record<string, unknown>) => { mock.audit.push(e); },
}));

import { GET, PUT } from '@/app/api/hr/settings/route';
import {
  DEFAULT_LEAVE_POLICY, LEAVE_POLICY_KEYS, leavePolicyFromSettings, leavePolicyToSettings, parsePolicyDays,
} from '@/lib/leave-policy';

const ACTORS = {
  employee: { username: 't.arshed', role: 'Employee', dept: 'IT', name: 'Test Arshed', email: 't.arshed@example.test' },
  manager: { username: 't.lead', role: 'Manager', dept: 'IT', name: 'Test Lead', email: 't.lead@example.test' },
  hr: { username: 't.hr', role: 'Employee', dept: 'HR', name: 'Test HR', email: 't.hr@example.test' },
  admin: { username: 't.admin', role: 'Super Admin', dept: 'Administration', name: 'Test Admin', email: 't.admin@example.test' },
};

function as(actor: keyof typeof ACTORS) {
  const user = ACTORS[actor];
  mock.read.mockResolvedValue({ user, username: user.username });
  mock.write.mockImplementation(async (req: NextRequest) => {
    if (!req.headers.get('x-csrf-token')) {
      return NextResponse.json({ error: 'CSRF token required' }, { status: 403 });
    }
    return { user, username: user.username };
  });
}

const get = () => GET(new NextRequest('http://localhost/api/hr/settings'));

const putBody = (body: unknown, csrf = true) => PUT(new NextRequest('http://localhost/api/hr/settings', {
  method: 'PUT',
  headers: { 'content-type': 'application/json', ...(csrf ? { 'x-csrf-token': 'test-token' } : {}) },
  body: JSON.stringify(body),
}));

const put = (policy: unknown, csrf = true) => putBody({ policy }, csrf);

beforeEach(() => {
  vi.resetAllMocks();
  mock.settings = {};
  mock.writes = [];
  mock.audit = [];
  mock.saveOk = true;
  as('hr');
});

describe('reading the policy', () => {
  it('falls back to the policy the ERP shipped with when nothing is recorded', () => {
    expect(leavePolicyFromSettings(null)).toEqual({ annual: 30, sick: 15, emergency: 6, unpaid: 30 });
    expect(leavePolicyFromSettings({})).toEqual(DEFAULT_LEAVE_POLICY);
  });

  it('uses the days HR recorded', () => {
    expect(leavePolicyFromSettings({ leaveAnnualDays: '45', leaveSickDays: '10' }))
      .toEqual({ annual: 45, sick: 10, emergency: 6, unpaid: 30 });
  });

  it('treats an impossible or blank value as unrecorded, never as zero days', () => {
    expect(leavePolicyFromSettings({ leaveAnnualDays: '-5' }).annual).toBe(30);
    expect(leavePolicyFromSettings({ leaveSickDays: 'many' }).sick).toBe(15);
    expect(leavePolicyFromSettings({ leaveEmergencyDays: '' }).emergency).toBe(6);
    expect(leavePolicyFromSettings({ leaveUnpaidDays: '9999' }).unpaid).toBe(30);
  });

  it('keeps zero when HR really granted no days', () => {
    expect(leavePolicyFromSettings({ leaveAnnualDays: '0' }).annual).toBe(0);
    expect(parsePolicyDays(0)).toBe(0);
    expect(parsePolicyDays('366')).toBe(366);
  });

  it('refuses values that are not day counts', () => {
    expect(parsePolicyDays(367)).toBeNull();
    expect(parsePolicyDays(-1)).toBeNull();
    expect(parsePolicyDays(null)).toBeNull();
    expect(parsePolicyDays(undefined)).toBeNull();
    expect(parsePolicyDays(true)).toBeNull();
    expect(parsePolicyDays({ annual: 30 })).toBeNull();
    expect(parsePolicyDays(NaN)).toBeNull();
  });

  it('round-trips through the settings keys', () => {
    const policy = { annual: 45, sick: 10, emergency: 4, unpaid: 0 };
    expect(leavePolicyFromSettings(leavePolicyToSettings(policy))).toEqual(policy);
    expect(Object.keys(leavePolicyToSettings(policy)).sort()).toEqual(Object.values(LEAVE_POLICY_KEYS).sort());
  });
});

describe('GET /api/hr/settings', () => {
  it('gives any signed-in account the policy, and tells it whether it may edit', async () => {
    as('employee');
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, policy: DEFAULT_LEAVE_POLICY, canEdit: false });
  });

  it('recognises HR administration by department, not by a Manager title', async () => {
    as('hr');
    expect((await (await get()).json()).canEdit).toBe(true);
    as('admin');
    expect((await (await get()).json()).canEdit).toBe(true);
    as('manager');
    expect((await (await get()).json()).canEdit).toBe(false);
  });

  it('returns the recorded days rather than the defaults', async () => {
    mock.settings = { leaveAnnualDays: '45' };
    expect((await (await get()).json()).policy.annual).toBe(45);
  });

  it('refuses an unauthenticated caller', async () => {
    mock.read.mockResolvedValue(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }));
    expect((await get()).status).toBe(401);
  });
});

describe('PUT /api/hr/settings', () => {
  it('lets HR administration change the policy and leaves an audit trail', async () => {
    const res = await put({ annual: 45, sick: 15, emergency: 6, unpaid: 30 });
    expect(res.status).toBe(200);
    expect((await res.json()).policy.annual).toBe(45);
    expect(mock.settings.leaveAnnualDays).toBe('45');
    expect(mock.writes).toHaveLength(1);
    expect(mock.writes[0].by).toBe('t.hr');
    expect(mock.audit).toHaveLength(1);
    expect(mock.audit[0]).toMatchObject({
      action: 'hr.policy.update', actor: 't.hr', module: 'HR', target: 'leave_policy',
      details: 'annual 30 → 45 days',
    });
  });

  it('keeps the buckets the caller did not send', async () => {
    mock.settings = { leaveSickDays: '10' };
    expect((await put({ annual: 45 })).status).toBe(200);
    expect(mock.settings).toMatchObject({ leaveAnnualDays: '45', leaveSickDays: '10' });
    expect(mock.audit[0].details).toBe('annual 30 → 45 days');
  });

  it.each(['employee', 'manager'] as const)('refuses a %s even with a CSRF token', async (actor) => {
    as(actor);
    const res = await put({ annual: 45 });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/Only HR administration/);
    expect(mock.writes).toHaveLength(0);
    expect(mock.audit).toHaveLength(0);
    expect(mock.settings.leaveAnnualDays).toBeUndefined();
  });

  it('refuses a write without a CSRF token', async () => {
    expect((await put({ annual: 45 }, false)).status).toBe(403);
    expect(mock.writes).toHaveLength(0);
  });

  it.each([-1, 367, 'many', null, true])('refuses the impossible day count %s', async (value) => {
    const res = await put({ annual: value });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Annual Leave must be between 0 and 366 days/);
    expect(mock.writes).toHaveLength(0);
    expect(mock.audit).toHaveLength(0);
  });

  it('refuses a body with no policy in it', async () => {
    expect((await putBody({ annual: 45 })).status).toBe(400);
    expect((await putBody(null)).status).toBe(400);
    expect((await putBody({ policy: [45] })).status).toBe(400);
  });

  it('refuses a policy with no recognised leave type', async () => {
    const res = await put({ overtime: 10 });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/No leave policy values/);
    expect(mock.writes).toHaveLength(0);
  });

  it('writes nothing and audits nothing when the days did not change', async () => {
    const res = await put({ annual: 30 });
    expect(res.status).toBe(200);
    expect(mock.writes).toHaveLength(0);
    expect(mock.audit).toHaveLength(0);
  });

  it('reports a store that could not save instead of claiming success', async () => {
    mock.saveOk = false;
    const res = await put({ annual: 45 });
    expect(res.status).toBe(500);
    expect(mock.audit).toHaveLength(0);
  });

  it('ignores a crafted key and writes only the four leave settings', async () => {
    const payload = JSON.parse('{"annual":40,"__proto__":{"polluted":true},"currency":"USD"}');
    expect((await put(payload)).status).toBe(200);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.keys(mock.writes[0].entries).sort()).toEqual(Object.values(LEAVE_POLICY_KEYS).sort());
    expect(mock.settings.currency).toBeUndefined();
  });
});