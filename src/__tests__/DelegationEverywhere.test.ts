import { beforeEach, describe, expect, it, vi } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';

const state = vi.hoisted(() => ({ db: null as Database | null }));
vi.mock('@/lib/db', async load => ({
  ...await load<typeof import('@/lib/db')>(),
  getDb: async () => state.db,
  saveDb: vi.fn(),
}));
vi.mock('@/lib/user-store', () => ({ getUsers: async () => [], getUserByUsername: async () => null }));

import { acceptDelegation, createDelegation, pickApprover } from '@/lib/approval-engine';
import { beginChangeContext, currentChangeActor, resetChangeLogCache } from '@/lib/change-log';
import { coveredHrRows, hrWriteDenial, type HrScope } from '@/lib/hr-access';
import { canApprovePurchase } from '@/lib/finance-purchase-posting';
import { USERS } from '@/data/users';

beforeEach(async () => {
  const SQL = await initSqlJs();
  state.db = new SQL.Database();
  resetChangeLogCache();
});

const today = new Date().toISOString().slice(0, 10);
const u = (name: string) => ({ ...USERS.find(x => x.username === name)! });
const staff = u('arshed');   // Employee, IT
const finMgr = u('asma');    // Manager, Finance

const cover = async (input: Parameters<typeof createDelegation>[0]) => acceptDelegation((await createDelegation(input, input.delegator)).id, input.delegate);

describe('out of office across approval types (B4b)', () => {
  it('uses the actor’s own authority first, without "on behalf of"', async () => {
    const holder = beginChangeContext(); holder.user = finMgr.username;
    const pick = await pickApprover(finMgr, p => canApprovePurchase(p));
    expect(pick?.onBehalfOf).toBeNull();
    expect(currentChangeActor()?.onBehalfOf).toBeNull();
  });

  it('borrows the absent approver’s authority only while covering, and marks it', async () => {
    const holder = beginChangeContext(); holder.user = staff.username;
    expect(await pickApprover(staff, p => canApprovePurchase(p))).toBeNull();
    await cover({ delegator: finMgr.username, delegate: staff.username, startDate: today, endDate: today });
    const pick = await pickApprover(staff, p => canApprovePurchase(p));
    expect(pick).toMatchObject({ onBehalfOf: finMgr.username });
    expect(pick?.profile.username).toBe(finMgr.username);
    expect(currentChangeActor()?.onBehalfOf).toBe(finMgr.username);
  });

  it('never decides the absent approver’s own record', async () => {
    await cover({ delegator: finMgr.username, delegate: staff.username, startDate: today, endDate: today });
    expect(await pickApprover(staff, p => canApprovePurchase(p), [finMgr.name])).toBeNull();
    expect(await pickApprover(staff, p => canApprovePurchase(p), [finMgr.username])).toBeNull();
  });

  it('stops when the period is over', async () => {
    await cover({ delegator: finMgr.username, delegate: staff.username, startDate: today, endDate: today });
    state.db!.run("UPDATE approval_delegations SET start_date = '2026-01-01', end_date = '2026-01-02'");
    expect(await pickApprover(staff, p => canApprovePurchase(p))).toBeNull();
  });
});

describe('HR requests while covering', () => {
  const managerScope: HrScope = {
    actor: { username: 'mgr', role: 'Manager', dept: 'IT' }, isHrAdmin: false, isPayrollStaff: false, isManager: true,
    ownEmpIds: ['E-MGR'], teamEmpIds: ['E-1', 'E-2'], visibleEmpIds: ['E-MGR', 'E-1', 'E-2'],
  };
  const rows = [
    { id: 'L1', empId: 'E-1', status: 'Pending' },
    { id: 'L2', empId: 'E-2', status: 'Approved' },
    { id: 'L3', empId: 'E-MGR', status: 'Pending' },
    { id: 'L4', empId: 'E-9', status: 'Pending' },
  ];
  it('shows the delegate only open requests of the absent manager’s team, not the manager’s own', () => {
    expect(coveredHrRows('leave_requests', rows, [{ scope: managerScope }]).map(r => r.id)).toEqual(['L1']);
    expect(coveredHrRows('payroll', rows, [{ scope: managerScope }])).toEqual([]);
  });
  it('the absent manager’s scope allows the manager step on their team member’s leave', () => {
    expect(hrWriteDenial({ table: 'leave_requests', incoming: { id: 'L1', empId: 'E-1', status: 'Manager Approved' }, existing: rows[0], scope: managerScope })).toBeNull();
    expect(hrWriteDenial({ table: 'leave_requests', incoming: { id: 'L3', empId: 'E-MGR', status: 'Manager Approved' }, existing: rows[2], scope: managerScope })).not.toBeNull();
  });
});
