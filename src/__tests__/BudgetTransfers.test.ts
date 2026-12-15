import { beforeEach, expect, it, vi } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { queryAll, upsert } from '@/lib/db';
import { budgetCodec } from '@/lib/finance-datasets';
import type { FinanceBudget } from '@/types';

const state = vi.hoisted(() => ({ db: null as Database | null, user: { username: 'sara', role: 'Manager', dept: 'Administration', name: 'Sara' } }));
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), getDb: async () => state.db, saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => {
  const auth = async () => ({ username: state.user.username, user: state.user });
  return { authenticate: auth, authenticateCsrf: auth };
});
vi.mock('@/app/api/sync/store', () => ({ bumpDataStamp: vi.fn() }));

import { GET, POST } from '@/app/api/finance/budgets/transfers/route';

const call = (body: object) => POST(new NextRequest('http://localhost/api/finance/budgets/transfers', { method: 'POST', body: JSON.stringify(body) }));
const budget = (id: string) => budgetCodec.fromRow(queryAll(state.db!, 'finance_budgets').find(r => r.id === id)!) as FinanceBudget;
const line = (id: string, department: string, allocated: number, status = 'Active', fiscalYear = 2026): FinanceBudget => ({
  id, department, fiscalYear, fiscalMonth: 12, totalAllocated: allocated, usedAmount: 0, remainingAmount: allocated, pendingAmount: 0,
  status: status as FinanceBudget['status'], description: department + ' operations', attachmentName: '', attachmentData: '', createdBy: 'h.alkendi', createdAt: '', approvedBy: 'asma', approvedAt: '',
});

beforeEach(async () => {
  const SQL = await initSqlJs();
  state.db?.close();
  state.db = new SQL.Database();
  state.db.run('CREATE TABLE finance_budgets(id TEXT PRIMARY KEY,fiscalYear TEXT,dept TEXT,category TEXT,allocated REAL,spent REAL,remaining REAL,status TEXT,notes TEXT,data TEXT,isDeleted INTEGER DEFAULT 0,facRef TEXT)');
  for (const b of [line('A', 'Administration', 10000), line('M', 'Marketing', 5000), line('D', 'Marketing', 1000, 'Draft'), line('X', 'Marketing', 1000, 'Active', 2027)])
    upsert(state.db, 'finance_budgets', budgetCodec.toRow(b) as Record<string, unknown>);
  state.user = { username: 'sara', role: 'Manager', dept: 'Administration', name: 'Sara' };
});

async function ask(amount = 2500) {
  const res = await call({ action: 'request', fromBudgetId: 'A', toBudgetId: 'M', amount, reason: 'Ramadan campaign' });
  return { res, body: await res.json() };
}

it('lets a department manager ask, and moves nothing until Finance approves', async () => {
  const { res, body } = await ask();
  expect(res.status).toBe(201);
  expect(body.transfer.status).toBe('Pending');
  expect(budget('A').totalAllocated).toBe(10000);
  state.user = { username: 'asma', role: 'Manager', dept: 'Finance', name: 'Asma' };
  const approved = await call({ action: 'approve', id: body.transfer.id });
  expect(approved.status).toBe(200);
  expect(budget('A')).toMatchObject({ totalAllocated: 7500, remainingAmount: 7500 });
  expect(budget('M')).toMatchObject({ totalAllocated: 7500, remainingAmount: 7500 });
  expect(Number(budget('A').purchasePostingVersion)).toBe(1);
  expect((await approved.json()).budgets).toHaveLength(2);
});

it('never lets the person who asked approve it', async () => {
  state.user = { username: 'asma', role: 'Manager', dept: 'Finance', name: 'Asma' };
  const { body } = await ask();
  const res = await call({ action: 'approve', id: body.transfer.id });
  expect(res.status).toBe(409);
  expect((await res.json()).error).toContain('different Finance manager');
});

it('refuses a manager of another department and Finance staff who are not managers as approvers', async () => {
  state.user = { username: 'mo', role: 'Manager', dept: 'Marketing', name: 'Mo' };
  expect((await ask()).res.status).toBe(409);
  state.user = { username: 'sara', role: 'Manager', dept: 'Administration', name: 'Sara' };
  const { body } = await ask();
  state.user = { username: 'clerk', role: 'Employee', dept: 'Finance', name: 'Clerk' };
  expect((await call({ action: 'approve', id: body.transfer.id })).status).toBe(409);
});

it('needs two Active budgets of the same year and enough free money', async () => {
  expect((await call({ action: 'request', fromBudgetId: 'A', toBudgetId: 'D', amount: 10, reason: 'x' })).status).toBe(409);
  expect((await call({ action: 'request', fromBudgetId: 'A', toBudgetId: 'X', amount: 10, reason: 'x' })).status).toBe(409);
  const { res, body } = await ask(20000);
  expect(res.status).toBe(409);
  expect(body.error).toContain('only AED 10000.00');
});

it('checks the money again at approval, and a rejection needs a reason', async () => {
  const { body } = await ask(8000);
  const second = await ask(8000);
  state.user = { username: 'asma', role: 'Manager', dept: 'Finance', name: 'Asma' };
  expect((await call({ action: 'approve', id: body.transfer.id })).status).toBe(200);
  expect((await call({ action: 'approve', id: second.body.transfer.id })).status).toBe(409);
  expect((await call({ action: 'reject', id: second.body.transfer.id })).status).toBe(409);
  expect((await call({ action: 'reject', id: second.body.transfer.id, note: 'Not enough left' })).status).toBe(200);
});

it('lets the asker withdraw, and hides other departments\' free money', async () => {
  const { body } = await ask();
  expect((await call({ action: 'cancel', id: body.transfer.id })).status).toBe(200);
  const targets = await (await GET(new NextRequest('http://localhost/api/finance/budgets/transfers?budgets=1'))).json();
  expect(targets.find((t: { id: string }) => t.id === 'A').free).toBe(10000);
  expect(targets.find((t: { id: string }) => t.id === 'M').free).toBeNull();
  expect(targets.some((t: { id: string }) => t.id === 'D')).toBe(false);
});
