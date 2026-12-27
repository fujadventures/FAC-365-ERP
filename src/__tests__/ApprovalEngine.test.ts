import { beforeEach, describe, expect, it, vi, afterAll, beforeAll } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';

const state = vi.hoisted(() => ({ db: null as Database | null }));

vi.mock('@/lib/db', async load => ({
  ...await load<typeof import('@/lib/db')>(),
  getDb: async () => state.db,
  saveDb: vi.fn(),
}));
vi.mock('@/lib/user-store', () => ({
  getUsers: async () => [],
  getUserByUsername: async () => null,
}));

import {
  acceptDelegation, activeDelegateOf, activeDelegatorsFor, createDelegation, DelegationError, getSettings,
  listDelegations, meetsApproverRole, revokeDelegation, runSlaSweep, saveSettings, workingDaysBetween,
} from '@/lib/approval-engine';
import { listNotifications } from '@/lib/notification-store';
import { requestDecisionCheck } from '@/lib/request-delegation';
import { USERS } from '@/data/users';

beforeEach(async () => {
  const SQL = await initSqlJs();
  state.db = new SQL.Database();
});

// Real seed users: a = a department manager (Finance), b = a manager of another
// department (Marketing), staff = an employee whose line manager is neither.
const managers = USERS.filter(u => u.role === 'Manager' && u.status !== 'Inactive');
const a = USERS.find(u => u.username === 'asma')!;
const b = USERS.find(u => u.username === 'ramy')!;
const staff = USERS.find(u => u.username === 'arshed')!;

/** Since the Organization rebuild a delegate has to say yes before the cover starts. */
async function cover(input: Parameters<typeof createDelegation>[0]) {
  const record = await createDelegation(input, input.delegator);
  await acceptDelegation(record.id, input.delegate);
  return record;
}

describe('approval rules (B4, Dec 2026)', () => {
  it('starts a new installation with the reminder rules Ramy approved, and no amount limits', async () => {
    const s = await getSettings();
    expect(s).toMatchObject({ reminderDays: 2, secondReminderDays: 4, escalationDays: 5, escalateTo: 'manager', highPriorityHalf: true, workingDays: true });
    expect(s.amountLimits).toEqual([]);
    expect(s.updatedBy).toMatch(/Ramy Osama/);
  });

  it('never re-applies the approved rules over an administrator’s change', async () => {
    await getSettings();
    await saveSettings({}, 'admin'); // administrator switches everything off
    const s = await getSettings();
    expect(s.reminderDays).toBeNull();
    expect(s.escalationDays).toBeNull();
  });

  it('counts working days, Monday to Friday', () => {
    // Thu 10 Dec 2026 → Tue 15 Dec 2026: Fri, Mon, Tue = 3 working days
    expect(workingDaysBetween('2026-12-10T08:00:00Z', new Date('2026-12-15T10:00:00Z'))).toBe(3);
    expect(workingDaysBetween('2026-12-12T08:00:00Z', new Date('2026-12-13T10:00:00Z'))).toBe(0);
  });

  it('keeps only valid values when saving', async () => {
    const s = await saveSettings({ reminderDays: 2, escalationDays: -1 as never, amountLimits: [{ module: 'procurement', amount: 50000, approverRole: 'Director' }, { module: '', amount: 1, approverRole: 'x' }] }, 'admin');
    expect(s.reminderDays).toBe(2);
    expect(s.escalationDays).toBeNull();
    expect(s.amountLimits).toEqual([{ module: 'procurement', amount: 50000, approverRole: 'Director' }]);
    expect((await getSettings()).updatedBy).toBe('admin');
  });
});

