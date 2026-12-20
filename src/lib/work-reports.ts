/**
 * My Work Reports — pure business rules (no React, no DB).
 * Everything here is intentionally side-effect-free so the vitest suite can
 * cover the workflow without booting sql.js.
 */
import type {
  EmployeeWorkReport,
  WorkReportAction,
  WorkReportAttachment,
  WorkReportConfig,
  WorkReportPeriodType,
  WorkReportStatus,
  WorkReportHistoryEntry,
} from '@/types/work-reports';

/* ── Statuses ─────────────────────────────────────────────────────────────────── */

export const WR_STATUSES: WorkReportStatus[] = [
  'Draft', 'Submitted', 'Pending Administration Review', 'Returned to Employee',
  'Pending Manager Approval', 'Returned by Manager', 'Approved', 'Rejected',
];

/** Statuses an employee may still edit content on (own reports). */
export const EMPLOYEE_EDITABLE: WorkReportStatus[] = ['Draft', 'Returned to Employee', 'Returned by Manager'];

/** Statuses visible to everyone in the approval timeline. */
export const PUBLIC_HISTORY = 'all' as const;

export const WR_STAGE_OF: Record<WorkReportStatus, number> = {
  'Draft': 0,
  'Submitted': 1,
  'Pending Administration Review': 1,
  'Returned to Employee': 1,
  'Pending Manager Approval': 2,
  'Returned by Manager': 2,
  'Approved': 3,
  'Rejected': 3,
};

/* ── Role helpers ──────────────────────────────────────────────────────────────── */

export interface WRUser {
  username: string;
  name: string;
  role: string;
  dept: string;
  managerUsername?: string;
}

/** Administration review scope: the Administration department + Super Admins. */
export function isWorkReportAdmin(user: WRUser | null): boolean {
  if (!user) return false;
  return user.role === 'Super Admin' || user.dept === 'Administration';
}

/** Manager approval scope (assigned manager decides; Super Admin may monitor only). */
export function isWorkReportManager(user: WRUser | null): boolean {
  return !!user && (user.role === 'Manager' || user.role === 'Super Admin');
}

/* ── Transition matrix ─────────────────────────────────────────────────────────── */

export type TransitionError =
  | 'invalid-action'         // unknown action
  | 'invalid-transition'     // action not allowed from current status
  | 'not-owner'              // employee action on someone else's report
  | 'not-employee-action'    // admin/manager-only action by employee
  | 'not-assigned-manager'   // manager action on a report assigned elsewhere
  | 'missing-reason'         // return/reject require a mandatory reason
  | 'invalid-status';        // status corrupted

/**
 * Validate a workflow action. Returns null when allowed, else the error code.
 * `report` may be a partial with the fields the check needs.
 */
export function validateTransition(
  report: Pick<EmployeeWorkReport, 'status' | 'empId' | 'managerUsername' | 'decidedAt'> & Partial<EmployeeWorkReport>,
  action: string,
  actor: WRUser | null,
  extra?: { comment?: string },
): TransitionError | null {
  if (!actor) return 'not-owner';
  const status = report.status;
  if (!status || !WR_STATUSES.includes(status)) return 'invalid-status';

  switch (action as WorkReportAction) {
    case 'submit':
    case 'resubmit': { // resubmit is validation-wise identical to submit
      if (status !== 'Draft' && status !== 'Returned to Employee' && status !== 'Returned by Manager') return 'invalid-transition';
      if (report.empId !== actor.username) return 'not-owner';
      return null;
    }
    case 'return': { // Administration returns to employee
      if (status !== 'Submitted' && status !== 'Pending Administration Review') return 'invalid-transition';
      if (!isWorkReportAdmin(actor)) return 'not-employee-action';
      if (!extra?.comment || !extra.comment.trim()) return 'missing-reason';
      return null;
    }
    case 'forward': { // Administration forwards to assigned Manager
      if (status !== 'Submitted' && status !== 'Pending Administration Review') return 'invalid-transition';
      if (!isWorkReportAdmin(actor)) return 'not-employee-action';
      return null;
    }
    case 'mark-reviewed': { // Administration marks submission as reviewed
      if (status !== 'Submitted' && status !== 'Pending Administration Review') return 'invalid-transition';
      if (!isWorkReportAdmin(actor)) return 'not-employee-action';
      return null;
    }
    case 'approve':
    case 'reject':
    case 'manager-return': {
      if (status !== 'Pending Manager Approval') return 'invalid-transition';
      if (!isWorkReportManager(actor)) return 'not-employee-action';
      if (actor.role !== 'Super Admin' && report.managerUsername !== actor.username) return 'not-assigned-manager';
      if ((action === 'reject' || action === 'manager-return') && (!extra?.comment || !extra.comment.trim())) return 'missing-reason';
      return null;
    }
    default:
      return 'invalid-action';
  }
}

