import { describe, it, expect } from 'vitest';
import type { DeptCtx, Reader, Row } from '@/lib/dept-dash/core';
import { DEPT_DASHBOARDS, mayReadDept } from '@/lib/dept-dash/registry';

/** A reader over fixture tables; unknown tables read as empty, like a missing table. */
export const fixture = (tables: Record<string, Row[]>): Reader => (t, fields) => (tables[t] || []).map(r => Object.fromEntries(Object.entries(r).filter(([k]) => fields.includes(k))));
export const ctx: DeptCtx = { today: '2026-12-19', fiscalYear: 2026, centre: true, user: { username: 'admin', name: 'Super Admin', dept: 'Management', role: 'Super Admin' } };
const kpi = (d: ReturnType<typeof DEPT_DASHBOARDS.assets.build>, k: string) => d.kpis.find(x => x.key === k)!;

describe('department dashboard access', () => {
  it('lets organisation accounts and the department in, and keeps other departments out', () => {
    expect(mayReadDept({ role: 'Super Admin', dept: 'Management' }, 'assets')).toBe(true);
    expect(mayReadDept({ role: 'Manager', dept: 'Management' }, 'assets')).toBe(true);
    expect(mayReadDept({ role: 'Employee', dept: 'Asset Management' }, 'assets')).toBe(true);
    expect(mayReadDept({ role: 'Employee', dept: 'Exploration' }, 'assets')).toBe(false);
    expect(mayReadDept({ role: 'Manager', dept: 'HR' }, 'assets')).toBe(false);
    expect(mayReadDept({ role: 'Super Admin', dept: 'Management' }, 'nope')).toBe(false);
  });
  it('every registered dashboard builds from empty tables without inventing figures', () => {
    for (const [id, e] of Object.entries(DEPT_DASHBOARDS)) {
      const d = e.build(fixture({}), ctx);
      expect(d.dept).toBe(id);
      expect(d.kpis).toHaveLength(7);
      for (const k of d.kpis) expect(k.value === null || k.value === 0 || k.value === '—' || k.value === '0').toBe(true);
      expect(d.decisions).toEqual([]);
      for (const p of d.panels) expect(p.empty.en.length).toBeGreaterThan(0);
      expect(JSON.stringify(d)).not.toMatch(/undefined|NaN|\{\{/);
    }
  });
});

describe('assets dashboard', () => {
  const tables = {
    assets: [
      { id: 'a1', name: 'Kayak', cat: 'Tools & Equipment', status: 'Active', value: 1000, assignedTo: 'u1', nextMaint: '2026-12-25' },
      { id: 'a2', name: 'Desk', cat: 'Furniture & Fixtures', status: 'Active', value: 500 },
      { id: 'a3', name: 'Laptop', cat: 'IT Equipment', status: 'Under repair', purchaseCost: 3000 },
      { id: 'a4', name: 'Tent', cat: 'Tools & Equipment', status: 'In Storage', value: 200 },
      { id: 'a5', name: 'Old van', cat: 'Vehicles', status: 'Disposed', value: 9999 },
    ],
    work_orders: [
      { id: 'w1', woNo: 'WO-1', title: 'Fix laptop', status: 'Open', priority: 'High', dueDate: '2026-12-15', requestedDate: '2026-12-10' },
      { id: 'w2', woNo: 'WO-2', title: 'Service kayak', status: 'Completed', dueDate: '2026-12-01' },
    ],
    asset_requests: [
      { id: 'r1', empName: 'Ali', dept: 'Events', assetType: 'Tent', status: 'Submitted', submittedDate: '2026-12-12T10:00:00Z' },
      { id: 'r2', empName: 'Sara', dept: 'Events', assetType: 'Kayak', status: 'Returned', submittedDate: '2026-12-01' },
    ],
    asset_audit_log: [{ id: 'l1', action: 'Disposed', assetNo: 'FAC-1', actor: 'admin', createdAt: '2026-12-12T22:05:14Z' }],
  };
  const d = DEPT_DASHBOARDS.assets.build(fixture(tables), ctx);

  it('counts the register without disposed assets', () => {
    expect(kpi(d, 'total').value).toBe(4);
    expect(kpi(d, 'total').meta.en).toBe('AED 5K recorded value');
    expect(kpi(d, 'service').value).toBe(2);
    expect(kpi(d, 'repair').value).toBe(1);
    expect(kpi(d, 'store').value).toBe(1);
    expect(kpi(d, 'util').value).toBe('25%');
  });
  it('shows open and late work orders and waiting requests', () => {
    expect(kpi(d, 'wo').value).toBe(1);
    expect(kpi(d, 'wo').meta.en).toBe('1 past due date');
    expect(kpi(d, 'req').value).toBe(1);
    expect(d.alert?.en).toBe('1 work order past due · 1 asset out of service');
    expect(d.decisions.map(x => x.key)).toEqual(['wow1', 'arr1']);
    expect(d.decisions[0].late).toBe(true);
  });
  it('builds panels and deadlines from the records', () => {
    const cat = d.panels.find(p => p.key === 'cat');
    expect(cat?.kind === 'bars' && cat.rows.map(r => [r.label.en, r.value])).toEqual([['Tools & Equipment', 2], ['Furniture & Fixtures', 1], ['IT Equipment', 1]]);
    const log = d.panels.find(p => p.key === 'log');
    expect(log?.kind === 'table' && log.rows).toEqual([['2026-12-12', 'Disposed', 'FAC-1', 'admin']]);
    expect(d.deadlines.map(x => [x.date, x.source.en])).toEqual([['2026-12-15', 'Work order WO-1'], ['2026-12-25', 'Maintenance due']]);
  });
});

describe('IT dashboard', () => {
  const build = (tables: Record<string, Row[]>, extra: Partial<DeptCtx> = {}) => DEPT_DASHBOARDS.it.build(fixture(tables), { ...ctx, ...extra });
  const tables = {
    it_requests: [
      { id: 'q1', requestNo: 'ITR-1', requester: 'Ali', type: 'Software', requiredItem: 'Mapping tool', status: 'Submitted', dueDate: '2026-12-10', createdDate: '2026-12-05' },
      { id: 'q2', requestNo: 'ITR-2', type: 'Hardware', requiredItem: 'Screen', status: 'In Progress', dueDate: '2026-12-22' },
      { id: 'q3', requestNo: 'ITR-3', type: 'Hardware', status: 'Closed' },
      { id: 'q4', requestNo: 'ITR-4', type: 'Hardware', status: 'Rejected' },
    ],
    it_change_requests: [{ id: 'c1', changeNo: 'CHG-1', title: 'New firewall rule', status: 'Pending Approval', createdDate: '2026-12-18' }, { id: 'c2', title: 'Old', status: 'Completed' }],
    it_licences: [{ id: 'l1', name: 'Antivirus', renewalDate: '2026-11-25' }, { id: 'l2', name: 'Backup tool', renewalDate: '2027-01-05' }],
    it_certificates: [{ id: 's1', name: 'Old site', expiryDate: '2026-10-01', renewalStatus: 'Renewed' }],
    it_security_incidents: [{ id: 'i1', status: 'Reported' }, { id: 'i2', status: 'Closed' }],
  };
  it('counts the requests, changes and expired licences that wait for someone', () => {
    const d = build(tables);
    expect(kpi(d, 'requests')).toMatchObject({ value: 2, meta: { en: '1 waiting for a decision' } });
    expect(d.decisions.map(x => x.key)).toEqual(['licl1', 'rqq1', 'chc1']);
    expect(d.decisions.map(x => x.late)).toEqual([true, true, false]);
    expect(d.alert!.en).toContain('1 licence or certificate has expired');
    expect(d.deadlines.map(x => [x.title, x.days < 0])).toEqual([['Antivirus', true], ['Mapping tool', true], ['Screen', false], ['Backup tool', false]]);
  });
  it('says how many incidents are open to managers only', () => {
    expect(build(tables).alert!.en).toContain('1 security incident is open');
    expect(build(tables, { centre: false, user: { ...ctx.user, dept: 'IT', role: 'Employee' } }).alert!.en).not.toContain('incident');
  });
  it('shows the plan, stopped systems and the last backups', () => {
    const d = build({}, { itPlan: { month: '2026-11', count: 3, score: 0.75, history: [{ month: '2026-10', score: 0.7 }, { month: '2026-11', score: 0.75 }], marks: [{ name: 'Backups', nameAr: 'النسخ', mark: 0.5, ok: false }, { name: 'Faults', nameAr: 'الأعطال', mark: 1, ok: true }],
      down: [{ what: 'Main firewall', from: '2026-12-19T08:00' }], backups: [{ system: 'Files', date: '2026-12-18', ok: false }, { system: 'Mail', date: '2026-12-10', ok: true }, { system: 'Web', date: '2026-12-18', ok: true }],
      links: { zabbix: { read: '', error: 'no answer' } } } });
    expect(kpi(d, 'plan')).toMatchObject({ value: '75', meta: { en: 'Nov · 2 of 3 measured' } });
    const watch = d.panels.find(p => p.key === 'watch')!;
    expect(watch.kind === 'list' && watch.items.map(i => i.pill!.en)).toEqual(['Down now', 'Failed', 'No new result', 'Success']);
    expect(d.alert!.en).toBe('1 system is down · 1 backup failed · Zabbix could not be read');
    const plan = d.panels.find(p => p.key === 'plan')!;
    expect(plan.kind === 'list' && plan.items.map(i => i.pill!.en)).toEqual(['50', '100']);
  });
});

describe('administration dashboard', () => {
  it('writes the log in words, not codes', () => {
    const d = DEPT_DASHBOARDS.administration.build(fixture({ admin_audit_logs: [{ id: 1, date: '2026-12-19', action: 'services-import', module: 'it-plan', actor: 'admin' }] }), ctx);
    const audit = d.panels.find(p => p.key === 'audit')!;
    expect(audit.kind === 'table' && audit.rows[0].slice(1, 3)).toEqual(['Services import', 'IT plan']);
  });
});

describe("each department's own figures", () => {
  const build = (id: string, tables: Record<string, Row[]>) => DEPT_DASHBOARDS[id].build(fixture(tables), ctx);
  const panel = (d: ReturnType<typeof build>, key: string) => {
    const p = d.panels.find(x => x.key === key)!;
    if (p.kind === 'bars') return p.rows.map(r => [r.label.en, r.display]);
    if (p.kind === 'list') return p.items.map(i => [typeof i.title === 'string' ? i.title : i.title.en, i.pill?.en, i.tone]);
    if (p.kind === 'cols') return p.cols.map(c => c.a);
    return p.rows;
  };
  const data = (value: object) => JSON.stringify(value);

  it('finance: what customers owe is the posted invoice less its receipts, and an overspent budget reads below zero', () => {
    const d = build('finance', {
      customers: [{ id: 'c1', name: 'Tour House' }],
      customer_invoices: [
        { id: 'i1', invoiceNo: 'INV-1', customerId: 'c1', dueDate: '2026-12-01', totalAmount: 5000, status: 'Partial' },
        { id: 'i2', invoiceNo: 'INV-2', customerId: 'c1', dueDate: '2026-12-30', totalAmount: 2000, status: 'Sent' },
        { id: 'i3', invoiceNo: 'INV-3', customerId: 'c1', dueDate: '2026-12-01', totalAmount: 900, status: 'Paid' },
        { id: 'i4', invoiceNo: 'INV-4', customerId: 'c1', dueDate: '2026-12-01', totalAmount: 900, status: 'Draft' },
      ],
      receipt_allocations: [{ invoiceId: 'i1', amount: 2000 }],
      finance_budgets: [{ id: 'b1', fiscalYear: 2026, dept: 'IT', allocated: 10000, spent: 12000, status: 'Active' }],
    });
    expect(panel(d, 'owed')).toEqual([['Tour House', 'AED 3K', 'red'], ['Tour House', 'AED 2K', 'amb']]);
    expect(d.alert!.en).toContain('1 customer invoice past due');
    expect(kpi(d, 'avail')).toMatchObject({ value: '−2K', tone: 'red' });
  });
  it('projects: open milestones and the highest risks', () => {
    const d = build('projects', {
      projects: [{ id: 'p1', name: 'Trail', status: 'Active' }],
      project_milestones: [{ id: 'm1', projectId: 'p1', name: 'Design', baselineDate: '2026-12-01', forecastDate: '2026-12-10', status: 'Planned' }, { id: 'm2', projectId: 'p1', name: 'Build', baselineDate: '2027-01-05', status: 'Planned' }, { id: 'm3', projectId: 'p1', name: 'Start', baselineDate: '2026-11-01', status: 'Done' }],
      project_risks: [{ id: 'r1', projectId: 'p1', type: 'Risk', title: 'Rain', score: 6, status: 'Open' }, { id: 'r2', projectId: 'p1', type: 'Issue', title: 'No permit', score: 16, status: 'Open' }, { id: 'r3', projectId: 'p1', type: 'Risk', title: 'Old', score: 20, status: 'Closed' }],
    });
    expect(panel(d, 'milestones')).toEqual([['Design', '2026-12-10', 'red'], ['Build', '2027-01-05', 'amb']]);
    expect(panel(d, 'risks')).toEqual([['No permit', 'Score 16', 'red'], ['Rain', 'Score 6', 'grn']]);
    expect(d.alert!.en).toContain('1 milestone is late');
  });
  it('hr: new joiners and open document requests', () => {
    const d = build('hr', {
      employees: [{ id: 'e1', name: 'New Person', dept: 'IT', status: 'Active', joinDate: '2026-12-01' }, { id: 'e2', name: 'Old Person', dept: 'IT', status: 'Active', joinDate: '2020-01-01' }],
      hr_doc_requests: [{ id: 'q1', reqNo: 'HRD-1', empName: 'Old Person', type: 'Salary certificate', status: 'Submitted', submittedDate: '2026-12-10', requiredDate: '2026-12-15' }, { id: 'q2', empName: 'Old Person', type: 'NOC', status: 'Completed' }],
    });
    expect(panel(d, 'joiners')).toEqual([['New Person', '2026-12-01', 'blu']]);
    expect(panel(d, 'papers')).toEqual([['Old Person · Salary certificate', 'Late', 'red']]);
  });
  it('events: people registered against the places, and permits still missing', () => {
    const d = build('events', {
      events: [{ id: 'v1', title: 'Trail run', status: 'Approved', approvalStatus: 'Approved', startDate: '2026-12-26', maxCapacity: 10 }],
      event_attendees: [{ id: 'g1', eventId: 'v1', registrationStatus: 'Registered', data: data({ people: 4 }) }, { id: 'g2', eventId: 'v1', registrationStatus: 'Cancelled', data: data({ people: 3 }) }],
      event_permits: [{ id: 'k1', eventId: 'v1', permitType: 'Civil Defence', approvalStatus: 'Pending' }, { id: 'k2', eventId: 'v1', permitType: 'Police', approvalStatus: 'Approved' }],
    });
    expect(panel(d, 'registrations')).toEqual([['Trail run', '4']]);
    expect(panel(d, 'permits')).toEqual([['Civil Defence · Trail run', 'Pending', 'red'], ['Police · Trail run', 'Approved', 'grn']]);
  });
  it('marketing: leads by stage and by campaign', () => {
    const d = build('marketing', {
      campaigns: [{ id: 'k1', name: 'Winter', status: 'Active' }],
      crm_leads: [{ id: 'l1', status: 'New', estimatedValue: 1000, data: data({ campaignId: 'k1' }) }, { id: 'l2', status: 'Negotiation' }, { id: 'l3', status: 'Closed Lost' }],
    });
    expect(panel(d, 'leads')).toEqual([['New', '1'], ['Quote sent', '1']]);
    expect(panel(d, 'results')).toEqual([['Winter', '1']]);
  });
  it('assets: the stock count and the checks that are due', () => {
    const d = build('assets', {
      asset_stock_counts: [{ id: 's1', status: 'Closed', startDate: '2026-12-01', createdAt: '2026-12-01' }],
      asset_stock_count_lines: [{ id: 'a', countId: 's1', status: 'Found' }, { id: 'b', countId: 's1', status: 'Not counted' }, { id: 'c', countId: 's0', status: 'Found' }],
      asset_inspections: [{ id: 'i1', assetName: 'Rope', date: '2026-12-10', status: 'Scheduled' }, { id: 'i2', assetName: 'Boat', date: '2026-12-10', status: 'Passed' }],
    });
    expect(panel(d, 'count')).toEqual([['Found', '1'], ['Missing', '1']]);
    expect(panel(d, 'checks')).toEqual([['Rope', '2026-12-10', 'red']]);
  });
  it('services: planned visits, guide licences and letters to answer', () => {
    const d = build('services', {
      services_records: [{ id: 'n1', kind: 'inspection', data: data({ holder: 'Camp Co', date: '2026-12-10', checklist: 'Safety', status: 'Scheduled' }) }, { id: 'n2', kind: 'inspection', data: data({ holder: 'Done Co', doneAt: '2026-12-01' }) }],
      service_guides: [{ id: 'g1', name: 'Guide A', status: 'Licensed', expiryDate: '2027-11-01', data: data({ aidUntil: '2027-11-01' }) }, { id: 'g2', name: 'Guide B', status: 'Applied' }],
      service_gov_requests: [{ id: 'q1', entity: 'Municipality', requestType: 'Data', status: 'In progress', submittedDate: '2026-12-01' }, { id: 'q2', entity: 'Police', status: 'Answered' }],
    });
    expect(panel(d, 'visits')).toEqual([['Camp Co', '2026-12-10', 'red']]);
    expect(panel(d, 'guides')).toEqual([['Guide A', 'Licensed', 'grn']]);
    expect(panel(d, 'gov')).toEqual([['Municipality', 'In progress', 'red']]);
  });
  it('destinations: visitors on site and sites near their safe capacity', () => {
    const d = build('destination', {
      destinations: [{ id: 'd1', name: 'Wadi', status: 'Open', visitorCapacity: 100 }],
      destination_records: [{ id: 'c1', kind: 'count', data: data({ destId: 'd1', date: '2026-12-19', in: 95, out: 5 }) }, { id: 'c2', kind: 'count', data: data({ destId: 'd1', date: '2026-11-02', in: 40, out: 40 }) }],
    });
    expect(panel(d, 'visitors')).toEqual([['Wadi', '90']]);
    expect(panel(d, 'visitors-month')).toEqual([0, 0, 0, 0, 40, 95]);
    expect(d.alert!.en).toBe('1 site is near safe capacity');
  });
  it('exploration: kit that may go out and people who may not', () => {
    const d = build('exploration', {
      exploration_records: [{ id: 'k1', kind: 'kit', data: data({ name: 'Rope', every: '6 months', lastCheck: '2026-12-01' }) }, { id: 'k2', kind: 'kit', data: data({ name: 'Phone', every: '6 months' }) }],
      exploration_team: [{ id: 't1', name: 'No papers', role: 'Guide', active: 1 }],
    });
    expect(panel(d, 'kit')).toEqual([['Ready', '1'], ['Check due', '1']]);
    expect(panel(d, 'team')).toEqual([['No papers', 'Not cleared', 'red']]);
  });
  it('training and administration: results, letters to answer and records to review', () => {
    expect(panel(build('training', { training_assessment_results: [{ id: 'r1', status: 'Passed', date: '2026-05-01' }, { id: 'r2', status: 'Failed', date: '2026-05-01' }, { id: 'r3', status: 'Passed', date: '2025-05-01' }] }), 'results')).toEqual([['Passed', '1'], ['Failed', '1']]);
    const d = build('administration', {
      admin_letters: [{ id: 'l1', subject: 'Reply please', status: 'Received', data: data({ direction: 'Incoming', dueDate: '2026-12-10' }) }, { id: 'l2', subject: 'Ours', status: 'Draft', data: data({ direction: 'Outgoing' }) }],
      admin_record_classes: [{ id: 'c1', name: 'Contracts', itemsDue: 3 }, { id: 'c2', name: 'Minutes', itemsDue: 0 }],
    });
    expect(panel(d, 'incoming')).toEqual([['Reply please', '2026-12-10', 'red']]);
    expect(panel(d, 'records')).toEqual([['Contracts', '3']]);
  });
});
