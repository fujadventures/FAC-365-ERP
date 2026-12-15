import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

/*
 * The approval inbox must show a decision only to the account that the owning
 * module would actually accept it from, and never another department's work.
 */

const mock = vi.hoisted(() => ({
  actor: { username: 'ramy', role: 'Manager', dept: 'Marketing', name: 'Ramy Osama Mohammed' },
  data: {} as Record<string, Record<string, unknown>[]>,
}));

vi.mock('@/lib/auth', () => ({
  authenticate: async () => ({ user: mock.actor, username: mock.actor.username }),
  authenticateCsrf: async () => ({ user: mock.actor, username: mock.actor.username }),
}));
vi.mock('@/lib/db', () => ({
  getDb: async () => ({}),
  queryAll: (_db: unknown, table: string) => mock.data[table] || [],
  queryById: (_db: unknown, table: string, id: string) => (mock.data[table] || []).find(r => String(r.id) === id) || null,
  upsert: () => true,
  saveDb: () => {},
  remove: () => true,
}));

import { GET } from '@/app/api/approvals/inbox/route';

const as = (username: string, role: string, dept: string, name: string) =>
  Object.assign(mock.actor, { username, role, dept, name });

async function inbox() {
  const res = await GET(new NextRequest('http://localhost/api/approvals/inbox') as never);
  expect(res.status).toBe(200);
  return res.json() as Promise<{ items: { module: string; kind: string; id: string; preparedByMe: boolean; status: string }[]; total: number; waitingOnMe: number }>;
}

beforeEach(() => {
  mock.data = {
    events: [
      { id: 'EV1', title: 'Adventure Connect Expo', status: 'Submitted for Approval', approvalStatus: 'Pending Review', approvalStage: 'Marketing Review', budget: 120000, eventManager: 'Ramy Osama Mohammed', createdBy: 'Ramy Osama Mohammed' },
      { id: 'EV2', title: 'Already approved', status: 'Planning', approvalStatus: 'Approved', approvalStage: 'Approved' },
    ],
    event_requests: [{ id: 'ER1', title: 'Need a venue day', status: 'Submitted', estimatedBudget: 5000, requestedBy: 'someone' }],
    event_finance_allocations: [{ eventId: 'EV1', amount: 12000000, status: 'Pending', reviewedBy: 'h.alkendi', reviewDate: '2026-11-13' }],
    event_finance_advances: [
      { id: 'AD1', eventId: 'EV1', requester: 'a.alkeilani', purpose: 'Field crew transport', amount: 600000, status: 'Requested' },
      { id: 'AD2', eventId: 'EV1', requester: 'a.alkeilani', purpose: 'Verified one', amount: 200000, status: 'Verified' },
    ],
    event_finance_bills: [{ id: 'B1', advanceId: 'AD1', description: 'Transport invoices', amount: 400000, status: 'Submitted', uploadedBy: 'a.alkeilani' }],
    purchase_requests: [{ id: 'PR1', item: 'Stage hire', estCost: 30000, status: 'Pending Manager Approval', dept: 'Events', requester: 'a.alkeilani' }],
    leave_requests: [{ id: 'LV1', empName: 'Omar Zain', type: 'Annual Leave', status: 'Pending', appliedDate: '2026-11-01' }],
    hr_service_requests: [],
    project_change_requests: [],
    work_reports: [],
  };
});

it('shows the event only to the Marketing seat', async () => {
  as('ramy', 'Manager', 'Marketing', 'Ramy Osama Mohammed');
  const marketing = await inbox();
  expect(marketing.items.filter(item => item.kind === 'Event approval').map(item => item.id)).toEqual(['EV1']);

  as('halima', 'Manager', 'HR', 'Halima Khameis Al-Kaabi');
  const hr = await inbox();
  expect(hr.items.filter(item => item.kind === 'Event approval')).toEqual([]);
});

it('routes each money step to the seat that decides it', async () => {
  as('h.alkendi', 'Manager', 'Finance', 'Halima Al-Kindi');
  const finance = await inbox();
  const kinds = finance.items.map(item => `${item.kind}:${item.status}`);
  expect(kinds).toContain('Cash advance:Awaiting Finance verification');
  expect(kinds).not.toContain('Cash advance:Awaiting General Manager approval');
  expect(kinds).toContain('Invoice verification:Invoice awaiting verification');

  as('omar.zain', 'Manager', 'Management', 'Amar Zain Al-Din');
  const gm = await inbox();
  const gmKinds = gm.items.map(item => `${item.kind}:${item.status}`);
  expect(gmKinds).toContain('Budget release:Awaiting release');
  expect(gmKinds).toContain('Cash advance:Awaiting General Manager approval');
});

it('marks a record the viewer prepared themselves, because the module will refuse them', async () => {
  as('ramy', 'Manager', 'Marketing', 'Ramy Osama Mohammed');
  const result = await inbox();
  const own = result.items.find(item => item.id === 'EV1');
  expect(own?.preparedByMe).toBe(true);
  expect(result.waitingOnMe).toBeLessThan(result.total);
});

it('gives an ordinary officer nothing to approve', async () => {
  as('arshed', 'Employee', 'IT', 'Mohammed Arshed');
  const result = await inbox();
  expect(result.items).toEqual([]);
  expect(result.total).toBe(0);
});