/** Status produced by a successful action. */
export function nextStatusAfter(action: WorkReportAction, current: WorkReportStatus): WorkReportStatus {
  switch (action) {
    case 'submit':
    case 'resubmit':
      return 'Pending Administration Review';
    case 'return':
      return 'Returned to Employee';
    case 'forward':
      return 'Pending Manager Approval';
    case 'mark-reviewed':
      return current; // stays in review, flagged as reviewed
    case 'approve':
      return 'Approved';
    case 'reject':
      return 'Rejected';
    case 'manager-return':
      return 'Returned by Manager';
  }
}

/* ── Content validation ────────────────────────────────────────────────────────── */

export const WR_REQUIRED_TEXT_FIELDS = ['responsibilities', 'activities', 'achievements', 'pending'] as const;

/** Returns a list of field labels still missing before submission. */
export function missingSubmissionFields(
  report: Pick<EmployeeWorkReport, 'responsibilities' | 'activities' | 'achievements' | 'pending' | 'planned' | 'attachments'>,
  config: Pick<WorkReportConfig, 'requireAttachments' | 'requirePlanned'>,
  periodType?: WorkReportPeriodType,
): string[] {
  const missing: string[] = [];
  /* A daily report needs only the work done today; the corporate weekly and
     monthly reports keep their four required sections. */
  if (periodType === 'daily') {
    if (!String(report.activities || '').trim()) missing.push('Completed work');
    return missing;
  }
  for (const f of WR_REQUIRED_TEXT_FIELDS) {
    if (!String(report[f] || '').trim()) missing.push({ responsibilities: 'Key Responsibilities & Tasks Completed', activities: 'Work Activities & Progress', achievements: 'Achievements & Deliverables', pending: 'Pending Tasks & Incomplete Activities' }[f]);
  }
  if (config.requirePlanned && !String(report.planned || '').trim()) missing.push('Planned Activities for Next Period');
  if (config.requireAttachments && !(report.attachments || []).length) missing.push('Supporting Attachment');
  return missing;
}

export const WR_ALLOWED_ATTACHMENT_EXT = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'jpg', 'jpeg', 'png', 'webp', 'txt'] as const;
export const WR_MAX_ATTACHMENT_BYTES = 1024 * 1024; // 1 MB per file, mirroring FileUpload

export function validateAttachments(attachments: WorkReportAttachment[], config: Pick<WorkReportConfig, 'maxAttachments'>): string[] {
  const errors: string[] = [];
  const max = Math.max(1, Math.min(10, config?.maxAttachments || 10));
  if ((attachments || []).length > max) errors.push(`More than ${max} attachments`);
  for (const a of attachments || []) {
    const ext = (a.name.split('.').pop() || '').toLowerCase();
    if (!WR_ALLOWED_ATTACHMENT_EXT.includes(ext as (typeof WR_ALLOWED_ATTACHMENT_EXT)[number])) errors.push(`Unsupported file type: ${a.name}`);
    if (a.size > WR_MAX_ATTACHMENT_BYTES) errors.push(`File too large (>1 MB): ${a.name}`);
  }
  return errors;
}

/* ── Reporting periods ─────────────────────────────────────────────────────────── */

/** ISO week number for a date. */
export function isoWeekNumber(d: Date): number {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = date.getUTCDay() || 7; // Mon=1…Sun=7
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
}

function shiftTz(d: Date, tzOffsetMinutes: number): Date {
  return new Date(d.getTime() + tzOffsetMinutes * 60000);
}

/**
 * Reporting period for the current in-progress period.
 * Uses the organization's configured calendar & timezone, not the server's.
 * Weekly: Mon-Sun. Monthly: calendar month. Quarterly: calendar quarter. Yearly: calendar year.
 */
