import { beforeEach, describe, expect, it, vi } from 'vitest';
import { scopeHrRows, hrWriteDenial, hrTableDenial, resolveHrScope, stampGmApproval, type HrScope } from '@/lib/hr-access';
import { isHrAdmin, isPayrollStaff } from '@/lib/hr-roles';

/* Isolated fixtures: the database behind hr-access is replaced, so no live
   employee, salary or account record is read by these tests. */
const DIRECTORY = {
  erp_users: [
    { username: 't.arshed', name: 'Test Arshed', role: 'Employee', dept: 'IT', email: 't.arshed@example.test', managerUsername: 't.lead' },
    { username: 't.lead', name: 'Test Lead', role: 'Employee', dept: 'IT', email: 't.lead@example.test', managerUsername: null },
    { username: 't.peer', name: 'Test Peer', role: 'Employee', dept: 'IT', email: 't.peer@example.test', managerUsername: 't.lead' },
    { username: 't.other', name: 'Test Other', role: 'Employee', dept: 'Finance', email: 't.other@example.test', managerUsername: 't.lead' },
  ],
  employees: [
    { id: 'TE001', name: 'Test Arshed', dept: 'IT', email: 't.arshed@example.test' },
    { id: 'TE002', name: 'Test Lead', dept: 'IT', email: 't.lead@example.test' },
    { id: 'TE003', name: 'Test Peer', dept: 'IT', email: 't.peer@example.test' },
    { id: 'TE004', name: 'Test Other', dept: 'Finance', email: 't.other@example.test' },
    { id: 'TE005', name: 'Test Unlinked', dept: 'Finance', email: 't.unlinked@example.test' },
  ],
};

vi.mock('@/lib/db', () => ({
  getDb: async () => ({}),
  queryAll: (_db: unknown, table: string) => (DIRECTORY as Record<string, Record<string, unknown>[]>)[table] || [],
}));

/* Isolated fixtures — the live employee directory is never used in tests. */
function buildScope(overrides: Partial<HrScope> = {}): HrScope {
  return {
    actor: { username: 'arshed', role: 'Employee', dept: 'IT', name: 'Mohammed Arshed', email: 'arshed@adventures.fujairah.ae' },
    isHrAdmin: false,
    isPayrollStaff: false,
    isManager: false,
    ownEmpIds: ['E013'],
    teamEmpIds: [],
    visibleEmpIds: ['E013'],
    ...overrides,
  };
}

const hrAdmin = buildScope({
  actor: { username: 'halima', role: 'Employee', dept: 'HR' },
  isHrAdmin: true, isPayrollStaff: true, visibleEmpIds: ['E001', 'E002', 'E013'],
});
const manager = buildScope({
  actor: { username: 'omar.zain', role: 'Manager', dept: 'Management' },
  isManager: true, ownEmpIds: ['E001'], teamEmpIds: ['E002', 'E013'], visibleEmpIds: ['E001', 'E002', 'E013'],
});

describe('HR role predicates', () => {
  it('distinguishes organisation authority from department management', () => {
    expect(isHrAdmin({ role: 'Manager', dept: 'Management' })).toBe(true);
    expect(isHrAdmin({ role: 'Senior IT Executive', dept: 'IT' })).toBe(false);
    expect(isHrAdmin({ role: 'Employee', dept: 'HR' })).toBe(true);
    expect(isHrAdmin({ role: 'Super Admin', dept: 'Management' })).toBe(true);
  });

  it('limits salary money to HR and Finance', () => {
    expect(isPayrollStaff({ role: 'Manager', dept: 'Management' })).toBe(true);
    expect(isPayrollStaff({ role: 'Employee', dept: 'Finance' })).toBe(true);
    expect(isPayrollStaff({ role: 'Employee', dept: 'HR' })).toBe(true);
  });
});

