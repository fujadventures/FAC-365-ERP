import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Database } from 'sql.js';
import { NextRequest } from 'next/server';

const who = vi.hoisted(() => {
  const { mkdtempSync } = process.getBuiltinModule('node:fs');
  process.env.ERP_DATA_DIR = mkdtempSync(process.getBuiltinModule('node:path').join(process.env.ERP_DATA_DIR!, 'erp-test-data-monthend-'));
  return { username: 'fin.head', name: 'Fay Head', role: 'Manager', dept: 'Finance', today: '2031-06-16' };
});
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => { const authenticate = async () => ({ username: who.username, user: { ...who } }); return { authenticate, authenticateCsrf: authenticate }; });
vi.mock('@/lib/department-kpis', async load => ({ ...await load<object>(), dubaiDate: () => who.today }));
vi.mock('@/lib/user-auth', async load => ({ ...await load<object>(), listResolvedUsernames: async () => ['fin.head'], resolveSystemUser: async (username: string) => ({ username, name: 'Fay Head', role: 'Manager', dept: 'Finance', status: 'Active' }) }));

import { GET, POST } from '@/app/api/finance/periods/route';
import { GET as readRepeats, POST as saveRepeat } from '@/app/api/finance/repeating/route';
import { getDb, queryAll, upsert } from '@/lib/db';
import { closeSteps, monthToClose } from '@/lib/finance-close';
import { makeRepeatingDrafts } from '@/lib/repeating-journals';

/* Every record here is invented, in the year 2031. */
let db: Database;
const drafts = () => queryAll(db, 'journal_entries').filter(row => String(row.id).startsWith('JE-REP-'));
const view = async () => (await GET(new NextRequest('http://localhost/api/finance/periods?view=close'))).json();
const change = (body: object) => POST(new NextRequest('http://localhost/api/finance/periods', { method: 'POST', body: JSON.stringify(body) }));
const repeat = (body: object) => saveRepeat(new NextRequest('http://localhost/api/finance/repeating', { method: 'POST', body: JSON.stringify(body) }));
const RENT = { action: 'save', operationId: 'op-rent', name: 'Office rent', description: 'Rent of the office', day: 10, startMonth: '2031-06', lines: [{ accountId: 'L1', debit: 500, credit: 0 }, { accountId: 'L2', debit: 0, credit: 500 }] };

beforeEach(async () => {
  db = await getDb();
  Object.assign(who, { username: 'fin.head', name: 'Fay Head', role: 'Manager', dept: 'Finance', today: '2031-06-16' });
  for (const table of ['fiscal_periods', 'finance_close_checklist', 'journal_entries', 'finance_repeating_journals', 'statement_lines', 'depreciation_runs', 'supplier_invoices', 'customer_invoices', 'ledgers', 'admin_audit_logs']) db.run(`DELETE FROM ${table}`);
  for (const [id, code, type] of [['L1', '5100', 'Expense'], ['L2', '1010', 'Asset']]) upsert(db, 'ledgers', { id, code, name: `Account ${code}`, type, isActive: 1 });
});

describe('the month to close', () => {
  const june = (status: string) => ({ id: 'P', name: 'x', periodType: 'Month', startDate: '2031-06-01', endDate: '2031-06-30', status });
  it('is this month, and last month until it is closed or its day has passed', () => {
    expect(monthToClose('2031-07-04', [])).toMatchObject({ month: '2031-06', first: '2031-06-01', last: '2031-06-30', due: '2031-07-05' });
    expect(monthToClose('2031-07-06', []).month).toBe('2031-07');
    expect(monthToClose('2031-07-20', [june('Open')]).month).toBe('2031-06');
    expect(monthToClose('2031-07-02', [june('Closed')]).month).toBe('2031-07');
    expect(monthToClose('2032-01-03', [])).toMatchObject({ month: '2031-12', due: '2032-01-05' });
  });
  it('counts a tick as done only while nothing is open under it', () => {
    const checks = [{ task: 'bank', checkedBy: 'Fay' }, { task: 'vat', checkedBy: 'Fay' }];
    const steps = closeSteps(checks, { bank: 6, supplierInvoices: 0, customerInvoices: 0, depreciationDrafts: 0, depreciationPosted: 0, journalDrafts: 3, repeatingDrafts: 2, vat: 0 });
    expect(steps.filter(step => step.done).map(step => step.id)).toEqual(['vat']);
    expect(steps.find(step => step.id === 'bank')).toMatchObject({ done: false, open: 6 });
    expect(steps.find(step => step.id === 'journals')).toMatchObject({ done: false, open: 3 });
  });
});

