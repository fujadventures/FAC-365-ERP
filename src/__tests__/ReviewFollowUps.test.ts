import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

/*
 * Follow-ups from the December 2026 code review (medium and low findings):
 * audit rows are append-only, logout clears cached records, the login guard
 * shares one budget per account and locks after repeated failures, search
 * reads real columns with the same row rules as /api/data, and journal lines
 * must point at a known account with one positive side.
 */

const mock = vi.hoisted(() => ({
  actor: null as null | { username: string; role: string; dept: string; name: string; email: string },
  data: {} as Record<string, Record<string, unknown>[]>,
}));

vi.mock('@/lib/auth', () => ({
  authenticate: async () => ({ user: mock.actor, username: mock.actor?.username }),
  authenticateCsrf: async () => ({ user: mock.actor, username: mock.actor?.username }),
}));

vi.mock('@/lib/db', () => ({
  getDb: async () => ({ run: () => {}, exec: () => [] }),
  queryAll: (_db: unknown, table: string) => mock.data[table] || [],
  queryById: (_db: unknown, table: string, id: string) =>
    (mock.data[table] || []).find(r => String(r.id) === id) || null,
  upsert: (_db: unknown, table: string, row: Record<string, unknown>) => {
    (mock.data[table] ||= []).push({ ...row }); return true;
  },
  saveDb: () => {},
  remove: () => true,
}));

vi.mock('@/app/api/sync/store', () => ({
  getAll: async (table: string) => mock.data[table] || [],
  getAllRequests: async () => mock.data.requests || [],
  createOrUpdate: async (table: string, row: Record<string, unknown>) => { (mock.data[table] ||= []).push({ ...row }); return true; },
  deleteById: async () => true,
  bumpDataStamp: () => {},
}));

import { POST as dataPost } from '@/app/api/data/route';
import { GET as search } from '@/app/api/search/route';
import { clearCachedBusinessData, isPreferenceKey } from '@/lib/session-cache';
import {
  clearPasswordFailures, lockoutRemaining, recordPasswordFailure, takePasswordAttempt,
} from '@/lib/login-guard';
import { isSecretColumn } from '@/lib/table-access';

const ACT = (username: string, role: string, dept: string) => ({
  username, role, dept, name: `${username} name`, email: `${username}@example.test`,
});

const post = (body: unknown) => dataPost(new NextRequest('http://localhost/api/data', {
  method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
}));

beforeEach(() => { mock.data = {}; mock.actor = null; });

describe('audit tables through /api/data', () => {
  it('refuses any bridge write to the main audit trail, even from an administrator', async () => {
    mock.actor = ACT('admin', 'Super Admin', 'Management');
    const res = await post({ table: 'audit_logs', data: { id: 'A1', action: 'Fake', user: 'someone' } });
    expect(res.status).toBe(403);
    expect(mock.data.audit_logs).toBeUndefined();
  });

  it('adds a new module audit row and stamps the author from the session', async () => {
    mock.actor = ACT('it.tech', 'Employee', 'IT');
    const res = await post({ table: 'it_audit_log', data: { id: 'ITAUD-1', action: 'Created', user: 'Somebody Else' } });
    expect(res.status).toBe(200);
    expect(mock.data.it_audit_log[0].user).toBe('it.tech name');
  });

  it('refuses to overwrite an existing module audit row', async () => {
    mock.actor = ACT('it.tech', 'Employee', 'IT');
    mock.data.it_audit_log = [{ id: 'ITAUD-1', action: 'Created', user: 'it.tech name' }];
    const res = await post({ table: 'it_audit_log', data: { id: 'ITAUD-1', action: 'Deleted nothing' } });
    expect(res.status).toBe(409);
    expect(mock.data.it_audit_log).toHaveLength(1);
    expect(mock.data.it_audit_log[0].action).toBe('Created');
  });

  it('uses the actor column for the training audit log', async () => {
    mock.actor = ACT('trainer', 'Employee', 'Training');
    const res = await post({ table: 'training_audit_log', data: { id: 'TAUD-1', action: 'Graded', actor: 'Forged' } });
    expect(res.status).toBe(200);
    expect(mock.data.training_audit_log[0].actor).toBe('trainer name');
  });
});

