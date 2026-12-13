import { describe, expect, it } from 'vitest';
import type { FinanceBudget } from '@/types';
import {
  attentionItems, bucketShares, budgetTotals, daysBetween, outstandingTotal,
  receivablesAging, recentMonths, utilisation,
} from '@/lib/finance-dashboard';

const budget = (department: string, totalAllocated: number, usedAmount: number, pendingAmount: number, remainingAmount: number) =>
  ({ department, totalAllocated, usedAmount, pendingAmount, remainingAmount } as FinanceBudget);

describe('budgetTotals', () => {
  it('adds every department row', () => {
    expect(budgetTotals([budget('HR', 100, 20, 10, 70), budget('HR', 200, 50, 20, 130)]))
      .toEqual({ allocated: 300, spent: 70, committed: 30, available: 200 });
  });

  it('is zero for no budgets', () => {
    expect(budgetTotals([])).toEqual({ allocated: 0, spent: 0, committed: 0, available: 0 });
  });
});

describe('utilisation', () => {
  it('rounds the spent share', () => {
    expect(utilisation({ allocated: 1000, spent: 704, committed: 0, available: 296 })).toBe(70);
  });
  it('never divides by zero', () => {
    expect(utilisation({ allocated: 0, spent: 0, committed: 0, available: 0 })).toBe(0);
  });
  it('clamps overspend to 100', () => {
    expect(utilisation({ allocated: 100, spent: 150, committed: 0, available: -50 })).toBe(100);
  });
});

describe('outstandingTotal', () => {
  it('sums positive balances', () => {
    expect(outstandingTotal([{ balance: 10 }, { balance: 5 }])).toBe(15);
  });
  it('handles missing data', () => {
    expect(outstandingTotal(undefined)).toBe(0);
  });
});

describe('daysBetween', () => {
  it('counts whole days forward', () => {
    expect(daysBetween('2026-12-01', '2026-12-11')).toBe(10);
  });
  it('returns null for a bad date', () => {
    expect(daysBetween('not-a-date', '2026-12-11')).toBeNull();
  });
});

describe('receivablesAging', () => {
  const invoices = [
    { balance: 100, date: '2026-11-01', dueDate: '2026-12-20' },
    { balance: 200, date: '2026-11-01', dueDate: '2026-12-01' },
    { balance: 300, date: '2026-10-01', dueDate: '2026-10-20' },
    { balance: 400, date: '2026-09-01', dueDate: '2026-09-20' },
    { balance: 500, date: '2026-06-01', dueDate: '2026-06-20' },
    { balance: 0, date: '2026-12-01', dueDate: '2026-12-01' },
  ];

  it('places each balance in the right bucket', () => {
    const buckets = receivablesAging(invoices, '2026-12-11');
    expect(buckets.map(b => b.amount)).toEqual([100, 200, 300, 400, 500]);
    expect(buckets.map(b => b.count)).toEqual([1, 1, 1, 1, 1]);
  });

  it('ignores settled invoices', () => {
    expect(receivablesAging([{ balance: 0, date: '2026-12-01' }], '2026-12-11')[0].amount).toBe(0);
  });
});

describe('bucketShares', () => {
  it('sums to 100', () => {
    const buckets = receivablesAging([
      { balance: 512, date: '2026-12-10' },
      { balance: 274, date: '2026-11-20' },
      { balance: 146, date: '2026-10-20' },
      { balance: 188, date: '2026-09-20' },
      { balance: 122, date: '2026-06-20' },
    ], '2026-12-11');
    expect(bucketShares(buckets).reduce((sum, value) => sum + value, 0)).toBe(100);
  });

  it('is all zero when nothing is owed', () => {
    expect(bucketShares(receivablesAging([], '2026-12-11'))).toEqual([0, 0, 0, 0, 0]);
  });
});

describe('recentMonths', () => {
  it('returns the last six months, zero-filled', () => {
    const rows = recentMonths([{ month: 12, revenue: 10, expenses: 4 }]);
    expect(rows.map(r => r.month)).toEqual([7, 8, 9, 10, 11, 12]);
    expect(rows[5]).toEqual({ month: 12, revenue: 10, expenses: 4 });
    expect(rows[0]).toEqual({ month: 7, revenue: 0, expenses: 0 });
  });
});

describe('attentionItems', () => {
  it('keeps the queue counts it is given', () => {
    const rows = attentionItems({
      pending: 3, readyToOrder: 2, awaitingInvoice: 1, supplierBills: 4, customerBills: 5,
      links: { approvals: '/a', ordering: '/o', payables: '/p', receivables: '/r' },
    });
    expect(rows.map(r => r.count)).toEqual([3, 2, 1, 4, 5]);
    expect(rows[0].href).toBe('/a');
  });
});
