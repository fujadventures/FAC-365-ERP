import { parseProjectJson } from '@/lib/project-workspace';
import { buildProjectCloseout, closeoutFinance } from '@/lib/project-closeout';
import { projectBudgetGate } from '@/lib/project-finance';
import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb, queryAll, queryById, upsert, saveDb } from '@/lib/db';
import { bumpDataStamp } from '@/app/api/sync/store';
import { getSettings } from '@/lib/settings-store';
import { departmentApiDenial, normalizeAccess } from '@/lib/access-policy';
import { dubaiDate } from '@/lib/department-kpis';
import { writeAudit } from '@/lib/audit-store';
import { pickApprover } from '@/lib/approval-engine';
import {
  applyAction, normalizeConfig, projectRolesForUser, projectReviewerActions, currentStageId, statusForStage,
  type WorkflowAction,
} from '@/lib/project-workflow';
import type { Project, ProjectWorkflowStep } from '@/types';

export const dynamic = 'force-dynamic';

const ALLOWED_ACTIONS: WorkflowAction[] = [
  'Submit', 'Resubmit', 'Approve', 'Reject', 'Return', 'Request Clarification',
  'Hold', 'Resume', 'Cancel', 'Start Planning', 'Start Execution',
  'Submit Closure', 'Approve Closure', 'Return Closure',
  'Delegate', 'Reassign', 'Escalate',
  'Submit Budget Increase', 'Approve Budget Increase', 'Reject Budget Increase',
];

function readHistory(value: unknown): ProjectWorkflowStep[] {
  try {
    const history = typeof value === 'string' ? JSON.parse(value) : value;
    return Array.isArray(history) ? history : [];
  } catch { return []; }
}

function workflowConfig(settings: Awaited<ReturnType<typeof getSettings>>) {
  try { return normalizeConfig(JSON.parse(settings.projectWorkflowConfig || 'null')); }
  catch { return normalizeConfig(undefined); }
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const [db, settings] = await Promise.all([getDb(), getSettings()]);
  const config = workflowConfig(settings);
  const actor = { name: auth.user.name || auth.username, username: auth.username, role: auth.user.role || '', dept: auth.user.dept || '', roles: projectRolesForUser(auth.user) };
  const fields = [
    'id', 'name', 'dept', 'status', 'workflowStage', 'currentApprover', 'submittedBy', 'pm',
    'delegatedTo', 'delegatedUntil', 'assignedApprover', 'approverDueDate', 'escalationLevel',
    'estimatedBudget', 'budget', 'currency', 'budgetBreakdown', 'fundingSource', 'costType',
    'procurementRequired', 'procurementNotes', 'strategicAlignment', 'objectives', 'startDate', 'endDate',
  ];
  const scopedReviewer = Boolean(departmentApiDenial(auth.user, '/api/projects/workflow-config'));
  const queue = queryAll(db, 'projects').flatMap(row => {
    const project = row as unknown as Project;
    const actions = projectReviewerActions(project, actor, config, scopedReviewer);
    if (!actions.length || row.isDeleted) return [];
    return [{
      project: { ...Object.fromEntries(fields.map(key => [key, row[key]])), workflowHistory: readHistory(row.workflowHistory) },
      actions,
    }];
  });
  return NextResponse.json(queue);
}