describe('logout cache clearing', () => {
  it('removes cached records and keeps display preferences', () => {
    localStorage.setItem('hr_employees', '[{"id":"E1"}]');
    localStorage.setItem('fin_lpos_v2', '[]');
    localStorage.setItem('kpi_custom', '{}');
    localStorage.setItem('erpLang', 'ar');
    localStorage.setItem('dt:/hr|Employees|name', '{}');
    sessionStorage.setItem('draft', 'x');
    clearCachedBusinessData();
    expect(localStorage.getItem('hr_employees')).toBeNull();
    expect(localStorage.getItem('fin_lpos_v2')).toBeNull();
    expect(localStorage.getItem('kpi_custom')).toBeNull();
    expect(sessionStorage.getItem('draft')).toBeNull();
    expect(localStorage.getItem('erpLang')).toBe('ar');
    expect(localStorage.getItem('dt:/hr|Employees|name')).toBe('{}');
    expect(isPreferenceKey('erp_api_token')).toBe(false);
  });
});

describe('login guard', () => {
  it('locks an account after five failures and grows the lock', () => {
    const now = 1_000_000;
    const name = 'Guard.Test';
    clearPasswordFailures(name);
    for (let i = 0; i < 4; i++) recordPasswordFailure(name, now);
    expect(lockoutRemaining(name, now)).toBe(0);
    recordPasswordFailure(name, now);
    expect(lockoutRemaining(name, now)).toBe(60_000);
    recordPasswordFailure(name, now);
    expect(lockoutRemaining('guard.test', now)).toBe(120_000);
    clearPasswordFailures(name);
    expect(lockoutRemaining(name, now)).toBe(0);
  });

  it('caps the lock at fifteen minutes', () => {
    const now = 2_000_000;
    clearPasswordFailures('cap.test');
    for (let i = 0; i < 20; i++) recordPasswordFailure('cap.test', now);
    expect(lockoutRemaining('cap.test', now)).toBe(15 * 60_000);
    clearPasswordFailures('cap.test');
  });

  it('shares one budget of ten attempts a minute per account', () => {
    const name = `budget.${Date.now()}`;
    for (let i = 0; i < 10; i++) expect(takePasswordAttempt(name)).toBe(true);
    expect(takePasswordAttempt(name.toUpperCase())).toBe(false);
  });
});

describe('global search', () => {
  const find = async (q: string) => {
    const res = await search(new NextRequest(`http://localhost/api/search?q=${encodeURIComponent(q)}`));
    return (await res.json()).results as { type: string; title: string }[];
  };

  it('finds rows in tables that keep real columns, not only requests', async () => {
    mock.actor = ACT('admin', 'Super Admin', 'Management');
    mock.data.projects = [{ id: 'P1', name: 'Wadi trail upgrade', status: 'Active' }];
    mock.data.assets = [{ id: 'AS1', name: 'Trail buggy', status: 'In Use' }];
    mock.data.requests = [{ id: 'R1', title: 'Trail signage', status: 'Open' }];
    const types = (await find('trail')).map(r => r.type).sort();
    expect(types).toEqual(['assets', 'projects', 'requests']);
  });

  it('skips deleted rows', async () => {
    mock.actor = ACT('admin', 'Super Admin', 'Management');
    mock.data.projects = [{ id: 'P1', name: 'Old trail', isDeleted: 1 }];
    expect(await find('trail')).toEqual([]);
  });

  it('only searches directory fields of employees for a non-HR account', async () => {
    mock.actor = ACT('emp1', 'Employee', 'Projects');
    mock.data.employees = [{ id: 'E1', name: 'Sara Ali', dept: 'HR', salary: 'secret-salary-99' }];
    expect(await find('secret-salary')).toEqual([]);
  });
});

describe('secret columns', () => {
  it('matches resetToken however it is cased', () => {
    expect(isSecretColumn('resetToken')).toBe(true);
  });
});
