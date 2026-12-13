/**
 * Employee Weekly & Monthly Reporting — "My Work Reports"
 *
 * A dedicated employee report type set, separate from the existing
 * daily task-tracking WorkReport. Covers the full lifecycle:
 * Draft → Submitted → Administration review → Manager approval.
 */

export type WorkReportPeriodType = 'weekly' | 'monthly' | 'quarterly' | 'yearly';

export type WorkReportStatus =
  | 'Draft'
  | 'Submitted'
  | 'Pending Administration Review'
  | 'Returned to Employee'
  | 'Pending Manager Approval'
  | 'Returned by Manager'
  | 'Approved'
  | 'Rejected';

export type WorkReportAction =
  | 'submit'
  | 'return'
  | 'forward'
  | 'mark-reviewed'
  | 'approve'
  | 'reject'
  | 'manager-return'
  | 'resubmit';

/** One immutable workflow event on a report. */
export interface WorkReportHistoryEntry {
  id: string;
  stage: number;
  action: string;          // e.g. 'Submitted', 'Returned to Employee', 'Forwarded to Manager'
  actor: string;           // username
  actorName: string;
  actorRole: string;
  comment: string;
  date: string;            // ISO timestamp
  /** 'internal' entries are visible to Administration/Managers only. */
  visibility: 'all' | 'internal';
}

export interface WorkReportAttachment {
  name: string;
  size: number;
  type: string;
  data?: string;           // data URL (validated client-side, enforced server-side)
}

export interface EmployeeWorkReport {
  id: string;
  reportNo: string;                          // WR-2026-0001
  periodType: WorkReportPeriodType;
  periodKey: string;                         // '2026-W29' / '2026-07'
  periodLabel: string;                       // 'Week 29 · 13 Jul – 19 Jul 2026' / 'July 2026'
  periodStart: string;                       // YYYY-MM-DD
  periodEnd: string;                         // YYYY-MM-DD
  // Employee identity (snapshot at submission)
  empId: string;                             // username
  empName: string;
  empDept: string;
  designation: string;
  managerUsername: string;                   // assigned approver
  managerName: string;
  // Content
  responsibilities: string;                  // Key responsibilities & tasks completed
  activities: string;                        // Work activities & progress
  achievements: string;                      // Achievements & deliverables
  pending: string;                           // Pending tasks & incomplete activities
  challenges: string;                        // Challenges or issues encountered
  planned: string;                           // Planned activities for next period
  support: string;                           // Support or resources required
  remarks: string;                           // Additional remarks
  attachments: WorkReportAttachment[];
  // Workflow
  status: WorkReportStatus;
  history: WorkReportHistoryEntry[];
  /** Internal Administration review notes (not edited by employee). */
  adminReviewedAt?: string | null;
  adminReviewedBy?: string | null;
  adminComments?: string;
  /** Submission timestamps (resubmissions append; revisions keep originals). */
  submittedAt?: string | null;
  firstSubmittedAt?: string | null;
  lastSubmittedAt?: string | null;
  forwardedAt?: string | null;
  decidedAt?: string | null;
  decisionBy?: string | null;
  returnReason?: string;                     // mandatory when returned
  revisionCount: number;                     // how many times it was returned & resubmitted
  // Metadata
  createdAt: string;
  updatedAt: string;
}

/** Super-Admin-configurable reporting settings. */
export interface WorkReportConfig {
  id: 'default';
  weeklyDeadlineDay: number;       // 1 (Mon) … 7 (Sun) — submit previous week by this weekday
  monthlyDeadlineDay: number;       // 1..28 - submit previous month by this day of month
  quarterlyDeadlineDay: number;     // 1..28 - submit previous quarter by this day of the following quarter's first month
  yearlyDeadlineDay: number;        // 1..28 - submit previous year by this day of January
  deadlineHour: number;            // 0–23 (org timezone)
  timezone: string;                // IANA or fixed-offset area, default Asia/Dubai
  requireAttachments: boolean;
  requirePlanned: boolean;
  remindersEnabled: boolean;
  remindDaysBefore: number;        // reminder N days before deadline
  maxAttachments: number;
  updatedAt: string;
  updatedBy?: string;
}

export const WORK_REPORT_STATUS_COLORS: Record<WorkReportStatus, string> = {
  'Draft': '#6B7280',
  'Submitted': '#005172',
  'Pending Administration Review': '#C98A1B',
  'Returned to Employee': '#B4432E',
  'Pending Manager Approval': '#4B471A',
  'Returned by Manager': '#B4432E',
  'Approved': '#2E8B57',
  'Rejected': '#C0392B',
};

export const WORK_REPORT_ACTIONS = ['submit', 'return', 'forward', 'mark-reviewed', 'approve', 'reject', 'manager-return', 'resubmit'] as const;
