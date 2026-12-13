import {beforeEach, describe, expect, it, vi} from 'vitest';
import initSqlJs, {type Database} from 'sql.js';
import {NextRequest} from 'next/server';
import {POST} from '@/app/api/finance/workflow/route';
import {writeWorkflow} from '@/lib/finance-workflow-storage';

const state = vi.hoisted(() => ({
  db: null as Database | null,
  username: 'asma',
  name: 'Asma',
  role: 'Manager',
  dept: 'Finance',
}));

vi.mock('@/lib/db', async load => ({
  ...await load<typeof import('@/lib/db')>(),
  getDb: async () => state.db,
  saveDb: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({
  authenticate: async () => ({
    username: state.username,
    user: {username: state.username, name: state.name, role: state.role, dept: state.dept},
  }),
  authenticateCsrf: async () => ({
    username: state.username,
    user: {username: state.username, name: state.name, role: state.role, dept: state.dept},
  }),
}));
vi.mock('@/app/api/sync/store', () => ({bumpDataStamp: vi.fn()}));

const url = 'http://localhost/api/finance/workflow?kind=requests';
const post = (data: Record<string, unknown>, version: number) =>
  POST(new NextRequest(url, {method: 'POST', body: JSON.stringify({data, version})}));

const seededRequest = {
  id: 'FAC-FR-2026-00001', title: 'Printer paper', estimatedAmount: 150,
  submittedBy: 'staff.one', status: 'Assigned',
};

beforeEach(async () => {
  const SQL = await initSqlJs();
  state.db = new SQL.Database();
  state.username = 'asma';
  state.name = 'Asma';
  state.role = 'Manager';
  state.dept = 'Finance';
});

const as = (username: string, name: string, role = 'Manager', dept = 'Finance') => {
  state.username = username;
  state.name = name;
  state.role = role;
  state.dept = dept;
};

const denial = async (result: Promise<Response>, pattern: RegExp) => {
  const res = await result;
  expect([403, 409]).toContain(res.status);
  expect(((await res.json()) as {error?: string}).error).toMatch(pattern);
};

describe('Finance workflow segregation of duties', () => {
  it('the reviewer cannot also give the manager approval', async () => {
    await writeWorkflow('requests', {...seededRequest, status: 'Pending Manager Approval', financeReviewedBy: 'asma'}, 'staff.one', 0);
    as('asma', 'Asma');
    await denial(post({...seededRequest, status: 'Approved', managerApproval: 'Approved'}, 1), /reviewer cannot also/);
  });

  it('the requester cannot approve their own request', async () => {
    await writeWorkflow('requests', {...seededRequest, submittedBy: 'asma', status: 'Pending Manager Approval', financeReviewedBy: 'h.alkendi'}, 'asma', 0);
    as('asma', 'Asma Ali Al Kaabi');
    await denial(post({...seededRequest, submittedBy: 'asma', status: 'Approved', managerApproval: 'Approved'}, 1), /approve their own/);
  });

  it('a different Finance manager completes the approval', async () => {
    await writeWorkflow('requests', {...seededRequest, status: 'Pending Manager Approval', financeReviewedBy: 'asma'}, 'staff.one', 0);
    as('h.alkendi', 'Halima Al-Kindi');
    const result = await post({...seededRequest, status: 'Approved', managerApproval: 'Approved'}, 1);
    expect(result.status).toBe(200);
    const saved = (await result.json()) as {managerApprovedBy?: string};
    expect(saved.managerApprovedBy).toBe('h.alkendi');
  });

  it('the reviewer cannot record the payment', async () => {
    await writeWorkflow('requests', {...seededRequest, status: 'Payment Processing', financeReviewedBy: 'asma', managerApprovedBy: 'h.alkendi'}, 'staff.one', 0);
    as('asma', 'Asma');
    await denial(post({...seededRequest, status: 'Payment Completed', paymentRef: 'TT-9'}, 1), /reviewer cannot also record/);
  });

  it('the approving manager cannot be the one paying', async () => {
    await writeWorkflow('requests', {...seededRequest, status: 'Payment Processing', financeReviewedBy: 'asma', managerApprovedBy: 'h.alkendi'}, 'staff.one', 0);
    as('h.alkendi', 'Halima');
    await denial(post({...seededRequest, status: 'Payment Completed', paymentRef: 'TT-9'}, 1), /must not be the one paying/);
  });

  it('a distinct payment officer passes the review-and-approve chain', async () => {
    await writeWorkflow('requests', {...seededRequest, status: 'Payment Processing', financeReviewedBy: 'asma', managerApprovedBy: 'h.alkendi'}, 'staff.one', 0);
    as('finance.staff', 'Finance Staff', 'Employee', 'Finance');
    const result = await post({...seededRequest, status: 'Payment Completed', paymentRef: 'TT-9', financeReviewedBy: 'asma', managerApprovedBy: 'h.alkendi'}, 1);
    // SoD passes; the request then fails later on the missing linked bill.
    expect(((await result.json()) as {error?: string}).error).toMatch(/supplier bill/);
  });

  it('the reviewer cannot take over the review of an already approved round', async () => {
    await writeWorkflow('requests', {...seededRequest, status: 'Returned by Manager', managerApprovedBy: 'h.alkendi'}, 'staff.one', 0);
    // Returned to Finance → Assigned by Finance
    as('asma', 'Asma');
    const assigned = await post({...seededRequest, status: 'Assigned'}, 1);
    expect(assigned.status).toBe(200);
    // Approver tries to sit in the reviewer seat of the same request.
    as('h.alkendi', 'Halima');
    await denial(post({...seededRequest, id: 'FAC-FR-2026-00001', version: 2, status: 'Under Finance Review'}, 2), /must not review/);
  });
});
