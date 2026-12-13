import { describe, expect, it } from 'vitest';
import { budgetSplit, daysLeft, deadlineLabel, scorecard, spendSeries, usedPercent, type DeptRow } from '@/lib/organization-dashboard';

describe('usedPercent', () => {
  it('rounds the used share', () => {
    expect(usedPercent({ allocated: 1000, used: 704 })).toBe(70);
  });
  it('never divides by zero', () => {
    expect(usedPercent({ allocated: 0, used: 0 })).toBe(0);
  });
  it('clamps overspend', () => {
    expect(usedPercent({ allocated: 100, used: 150 })).toBe(100);
  });
});

describe('budgetSplit', () => {
  const budgets = [
    { department: 'Finance', totalAllocated: 600, usedAmount: 0 },
    { department: 'Events', totalAllocated: 300, usedAmount: 0 },
    { department: 'HR', totalAllocated: 100, usedAmount: 0 },
  ];

  it('sorts by amount and totals the budget', () => {
    const { total, rows } = budgetSplit(budgets);
    expect(total).toBe(1000);
    expect(rows.map(r => r.department)).toEqual(['Finance', 'Events', 'HR']);
    expect(rows.map(r => r.share)).toEqual([60, 30, 10]);
  });

  it('folds the tail into Others when over the limit', () => {
    const { rows } = budgetSplit(budgets, 2);
    expect(rows.map(r => r.department)).toEqual(['Finance', 'Others']);
    expect(rows[1].amount).toBe(400);
    expect(rows[1].share).toBe(40);
  });

  it('is empty-safe', () => {
    expect(budgetSplit([])).toEqual({ total: 0, rows: [] });
  });
});

describe('spendSeries', () => {
  it('adds the running percentage', () => {
    const rows = spendSeries([{ month: 1, expenses: 50 }, { month: 2, expenses: 50 }]);
    expect(rows.map(r => r.cumulative)).toEqual([50, 100]);
  });
  it('handles no monthly data', () => {
    expect(spendSeries(undefined)).toEqual([]);
  });
  it('sorts by month', () => {
    const rows = spendSeries([{ month: 3, expenses: 10 }, { month: 1, expenses: 10 }]);
    expect(rows.map(r => r.month)).toEqual([1, 3]);
  });
});

describe('scorecard', () => {
  const rows: DeptRow[] = [
    { department: 'Finance', open: 33, allocated: 100, used: 58, status: 'On track' },
    { department: 'Events', open: 6, allocated: 100, used: 88, status: 'At risk' },
    { department: 'IT', open: 41, allocated: 100, used: 64, status: 'Watch' },
  ];
  it('puts risk first, then watch, then the rest', () => {
    expect(scorecard(rows).map(r => r.department)).toEqual(['Events', 'IT', 'Finance']);
  });
  it('does not mutate the input', () => {
    const copy = [...rows];
    scorecard(rows);
    expect(rows).toEqual(copy);
  });
});

describe('daysLeft / deadlineLabel', () => {
  it('counts forward days', () => {
    expect(daysLeft('2026-12-20', '2026-12-12')).toBe(8);
  });
  it('returns null for a bad date', () => {
    expect(daysLeft('nope', '2026-12-12')).toBeNull();
  });
  it('labels today, tomorrow and later', () => {
    expect(deadlineLabel('2026-12-12', '2026-12-12')).toBe('today');
    expect(deadlineLabel('2026-12-13', '2026-12-12')).toBe('tomorrow');
    expect(deadlineLabel('2026-12-18', '2026-12-12')).toBe('in 6 days');
  });
});
