import { NextRequest, NextResponse } from 'next/server';
import { pickApprover } from '@/lib/approval-engine';
import { authenticateCsrf } from '@/lib/auth';
import { getDb, queryById, upsert, saveDb } from '@/lib/db';
import { bumpDataStamp } from '@/app/api/sync/store';
import { writeAudit } from '@/lib/audit-store';
import { hasOrganizationAccess, inDepartment, normalizeAccess } from '@/lib/access-policy';
import { parseProjectJson } from '@/lib/project-workspace';
import type { Project, ProjectChangeRequest } from '@/types';

export const dynamic = 'force-dynamic';

const TYPES = ['Scope', 'Schedule', 'Budget', 'Milestone', 'KPI'];

function newId(): string {
  return `PCR-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

const matchesActor = (actor: { username: string; name?: string }, identity: unknown) =>
  !!identity && [actor.username, actor.name].map(normalizeAccess).includes(normalizeAccess(identity));

function canManageProjectChange(actor: { username: string; name?: string; role?: string; dept?: string }, project: Project) {
  const fullAccess = hasOrganizationAccess(actor) || inDepartment(actor, 'Projects', 'Project Management');
  const team = parseProjectJson<unknown>(project.team, []);
  const members = Array.isArray(team) ? team : [];
  const isMember = matchesActor(actor, project.pm) || members.some((person) => matchesActor(actor, person));
  const isDeptManager = normalizeAccess(actor.role) === 'manager' && !!project.dept && inDepartment(actor, String(project.dept));
  return { fullAccess, isMember, isDeptManager };
}

/**
 * F4: change control. Creates a change request against a locked baseline and
 * lets an authorized reviewer approve/reject it. On approval the proposed
 * values are applied to the project and an immutable baseline-delta is stored.
 */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request body' }, { status: 400 });
  }

  const db = await getDb();
  const action = String(body.action || 'create');
  const actorName = auth.user.name || auth.username;

  if (action === 'create') {
    const projectId = String(body.projectId || '').trim();
    if (!projectId) return NextResponse.json({ ok: false, error: 'projectId is required' }, { status: 400 });
    const projectRow = queryById(db, 'projects', projectId);
    if (!projectRow) return NextResponse.json({ ok: false, error: 'Project not found' }, { status: 404 });
    const project = projectRow as unknown as Project;
    const access = canManageProjectChange({ ...auth.user, username: auth.username }, project);
    if (!(access.fullAccess || access.isMember || access.isDeptManager)) {
      return NextResponse.json({ ok: false, error: 'You do not have access to this project.' }, { status: 403 });
    }
    if (String(project.baselineLocked).toLowerCase() !== 'true') {
      return NextResponse.json({ ok: false, error: 'The project baseline is not locked yet; edit the project directly.' }, { status: 400 });
    }
    const type = String(body.type || 'Scope');
    if (!TYPES.includes(type)) return NextResponse.json({ ok: false, error: `Invalid change type: ${type}` }, { status: 400 });
    const title = String(body.title || '').trim();
    if (!title) return NextResponse.json({ ok: false, error: 'A change title is required.' }, { status: 400 });

    const original = JSON.stringify({
      startDate: project.startDate || '',
      endDate: project.endDate || '',
      budget: project.approvedBudget ?? project.budget ?? 0,
      scope: project.scope || '',
    });
    const proposed = JSON.stringify({
      startDate: String(body.proposedStartDate || ''),
      endDate: String(body.proposedEndDate || ''),
      budget: Number(body.proposedBudget) || 0,
    });

    const id = newId();
    const now = new Date().toISOString();
    db.run(
      `INSERT INTO project_change_requests
       (id, projectId, type, title, description, requestedBy, requestedAt,
        impactScope, impactSchedule, impactBudget, impactRisk,
        proposedStartDate, proposedEndDate, proposedBudget, originalValues, newValues,
        status, decidedBy, decidedAt, decisionReason)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [id, projectId, type, title, String(body.description || ''), actorName, now,
        String(body.impactScope || ''), String(body.impactSchedule || ''), String(body.impactBudget || ''), String(body.impactRisk || ''),
        String(body.proposedStartDate || ''), String(body.proposedEndDate || ''), Number(body.proposedBudget) || 0, original, proposed,
        'Pending', '', '', '']
    );
    // Reflect the pending count on the project (non-baseline field).
    upsert(db, 'projects', { id: projectId, ...projectRow, changeRequestCount: (Number(project.changeRequestCount) || 0) + 1 });
    saveDb();
    bumpDataStamp('project_change_requests', 'projects');

    await writeAudit({
      action: 'project.change_request_created',
      actor: auth.username,
      module: 'projects',
      target: projectId,
      details: `${type}: ${title}`,
      ip: req.headers.get('x-forwarded-for') || '',
    });
    return NextResponse.json({ ok: true, id });
  }

  if (action === 'decide') {
    const id = String(body.id || '').trim();
    const decision = String(body.decision || '');
    if (!['Approved', 'Rejected'].includes(decision)) return NextResponse.json({ ok: false, error: 'decision must be Approved or Rejected' }, { status: 400 });
    const crRow = queryById(db, 'project_change_requests', id);
    if (!crRow) return NextResponse.json({ ok: false, error: 'Change request not found' }, { status: 404 });
    const cr = crRow as unknown as ProjectChangeRequest;
    if (cr.status !== 'Pending') return NextResponse.json({ ok: false, error: 'This change request has already been decided.' }, { status: 400 });
    const projectRow = queryById(db, 'projects', cr.projectId);
    if (!projectRow) return NextResponse.json({ ok: false, error: 'Project not found' }, { status: 404 });
    const project = projectRow as unknown as Project;
    // No self-approval: whoever raised the change cannot decide it.
    if (auth.user.role !== 'Super Admin' && [auth.username, auth.user.name].map(v => String(v || '').toLowerCase()).includes(String(crRow.requestedBy || '').toLowerCase())) {
      return NextResponse.json({ ok: false, error: 'You cannot decide a change request you raised. Another manager must decide it.' }, { status: 403 });
    }
    // Out of office (B4b): a delegate may use the absent manager's authority,
    // never on a change that manager raised.
    const pick = await pickApprover({ ...auth.user, username: auth.username },
      p => (p.role === 'Super Admin' || p.role === 'Manager') && (() => { const a = canManageProjectChange(p, project); return a.fullAccess || a.isDeptManager; })(),
      [crRow.requestedBy, crRow.createdBy, crRow.submittedBy]);
    if (!pick) {
      return NextResponse.json({ ok: false, error: 'Only a manager with access to this project can decide this change request.' }, { status: 403 });
    }
    const reason = String(body.reason || '');
    if (decision === 'Rejected' && !reason.trim()) return NextResponse.json({ ok: false, error: 'A reason is required to reject.' }, { status: 400 });

    const now = new Date().toISOString();
    upsert(db, 'project_change_requests', { ...crRow, status: decision, decidedBy: actorName, decidedAt: now, decisionReason: reason });

    if (decision === 'Approved') {
      const pr = queryById(db, 'projects', cr.projectId);
      if (pr) {
        const project = pr as unknown as Project;
        const proposed = (() => { try { return JSON.parse(cr.newValues || '{}'); } catch { return {}; } })();
        const patch: Record<string, unknown> = {};
        if (proposed.startDate) patch.startDate = proposed.startDate;
        if (proposed.endDate) patch.endDate = proposed.endDate;
        if (Number(proposed.budget) > 0) { patch.budget = Number(proposed.budget); patch.approvedBudget = Number(proposed.budget); patch.budgetBaseline = Number(proposed.budget); }
        upsert(db, 'projects', { id: cr.projectId, ...pr, ...patch, baselineSetAt: now });
        // A changed ceiling has not been checked against Finance funds, so it
        // returns to Finance for verification and release before work continues.
        if (Object.hasOwn(patch, 'budget')) db.run(
          "UPDATE project_finance_allocations SET status='Proposed', verifiedBy='', verifiedDate='', " +
          "releasedBy='', releasedDate='' WHERE projectId = ? AND status IN ('Verified', 'Released')", [cr.projectId]);

        const reviewId = `PRV-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        try {
          db.run(
            `INSERT INTO project_reviews
             (id, projectId, stageId, stageName, action, actor, actorRole, reason, comment, fromStage, toStage, fromStatus, toStatus, date, prevValue, newValue)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            [reviewId, cr.projectId, project.workflowStage || '', 'Baseline Change', 'Change Request Approved',
              actorName, auth.user.role || '', reason, cr.title, project.workflowStage || '', project.workflowStage || '',
              project.status || '', project.status || '', now, cr.originalValues || '', cr.newValues || '']
          );
        } catch { /* review is best-effort */ }
      }
    }

    saveDb();
    bumpDataStamp('project_change_requests', 'projects', 'project_reviews');
    await writeAudit({
      action: `project.change_request_${decision.toLowerCase()}`,
      actor: auth.username,
      module: 'projects',
      target: cr.projectId,
      details: `${cr.type}: ${cr.title}${reason ? ` (${reason})` : ''}`,
      ip: req.headers.get('x-forwarded-for') || '',
    });
    return NextResponse.json({ ok: true, status: decision });
  }

  return NextResponse.json({ ok: false, error: `Unknown action: ${action}` }, { status: 400 });
}
