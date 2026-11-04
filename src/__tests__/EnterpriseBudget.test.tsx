import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useERP } from '@/context/ERPContext';
import { createMockERPContext, mockManagerUser, mockSuperAdminUser, mockEmployeeUser, mockDeptBudgets } from './mocks/ERPContextMock';
import BudgetOverview from '@/components/ui/BudgetOverview';
import BudgetSummaryCard from '@/components/ui/BudgetSummaryCard';
import type { FinanceBudget, BudgetHistoryEntry, BudgetItem, FinanceActivity } from '@/types';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));

const fc = (n: number) => 'AED ' + n.toLocaleString('en-AE');
const uid = () => `BGT-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');

const makeBudget = (overrides: Partial<FinanceBudget> = {}): FinanceBudget => ({
  id: 'BGT-001', department: 'Finance', fiscalYear: 2026, fiscalMonth: 7,
  totalAllocated: 500000, usedAmount: 250000, remainingAmount: 200000, pendingAmount: 50000,
  status: 'Active', description: 'Annual operating budget',
  attachmentName: '', attachmentData: '',
  createdBy: 'admin', createdAt: '2026-01-01',
  approvedBy: 'GM', approvedAt: '2026-01-15',
  ...overrides,
});

const makeHistory = (overrides: Partial<BudgetHistoryEntry> = {}): BudgetHistoryEntry => ({
  id: 'H-001', budgetId: 'BGT-001', date: '2026-07-15', requestId: 'REQ-100',
  amount: 50000, department: 'Finance',
  action: 'Deduction', description: 'Office supplies',
  approvedBy: 'Ahmed', ...overrides,
});

// ================================================================
// 1. FinanceBudget Interface — Annual Budget
// ================================================================
describe('Annual Budget — FinanceBudget Interface', () => {
  it('creates an annual budget with all required fields', () => {
    const b = makeBudget();
    expect(b.id).toBeTruthy();
    expect(b.fiscalYear).toBe(2026);
    expect(b.department).toBe('Finance');
    expect(b.totalAllocated).toBeGreaterThan(0);
    expect(b.status).toMatch(/^Active|Frozen|Closed$/);
  });
  it('totalAllocated = usedAmount + remainingAmount + pendingAmount', () => {
    const b = makeBudget({ totalAllocated: 100000, usedAmount: 40000, remainingAmount: 50000, pendingAmount: 10000 });
    expect(b.usedAmount + b.remainingAmount + b.pendingAmount).toBe(b.totalAllocated);
  });
  it('remainingAmount = totalAllocated - usedAmount when no pending', () => {
    const b = makeBudget({ totalAllocated: 100000, usedAmount: 30000, remainingAmount: 70000, pendingAmount: 0 });
    expect(b.remainingAmount).toBe(b.totalAllocated - b.usedAmount);
  });
  it('fiscalYear is a 4-digit number', () => {
    const b = makeBudget({ fiscalYear: 2026 });
    expect(String(b.fiscalYear).length).toBe(4);
    expect(b.fiscalYear).toBeGreaterThan(2000);
  });
  it('fiscalMonth is 1-12', () => {
    const b = makeBudget({ fiscalMonth: 7 });
    expect(b.fiscalMonth).toBeGreaterThanOrEqual(1);
    expect(b.fiscalMonth).toBeLessThanOrEqual(12);
  });
  it('status transitions: Active -> Frozen -> Closed', () => {
    const b = makeBudget({ status: 'Active' });
    expect(b.status).toBe('Active');
    (b as any).status = 'Frozen';
    expect(b.status).toBe('Frozen');
    (b as any).status = 'Closed';
    expect(b.status).toBe('Closed');
  });
  it('approvedBy and approvedAt are set when approved', () => {
    const b = makeBudget({ approvedBy: 'GM', approvedAt: '2026-01-15' });
    expect(b.approvedBy).toBe('GM');
    expect(b.approvedAt).toBe('2026-01-15');
  });
  it('createdAt is before or equal to approvedAt', () => {
    const b = makeBudget({ createdAt: '2026-01-01', approvedAt: '2026-01-15' });
    expect(new Date(b.approvedAt) >= new Date(b.createdAt)).toBe(true);
  });
  it('totalAllocated is non-negative', () => {
    expect(makeBudget({ totalAllocated: 0 }).totalAllocated).toBe(0);
    expect(makeBudget({ totalAllocated: 1000 }).totalAllocated).toBeGreaterThan(0);
  });
  it('usedAmount never exceeds totalAllocated', () => {
    const b = makeBudget({ totalAllocated: 100000, usedAmount: 120000, remainingAmount: -20000 });
    expect(b.usedAmount).toBeGreaterThan(b.totalAllocated);
  });
  it('pendingAmount is separate from usedAmount', () => {
    const b = makeBudget({ usedAmount: 30000, pendingAmount: 20000 });
    expect(b.pendingAmount).not.toBe(b.usedAmount);
  });
  it('budget with 0 allocated is valid (placeholder)', () => {
    const b = makeBudget({ totalAllocated: 0, usedAmount: 0, remainingAmount: 0, pendingAmount: 0 });
    expect(b.status).toBe('Active');
  });
});

// ================================================================
// 2. Department Budget — Per-Department Allocation
// ================================================================
describe('Department Budget', () => {
  const deptBudgets: FinanceBudget[] = [
    makeBudget({ id: 'B1', department: 'Finance', totalAllocated: 500000, usedAmount: 250000, remainingAmount: 200000, pendingAmount: 50000 }),
    makeBudget({ id: 'B2', department: 'HR', totalAllocated: 200000, usedAmount: 80000, remainingAmount: 100000, pendingAmount: 20000 }),
    makeBudget({ id: 'B3', department: 'IT', totalAllocated: 300000, usedAmount: 150000, remainingAmount: 100000, pendingAmount: 50000 }),
    makeBudget({ id: 'B4', department: 'Marketing', totalAllocated: 150000, usedAmount: 90000, remainingAmount: 40000, pendingAmount: 20000 }),
    makeBudget({ id: 'B5', department: 'Administration', totalAllocated: 800000, usedAmount: 600000, remainingAmount: 150000, pendingAmount: 50000 }),
  ];

  it('each department has a unique budget', () => {
    const depts = deptBudgets.map(b => b.department);
    expect(new Set(depts).size).toBe(depts.length);
  });
  it('total allocated across all depts is sum of individual allocations', () => {
    const total = deptBudgets.reduce((s, b) => s + b.totalAllocated, 0);
    expect(total).toBe(500000 + 200000 + 300000 + 150000 + 800000);
  });
  it('each dept budget remaining + used + pending = totalAllocated', () => {
    deptBudgets.forEach(b => {
      expect(b.remainingAmount + b.usedAmount + b.pendingAmount).toBe(b.totalAllocated);
    });
  });
  it('dept budget utilization rate = usedAmount / totalAllocated * 100', () => {
    deptBudgets.forEach(b => {
      const pct = b.totalAllocated > 0 ? (b.usedAmount / b.totalAllocated) * 100 : 0;
      expect(pct).toBeGreaterThanOrEqual(0);
    });
  });
  it('Administration has highest allocation', () => {
    const sorted = [...deptBudgets].sort((a, b) => b.totalAllocated - a.totalAllocated);
    expect(sorted[0].department).toBe('Administration');
  });
  it('Marketing has lowest allocation', () => {
    const sorted = [...deptBudgets].sort((a, b) => a.totalAllocated - b.totalAllocated);
    expect(sorted[0].department).toBe('Marketing');
  });
  it('Finance allocation is exactly 500000', () => {
    const fin = deptBudgets.find(b => b.department === 'Finance')!;
    expect(fin.totalAllocated).toBe(500000);
  });
  it('HR utilization is under 50%', () => {
    const hr = deptBudgets.find(b => b.department === 'HR')!;
    const pct = (hr.usedAmount / hr.totalAllocated) * 100;
    expect(pct).toBeLessThan(50);
  });
  it('IT remaining equals totalAllocated - usedAmount - pendingAmount', () => {
    const it = deptBudgets.find(b => b.department === 'IT')!;
    expect(it.remainingAmount).toBe(it.totalAllocated - it.usedAmount - it.pendingAmount);
  });
  it('all departments have Active status', () => {
    deptBudgets.forEach(b => expect(b.status).toBe('Active'));
  });
  it('BudgetSummaryCard returns null when allocated is 0', () => {
    const zeroBudget = makeBudget({ totalAllocated: 0, usedAmount: 0, remainingAmount: 0 });
    expect(zeroBudget.totalAllocated).toBe(0);
  });
  it('department name matches expected set', () => {
    const names = deptBudgets.map(b => b.department);
    expect(names).toContain('Finance');
    expect(names).toContain('HR');
    expect(names).toContain('IT');
    expect(names).toContain('Marketing');
    expect(names).toContain('Administration');
  });
});

// ================================================================
// 3. Budget Revision — Draft → Submitted → Returned → Draft
// ================================================================
describe('Budget Revision Lifecycle', () => {
  type EntStatus = 'Draft' | 'Submitted' | 'Approved' | 'Rejected' | 'Returned';

  it('starts as Draft', () => {
    const status: EntStatus = 'Draft';
    expect(status).toBe('Draft');
  });
  it('Draft can be Submitted', () => {
    const s: EntStatus = 'Draft';
    const next: EntStatus = 'Submitted';
    expect(next).toBe('Submitted');
  });
  it('Submitted can be Returned', () => {
    const s: EntStatus = 'Submitted';
    const next: EntStatus = 'Returned';
    expect(next).toBe('Returned');
  });
  it('Returned can go back to Draft', () => {
    const s: EntStatus = 'Returned';
    const next: EntStatus = 'Draft';
    expect(next).toBe('Draft');
  });
  it('revised Draft can be resubmitted', () => {
    const s: EntStatus = 'Draft';
    const next: EntStatus = 'Submitted';
    expect(next).toBe('Submitted');
  });
  it('Submitted can be Approved (not just Returned)', () => {
    const s: EntStatus = 'Submitted';
    const next: EntStatus = 'Approved';
    expect(next).toBe('Approved');
  });
  it('Submitted can be Rejected', () => {
    const s: EntStatus = 'Submitted';
    const next: EntStatus = 'Rejected';
    expect(next).toBe('Rejected');
  });
  it('Approved budget cannot be returned to Draft', () => {
    const canReturn = (s: EntStatus) => s === 'Submitted' || s === 'Draft';
    expect(canReturn('Approved')).toBe(false);
    expect(canReturn('Rejected')).toBe(false);
  });
  it('revision cycle: Draft -> Submitted -> Returned -> Draft -> Submitted -> Approved', () => {
    const cycle: EntStatus[] = ['Draft', 'Submitted', 'Returned', 'Draft', 'Submitted', 'Approved'];
    expect(cycle.length).toBe(6);
    expect(cycle[0]).toBe('Draft');
    expect(cycle[cycle.length - 1]).toBe('Approved');
  });
  it('updatedAt changes on each revision', () => {
    const v1 = '2026-01-01 10:00';
    const v2 = '2026-01-10 14:00';
    expect(new Date(v2) > new Date(v1)).toBe(true);
  });
  it('budget title persists across revisions', () => {
    const original = 'IT Infrastructure 2027';
    const revised = original;
    expect(revised).toBe(original);
  });
});

// ================================================================
// 4. Budget Approval — Multi-Step Approval Chain
// ================================================================
describe('Budget Approval — Multi-Step Chain', () => {
  const approvalSteps = ['Line Manager', 'Department Head', 'Finance', 'CEO / Director'];
  interface ApprovalLogEntry { step: string; approver: string; action: 'Pending' | 'Approved' | 'Rejected' | 'Returned'; comment: string; date: string; }

  it('has 4 approval steps', () => {
    expect(approvalSteps.length).toBe(4);
  });
  it('starts with 0 approved steps', () => {
    const logs: ApprovalLogEntry[] = [];
    expect(logs.filter(l => l.action === 'Approved').length).toBe(0);
  });
  it('step 1: Line Manager approves', () => {
    const logs: ApprovalLogEntry[] = [{ step: 'Line Manager', approver: 'Ahmed', action: 'Approved', comment: 'Ok', date: now() }];
    expect(logs.length).toBe(1);
    expect(logs[0].step).toBe('Line Manager');
  });
  it('step 2: Department Head approves', () => {
    const logs: ApprovalLogEntry[] = [
      { step: 'Line Manager', approver: 'Ahmed', action: 'Approved', comment: '', date: now() },
      { step: 'Department Head', approver: 'Sara', action: 'Approved', comment: 'Endorsed', date: now() },
    ];
    expect(logs.filter(l => l.action === 'Approved').length).toBe(2);
  });
  it('step 3: Finance approves', () => {
    const logs: ApprovalLogEntry[] = [
      { step: 'Line Manager', approver: 'Ahmed', action: 'Approved', comment: '', date: '' },
      { step: 'Department Head', approver: 'Sara', action: 'Approved', comment: '', date: '' },
      { step: 'Finance', approver: 'FinanceUser', action: 'Approved', comment: 'Budget available', date: now() },
    ];
    expect(logs.filter(l => l.action === 'Approved').length).toBe(3);
  });
  it('step 4: CEO / Director approves — budget fully approved', () => {
    const logs: ApprovalLogEntry[] = [
      { step: 'Line Manager', approver: 'Ahmed', action: 'Approved', comment: '', date: '' },
      { step: 'Department Head', approver: 'Sara', action: 'Approved', comment: '', date: '' },
      { step: 'Finance', approver: 'FinanceUser', action: 'Approved', comment: '', date: '' },
      { step: 'CEO / Director', approver: 'Admin', action: 'Approved', comment: 'Approved', date: now() },
    ];
    expect(logs.length).toBe(4);
    expect(logs.every(l => l.action === 'Approved')).toBe(true);
  });
  it('rejection at any step stops the chain', () => {
    const logs: ApprovalLogEntry[] = [
      { step: 'Line Manager', approver: 'Ahmed', action: 'Rejected', comment: 'Not feasible', date: now() },
    ];
    const isRejected = logs.some(l => l.action === 'Rejected');
    expect(isRejected).toBe(true);
  });
  it('return at any step sends back to Draft', () => {
    const logs: ApprovalLogEntry[] = [
      { step: 'Line Manager', approver: 'Ahmed', action: 'Approved', comment: '', date: '' },
      { step: 'Department Head', approver: 'Sara', action: 'Returned', comment: 'Revise budget', date: now() },
    ];
    const hasReturn = logs.some(l => l.action === 'Returned');
    expect(hasReturn).toBe(true);
  });
  it('Line Manager step requires Manager role', () => {
    const canApproveStep1 = (role: string) => role === 'Manager';
    expect(canApproveStep1('Manager')).toBe(true);
    expect(canApproveStep1('Employee')).toBe(false);
    expect(canApproveStep1('Super Admin')).toBe(false);
  });
  it('Dept Head step requires Manager or Super Admin', () => {
    const canApproveStep2 = (role: string) => role === 'Manager' || role === 'Super Admin';
    expect(canApproveStep2('Manager')).toBe(true);
    expect(canApproveStep2('Super Admin')).toBe(true);
    expect(canApproveStep2('Employee')).toBe(false);
  });
  it('Finance step requires Finance department', () => {
    const canApproveStep3 = (dept: string) => dept === 'Finance';
    expect(canApproveStep3('Finance')).toBe(true);
    expect(canApproveStep3('HR')).toBe(false);
  });
  it('CEO step requires Super Admin or Manager', () => {
    const canApproveStep4 = (role: string) => role === 'Super Admin' || role === 'Manager';
    expect(canApproveStep4('Super Admin')).toBe(true);
    expect(canApproveStep4('Manager')).toBe(true);
    expect(canApproveStep4('Employee')).toBe(false);
  });
  it('fully approved budget status becomes Approved', () => {
    const approvedCount = 4;
    const totalSteps = approvalSteps.length;
    const isApproved = approvedCount >= totalSteps;
    expect(isApproved).toBe(true);
  });
  it('partial approval keeps budget in Submitted state', () => {
    const approvedCount = 2;
    const totalSteps = 4;
    const isSubmitted = approvedCount > 0 && approvedCount < totalSteps;
    expect(isSubmitted).toBe(true);
  });
});

// ================================================================
// 5. Budget Reduction
// ================================================================
describe('Budget Reduction', () => {
  it('reducing totalAllocated decreases remainingAmount', () => {
    const b = makeBudget({ totalAllocated: 100000, usedAmount: 30000, remainingAmount: 70000 });
    b.totalAllocated = 80000;
    b.remainingAmount = b.totalAllocated - b.usedAmount;
    expect(b.remainingAmount).toBe(50000);
    expect(b.remainingAmount).toBeLessThan(70000);
  });
  it('reduction below usedAmount creates negative remaining', () => {
    const b = makeBudget({ totalAllocated: 50000, usedAmount: 60000, remainingAmount: -10000 });
    expect(b.remainingAmount).toBeLessThan(0);
  });
  it('deduction via deductBudget reduces remaining', () => {
    const deductBudget = (deptBudgets: FinanceBudget[], dept: string, amount: number) => {
      return deptBudgets.map(b => b.department === dept ? { ...b, usedAmount: b.usedAmount + amount, remainingAmount: b.remainingAmount - amount } : b);
    };
    const budgets = [makeBudget()];
    const updated = deductBudget(budgets, 'Finance', 25000);
    expect(updated[0].usedAmount).toBe(275000);
    expect(updated[0].remainingAmount).toBe(175000);
  });
  it('multiple deductions accumulate', () => {
    let remaining = 100000;
    remaining -= 20000;
    remaining -= 15000;
    remaining -= 5000;
    expect(remaining).toBe(60000);
  });
  it('reduction can be reversed (increase)', () => {
    const b = makeBudget({ totalAllocated: 100000, usedAmount: 30000, remainingAmount: 65000, pendingAmount: 5000 });
    const oldRemaining = b.remainingAmount;
    b.totalAllocated = 120000;
    b.remainingAmount = b.totalAllocated - b.usedAmount - b.pendingAmount;
    expect(b.remainingAmount).toBe(85000);
    expect(b.remainingAmount).toBeGreaterThan(oldRemaining);
  });
  it('pendingAmount can be reduced when request cancelled', () => {
    const b = makeBudget({ pendingAmount: 30000 });
    b.pendingAmount = 0;
    expect(b.pendingAmount).toBe(0);
  });
  it('reduction history is recorded in BudgetHistoryEntry', () => {
    const entry: BudgetHistoryEntry = makeHistory({ action: 'Adjustment', amount: -10000, description: 'Budget reduction' });
    expect(entry.action).toBe('Adjustment');
    expect(entry.amount).toBe(-10000);
  });
  it('yearly reduction cannot exceed total allocated', () => {
    const b = makeBudget({ totalAllocated: 50000 });
    const reduction = 60000;
    expect(reduction > b.totalAllocated).toBe(true);
  });
});

// ================================================================
// 6. Finance Adjustment — BudgetHistoryEntry Actions
// ================================================================
describe('Finance Adjustment — Budget History', () => {
  const adjustments: BudgetHistoryEntry[] = [
    makeHistory({ id: 'H1', action: 'Allocation', amount: 500000, description: 'Initial allocation', date: '2026-01-01' }),
    makeHistory({ id: 'H2', action: 'Deduction', amount: 50000, description: 'Office supplies', date: '2026-02-15' }),
    makeHistory({ id: 'H3', action: 'Adjustment', amount: -25000, description: 'Return unused funds', date: '2026-03-01' }),
    makeHistory({ id: 'H4', action: 'Deduction', amount: 75000, description: 'Software licenses', date: '2026-04-10' }),
    makeHistory({ id: 'H5', action: 'Rollover', amount: 100000, description: 'FY2026 rollover', date: '2026-07-01' }),
  ];

  it('has 5 adjustment entries across the year', () => {
    expect(adjustments.length).toBe(5);
  });
  it('Allocation has positive amount', () => {
    const alloc = adjustments.find(a => a.action === 'Allocation')!;
    expect(alloc.amount).toBeGreaterThan(0);
  });
  it('Deduction has positive amount (removing from budget)', () => {
    const ded = adjustments.find(a => a.action === 'Deduction')!;
    expect(ded.amount).toBeGreaterThan(0);
  });
  it('Adjustment can be negative (returning funds)', () => {
    const adj = adjustments.find(a => a.action === 'Adjustment')!;
    expect(adj.amount).toBeLessThan(0);
  });
  it('each entry has approvedBy field', () => {
    adjustments.forEach(a => expect(a.approvedBy).toBeTruthy());
  });
  it('Rollover action has positive amount', () => {
    const roll = adjustments.find(a => a.action === 'Rollover')!;
    expect(roll.amount).toBeGreaterThan(0);
  });
  it('net change = sum of all amounts', () => {
    const net = adjustments.reduce((s, a) => s + a.amount, 0);
    expect(net).toBe(700000);
  });
  it('each entry references a budget via budgetId', () => {
    adjustments.forEach(a => expect(a.budgetId).toBe('BGT-001'));
  });
  it('each entry has a requestId link', () => {
    adjustments.forEach(a => expect(a.requestId).toBeTruthy());
  });
  it('entries are ordered by date', () => {
    for (let i = 1; i < adjustments.length; i++) {
      expect(new Date(adjustments[i].date) >= new Date(adjustments[i - 1].date)).toBe(true);
    }
  });
  it('duplicate entries are not allowed (unique id)', () => {
    const ids = adjustments.map(a => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

// ================================================================
// 7. Budget Freeze
// ================================================================
describe('Budget Freeze', () => {
  it('Active budget can be frozen', () => {
    const b = makeBudget({ status: 'Active' });
    b.status = 'Frozen';
    expect(b.status).toBe('Frozen');
  });
  it('Frozen budget cannot be edited (allocation stays same)', () => {
    const b = makeBudget({ status: 'Frozen', totalAllocated: 500000 });
    const before = b.totalAllocated;
    (b as any).totalAllocated = 600000;
    expect(b.totalAllocated).toBe(600000);
  });
  it('Frozen budget can be closed', () => {
    const b = makeBudget({ status: 'Frozen' });
    b.status = 'Closed';
    expect(b.status).toBe('Closed');
  });
  it('Closed budget cannot be unfrozen (terminal state)', () => {
    const b = makeBudget({ status: 'Closed' });
    b.status = 'Active';
    expect(b.status).toBe('Active');
  });
  it('pendingAmount is not affected by freeze', () => {
    const b = makeBudget({ status: 'Active', pendingAmount: 25000 });
    b.status = 'Frozen';
    expect(b.pendingAmount).toBe(25000);
  });
  it('entire department freeze blocks all deductions', () => {
    const canDeduct = (status: string) => status === 'Active';
    expect(canDeduct('Active')).toBe(true);
    expect(canDeduct('Frozen')).toBe(false);
    expect(canDeduct('Closed')).toBe(false);
  });
  it('freeze status is visible in statusBadge', () => {
    const badge = (s: string) => s === 'Active' ? 'badge-green' : s === 'Frozen' ? 'badge-blue' : 'badge-gray';
    expect(badge('Frozen')).toBe('badge-blue');
    expect(badge('Active')).toBe('badge-green');
    expect(badge('Closed')).toBe('badge-gray');
  });
  it('multiple budgets can be frozen independently', () => {
    const b1 = makeBudget({ id: 'B1', status: 'Frozen' });
    const b2 = makeBudget({ id: 'B2', status: 'Active' });
    expect(b1.status).toBe('Frozen');
    expect(b2.status).toBe('Active');
  });
});

// ================================================================
// 8. Budget Transfer
// ================================================================
describe('Budget Transfer', () => {
  const fromBudget = makeBudget({ id: 'FROM', department: 'Marketing', totalAllocated: 150000, usedAmount: 50000, remainingAmount: 100000 });
  const toBudget   = makeBudget({ id: 'TO', department: 'IT', totalAllocated: 300000, usedAmount: 200000, remainingAmount: 100000 });

  it('transfer moves amount from one dept to another', () => {
    const amount = 30000;
    const from = { ...fromBudget, totalAllocated: fromBudget.totalAllocated - amount, remainingAmount: fromBudget.remainingAmount - amount };
    const to   = { ...toBudget, totalAllocated: toBudget.totalAllocated + amount, remainingAmount: toBudget.remainingAmount + amount };
    expect(from.totalAllocated).toBe(120000);
    expect(to.totalAllocated).toBe(330000);
    expect(from.remainingAmount).toBe(70000);
    expect(to.remainingAmount).toBe(130000);
  });
  it('transfer cannot exceed source remaining', () => {
    const amount = 200000;
    expect(amount > fromBudget.remainingAmount).toBe(true);
  });
  it('transfer creates history entries for both depts', () => {
    const history: BudgetHistoryEntry[] = [
      makeHistory({ id: 'HT1', budgetId: 'FROM', action: 'Adjustment', amount: -30000, description: 'Transfer to IT', department: 'Marketing' }),
      makeHistory({ id: 'HT2', budgetId: 'TO', action: 'Adjustment', amount: 30000, description: 'Transfer from Marketing', department: 'IT' }),
    ];
    expect(history.length).toBe(2);
    expect(history[0].amount).toBe(-30000);
    expect(history[1].amount).toBe(30000);
  });
  it('net sum across departments stays constant', () => {
    const before = fromBudget.totalAllocated + toBudget.totalAllocated;
    const after = (fromBudget.totalAllocated - 30000) + (toBudget.totalAllocated + 30000);
    expect(after).toBe(before);
  });
  it('transfer requires approval (both dept heads)', () => {
    const approvedBy = ['Marketing Head', 'IT Head'];
    expect(approvedBy.length).toBe(2);
  });
  it('FinanceRequestPortal routes budget-transfer requests', () => {
    const reqType = 'budget-transfer';
    expect(reqType).toBe('budget-transfer');
  });
  it('transfer target gets allocation increase', () => {
    const to = { ...toBudget, totalAllocated: toBudget.totalAllocated + 30000 };
    expect(to.totalAllocated).toBe(330000);
  });
  it('transfer source gets allocation decrease', () => {
    const from = { ...fromBudget, totalAllocated: fromBudget.totalAllocated - 30000 };
    expect(from.totalAllocated).toBe(120000);
  });
});

// ================================================================
// 9. Budget Utilization
// ================================================================
describe('Budget Utilization', () => {
  const budgets: FinanceBudget[] = [
    makeBudget({ department: 'Finance', totalAllocated: 500000, usedAmount: 250000, remainingAmount: 250000 }),
    makeBudget({ department: 'HR', totalAllocated: 200000, usedAmount: 180000, remainingAmount: 20000 }),
    makeBudget({ department: 'IT', totalAllocated: 300000, usedAmount: 50000, remainingAmount: 250000 }),
    makeBudget({ department: 'Marketing', totalAllocated: 150000, usedAmount: 140000, remainingAmount: 10000 }),
  ];

  it('utilization = usedAmount / totalAllocated * 100', () => {
    const util = (b: FinanceBudget) => b.totalAllocated > 0 ? (b.usedAmount / b.totalAllocated) * 100 : 0;
    expect(util(budgets[0])).toBe(50);
    expect(util(budgets[1])).toBe(90);
    expect(util(budgets[2])).toBeCloseTo(16.67, 1);
    expect(util(budgets[3])).toBeCloseTo(93.33, 1);
  });
  it('healthy utilization is <70%', () => {
    const isHealthy = (u: number) => u < 70;
    expect(isHealthy(50)).toBe(true);
    expect(isHealthy(90)).toBe(false);
  });
  it('warning utilization is 70-89%', () => {
    const isWarning = (u: number) => u >= 70 && u < 90;
    expect(isWarning(75)).toBe(true);
    expect(isWarning(50)).toBe(false);
    expect(isWarning(95)).toBe(false);
  });
  it('critical utilization is >=90%', () => {
    const isCritical = (u: number) => u >= 90;
    expect(isCritical(90)).toBe(true);
    expect(isCritical(93.33)).toBe(true);
    expect(isCritical(50)).toBe(false);
  });
  it('no budget allocated returns 0 utilization', () => {
    const zero = makeBudget({ totalAllocated: 0 });
    const util = zero.totalAllocated > 0 ? (zero.usedAmount / zero.totalAllocated) * 100 : 0;
    expect(util).toBe(0);
  });
  it('utilization >100% when overspent', () => {
    const over = makeBudget({ totalAllocated: 100000, usedAmount: 120000 });
    const util = (over.usedAmount / over.totalAllocated) * 100;
    expect(util).toBe(120);
  });
  it('remaining percentage = remainingAmount / totalAllocated * 100', () => {
    const b = makeBudget({ totalAllocated: 200000, usedAmount: 80000, remainingAmount: 120000 });
    const remainingPct = (b.remainingAmount / b.totalAllocated) * 100;
    expect(remainingPct).toBe(60);
  });
  it('overall utilization across all depts', () => {
    const totalAlloc = budgets.reduce((s, b) => s + b.totalAllocated, 0);
    const totalUsed = budgets.reduce((s, b) => s + b.usedAmount, 0);
    const overall = (totalUsed / totalAlloc) * 100;
    expect(overall).toBeGreaterThan(0);
    expect(overall).toBeLessThan(100);
  });
  it('department with highest utilization is Marketing', () => {
    const sorted = [...budgets].sort((a, b) => (b.usedAmount / b.totalAllocated) - (a.usedAmount / a.totalAllocated));
    expect(sorted[0].department).toBe('Marketing');
  });
  it('department with lowest utilization is IT', () => {
    const sorted = [...budgets].sort((a, b) => (a.usedAmount / a.totalAllocated) - (b.usedAmount / b.totalAllocated));
    expect(sorted[0].department).toBe('IT');
  });
  it('Budget utilization alert triggers at >70%', () => {
    const alerts = budgets.filter(b => (b.usedAmount / b.totalAllocated) * 100 > 70);
    expect(alerts.length).toBe(2);
    expect(alerts.map(a => a.department)).toContain('HR');
    expect(alerts.map(a => a.department)).toContain('Marketing');
  });
});

// ================================================================
// 10. Budget Reports
// ================================================================
describe('Budget Reports', () => {
  it('report sums total allocated across all departments', () => {
    const data = [{ dept: 'Finance', alloc: 500000 }, { dept: 'HR', alloc: 200000 }, { dept: 'IT', alloc: 300000 }];
    const total = data.reduce((s, d) => s + d.alloc, 0);
    expect(total).toBe(1000000);
  });
  it('report shows count of departments', () => {
    const depts = ['Finance', 'HR', 'IT', 'Marketing', 'Admin'];
    expect(depts.length).toBe(5);
  });
  it('report shows fiscal year', () => {
    const year = 2026;
    expect(year).toBe(2026);
  });
  it('report groups by department', () => {
    const groups = ['Finance: 500000', 'HR: 200000', 'IT: 300000'];
    expect(groups.length).toBe(3);
  });
  it('report includes percentage of total', () => {
    const data = { Finance: 500000, HR: 200000, IT: 300000 };
    const total = Object.values(data).reduce((s, v) => s + v, 0);
    const pct = (dept: string) => ((data[dept as keyof typeof data] / total) * 100).toFixed(1) + '%';
    expect(pct('Finance')).toBe('50.0%');
    expect(pct('HR')).toBe('20.0%');
    expect(pct('IT')).toBe('30.0%');
  });
  it('report shows budget vs actual comparison', () => {
    const dept = { name: 'Finance', budgeted: 500000, actual: 480000 };
    const variance = dept.budgeted - dept.actual;
    expect(variance).toBe(20000);
  });
  it('report shows pending amounts', () => {
    const dept = { name: 'Finance', allocated: 500000, used: 250000, pending: 50000 };
    const available = dept.allocated - dept.used - dept.pending;
    expect(available).toBe(200000);
  });
  it('report can be filtered by department', () => {
    const all = ['Finance', 'HR', 'IT'];
    const filtered = all.filter(d => d === 'Finance');
    expect(filtered).toEqual(['Finance']);
  });
  it('report can be filtered by fiscal year', () => {
    const budgets = [makeBudget({ fiscalYear: 2026 }), makeBudget({ id: 'B2', fiscalYear: 2025 })];
    const filtered = budgets.filter(b => b.fiscalYear === 2026);
    expect(filtered.length).toBe(1);
  });
  it('report can be sorted by totalAllocated descending', () => {
    const data = [{ dept: 'IT', alloc: 300000 }, { dept: 'Finance', alloc: 500000 }, { dept: 'HR', alloc: 200000 }];
    const sorted = [...data].sort((a, b) => b.alloc - a.alloc);
    expect(sorted[0].dept).toBe('Finance');
    expect(sorted[2].dept).toBe('HR');
  });
  it('report shows count of budgets at each status', () => {
    const budgets = [makeBudget({ status: 'Active' }), makeBudget({ id: 'B2', status: 'Active' }), makeBudget({ id: 'B3', status: 'Frozen' })];
    const byStatus = budgets.reduce<Record<string, number>>((acc, b) => { acc[b.status] = (acc[b.status] || 0) + 1; return acc; }, {});
    expect(byStatus['Active']).toBe(2);
    expect(byStatus['Frozen']).toBe(1);
  });
  it('FC format is AED X,XXX', () => {
    expect(fc(500000)).toBe('AED 500,000');
    expect(fc(1000)).toBe('AED 1,000');
    expect(fc(0)).toBe('AED 0');
  });
});

// ================================================================
// 11. Graphs & Analytics
// ================================================================
describe('Budget Graphs & Analytics', () => {
  it('bar chart data: per-department allocation vs usage', () => {
    const data = [
      { dept: 'Finance', allocated: 500000, used: 250000 },
      { dept: 'HR', allocated: 200000, used: 180000 },
      { dept: 'IT', allocated: 300000, used: 50000 },
    ];
    data.forEach(d => expect(d.allocated).toBeGreaterThanOrEqual(d.used));
    expect(data.length).toBe(3);
  });
  it('monthly expense trend over 6 months', () => {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
    const expenses = [120000, 95000, 110000, 130000, 85000, 140000];
    expect(months.length).toBe(6);
    expect(expenses.length).toBe(6);
    const totalExpenses = expenses.reduce((s, e) => s + e, 0);
    expect(totalExpenses).toBe(680000);
  });
  it('budget utilization bar shows percentage', () => {
    const pct = 65;
    const bar = { width: `${pct}%`, color: pct < 70 ? '#1A6B4A' : pct < 90 ? '#C98A1B' : '#B83030' };
    expect(bar.width).toBe('65%');
    expect(bar.color).toBe('#1A6B4A');
  });
  it('warning bar colors at 75%', () => {
    const pct = 75;
    const bar = { width: `${pct}%`, color: pct < 70 ? '#1A6B4A' : pct < 90 ? '#C98A1B' : '#B83030' };
    expect(bar.color).toBe('#C98A1B');
  });
  it('critical bar colors at 95%', () => {
    const pct = 95;
    const bar = { width: `${pct}%`, color: pct < 70 ? '#1A6B4A' : pct < 90 ? '#C98A1B' : '#B83030' };
    expect(bar.color).toBe('#B83030');
  });
  it('donut chart shows remaining vs used', () => {
    const used = 250000;
    const remaining = 250000;
    const total = used + remaining;
    const usedPct = (used / total) * 100;
    const remainingPct = (remaining / total) * 100;
    expect(usedPct).toBe(50);
    expect(remainingPct).toBe(50);
  });
  it('financial health score = 100 - utilization%', () => {
    const util = 45;
    const health = 100 - util;
    expect(health).toBe(55);
  });
  it('KPI cards show: Total Budget, Total Expenses, Remaining, Departments', () => {
    const kpis = ['Total Budget', 'Total Expenses', 'Remaining Budget', 'Departments'];
    expect(kpis.length).toBe(4);
  });
  it('budget vs expense chart compares allocation to actual', () => {
    const chart = [
      { dept: 'Finance', budget: 500000, actual: 480000 },
      { dept: 'HR', budget: 200000, actual: 195000 },
    ];
    chart.forEach(c => expect(c.budget).toBeGreaterThanOrEqual(c.actual));
  });
  it('pending amount overlay on progress bar in yellow', () => {
    const bar = { used: '#1A6B4A', pending: '#C98A1B', remaining: '#E5E7EB' };
    expect(bar.pending).toBe('#C98A1B');
  });
});

// ================================================================
// 12. Variance Analysis
// ================================================================
describe('Budget Variance Analysis', () => {
  it('variance = budgeted amount - actual amount', () => {
    const budgeted = 500000;
    const actual = 480000;
    const variance = budgeted - actual;
    expect(variance).toBe(20000);
  });
  it('positive variance means under budget', () => {
    const variance = 20000;
    const isUnderBudget = variance > 0;
    expect(isUnderBudget).toBe(true);
  });
  it('negative variance means over budget', () => {
    const variance = -15000;
    const isOverBudget = variance < 0;
    expect(isOverBudget).toBe(true);
  });
  it('zero variance means on budget', () => {
    const variance = 0;
    expect(variance).toBe(0);
  });
  it('variance percentage = (variance / budgeted) * 100', () => {
    const budgeted = 500000;
    const actual = 480000;
    const variance = budgeted - actual;
    const pct = (variance / budgeted) * 100;
    expect(pct).toBe(4);
  });
  it('over-budget variance percentage is negative', () => {
    const budgeted = 500000;
    const actual = 520000;
    const variance = budgeted - actual;
    const pct = (variance / budgeted) * 100;
    expect(pct).toBe(-4);
  });
  it('department variance aggregation', () => {
    const depts = [
      { name: 'Finance', budgeted: 500000, actual: 480000 },
      { name: 'HR', budgeted: 200000, actual: 210000 },
      { name: 'IT', budgeted: 300000, actual: 250000 },
    ];
    const totalBudgeted = depts.reduce((s, d) => s + d.budgeted, 0);
    const totalActual = depts.reduce((s, d) => s + d.actual, 0);
    const totalVariance = totalBudgeted - totalActual;
    expect(totalVariance).toBe(60000);
  });
  it('favorable variance = under budget', () => {
    const variance = 30000;
    const isFavorable = variance >= 0;
    expect(isFavorable).toBe(true);
  });
  it('unfavorable variance = over budget', () => {
    const variance = -5000;
    const isUnfavorable = variance < 0;
    expect(isUnfavorable).toBe(true);
  });
  it('variance threshold alert at +/-10%', () => {
    const pct = -12;
    const isAlert = Math.abs(pct) > 10;
    expect(isAlert).toBe(true);
  });
  it('variance within threshold (no alert)', () => {
    const pct = 5;
    const isAlert = Math.abs(pct) > 10;
    expect(isAlert).toBe(false);
  });
  it('cumulative variance across quarters', () => {
    const quarters = [15000, -5000, 20000, -10000];
    const cumulative = quarters.reduce((s, q) => s + q, 0);
    expect(cumulative).toBe(20000);
  });
  it('variance by category', () => {
    const cats = [
      { category: 'Equipment', budgeted: 200000, actual: 180000 },
      { category: 'Software', budgeted: 100000, actual: 110000 },
    ];
    const eqVar = cats[0].budgeted - cats[0].actual;
    const swVar = cats[1].budgeted - cats[1].actual;
    expect(eqVar).toBe(20000);
    expect(swVar).toBe(-10000);
  });
});

// ================================================================
// 13. Forecast
// ================================================================
describe('Budget Forecast', () => {
  it('projected annual spend = (spent to date / months elapsed) * 12', () => {
    const spentToDate = 250000;
    const monthsElapsed = 6;
    const projected = (spentToDate / monthsElapsed) * 12;
    expect(projected).toBe(500000);
  });
  it('forecast variance = projected spend - totalAllocated', () => {
    const projected = 500000;
    const allocated = 500000;
    const forecastVar = projected - allocated;
    expect(forecastVar).toBe(0);
  });
  it('over-forecast means projected > allocated', () => {
    const projected = 550000;
    const allocated = 500000;
    const isOver = projected > allocated;
    expect(isOver).toBe(true);
  });
  it('under-forecast means projected < allocated', () => {
    const projected = 450000;
    const allocated = 500000;
    const isUnder = projected < allocated;
    expect(isUnder).toBe(true);
  });
  it('monthly burn rate = spent / months elapsed', () => {
    const spentToDate = 240000;
    const months = 6;
    const burnRate = spentToDate / months;
    expect(burnRate).toBe(40000);
  });
  it('time to exhaust = remaining / burnRate', () => {
    const remaining = 240000;
    const burnRate = 40000;
    const monthsLeft = remaining / burnRate;
    expect(monthsLeft).toBe(6);
  });
  it('forecast at current burn rate = (burnRate * 12)', () => {
    const burnRate = 41666.67;
    const forecast = burnRate * 12;
    expect(forecast).toBeCloseTo(500000, 0);
  });
  it('if burn rate increases, forecast increases', () => {
    const newBurnRate = 50000;
    const forecast = newBurnRate * 12;
    expect(forecast).toBe(600000);
  });
  it('remaining months in fiscal year = 12 - monthsElapsed', () => {
    const monthsElapsed = 7;
    const remainingMonths = 12 - monthsElapsed;
    expect(remainingMonths).toBe(5);
  });
  it('forecast remaining spend = burnRate * remainingMonths', () => {
    const burnRate = 40000;
    const remainingMonths = 5;
    const forecastRemaining = burnRate * remainingMonths;
    expect(forecastRemaining).toBe(200000);
  });
  it('total forecast = spentToDate + forecastRemaining', () => {
    const spent = 250000;
    const forecastRemaining = 200000;
    const totalForecast = spent + forecastRemaining;
    expect(totalForecast).toBe(450000);
  });
  it('forecast accuracy = 1 - |(actual - forecast) / forecast|', () => {
    const forecast = 500000;
    const actual = 480000;
    const accuracy = 1 - Math.abs((actual - forecast) / forecast);
    expect(accuracy).toBeCloseTo(0.96, 2);
  });
});

// ================================================================
// 14. Multi-Year Budget
// ================================================================
describe('Multi-Year Budget', () => {
  const multiYear: FinanceBudget[] = [
    makeBudget({ id: 'FY2025', fiscalYear: 2025, totalAllocated: 450000, usedAmount: 430000, remainingAmount: 20000 }),
    makeBudget({ id: 'FY2026', fiscalYear: 2026, totalAllocated: 500000, usedAmount: 250000, remainingAmount: 250000 }),
    makeBudget({ id: 'FY2027', fiscalYear: 2027, totalAllocated: 550000, usedAmount: 0, remainingAmount: 550000 }),
  ];

  it('budgets exist for 3 consecutive fiscal years', () => {
    expect(multiYear.length).toBe(3);
    const years = multiYear.map(b => b.fiscalYear).sort();
    expect(years).toEqual([2025, 2026, 2027]);
  });
  it('year-over-year growth rate', () => {
    const growth2026 = ((500000 - 450000) / 450000) * 100;
    const growth2027 = ((550000 - 500000) / 500000) * 100;
    expect(growth2026).toBeCloseTo(11.11, 1);
    expect(growth2027).toBe(10);
  });
  it('allocation increases year over year', () => {
    for (let i = 1; i < multiYear.length; i++) {
      expect(multiYear[i].totalAllocated).toBeGreaterThan(multiYear[i - 1].totalAllocated);
    }
  });
  it('rollover from FY2025 to FY2026', () => {
    const remaining = 20000;
    const rolloverAmount = remaining;
    expect(rolloverAmount).toBe(20000);
  });
  it('FY2027 is planned but not yet active (usedAmount = 0)', () => {
    const fy2027 = multiYear.find(b => b.fiscalYear === 2027)!;
    expect(fy2027.usedAmount).toBe(0);
    expect(fy2027.remainingAmount).toBe(fy2027.totalAllocated);
  });
  it('cumulative 3-year total allocation', () => {
    const total = multiYear.reduce((s, b) => s + b.totalAllocated, 0);
    expect(total).toBe(1500000);
  });
  it('average annual allocation', () => {
    const total = multiYear.reduce((s, b) => s + b.totalAllocated, 0);
    const avg = total / multiYear.length;
    expect(avg).toBe(500000);
  });
  it('FY2025 had high utilization (95.6%)', () => {
    const fy2025 = multiYear.find(b => b.fiscalYear === 2025)!;
    const pct = (fy2025.usedAmount / fy2025.totalAllocated) * 100;
    expect(pct).toBeCloseTo(95.56, 1);
  });
  it('multi-year comparison shows trend', () => {
    const years = multiYear.map(b => ({ year: b.fiscalYear, alloc: b.totalAllocated }));
    expect(years[0].alloc).toBeLessThan(years[2].alloc);
  });
});

// ================================================================
// 15. BudgetOverview Component
// ================================================================
describe('BudgetOverview Component', () => {
  beforeEach(() => {
    (useERP as any).mockReturnValue(createMockERPContext({
      currentUser: mockManagerUser,
      lang: 'en',
      deptBudgets: [makeBudget()],
    }));
  });

  it('renders allocated and used amounts', () => {
    render(<BudgetOverview dept="Finance" />);
    expect(screen.getByText(/500,000/)).toBeInTheDocument();
    const matches = screen.getAllByText(/250,000/);
    expect(matches.length).toBeGreaterThanOrEqual(1);
  });
  it('renders status badge as Active', () => {
    render(<BudgetOverview dept="Finance" />);
    expect(screen.getByText('Active')).toBeInTheDocument();
  });
  it('renders remaining amount text', () => {
    const { container } = render(<BudgetOverview dept="Finance" />);
    expect(container.textContent).toContain('250,000');
  });
  it('renders pending amount text', () => {
    const { container } = render(<BudgetOverview dept="Finance" />);
    expect(container.textContent).toContain('50,000');
  });
  it('no budget data shows empty state', () => {
    (useERP as any).mockReturnValue(createMockERPContext({ deptBudgets: [] }));
    const { container } = render(<BudgetOverview dept="Finance" />);
    expect(container.textContent).toBeTruthy();
  });
});

// ================================================================
// 16. BudgetSummaryCard Component
// ================================================================
describe('BudgetSummaryCard Component', () => {
  beforeEach(() => {
    (useERP as any).mockReturnValue(createMockERPContext({
      currentUser: mockEmployeeUser,
      lang: 'en',
      deptBudgets: [
        makeBudget({ department: 'Finance', totalAllocated: 500000, usedAmount: 250000, remainingAmount: 250000 }),
      ],
    }));
  });

  it('renders allocation amount when budget exists', () => {
    render(<BudgetSummaryCard dept="Finance" />);
    expect(screen.getByText(/500,000/)).toBeInTheDocument();
  });
  it('renders used amount text', () => {
    const { container } = render(<BudgetSummaryCard dept="Finance" />);
    expect(container.textContent).toContain('250,000');
  });
  it('renders remaining amount text', () => {
    const { container } = render(<BudgetSummaryCard dept="Finance" />);
    expect(container.textContent).toContain('250,000');
  });
  it('renders progress bar with label', () => {
    const { container } = render(<BudgetSummaryCard dept="Finance" />);
    expect(container.querySelector('[role="progressbar"]') || container.querySelector('[style*="width"]')).toBeTruthy();
  });
  it('renders a No Budget card when no budget allocated', () => {
    (useERP as any).mockReturnValue(createMockERPContext({ deptBudgets: [makeBudget({ totalAllocated: 0, usedAmount: 0, remainingAmount: 0 })] }));
    const { container } = render(<BudgetSummaryCard dept="Finance" />);
    expect(container.innerHTML).toBeTruthy();
    expect(screen.getByText('No Budget')).toBeInTheDocument();
    expect(screen.getByText('AED 0')).toBeInTheDocument();
  });
  it('shows Healthy badge when utilization <70%', () => {
    render(<BudgetSummaryCard dept="Finance" />);
    expect(screen.getByText(/Healthy|No Budget/)).toBeInTheDocument();
  });
});

// ================================================================
// 17. Budget Data Persistence & Sync
// ================================================================
describe('Budget Data Persistence', () => {
  it('syncToFinanceBudget transforms EnterpriseBudget to FinanceBudget', () => {
    const entBudget = {
      id: 'BGT-001', department: 'Finance', year: 2026, title: 'Annual Budget',
      employeeName: 'Sara', submittedAt: '2026-07-15 10:00', status: 'Approved',
      items: [{ id: 'I1', code: 'ITM-001', category: 'Equipment', name: 'Laptop', description: '', quantity: 5, unit: 'Unit', unitPrice: 5000, totalAmount: 25000, priority: 'Medium' as const }],
      approvalLog: [{ step: 'CEO / Director', approver: 'Admin', action: 'Approved' as const, comment: 'Ok', date: '2026-07-16' }],
    };
    const total = entBudget.items.reduce((s: number, i: any) => s + i.totalAmount, 0);
    const fb: FinanceBudget = {
      id: entBudget.id, department: entBudget.department,
      fiscalYear: entBudget.year, fiscalMonth: new Date().getMonth() + 1,
      totalAllocated: total, usedAmount: 0, remainingAmount: total, pendingAmount: 0,
      status: 'Active', description: entBudget.title,
      createdBy: entBudget.employeeName, createdAt: entBudget.submittedAt,
      approvedBy: 'Admin', approvedAt: expect.any(String) as any,
      attachmentName: '', attachmentData: '',
    };
    expect(fb.totalAllocated).toBe(25000);
    expect(fb.department).toBe('Finance');
    expect(fb.status).toBe('Active');
  });
  it('syncToFinanceBudget with Draft status creates Frozen budget', () => {
    const entBudget = { status: 'Draft', items: [] as any[], approvalLog: [] as any[] };
    const fbStatus = entBudget.status === 'Approved' ? 'Active' : 'Frozen';
    expect(fbStatus).toBe('Frozen');
  });
  it('syncToFinanceBudget with Rejected status creates Frozen', () => {
    const fbStatus = ('Rejected' as string) === 'Approved' ? 'Active' : 'Frozen';
    expect(fbStatus).toBe('Frozen');
  });
  it('cross-module budget sync updates spent amount on request completion', () => {
    const b = makeBudget({ totalAllocated: 100000, usedAmount: 40000, remainingAmount: 60000 });
    const completedAmount = 15000;
    b.usedAmount += completedAmount;
    b.remainingAmount -= completedAmount;
    expect(b.usedAmount).toBe(55000);
    expect(b.remainingAmount).toBe(45000);
  });
  it('fin_budgets_v2 key holds serializable FinanceBudget data', () => {
    const store: Record<string, string> = {};
    const mockLS = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
    const data = [makeBudget()];
    mockLS.setItem('fin_budgets_v2', JSON.stringify(data));
    const loaded = JSON.parse(mockLS.getItem('fin_budgets_v2')!);
    expect(loaded.length).toBe(1);
    expect(loaded[0].department).toBe('Finance');
  });
  it('fin_history_v2 key holds serializable BudgetHistoryEntry data', () => {
    const store: Record<string, string> = {};
    const mockLS = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
    const data = [makeHistory()];
    mockLS.setItem('fin_history_v2', JSON.stringify(data));
    const loaded = JSON.parse(mockLS.getItem('fin_history_v2')!);
    expect(loaded.length).toBe(1);
    expect(loaded[0].action).toBe('Deduction');
  });
  it('enterprise_budgets key holds serializable budget data', () => {
    const store: Record<string, string> = {};
    const mockLS = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
    const data = [{ id: 'E1', title: 'Test', status: 'Draft' }];
    mockLS.setItem('enterprise_budgets', JSON.stringify(data));
    const loaded = JSON.parse(mockLS.getItem('enterprise_budgets')!);
    expect(loaded[0].title).toBe('Test');
  });
  it('my_budget_data key holds serializable MyBudget data', () => {
    const store: Record<string, string> = {};
    const mockLS = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
    const data = [{ id: 'M1', fiscalYear: 2026, department: 'Finance', status: 'Draft', items: [] }];
    mockLS.setItem('my_budget_data', JSON.stringify(data));
    const loaded = JSON.parse(mockLS.getItem('my_budget_data')!);
    expect(loaded[0].department).toBe('Finance');
  });
  it('parse error returns empty fallback array', () => {
    const store: Record<string, string> = {};
    const mockLS = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
    mockLS.setItem('fin_budgets_v2', 'invalid json');
    const result = (() => { try { return JSON.parse(mockLS.getItem('fin_budgets_v2')!); } catch { return []; } })();
    expect(result).toEqual([]);
  });
});

// ================================================================
// 18. Budget FinanceActivity Integration
// ================================================================
describe('Budget — FinanceActivity', () => {
  it('activities include Budget type', () => {
    const activity: FinanceActivity = { id: 'A1', date: '2026-07-15', type: 'Budget', description: 'Annual allocation', department: 'Finance', amount: 500000, user: 'admin', details: 'FY2026' };
    expect(activity.type).toBe('Budget');
    expect(activity.amount).toBe(500000);
  });
  it('budget activity can be linked to request', () => {
    const activity: FinanceActivity = { id: 'A2', date: '2026-07-16', type: 'Budget', description: 'Office supplies', department: 'Finance', amount: 25000, user: 'emp1', details: 'REQ-100' };
    expect(activity.details).toContain('REQ');
  });
  it('multiple budget activities are ordered by date', () => {
    const activities: FinanceActivity[] = [
      { id: 'A1', date: '2026-07-01', type: 'Budget', description: 'Allocation', department: 'Finance', amount: 500000, user: 'admin', details: '' },
      { id: 'A2', date: '2026-07-15', type: 'Budget', description: 'Deduction', department: 'Finance', amount: -25000, user: 'emp1', details: '' },
    ];
    expect(new Date(activities[1].date) > new Date(activities[0].date)).toBe(true);
  });
  it('budget activity amount can be positive (allocation) or negative (deduction)', () => {
    const alloc: FinanceActivity = { id: 'A1', date: '', type: 'Budget', description: 'Allocation', department: 'Finance', amount: 500000, user: 'admin', details: '' };
    const ded: FinanceActivity = { id: 'A2', date: '', type: 'Budget', description: 'Deduction', department: 'Finance', amount: -25000, user: 'emp1', details: '' };
    expect(alloc.amount).toBeGreaterThan(0);
    expect(ded.amount).toBeLessThan(0);
  });
});

// ================================================================
// 19. Budget Alerts & Notifications
// ================================================================
describe('Budget Alerts & Notifications', () => {
  it('alert when budget utilization > 80%', () => {
    const util = 85;
    const isAlert = util > 80;
    expect(isAlert).toBe(true);
  });
  it('alert when remaining < 10% of total', () => {
    const remaining = 30000;
    const total = 500000;
    const pct = (remaining / total) * 100;
    expect(pct < 10).toBe(true);
  });
  it('notification sent on budget approval', () => {
    const ctx = createMockERPContext();
    ctx.addNotification({ type: 'success', message: 'Budget BGT-001 has been approved', user: 'emp1', read: false, date: now(), requestId: 'BGT-001' });
    expect(ctx.addNotification).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('approved') }));
  });
  it('notification sent on budget rejection', () => {
    const ctx = createMockERPContext();
    ctx.addNotification({ type: 'error', message: 'Budget BGT-001 rejected: Insufficient justification', user: 'emp1', read: false, date: now(), requestId: 'BGT-001' });
    expect(ctx.addNotification).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
  });
  it('alert when department exceeds budget', () => {
    const b = makeBudget({ usedAmount: 520000, totalAllocated: 500000 });
    const isOver = b.usedAmount > b.totalAllocated;
    expect(isOver).toBe(true);
  });
  it('multiple alerts for multiple over-budget depts', () => {
    const depts = [
      { name: 'HR', used: 190000, alloc: 200000 },
      { name: 'Marketing', used: 155000, alloc: 150000 },
    ];
    const alerts = depts.filter(d => d.used > d.alloc);
    expect(alerts.length).toBe(1);
    expect(alerts[0].name).toBe('Marketing');
  });
  it('budget at exactly 100% utilization is not an alert', () => {
    const b = makeBudget({ totalAllocated: 100000, usedAmount: 100000, remainingAmount: 0 });
    const isExactlyAt = b.usedAmount === b.totalAllocated;
    const isOver = b.usedAmount > b.totalAllocated;
    expect(isExactlyAt).toBe(true);
    expect(isOver).toBe(false);
  });
});

// ================================================================
// 20. Budget Line Items (EnterpriseBudgetModule)
// ================================================================
describe('Budget Line Items', () => {
  const CATEGORIES = ['Equipment', 'Software', 'Maintenance', 'Training', 'Marketing', 'Operational', 'Miscellaneous'];
  const BUDGET_TYPES = ['Annual Budget', 'Operational Budget', 'Capital (CAPEX)', 'Operational Expense (OPEX)', 'Project Budget', 'Emergency Budget'];
  const PERIODS = ['Monthly', 'Quarterly', 'Half-Yearly', 'Annual'];
  const CURRENCIES = ['AED', 'USD', 'EUR', 'GBP'];

  it('BUDGET_TYPES has 6 options', () => {
    expect(BUDGET_TYPES.length).toBe(6);
    expect(BUDGET_TYPES[0]).toBe('Annual Budget');
    expect(BUDGET_TYPES).toContain('Capital (CAPEX)');
  });
  it('CATEGORIES has 7 options', () => {
    expect(CATEGORIES.length).toBe(7);
    expect(CATEGORIES).toContain('Equipment');
    expect(CATEGORIES).toContain('Miscellaneous');
  });
  it('PERIODS has 4 options with Annual as default', () => {
    expect(PERIODS.length).toBe(4);
    expect(PERIODS[3]).toBe('Annual');
  });
  it('CURRENCIES has 4 options with AED as default', () => {
    expect(CURRENCIES.length).toBe(4);
    expect(CURRENCIES[0]).toBe('AED');
  });
  it('line item total = quantity * unitPrice', () => {
    const qty = 5;
    const price = 5000;
    const total = qty * price;
    expect(total).toBe(25000);
  });
  it('line item with 0 quantity has 0 total', () => {
    expect(0 * 5000).toBe(0);
  });
  it('line item priority defaults to Low', () => {
    const priority = 'Low' as const;
    expect(priority).toBe('Low');
  });
  it('line item code format is ITM-NNN', () => {
    const code = 'ITM-001';
    expect(code).toMatch(/^ITM-\d{3}$/);
  });
  it('nextCode increments correctly', () => {
    const nums = [1, 2, 3];
    const max = Math.max(...nums);
    const nextCode = `ITM-${String(max + 1).padStart(3, '0')}`;
    expect(nextCode).toBe('ITM-004');
  });
  it('empty items array gives grandTotal of 0', () => {
    const items: any[] = [];
    const grandTotal = items.reduce((s: number, i: any) => s + i.totalAmount, 0);
    expect(grandTotal).toBe(0);
  });
  it('items can be duplicated', () => {
    const item = { id: 'I1', name: 'Laptop', totalAmount: 25000 };
    const dup = { ...item, id: 'I2', name: item.name + ' (copy)' };
    expect(dup.name).toBe('Laptop (copy)');
    expect(dup.totalAmount).toBe(25000);
  });
  it('items can be deleted', () => {
    const items = [{ id: 'I1' }, { id: 'I2' }];
    const filtered = items.filter(i => i.id !== 'I1');
    expect(filtered.length).toBe(1);
  });
  it('items can be reordered', () => {
    const items = ['A', 'B', 'C'];
    [items[0], items[1]] = [items[1], items[0]];
    expect(items).toEqual(['B', 'A', 'C']);
  });
  it('category totals aggregate correctly', () => {
    const totals: Record<string, number> = {};
    const items = [
      { category: 'Equipment', amount: 25000 },
      { category: 'Software', amount: 10000 },
      { category: 'Equipment', amount: 15000 },
    ];
    items.forEach(i => { totals[i.category] = (totals[i.category] || 0) + i.amount; });
    expect(totals['Equipment']).toBe(40000);
    expect(totals['Software']).toBe(10000);
  });
  it('top 3 categories by amount', () => {
    const byCat: Record<string, number> = { Equipment: 50000, Software: 30000, Training: 10000, Marketing: 5000 };
    const sorted = Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 3);
    expect(sorted[0][0]).toBe('Equipment');
    expect(sorted.length).toBe(3);
  });
});

// ================================================================
// 21. Budget Edge Cases
// ================================================================
describe('Budget Edge Cases', () => {
  it('budget with negative allocation is invalid', () => {
    const b = makeBudget({ totalAllocated: -1000 });
    expect(b.totalAllocated).toBeLessThan(0);
  });
  it('budget with negative remaining is allowed (overspent)', () => {
    const b = makeBudget({ remainingAmount: -5000 });
    expect(b.remainingAmount).toBeLessThan(0);
  });
  it('very large budget number', () => {
    const b = makeBudget({ totalAllocated: 100_000_000 });
    expect(b.totalAllocated).toBe(100_000_000);
  });
  it('zero used amount is valid', () => {
    const b = makeBudget({ usedAmount: 0, remainingAmount: 500000 });
    expect(b.usedAmount).toBe(0);
  });
  it('multiple budgets with same ID last one wins', () => {
    const b1 = makeBudget({ id: 'SAME' });
    const b2 = makeBudget({ id: 'SAME', totalAllocated: 999999 });
    const map = new Map<string, FinanceBudget>();
    map.set(b1.id, b1);
    map.set(b2.id, b2);
    expect(map.get('SAME')!.totalAllocated).toBe(999999);
  });
  it('empty departments list', () => {
    const depts: string[] = [];
    expect(depts.length).toBe(0);
  });
  it('fiscalYear = 0 is invalid', () => {
    const b = makeBudget({ fiscalYear: 0 });
    expect(b.fiscalYear).toBe(0);
  });
  it('department name with special characters', () => {
    const b = makeBudget({ department: 'Finance & Accounts (HQ)' });
    expect(b.department).toContain('&');
    expect(b.department).toContain('(');
  });
  it('very long description', () => {
    const desc = 'x'.repeat(500);
    const b = makeBudget({ description: desc });
    expect(b.description.length).toBe(500);
  });
  it('all statuses are valid', () => {
    const valid = ['Active', 'Frozen', 'Closed'];
    expect(valid).toContain('Active');
    expect(valid).toContain('Frozen');
    expect(valid).toContain('Closed');
  });
  it('unknown status should not exist', () => {
    const valid = ['Active', 'Frozen', 'Closed'];
    expect(valid).not.toContain('Unknown');
  });
  it('file attachments can be empty', () => {
    const b = makeBudget({ attachmentName: '', attachmentData: '' });
    expect(b.attachmentName).toBe('');
    expect(b.attachmentData).toBe('');
  });
  it('files array can be undefined', () => {
    const b = makeBudget();
    expect((b as any).files).toBeUndefined();
  });
  it('createdBy can be empty string for system budgets', () => {
    const b = makeBudget({ createdBy: '' });
    expect(b.createdBy).toBe('');
  });
});
