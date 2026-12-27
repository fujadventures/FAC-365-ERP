import { describe, it, expect } from 'vitest';
import { buildHome } from '@/lib/home-dashboard';

const today = '2026-12-19';
const base = {
  budgets: [
    { dept: 'Management', fiscalYear: '2026', allocated: 100000, spent: 0, status: 'Active', isDeleted: 0 },
    { dept: 'Management', fiscalYear: '2026', allocated: 10000000, spent: 0, status: 'Active', isDeleted: 1 },
    { dept: 'Permits', fiscalYear: '2026', allocated: 100000, spent: 100, status: 'Active', isDeleted: 0 },
    { dept: 'Finance', fiscalYear: '2026', allocated: 60000000, spent: 0, status: 'Active', isDeleted: 0 },
    { dept: 'Events', fiscalYear: '2026', allocated: 200000, spent: 0, status: 'Active', isDeleted: 0 },
    { dept: 'Events', fiscalYear: '2025', allocated: 999, spent: 0, status: 'Active', isDeleted: 0 },
  ],
  lpos: [
    { lpoNo: 'A', amount: 60000, dept: 'Events', status: 'Uploaded', date: '2026-11-13', isDeleted: 0 },
    { lpoNo: 'B', amount: 3000, dept: 'Events', status: 'Generated', date: '2026-11-14', isDeleted: 0 },
    { lpoNo: 'C', amount: 5, dept: 'Events', status: 'Cancelled', date: '2026-11-14', isDeleted: 0 },
  ],
  milestones: [
    { title: 'Post-event report', dueDate: '2026-12-20', status: 'Pending', eventTitle: 'Adventure Connect', dept: 'Events' },
    { title: 'Post-event report', dueDate: '2026-12-22', status: 'Pending', eventTitle: 'Test Event', dept: '' },
    { title: 'Event execution', dueDate: '2026-12-13', status: 'Pending', eventTitle: 'Adventure Connect', dept: 'Events' },
    { title: 'Done one', dueDate: '2026-12-21', status: 'Done', eventTitle: 'X', dept: 'Events' },
    { title: 'Far', dueDate: '2027-02-01', status: 'Pending', eventTitle: 'X', dept: 'Events' },
  ],
  calendar: [{ title: 'Budget review', date: '2026-12-13', type: 'Budget Review', dept: null, isDeleted: 0 }],
  leave: [
    { id: 'L1', empName: 'A', dept: 'HR', type: 'Annual', status: 'Pending', appliedDate: '2026-12-01' },
    { id: 'L2', empName: 'B', dept: 'HR', type: 'Annual', status: 'Manager Approved', appliedDate: '2026-12-02' },
    { id: 'L3', empName: 'C', dept: 'HR', type: 'Annual', status: 'Approved', appliedDate: '2026-12-02' },
  ],
  assetRequests: [{ id: 'A1', empName: 'D', dept: 'IT', assetType: 'Laptop', status: 'Submitted', submittedDate: '2026-12-03' }, { id: 'A2', status: 'Returned' }],
  serviceRequests: [{ id: 'S1', empName: 'E', dept: 'HR', type: 'Letter', status: 'Pending', submittedDate: '2026-12-04' }, { id: 'S2', status: 'Completed' }],
  projects: [{ status: 'Draft' }, { status: 'Active' }, { status: 'Completed' }],
  letters: [{ status: 'Approved' }, { status: 'Approved' }, { status: 'Draft' }],
};

describe('buildHome', () => {
  it('sums live budget lines for the fiscal year only, ignoring deleted lines', () => {
    const h = buildHome(base, { today, fiscalYear: 2026, dept: null });
    expect(h.budget.lines).toBe(4);
    expect(h.budget.total).toBe(60400000);
    expect(h.budget.spent).toBe(100);
    expect(h.budget.byDept[0]).toEqual({ dept: 'Finance', allocated: 60000000, spent: 0 });
  });

  it('counts approved lines only, and adds the paid orders no budget line knows about', () => {
    const budgets = [...base.budgets, { dept: 'Events', fiscalYear: '2026', allocated: 5000, spent: 50, status: 'Draft', isDeleted: 0 }, { dept: 'Events', fiscalYear: '2026', allocated: 7000, spent: 0, status: 'Rejected', isDeleted: 0 }];
    const input = { ...base, budgets, paidOutside: [{ dept: 'Events', amount: 300 }, { dept: 'Training', amount: 40 }] };
    const all = buildHome(input, { today, fiscalYear: 2026, dept: null }).budget;
    expect(all).toMatchObject({ lines: 4, total: 60400000, spent: 440 });
    expect(all.byDept.find(row => row.dept === 'Events')).toEqual({ dept: 'Events', allocated: 200000, spent: 300 });
    expect(buildHome(input, { today, fiscalYear: 2026, dept: 'Events' }).budget).toMatchObject({ lines: 1, total: 200000, spent: 300 });
  });

  it('counts purchase orders that are not cancelled, by month', () => {
    const h = buildHome(base, { today, fiscalYear: 2026, dept: null });
    expect(h.pos.count).toBe(2);
    expect(h.pos.amount).toBe(63000);
    expect(h.pos.depts).toEqual(['Events']);
    expect(h.pos.monthly[10]).toBe(63000);
  });

  it('lists open deadlines in the next 14 days, soonest first, with days left', () => {
    const h = buildHome(base, { today, fiscalYear: 2026, dept: null });
    expect(h.deadlines.map(d => [d.date, d.days])).toEqual([['2026-12-20', 1], ['2026-12-22', 3]]);
    expect(h.deadlines[0]).toMatchObject({ title: 'Post-event report', source: 'Adventure Connect', dept: 'Events' });
  });

  it('marks past calendar entries without listing them as deadlines', () => {
    const h = buildHome(base, { today, fiscalYear: 2026, dept: null });
    expect(h.calendar).toContainEqual({ date: '2026-12-13', count: 1, kind: 'finance' });
  });

  it('collects approvals still waiting across leave, assets and services', () => {
    const h = buildHome(base, { today, fiscalYear: 2026, dept: null });
    expect(h.approvals.map(a => a.id)).toEqual(['L1', 'L2', 'A1', 'S1']);
    expect(h.approvals[1]).toMatchObject({ kind: 'leave-hr', module: 'hr' });
  });

  it('counts projects and letters', () => {
    const h = buildHome(base, { today, fiscalYear: 2026, dept: null });
    expect(h.projects).toEqual({ active: 1, draft: 1 });
    expect(h.letters).toEqual({ total: 3, approved: 2 });
  });

  it('limits everything to one unit when a department is given', () => {
    const h = buildHome(base, { today, fiscalYear: 2026, dept: 'Events' });
    expect(h.budget.lines).toBe(1);
    expect(h.deadlines).toHaveLength(1);
    expect(h.approvals).toHaveLength(0);
  });

  it('survives missing tables', () => {
    const h = buildHome({}, { today, fiscalYear: 2026, dept: null });
    expect(h.budget).toMatchObject({ total: 0, lines: 0 });
    expect(h.deadlines).toEqual([]);
  });
});
