import {beforeEach, describe, expect, it, vi} from 'vitest';
import initSqlJs, {type Database} from 'sql.js';
import {NextRequest} from 'next/server';
import {POST as approvePayment} from '@/app/api/ap/payments/[id]/approve/route';
import {POST as allocate} from '@/app/api/ap/payments/allocate/route';

const state = vi.hoisted(() => ({
  db: null as Database | null,
  username: 'asma',
  role: 'Manager',
  dept: 'Finance',
}));

vi.mock('@/lib/db', async load => ({
  ...await load<typeof import('@/lib/db')>(),
  getDb: async () => state.db,
  saveDb: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({
  authenticateCsrf: async () => ({
    username: state.username,
    user: {username: state.username, name: state.username, role: state.role, dept: state.dept},
  }),
}));
vi.mock('@/app/api/sync/store', () => ({bumpDataStamp: vi.fn()}));

const paymentId = 'pay-1';

async function newDb() {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(`CREATE TABLE supplier_payments (
    id TEXT PRIMARY KEY, paymentNo TEXT UNIQUE, supplierId TEXT, date TEXT,
    amount REAL, currency TEXT DEFAULT 'AED', paymentMethod TEXT, bankAccountId TEXT,
    reference TEXT, allocatedAmount REAL DEFAULT 0, status TEXT DEFAULT 'Unallocated',
    createdBy TEXT, createdAt TEXT, approvedBy TEXT, approvedAt TEXT);`);
  db.run(`CREATE TABLE supplier_invoices (id TEXT PRIMARY KEY, supplierId TEXT);`);
  db.run(`CREATE TABLE supplier_payment_allocations (id TEXT PRIMARY KEY, paymentId TEXT, invoiceId TEXT, amount REAL);`);
  db.run(`INSERT INTO supplier_payments (id, paymentNo, supplierId, date, amount, status, createdBy) VALUES
    ('pay-1', 'FAC-PV-2026-00001', 'sup-1', '2026-11-10', 1000, 'Unallocated', 'h.alkendi');`);
  return db;
}

const approveRequest = (id: string) =>
  new NextRequest('http://localhost/api/ap/payments/' + id + '/approve', {method: 'POST', body: '{}'});

const allocateRequest = () =>
  new NextRequest('http://localhost/api/ap/payments/allocate', {
    method: 'POST',
    body: JSON.stringify({paymentId: paymentId, invoiceId: 'inv-1', amount: 500}),
  });

beforeEach(async () => {
  state.db = await newDb();
});

describe('supplier payment two-person rule', () => {
  it('refuses approval from staff who are not Finance managers', async () => {
    state.username = 'h.alkendi';
    state.role = 'Employee';
    state.dept = 'Finance';
    const result = await approvePayment(approveRequest(paymentId), {params: Promise.resolve({id: paymentId})} as never);
    expect(result.status).toBe(403);
    const body = await result.json() as {error?: string};
    expect(body.error).toMatch(/Finance manager/);
  });

  it('refuses self-approval by the payment preparer', async () => {
    state.username = 'h.alkendi';
    state.role = 'Manager';
    state.dept = 'Finance';
    const result = await approvePayment(approveRequest(paymentId), {params: Promise.resolve({id: paymentId})} as never);
    expect(result.status).toBe(403);
    expect((await result.json() as {error?: string}).error).toMatch(/preparer cannot approve/);
  });

  it('a second Finance manager approves successfully', async () => {
    state.username = 'asma';
    state.role = 'Manager';
    state.dept = 'Finance';
    const result = await approvePayment(approveRequest(paymentId), {params: Promise.resolve({id: paymentId})} as never);
    expect(result.status).toBe(200);
    expect((await result.json() as {approvedBy?: string}).approvedBy).toBe('asma');
    const row = state.db!.exec('SELECT approvedBy, approvedAt FROM supplier_payments WHERE id=' + "'pay-1'")[0].values[0];
    expect(row[0]).toBe('asma');
    expect(String(row[1]).length).toBeGreaterThan(0);
  });

  it('blocks allocation until the payment is approved', async () => {
    state.username = 'h.alkendi';
    state.role = 'Employee';
    state.dept = 'Finance';
    const result = await allocate(allocateRequest());
    expect(result.status).toBe(409);
    expect((await result.json() as {error?: string}).error).toMatch(/approval from a second Finance manager/);
  });

  it('blocks the approving manager from executing the allocation', async () => {
    state.username = 'asma';
    state.role = 'Manager';
    state.dept = 'Finance';
    await approvePayment(approveRequest(paymentId), {params: Promise.resolve({id: paymentId})} as never);
    const result = await allocate(allocateRequest());
    expect(result.status).toBe(403);
    expect((await result.json() as {error?: string}).error).toMatch(/approving manager cannot process/);
  });

  it('lets organisation authority act as the trusted cut-through', async () => {
    state.username = 'admin';
    state.role = 'Super Admin';
    state.dept = 'Management';
    // No approval has been recorded — Super Admin may still move the money.
    const result = await allocate(allocateRequest());
    // Fails later on the missing invoice fixture, never on the approval gate.
    expect(result.status).toBe(404);
    expect((await result.json() as {error?: string}).error).toBe('Invoice not found');
  });
});

