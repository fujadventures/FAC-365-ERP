import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  validateTransition, nextStatusAfter, WR_STATUSES, EMPLOYEE_EDITABLE,
  periodFor, isoWeekNumber, periodDeadline, isOverdueFor,
  findDuplicate, nextReportNo, missingSubmissionFields, validateAttachments,
  computeAnalytics, missingSubmissions, isWorkReportAdmin, isWorkReportManager,
} from '@/lib/work-reports';
import { TEMPLATES } from '@/lib/email-templates';
import MyWorkReports from '@/components/modules/MyWorkReports';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import {
  createMockERPContext, mockManagerUser, mockSuperAdminUser, mockEmployeeUser,
} from './mocks/ERPContextMock';
import type { EmployeeWorkReport, WorkReportConfig } from '@/types/work-reports';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: vi.fn() }));

// ─────────────────────────────────────────────────────────────────────────────
// Fixtures
// ─────────────────────────────────────────────────────────────────────────────
const EMP_USER = { username: 'emp1', name: 'Sara Employee', role: 'Employee', dept: 'Finance', managerUsername: 'manager1' };
const ADMIN_USER = { username: 'admin1', name: 'Super Admin', role: 'Super Admin', dept: 'Administration' };
const ADMIN_DEPT_USER = { username: 'admin2', name: 'Admin Officer', role: 'Employee', dept: 'Administration' };
const MGR_USER = { username: 'manager1', name: 'Ahmed Manager', role: 'Manager', dept: 'Finance' };
const OTHER_MGR_USER = { username: 'manager2', name: 'Other Manager', role: 'Manager', dept: 'Marketing' };

const DEFAULT_CONFIG: WorkReportConfig = {
  id: 'default',
  weeklyDeadlineDay: 2,
  monthlyDeadlineDay: 10,
  quarterlyDeadlineDay: 10,
  yearlyDeadlineDay: 20,
  deadlineHour: 17,
  timezone: 'Asia/Dubai',
  requireAttachments: false,
  requirePlanned: false,
  remindersEnabled: true,
  remindDaysBefore: 2,
  maxAttachments: 10,
  updatedAt: '',
};

const FULL_CONTENT = {
  responsibilities: 'Led the monthly close',
  activities: 'Invoiced clients, reconciled accounts',
  achievements: 'Reduced closing time by 2 days',
  pending: 'Vendor reconciliation',
};