describe('HR row scoping', () => {
  const payroll = [
    { id: 'PAY-1', empId: 'E013', status: 'Processed', netPay: 23500 },
    { id: 'PAY-2', empId: 'E002', status: 'Processed', netPay: 18000 },
  ];

  it('shows an employee only their own payroll row', () => {
    expect(scopeHrRows('payroll', payroll, buildScope())).toEqual([{ id: 'PAY-1', empId: 'E013', status: 'Processed', netPay: 23500 }]);
  });

  it('shows a manager only their team records, and HR administration everything', () => {
    const leaves = [{ id: 'LV-1', empId: 'E013' }, { id: 'LV-2', empId: 'E002' }, { id: 'LV-3', empId: 'E099' }];
    expect(scopeHrRows('leave_requests', leaves, manager).map(r => r.id)).toEqual(['LV-1', 'LV-2']);
    expect(scopeHrRows('leave_requests', leaves, hrAdmin)).toHaveLength(3);
  });

  it('hides recruitment files and payroll runs from accounts that do not own them', () => {
    expect(scopeHrRows('candidates', [{ id: 'C1' }], manager)).toEqual([]);
    expect(scopeHrRows('payroll_runs', [{ id: 'RUN-1' }], manager)).toEqual([]);
    expect(scopeHrRows('candidates', [{ id: 'C1' }], hrAdmin)).toEqual([{ id: 'C1' }]);
  });

  it('blocks writes and deletes to HR-owned tables for ordinary accounts', () => {
    expect(hrTableDenial(buildScope(), 'payroll', 'write')).toContain('HR administration');
    expect(hrTableDenial(manager, 'payslips', 'delete')).toContain('Only HR administration');
    expect(hrTableDenial(hrAdmin, 'payroll', 'write')).toBeNull();
  });
});