export function periodFor(
  periodType: WorkReportPeriodType,
  now: Date = new Date(),
  timezone: string = 'Asia/Dubai',
): { periodKey: string; periodLabel: string; periodStart: string; periodEnd: string } {
  // Fixed-offset map for the common org zones (calendar math only).
  const tzOffsets: Record<string, number> = { 'Asia/Dubai': 4 * 60, 'Asia/Riyadh': 3 * 60, 'Asia/Qatar': 3 * 60, 'UTC': 0, 'Europe/London': 0 };
  const offMin = tzOffsets[timezone] ?? 0;
  const local = shiftTz(now, offMin); // shift so its UTC wall clock == org wall clock

  const monthName = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const fmt = (d: Date) => `${String(d.getUTCDate()).padStart(2, '0')} ${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getUTCMonth()]} ${d.getUTCFullYear()}`;

  if (periodType === 'daily') {
    const day = `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, '0')}-${String(local.getUTCDate()).padStart(2, '0')}`;
    return {
      periodKey: day,
      periodLabel: `${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][local.getUTCMonth()]} ${local.getUTCDate()}, ${local.getUTCFullYear()}`,
      periodStart: day,
      periodEnd: day,
    };
  }

  if (periodType === 'weekly') {
    const dow = local.getUTCDay() || 7; // Mon=1..Sun=7
    const monday = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - (dow - 1)));
    const sunday = new Date(monday.getTime() + 6 * 86400000);
    const week = isoWeekNumber(local);
    return {
      periodKey: `${monday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`,
      periodLabel: `Week ${week} - ${fmt(monday)} to ${fmt(sunday)}`,
      periodStart: monday.toISOString().slice(0, 10),
      periodEnd: sunday.toISOString().slice(0, 10),
    };
  }

  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();

  if (periodType === 'monthly') {
    const first = new Date(Date.UTC(y, m, 1));
    const last = new Date(Date.UTC(y, m + 1, 0));
    return {
      periodKey: `${y}-${String(m + 1).padStart(2, '0')}`,
      periodLabel: `${monthName[m]} ${y}`,
      periodStart: first.toISOString().slice(0, 10),
      periodEnd: last.toISOString().slice(0, 10),
    };
  }

  if (periodType === 'quarterly') {
    const q = Math.floor(m / 3) + 1; // 1..4
    const qStartMonth = (q - 1) * 3;
    const first = new Date(Date.UTC(y, qStartMonth, 1));
    const last = new Date(Date.UTC(y, qStartMonth + 3, 0));
    const qNames = ['Q1 (Jan-Mar)', 'Q2 (Apr-Jun)', 'Q3 (Jul-Sep)', 'Q4 (Oct-Dec)'];
    return {
      periodKey: `${y}-Q${q}`,
      periodLabel: `${qNames[q - 1]} ${y}`,
      periodStart: first.toISOString().slice(0, 10),
      periodEnd: last.toISOString().slice(0, 10),
    };
  }

  // yearly
  const first = new Date(Date.UTC(y, 0, 1));
  const last = new Date(Date.UTC(y, 11, 31));
  return {
    periodKey: `${y}`,
    periodLabel: `Year ${y}`,
    periodStart: first.toISOString().slice(0, 10),
    periodEnd: last.toISOString().slice(0, 10),
  };
}

/** Deadline date (ISO) for a currently-open period per configuration. */
export function periodDeadline(
  periodType: WorkReportPeriodType,
  periodStart: string,
  config: Pick<WorkReportConfig, 'weeklyDeadlineDay' | 'monthlyDeadlineDay' | 'quarterlyDeadlineDay' | 'yearlyDeadlineDay' | 'deadlineHour'>,
): string {
  const start = new Date(periodStart + 'T00:00:00Z');
  const hour = Math.max(0, Math.min(23, config.deadlineHour ?? 17));
  if (periodType === 'daily') {
    /* The day's report is due at the end of that same day. */
    const due = new Date(start.getTime());
    due.setUTCHours(23, 0, 0, 0);
    return due.toISOString();
  }
  if (periodType === 'weekly') {
    // Due on the configured weekday of the NEXT week (submit last week by e.g. Monday 17:00)
    const day = Math.max(1, Math.min(7, config.weeklyDeadlineDay ?? 1)); // 1=Mon..7=Sun
    const due = new Date(start.getTime() + (7 + (day - 1)) * 86400000);
    due.setUTCHours(hour, 0, 0, 0);
    return due.toISOString();
  }
  if (periodType === 'monthly') {
    // Due on the configured day of the FOLLOWING month
    const day = Math.max(1, Math.min(28, config.monthlyDeadlineDay ?? 10));
    const due = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, day, hour, 0, 0, 0));
    return due.toISOString();
  }
  if (periodType === 'quarterly') {
    // periodStart is the first day of the quarter. Due on configured day of the month AFTER the quarter ends.
    const qStartMonth = start.getUTCMonth(); // 0,3,6,9
    const day = Math.max(1, Math.min(28, config.quarterlyDeadlineDay ?? 10));
    const due = new Date(Date.UTC(start.getUTCFullYear(), qStartMonth + 3, day, hour, 0, 0, 0));
    return due.toISOString();
  }
  // yearly: due on configured day of January of the following year
  const day = Math.max(1, Math.min(28, config.yearlyDeadlineDay ?? 20));
  const due = new Date(Date.UTC(start.getUTCFullYear() + 1, 0, day, hour, 0, 0, 0));
  return due.toISOString();
}

