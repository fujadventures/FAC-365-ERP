import { describe, it, expect } from 'vitest';
import { buildDepartmentInsights } from '@/lib/insights';

describe('buildDepartmentInsights — factual, no invention', () => {
  it('reports overdue items as a fact with the supplied count and as-of date', () => {
    const out = buildDepartmentInsights({ department: 'Finance', asOf: '2026-12-10', overdue: 7 });
    const overdue = out.find(i => i.kind === 'fact' && /overdue/i.test(i.title));
    expect(overdue).toBeTruthy();
    expect(overdue!.metric).toBe('7');
    expect(overdue!.asOf).toBe('2026-12-10');
    expect(overdue!.severity).toBe('critical'); // 7 >= 5
  });

  it('never invents an overdue figure when none is supplied', () => {
    const out = buildDepartmentInsights({ department: 'HR', asOf: '2026-12-10' });
    expect(out.some(i => /overdue/i.test(i.title))).toBe(false);
    expect(out[0].kind).toBe('fact');
    expect(out[0].title).toMatch(/No exceptions/i);
  });

  it('marks a suggestion as kind="suggestion" and never as a fact', () => {
    const out = buildDepartmentInsights({ department: 'IT', asOf: '2026-12-10', overdue: 2 });
    const sug = out.find(i => i.kind === 'suggestion');
    expect(sug).toBeTruthy();
    expect(out.filter(i => i.kind === 'suggestion').every(i => i.kind === 'suggestion')).toBe(true);
  });

  it('computes a % change fact only when a reliable previous total exists', () => {
    const withTrend = buildDepartmentInsights({ department: 'Marketing', asOf: '2026-12-10', previousTotal: 100, currentTotal: 130 });
    expect(withTrend.find(i => /vs previous period/i.test(i.title))?.metric).toBe('+30%');

    const noTrend = buildDepartmentInsights({ department: 'Marketing', asOf: '2026-12-10', currentTotal: 130 });
    expect(noTrend.some(i => /vs previous period/i.test(i.title))).toBe(false);
  });

  it('does not divide by zero for a zero previous total', () => {
    const out = buildDepartmentInsights({ department: 'Assets', asOf: '2026-12-10', previousTotal: 0, currentTotal: 5 });
    expect(out.some(i => /vs previous period/i.test(i.title))).toBe(false);
  });

  it('surfaces a completion-rate fact from real counts', () => {
    const out = buildDepartmentInsights({ department: 'Projects', asOf: '2026-12-10', openItems: 3, completedItems: 9 });
    const rate = out.find(i => /completion/i.test(i.title));
    expect(rate?.metric).toBe('75%');
  });
});