describe('HR write transition enforcement', () => {
  const own = { id: 'LV-1', empId: 'E013', status: 'Manager Approved' };

  it('refuses another employee\'s record', () => {
    const denial = hrWriteDenial({ table: 'leave_requests', incoming: { id: 'LV-9', empId: 'E002', status: 'Pending' }, existing: null, scope: buildScope() });
    expect(denial).toContain('another employee');
  });

  it('refuses to finalise an approval that belongs to HR', () => {
    const denial = hrWriteDenial({ table: 'leave_requests', incoming: { ...own, status: 'Approved' }, existing: own, scope: manager });
    expect(denial).toContain('Only HR administration');
  });

  it('refuses a manager approving their own request', () => {
    const self = { id: 'LV-2', empId: 'E001', status: 'Pending' };
    const denial = hrWriteDenial({ table: 'leave_requests', incoming: { ...self, status: 'Manager Approved' }, existing: self, scope: manager });
    expect(denial).toBeTruthy();
  });

  it('refuses a skipped stage', () => {
    const pending = { id: 'LV-3', empId: 'E002', status: 'Pending' };
    expect(hrWriteDenial({ table: 'leave_requests', incoming: { ...pending, status: 'Approved' }, existing: pending, scope: hrAdmin }))
      .toContain('cannot move from Pending to Approved');
  });

  it('allows the stages the workflow intends', () => {
    const pending = { id: 'LV-3', empId: 'E013', status: 'Pending' };
    expect(hrWriteDenial({ table: 'leave_requests', incoming: { ...pending, status: 'Manager Approved' }, existing: pending, scope: manager })).toBeNull();
    // HR administration approves a colleague's request through the HR stage.
    expect(hrWriteDenial({ table: 'leave_requests', incoming: { id: 'LV-4', empId: 'E002', status: 'Approved' }, existing: { id: 'LV-4', empId: 'E002', status: 'HR Reviewed' }, scope: hrAdmin })).toBeNull();
  });

  describe('leave in the peak season', () => {
    const at = (status: string, from = '2026-12-10', to = '2026-12-15') => ({ id: 'LV-7', empId: 'E013', status, from, to });
    const move = (existing: ReturnType<typeof at>, status: string, scope: HrScope) => hrWriteDenial({ table: 'leave_requests', incoming: { ...existing, status }, existing, scope });
    const hr = buildScope({ actor: { username: 'hala', role: 'Manager', dept: 'HR' }, isHrAdmin: true, ownEmpIds: ['E005'], gmOwners: ['E001'] });
    const gm = buildScope({ actor: { username: 'omar.zain', role: 'Manager', dept: 'Management' }, isHrAdmin: true, ownEmpIds: ['E001'], gmOwners: ['E001'] });
    const admin = buildScope({ actor: { username: 'admin', role: 'Super Admin', dept: 'Management' }, isHrAdmin: true, ownEmpIds: [], gmOwners: ['E001'] });

    it('is finished by the General Manager, after HR', () => {
      expect(move(at('Manager Approved'), 'HR Reviewed', hr)).toBeNull();
      expect(move(at('Manager Approved'), 'Approved', hr)).toContain('General Manager');
      expect(move(at('HR Reviewed'), 'Approved', hr)).toContain('General Manager');
      expect(move(at('Manager Approved'), 'Approved', gm)).toContain('HR reviews it first');
      expect(move(at('HR Reviewed'), 'Approved', gm)).toBeNull();
      expect(move(at('HR Reviewed'), 'Rejected', gm)).toBeNull();
    });
    it('leaves other days to HR', () => {
      expect(move(at('Manager Approved', '2026-12-01', '2026-12-14'), 'Approved', hr)).toBeNull();
      expect(move(at('Manager Approved', '2027-01-16', '2027-01-20'), 'Approved', hr)).toBeNull();
      expect(move(at('Manager Approved', '2027-01-15', '2027-01-20'), 'Approved', hr)).not.toBeNull();
    });
    it('lets an administrator stand in only for the General Manager’s own request', () => {
      expect(move(at('HR Reviewed'), 'Approved', admin)).not.toBeNull();
      const own = { ...at('HR Reviewed'), empId: 'E001' };
      expect(move(own, 'Approved', gm)).not.toBeNull();
      expect(move(own, 'Approved', admin)).toBeNull();
      expect(move(at('HR Reviewed'), 'Approved', { ...admin, gmOwners: [] })).toBeNull();
    });
    it('keeps the reason of the General Manager’s refusal', () => {
      const no: Record<string, unknown> = { ...at('Rejected'), gmApproval: { by: 'Somebody', date: 'x', note: 'Busy week' } };
      stampGmApproval(no, at('HR Reviewed'), 'Omar', '2026-12-28');
      expect(JSON.parse(String(no.gmApproval))).toEqual({ by: 'Omar', date: '2026-12-28', note: 'Busy week' });
    });
    it('takes the signature from the server, never from the screen', () => {
      const sent: Record<string, unknown> = { ...at('HR Reviewed'), gmApproval: { by: 'Somebody', date: '2026-01-01' } };
      stampGmApproval(sent, at('Manager Approved'), 'Hala', '2026-12-28');
      expect(sent.gmApproval).toBeUndefined();
      const last: Record<string, unknown> = { ...at('Approved'), gmApproval: { by: 'Somebody', date: '2026-01-01' } };
      stampGmApproval(last, at('HR Reviewed'), 'Omar', '2026-12-28');
      expect(JSON.parse(String(last.gmApproval))).toEqual({ by: 'Omar', date: '2026-12-28' });
    });
  });

  it('refuses an HR officer approving their own leave request', () => {
    const own = { id: 'LV-1', empId: 'E013', status: 'Manager Approved' };
    // empId E013 is in the HR admin's ownEmpIds — their own record.
    expect(hrWriteDenial({ table: 'leave_requests', incoming: { ...own, status: 'Approved' }, existing: own, scope: hrAdmin }))
      .toContain('not by its owner');
    const self = { id: 'LV-2', empId: 'E013', status: 'Pending' };
    expect(hrWriteDenial({ table: 'leave_requests', incoming: { ...self, status: 'Manager Approved' }, existing: self, scope: hrAdmin }))
      .toBeTruthy();
  });

  it('refuses an HR officer creating a request that skips manager approval', () => {
    const denial = hrWriteDenial({ table: 'leave_requests', incoming: { id: 'LV-9', empId: 'E002', status: 'Approved' }, existing: null, scope: hrAdmin });
    expect(denial).toContain('must start as a submission');
  });

  it('refuses an HR officer granting themselves leave entitlement', () => {
    const entitlement = { id: 'EB-1', empId: 'E013', annual: { total: 30 }, total: 30 };
    const existing = { id: 'EB-1', empId: 'E013', annual: { total: 25 }, total: 25 };
    const denial = hrWriteDenial({ table: 'leave_balances', incoming: entitlement, existing, scope: hrAdmin });
    expect(denial).toContain('leave entitlement');
    // A manager *reducing* or moving their own counters is fine, raising is not.
    const managerOwnTeam = buildScope({ teamEmpIds: ['E013'], visibleEmpIds: ['E013'] });
    expect(hrWriteDenial({ table: 'leave_balances', incoming: { ...entitlement, annual: { total: 20 }, total: 20 }, existing, scope: managerOwnTeam })).toBeNull();
  });

  it('refuses an HR officer editing their own salary record', () => {
    const denial = hrWriteDenial({
      table: 'payroll',
      incoming: { id: 'PAY-1', empId: 'E013', netPay: 40000, status: 'Processed' },
      existing: { id: 'PAY-1', empId: 'E013', netPay: 23500, status: 'Processed' },
      scope: hrAdmin,
    });
    expect(denial).toContain('own salary records');
    // A colleague's salary row stays administrative work.
    const colleague = hrWriteDenial({
      table: 'payroll',
      incoming: { id: 'PAY-2', empId: 'E002', netPay: 19000, status: 'Processed' },
      existing: { id: 'PAY-2', empId: 'E002', netPay: 18000, status: 'Processed' },
      scope: hrAdmin,
    });
    expect(colleague).toBeNull();
  });

  it('will not let a client create a record that is already approved', () => {
    const denial = hrWriteDenial({ table: 'hr_doc_requests', incoming: { id: 'DOC-9', empId: 'E013', status: 'Completed' }, existing: null, scope: buildScope() });
    expect(denial).toContain('must start as a submission');
  });

  it('keeps a finished request read-only for its owner', () => {
    const done = { id: 'SR-1', empId: 'E013', status: 'Completed' };
    expect(hrWriteDenial({ table: 'hr_service_requests', incoming: { ...done, details: 'changed' }, existing: done, scope: buildScope() }))
      .toContain('read-only');
  });
});