/** True when the open period's deadline has passed without a submission. */
export function isOverdueFor(
  periodType: WorkReportPeriodType,
  periodStart: string,
  config: Pick<WorkReportConfig, 'weeklyDeadlineDay' | 'monthlyDeadlineDay' | 'quarterlyDeadlineDay' | 'yearlyDeadlineDay' | 'deadlineHour'>,
  now: Date = new Date(),
): boolean {
  return now.getTime() > new Date(periodDeadline(periodType, periodStart, config)).getTime();
}

/* ── Duplicate prevention ──────────────────────────────────────────────────────── */

/**
 * Duplicate = another ACTIVE report (non-Draft, different record) with the
 * same employee + period type + period key.
 */
export function findDuplicate(
  list: Pick<EmployeeWorkReport, 'id' | 'empId' | 'periodType' | 'periodKey' | 'status'>[],
  candidate: { empId: string; periodType: WorkReportPeriodType; periodKey: string; excludeId?: string },
): { id: string; reportNo: string } | null {
  const dup = list.find(r =>
    r.empId === candidate.empId &&
    r.periodType === candidate.periodType &&
    r.periodKey === candidate.periodKey &&
    r.id !== (candidate.excludeId || '') &&
    r.status !== 'Draft'
  );
  return dup ? { id: dup.id, reportNo: (dup as EmployeeWorkReport).reportNo || '' } : null;
}

/* ── Report numbering ──────────────────────────────────────────────────────────── */

