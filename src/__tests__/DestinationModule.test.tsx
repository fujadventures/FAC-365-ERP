/*
 * Destination Administration module — unit tests for the pure domain helpers,
 * the sidebar ↔ internal view contract, option lists, workflow closure guards
 * and the pending-approval counter that drives the sub-navigation badge.
 * Interactive workflows are covered by the browser QA pass in the delivery
 * report; the server-side approval rules live in /api/destination.
 */
import { describe, it, expect } from 'vitest';
import {
  nextRef, decodeRows, formatMoney, shortMoney, daysUntil, toNum, pct, addDays,
  statusColor, priorityColor, conditionColor, canCloseWorkOrder, canCloseWarning,
  DESTINATION_CATEGORIES, DESTINATION_TYPES, REGIONS, DESTINATION_STATUSES,
  CONDITIONS, ACCESS_STATUSES, ZONE_TYPES, FACILITY_TYPES, MAINTENANCE_CATEGORIES,
  PRIORITIES, SEVERITIES, IMPACT_LEVELS, REQUEST_STATUSES, WORK_ORDER_STATUSES,
  WORK_ORDER_ACTIVE, FREQUENCIES, MAINTENANCE_TYPES, INSPECTION_TYPES,
  INSPECTION_RESULTS, INSPECTION_STATUSES, MODIFICATION_STATUSES, MODIFICATION_TYPES,
  COST_CATEGORIES, BUDGET_STATUSES, PAYMENT_STATUSES, INVOICE_STATUSES,
  CONTRACTOR_STATUSES, ASSIGNMENT_STATUSES, SERVICE_CATEGORIES, WARNING_TYPES,
  WARNING_STATUSES, INCIDENT_TYPES, INCIDENT_STATUSES, FINE_STATUSES,
  VIOLATION_CATEGORIES, DOCUMENT_CATEGORIES, CALENDAR_TYPES, NOTIFICATION_CATEGORIES,
} from '@/data/destination';
import type { WorkOrder, Warning } from '@/data/destination';
import { NAV_ITEMS } from '@/data/constants';
import { VIEW_MAP, VIEWS, VIEW_GROUPS, countPendingApprovals, safetyRequiredFor } from '@/components/modules/destination/shared';
import type { DestinationDatasets } from '@/components/modules/destination/shared';

const DESTINATION_CHILD_IDS = [
  'destination-dashboard', 'destination-destinations', 'destination-rangers',
  'destination-maintenance', 'destination-modifications', 'destination-inspections',
  'destination-assets', 'destination-finance', 'destination-budget',
  'destination-calendar', 'destination-documents', 'destination-warnings',
  'destination-fines', 'destination-contractors', 'destination-inventory',
  'destination-incidents', 'destination-reports', 'destination-notifications',
  'destination-settings',
];

