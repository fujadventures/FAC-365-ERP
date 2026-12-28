import { describe, expect, it } from 'vitest';
import { typicalDays, openLoad, isoInDays, isoWorkingDay, requestGuide, withOutline } from '@/lib/request-form';
import { canAccessDepartmentRequest } from '@/lib/request-access';

const done = (dept: string, category: string, date: string, resolvedDate: string) =>
  ({ targetDept: dept, category, date, resolvedDate, status: 'Completed' });

describe('New request form helpers', () => {
  it('typical reply time is the median of finished requests of the same type', () => {
    const rows = [
      done('finance', 'LPO Request', '2026-12-01 09:00', '2026-12-03 09:00'),
      done('finance', 'LPO Request', '2026-12-02 09:00', '2026-12-06 09:00'),
      done('finance', 'LPO Request', '2026-12-05 09:00', '2026-12-08 09:00'),
      done('finance', 'Petty Cash Request', '2026-12-01 09:00', '2026-12-20 09:00'),
    ];
    expect(typicalDays(rows, 'finance', 'LPO Request')).toEqual({ days: 3, count: 3 });
  });

  it('gives no typical time below three finished requests', () => {
    const rows = [done('it', 'Technical Support', '2026-12-01 09:00', '2026-12-02 09:00')];
    expect(typicalDays(rows, 'it', 'Technical Support')).toBeNull();
    expect(typicalDays(rows, '', '')).toBeNull();
  });

  it('counts only open requests held by the employee', () => {
    const rows = [
      { assignedTo: 'arshed', status: 'In Progress' },
      { assignedOfficer: 'arshed', status: 'Assigned' },
      { assignedTo: 'arshed', status: 'Completed' },
      { assignedTo: 'someone', status: 'In Progress' },
    ];
    expect(openLoad(rows, 'arshed')).toBe(2);
  });

  it('quick dates skip the weekend', () => {
    const friday = new Date(2026, 11, 25);
    expect(isoInDays(1, friday)).toBe('2026-12-26');
    expect(isoWorkingDay(1, friday)).toBe('2026-12-28');
  });

  it('adds the outline for the category after existing text', () => {
    expect(withOutline('', 'Petty Cash Request')).toBe(requestGuide('Petty Cash Request').outline);
    expect(withOutline('Need cash  ', 'Unknown')).toBe(`Need cash\n\n${requestGuide('Unknown').outline}`);
  });
});

describe('request visibility for people copied on a request', () => {
  const row = { targetDept: 'finance', submittedDept: 'HR', submittedBy: 'staff.one', submittedName: 'Staff One', watchers: ['cc.person'] };
  it('a copied person can open the request', () => {
    expect(canAccessDepartmentRequest({ username: 'cc.person', name: 'CC Person', role: 'Employee', dept: 'IT' }, row)).toBe(true);
  });
  it('someone not copied still cannot', () => {
    expect(canAccessDepartmentRequest({ username: 'other', name: 'Other', role: 'Employee', dept: 'IT' }, row)).toBe(false);
  });
});
