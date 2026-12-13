import { describe, expect, it } from 'vitest';
import {
  accountingSummary, filterEntries, isOverdue, isPending, mapVouchers, mergeEntries, sortLatestFirst, type Entry,
} from '@/lib/finance-accounting';

const e = (date: string, amount: number, status = 'Posted', kind = 'posted', party = ''): Entry =>
  ({ date, amount, status, kind, ...(party ? { party } : {}) });

describe('mergeEntries', () => {
  it('keeps both sources', () => {
    expect(mergeEntries([e('2026-12-01', 10)], [e('2026-12-02', 20, 'Pending', 'purchase')])).toHaveLength(2);
  });
});

describe('sortLatestFirst', () => {
  it('newest first', () => {
    const rows = sortLatestFirst([e('2026-11-01', 1), e('2026-12-09', 2), e('2026-12-10', 3)]);
    expect(rows.map(r => r.date)).toEqual(['2026-12-10', '2026-12-09', '2026-11-01']);
  });
  it('is stable for equal dates', () => {
    const rows = sortLatestFirst([e('2026-12-01', 1), e('2026-12-01', 2)]);
    expect(rows.map(r => r.amount)).toEqual([1, 2]);
  });
});

describe('status helpers', () => {
  it('recognises pending words', () => {
    expect(isPending('Pending Manager Approval')).toBe(true);
    expect(isPending('Awaiting order')).toBe(true);
    expect(isPending('Posted')).toBe(false);
  });
  it('recognises overdue only when stated', () => {
    expect(isOverdue('Overdue')).toBe(true);
    expect(isOverdue('Pending')).toBe(false);
  });
});

describe('accountingSummary', () => {
  const rows = [
    e('2026-12-10', 1000, 'Posted'),
    e('2026-12-05', 500, 'Pending Manager Approval'),
    e('2026-12-04', 300, 'Overdue'),
    e('2026-11-20', 200, 'Posted'),
    e('2025-12-31', 900, 'Posted'),
  ];

  it('sums the calendar month of today', () => {
    expect(accountingSummary(rows, '2026-12-12').thisMonth).toBe(1800);
  });

  it('sums pending amounts from both sources', () => {
    expect(accountingSummary(rows, '2026-12-12').pending).toBe(500);
  });

  it('counts every record in the merged register', () => {
    expect(accountingSummary(rows, '2026-12-12').records).toBe(5);
  });

  it('counts overdue records', () => {
    expect(accountingSummary(rows, '2026-12-12').overdue).toBe(1);
  });

  it('averages this month, never dividing by zero', () => {
    expect(accountingSummary(rows, '2026-12-12').average).toBe(600);
    expect(accountingSummary([], '2026-12-12').average).toBe(0);
  });

  it('sums the calendar year of today', () => {
    expect(accountingSummary(rows, '2026-12-12').thisYear).toBe(2000);
  });

  it('treats a missing amount as zero', () => {
    const broken = [{ date: '2026-12-01', amount: NaN } as Entry];
    expect(accountingSummary(broken, '2026-12-12').thisMonth).toBe(0);
  });
});

describe('filterEntries', () => {
  const rows = [e('2026-12-01', 10, 'Posted', 'receipt', 'Sharjah Tours'), e('2026-12-02', 20, 'Pending', 'purchase', 'Al Dhaid Rentals')];

  it('matches the party', () => {
    expect(filterEntries(rows, 'dhaid')).toHaveLength(1);
  });
  it('matches the status', () => {
    expect(filterEntries(rows, 'pending')).toHaveLength(1);
  });
  it('returns everything for an empty query', () => {
    expect(filterEntries(rows, '  ')).toHaveLength(2);
  });
});

describe('mapVouchers', () => {
  it('uses the debit total as the amount', () => {
    const rows = mapVouchers([{ id: 'v1', date: '2026-12-10', voucherNo: 'RCT-0871', party: 'Sharjah Tours', status: 'Posted', totalDebit: 42000, totalCredit: 42000 }], 'Receipt');
    expect(rows[0]).toMatchObject({ reference: 'RCT-0871', party: 'Sharjah Tours', amount: 42000, kind: 'Receipt' });
  });
  it('falls back to the credit total and the id', () => {
    const rows = mapVouchers([{ id: 'v2', totalCredit: 100 }], 'Payment');
    expect(rows[0]).toMatchObject({ reference: 'v2', amount: 100, party: '' });
  });
  it('never produces a non-finite amount', () => {
    const rows = mapVouchers([{ id: 'v3', totalDebit: NaN }], 'Journal');
    expect(Number.isFinite(rows[0].amount)).toBe(false);
    expect(mapVouchers([{ id: 'v4' }], 'Journal')[0].amount).toBe(0);
  });
});
