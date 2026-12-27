import { describe, expect, it } from 'vitest';
import { DEPT_DASHBOARDS } from '@/lib/dept-dash/registry';
import { personDecisions } from '@/lib/dept-dash/decisions';
import { type DeptCtx, type DeptData, type Row, upcoming, L } from '@/lib/dept-dash/core';
import type { InboxItem } from '@/lib/approval-inbox';

/* What a dashboard says every day: figures that count the right records, late work that stays in sight, and links that open the record. */
const today = '2031-06-15';
const user = { username: 'admin', name: 'Admin', dept: 'Management', role: 'Super Admin' };
const build = (dept: string, tables: Record<string, Row[]>, more: Partial<DeptCtx> = {}): DeptData =>
  DEPT_DASHBOARDS[dept].build(table => tables[table] || [], { today, fiscalYear: 2031, centre: true, user, ...more });
const card = (data: DeptData, key: string) => data.kpis.find(k => k.key === key)!;
const lates = (data: DeptData) => data.deadlines.filter(d => d.days < 0).map(d => [d.title, d.days]);

describe('late work', () => {
  it('stays on the list until it is done; a day that only passed does not', () => {
    const source = L('x', 'x');
    const list = upcoming([
      { date: '2031-06-10', title: 'Open task', source, due: true }, { date: '2031-06-11', title: 'Event day', source },
      { date: '2031-06-20', title: 'Next', source, due: true }, { date: '2031-08-20', title: 'Far', source, due: true },
    ], today);
    expect(list.map(d => [d.title, d.days])).toEqual([['Open task', -5], ['Next', 5]]);
  });
});

describe('projects', () => {
  const data = build('projects', {
    projects: [{ id: 'P1', name: 'Trail', status: 'Active', approvedBudget: 1000, endDate: '2031-12-01' }],
    project_tasks: [{ id: 'T1', projectId: 'P1', title: 'Dig', status: 'Done' }, { id: 'T2', projectId: 'P1', title: 'Signs', status: 'Open', dueDate: '2031-06-12' }, { id: 'T3', projectId: 'P1', title: 'Fence', status: 'Open' }, { id: 'T4', projectId: 'P1', title: 'Gate', status: 'Cancelled' }, { id: 'T5', projectId: 'P1', title: 'Hut', status: 'Canceled' }],
    project_costs: [{ id: 'C1', projectId: 'P1', total: 50, approvalStatus: 'Approved', expenseDate: '2031-06-02' }, { id: 'C2', projectId: 'P1', total: 900, approvalStatus: 'Submitted', expenseDate: '2031-06-03' }, { id: 'C3', projectId: 'P1', total: 70, approvalStatus: 'Rejected', expenseDate: '2031-06-03' }],
  });
  it('leaves a cancelled task out of done and out of the total', () => {
    expect(card(data, 'done')).toMatchObject({ value: '33%', meta: { en: '1 of 3 tasks' } });
  });
  it('puts only approved costs in the months', () => {
    const costs = data.panels.find(p => p.key === 'costs')!;
    expect(costs.kind === 'cols' && costs.cols.at(-1)!.a).toBe(50);
  });
  it('shows the late task first, with its own page', () => {
    expect(lates(data)).toEqual([['Signs', -3]]);
    expect(data.deadlines[0].go).toBe('/projects/tasks?open=T2');
  });
  it('a cost nobody looked at for a week is late, and opens on its record', () => {
    expect(data.decisions.find(d => d.key === 'pcC2')).toMatchObject({ late: true, go: '/projects/budget?open=C2' });
  });
});

describe('marketing', () => {
  const data = build('marketing', {
    campaigns: [
      { id: 'K1', name: 'Now', status: 'Active', startDate: '2031-06-01', endDate: '2031-07-01', approvedBudget: 100, spent: 10 },
      { id: 'K2', name: 'Off', status: 'Inactive', startDate: '2031-06-01', approvedBudget: 30, spent: 5 },
      { id: 'K3', name: 'Old', status: 'Completed', startDate: '2029-06-01', endDate: '2029-07-01', approvedBudget: 7000, spent: 7000 },
      { id: 'K4', name: 'Later', status: 'Approved', startDate: '2031-09-01', endDate: '2031-10-01', approvedBudget: 20, spent: 0 },
      { id: 'K5', name: 'Asked', status: 'Pending Approval', startDate: '2031-09-01', plannedBudget: 500 },
    ],
    social_posts: [{ id: 'S1', title: 'a', status: 'Pending Approval' }], marketing_media: [{ id: 'M1', status: 'Waiting approval' }], marketing_expenses: [{ id: 'E1', status: 'Submitted' }, { id: 'E2', status: 'Approved' }],
    marketing_vendors: [{ id: 'V1', status: 'Under review' }, { id: 'V2', status: 'Approved' }],
    marketing_records: [{ id: 'R1', kind: 'audience', data: '{"status":"Pending Approval"}' }, { id: 'R2', kind: 'transfer', data: '{"status":"Pending Approval"}' }, { id: 'R3', kind: 'message', data: '{"status":"Pending Approval"}' }],
  });
  it('an inactive campaign, or one that has not started, is not active', () => expect(card(data, 'active').value).toBe(1));
  it('budget and spend are of this fiscal year only', () => {
    expect(card(data, 'budget')).toMatchObject({ raw: 650 });
    expect(card(data, 'spent')).toMatchObject({ raw: 15 });
  });
  it('counts everything that waits for a yes', () => expect(card(data, 'approvals').value).toBe(7));
});

