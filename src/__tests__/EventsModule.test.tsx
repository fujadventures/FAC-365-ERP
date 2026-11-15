/*
 * Event Management module — unit tests for pure domain helpers, the sidebar
 * ↔ internal view contract, option lists and the pending-approval counter that
 * drives the sub-navigation badge. UI workflows are covered by the browser QA
 * pass described in the delivery report.
 */
import { describe, it, expect } from 'vitest';
import {
  nextRef, formatMoney, decodeRows, eventStatusColor, riskSeverityColor,
  EVENT_STATUSES, EVENT_TYPES, EVENT_CATEGORIES, EVENT_PRIORITIES,
  VENUE_TYPES, REGISTRATION_STATUSES, ATTENDEE_CATEGORIES,
  BUDGET_CATEGORIES, SPONSORSHIP_TIERS, RISK_CATEGORIES, RISK_STATUSES,
  PERMIT_STATUSES, INCIDENT_SEVERITIES, DOCUMENT_CATEGORIES,
} from '@/data/events';
import { NAV_ITEMS } from '@/data/constants';
import { VIEW_MAP, VIEWS, VIEW_GROUPS, countPendingApprovals, eventStageName } from '@/components/modules/events/shared';
import { financeReport } from '@/components/modules/events/ReportsView';
import type { EventsDatasets } from '@/components/modules/events/shared';

const EVENT_CHILD_IDS = [
  'events-dashboard', 'events-all', 'events-proposals', 'events-requests',
  'events-calendar', 'events-planning', 'events-attendees', 'events-venues',
  'events-vendors', 'events-tasks', 'events-resources', 'events-logistics',
  'events-budget', 'events-expenses', 'events-procurement', 'events-sponsorships',
  'events-risk', 'events-safety', 'events-permits', 'events-documents',
  'events-feedback', 'events-approvals', 'events-notifications', 'events-reports',
  'events-settings', 'events-department-budget',
];