describe('Destination domain helpers', () => {
  it('nextRef scans the highest sequence per prefix and pads to 4 digits', () => {
    const rows = [{ destinationNo: 'DST-0001' }, { destinationNo: 'DST-0012' }, { destinationNo: 'DST-0007' }];
    expect(nextRef(rows, 'destinationNo', 'DST-')).toBe('DST-0013');
  });

  it('nextRef starts at 0001 for an empty dataset', () => {
    expect(nextRef([], 'ref', 'WO-')).toBe('WO-0001');
  });

  it('nextRef ignores other prefixes and malformed tails', () => {
    const rows = [{ ref: 'MR-0099' }, { ref: 'WO-XXXX' }, { ref: 'WO-0003' }];
    expect(nextRef(rows, 'ref', 'WO-')).toBe('WO-0004');
  });

  it('decodeRows parses JSON list/object columns and leaves scalars alone', () => {
    const out = decodeRows<{ id: string; checklist: { item: string }[]; notes: string }>([
      { id: 'x', checklist: '[{"item":"Handrail"}]', notes: '[Free text] kept' },
    ]);
    expect(out[0].checklist).toEqual([{ item: 'Handrail' }]);
    expect(out[0].notes).toBe('[Free text] kept');
  });

  it('money and number helpers are stable', () => {
    expect(formatMoney(1250)).toBe('AED 1,250.00');
    expect(formatMoney(0)).toBe('AED 0.00');
    expect(shortMoney(2_500_000)).toBe('AED 2.50M');
    expect(shortMoney(12_500)).toBe('AED 12.5K');
    expect(toNum('abc')).toBe(0);
    expect(toNum('42.5')).toBe(42.5);
    expect(pct(1, 4)).toBe(25);
    expect(pct(1, 0)).toBe(0);
  });

  it('date helpers round-trip', () => {
    expect(addDays('2026-01-01', 10)).toBe('2026-01-11');
    expect(daysUntil('')).toBeNull();
    expect(daysUntil(addDays(new Date().toISOString().slice(0, 10), 5))).toBe(5);
  });

  it('colour helpers always return a colour', () => {
    expect(statusColor('Approved')).toMatch(/^#/);
    expect(statusColor('Something unknown')).toMatch(/^#/);
    expect(priorityColor('Critical')).toBe('#B83030');
    expect(priorityColor('n/a')).toMatch(/^#/);
    expect(conditionColor('Critical')).toBe('#B83030');
    expect(conditionColor('n/a')).toMatch(/^#/);
  });
});

describe('Destination workflow guards', () => {
  it('blocks work-order closure until every evidence item exists', () => {
    const incomplete = { afterPhotos: '', completionChecklist: '', inspectionResults: '', supervisorApproval: '', safetyVerification: '', actualEnd: '', actualCost: 0 } as WorkOrder;
    const check = canCloseWorkOrder(incomplete, true);
    expect(check.ok).toBe(false);
    expect(check.missing).toEqual(expect.arrayContaining([
      'after-work photographs', 'completion checklist', 'quality inspection findings',
      'supervisor approval', 'safety verification', 'actual completion date',
    ]));
  });

  it('allows closure when evidence, inspection, approval and safety verification are present', () => {
    const complete = {
      afterPhotos: 'photo-1.jpg', completionChecklist: 'All items checked', inspectionResults: 'Pass',
      supervisorApproval: 'Supervisor sign-off', safetyVerification: 'Safety verified', actualEnd: '2026-01-10', actualCost: 500,
    } as WorkOrder;
    expect(canCloseWorkOrder(complete, true)).toEqual({ ok: true, missing: [] });
  });

  it('does not require safety verification for non-safety work', () => {
    const wo = {
      afterPhotos: 'a.jpg', completionChecklist: 'ok', inspectionResults: 'Pass',
      supervisorApproval: 'yes', safetyVerification: '', actualEnd: '2026-01-10', actualCost: 100,
    } as WorkOrder;
    expect(canCloseWorkOrder(wo, false).ok).toBe(true);
    expect(canCloseWorkOrder(wo, true).ok).toBe(false);
  });

  it('derives the safety requirement from the linked request', () => {
    const wo = { id: 'w1', requestId: 'r1' } as WorkOrder;
    expect(safetyRequiredFor(wo, [{ id: 'r1', safetyImpact: 'High', priority: 'Low' } as never])).toBe(true);
    expect(safetyRequiredFor(wo, [{ id: 'r1', safetyImpact: 'None', priority: 'High' } as never])).toBe(false);
    // Unknown request → conservative default.
    expect(safetyRequiredFor({ id: 'w2', requestId: 'missing' } as WorkOrder, [])).toBe(true);
  });

  it('blocks warning closure without evidence, approval and (for high severity) a review date', () => {
    const w = { severity: 'Critical', resolutionEvidence: '', closureApproval: '', reviewDate: '' } as Warning;
    const check = canCloseWarning(w);
    expect(check.ok).toBe(false);
    expect(check.missing).toEqual(['resolution evidence', 'closure approval', 'verification review date']);
  });

  it('allows warning closure when evidence and approval are recorded', () => {
    const low = { severity: 'Low', resolutionEvidence: 'Fixed and photographed', closureApproval: 'Manager' } as Warning;
    expect(canCloseWarning(low).ok).toBe(true);
  });
});

describe('Destination navigation contract', () => {
  const item = NAV_ITEMS.find(n => n.id === 'destination');

  it('Destination Administration is a grouped main-nav module', () => {
    expect(item).toBeDefined();
    expect(item?.group).toBe('main');
    expect(item?.children?.length).toBe(19);
  });

  it('the 19 sidebar children match the module specification in order', () => {
    expect((item?.children ?? []).map(c => c.id)).toEqual(DESTINATION_CHILD_IDS);
  });

  it('every sidebar child id maps to an internal view', () => {
    DESTINATION_CHILD_IDS.forEach(id => expect(VIEW_MAP[id]).toBeDefined());
  });

  it('every internal view is reachable from the sidebar or its grouped tabs', () => {
    const viewIds = VIEWS.map(v => v.id);
    expect(new Set(viewIds).size).toBe(viewIds.length);
    const tabIds = VIEW_GROUPS.flatMap(g => g.tabs.map(t => t.id));
    Object.values(VIEW_MAP).forEach(v => expect([...viewIds, ...tabIds]).toContain(v));
    DESTINATION_CHILD_IDS.forEach(id => expect([...viewIds, ...tabIds]).toContain(VIEW_MAP[id]));
  });

  it('the parent module id opens the dashboard', () => {
    expect(VIEW_MAP.destination).toBe('dashboard');
    expect(VIEW_MAP['destination-dashboard']).toBe('dashboard');
  });

  it('every view has a label and icon', () => {
    VIEWS.forEach(v => {
      expect(v.label).toBeTruthy();
      expect(v.icon).toContain('<svg');
    });
  });
});

describe('Destination option lists', () => {
  it('destination profile dimensions are populated', () => {
    expect(DESTINATION_CATEGORIES).toContain('Hiking Trail');
    expect(DESTINATION_CATEGORIES.length).toBeGreaterThan(10);
    expect(DESTINATION_TYPES).toEqual(['Natural', 'Built', 'Mixed', 'Temporary', 'Seasonal']);
    expect(REGIONS).toContain('Northern');
    expect(DESTINATION_STATUSES).toContain('Active');
    expect(CONDITIONS).toEqual(['Excellent', 'Good', 'Fair', 'Poor', 'Critical']);
    expect(ACCESS_STATUSES).toContain('Permit Required');
    expect(ZONE_TYPES.length).toBeGreaterThan(5);
    expect(FACILITY_TYPES.length).toBeGreaterThan(5);
  });

  it('maintenance, inspection and modification dimensions exist', () => {
    expect(MAINTENANCE_CATEGORIES.length).toBeGreaterThan(4);
    expect(PRIORITIES).toEqual(['Low', 'Medium', 'High', 'Critical']);
    expect(SEVERITIES).toEqual(['Low', 'Medium', 'High', 'Critical']);
    expect(IMPACT_LEVELS).toContain('Severe');
    expect(REQUEST_STATUSES).toContain('Submitted');
    expect(WORK_ORDER_STATUSES).toContain('Closed');
    expect(WORK_ORDER_ACTIVE).not.toContain('Closed');
    expect(FREQUENCIES).toContain('Monthly');
    expect(MAINTENANCE_TYPES).toEqual(['Preventive', 'Corrective', 'Emergency']);
    expect(INSPECTION_TYPES.length).toBeGreaterThan(3);
    expect(INSPECTION_RESULTS).toContain('Needs Attention');
    expect(INSPECTION_STATUSES).toContain('Signed Off');
    expect(MODIFICATION_STATUSES).toContain('Handover');
    expect(MODIFICATION_TYPES.length).toBeGreaterThan(2);
  });

  it('finance, contractor and inventory dimensions exist', () => {
    expect(COST_CATEGORIES.length).toBeGreaterThan(4);
    expect(BUDGET_STATUSES).toContain('Submitted');
    expect(PAYMENT_STATUSES).toContain('Partially Paid');
    expect(INVOICE_STATUSES).toContain('Validated');
    expect(CONTRACTOR_STATUSES).toContain('Blacklisted');
    expect(ASSIGNMENT_STATUSES).toContain('Rework Required');
    expect(SERVICE_CATEGORIES.length).toBeGreaterThan(3);
  });

  it('safety, fine, document and notification dimensions exist', () => {
    expect(WARNING_TYPES.length).toBeGreaterThan(3);
    expect(WARNING_STATUSES).toContain('Verification');
    expect(INCIDENT_TYPES).toContain('Near Miss');
    expect(INCIDENT_STATUSES[INCIDENT_STATUSES.length - 1]).toBe('Closed');
    expect(FINE_STATUSES).toContain('Disputed');
    expect(VIOLATION_CATEGORIES).toContain('Off-Road Driving');
    expect(DOCUMENT_CATEGORIES).toContain('Handover Certificate');
    expect(CALENDAR_TYPES.length).toBeGreaterThan(4);
    expect(NOTIFICATION_CATEGORIES.length).toBeGreaterThan(3);
  });
});

describe('countPendingApprovals', () => {
  const ds = (rows: { id: string }[]) => ({
    rows,
    setRows: () => undefined,
    pushRow: () => undefined,
    mutateField: () => undefined,
  });

  const build = (over: Partial<Record<keyof DestinationDatasets, { id: string }[]>> = {}) => {
    const keys: (keyof DestinationDatasets)[] = [
      'destinations', 'zones', 'facilities', 'assets', 'requests', 'workOrders', 'schedules',
      'inspections', 'modifications', 'milestones', 'budgets', 'costs', 'invoices',
      'contractorAssignments', 'inventoryUsage', 'warnings', 'incidents', 'fines', 'documents',
      'approvals', 'auditLog', 'rangers', 'rangerAssignments', 'settings',
    ];
    const out: Record<string, unknown> = {};
    keys.forEach(k => { out[k] = ds(over[k] ?? []); });
    return out as unknown as DestinationDatasets;
  };

  it('is zero for an empty module', () => {
    expect(countPendingApprovals(build())).toBe(0);
  });

  it('counts every actionable record type exactly once', () => {
    const d = build({
      requests: [
        { id: 'r1', status: 'Submitted' }, { id: 'r2', status: 'Review' }, { id: 'r3', status: 'Approved' },
      ] as never,
      workOrders: [
        { id: 'w1', status: 'Submitted' }, { id: 'w2', status: 'Review' }, { id: 'w3', status: 'Cost Approval' },
        { id: 'w4', status: 'Quality Inspection' }, { id: 'w5', status: 'Safety Verification' }, { id: 'w6', status: 'Closed' },
      ] as never,
      budgets: [{ id: 'b1', status: 'Submitted' }, { id: 'b2', status: 'Approved' }] as never,
      modifications: [
        { id: 'm1', status: 'Submitted' }, { id: 'm2', status: 'Technical Review' },
        { id: 'm3', status: 'Safety & Environmental Review' }, { id: 'm4', status: 'Budget Approval' },
        { id: 'm5', status: 'Handover' },
      ] as never,
      costs: [{ id: 'c1', approvedBy: '' }, { id: 'c2', approvedBy: '' }, { id: 'c3', approvedBy: 'Finance' }] as never,
      invoices: [{ id: 'i1', status: 'Pending' }, { id: 'i2', status: 'Validated' }, { id: 'i3', status: 'Paid' }] as never,
      warnings: [
        { id: 'n1', status: 'Reported' }, { id: 'n2', status: 'Reviewed' },
        { id: 'n3', status: 'Verification' }, { id: 'n4', status: 'Closed' },
      ] as never,
      incidents: [
        { id: 'x1', status: 'Open' }, { id: 'x2', status: 'Under Investigation' },
        { id: 'x3', status: 'Verification' }, { id: 'x4', status: 'Corrective Action' },
      ] as never,
      fines: [{ id: 'f1', status: 'Draft' }, { id: 'f2', status: 'Review' }, { id: 'f3', status: 'Issued' }] as never,
      schedules: [
        { id: 's1', overdue: 1, status: 'Active' }, { id: 's2', overdue: 0, status: 'Active' },
        { id: 's3', overdue: 1, status: 'Paused' },
      ] as never,
    });
    // 2 requests + 5 work orders + 1 budget + 4 modifications + 2 costs + 2 invoices
    // + 3 warnings + 3 incidents + 2 fines + 1 overdue schedule = 25.
    expect(countPendingApprovals(d)).toBe(25);
  });
});
