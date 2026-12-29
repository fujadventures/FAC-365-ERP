import { randomUUID } from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Database } from 'sql.js';
import { NextRequest } from 'next/server';

vi.hoisted(() => {
  const { mkdtempSync } = process.getBuiltinModule('node:fs');
  process.env.ERP_DATA_DIR = mkdtempSync(process.getBuiltinModule('node:path').join(process.env.ERP_DATA_DIR!, 'erp-test-data-buy-'));
});
/* Every name here is invented. */
const PEOPLE = vi.hoisted((): Record<string, { role: string; dept: string }> => ({ asker: { role: 'Employee', dept: 'Services' }, 'dept.head': { role: 'Manager', dept: 'Services' }, 'fin.one': { role: 'Employee', dept: 'Finance' }, 'fin.two': { role: 'Employee', dept: 'Finance' }, 'fin.head': { role: 'Manager', dept: 'Finance' }, stranger: { role: 'Employee', dept: 'Training' } }));
const state = vi.hoisted(() => ({ who: 'asker', bell: [] as { user: string; message: string }[] }));
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({ username: state.who, user: { username: state.who, name: state.who, ...PEOPLE[state.who] } });
  return { authenticate, authenticateCsrf: authenticate };
});
vi.mock('@/app/api/sync/store', () => ({ bumpDataStamp: vi.fn() }));
vi.mock('@/lib/user-auth', () => ({ listResolvedUsernames: async () => Object.keys(PEOPLE), resolveSystemUser: async (username: string) => ({ username, name: username, status: 'Active', ...PEOPLE[username] }) }));
vi.mock('@/lib/notification-store', () => ({ addNotification: async (item: { user: string; message: string }) => { state.bell.push(item); } }));

import { GET, POST } from '@/app/api/finance/purchasing/route';
import { POST as workflow } from '@/app/api/finance/workflow/route';
import { inboxFor } from '@/lib/approval-inbox';
import { lposOutside } from '@/lib/org-records';
import { lpoBlocked } from '@/lib/lpo-document';
import { getDb, queryAll, queryById, upsert } from '@/lib/db';
import { budgetCodec } from '@/lib/finance-datasets';
import { compareQuotes, quotesMissing, splitWith, stageOf, type Purchase } from '@/lib/purchasing-rules';
import type { FinanceBudget } from '@/types';

type Body = Record<string, unknown>;
let db: Database;
const url = 'http://localhost/api/finance/purchasing';
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
const later = new Date(Date.parse(today) + 10 * 86400000).toISOString().slice(0, 10);
const as = (who: string) => { state.who = who; };
const send = async (body: Body) => { const r = await POST(new NextRequest(url, { method: 'POST', body: JSON.stringify({ operationId: randomUUID(), ...body }) })); return { status: r.status, body: await r.json() }; };
const all = async (): Promise<Purchase[]> => (await (await GET(new NextRequest(url))).json()).rows;
const rowOf = async (key: string) => (await all()).find(r => r.key === key)!;
const step = async (who: string, key: string, action: string, more: Body = {}) => { as(who); const row = await rowOf(key); return send({ action, key, version: row?.version, ...more }); };
const ok = async (work: Promise<{ status: number; body: Body }>) => { const r = await work; expect(r).toMatchObject({ status: 200 }); return r.body; };
const files = () => queryAll(db, 'finance_files').length;

async function newRequest() { as('asker'); return String((await ok(send({ action: 'create', way: 'request', type: 'Purchase', title: 'Ten tents', amount: 4000, priority: 'Medium' }))).key); }
async function orderedRequisition() {
  as('asker');
  const key = String((await ok(send({ action: 'create', way: 'requisition', title: 'Camp', priority: 'High', items: JSON.stringify([{ name: 'Tent', qty: 6, unitPrice: 100 }, { name: 'Lamp', qty: 4, unitPrice: 50 }]) }))).key);
  for (const [vendor, price] of [['Test Supplier', 830], ['Other', 900], ['Third', 990]] as const) await ok(step('asker', key, 'quote', { vendor, price }));
  await ok(step('asker', key, 'quote', { do: 'choose', quoteId: (await rowOf(key)).quotes[0].id }));
  await ok(step('asker', key, 'send'));
  await ok(step('dept.head', key, 'approve'));
  await ok(step('fin.one', key, 'lpo', { supplier: 'Test Supplier', deliveryDate: later }));
  return key;
}

