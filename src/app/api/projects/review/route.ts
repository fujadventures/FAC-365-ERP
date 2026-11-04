import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf } from '@/lib/auth';
import { getDb, queryById, upsert, saveDb } from '@/lib/db';
import { bumpDataStamp } from '@/app/api/sync/store';
import { getSettings } from '@/lib/settings-store';
import { writeAudit } from '@/lib/audit-store';
import {
  applyAction, normalizeConfig, projectRolesForUser, statusForStage,
  type WorkflowAction,
} from '@/lib/project-workflow';
import type { Project, ProjectWorkflowStep } from '@/types';

export const dynamic = 'force-dynamic';

const ALLOWED_ACTIONS: WorkflowAction[] = [
  'Submit', 'Resubmit', 'Approve', 'Reject', 'Return', 'Request Clarification',
  'Hold', 'Resume', 'Cancel', 'Start Planning', 'Start Execution',
  'Submit Closure', 'Approve Closure',
  'Delegate', 'Reassign', 'Escalate',
  'Submit Budget Increase', 'Approve Budget Increase', 'Reject Budget Increase',
];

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
  const comment = String(body.comment || '');
  const delegateTo = String(body.delegateTo || '');
  const amount = Number(body.amount) || 0;

  if (!projectId) return NextResponse.json({ ok: false, error: 'projectId is required' }, { status: 400 });
  if (!ALLOWED_ACTIONS.includes(action)) return NextResponse.json({ ok: false, error: `Unknown action: ${action}` }, { status: 400 });

  const db = await getDb();
  const row = queryById(db, 'projects', projectId);
  if (!row) return NextResponse.json({ ok: false, error: 'Project not found' }, { status: 404 });
  const settings = await getSettings();
  let configRaw: unknown = null;
  try { configRaw = settings.projectWorkflowConfig ? JSON.parse(settings.projectWorkflowConfig) : null; } catch { configRaw = null; }
  const config = normalizeConfig(configRaw || undefined);
  const threshold = Number(settings.projectApprovalThreshold) || 0;
  const slaDays = Number(settings.projectApprovalSlaDays) || 0;

  // F5/F7: closure cannot be approved while work items are still open.
  if (action === 'Approve Closure') {
    try {
      const r = db.exec(`SELECT COUNT(*) AS n FROM project_tasks WHERE projectId = ? AND COALESCE(status, '') NOT IN ('Done', 'Completed')`, [projectId]);
      const openCount = r?.[0]?.values?.[0]?.[0] ? Number(r[0].values[0][0]) : 0;
      if (openCount > 0) {
        return NextResponse.json({ ok: false, error: `Cannot close: ${openCount} task(s) are still open.` }, { status: 400 });
      }
    } catch { /* table may be empty/absent */ }
  }

  const actor = {
    name: auth.user.name || auth.username,
    role: auth.user.role || '',
    dept: auth.user.dept || '',
    roles: projectRolesForUser(auth.user),
    username: auth.username,
  };

  const project = row as unknown as Project;
  const result = applyAction({
    project, action, actor, config, threshold, reason, comment, delegateTo, amount, slaDays,
  });
  if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: 400 });

  const now = new Date().toISOString();
  const fromStage = project.workflowStage || 'draft';
  const fromStatus = project.status || statusForStage(fromStage);

  // Append the step to the compact workflow history (stored as JSON text).
  let history: ProjectWorkflowStep[] = [];
  try { history = project.workflowHistory ? (typeof project.workflowHistory === 'string' ? JSON.parse(project.workflowHistory as unknown as string) : project.workflowHistory) : []; } catch { history = []; }
  if (result.step) history = [...history, result.step];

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

  const firstColumnOnly = { id: projectId, ...row, ...patch } as Record<string, unknown>;
  const ok = upsert(db, 'projects', firstColumnOnly);
  if (!ok) return NextResponse.json({ ok: false, error: 'Failed to persist project' }, { status: 500 });

  const reviewId = `PRV-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  try {
    db.run(
      `INSERT INTO project_reviews
       (id, projectId, stageId, stageName, action, actor, actorRole, reason, comment, fromStage, toStage, fromStatus, toStatus, date, prevValue, newValue)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [reviewId, projectId, result.step?.stage || fromStage, result.step?.stageName || fromStage, action,
        actor.name, actor.role, reason, comment, fromStage, result.toStage, fromStatus, result.toStatus, now,
        JSON.stringify(prevValue), JSON.stringify(newValue)]
    );
  } catch (e) {
    console.error('[projects/review] review insert failed', e);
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
    review: { id: reviewId, projectId, action, actor: actor.name, actorRole: actor.role, reason, comment, fromStage, toStage: result.toStage, fromStatus, toStatus: result.toStatus, date: now },
  });
}