describe('Event domain helpers', () => {
  it('nextRef scans the highest sequence per prefix and pads to 4 digits', () => {
    const rows = [{ eventNo: 'EV-0001' }, { eventNo: 'EV-0009' }, { eventNo: 'EV-0004' }];
    expect(nextRef(rows, 'eventNo', 'EV-')).toBe('EV-0010');
  });

  it('nextRef starts at 0001 for an empty dataset', () => {
    expect(nextRef([], 'eventNo', 'EV-')).toBe('EV-0001');
  });

  it('nextRef ignores other prefixes and malformed tails', () => {
    const rows = [{ ref: 'PO-0099' }, { ref: 'EV-XXXX' }, { ref: 'EV-0003' }];
    expect(nextRef(rows, 'ref', 'EV-')).toBe('EV-0004');
  });

  it('formatMoney renders a stable AED amount', () => {
    expect(formatMoney(1250)).toBe('AED 1,250.00');
    expect(formatMoney(0)).toBe('AED 0.00');
  });

  it('decodeRows parses JSON-looking list fields and leaves scalars alone', () => {
    const out = decodeRows<{ id: string; tags: string[]; title: string }>([
      { id: 'x', tags: '["gala","vip"]', title: '[Draft] Launch' },
    ]);
    expect(out[0].tags).toEqual(['gala', 'vip']);
    expect(out[0].title).toBe('[Draft] Launch');
  });

  it('status colour helpers always return a colour', () => {
    expect(eventStatusColor('Draft')).toMatch(/^#/);
    expect(eventStatusColor('Something unknown')).toMatch(/^#/);
    expect(riskSeverityColor('Critical')).toBe('#B83030');
    expect(riskSeverityColor('n/a')).toMatch(/^#/);
  });
});

describe('Event navigation contract', () => {
  const eventsItem = NAV_ITEMS.find(n => n.id === 'events');

  it('Event Management is a grouped main-nav module', () => {
    expect(eventsItem).toBeDefined();
    expect(eventsItem?.group).toBe('main');
    expect(eventsItem?.children?.length).toBe(26);
  });

  it('the 26 sidebar children match the module specification in order', () => {
    expect((eventsItem?.children ?? []).map(c => c.id)).toEqual(EVENT_CHILD_IDS);
  });

  it('every sidebar child id maps to an internal view', () => {
    EVENT_CHILD_IDS.forEach(id => expect(VIEW_MAP[id]).toBeDefined());
  });

  it('every internal view is reachable from the sidebar or its grouped tabs', () => {
    const viewIds = VIEWS.map(v => v.id);
    expect(new Set(viewIds).size).toBe(viewIds.length);
    const tabIds = VIEW_GROUPS.flatMap(g => g.tabs.map(t => t.id));
    Object.values(VIEW_MAP).forEach(v => {
      if (v === 'department-budget') return; // legacy deep link, folded into Finance
      expect([...viewIds, ...tabIds]).toContain(v);
    });
  });

  it('the parent module id opens the dashboard', () => {
    expect(VIEW_MAP.events).toBe('dashboard');
  });
});

describe('Event option lists', () => {
  it('core event dimensions include the expected values', () => {
    expect(EVENT_STATUSES).toContain('Submitted for Approval');
    expect(EVENT_TYPES.length).toBeGreaterThan(5);
    expect(EVENT_CATEGORIES).toContain('Corporate');
    expect(EVENT_PRIORITIES).toEqual(['Low', 'Medium', 'High', 'Critical']);
    expect(VENUE_TYPES).toEqual(['Indoor', 'Outdoor', 'Hybrid', 'Virtual']);
  });

  it('registration and attendee lists drive the ticketing view', () => {
    expect(REGISTRATION_STATUSES).toContain('Waitlisted');
    expect(ATTENDEE_CATEGORIES).toContain('VIP');
  });

  it('finance, sponsorship, risk and compliance lists exist', () => {
    expect(BUDGET_CATEGORIES.length).toBeGreaterThan(4);
    expect(SPONSORSHIP_TIERS).toContain('Platinum');
    expect(RISK_CATEGORIES).toContain('Safety');
    expect(RISK_STATUSES).toContain('Mitigated');
    expect(PERMIT_STATUSES).toContain('Expired');
    expect(INCIDENT_SEVERITIES).toEqual(['Low', 'Medium', 'High', 'Critical']);
    expect(DOCUMENT_CATEGORIES.length).toBeGreaterThan(3);
  });
});

describe('countPendingApprovals', () => {
  const ds = (rows: { id: string }[]) => ({
    rows,
    setRows: () => undefined,
    pushRow: () => undefined,
    mutateField: () => undefined,
  });

  const build = (over: Partial<Record<keyof EventsDatasets, { id: string }[]>> = {}) => ({
    events: ds(over.events ?? []),
    requests: ds(over.requests ?? []),
    budgets: ds(over.budgets ?? []),
    expenses: ds(over.expenses ?? []),
    purchaseRequests: ds(over.purchaseRequests ?? []),
    bookings: ds(over.bookings ?? []),
    quotations: ds(over.quotations ?? []),
    allocations: ds(over.allocations ?? []),
    evaluations: ds(over.evaluations ?? []),
  }) as unknown as EventsDatasets;

  it('is zero for an empty module', () => {
    expect(countPendingApprovals(build())).toBe(0);
  });

  it('counts every actionable record type exactly once', () => {
    const d = build({
      events: [
        { id: 'e1', approvalStatus: 'Pending Review', softDeleted: 0 },
        { id: 'e2', approvalStatus: 'Approved' },
        { id: 'e3', approvalStatus: 'Pending Review', softDeleted: 1 },
      ] as never,
      requests: [
        { id: 'r1', status: 'Submitted' },
        { id: 'r2', status: 'Under Review' },
        { id: 'r3', status: 'Approved' },
      ] as never,
      budgets: [{ id: 'b1', status: 'Submitted' }, { id: 'b2', status: 'Approved' }] as never,
      expenses: [{ id: 'x1', approvedBy: '' }, { id: 'x2', approvedBy: 'Manager' }] as never,
      purchaseRequests: [{ id: 'p1', status: 'Submitted' }, { id: 'p2', status: 'Draft' }] as never,
      bookings: [{ id: 'k1', status: 'Requested' }, { id: 'k2', status: 'Approved' }] as never,
      quotations: [{ id: 'q1', status: 'Pending' }, { id: 'q2', status: 'Accepted' }] as never,
      allocations: [{ id: 'a1', status: 'Requested' }, { id: 'a2', status: 'Approved' }] as never,
      evaluations: [{ id: 'v1', status: 'Submitted' }, { id: 'v2', status: 'Approved' }] as never,
    });
    // 1 event + 2 requests + 1 budget + 1 expense + 1 PR + 1 booking + 1 quote
    // + 1 allocation + 1 evaluation = 10 (soft-deleted event excluded).
    expect(countPendingApprovals(d)).toBe(10);
  });
});

/* The procedure's names, without renaming anything the database stores. */
describe('eventStageName', () => {
  const stage = eventStageName;
  it('names each step of the chain the way the procedure does', () => {
    expect(stage({ status: 'Draft', approvalStatus: 'Not Submitted' })).toBe('Draft');
    expect(stage({ status: 'Submitted for Approval', approvalStatus: 'Pending Review' })).toBe('Pending Marketing Approval');
    expect(stage({ status: 'Submitted for Approval', approvalStatus: 'Pending Review', approvalStage: 'Finance Review' }))
      .toBe('Pending Finance Review');
    expect(stage({ status: 'Submitted for Approval', approvalStatus: 'Pending Review', approvalStage: 'Finance Review' },
      { allocationStatus: 'Pending' })).toBe('Pending GM Approval');
    expect(stage({ status: 'Planning', approvalStatus: 'Approved' }, { allocationStatus: 'Approved' })).toBe('Approved');
    expect(stage({ status: 'Draft', approvalStatus: 'Rejected' })).toBe('Rejected');
    expect(stage({ status: 'Proposal in Preparation', approvalStatus: 'Returned for Revision' }))
      .toBe('Returned to Events Department');
    expect(stage({ status: 'Post-Event Review', approvalStatus: 'Approved', operationalStatus: 'Completed' },
      { allocationStatus: 'Approved' })).toBe('Event completed - pending financial reconciliation');
    expect(stage({ status: 'Completed', approvalStatus: 'Approved' }, { allocationStatus: 'Approved', closed: true }))
      .toBe('Closed');
  });
});

/* The financial reports read Finance's own snapshot, not a second figure. */
describe('financeReport', () => {
  const totals = { budget: 20000, actual: 3200, committed: 0, reserved: 0, available: 16800 };
  const events = [{
    id: 'EV1', title: 'Test Event', coordinator: 'a.alkeilani', date: '2026-12-15', status: 'Completed',
    approvalStatus: 'Pending Review', approvalStage: 'Finance Review', operationalStatus: 'Completed',
    allocationStatus: 'Approved', closed: false, totals,
    settlement: { utilisation: 16, variance: 16800, paymentsMade: 3200, outstandingLiability: 150,
      blockers: ['1 LPO(s) remain unpaid'], closed: false, overdueAdvances: 1 },
    reports: {
      lpos: [{ event: 'Test Event', number: 'FAC-LPO-2026-00003', supplier: 'Stage Ltd', amount: 3000,
        status: 'LPO Generated', payment: 'Pending', invoiced: 2850, outstanding: 150, voided: false }],
      advances: [{ event: 'Test Event', ref: 'FAC-ECA-1', purpose: 'Petty', requester: 'a.alkeilani',
        amount: 500, approved: 350, returned: 0, outstanding: 150, due: '2026-11-01', status: 'Issued', overdue: true }],
      bills: [{ event: 'Test Event', link: 'FAC-LPO-2026-00003', ref: 'FAC-EBL-1', invoiceNo: 'INV-1',
        supplier: 'Stage Ltd', date: '2026-11-10', amount: 2850, vat: 500, status: 'Approved',
        by: 'a.alkeilani', verifiedBy: 'h.alkendi' }],
    },
  }];
  const rowsOf = (id: string) => financeReport(id, events as never);

  it('lists what is awaiting a decision and names the stage the procedure uses', () => {
    expect(rowsOf('pending').rows[0]).toEqual(['Test Event', 'EV1', 'Pending Finance Review', 'a.alkeilani', '2026-12-15']);
  });

  it('reports the money without adding its stages together', () => {
    const budget = rowsOf('budget').rows[0];
    expect(budget).toContain('AED 20,000.00');
    expect(budget).toContain('16.0%');
    expect(budget).toContain('AED 16,800.00');
  });

  it('carries the LPO, advance and invoice detail', () => {
    expect(rowsOf('lpo').rows[0][1]).toBe('FAC-LPO-2026-00003');
    expect(rowsOf('advance').rows[0]).toContain('Overdue');
    expect(rowsOf('outstanding').rows).toHaveLength(1);
    expect(rowsOf('invoice').rows[0]).toContain('INV-1');
    expect(rowsOf('supplier').rows[0][0]).toBe('Stage Ltd');
  });

  it('shows what still blocks closure and says so when nothing does', () => {
    expect(rowsOf('closure').rows[0]).toContain('1 LPO(s) remain unpaid');
    expect(rowsOf('reconciliation').rows[0]).toContain('AED 150.00');
    expect(financeReport('pending', [{ ...events[0], approvalStatus: 'Approved' } as never]).rows).toEqual([]);
    expect(financeReport('pending', []).note).toMatch(/No event is awaiting/);
  });
});