beforeAll(async () => { db = await getDb(); });
beforeEach(() => {
  state.bell = [];
  db.run('CREATE TABLE IF NOT EXISTS finance_workflow_records (id TEXT PRIMARY KEY, kind TEXT NOT NULL, owner TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, data TEXT NOT NULL, updatedAt TEXT NOT NULL)');
  for (const table of ['finance_workflow_records', 'purchase_requests', 'finance_purchase_postings', 'finance_budgets', 'lpos', 'suppliers', 'finance_files', 'admin_audit_logs', 'project_finance_lpos', 'event_finance_lpos', 'asset_records']) db.run(`DELETE FROM ${table}`);
  db.run("INSERT INTO suppliers (id, code, name) VALUES ('SUP', 'S1', 'Test Supplier')");
  upsert(db, 'finance_budgets', budgetCodec.toRow({ id: 'B1', fiscalYear: Number(today.slice(0, 4)), fiscalMonth: Number(today.slice(5, 7)), department: 'Services', status: 'Active', totalAllocated: 50000, usedAmount: 0, pendingAmount: 0, remainingAmount: 50000 } as FinanceBudget));
});

describe('Purchasing rules', () => {
  it('puts the three registers on the same stages', () => {
    expect([stageOf('request', 'Assigned'), stageOf('requisition', 'Finance Review'), stageOf('purchase', 'Approved')]).toEqual(['With Finance', 'Ready to order', 'Ready to order']);
    expect(stageOf('request', 'Approved', { type: 'petty-cash' })).toBe('Bill and payment');
    expect(stageOf('request', 'LPO Created', { allArrived: true })).toBe('Arrived');
  });
  it('compares quotations and asks for three, or a reason', () => {
    const list = compareQuotes([{ id: 'a', price: 120, deliveryDays: 2 }, { id: 'b', price: 100, deliveryDays: 9 }]);
    expect(list.map(q => [q.id, q.cheapest, q.quickest, q.more])).toEqual([['b', true, false, 0], ['a', false, true, 20]]);
    expect(quotesMissing([{ selected: true }], '')).toMatch(/3 quotations/);
    expect(quotesMissing([{ selected: true }], 'Only one agent in the UAE')).toBe('');
  });
  it('sees one purchase in parts, and only with a limit', () => {
    const part = (key: string, amount: number, date = '2026-12-01', supplier = 'Acme') => ({ key, amount, date, supplier, dept: 'IT', title: key });
    const rows = [part('a', 3000), part('b', 3000, '2026-12-20'), part('c', 3000, '2026-08-01'), part('d', 3000, '2026-12-02', 'Else')];
    expect(splitWith(rows[0], rows, 5000).map(r => r.key)).toEqual(['b']);
    expect(splitWith(rows[0], rows, 0)).toEqual([]);
  });
});

describe('A Finance request', () => {
  it('starts at Assigned, takes its budget at the review, and gets an LPO', async () => {
    const key = await newRequest();
    expect((await rowOf(key))).toMatchObject({ status: 'Assigned', budget: '', dept: 'Services' });
    expect(state.bell.map(b => b.user).sort()).toEqual(['fin.head', 'fin.one', 'fin.two']);
    await ok(step('fin.one', key, 'review'));
    expect((await step('fin.one', key, 'forward')).body.error).toMatch(/budget/);
    await ok(step('fin.one', key, 'forward', { budgetId: 'B1' }));
    expect((await rowOf(key)).budget).toContain('Services');
    expect((await step('asker', key, 'approve')).status).toBe(409);
    await ok(step('fin.head', key, 'approve'));
    expect((await step('fin.one', key, 'lpo', { supplier: 'Nobody', deliveryDate: later })).body.error).toMatch(/Register Nobody/);
    await ok(step('fin.one', key, 'lpo', { supplier: 'Test Supplier', deliveryDate: later }));
    expect(await rowOf(key)).toMatchObject({ stage: 'Ordered', supplier: 'Test Supplier', lpo: { total: 4000, deliveryDate: later, signed: false } });
  });
  it('gives the refusal back, and changes nothing', async () => {
    const key = await newRequest(), before = await rowOf(key);
    as('fin.one');
    expect((await send({ action: 'review', key, version: 99 })).status).toBe(409);
    expect((await step('fin.one', key, 'reject', { reason: 'No' })).status).toBe(409);
    expect((await rowOf(key)).version).toBe(before.version);
    as('stranger');
    expect(await all()).toEqual([]);
    expect((await send({ action: 'comment', key, text: 'hello' })).status).toBe(404);
  });
  it('does a repeated command once', async () => {
    as('asker');
    const body = { operationId: randomUUID(), action: 'create', way: 'request', type: 'Purchase', title: 'Rope', amount: 50 };
    await ok(send(body)); await ok(send(body));
    expect(await all()).toHaveLength(1);
    expect(queryAll(db, 'admin_audit_logs').filter(row => String(row.details).includes(body.operationId))).toHaveLength(1);
  });
});