describe('out of office (delegation)', () => {
  // The dates below are fixed, so the clock is too.
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-19T08:00:00Z') }); });
  afterAll(() => { vi.useRealTimers(); });

  it('is active only between its dates and ends by itself', async () => {
    await createDelegation({ delegator: a.username, delegate: b.username, startDate: '2026-11-20', endDate: '2026-11-24' }, a.username);
    expect(await activeDelegatorsFor(b.username, '2026-11-22')).toEqual([]); // not accepted yet
    await cover({ delegator: a.username, delegate: b.username, startDate: '2026-12-20', endDate: '2026-12-24' });
    expect(await activeDelegatorsFor(b.username, '2026-12-19')).toEqual([]);
    expect(await activeDelegatorsFor(b.username, '2026-12-22')).toEqual([a.username]);
    expect(await activeDelegateOf(a.username, '2026-12-24')).toBe(b.username);
    expect(await activeDelegatorsFor(b.username, '2026-12-25')).toEqual([]);
  });

  it('tells the delegate', async () => {
    await createDelegation({ delegator: a.username, delegate: b.username, startDate: '2026-12-20', endDate: '2026-12-24' }, a.username);
    const n = await listNotifications(b.username, false);
    expect(n[0].message).toContain(`you are asked to cover approvals for ${a.name}`);
  });

  it('refuses self-delegation, reversed dates, unknown people and chains', async () => {
    await expect(createDelegation({ delegator: a.username, delegate: a.username, startDate: '2026-12-20', endDate: '2026-12-21' }, a.username)).rejects.toBeInstanceOf(DelegationError);
    await expect(createDelegation({ delegator: a.username, delegate: b.username, startDate: '2026-12-21', endDate: '2026-12-20' }, a.username)).rejects.toThrow(/before the start/);
    await expect(createDelegation({ delegator: a.username, delegate: 'nobody.here', startDate: '2026-12-20', endDate: '2026-12-21' }, a.username)).rejects.toThrow(/not a known/);
    await createDelegation({ delegator: b.username, delegate: a.username, startDate: '2026-12-20', endDate: '2026-12-22' }, b.username);
    await expect(createDelegation({ delegator: a.username, delegate: b.username, startDate: '2026-12-21', endDate: '2026-12-23' }, a.username)).rejects.toThrow(/away in the same period/);
  });

  it('can be ended early by the two people in it or an administrator, nobody else', async () => {
    const d = await cover({ delegator: a.username, delegate: b.username, startDate: '2026-12-20', endDate: '2026-12-24' });
    await expect(revokeDelegation(d.id, staff.username, false)).rejects.toBeInstanceOf(DelegationError);
    expect(await revokeDelegation(d.id, a.username, false)).toBe(true);
    expect(await activeDelegatorsFor(b.username, '2026-12-22')).toEqual([]);
    expect((await listDelegations({ username: a.username }))[0].revokedBy).toBe(a.username);
  });
});

describe('no self-approval and acting on behalf', () => {
  const request = (submitter: { username: string; name: string }, dept: string) => ({
    id: 'REQ-1', status: 'Pending Department Approval', targetDept: dept,
    submittedBy: submitter.username, submittedName: submitter.name, deptHeadApproval: null,
  });

  it('stops the requester approving their own request', async () => {
    const r = request(a, a.dept);
    const res = await requestDecisionCheck({ ...a }, { ...r, deptHeadApproval: 'Approved' }, r);
    expect(res.denial).toMatch(/your own request/);
  });

  it('lets a delegate decide for the absent manager and records on whose behalf', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const r = request(staff, a.dept);
    const before = await requestDecisionCheck({ ...b }, { ...r, deptHeadApproval: 'Approved' }, r);
    expect(before.denial).not.toBeNull();
    await cover({ delegator: a.username, delegate: b.username, startDate: today, endDate: today });
    const after = await requestDecisionCheck({ ...b }, { ...r, deptHeadApproval: 'Approved' }, r);
    expect(after).toEqual({ denial: null, onBehalfOf: a.username });
  });
});

describe('reminder job', () => {
  const item = { key: 'request:REQ-9', title: 'Trail signage', holder: '', since: '2026-12-01T08:00:00Z' };

  it('does nothing while the rules are off', async () => {
    await saveSettings({}, 'admin');
    const r = await runSlaSweep([{ ...item, holder: a.username }], new Date('2026-12-16T08:00:00Z'));
    expect(r).toMatchObject({ off: true, reminders: 0, escalations: 0 });
    expect(await listNotifications(a.username, false)).toHaveLength(0);
  });

  it('reminds the holder and their delegate once, and escalates once', async () => {
    await saveSettings({ reminderDays: 2, escalationDays: 5, escalateTo: b.username, workingDays: false }, 'admin');
    const today = new Date().toISOString().slice(0, 10);
    const stand = managers.find(m => ![a.username, b.username].includes(m.username) && m.dept !== 'Management')!;
    await cover({ delegator: a.username, delegate: stand.username, startDate: today, endDate: today });
    const now = new Date(Date.parse(item.since) + 6 * 86400000);
    const first = await runSlaSweep([{ ...item, holder: a.username }], now);
    expect(first).toMatchObject({ reminders: 2, escalations: 1 });
    const second = await runSlaSweep([{ ...item, holder: a.username }], now);
    expect(second).toMatchObject({ reminders: 0, escalations: 0 });
    expect((await listNotifications(b.username, false))[0].message).toMatch(/^Escalated/);
  });

  it('does not remind before the waiting time', async () => {
    await saveSettings({ reminderDays: 3, workingDays: false }, 'admin');
    const r = await runSlaSweep([{ ...item, holder: a.username }], new Date(Date.parse(item.since) + 1 * 86400000));
    expect(r.reminders).toBe(0);
  });
});

describe('amount limits', () => {
  it('maps a Director limit to organisation-level access only', () => {
    expect(meetsApproverRole({ role: 'Staff', dept: 'Finance' } as never, 'Director')).toBe(false);
  });
});