describe('the month-end panel', () => {
  it('starts the month with the first tick, once, and closes it when all five are done', async () => {
    expect(await view()).toMatchObject({ month: '2031-06', due: '2031-07-05', status: '', canClose: true, checklist: [] });
    for (const task of ['bank', 'invoices', 'assets', 'journals']) expect((await change({ action: 'check', month: '2031-06', task, checked: true })).status).toBe(200);
    expect(queryAll(db, 'fiscal_periods')).toHaveLength(1);
    const now = await view();
    expect(now.checklist).toHaveLength(4);
    expect(now.checklist[0].checkedBy).toBe('Fay Head');
    expect((await change({ action: 'close', periodId: now.periodId })).status).toBe(409);
    await change({ action: 'check', month: '2031-06', task: 'vat', checked: true });
    expect((await change({ action: 'close', periodId: now.periodId })).status).toBe(200);
    expect(await view()).toMatchObject({ month: '2031-06', status: 'Closed', locked: { name: 'June 2031', closedBy: 'Fay Head' } });
    expect(queryAll(db, 'admin_audit_logs').filter(row => /period/i.test(String(row.action)))).toHaveLength(6);
  });
  it('refuses a wrong month and an account that is not the Finance manager', async () => {
    expect((await change({ action: 'check', month: '2031-13', task: 'vat', checked: true })).status).toBe(400);
    who.role = 'Employee';
    expect((await change({ action: 'check', month: '2031-06', task: 'vat', checked: true })).status).toBe(403);
    expect(await view()).toMatchObject({ canClose: false });
  });
});

describe('repeating journals', () => {
  it('makes one draft a month, never posts it, and does not bring back one that was removed', async () => {
    const made = await repeat(RENT);
    expect(made.status).toBe(201);
    expect(await made.json()).toMatchObject({ drafts: 1 });
    expect(drafts()).toMatchObject([{ status: 'Draft', date: '2031-06-10', totalDebit: 500, totalCredit: 500, createdBy: 'fin.head' }]);
    expect(makeRepeatingDrafts(db, '2031-06-30')).toBe(0);
    db.run("DELETE FROM journal_entries");
    expect(makeRepeatingDrafts(db, '2031-06-30')).toBe(0);
    expect(makeRepeatingDrafts(db, '2031-07-09')).toBe(0);
    expect(makeRepeatingDrafts(db, '2031-08-10')).toBe(2);
    expect(drafts().map(row => row.date).sort()).toEqual(['2031-07-10', '2031-08-10']);
    expect(drafts().every(row => row.status === 'Draft' && !row.postedBy)).toBe(true);
  });
  it('uses the last day of a short month, stops after its last month and when a person stops it', async () => {
    await repeat({ ...RENT, day: 31, endMonth: '2031-07' });
    expect(makeRepeatingDrafts(db, '2031-12-31')).toBe(2);
    expect(drafts().map(row => row.date).sort()).toEqual(['2031-06-30', '2031-07-31']);
    await repeat({ ...RENT, operationId: 'op-2', name: 'Phone' });
    const id = String(queryAll(db, 'finance_repeating_journals').find(row => row.name === 'Phone')!.id);
    expect((await repeat({ action: 'stop', id })).status).toBe(200);
    expect(makeRepeatingDrafts(db, '2031-12-31')).toBe(0);
    expect((await repeat({ action: 'stop', id })).status).toBe(409);
    // Started again months later: only the month of that day, not the ones in between.
    who.today = '2031-12-20';
    expect(await (await repeat({ ...RENT, id, name: 'Phone', operationId: 'op-4' })).json()).toMatchObject({ drafts: 1 });
  });
  it('makes nothing in a closed month', async () => {
    upsert(db, 'fiscal_periods', { id: 'P', name: 'July 2031', periodType: 'Month', startDate: '2031-07-01', endDate: '2031-07-31', status: 'Closed' });
    await repeat(RENT);
    expect(makeRepeatingDrafts(db, '2031-08-20')).toBe(1);
    expect(drafts().map(row => row.date).sort()).toEqual(['2031-06-10', '2031-08-10']);
  });
  it('makes the draft of the month before that month can be closed', async () => {
    await repeat({ ...RENT, day: 28 });
    expect(drafts()).toHaveLength(0);
    for (const task of ['bank', 'invoices', 'assets', 'journals', 'vat']) await change({ action: 'check', month: '2031-06', task, checked: true });
    expect((await change({ action: 'close', periodId: (await view()).periodId })).status).toBe(409);
    expect(drafts()).toHaveLength(1);
    expect((await view()).evidence).toMatchObject({ journalDrafts: 1, repeatingDrafts: 1 });
  });
  it('is saved once for one press, changed by its id, and refused when it does not balance', async () => {
    await repeat(RENT); await repeat(RENT);
    expect(queryAll(db, 'finance_repeating_journals')).toHaveLength(1);
    const { list } = await (await readRepeats(new NextRequest('http://localhost/api/finance/repeating'))).json();
    expect(list).toMatchObject([{ name: 'Office rent', status: 'Active', next: '2031-07-10', total: 500 }]);
    expect((await repeat({ ...RENT, id: list[0].id, operationId: 'op-3', day: 20 })).status).toBe(200);
    expect(queryAll(db, 'finance_repeating_journals')[0]).toMatchObject({ dayOfMonth: 20, lastMonth: '2031-06' });
    const bad = async (more: object) => (await repeat({ ...RENT, operationId: 'op-x', ...more })).status;
    expect(await bad({ lines: [{ accountId: 'L1', debit: 5, credit: 0 }, { accountId: 'L2', debit: 0, credit: 4 }] })).toBe(400);
    expect(await bad({ lines: [{ accountId: 'NO', debit: 5, credit: 0 }, { accountId: 'L2', debit: 0, credit: 5 }] })).toBe(400);
    expect(await bad({ day: 0 })).toBe(400);
    expect(await bad({ startMonth: '2031-05' })).toBe(400);
    expect(await bad({ name: ' ' })).toBe(400);
    who.dept = 'IT'; who.role = 'Employee';
    expect(await bad({})).toBe(403);
  });
});