export function nextReportNo(existing: { reportNo: string }[], year: number): string {
  const prefix = `WR-${year}-`;
  const max = existing.reduce((acc, r) => {
    if (!r.reportNo.startsWith(prefix)) return acc;
    const n = parseInt(r.reportNo.slice(prefix.length), 10);
    return isNaN(n) ? acc : Math.max(acc, n);
  }, 0);
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

/* ── History helpers ───────────────────────────────────────────────────────────── */

export function historyEntry(
  action: string,
  actor: WRUser,
  comment: string,
  visibility: 'all' | 'internal' = 'all',
  now: Date = new Date(),
): WorkReportHistoryEntry {
  return {
    id: `H-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    stage: 0, // caller overwrites with stage-after if needed
    action,
    actor: actor.username,
    actorName: actor.name,
    actorRole: actor.role,
    comment: (comment || '').trim(),
    date: now.toISOString(),
    visibility,
  };
}

/* ── Analytics ─────────────────────────────────────────────────────────────────── */

export interface WorkReportAnalyticsFilter {
  from?: string;      // YYYY-MM-DD inclusive, on periodStart
  to?: string;
  dept?: string;      // '' = all
  empId?: string;     // '' = all
  manager?: string;   // username or ''
  periodType?: WorkReportPeriodType | 'all';
}

export interface WorkReportAnalytics {
  total: number;
  weekly: number;
  monthly: number;
  pendingAdmin: number;
  pendingManager: number;
  approved: number;
  rejected: number;
  returned: number;
  drafts: number;
  avgAdminReviewHours: number | null;   // submitted → forwarded
  avgManagerDecisionHours: number | null; // forwarded → decided
  deptCompliance: { dept: string; total: number; submitted: number }[];
}

export function computeAnalytics(
  reports: EmployeeWorkReport[],
  employees: { dept: string; status?: string }[],
  filter: WorkReportAnalyticsFilter = {},
): WorkReportAnalytics {  const list = reports.filter(r => {
    if (filter.from && r.periodStart < filter.from) return false;
    if (filter.to && r.periodStart > filter.to) return false;
    if (filter.dept && r.empDept !== filter.dept) return false;
    if (filter.empId && r.empId !== filter.empId) return false;
    if (filter.manager && r.managerUsername !== filter.manager) return false;
    if (filter.periodType && filter.periodType !== 'all' && r.periodType !== filter.periodType) return false;
    return true;
  });

  const hours = (from: string | null | undefined, to: string | null | undefined, upper?: string | null | undefined): number | null => {
    if (!from || !to) return null;
    if (upper && !upper) return null;
    const ms = new Date(upper || to).getTime() - new Date(from).getTime();
    return ms > 0 ? Math.round((ms / 3600000) * 10) / 10 : null;
  };

  const adminTimes = list.filter(r => r.forwardedAt && (r.firstSubmittedAt || r.submittedAt))
    .map(r => hours(r.firstSubmittedAt || r.submittedAt, r.forwardedAt))
    .filter((n): n is number => n !== null);
  const mgrTimes = list.filter(r => r.forwardedAt && r.decidedAt)
    .map(r => hours(r.forwardedAt, r.decidedAt))
    .filter((n): n is number => n !== null);

  const deptFor = (r: Pick<EmployeeWorkReport, 'empDept'>) => r.empDept;
  const filledDepts = [...new Set([...list.map(deptFor), ...employees.filter(e => !e.status || e.status === 'Active').map(e => e.dept)])]
    .filter(Boolean);

  return {
    total: list.length,
    weekly: list.filter(r => r.periodType === 'weekly').length,
    monthly: list.filter(r => r.periodType === 'monthly').length,
    pendingAdmin: list.filter(r => r.status === 'Submitted' || r.status === 'Pending Administration Review').length,
    pendingManager: list.filter(r => r.status === 'Pending Manager Approval').length,
    approved: list.filter(r => r.status === 'Approved').length,
    rejected: list.filter(r => r.status === 'Rejected').length,
    returned: list.filter(r => r.status === 'Returned to Employee' || r.status === 'Returned by Manager').length,
    drafts: list.filter(r => r.status === 'Draft').length,
    avgAdminReviewHours: adminTimes.length ? Math.round((adminTimes.reduce((s, n) => s + n, 0) / adminTimes.length) * 10) / 10 : null,
    avgManagerDecisionHours: mgrTimes.length ? Math.round((mgrTimes.reduce((s, n) => s + n, 0) / mgrTimes.length) * 10) / 10 : null,
    deptCompliance: filledDepts.map(dept => ({
      dept,
      total: employees.filter(e => e.dept === dept && (!e.status || e.status === 'Active')).length,
      submitted: [...new Set(list.filter(r => deptFor(r) === dept && r.status !== 'Draft').map(r => r.empId))].length,
    })),
  };
}

/** Employees (within filter) with no submitted report covering the open period. */
export function missingSubmissions(
  reports: EmployeeWorkReport[],
  employees: { id: string; username?: string; name: string; dept: string; status?: string }[],
  open: Partial<Record<WorkReportPeriodType, { periodKey: string }>>,
  opts: { dept?: string; manager?: string } = {},
): { empId: string; empName: string; dept: string; periodType: WorkReportPeriodType; periodKey: string }[] {
  const out: { empId: string; empName: string; dept: string; periodType: WorkReportPeriodType; periodKey: string }[] = [];
  const empIdOf = (e: { id: string; username?: string }) => e.username || e.id;
  const active = employees.filter(e => (!e.status || e.status === 'Active') && (!opts.dept || e.dept === opts.dept));
  (['weekly', 'monthly', 'quarterly', 'yearly'] as WorkReportPeriodType[]).forEach(pt => {
    const key = open[pt]?.periodKey;
    if (!key) return;
    const submittedIds = new Set(reports.filter(r => r.periodType === pt && r.periodKey === key && r.status !== 'Draft').map(r => r.empId));
    active.forEach(e => {
      const id = empIdOf(e);
      if (!submittedIds.has(id)) out.push({ empId: id, empName: e.name, dept: e.dept, periodType: pt, periodKey: key });
    });
  });
  return out;
}