describe('Hold and cancel', () => {
  it('keeps the stage on hold and refuses every step until it is released, also from the older screen', async () => {
    const key = await newRequest();
    await ok(step('fin.one', key, 'hold', { reason: 'Wait for the price' }));
    expect(await rowOf(key)).toMatchObject({ status: 'Assigned', stage: 'With Finance', hold: { reason: 'Wait for the price' } });
    expect((await step('fin.one', key, 'review')).status).toBe(409);
    const stored = JSON.parse(String(queryAll(db, 'finance_workflow_records')[0].data));
    const old = await workflow(new NextRequest('http://localhost/api/finance/workflow?kind=requests', { method: 'POST', body: JSON.stringify({ data: { ...stored, hold: null, status: 'Under Finance Review' }, version: stored._version }) }));
    expect(old.status).toBe(409);
    await ok(step('fin.one', key, 'release'));
    await ok(step('fin.one', key, 'review'));
  });
  it('cancels the LPO with the purchase, for the Finance manager only', async () => {
    const key = await orderedRequisition(), lpo = (await rowOf(key)).lpo!;
    expect((await step('fin.one', key, 'cancel', { reason: 'Not needed' })).status).toBe(409);
    db.run("INSERT INTO project_finance_lpos (lpoKey, projectId) VALUES (?, 'P1')", [lpo.number.toLowerCase()]);
    expect((await step('fin.head', key, 'cancel', { reason: 'Not needed' })).body.error).toMatch(/linked/);
    db.run('DELETE FROM project_finance_lpos');
    await ok(step('fin.head', key, 'cancel', { reason: 'Not needed' }));
    expect((await rowOf(key))).toMatchObject({ stage: 'Cancelled', lpo: { status: 'Cancelled' }, can: ['comment'] });
    expect(await lpoBlocked(lpo.id, false)).toMatch(/cancelled/);
  });
});

describe('Deliveries', () => {
  it('counts part deliveries of a requisition and closes it with the last one', async () => {
    const key = await orderedRequisition();
    expect(await rowOf(key)).toMatchObject({ ordered: 10, arrived: 0, lpo: { total: 830 } });
    await ok(step('fin.one', key, 'receive', { quantity: 7, date: today, note: 'DN-1' }));
    expect(await rowOf(key)).toMatchObject({ status: 'LPO Generated', arrived: 7 });
    expect((await step('fin.one', key, 'receive', { quantity: 4, date: today })).body.error).toMatch(/Only 3/);
    expect((await rowOf(key)).can).not.toContain('cancel');
    await ok(step('fin.one', key, 'receive', { quantity: 3, date: today, note: 'DN-2' }));
    expect(await rowOf(key)).toMatchObject({ status: 'Goods Received', stage: 'Arrived', arrived: 10 });
    expect(queryById(db, 'lpos', (await rowOf(key)).lpo!.id)?.status).toBe('Received');
  });
});

describe('A department purchase', () => {
  it('is approved by its manager, ordered with an LPO, and received in parts', async () => {
    as('asker');
    const key = String((await ok(send({ action: 'create', way: 'purchase', title: 'Radio', quantity: 4, price: 250 }))).key);
    expect(state.bell.map(b => b.user)).toContain('dept.head');
    const waiting = (await inboxFor({ username: 'dept.head', name: 'dept.head', ...PEOPLE['dept.head'] } as never)).find(item => item.kind === 'Purchase request');
    expect(waiting?.decide).toMatchObject({ url: '/api/finance/purchasing', approve: { action: 'approve' } });
    as('dept.head');
    await ok(send(waiting!.decide!.approve));
    await ok(step('fin.one', key, 'quote', { vendor: 'Test Supplier', price: 1100 }));
    await ok(step('fin.one', key, 'quote', { do: 'choose', quoteId: (await rowOf(key)).quotes[0].id }));
    expect((await step('fin.head', key, 'lpo', { deliveryDate: later })).body.error).toMatch(/Only AED 1,050/);
    await ok(step('fin.one', key, 'quote', { do: 'remove', quoteId: (await rowOf(key)).quotes[0].id }));
    await ok(step('fin.head', key, 'lpo', { supplier: 'Test Supplier', deliveryDate: later }));
    expect(await rowOf(key)).toMatchObject({ status: 'Ordered', lpo: { total: 1050 } });
    // The budget line holds the money already: the LPO must not count it a second time.
    expect(lposOutside(db, today.slice(0, 4)).size).toBe(0);
    expect(budgetCodec.fromRow(queryById(db, 'finance_budgets', 'B1')!).pendingAmount).toBe(1000);
    await ok(step('fin.head', key, 'receive', { quantity: 1, date: today }));
    expect(await rowOf(key)).toMatchObject({ status: 'Ordered', arrived: 1 });
    await ok(step('fin.head', key, 'receive', { quantity: 0, date: today, last: 'Yes' }));
    expect(await rowOf(key)).toMatchObject({ status: 'Received', stage: 'Arrived', arrived: 1 });
    expect(files()).toBe(0);
  });
});
