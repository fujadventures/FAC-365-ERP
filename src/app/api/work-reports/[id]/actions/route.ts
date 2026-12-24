/**
 * My Work Reports — guarded workflow actions.
 *
 * POST /api/work-reports/[id]/actions
 *   { action: 'submit' | 'resubmit' | 'return' | 'forward' | 'mark-reviewed'
 *            | 'approve' | 'reject' | 'manager-return', comment? }
 *
 * Every transition is validated server-side (role + owner + status + mandatory
 * comments). The client UI never decides permissions — this route enforces them.
 */
import { NextRequest, NextResponse } from 'next/server';
import { pickApprover } from '@/lib/approval-engine';
import { authenticateCsrf } from '@/lib/auth';
import { getReportById, upsertReport, getAllReports, hasActiveDuplicate, getWrConfig, assignedManagerFor } from '@/lib/work-report-store';
import {
  validateTransition, nextStatusAfter, WR_STAGE_OF, missingSubmissionFields,
  validateAttachments, findDuplicate, historyEntry, isWorkReportAdmin,
} from '@/lib/work-reports';
import { USERS } from '@/data/users';
import type { EmployeeWorkReport, WorkReportAction } from '@/types/work-reports';
import type { SystemUser } from '@/types';
import {
  triggerWorkReportSubmitted, triggerWorkReportReturned, triggerWorkReportForwarded,
  triggerWorkReportDecision,
} from '@/lib/email-triggers';
import { alertDailyDecision } from '@/lib/my-task-notify';

type WRAUser = { username: string; name: string; role: string; dept: string; managerUsername?: string };

function wrUser(u: SystemUser): WRAUser {
  return { username: u.username, name: u.name, role: u.role, dept: u.dept, managerUsername: u.managerUsername };
}

