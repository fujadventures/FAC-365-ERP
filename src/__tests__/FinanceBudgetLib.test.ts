import { describe, expect, it } from 'vitest';
import {
  byDepartment, filterBudgets, remainingOf, statusCounts, totals, usedPercent, type BudgetRow,
} from '@/lib/finance-budget';

const b = (over: Partial<BudgetRow> = {}): BudgetRow => ({
  department: 'Finance', fiscalYear: 2026, totalAllocated: 1000, usedAmount: 250, pendingAmount: 50,
  remainingAmount: 700, status: 'Active', ...over,
});

describe('usedPercent', () => {
  it('rounds the used share', () => {
    expect(usedPercent(b({ totalAllocated: 1000, usedAmount: 704 }))).toBe(70);
  });
  it('never divides by zero', () => {
    expect(usedPercent(b({ totalAllocated: 0, usedAmount: 0 }))).toBe(0);
  });
  it('clamps overspend to 100', () => {
    expect(usedPercent(b({ totalAllocated: 100, usedAmount: 150 }))).toBe(100);
  });
});

describe('remainingOf', () => {
  it('uses the stored remaining when present', () => {
    expect(remainingOf(b({ totalAllocated: 1000, usedAmount: 250, pendingAmount: 50, remainingAmount: 700 }))).toBe(700);
  });
  it('derives it when the value is not a number', () => {
    expect(remainingOf({ totalAllocated: 1000, usedAmount: 250, pendingAmount: 50, remainingAmount: NaN as unknown as number })).toBe(700);
  });
});

describe('statusCounts', () => {
  it('counts each prototype status and the total', () => {
    const counts = statusCounts([b({ status: 'Draft' }), b({ status: 'Active' }), b({ status: 'Active' }), b({ status: 'Closed' })]);
    expect(counts.total).toBe(4);
    expect(counts.Draft).toBe(1);
    expect(counts.Active).toBe(2);
    expect(counts.Closed).toBe(1);
    expect(counts.Submitted).toBe(0);
  });
  it('puts an unknown or missing status in other', () => {
    expect(statusCounts([b({ status: undefined }), b({ status: 'Weird' })]).other).toBe(2);
  });
});

describe('totals', () => {
  it('adds allocated, committed, used and remaining', () => {
    expect(totals([b(), b({ department: 'HR', totalAllocated: 500, usedAmount: 100, pendingAmount: 0, remainingAmount: 400 })]))
      .toEqual({ allocated: 1500, committed: 50, used: 350, remaining: 1100 });
  });
  it('is zero for no rows', () => {
    expect(totals([])).toEqual({ allocated: 0, committed: 0, used: 0, remaining: 0 });
  });
});

describe('byDepartment', () => {
  it('adds several lines of one department and sorts them', () => {
    const rows = byDepartment([
      b({ department: 'Marketing', totalAllocated: 100, usedAmount: 10, pendingAmount: 0, remainingAmount: 90 }),
      b({ department: 'HR', totalAllocated: 500, usedAmount: 100, pendingAmount: 0, remainingAmount: 400 }),
      b({ department: 'Marketing', totalAllocated: 100, usedAmount: 20, pendingAmount: 0, remainingAmount: 80 }),
    ]);
    expect(rows.map(r => r.department)).toEqual(['HR', 'Marketing']);
    expect(rows[1].totalAllocated).toBe(200);
    expect(rows[1].usedAmount).toBe(30);
  });
});

describe('filterBudgets', () => {
  const rows = [b({ department: 'Finance', status: 'Active' }), b({ department: 'HR', status: 'Draft' })];
  it('filters by status', () => {
    expect(filterBudgets(rows, 'Draft', '')).toHaveLength(1);
  });
  it('searches department text', () => {
    expect(filterBudgets(rows, '', 'fin')).toHaveLength(1);
  });
  it('returns everything with no filters', () => {
    expect(filterBudgets(rows, '', '  ')).toHaveLength(2);
  });
});