/**
 * Server-side project workflow guard. Validates the transition against the
 * configured workflow, records the review + audit trail, and updates the
 * project. This prevents users from bypassing the workflow by editing status.
 */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request body' }, { status: 400 });
  }

  const projectId = String(body.projectId || '').trim();
  const action = String(body.action || '').trim() as WorkflowAction;
  const reason = String(body.reason || '');
  const comment = String(body.comment || '').trim().slice(0, 4000);
  const delegateTo = String(body.delegateTo || '');
  const amount = Number(body.amount) || 0;

  if (!projectId) return NextResponse.json({ ok: false, error: 'projectId is required' }, { status: 400 });
  if (!ALLOWED_ACTIONS.includes(action)) return NextResponse.json({ ok: false, error: `Unknown action: ${action}` }, { status: 400 });

  const [db, settings] = await Promise.all([getDb(), getSettings()]);
  const row = queryById(db, 'projects', projectId);
  if (!row || row.isDeleted) return NextResponse.json({ ok: false, error: 'Project not found' }, { status: 404 });
  const config = workflowConfig(settings);
  const threshold = Number(settings.projectApprovalThreshold) || 0;
  const slaDays = Number(settings.projectApprovalSlaDays) || 0;

  const actor = {
    name: auth.user.name || auth.username,
    role: auth.user.role || '',
    dept: auth.user.dept || '',
    roles: projectRolesForUser(auth.user),
    username: auth.username,
  };

  const project = row as unknown as Project;
  const scopedReviewer = Boolean(departmentApiDenial(auth.user, '/api/projects/workflow-config'));
  let actions = projectReviewerActions(project, actor, config, scopedReviewer);
  const decision = ['Approve', 'Reject', 'Return', 'Request Clarification'].includes(action);
  /* Out of office: someone covering an approver (dated delegation in Approvals) may decide
     with that approver's authority, never on a project the approver or the cover raised or manages.
     The review and the activity line say who acted on whose behalf. */
  const me = [auth.username, auth.user.name].map(normalizeAccess).filter(Boolean);
  const ownsProject = [project.submittedBy, project.pm].some(x => !!x && me.includes(normalizeAccess(x)));
  if (decision && !actions.includes(action) && !ownsProject) {
    const reviewerActor = (p: { username: string; name?: string; role?: string; dept?: string }) => ({
      name: p.name || p.username, username: p.username, role: p.role || '', dept: p.dept || '', roles: projectRolesForUser(p),
    });
    const pick = await pickApprover({ ...auth.user, username: auth.username },
      p => projectReviewerActions(project, reviewerActor(p), config, Boolean(departmentApiDenial(p, '/api/projects/workflow-config'))).includes(action),
      [project.submittedBy, project.pm]);
    if (pick?.onBehalfOf) {
      const covered = reviewerActor(pick.profile);
      actions = projectReviewerActions(project, covered, config, Boolean(departmentApiDenial(pick.profile, '/api/projects/workflow-config')));
      Object.assign(actor, { roles: covered.roles, role: covered.role, dept: covered.dept, name: `${actor.name} on behalf of ${covered.name}` });
    }
  }
  const owner = !!project.pm && [actor.name, actor.username].map(normalizeAccess).includes(normalizeAccess(project.pm));
  const ownerAction = owner && ['Submit', 'Resubmit', 'Start Planning', 'Start Execution', 'Submit Closure'].includes(action);
  if ((decision || scopedReviewer && !ownerAction) && !actions.includes(action)) {
    return NextResponse.json({ ok: false, error: 'This project action is outside your review queue.' }, { status: 403 });
  }
  const previousHistory = readHistory(row.workflowHistory);
  if (body.expectedStage !== currentStageId(project) || body.expectedStatus !== (project.status || '') ||
      body.expectedHistoryLength !== previousHistory.length) {
    return NextResponse.json({ ok: false, error: 'This project changed. Refresh before reviewing it.' }, { status: 409 });
  }
  const finance = action === 'Approve Closure' && currentStageId(project) === 'closure' &&
    actor.roles.includes('final-approver') ? closeoutFinance(db, row) : null;
  const evidence = Object.fromEntries(['finalDeliverables', 'acceptanceEvidence', 'lessonsLearned', 'sponsorSignOff']
    .flatMap(key => typeof (body.evidence as Record<string, unknown> | undefined)?.[key] === 'string'
      ? [[key, String((body.evidence as Record<string, unknown>)[key]).trim().slice(0, 4000)]] : []));
  const result = applyAction({
    project: { ...project, ...(finance ? { actualFinalCost: finance.total } : {}) },
    action, actor, config, threshold, reason, comment, delegateTo, amount, slaDays,
    budgetGate: projectBudgetGate(db, projectId, Number(row.approvedBudget ?? row.estimatedBudget ?? row.budget ?? 0)),
  });
  if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: 400 });

  if (action === 'Submit Closure') {
    if (!comment) return NextResponse.json({ ok: false, error: 'Enter the project outcome and handover details.' }, { status: 400 });
    Object.assign(result.patch || {}, evidence, { actualEndDate: project.actualEndDate || dubaiDate() });
  }

  // Closure checks run after the actor has passed workflow authorization.
  if (action === 'Approve Closure' || action === 'Submit Closure') {
    const projectTasks = queryAll(db, 'project_tasks').filter(task => task.projectId === projectId && !task.isDeleted);
    const milestones = queryAll(db, 'project_workspace_records')
      .filter(record => record.projectId === projectId && record.kind === 'milestone')
      .map(record => parseProjectJson<{ taskIds?: string[]; status?: string }>(record.data, {}));
    const openMilestone = milestones.some(milestone => milestone.taskIds?.length
      ? milestone.taskIds.some(id => !projectTasks.some(task => task.id === id && ['Done', 'Completed'].includes(String(task.status))))
      : milestone.status !== 'Completed');
    if (openMilestone) return NextResponse.json({ ok: false, error: 'Complete all project milestones before closing.' }, { status: 409 });
    const openCount = projectTasks.filter(task => !['Done', 'Completed'].includes(String(task.status))).length;
    if (openCount > 0) {
      return NextResponse.json({ ok: false, error: `Cannot close: ${openCount} task(s) are still open.` }, { status: 409 });
    }
  }

  if (action === 'Approve Closure') {
    if (!finance) return NextResponse.json({ ok: false, error: 'Final approver access is required.' }, { status: 403 });
    if (finance.committed > 0) return NextResponse.json({ ok: false, error: 'Settle open Finance commitments before closing the project.' }, { status: 409 });
    if (finance.required && !finance.signoff) {
      return NextResponse.json({ ok: false, error: 'Finance must sign off on the current project costs before closure.' }, { status: 409 });
    }
  }

  const now = new Date().toISOString();
  const fromStage = project.workflowStage || 'draft';
  const fromStatus = project.status || statusForStage(fromStage);

  // Append the step to the compact workflow history (stored as JSON text).
  const history = result.step ? [...previousHistory, result.step] : previousHistory;

  const patch: Record<string, unknown> = {
    ...(result.patch || {}),
    workflowHistory: JSON.stringify(history),
    updatedBy: actor.name,
  };

  // F6: capture the before/after values of every field this action changed.
  const prevValue: Record<string, unknown> = {};
  const newValue: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(result.patch || {})) {
    prevValue[k] = (row as Record<string, unknown>)[k] ?? null;
    newValue[k] = v ?? null;
  }

  const reviewId = `PRV-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  db.run('BEGIN');
  try {
    if (!upsert(db, 'projects', { id: projectId, ...patch })) throw new Error('Could not save project review.');
    db.run(
      `INSERT INTO project_reviews
       (id, projectId, stageId, stageName, action, actor, actorRole, reason, comment, fromStage, toStage, fromStatus, toStatus, date, prevValue, newValue)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [reviewId, projectId, result.step?.stage || fromStage, result.step?.stageName || fromStage, action,
        actor.name, actor.role, reason, comment, fromStage, result.toStage, fromStatus, result.toStatus, now,
        JSON.stringify(prevValue), JSON.stringify(newValue)]
    );
    if (action === 'Return Closure') db.run('DELETE FROM project_workspace_records WHERE id = ?', ['finance-closeout:' + projectId]);
    // An approved increase is not the ceiling Finance checked, so the budget
    // returns to Finance for verification and release before work may continue.
    if (action === 'Approve Budget Increase') db.run(
      "UPDATE project_finance_allocations SET status='Proposed', verifiedBy='', verifiedDate='', " +
      "releasedBy='', releasedDate='' WHERE projectId = ? AND status IN ('Verified', 'Released')", [projectId]);
    if (action === 'Approve Closure' && !upsert(db, 'project_workspace_records', {
      id: 'closeout-report:' + projectId, kind: 'closeout-report', recordId: projectId, projectId,
      data: buildProjectCloseout(db, { ...row, ...patch }, true), version: 1,
    })) throw new Error('Could not save the final report.');
    db.run('COMMIT');
  } catch (e) {
    db.run('ROLLBACK');
    console.error('[projects/review] review transaction failed', e);
    return NextResponse.json({ ok: false, error: 'Could not record the review.' }, { status: 500 });
  }

  saveDb();
  bumpDataStamp('projects', 'project_reviews');

  await writeAudit({
    action: `project.${action.toLowerCase().replace(/\s+/g, '_')}`,
    actor: auth.username,
    module: 'projects',
    target: projectId,
    details: `${action}: ${fromStage} → ${result.toStage}${reason ? ` (${reason})` : ''}`,
    ip: req.headers.get('x-forwarded-for') || '',
  });

  // Email notification to the next approver
  if (result.nextApprover) {
    const nextRoleLabel: Record<string, string> = {
      'dept-manager': 'Department Manager', 'finance-reviewer': 'Finance Reviewer',
      'strategic-reviewer': 'Strategic Reviewer', 'final-approver': 'Final Approver',
    };
    const nextRole = nextRoleLabel[result.nextApprover] || result.nextApprover;
    const projectLink = `${process.env.NEXT_PUBLIC_APP_URL || ''}/?module=projects`;
    try {
      await fetch(`${process.env.NEXT_PUBLIC_APP_URL || ''}/api/email/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: [`${result.nextApprover}@erp.local`],
          subject: `[ERP] Project ${project.name || projectId} needs your approval`,
          html: `<p>Hello ${nextRole},</p><p>Project <strong>${project.name || projectId}</strong> is now awaiting your review at the <em>${result.toStage}</em> stage.</p><p><a href="${projectLink}">View in ERP</a></p>`,
        }),
      });
    } catch { /* email failure should not block the workflow */ }
  }

  return NextResponse.json({
    ok: true,
    toStage: result.toStage,
    toStatus: result.toStatus,
    nextApprover: result.nextApprover || '',
    patch: { ...patch, workflowHistory: history },
    review: { id: reviewId, stageId: result.step?.stage || fromStage, stageName: result.step?.stageName || fromStage, projectId, action, actor: actor.name, actorRole: actor.role, reason, comment, fromStage, toStage: result.toStage, fromStatus, toStatus: result.toStatus, date: now },
  });
}