const VALID_ACTIONS: WorkReportAction[] = ['submit', 'resubmit', 'return', 'forward', 'mark-reviewed', 'approve', 'reject', 'manager-return'];

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const user = wrUser(auth.user);
  const { id } = await params;
  const report = await getReportById(id);
  if (!report) return NextResponse.json({ error: 'Report not found' }, { status: 404 });

  let body: { action?: string; comment?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request body' }, { status: 400 }); }
  const action = body?.action as WorkReportAction;
  if (!VALID_ACTIONS.includes(action)) return NextResponse.json({ error: 'Unknown action' }, { status: 400 });

  // ── validate the transition ────────────────────────────────────────────────
  let err = validateTransition(report, action, user, { comment: body.comment });
  // Out of office (B4b): the assigned manager's decision may be taken by the
  // person covering for them (never on that manager's own report).
  if (err && ['approve', 'reject', 'manager-return'].includes(action) && report.empId !== auth.username) {
    const pick = await pickApprover({ ...auth.user, username: auth.username },
      p => !validateTransition(report, action, wrUser(p as never), { comment: body.comment }), [report.empId], { module: 'Work Reports', id: report.id, money: false });
    if (pick) err = null;
  }
  if (err) {
    const messages: Record<string, string> = {
      'invalid-action': 'Unknown action',
      'invalid-transition': `Action "${action}" is not allowed while the report is "${report.status}"`,
      'not-owner': 'You can only act on your own reports',
      'not-employee-action': 'Your role cannot perform this action',
      'not-assigned-manager': 'Only the assigned Manager can decide on this report',
      'missing-reason': 'A reason / comment is required',
      'invalid-status': 'Report has an invalid status',
    };
    return NextResponse.json({ error: messages[err] || 'Action not allowed' }, { status: 403 });
  }

  // ── submit / resubmit: content + duplicate checks ─────────────────────────
  if (action === 'submit' || action === 'resubmit') {
    const cfg = await getWrConfig();
    const missing = missingSubmissionFields(report, cfg, report.periodType);
    if (missing.length) {
      return NextResponse.json({ error: `Complete the required fields before submitting: ${missing.join(', ')}` }, { status: 400 });
    }
    const attErrs = validateAttachments(report.attachments || [], cfg);
    if (attErrs.length) {
      return NextResponse.json({ error: `Attachment validation failed: ${attErrs.join('; ')}` }, { status: 400 });
    }
    const dup = await hasActiveDuplicate(report);
    if (dup) {
      return NextResponse.json({ error: `A ${report.periodType} report for this period already exists (${dup.reportNo})`, duplicate: dup }, { status: 409 });
    }
  }

  const nowIso = new Date().toISOString();
  const next: EmployeeWorkReport = { ...report, history: [...(report.history || [])] };
  const stageAfter = WR_STAGE_OF[nextStatusAfter(action, report.status)];

  const push = (actionLabel: string, comment: string, visibility: 'all' | 'internal' = 'all') => {
    const e = historyEntry(actionLabel, user, comment, visibility);
    e.stage = stageAfter;
    next.history.push(e);
  };

  switch (action) {
    case 'submit':
    case 'resubmit': {
      // Lock the employee snapshot; never overwrite previous workflow records.
      next.managerUsername = report.managerUsername || assignedManagerFor(report.empDept, report.empId, (USERS as SystemUser[]).find(u => u.username === report.empId)?.managerUsername || null).managerUsername;
      next.status = 'Pending Administration Review';
      const isRevision = report.status !== 'Draft';
      next.submittedAt = report.submittedAt || nowIso;
      next.firstSubmittedAt = report.firstSubmittedAt || nowIso;
      next.lastSubmittedAt = nowIso;
      next.history.push({ ...historyEntry(isRevision ? 'Resubmitted' : 'Submitted', user, body.comment || ''), stage: 1 });
      if (isRevision) next.revisionCount = (report.revisionCount || 0) + 1;
      break;
    }
    case 'mark-reviewed': {
      next.adminReviewedAt = nowIso;
      next.adminReviewedBy = user.username;
      next.adminComments = report.adminComments || body.comment || '';
      if (body.comment) next.adminComments = body.comment;
      push('Reviewed by Administration', body.comment || '', 'internal');
      break;
    }
    case 'forward': {
      next.status = 'Pending Manager Approval';
      next.forwardedAt = nowIso;
      // Ensure the assignment is up to date with the org hierarchy at forward time.
      const asg = assignedManagerFor(report.empDept, report.empId, (USERS as SystemUser[]).find(u => u.username === report.empId)?.managerUsername || null);
      next.managerUsername = asg.managerUsername;
      next.managerName = asg.managerName;
      push('Forwarded to Manager', body.comment || '');
      push(`Awaiting approval from ${asg.managerName}`, '', 'internal');
      break;
    }
    case 'return': {
      next.status = 'Returned to Employee';
      next.returnReason = (body.comment || '').trim();
      next.adminComments = body.comment || report.adminComments;
      push('Returned to Employee', next.returnReason);
      break;
    }
    case 'approve': {
      next.status = 'Approved';
      next.decidedAt = nowIso;
      next.decisionBy = user.username;
      push('Approved by Manager', body.comment || '');
      break;
    }
    case 'reject': {
      next.status = 'Rejected';
      next.decidedAt = nowIso;
      next.decisionBy = user.username;
      next.returnReason = (body.comment || '').trim();
      push('Rejected by Manager', next.returnReason);
      break;
    }
    case 'manager-return': {
      next.status = 'Returned by Manager';
      next.returnReason = (body.comment || '').trim();
      next.decidedAt = null;
      next.decisionBy = null;
      push('Returned by Manager for Revision', next.returnReason);
      break;
    }
  }
  next.updatedAt = nowIso;

  // Post-transition sanity: decided reports never go back to editable states silently.
  if ((action === 'approve' || action === 'reject') && report.decidedAt) {
    return NextResponse.json({ error: 'Report was already decided (concurrent action detected)' }, { status: 409 });
  }

  await upsertReport(next);

  // ── Notifications by email (fail-safe; never blocks the workflow) ──────────
  const emailSafe = (p: Promise<void>) => { p.catch(() => {}); };
  const periodText = next.periodLabel;
  if (action === 'submit' || action === 'resubmit') {
    emailSafe(triggerWorkReportSubmitted(next.empName, next.empDept, next.reportNo, next.periodType, periodText, nowIso));
  } else if (action === 'return') {
    emailSafe(triggerWorkReportReturned(next.empName, next.reportNo, periodText, next.returnReason || '', user.name, next.empId));
  } else if (action === 'forward') {
    emailSafe(triggerWorkReportForwarded(next.reportNo, next.periodType, periodText, next.empName, next.managerUsername));
  } else if (action === 'approve' || action === 'reject' || action === 'manager-return') {
    const decision = action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'returned';
    if (next.periodType === 'daily') {
      /* Daily reports go through the My Tasks alert path: it keeps one log and
         holds the email until the person is at work and not on leave. */
      emailSafe(alertDailyDecision(next, decision, user.name, next.returnReason || '').then(() => {}));
    } else {
      emailSafe(triggerWorkReportDecision(
        decision, next.empName, next.reportNo, periodText, user.name, next.returnReason || '', next.empId, nowIso,
      ));
    }
  }

  // Duplicate submission guard across different records (e.g. two open drafts
  // being submitted in parallel) — after-write re-check.
  if (action === 'submit' || action === 'resubmit') {
    const dup = findDuplicate(await getAllReports(), { empId: next.empId, periodType: next.periodType, periodKey: next.periodKey, excludeId: next.id });
    if (dup && !isWorkReportAdmin(user)) {
      // Roll this one back to Draft rather than double-committing.
      const rolled: EmployeeWorkReport = { ...report, status: 'Draft', updatedAt: nowIso };
      await upsertReport(rolled);
      return NextResponse.json({ error: `A ${next.periodType} report for this period already exists (${dup.reportNo})`, duplicate: dup }, { status: 409 });
    }
  }

  return NextResponse.json({ success: true, report: next });
}