describe('HR scope resolution from the directory', () => {
  it('maps an account to exactly one employee by email, and their team by manager', async () => {
    const scope = await resolveHrScope({ username: 't.lead', role: 'Senior IT Executive', dept: 'IT', email: 't.lead@example.test' });
    expect(scope.ownEmpIds).toEqual(['TE002']);
    expect(scope.teamEmpIds.sort()).toEqual(['TE001', 'TE003']);
    expect(scope.isHrAdmin).toBe(false);
    expect(scope.isManager).toBe(true);
  });

  it('gives an ordinary employee only themselves', async () => {
    const scope = await resolveHrScope({ username: 't.arshed', role: 'Employee', dept: 'IT', email: 't.arshed@example.test' });
    expect(scope.ownEmpIds).toEqual(['TE001']);
    expect(scope.teamEmpIds).toEqual([]);
    expect(scope.visibleEmpIds).toEqual(['TE001']);
  });

  it('recognises HR and Finance by department, not by job title', async () => {
    const hr = await resolveHrScope({ username: 't.peer', role: 'Senior HR Executive', dept: 'HR', email: 't.peer@example.test' });
    expect(hr.isHrAdmin).toBe(true);
    expect(hr.isPayrollStaff).toBe(true);
    const finance = await resolveHrScope({ username: 't.other', role: 'Employee', dept: 'Finance', email: 't.other@example.test' });
    expect(finance.isHrAdmin).toBe(false);
    expect(finance.isPayrollStaff).toBe(true);
  });

  it('returns no rows to an account that cannot be mapped to an employee', async () => {
    const scope = await resolveHrScope({ username: 't.unknown', role: 'Employee', dept: 'Operations', email: 'nope@example.test' });
    expect(scope.visibleEmpIds).toEqual([]);
    expect(scopeHrRows('attendance', [{ id: 'A1', empId: 'TE001' }], scope)).toEqual([]);
  });

  it('never leaks another employee\'s payslip through the row scope', async () => {
    const scope = await resolveHrScope({ username: 't.arshed', role: 'Employee', dept: 'IT', email: 't.arshed@example.test' });
    const slips = [{ id: 'P1', empId: 'TE001', status: 'Released', netSalary: 100 }, { id: 'P2', empId: 'TE003', status: 'Released', netSalary: 200 }];
    expect(scopeHrRows('payslips', slips, scope)).toEqual([{ id: 'P1', empId: 'TE001', status: 'Released', netSalary: 100 }]);
  });
});
