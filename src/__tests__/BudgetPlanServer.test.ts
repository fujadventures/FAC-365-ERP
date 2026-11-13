import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

/*
 * Batch 0 — Budget Management writes to the one budget register.
 *
 * A department prepares its plan in Budget Management; the plan is stored as a
 * row of `finance_budgets`, the table that purchase postings, petty cash and
 * event allocations already spend against. These tests pin the three things
 * that make that safe: committed money never comes from the browser, only
 * Finance signs a plan off, and a department cannot edit another's budget.
 */

const mock = vi.hoisted(() => ({
  actor: null as null | { username: string; role: string; dept: string; name: string; email: string },
  data: {} as Record<string, Record<string, unknown>[]>,
  writes: [] as Record<string, unknown>[],
}));

const ACT = (username: string, role: string, dept: string) => ({
  username, role, dept, name: username, email: `${username}@example.test`,
});

function put(table: string, row: Record<string, unknown>) {
  const list = mock.data[table] || (mock.data[table] = []);
  const i = list.findIndex(r => String(r.id) === String(row.id));
  if (i >= 0) list[i] = { ...list[i], ...row }; else list.push({ ...row });
  mock.writes.push(row);
}

vi.mock('@/lib/auth', () => ({
  authenticate: async () => ({ user: mock.actor, username: mock.actor?.username }),
  authenticateCsrf: async () => ({ user: mock.actor, username: mock.actor?.username }),
}));

vi.mock('@/lib/db', () => ({
  getDb: async () => ({}),
  queryAll: (_db: unknown, table: string) => mock.data[table] || [],
  queryById: (_db: unknown, table: string, id: string) =>
    (mock.data[table] || []).find(r => String(r.id) === id) || null,
  tableColumns: () => ['id', 'fiscalYear', 'dept', 'category', 'allocated', 'spent', 'remaining', 'status', 'notes', 'data', 'isDeleted', 'facRef'],
  upsert: (_db: unknown, table: string, row: Record<string, unknown>) => { put(table, row); return true; },
  saveDb: () => {},
  remove: () => true,
  issueDocumentNumber: () => 'FAC-BGT-1',
}));

vi.mock('@/app/api/sync/store', () => ({
  getAll: async (table: string) => mock.data[table] || [],
  createOrUpdate: async (table: string, row: Record<string, unknown>) => { put(table, row); return true; },
  deleteById: async () => true,
  bumpDataStamp: () => {},
}));

vi.mock('@/lib/event-finance', () => ({ eventBudgetHold: () => 0 }));

vi.mock('@/lib/finance-access', async () => {
  const actual = await vi.importActual<typeof import('@/lib/finance-access')>('@/lib/finance-access');
  return {
    ...actual,
    authenticateFinanceCsrf: async () => ({ user: mock.actor, username: mock.actor?.username }),
  };
});

import { POST as approveBudget } from '@/app/api/finance/budgets/approve/route';

import { POST } from '@/app/api/data/route';
import { budgetPlanCodec, budgetPlanWrite, canonicalBudgetDept, isBudgetPlanRow, type BudgetPlan } from '@/lib/budget-plan';

const plan = (over: Partial<BudgetPlan> = {}): BudgetPlan => ({
  id: 'BGT-PLAN-1',
  title: 'Marketing 2026 plan',
  year: 2026,
  type: 'Annual Budget',
  department: 'Marketing',
  costCenter: 'CC-MKT',
  employeeName: 'Ramy Osama Mohammed',
  employeeId: 'ramy',
  manager: 'Omar Zin',
  period: 'Annual',
  currency: 'AED',
  status: 'Draft',
  items: [
    { id: 'I1', code: 'ITM-001', category: 'Marketing', name: 'Campaign print', description: '', quantity: 2, unit: 'Unit', unitPrice: 15000, totalAmount: 30000, priority: 'Medium' },
    { id: 'I2', code: 'ITM-002', category: 'Operational', name: 'Booth materials', description: '', quantity: 1, unit: 'Set', unitPrice: 20000, totalAmount: 20000, priority: 'High' },
  ],
  justification: 'Approved department plan for the year.',
  documents: [],
  approvalLog: [],
  createdAt: '2026-11-01 09:00',
  updatedAt: '2026-11-01 09:00',
  ...over,
});

async function request(table: string, data: unknown) {
  const req = new NextRequest('http://localhost/api/data', { method: 'POST', headers: { 'content-type': 'application/json' } });
  Object.defineProperty(req, 'json', { value: async () => ({ table, data }) });
  return POST(req as never);
}

