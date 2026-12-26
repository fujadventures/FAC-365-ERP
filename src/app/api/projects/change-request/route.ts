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

const TYPES = ['Scope', 'Schedule', 'Budget', 'Milestone', 'KPI', 'Quality'];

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

/** The date `days` after `date`; '' when the project has no end date yet. */
function shiftDate(date: unknown, days: number): string {
  const start = Date.parse(String(date || '').slice(0, 10));
  return Number.isFinite(start) ? new Date(start + days * 86400000).toISOString().slice(0, 10) : '';
}

/**
 * The proposed values. The Change Requests page sends the impact (extra AED,
 * extra days); the older form sends the new totals. An impact is kept as an
 * impact, so two open requests on one project add up instead of the second
 * approval overwriting the first.
 */
function proposal(body: Record<string, unknown>, project: Project) {
  const budgetNow = Number(project.approvedBudget ?? project.budget ?? 0) || 0;
  if (body.costImpact === undefined && body.timeImpact === undefined) {
    return { startDate: String(body.proposedStartDate || ''), endDate: String(body.proposedEndDate || ''), budget: Number(body.proposedBudget) || 0 };
  }
  const cost = Number(body.costImpact || 0);
  const days = Number(body.timeImpact || 0);
  if (!Number.isFinite(cost) || Math.abs(cost) > 1e10) return 'Enter the cost impact in AED.';
  if (!Number.isInteger(days) || Math.abs(days) > 3650) return 'Enter the time impact in whole days.';
  if (cost && budgetNow + cost <= 0) return 'The cost impact is larger than the project budget.';
  if (days && !shiftDate(project.endDate, days)) return 'This project has no end date to move.';
  return { startDate: '', endDate: days ? shiftDate(project.endDate, days) : '', budget: cost ? budgetNow + cost : 0, costImpact: cost, timeImpact: days };
}

const baselineOf = (project: Project) => JSON.stringify({
  startDate: project.startDate || '',
  endDate: project.endDate || '',
  budget: project.approvedBudget ?? project.budget ?? 0,
  scope: project.scope || '',
});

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

    const next = proposal(body, project);
    if (typeof next === 'string') return NextResponse.json({ ok: false, error: next }, { status: 400 });
    const original = baselineOf(project);
    const proposed = JSON.stringify(next);
    const status = body.draft === true ? 'Draft' : 'Pending';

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
        next.startDate, next.endDate, next.budget, original, proposed,
        status, '', '', '']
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

  if (action === 'update' || action === 'submit') {
    const row = queryById(db, 'project_change_requests', String(body.id || '').trim());
    const projectRow = row ? queryById(db, 'projects', String(row.projectId)) : null;
    if (!row || !projectRow) return NextResponse.json({ ok: false, error: 'Change request not found' }, { status: 404 });
    const project = projectRow as unknown as Project;
    const actor = { ...auth.user, username: auth.username };
    const access = canManageProjectChange(actor, project);
    if (!matchesActor(actor, row.requestedBy) && !access.isDeptManager && !hasOrganizationAccess(actor)
      && !(access.fullAccess && normalizeAccess(actor.role) === 'manager')) {
      return NextResponse.json({ ok: false, error: 'Only the person who raised this change or a manager can edit it.' }, { status: 403 });
    }
    if (row.status !== 'Draft') return NextResponse.json({ ok: false, error: 'Only a draft change request can be edited or submitted.' }, { status: 409 });
    const patch: Record<string, unknown> = {};
    if (action === 'submit') patch.status = 'Pending';
    else {
      const type = String(body.type || row.type);
      const title = String(body.title ?? row.title).trim();
      if (!TYPES.includes(type)) return NextResponse.json({ ok: false, error: `Invalid change type: ${type}` }, { status: 400 });
      if (!title) return NextResponse.json({ ok: false, error: 'A change title is required.' }, { status: 400 });
      const next = proposal(body, project);
      if (typeof next === 'string') return NextResponse.json({ ok: false, error: next }, { status: 400 });
      Object.assign(patch, {
        type, title, description: String(body.description ?? row.description ?? ''), impactRisk: String(body.impactRisk ?? row.impactRisk ?? ''),
        proposedStartDate: next.startDate, proposedEndDate: next.endDate, proposedBudget: next.budget,
        originalValues: baselineOf(project), newValues: JSON.stringify(next),
      });
    }
    upsert(db, 'project_change_requests', { ...row, ...patch });
    saveDb();
    bumpDataStamp('project_change_requests');
    await writeAudit({
      action: `project.change_request_${action === 'submit' ? 'submitted' : 'updated'}`, actor: auth.username, module: 'projects',
      target: String(row.projectId), details: `${patch.type || row.type}: ${patch.title || row.title}`, ip: req.headers.get('x-forwarded-for') || '',
    });
    return NextResponse.json({ ok: true });
  }

  if (action === 'decide') {
    const id = String(body.id || '').trim();
    const decision = String(body.decision || '');
    if (!['Approved', 'Rejected', 'Returned'].includes(decision)) return NextResponse.json({ ok: false, error: 'decision must be Approved, Rejected or Returned' }, { status: 400 });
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
      [crRow.requestedBy, crRow.createdBy, crRow.submittedBy], { module: 'Projects', id: cr.id });
    if (!pick) {
      return NextResponse.json({ ok: false, error: 'Only a manager with access to this project can decide this change request.' }, { status: 403 });
    }
    const reason = String(body.reason || '');
    if (decision !== 'Approved' && !reason.trim()) return NextResponse.json({ ok: false, error: `A reason is required to ${decision === 'Rejected' ? 'reject' : 'return'}.` }, { status: 400 });

    if (decision === 'Approved') {
      const live = queryById(db, 'projects', cr.projectId);
      const cost = Number(parseProjectJson<{ costImpact?: number }>(cr.newValues, {}).costImpact) || 0;
      if (live && cost < 0 && (Number(live.approvedBudget ?? live.budget) || 0) + cost <= 0) {
        return NextResponse.json({ ok: false, error: 'This cut is larger than the budget left on the project. Return the request to correct it.' }, { status: 409 });
      }
    }

    const now = new Date().toISOString();
    upsert(db, 'project_change_requests', { ...crRow, status: decision === 'Returned' ? 'Draft' : decision, decidedBy: actorName, decidedAt: now, decisionReason: reason });

    if (decision === 'Approved') {
      const pr = queryById(db, 'projects', cr.projectId);
      if (pr) {
        const project = pr as unknown as Project;
        const proposed = (() => { try { return JSON.parse(cr.newValues || '{}'); } catch { return {}; } })();
        // An impact is added to today's values, not to those when it was raised.
        if (proposed.costImpact) proposed.budget = (Number(project.approvedBudget ?? project.budget) || 0) + Number(proposed.costImpact);
        if (proposed.timeImpact) proposed.endDate = shiftDate(project.endDate, Number(proposed.timeImpact)) || proposed.endDate;
        const patch: Record<string, unknown> = {};
        if (proposed.startDate) patch.startDate = proposed.startDate;
        if (proposed.endDate) patch.endDate = proposed.endDate;
        if (Number(proposed.budget) > 0) { patch.budget = Number(proposed.budget); patch.approvedBudget = Number(proposed.budget); patch.budgetBaseline = Number(proposed.budget); }
        upsert(db, 'projects', { id: cr.projectId, ...pr, ...patch, baselineSetAt: now,
          ...(['Scope', 'Schedule'].includes(cr.type) ? { scheduleSetAt: '' } : {}) });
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
