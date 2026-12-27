import { describe, expect, it } from 'vitest';
import { canOpen } from '@/lib/can-open';
import { getAllowedModules } from '@/data/constants';

describe('dashboard buttons open only pages the person may see', () => {
  const head = { dept: 'IT', role: 'Manager' };
  const gm = { dept: 'Management', role: 'Super Admin' };
  it('hides centre pages from a unit head and keeps their own department', () => {
    expect(getAllowedModules(head.dept, head.role)).not.toContain('admin-panel');
    expect(canOpen(head, 'admin-panel')).toBe(false);
    expect(canOpen(head, '/administration/outgoing')).toBe(false);
    // Since the Organization rebuild a manager sees the budgets of the own department, and everybody the approvals.
    expect(canOpen(head, 'budget-management')).toBe(true);
    expect(canOpen({ dept: 'IT', role: 'Employee' }, 'budget-management')).toBe(false);
    expect(canOpen({ dept: 'IT', role: 'Employee' }, 'approvals-inbox')).toBe(true);
    expect(canOpen(head, '/requests?new=1')).toBe(true);
    expect(canOpen(head, 'requests')).toBe(true);
    expect(canOpen(head, '/it/calendar')).toBe(true);
    expect(canOpen(head, '/finance/budget')).toBe(false);
  });
  it('shows everything to organisation-wide roles', () => {
    for (const to of ['budget-management', 'approvals-inbox', '/administration/calendar', '/finance/budget?x=1']) expect(canOpen(gm, to)).toBe(true);
  });
  it('keeps the links of a department opened while covering for a colleague', () => {
    expect(canOpen(head, 'marketing-social', 'marketing')).toBe(true);
    expect(canOpen(head, '/marketing/leads', 'marketing')).toBe(true);
    expect(canOpen(head, 'admin-panel', 'marketing')).toBe(false);
  });
  it('says no without a person or an address', () => {
    expect(canOpen(null, 'requests')).toBe(false);
    expect(canOpen(gm, undefined)).toBe(false);
  });
});