describe('hr', () => {
  const data = build('hr', {
    employees: [{ id: 'E1', name: 'A', status: 'Active' }, { id: 'E2', name: 'B', status: 'Active' }],
    attendance: [{ id: 'A1', empId: 'E1', date: today, status: 'Present' }, { id: 'A2', empId: 'E1', date: today, status: 'Late' }],
    employee_documents: [{ id: 'D1', empId: 'E1', employeeName: 'A', name: 'Visa', expiryDate: '2031-05-01' }, { id: 'D2', empId: 'E2', employeeName: 'B', name: 'Card', expiryDate: '2031-07-01' }],
  });
  it('counts a person once a day', () => expect(card(data, 'present').value).toBe(1));
  it('tells expired papers from papers that end soon', () => {
    expect(card(data, 'docs')).toMatchObject({ value: 1, tone: 'red', meta: { en: '1 already expired · others within 60 days' } });
    expect(data.alert!.en).toContain('1 document has expired');
    expect(lates(data)).toEqual([['A · Visa', -45]]);
  });
});

describe('it', () => {
  const tickets = [
    { id: 'T1', title: 'Wifi', status: 'Open', assignee: 'x', createdDate: '2031-06-14', resolutionDue: '2031-06-15 06:00' },
    { id: 'T2', title: 'Mail', status: 'Open', assignee: 'x', createdDate: '2031-06-14', resolutionDue: '2031-06-15 12:00' },
    { id: 'T3', title: 'Waits', status: 'Pending User', assignee: 'x', createdDate: '2031-06-14', resolutionDue: '2031-06-15 05:00' },
    { id: 'T4', title: 'Night', status: 'Open', assignee: 'x', createdDate: '2031-06-14', resolutionDue: '2031-06-15 21:00' },
    { id: 'T5', title: 'Fixed', status: 'Resolved', resolvedDate: '2031-06-03' }, { id: 'T6', title: 'Never', status: 'Cancelled', closedDate: '2031-06-04' },
  ];
  const data = build('it', { tickets }, { now: '2031-06-15T08:00:00.000Z' });
  it('a ticket is past its SLA from the minute, not from the next day; one that waits for somebody else is not', () => {
    expect(card(data, 'breach').value).toBe(1);
  });
  it('due today is by the Dubai day', () => expect(card(data, 'today').value).toBe(3));
  it('a cancelled ticket was not resolved', () => expect(card(data, 'resolved').value).toBe(1));
  it('opens the ticket itself', () => expect(data.deadlines.find(d => d.title === 'Wifi')!.go).toBe('/it/tickets?open=T1'));
});

describe('services', () => {
  it('counts no rejected or cancelled event permit', () => {
    const permits = ['Issued', 'Rejected', 'Cancelled', 'Under review'].map((status, i) => ({ id: 'P' + i, type: 'Event on site', status, company: 'c', submittedDate: '2031-06-10', expiryDate: '2031-07-30' }));
    expect(card(build('services', { permits }), 'event').value).toBe(2);
  });
});

describe('training', () => {
  const data = build('training', { training_certificates: [{ id: 'C1', studentName: 'A', courseName: 'Rope', number: 'N1', expiryDate: '2031-06-01', status: 'Valid' }, { id: 'C2', studentName: 'B', courseName: 'Rope', number: 'N2', expiryDate: '2031-07-01', status: 'Valid' }] });
  it('shows a certificate that has expired, before the ones that end soon', () => {
    expect(card(data, 'certs')).toMatchObject({ value: 1, tone: 'red', meta: { en: '1 already expired · others within 60 days' } });
    const list = data.panels.find(p => p.key === 'certs')!;
    expect(list.kind === 'list' && list.items.map(i => [i.key, i.tone])).toEqual([['C1', 'red'], ['C2', 'amb']]);
    expect(data.alert!.en).toContain('1 certificate has expired');
  });
});

describe('finance decisions', () => {
  it('an order or a payment that waits longer than five days is late, and opens on its record', () => {
    const data = build('finance', { lpos: [{ id: 'L1', lpoNo: 'L-1', status: 'Pending Approval', date: '2031-06-01', amount: 5 }], supplier_payments: [{ id: 'Y1', paymentNo: 'PV', status: 'Unallocated', date: '2031-06-01', amount: 5 }] });
    const own = data.decisions.filter(d => /^(lpo|pay)/.test(d.key));
    expect(own.length).toBeGreaterThan(0);
    for (const d of own) expect(d, d.key).toMatchObject({ late: true, go: expect.stringContaining('?open=') });
  });
});

describe('a decision from the inbox', () => {
  const item = (more: Partial<InboxItem>): InboxItem => ({ key: 'Assets|Asset disposal|A1', module: 'Assets', kind: 'Asset disposal', id: 'A1', title: 'Old car', amount: 900, status: 'Awaiting', submittedBy: 'x', submittedAt: '2031-06-14', href: '/assets/approvals', preparedByMe: false, ...more });
  const one = (more: Partial<InboxItem>) => personDecisions(build('assets', {}), [item(more)]).decisions[0];
  it('carries what the module accepts, so it can be decided here', () => {
    const decide = { url: '/api/assets/command/approvals', approve: { action: 'approve', id: 'A1' }, back: { action: 'return', id: 'A1' } };
    expect(one({ decide })).toMatchObject({ decide, action: { en: 'Decide' }, go: '/assets/approvals?open=A1' });
  });
  it('without a plain yes or no it opens the record where it is decided', () => {
    expect(one({ id: 'A 2' })).toMatchObject({ action: { en: 'Review' }, go: '/assets/approvals?open=A%202' });
    expect(one({ id: 'A 2' }).decide).toBeUndefined();
  });
});
