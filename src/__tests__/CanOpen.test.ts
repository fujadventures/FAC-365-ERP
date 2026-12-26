import { describe, expect, it } from 'vitest';
import { canOpen } from '@/lib/can-open';
import { getAllowedModules } from '@/data/constants';

describe('dashboard buttons open only pages the person may see', () => {
  const head = { dept: 'IT', role: 'Manager' };
  const gm = { dept: 'Management', role: 'Super Admin' };
  it('hides centre pages from a unit head and keeps their own department', () => {
    expect(getAllowedModules(head.dept, head.role)).not.toContain('budget-management');
    expect(canOpen(head, 'budget-management')).toBe(false);
    expect(canOpen(head, 'approvals-inbox')).toBe(false);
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
    expect(canOpen(head, 'approvals-inbox', 'marketing')).toBe(false);
  });
  it('says no without a person or an address', () => {
    expect(canOpen(null, 'requests')).toBe(false);
    expect(canOpen(gm, undefined)).toBe(false);
  });
});