describe('Finance sources', () => {
  const finance = () => {
    mock.data.finance_budgets = [
      { id: 'BGT1', dept: 'Marketing', fiscalYear: '2026', allocated: 80000, status: 'Draft', data: JSON.stringify({ createdBy: 'asma' }) },
      { id: 'BGT2', dept: 'Events', fiscalYear: '2026', allocated: 50000, status: 'Active', data: '{}' },
    ];
    mock.data.finance_workflow_records = [
      { id: 'requests:FR-1', kind: 'requests', data: JSON.stringify({ id: 'FR-1', title: 'Rope order', status: 'Pending Manager Approval', submittedBy: 'arshed', estimatedAmount: 900 }) },
      { id: 'requests:FR-2', kind: 'requests', data: JSON.stringify({ id: 'FR-2', title: 'Assigned elsewhere', status: 'Under Finance Review', assignedTo: 'asma', submittedBy: 'arshed' }) },
      { id: 'requests:FR-3', kind: 'requests', data: JSON.stringify({ id: 'FR-3', title: 'New one', status: 'Submitted', submittedBy: 'arshed' }) },
      { id: 'procurement:PR-1', kind: 'procurement', data: JSON.stringify({ id: 'PR-1', status: 'Manager Approval', mgrApproval: 'Pending', dept: 'IT', requester: 'arshed', items: [{ name: 'Laptops' }], totalEstimated: 12000 }) },
      { id: 'procurement:PR-2', kind: 'procurement', data: JSON.stringify({ id: 'PR-2', status: 'Finance Review', finApproval: 'Pending', dept: 'IT', requester: 'arshed', items: [{ name: 'Switches' }] }) },
    ];
    mock.data.suppliers = [{ id: 'S1', name: 'Emirates Outdoor Supply' }];
    mock.data.supplier_invoices = [{ id: 'SI1', invoiceNo: 'PINV-1', supplierId: 'S1', totalAmount: 4200, status: 'Submitted', createdBy: 'h.alkendi' }];
    mock.data.supplier_payments = [
      { id: 'SP1', paymentNo: 'PAY-1', supplierId: 'S1', amount: 4200, status: 'Unallocated', createdBy: 'asma', approvedBy: '' },
      { id: 'SP2', paymentNo: 'PAY-2', supplierId: 'S1', amount: 100, status: 'Pending Allocation', createdBy: 'asma', approvedBy: 'h.alkendi' },
    ];
    mock.data.finance_petty_cash = [{ id: 'PC1', type: 'expense', amount: 80, description: 'Rope bag', date: '2026-12-15', status: 'Pending Approval', data: JSON.stringify({ status: 'Pending Approval', submittedBy: 'clerk' }) }];
    mock.data.projects = [{ id: 'P1', name: 'Wadi trail', workflowStage: 'Finance Review' }, { id: 'P2', name: 'Camp upgrade' }];
    mock.data.project_finance_allocations = [{ projectId: 'P2', amount: 1500000, status: 'Verified', settlementStatus: '' }];
    mock.data.vat_workpapers = [{ id: 'V1', data: JSON.stringify({ id: 'V1', periodStart: '2026-10-01', periodEnd: '2026-12-31', status: 'In Review', preparedBy: 'asma', updatedAt: '2026-12-15' }) }];
  };

  it('puts each Finance decision in front of the Finance manager who can take it', async () => {
    finance();
    as('h.alkendi', 'Manager', 'Finance', 'Halima Al-Kindi');
    const result = await inbox();
    const got = result.items.filter(i => i.module === 'Finance').map(i => `${i.kind}:${i.id}:${i.status}`);
    expect(got).toEqual(expect.arrayContaining([
      'Budget:BGT1:Awaiting Finance manager approval',
      'Finance request:FR-1:Awaiting manager approval',
      'Finance request:FR-3:Awaiting assignment in Finance',
      'Purchase requisition:PR-2:Awaiting Finance review',
      'Supplier bill:SI1:Awaiting approval and posting',
      'Supplier payment:SP1:Awaiting second Finance manager',
      'Petty cash expense:PC1:Awaiting Finance manager approval',
      'Project budget:P1:Budget to propose',
      'VAT return:V1:Awaiting manager approval',
    ]));
    expect(got.some(g => g.includes('BGT2') || g.includes('FR-2') || g.includes('SP2') || g.includes('PR-1') || g.includes(':P2:'))).toBe(false);
    expect(result.items.find(i => i.id === 'SI1')?.preparedByMe).toBe(true);
  });

  it('sends the department manager the requisition and the General Manager the release', async () => {
    finance();
    as('it.manager', 'Manager', 'IT', 'IT Manager');
    const it_ = (await inbox()).items.filter(i => i.module === 'Finance').map(i => i.id);
    expect(it_).toEqual(['PR-1']);

    as('omar.zain', 'Manager', 'Management', 'Amar Zain Al-Din');
    const gm = (await inbox()).items.filter(i => i.kind === 'Project budget').map(i => `${i.id}:${i.status}`);
    expect(gm).toEqual(['P2:Verified, awaiting release']);
  });

  it('keeps Finance items away from an ordinary officer', async () => {
    finance();
    as('arshed', 'Employee', 'IT', 'Mohammed Arshed');
    expect((await inbox()).items).toEqual([]);
  });
});

it('opens work reports in My Work Reports, for the stage the viewer acts on', async () => {
  mock.data.work_reports = [
    { id: 'WR1', dept: 'IT', periodKey: '2026-11', status: 'Pending Manager Approval', managerUsername: 'it.manager', submittedAt: '2026-12-01' },
    { id: 'WR2', dept: 'IT', periodKey: '2026-10', status: 'Approved', managerUsername: 'it.manager' },
  ];
  as('it.manager', 'Manager', 'IT', 'IT Manager');
  const items = (await inbox()).items.filter(i => i.module === 'Work Reports');
  expect(items.map(i => `${i.id}:${i.status}`)).toEqual(['WR1:Awaiting your approval']);
  expect((items[0] as unknown as { href: string }).href).toBe('/my-work-reports');
});
