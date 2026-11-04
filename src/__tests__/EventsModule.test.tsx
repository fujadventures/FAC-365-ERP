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
import { VIEW_MAP, VIEWS, VIEW_GROUPS, countPendingApprovals } from '@/components/modules/events/shared';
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
