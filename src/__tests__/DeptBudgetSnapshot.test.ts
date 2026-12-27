import { describe, it, expect } from 'vitest';
import { buildBudgetSnapshot } from '@/lib/dept-dash/budget';
import { L, type Reader, type DeptCtx } from '@/lib/dept-dash/core';
import { DEPT_DASHBOARDS } from '@/lib/dept-dash/registry';

const ctx: DeptCtx = { today: '2026-12-20', fiscalYear: 2026, centre: false, user: { username: 'u', name: 'U', dept: 'Services', role: 'Employee' } };
const readerOf = (tables: Record<string, Record<string, unknown>[]>): Reader => table => tables[table] || [];
const NAME = L('Services', 'الخدمات');

describe('buildBudgetSnapshot', () => {
  it('adds approved lines of the department only, by its budget aliases', () => {
    const read = readerOf({
      finance_budgets: [
        { id: 'b1', fiscalYear: '2026', dept: 'Permits', allocated: 100000, spent: 20000, status: 'Active' },
        { id: 'b2', fiscalYear: '2026', dept: 'Services Portal', allocated: 50000, spent: 15000, status: 'Active' },
        { id: 'b3', fiscalYear: '2026', dept: 'Services', allocated: 999999, spent: 0, status: 'Draft' },
        { id: 'b4', fiscalYear: '2025', dept: 'Services', allocated: 777, spent: 0, status: 'Active' },
        { id: 'b5', fiscalYear: '2026', dept: 'Finance', allocated: 60000000, spent: 0, status: 'Active' },
        { id: 'b6', fiscalYear: '2026', dept: 'Services', allocated: 5000, spent: 0, status: 'Active', isDeleted: 1 },
      ],
    });
    // Held on the first line; then orders no line knows about, open and paid, of this department and of another.
    const money = { committed: new Map([['b1', 5000], ['b3', 777]]), outside: new Map([['Services', { open: 10000, paid: 9000 }], ['Events', { open: 60000, paid: 1 }]]) };
    const b = buildBudgetSnapshot(read, { ...ctx, money }, ['Services'], NAME, 'my-budget');
    expect(b.approved).toBe(150000);
    expect(b.spent).toBe(44000);
    expect(b.committed).toBe(15000);
    expect(b.available).toBe(91000);
    expect(b.status).toBe('ok');
    expect(b.lines).toBe(2);
    expect(b.topLines.map(l => [l.label, l.usedPct])).toEqual([['Services Portal', 30], ['Permits', 20]]);
    expect(b.scope.en).toBe('Services · fiscal year 2026');
  });

  it('says none when there is no approved line, instead of zeros', () => {
    const b = buildBudgetSnapshot(readerOf({ finance_budgets: [{ id: 'x', fiscalYear: '2026', dept: 'IT', allocated: 10, spent: 0, status: 'Draft' }] }), ctx, ['IT'], NAME, 'my-budget');
    expect(b.status).toBe('none');
    expect(b.approved).toBe(0);
    expect(b.topLines).toEqual([]);
  });

  it('flags watch at 85% used and over past 100%, counting commitments', () => {
    const line = (spent: number) => ({ finance_budgets: [{ id: 'a', fiscalYear: '2026', dept: 'HR', allocated: 1000, spent, status: 'Active' }] });
    const held = { ...ctx, money: { committed: new Map<string, number>(), outside: new Map([['Human Resources', { open: 100, paid: 0 }]]) } };
    expect(buildBudgetSnapshot(readerOf(line(700)), held, ['HR'], NAME, 'x').status).toBe('ok');
    expect(buildBudgetSnapshot(readerOf(line(750)), held, ['HR'], NAME, 'x').status).toBe('watch');
    const over = buildBudgetSnapshot(readerOf(line(950)), held, ['HR'], NAME, 'x');
    expect(over.status).toBe('over');
    expect(over.available).toBe(-50);
  });

  it('uses the plan title for the top line when the row carries a plan', () => {
    const read = readerOf({ finance_budgets: [
      { id: 'a', fiscalYear: '2026', dept: 'Events', allocated: 1000, spent: 900, status: 'Active', data: JSON.stringify({ title: 'Winter Camp', items: [] }) },
      { id: 'b', fiscalYear: '2026', dept: 'Events', allocated: 1000, spent: 100, status: 'Active' },
    ] });
    expect(buildBudgetSnapshot(read, ctx, ['Events'], NAME, 'x').topLines[0]).toEqual({ label: 'Winter Camp', allocated: 1000, usedPct: 90 });
  });

  it('every department dashboard names its budget departments', () => {
    for (const [id, e] of Object.entries(DEPT_DASHBOARDS)) expect(e.budgetDepts.length, id).toBeGreaterThan(0);
  });
});