const stored = () => (mock.data.finance_budgets || []).find(r => r.id === 'BGT-PLAN-1') as Record<string, unknown>;

beforeEach(() => {
  mock.data = {};
  mock.writes = [];
  mock.actor = ACT('ramy', 'Manager', 'Marketing');
});

describe('budget plan codec', () => {
  it('files a plan under the department vocabulary the staff records use', () => {
    expect(canonicalBudgetDept('Event Management')).toBe('Events');
    expect(canonicalBudgetDept('Asset Management')).toBe('Assets');
    expect(canonicalBudgetDept('Marketing')).toBe('Marketing');
    const row = budgetPlanCodec.toRow(plan({ department: 'Event Management' }));
    expect(row.dept).toBe('Events');
    expect(row.allocated).toBe(50000);
  });

  it('round-trips the whole plan through the data column', () => {
    const back = budgetPlanCodec.fromRow(budgetPlanCodec.toRow(plan({ status: 'Submitted' })) as Record<string, unknown>);
    expect(back.items).toHaveLength(2);
    expect(back.approvalLog).toEqual([]);
    expect(back.status).toBe('Submitted');
    expect(back.title).toBe('Marketing 2026 plan');
  });

  it('owns only plan rows, so a Finance-authored budget line is never tombstoned', () => {
    expect(isBudgetPlanRow(budgetPlanCodec.toRow(plan()) as Record<string, unknown>)).toBe(true);
    expect(isBudgetPlanRow({ id: 'BGT-OTHER', data: JSON.stringify({ department: 'Finance', totalAllocated: 400000 }) })).toBe(false);
    expect(isBudgetPlanRow({ id: 'BGT-LEGACY', data: '' })).toBe(false);
  });
});

describe('budget plan write guard', () => {
  const author = ACT('ramy', 'Manager', 'Marketing');
  const finance = ACT('asma', 'Manager', 'Finance');
  const other = ACT('halima', 'Manager', 'HR');

  it('lets a department prepare its own plan as a Draft line', () => {
    const { row, error } = budgetPlanWrite(author, null, budgetPlanCodec.toRow(plan()) as Record<string, unknown>);
    expect(error).toBeUndefined();
    expect(row?.status).toBe('Draft');
    expect(row?.allocated).toBe(50000);
    expect(row?.remaining).toBe(50000);
    expect(JSON.parse(String(row?.data)).createdBy).toBe('ramy');
  });

  it('leaves another department plan untouched', () => {
    const { skip, row } = budgetPlanWrite(other, null, budgetPlanCodec.toRow(plan()) as Record<string, unknown>);
    expect(skip).toBe(true);
    expect(row).toBeUndefined();
  });

  it('leaves a colleague plan untouched', () => {
    const storedRow = budgetPlanCodec.toRow(plan({ employeeId: 'someone.else', employeeName: 'Someone Else' })) as Record<string, unknown>;
    const { skip } = budgetPlanWrite(author, storedRow, budgetPlanCodec.toRow(plan()) as Record<string, unknown>);
    expect(skip).toBe(true);
  });

  it('still refuses a department that tries to withdraw a line', () => {
    const { error, status } = budgetPlanWrite(author, null, { id: 'BGT-PLAN-1', isDeleted: 1, data: JSON.stringify(plan()) });
    expect(status).toBe(403);
    expect(error).toContain('withdraw');
  });

  it('will not let the author approve their own plan', () => {
    const { row } = budgetPlanWrite(author, null, budgetPlanCodec.toRow(plan({ status: 'Approved' })) as Record<string, unknown>);
    expect(JSON.parse(String(row?.data)).status).toBe('Submitted');
    expect(row?.status).toBe('Draft');
  });

  it('lets Finance sign it off, which makes the line spendable', () => {
    const { row } = budgetPlanWrite(finance, null, budgetPlanCodec.toRow(plan({ status: 'Approved' })) as Record<string, unknown>);
    expect(row?.status).toBe('Active');
    expect(JSON.parse(String(row?.data)).status).toBe('Approved');
  });

  it('carries committed money over from the stored row instead of the browser', () => {
    const storedRow: Record<string, unknown> = {
      id: 'BGT-PLAN-1', dept: 'Marketing', allocated: 50000, spent: 12000, remaining: 33000,
      data: JSON.stringify({ ...plan(), usedAmount: 12000, pendingAmount: 5000, purchasePostingVersion: 7, createdBy: 'ramy' }),
    };
    const raised = budgetPlanCodec.toRow(plan({ items: [{ ...plan().items[0], totalAmount: 80000 }] })) as Record<string, unknown>;
    raised.spent = 0;
    raised.remaining = 80000;
    const { row } = budgetPlanWrite(author, storedRow, raised);
    expect(row?.spent).toBe(12000);
    // 80,000 allocated - 12,000 spent - 5,000 committed by open requests.
    expect(row?.remaining).toBe(63000);
    const blob = JSON.parse(String(row?.data));
    expect(blob.purchasePostingVersion).toBe(7);
    expect(blob.createdBy).toBe('ramy');
  });

  it('keeps an approved plan on the register and out of a department delete', () => {
    const activeStored: Record<string, unknown> = { id: 'BGT-PLAN-1', dept: 'Marketing', data: JSON.stringify({ ...plan(), status: 'Approved' }) };
    /* A tombstone travels as the whole row plus isDeleted, the way the sync hook sends it. */
    const tombstone = { ...budgetPlanCodec.toRow(plan({ status: 'Approved' })) as Record<string, unknown>, isDeleted: 1 };
    expect(budgetPlanWrite(author, activeStored, tombstone).status).toBe(403);
    expect(budgetPlanWrite(finance, activeStored, tombstone).status).toBe(409);
  });
});