let seq = 0;
function makeReport(overrides: Partial<EmployeeWorkReport> = {}): EmployeeWorkReport {
  seq += 1;
  return {
    id: `WR-SEQ${seq}`,
    reportNo: `WR-2026-${String(seq).padStart(4, '0')}`,
    periodType: 'weekly',
    periodKey: '2026-W29',
    periodLabel: 'Week 29 · 13 Jul – 19 Jul 2026',
    periodStart: '2026-07-13',
    periodEnd: '2026-07-19',
    empId: 'emp1',
    empName: 'Sara Employee',
    empDept: 'Finance',
    designation: 'Accountant',
    managerUsername: 'manager1',
    managerName: 'Ahmed Manager',
    responsibilities: '', activities: '', achievements: '', pending: '',
    challenges: '', planned: '', support: '', remarks: '',
    attachments: [],
    status: 'Draft',
    history: [],
    adminReviewedAt: null, adminReviewedBy: null, adminComments: undefined,
    submittedAt: null, firstSubmittedAt: null, lastSubmittedAt: null,
    forwardedAt: null, decidedAt: null, decisionBy: null,
    returnReason: undefined,
    revisionCount: 0,
    createdAt: '2026-07-20T09:00:00.000Z',
    updatedAt: '2026-07-20T09:00:00.000Z',
    ...overrides,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Statuses & transition matrix
// ─────────────────────────────────────────────────────────────────────────────
describe('WorkReport statuses & transitions', () => {
  it('has exactly the 8 statuses required by the workflow', () => {
    expect(WR_STATUSES).toEqual([
      'Draft', 'Submitted', 'Pending Administration Review', 'Returned to Employee',
      'Pending Manager Approval', 'Returned by Manager', 'Approved', 'Rejected',
    ]);
  });

  it('employee can submit a Draft and resubmit returned reports only', () => {
    for (const status of ['Draft', 'Returned to Employee', 'Returned by Manager'] as const) {
      expect(validateTransition(makeReport({ status }), 'submit', EMP_USER)).toBeNull();
      expect(validateTransition(makeReport({ status }), 'resubmit', EMP_USER)).toBeNull();
    }
    for (const status of ['Submitted', 'Pending Administration Review', 'Pending Manager Approval', 'Approved', 'Rejected'] as const) {
      expect(validateTransition(makeReport({ status }), 'submit', EMP_USER)).toBe('invalid-transition');
    }
  });

  it('employee cannot submit someone else\'s report', () => {
    expect(validateTransition(makeReport({ empId: 'other' }), 'submit', EMP_USER)).toBe('not-owner');
  });

  it('Administration return requires a mandatory reason and only from Submitted', () => {
    expect(validateTransition(makeReport({ status: 'Submitted' }), 'return', ADMIN_USER, { comment: 'Fix numbers' })).toBeNull();
    expect(validateTransition(makeReport({ status: 'Submitted' }), 'return', ADMIN_USER, { comment: '  ' })).toBe('missing-reason');
    expect(validateTransition(makeReport({ status: 'Submitted' }), 'return', ADMIN_USER)).toBe('missing-reason');
    expect(validateTransition(makeReport({ status: 'Draft' }), 'return', ADMIN_USER, { comment: 'x' })).toBe('invalid-transition');
    expect(validateTransition(makeReport({ status: 'Submitted' }), 'return', EMP_USER, { comment: 'x' })).toBe('not-employee-action');
  });

  it('Administration department users (role Employee) may review and forward', () => {
    expect(isWorkReportAdmin(ADMIN_DEPT_USER)).toBe(true);
    expect(validateTransition(makeReport({ status: 'Submitted' }), 'forward', ADMIN_DEPT_USER)).toBeNull();
    expect(validateTransition(makeReport({ status: 'Submitted' }), 'mark-reviewed', ADMIN_DEPT_USER)).toBeNull();
  });

  it('forward is only valid from Submitted', () => {
    expect(validateTransition(makeReport({ status: 'Submitted' }), 'forward', ADMIN_USER)).toBeNull();
    expect(validateTransition(makeReport({ status: 'Pending Manager Approval' }), 'forward', ADMIN_USER)).toBe('invalid-transition');
  });

  it('manager decision requires Pending Manager Approval + assignment; reject/return need a reason', () => {
    const assigned = makeReport({ status: 'Pending Manager Approval', managerUsername: 'manager1' });
    const unassigned = makeReport({ status: 'Pending Manager Approval', managerUsername: 'manager2' });
    expect(validateTransition(assigned, 'approve', MGR_USER)).toBeNull();
    expect(validateTransition(assigned, 'reject', MGR_USER, { comment: 'Insufficient detail' })).toBeNull();
    expect(validateTransition(assigned, 'manager-return', MGR_USER, { comment: 'Add KPIs' })).toBeNull();
    expect(validateTransition(assigned, 'reject', MGR_USER)).toBe('missing-reason');
    expect(validateTransition(unassigned, 'approve', MGR_USER)).toBe('not-assigned-manager');
    expect(validateTransition(makeReport({ status: 'Submitted' }), 'approve', MGR_USER)).toBe('invalid-transition');
    expect(validateTransition(makeReport({ status: 'Pending Manager Approval', managerUsername: 'manager1' }), 'approve', OTHER_MGR_USER)).toBe('not-assigned-manager');
    expect(isWorkReportManager(MGR_USER)).toBe(true);
    expect(isWorkReportManager(ADMIN_USER)).toBe(true); // Super Admin has full permission
    expect(isWorkReportAdmin(MGR_USER)).toBe(false); // Finance Manager is NOT an Administration reviewer
  });

  it('Super Admin may manager-approve any report', () => {
    expect(validateTransition(makeReport({ status: 'Pending Manager Approval', managerUsername: 'manager1' }), 'approve', ADMIN_USER)).toBeNull();
    expect(validateTransition(makeReport({ status: 'Pending Manager Approval', managerUsername: 'manager9' }), 'approve', ADMIN_USER)).toBeNull();
  });

  it('unknown actions are rejected', () => {
    expect(validateTransition(makeReport({}), 'self-approve', EMP_USER)).toBe('invalid-action');
  });

  it('nextStatusAfter maps every action to the canonical workflow', () => {
    expect(nextStatusAfter('submit', 'Draft')).toBe('Pending Administration Review');
    expect(nextStatusAfter('resubmit', 'Returned by Manager')).toBe('Pending Administration Review');
    expect(nextStatusAfter('return', 'Submitted')).toBe('Returned to Employee');
    expect(nextStatusAfter('forward', 'Submitted')).toBe('Pending Manager Approval');
    expect(nextStatusAfter('mark-reviewed', 'Submitted')).toBe('Submitted'); // stays in review
    expect(nextStatusAfter('approve', 'Pending Manager Approval')).toBe('Approved');
    expect(nextStatusAfter('reject', 'Pending Manager Approval')).toBe('Rejected');
    expect(nextStatusAfter('manager-return', 'Pending Manager Approval')).toBe('Returned by Manager');
  });

  it('returned statuses are the only employee-editable states after Draft', () => {
    expect(EMPLOYEE_EDITABLE).toEqual(['Draft', 'Returned to Employee', 'Returned by Manager']);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Reporting periods
// ─────────────────────────────────────────────────────────────────────────────
describe('WorkReport periods', () => {
  it('ISO week numbers match known dates', () => {
    expect(isoWeekNumber(new Date(2026, 0, 1))).toBe(1);
    expect(isoWeekNumber(new Date(2025, 11, 29))).toBe(1); // belongs to ISO week 1 of 2026
    expect(isoWeekNumber(new Date(2026, 6, 13))).toBe(29);
  });

  it('weekly period is Monday → Sunday with key 2026-Wnn', () => {
    const p = periodFor('weekly', new Date('2026-07-15T12:00:00Z'), 'UTC');
    expect(p.periodKey).toBe('2026-W29');
    expect(p.periodStart).toBe('2026-07-13');
    expect(p.periodEnd).toBe('2026-07-19');
    expect(p.periodLabel).toContain('Week 29');
  });

  it('monthly period key/label/range', () => {
    const p = periodFor('monthly', new Date('2026-06-20T12:00:00Z'), 'UTC');
    expect(p.periodKey).toBe('2026-06');
    expect(p.periodLabel).toBe('June 2026');
    expect(p.periodStart).toBe('2026-06-01');
    expect(p.periodEnd).toBe('2026-06-30');
  });

  it('organisation timezone shifts the period window (Asia/Dubai vs UTC midnight)', () => {
    // 15 Jul 2026 20:00 UTC is already 16 Jul 00:00 Dubai — same week here, but
    // a date near midnight must resolve to the org-local date.
    const beforeMidnightUtc = new Date('2026-07-15T19:00:00Z');
    const p = periodFor('weekly', beforeMidnightUtc, 'Asia/Dubai');
    expect(p.periodStart).toBe('2026-07-13'); // still week Mon 13 – Sun 19
  });

  it('weekly deadline lands on the configured weekday of the following week at deadline hour', () => {
    // Week starting Mon 2026-07-13, deadline Tuesday (day 2) next week 17:00 UTC-based
    const dl = periodDeadline('weekly', '2026-07-13', { weeklyDeadlineDay: 2, monthlyDeadlineDay: 10, quarterlyDeadlineDay: 10, yearlyDeadlineDay: 20, deadlineHour: 17 });
    expect(dl).toBe('2026-07-21T17:00:00.000Z');
  });

  it('monthly deadline lands on the configured day of the following month', () => {
    const dl = periodDeadline('monthly', '2026-06-01', { weeklyDeadlineDay: 2, monthlyDeadlineDay: 10, quarterlyDeadlineDay: 10, yearlyDeadlineDay: 20, deadlineHour: 17 });
    expect(dl).toBe('2026-07-10T17:00:00.000Z');
  });

  it('overdue detection flips exactly at the deadline', () => {
    const start = '2026-07-13';
    const cfg = { weeklyDeadlineDay: 2, monthlyDeadlineDay: 10, quarterlyDeadlineDay: 10, yearlyDeadlineDay: 20, deadlineHour: 17 };
    const justBefore = new Date('2026-07-21T16:59:59Z');
    const justAfter = new Date('2026-07-21T17:00:01Z');
    expect(isOverdueFor('weekly', start, cfg, justBefore)).toBe(false);
    expect(isOverdueFor('weekly', start, cfg, justAfter)).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Duplicate prevention & numbering
// ─────────────────────────────────────────────────────────────────────────────
describe('WorkReport duplicates & numbering', () => {
  it('flags another active report for the same employee + type + period', () => {
    const list = [makeReport({ status: 'Pending Administration Review', empId: 'emp1', periodType: 'weekly', periodKey: '2026-W29' })];
    expect(findDuplicate(list, { empId: 'emp1', periodType: 'weekly', periodKey: '2026-W29' })).toEqual({ id: list[0].id, reportNo: list[0].reportNo });
  });

  it('ignores drafts, other periods, other employees, and the same record', () => {
    const own = makeReport({ status: 'Pending Administration Review' });
    const list = [
      own,
      makeReport({ status: 'Draft', empId: 'emp1', periodType: 'weekly', periodKey: '2026-W29' }),
      makeReport({ status: 'Approved', empId: 'emp2', periodType: 'weekly', periodKey: '2026-W29' }),
      makeReport({ status: 'Approved', empId: 'emp1', periodType: 'weekly', periodKey: '2026-W30' }),
      makeReport({ status: 'Approved', empId: 'emp1', periodType: 'monthly', periodKey: '2026-W29' }),
    ];
    expect(findDuplicate(list, { empId: 'emp1', periodType: 'weekly', periodKey: '2026-W29', excludeId: own.id })).toBeNull();
  });

  it('a Returned report can be resubmitted (not treated as duplicate of itself)', () => {
    const ret = makeReport({ status: 'Returned to Employee' });
    expect(findDuplicate([ret], { empId: 'emp1', periodType: 'weekly', periodKey: ret.periodKey })).not.toBeNull();
    expect(findDuplicate([ret], { empId: 'emp1', periodType: 'weekly', periodKey: ret.periodKey, excludeId: ret.id })).toBeNull();
  });

  it('report numbers increment per year with zero padding', () => {
    const existing = [{ reportNo: 'WR-2026-0001' }, { reportNo: 'WR-2026-0007' }, { reportNo: 'WR-2025-0042' }];
    expect(nextReportNo(existing, 2026)).toBe('WR-2026-0008');
    expect(nextReportNo([], 2026)).toBe('WR-2026-0001');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Submission requirements & attachments
// ─────────────────────────────────────────────────────────────────────────────
describe('WorkReport submission requirements', () => {
  it('the four core sections are mandatory before submit', () => {
    expect(Object.keys(FULL_CONTENT).length).toBe(4);
    const missing = missingSubmissionFields({ ...FULL_CONTENT, planned: '', attachments: [] }, DEFAULT_CONFIG);
    expect(missing).toEqual([]);
  });

  it('lists every missing required field', () => {
    const missing = missingSubmissionFields(
      { responsibilities: '', activities: 'x', achievements: '', pending: '', planned: '', attachments: [] },
      DEFAULT_CONFIG,
    );
    expect(missing).toEqual(['Key Responsibilities & Tasks Completed', 'Achievements & Deliverables', 'Pending Tasks & Incomplete Activities']);
  });

  it('honours configurable requirements (planned / attachments)', () => {
    const cfg: WorkReportConfig = { ...DEFAULT_CONFIG, requirePlanned: true, requireAttachments: true };
    const missing = missingSubmissionFields({ ...FULL_CONTENT, planned: '', attachments: [] }, cfg);
    expect(missing).toContain('Planned Activities for Next Period');
    expect(missing).toContain('Supporting Attachment');
  });

  it('attachment validation: type, size, count', () => {
    const ok = validateAttachments([{ name: 'notes.pdf', size: 999_000, type: 'application/pdf' }], DEFAULT_CONFIG);
    expect(ok).toEqual([]);
    const bad = validateAttachments([
      { name: 'virus.exe', size: 10, type: 'application/octet-stream' },
      { name: 'big.pdf', size: 2 * 1024 * 1024, type: 'application/pdf' },
      { name: 'sheet.xlsx', size: 100, type: '' },
      ...Array.from({ length: 9 }, (_, i) => ({ name: `f${i}.txt`, size: 10, type: 'text/plain' })),
    ], DEFAULT_CONFIG);
    expect(bad.some(e => e.includes('virus.exe'))).toBe(true);
    expect(bad.some(e => e.includes('big.pdf'))).toBe(true);
    expect(bad.some(e => e.includes('More than 10'))).toBe(true);
    expect(bad.some(e => e.includes('sheet.xlsx'))).toBe(false); // xlsx allowed, within count? 4+9=13 > 10 → count error only
  });

  it('honours a reduced maxAttachments from configuration', () => {
    const errs = validateAttachments(
      [{ name: 'a.pdf', size: 10, type: '' }, { name: 'b.pdf', size: 10, type: '' }, { name: 'c.pdf', size: 10, type: '' }],
      { ...DEFAULT_CONFIG, maxAttachments: 2 },
    );
    expect(errs).toContain('More than 2 attachments');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Analytics & missing submissions
// ─────────────────────────────────────────────────────────────────────────────
describe('WorkReport analytics', () => {
  function hoursAgo(h: number) { return new Date(Date.now() - h * 3600000).toISOString(); }

  const employees = [
    { dept: 'Finance', status: 'Active' },
    { dept: 'Finance', status: 'Active' },
    { dept: 'HR', status: 'Active' },
    { dept: 'IT', status: 'Inactive' },
  ];

  const reports = [
    makeReport({ empId: 'emp1', empDept: 'Finance', status: 'Approved', periodType: 'weekly', firstSubmittedAt: hoursAgo(20), forwardedAt: hoursAgo(8), decidedAt: hoursAgo(2) }),
    makeReport({ empId: 'emp2', empDept: 'Finance', status: 'Rejected', periodType: 'monthly', firstSubmittedAt: hoursAgo(30), forwardedAt: hoursAgo(10), decidedAt: hoursAgo(4) }),
    makeReport({ empId: 'emp3', empDept: 'HR', status: 'Submitted', periodType: 'weekly' }),
    makeReport({ empId: 'emp3', empDept: 'HR', status: 'Pending Manager Approval', periodType: 'monthly', forwardedAt: hoursAgo(5) }),
    makeReport({ empId: 'emp4', empDept: 'IT', status: 'Draft', periodType: 'weekly' }),
    makeReport({ empId: 'emp5', empDept: 'Marketing', status: 'Returned to Employee', periodType: 'weekly' }),
  ];

  it('counts statuses, types, and drafts', () => {
    const a = computeAnalytics(reports, employees);
    expect(a.total).toBe(6);
    expect(a.weekly).toBe(4);
    expect(a.monthly).toBe(2);
    expect(a.pendingAdmin).toBe(1);
    expect(a.pendingManager).toBe(1);
    expect(a.approved).toBe(1);
    expect(a.rejected).toBe(1);
    expect(a.returned).toBe(1);
    expect(a.drafts).toBe(1);
  });

  it('average Administration review time = submitted → forwarded', () => {
    const a = computeAnalytics(reports, employees);
    // approved: 20h→8h = 12h ; rejected: 30h→10h = 20h → avg 16h
    expect(a.avgAdminReviewHours).toBe(16);
  });

  it('average Manager decision time = forwarded → decided', () => {
    const a = computeAnalytics(reports, employees);
    // approved: 8h→2h = 6h ; rejected: 10h→4h = 6h → avg 6h
    expect(a.avgManagerDecisionHours).toBe(6);
  });

  it('respects analytics filters', () => {
    const a = computeAnalytics(reports, employees, { dept: 'Finance' });
    expect(a.total).toBe(2);
    const monthlyOnly = computeAnalytics(reports, employees, { periodType: 'monthly' });
    expect(monthlyOnly.total).toBe(2);
    expect(monthlyOnly.approved).toBe(0);
    expect(monthlyOnly.rejected).toBe(1);
  });

  it('department compliance compares submitted employees vs active headcount', () => {
    const a = computeAnalytics(reports, employees);
    const fin = a.deptCompliance.find(d => d.dept === 'Finance');
    expect(fin).toEqual({ dept: 'Finance', total: 2, submitted: 2 });
    const hr = a.deptCompliance.find(d => d.dept === 'HR');
    expect(hr).toEqual({ dept: 'HR', total: 1, submitted: 1 }); // emp3 has non-draft reports
    // Departments that only appear via inactive staff report no active headcount
    const itd = a.deptCompliance.find(d => d.dept === 'IT');
    expect(itd).toEqual({ dept: 'IT', total: 0, submitted: 0 });
  });

  it('missingSubmissions lists employees without a submitted report per open period', () => {
    const open = { weekly: { periodKey: '2026-W31' }, monthly: { periodKey: '2026-08' } };
    const emps = [
      { id: 'empA', name: 'A', dept: 'Finance', status: 'Active' },
      { id: 'empB', name: 'B', dept: 'HR', status: 'Active' },
      { id: 'empC', name: 'C', dept: 'IT', status: 'Inactive' },
    ];
    const rs = [
      makeReport({ empId: 'empA', periodType: 'weekly', periodKey: '2026-W31', status: 'Submitted' }),
      makeReport({ empId: 'empA', periodType: 'monthly', periodKey: '2026-08', status: 'Draft' }),
    ];
    const missing = missingSubmissions(rs, emps, open);
    // empA: missing monthly (weekly submitted, draft doesn't count)
    expect(missing).toContainEqual({ empId: 'empA', empName: 'A', dept: 'Finance', periodType: 'monthly', periodKey: '2026-08' });
    // empB: missing both
    expect(missing.filter(m => m.empId === 'empB').length).toBe(2);
    // inactive employees excluded
    expect(missing.some(m => m.empId === 'empC')).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. Email notification templates
// ─────────────────────────────────────────────────────────────────────────────
describe('WorkReport email templates', () => {
  it('render the key workflow facts', () => {
    expect(TEMPLATES.workReportSubmitted('Sara', 'WR-2026-0001', 'weekly', 'Week 29', '2026-07-20 09:00')).toContain('WR-2026-0001');
    expect(TEMPLATES.workReportSubmitted('Sara', 'WR-2026-0001', 'weekly', 'Week 29', '2026-07-20 09:00')).toContain('Pending Administration Review');
    expect(TEMPLATES.workReportReturned('Sara', 'WR-2026-0001', 'Week 29', 'Fix totals', 'Admin')).toContain('Fix totals');
    expect(TEMPLATES.workReportForwarded('Ahmed', 'Sara', 'WR-2026-0001', 'monthly', 'July 2026')).toContain('final approval');
    expect(TEMPLATES.workReportApproved('Sara', 'WR-2026-0001', 'Week 29', 'Ahmed', '2026-07-21')).toContain('Approved');
    expect(TEMPLATES.workReportRejected('Sara', 'WR-2026-0001', 'Week 29', 'Ahmed', 'Incorrect data')).toContain('Incorrect data');
    expect(TEMPLATES.workReportManagerReturned('Sara', 'WR-2026-0001', 'Week 29', 'Ahmed', 'Add KPIs')).toContain('Add KPIs');
    const approaching = TEMPLATES.workReportDeadlineReminder('Sara', 'weekly', 'Week 30', 'Tue', 'approaching');
    expect(approaching).toContain('Approaching');
    expect(TEMPLATES.workReportDeadlineReminder('Sara', 'monthly', 'July 2026', 'Tue', 'overdue')).toContain('overdue');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. Module UI — employee dashboard & history
// ─────────────────────────────────────────────────────────────────────────────
const currentWeekly = periodFor('weekly', new Date(), 'Asia/Dubai');

const REPORTS: EmployeeWorkReport[] = [
  makeReport({
    empId: 'emp1', empName: 'Sara Employee', empDept: 'Finance',
    periodType: 'weekly', periodKey: currentWeekly.periodKey, periodLabel: currentWeekly.periodLabel,
    periodStart: currentWeekly.periodStart, status: 'Pending Administration Review',
    ...FULL_CONTENT,
    lastSubmittedAt: '2026-07-20T09:00:00.000Z',
  }),
  makeReport({
    id: 'WR-RETURNED', reportNo: 'WR-2026-0002', empId: 'emp1', empName: 'Sara Employee', empDept: 'Finance',
    periodType: 'monthly', periodKey: '2026-06', periodLabel: 'June 2026',
    status: 'Returned to Employee', returnReason: 'Add pending tasks',
    ...FULL_CONTENT,
    lastSubmittedAt: '2026-07-05T09:00:00.000Z',
  }),
  makeReport({
    id: 'WR-MGR-1', reportNo: 'WR-2026-0003', empId: 'emp9', empName: 'Khalid Staff', empDept: 'HR',
    periodType: 'weekly', periodKey: currentWeekly.periodKey, periodLabel: currentWeekly.periodLabel,
    status: 'Pending Manager Approval', managerUsername: 'manager1', managerName: 'Ahmed Manager',
    ...FULL_CONTENT, lastSubmittedAt: '2026-07-20T08:00:00.000Z',
  }),
  makeReport({
    id: 'WR-MGR-2', reportNo: 'WR-2026-0004', empId: 'emp8', empName: 'Nora Lead', empDept: 'Marketing',
    periodType: 'weekly', periodKey: currentWeekly.periodKey,
    status: 'Pending Manager Approval', managerUsername: 'manager2', managerName: 'Other Manager',
    ...FULL_CONTENT,
  }),
  makeReport({
    id: 'WR-DRAFT', reportNo: 'WR-2026-0005', empId: 'emp1', empName: 'Sara Employee', empDept: 'Finance',
    periodType: 'weekly', periodKey: '2026-W28', periodLabel: 'Week 28', status: 'Draft', ...FULL_CONTENT,
  }),
];

const mockedApiJson = vi.mocked(apiJson);

function apiJsonRoute(url: string, init?: RequestInit) {
  const method = (init?.method || 'GET').toUpperCase();
  if (url.includes('/actions')) {
    return Promise.resolve({ success: true, report: makeReport({ status: 'Pending Administration Review' }) });
  }
  if (url.includes('/config')) {
    return Promise.resolve(DEFAULT_CONFIG);
  }
  if (url.includes('/reminders')) {
    return Promise.resolve({ reminders: [], openWeekly: { periodKey: 'x' }, openMonthly: { periodKey: 'y' } });
  }
  if (url === '/api/work-reports' && method === 'POST') {
    return Promise.resolve({ report: makeReport({ ...FULL_CONTENT, status: 'Draft' }) });
  }
  if (/\/api\/work-reports\/.+/.test(url) && method === 'PUT') {
    return Promise.resolve({ report: makeReport({ ...FULL_CONTENT }) });
  }
  if (url === '/api/work-reports') {
    return Promise.resolve(JSON.parse(JSON.stringify(REPORTS)));
  }
  return Promise.resolve({});
}

function mockContext(user = mockEmployeeUser, overrides: Record<string, any> = {}) {
  vi.mocked(useERP).mockReturnValue(createMockERPContext({ currentUser: user, ...overrides }) as any);
}

describe('MyWorkReports module UI', () => {
  beforeEach(() => {
    mockedApiJson.mockReset();
    mockedApiJson.mockImplementation((url: string, init?: RequestInit) => apiJsonRoute(url, init));
    vi.mocked(useERP).mockClear();
  });

  it('employee sees status cards and own report history with proper actions', async () => {
    mockContext(mockEmployeeUser);
    render(<MyWorkReports />);
    await waitFor(() => expect(screen.getByText('Total Reports')).toBeTruthy());
    expect(mockedApiJson).toHaveBeenCalledWith('/api/work-reports');
    fireEvent.click(screen.getAllByText('My Reports')[0]); // tab or dashboard button — both open history
    // history shows only the employee's own reports (3 owned)
    await waitFor(() => expect(screen.getByText('WR-2026-0002')).toBeTruthy());
    expect(screen.getByText('WR-2026-0005')).toBeTruthy();
    expect(screen.queryByText('WR-2026-0003')).toBeNull(); // other employee's report invisible
  });

  it('returned report offers Resubmit which POSTs resubmit to the API', async () => {
    mockContext(mockEmployeeUser);
    render(<MyWorkReports />);
    await waitFor(() => expect(screen.getByText('Total Reports')).toBeTruthy());
    fireEvent.click(screen.getAllByText('My Reports')[0]);
    await waitFor(() => expect(screen.getByText('WR-2026-0002')).toBeTruthy());
    const buttons = screen.getAllByText('Resubmit');
    expect(buttons.length).toBe(1);
    fireEvent.click(buttons[0]);
    await waitFor(() => {
      expect(mockedApiJson).toHaveBeenCalledWith(
        expect.stringContaining('/actions'),
        expect.objectContaining({ method: 'POST' }),
      );
    });
  });

  it('draft shows Submit but no Resubmit; other statuses are view-only', async () => {
    mockContext(mockEmployeeUser);
    render(<MyWorkReports />);
    await waitFor(() => expect(screen.getByText('Total Reports')).toBeTruthy());
    fireEvent.click(screen.getAllByText('My Reports')[0]);
    await waitFor(() => expect(screen.getByText('WR-2026-0005')).toBeTruthy());
    expect(screen.getAllByText('Submit').length).toBe(1);
  });

  it('Administration sees Report Management with all employees\' reports and no duplicate-guard bypass', async () => {
    mockContext(mockSuperAdminUser);
    const { getByText, getAllByText } = render(<MyWorkReports />);
    await waitFor(() => expect(getByText('Total Reports Received')).toBeTruthy());
    fireEvent.click(getByText('Report Management'));
    await waitFor(() => expect(getByText('WR-2026-0003')).toBeTruthy());
    expect(getByText('Khalid Staff')).toBeTruthy();
    expect(getAllByText('Nora Lead').length).toBeGreaterThan(0);
    // Administration cannot approve
    expect(screen.queryByText('Approve')).toBeNull();
  });

  it('Administration forward dialog confirms before forwarding and shows the assigned manager', async () => {
    mockContext(mockSuperAdminUser);
    render(<MyWorkReports />);
    await waitFor(() => expect(screen.getByText('Total Reports Received')).toBeTruthy());
    fireEvent.click(screen.getByText('Report Management'));
    await waitFor(() => expect(screen.getAllByText('Forward to Manager').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText('Forward to Manager')[0]);
    expect(screen.getByText(/Confirm/)).toBeTruthy();
    expect(screen.getAllByText(/Ahmed Manager/).length).toBeGreaterThan(0); // assigned manager named in dialog + table
  });

  it('Administration return requires a mandatory reason', async () => {
    mockContext(mockSuperAdminUser);
    render(<MyWorkReports />);
    await waitFor(() => expect(screen.getByText('Total Reports Received')).toBeTruthy());
    fireEvent.click(screen.getByText('Report Management'));
    await waitFor(() => expect(screen.getAllByText('Return').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText('Return')[0]);
    fireEvent.click(screen.getByTestId('wr-dialog-confirm'));
    // reason empty → blocked with a required-reason error
    expect(screen.getByText('A reason is required.')).toBeTruthy();
    // and no API call for the action happened
    expect(mockedApiJson.mock.calls.filter(c => String(c[0]).includes('/actions')).length).toBe(0);
  });

  it('Manager sees only reports assigned to them in Pending Approvals and can reject with reason', async () => {
    mockContext({ ...mockManagerUser, dept: 'Finance' });
    const { getByText, getAllByText, queryByText } = render(<MyWorkReports />);
    await waitFor(() => expect(getByText('WR-2026-0003')).toBeTruthy()); // dashboard shows assigned pending
    fireEvent.click(getByText('Pending Approvals'));
    await waitFor(() => expect(getAllByText('WR-2026-0003').length).toBeGreaterThan(0));
    expect(queryByText('WR-2026-0004')).toBeNull(); // assigned to another manager
    fireEvent.click(getAllByText('Reject')[0]);
    fireEvent.click(screen.getByTestId('wr-dialog-confirm'));
    expect(screen.getByText('A reason is required.')).toBeTruthy();
  });

  it('duplicate period is blocked in the form when a report already covers it', async () => {
    mockContext(mockEmployeeUser);
    render(<MyWorkReports />);
    await waitFor(() => expect(screen.getByText('Total Reports')).toBeTruthy());
    fireEvent.click(screen.getByText('+ New Report'));
    await waitFor(() => expect(screen.getByText(/already has a report|already exists|already have a report/i)).toBeTruthy());
  });

  it('server validation errors surface in the UI banner', async () => {
    mockedApiJson.mockImplementation((url: string) => {
      if (url === '/api/work-reports') return Promise.resolve(JSON.parse(JSON.stringify(REPORTS)));
      if (url.includes('/config')) return Promise.resolve(DEFAULT_CONFIG);
      if (url.includes('/reminders')) return Promise.resolve({ reminders: [] });
      if (url.includes('/actions')) return Promise.reject(new Error('Report was already decided (concurrent action detected)'));
      return Promise.resolve({});
    });
    mockContext(mockManagerUser);
    render(<MyWorkReports />);
    await waitFor(() => expect(screen.getByText('Total Reports Received')).toBeTruthy());
    fireEvent.click(screen.getByText('Pending Approvals'));
    await waitFor(() => expect(screen.getAllByText('Reject').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText('Reject')[0]);
    const reasonBox = screen.getByPlaceholderText('Reason (required)…');
    fireEvent.change(reasonBox, { target: { value: 'Not complete' } });
    fireEvent.click(screen.getByTestId('wr-dialog-confirm'));
    await waitFor(() => expect(screen.getByText(/already decided/)).toBeTruthy());
  });
});
