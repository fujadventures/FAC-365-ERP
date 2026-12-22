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
  getDb: async () => ({ exec: () => [] }),
  queryAll: (_db: unknown, table: string) => mock.data[table] || [],
  queryById: (_db: unknown, table: string, id: string) => (mock.data[table] || []).find(r => String(r.id) === id) || null,
  upsert: () => true,
  saveDb: () => {},
  remove: () => true,
}));

vi.mock('@/lib/settings-store', () => ({ getSettings: async () => ({}) }));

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

it('sends a project to the seat of its stage, and a change only to managers who may decide it', async () => {
  mock.data.projects = [
    { id: 'P1', name: 'Beach jetty', dept: 'Projects', status: 'Under Review', workflowStage: 'finance', pm: 'pm1', submittedBy: 'pm1', estimatedBudget: 100 },
    { id: 'P2', name: 'Draft idea', dept: 'Projects', status: 'Draft', workflowStage: 'draft', pm: 'pm1' },
  ];
  mock.data.project_change_requests = [{ id: 'C1', projectId: 'P1', title: 'Add days', status: 'Pending', requestedBy: 'pm1' }];
  const projects = async () => (await inbox()).items.filter(item => item.module === 'Projects').map(item => `${item.id}:${(item as unknown as { href: string }).href}`);

  as('h.alkendi', 'Manager', 'Finance', 'Halima Al-Kindi');
  expect(await projects()).toEqual(['P1:/projects/budget']);
  as('halima', 'Manager', 'HR', 'Halima Khameis Al-Kaabi');
  expect(await projects()).toEqual([]);
  as('projmgr', 'Manager', 'Projects', 'Project Manager');
  expect(await projects()).toEqual(['C1:/projects/approvals']);
  as('pm2', 'Employee', 'Projects', 'Second PM');
  expect(await projects()).toEqual([]);
});

it('shows a campaign to the seat of its stage only', async () => {
  mock.data.campaigns = [
    { id: 'MC1', name: 'Winter offers', status: 'Pending Approval', plannedBudget: 20000, createdBy: 'reem' },
    { id: 'MC2', name: 'Summer fair', status: 'Pending Approval', stage: 'Finance', plannedBudget: 90000, createdBy: 'reem' },
  ];
  const campaigns = async () => (await inbox()).items.filter(item => item.kind === 'Campaign').map(item => item.id);
  as('ramy', 'Manager', 'Marketing', 'Ramy Osama Mohammed');
  expect(await campaigns()).toEqual(['MC1']);
  as('h.alkendi', 'Manager', 'Finance', 'Halima Al-Kindi');
  expect(await campaigns()).toEqual(['MC2']);
  as('halima', 'Manager', 'HR', 'Halima Khameis Al-Kaabi');
  expect(await campaigns()).toEqual([]);
});