describe('POST /api/data for a budget plan', () => {
  it('stores the plan in finance_budgets for its own department', async () => {
    const res = await request('finance_budgets', budgetPlanCodec.toRow(plan()));
    expect(res.status).toBe(200);
    const row = stored();
    expect(row.dept).toBe('Marketing');
    expect(row.allocated).toBe(50000);
    expect(row.status).toBe('Draft');
    expect(isBudgetPlanRow(row)).toBe(true);
  });

  it('ignores a stale row from another department instead of refusing the batch', async () => {
    mock.actor = ACT('halima', 'Manager', 'HR');
    const foreign = { ...budgetPlanCodec.toRow(plan()) as Record<string, unknown>, id: 'BGT-FOREIGN-1' };
    const res = await request('finance_budgets', [foreign, budgetPlanCodec.toRow(plan({ id: 'BGT-HR-1', department: 'HR', employeeId: 'halima', employeeName: 'Halima' }))]);
    expect(res.status).toBe(200);
    expect((mock.data.finance_budgets || []).map(r => r.id)).toEqual(['BGT-HR-1']);
  });

  it('still requires Finance for plain finance budget lines', async () => {
    const res = await request('finance_budgets', { id: 'BGT-FIN-1', dept: 'Finance', allocated: 400000, spent: 0, remaining: 400000, status: 'Active', data: JSON.stringify({ department: 'Finance', totalAllocated: 400000 }) });
    expect(res.status).toBe(403);
  });

  it('does not let a department author move a stored plan to Approved', async () => {
    await request('finance_budgets', budgetPlanCodec.toRow(plan()));
    const res = await request('finance_budgets', budgetPlanCodec.toRow(plan({ status: 'Approved' })));
    expect(res.status).toBe(200);
    expect(stored().status).toBe('Draft');
    expect(JSON.parse(String(stored().data)).status).toBe('Submitted');
  });

  it('lets Finance move the same plan to Active', async () => {
    await request('finance_budgets', budgetPlanCodec.toRow(plan()));
    mock.actor = ACT('asma', 'Manager', 'Finance');
    const res = await request('finance_budgets', budgetPlanCodec.toRow(plan({ status: 'Approved' })));
    expect(res.status).toBe(200);
    expect(stored().status).toBe('Active');
  });
});

describe('Finance signing off a department plan', () => {
  it('closes the plan chain and makes the line spendable in one record', async () => {
    await request('finance_budgets', budgetPlanCodec.toRow(plan({ status: 'Submitted' })));
    mock.actor = ACT('asma', 'Manager', 'Finance');
    const req = new NextRequest('http://localhost/api/finance/budgets/approve', { method: 'POST', headers: { 'content-type': 'application/json' } });
    Object.defineProperty(req, 'json', { value: async () => ({ id: 'BGT-PLAN-1', action: 'approve', comment: 'Within the envelope.' }) });
    const res = await approveBudget(req as never);
    expect(res.status).toBe(200);
    const row = stored();
    expect(row.status).toBe('Active');
    const blob = JSON.parse(String(row.data));
    expect(blob.status).toBe('Approved');
    expect(blob.items).toHaveLength(2);
    expect(blob.approvalLog[blob.approvalLog.length - 1]).toMatchObject({ step: 'Finance', approver: 'asma', action: 'Approved' });
  });
});
