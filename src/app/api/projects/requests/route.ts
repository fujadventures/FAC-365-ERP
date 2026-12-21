import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb, queryAll, queryById, saveDb, upsert } from '@/lib/db';
import { bumpDataStamp } from '@/app/api/sync/store';
import { hasOrganizationAccess, inDepartment, normalizeAccess, type AccessActor } from '@/lib/access-policy';
import { makeProjectNumber } from '@/lib/project-workflow';
import { dubaiDate } from '@/lib/department-kpis';
import {
  nextRequestRef, rankRequests, requestLocked, requestStatusFromProject, requestTransition, SCORE_KEYS, waterline,
  type ProjectRequest, type RequestAction,
} from '@/lib/project-requests';

/*
 * Project requests (Projects V2, Phase 1). Every change is made here, on the
 * server: role check, the expected current status, and one project_activity
 * line per action. "Send for approval" creates the linked draft project that
 * then goes through the normal approval chain.
 */

export const dynamic = 'force-dynamic';

type Db = Awaited<ReturnType<typeof getDb>>;
type Row = Record<string, unknown>;
const text = (v: unknown, limit = 4000) => (typeof v === 'string' ? v.trim().slice(0, limit) : '');
const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
const projectsStaff = (a: AccessActor) => hasOrganizationAccess(a) || inDepartment(a, 'Projects', 'Project Management');
const mine = (a: AccessActor, r: Row) => [a.username, a.name].map(normalizeAccess).filter(Boolean)
  .some(id => id === normalizeAccess(r.createdBy) || id === normalizeAccess(r.requestedBy));

/** Money left in the Projects department's capital budget lines for this year, or null when there are none. */
function capitalFundLeft(db: Db, year = dubaiDate().slice(0, 4)): number | null {
  const lines = queryAll(db, 'finance_budgets').filter(b => !b.isDeleted && String(b.fiscalYear || '').includes(year)
    && /^(projects|project management)$/i.test(String(b.dept || '').trim()) && /capital/i.test(String(b.category || '')));
  if (!lines.length) return null;
  return lines.reduce((sum, b) => {
    const remaining = b.remaining !== null && b.remaining !== undefined && b.remaining !== '' ? Number(b.remaining) : Number(b.allocated || 0) - Number(b.spent || 0);
    return sum + (Number.isFinite(remaining) ? remaining : 0);
  }, 0);
}

function withProjectStatus(db: Db, rows: Row[]): Row[] {
  return rows.map((r): Row => {
    const project = r.projectId ? queryById(db, 'projects', String(r.projectId)) : null;
    return { ...r, status: requestStatusFromProject(r as unknown as ProjectRequest, project ?? undefined), projectStage: project?.workflowStage ?? '', projectCode: project?.projectNumber || project?.code || '', approvedBudget: project?.approvedBudget ?? null };
  });
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const actor = { ...auth.user, username: auth.username };
  const db = await getDb();
  const all = withProjectStatus(db, queryAll(db, 'project_requests'));
  /* Approved or rejected through the linked project: keep the record in step and lock the approved budget once. */
  const changed = all.filter(r => {
    const stored = queryById(db, 'project_requests', String(r.id));
    return stored && stored.status !== r.status;
  });
  if (changed.length) {
    db.run('BEGIN');
    try {
      for (const r of changed) {
        const lock = r.status === 'Approved' ? Number(r.approvedBudget ?? r.estimate ?? 0) : null;
        upsert(db, 'project_requests', { id: r.id, status: r.status, ...(r.status === 'Approved' ? { lockedBudget: lock } : {}) });
        upsert(db, 'project_activity', { id: randomUUID(), projectId: r.projectId || '', user: 'System', action: `Request ${String(r.status).toLowerCase()}`, details: `${r.ref} followed its project`, date: new Date().toISOString() });
      }
      db.run('COMMIT');
      saveDb();
      bumpDataStamp('project_requests', 'project_activity');
    } catch { db.run('ROLLBACK'); }
  }
  const visible = projectsStaff(actor) ? all : all.filter(r => mine(actor, r));
  const ranked = rankRequests(visible as unknown as (ProjectRequest & Row)[]);
  const fund = projectsStaff(actor) ? capitalFundLeft(db) : null;
  const line = new Map(waterline(ranked, fund).map(w => [w.id, w]));
  return NextResponse.json({
    fund,
    requests: ranked.map(r => ({ ...r, cumulative: line.get(r.id)?.cumulative ?? null, aboveLine: line.get(r.id)?.aboveLine ?? false })),
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const actor = { ...auth.user, username: auth.username };
  const by = actor.name || auth.username;
  let body: Row;
  try { body = await req.json(); } catch { return fail('Invalid request body'); }
  const action = text(body.action, 40);
  const fields = (body.fields && typeof body.fields === 'object' ? body.fields : {}) as Row;
  const db = await getDb();
  const now = new Date().toISOString();

  const log = (projectId: unknown, what: string, details: string) =>
    upsert(db, 'project_activity', { id: randomUUID(), projectId: projectId || '', user: by, action: what, details, date: now });
  const commit = (work: () => void) => {
    db.run('BEGIN');
    try { work(); db.run('COMMIT'); } catch (cause) { db.run('ROLLBACK'); throw cause; }
    saveDb();
    bumpDataStamp('project_requests', 'project_activity', 'projects');
  };

  if (action === 'create') {
    const title = text(fields.title, 200);
    const estimate = Number(fields.estimate);
    if (!title) return fail('Enter a title.');
    if (!Number.isFinite(estimate) || estimate < 0 || estimate > 1e10) return fail('Enter the estimated cost in AED.');
    const months = Math.max(0, Math.min(120, Math.round(Number(fields.months) || 0)));
    const ref = nextRequestRef(queryAll(db, 'project_requests').map(r => String(r.ref || '')), Number(dubaiDate().slice(0, 4)));
    const id = 'REQ-' + randomUUID();
    const row = {
      id, ref, title, dept: text(fields.dept, 100) || actor.dept || '', requestedBy: by, problem: text(fields.problem), benefit: text(fields.benefit),
      estimate, months, team: text(fields.team, 1000), businessCase: text(fields.businessCase), status: 'Draft',
      createdBy: by, createdAt: now, version: 1,
    };
    commit(() => { if (!upsert(db, 'project_requests', row)) throw new Error('save'); log('', 'Created project request', `${ref} ${title}`); });
    return NextResponse.json({ request: row });
  }

  const id = text(body.id, 140);
  const stored = id ? queryById(db, 'project_requests', id) : null;
  if (!stored) return fail('Request not found.', 404);
  const current = withProjectStatus(db, [stored])[0];
  if (text(body.expected, 40) !== String(current.status)) return fail('This request changed. Refresh before acting on it.', 409);
  const staff = projectsStaff(actor);
  const owner = mine(actor, stored);

  if (action === 'edit') {
    if (!owner && !staff) return fail('Only the requester or the Projects team can edit this request.', 403);
    if (requestLocked(current as unknown as ProjectRequest)) return fail('A request in approval or decided cannot be changed.', 409);
    const patch: Row = { id };
    for (const k of ['title', 'dept', 'problem', 'benefit', 'team', 'businessCase']) if (typeof fields[k] === 'string') patch[k] = text(fields[k], k === 'title' ? 200 : 4000);
    if (fields.estimate !== undefined) {
      const e = Number(fields.estimate);
      if (!Number.isFinite(e) || e < 0) return fail('Enter the estimated cost in AED.');
      patch.estimate = e;
    }
    if (fields.months !== undefined) patch.months = Math.max(0, Math.min(120, Math.round(Number(fields.months) || 0)));
    patch.version = Number(stored.version || 1) + 1;
    commit(() => { upsert(db, 'project_requests', patch); log(stored.projectId, 'Edited project request', String(stored.ref)); });
    return NextResponse.json({ request: { ...stored, ...patch } });
  }

  if (action === 'relate') {
    if (!staff) return fail('Only the Projects team can link requests.', 403);
    const other = text(fields.otherId, 140);
    if (!other || other === id || !queryById(db, 'project_requests', other)) return fail('Pick another request.');
    const add = (row: Row, target: string) => [...new Set([...String(row.relatedIds || '').split(',').filter(Boolean), target])].join(',');
    const otherRow = queryById(db, 'project_requests', other) as Row;
    commit(() => {
      upsert(db, 'project_requests', { id, relatedIds: add(stored, other) });
      upsert(db, 'project_requests', { id: other, relatedIds: add(otherRow, id) });
      log(stored.projectId, 'Linked related requests', `${stored.ref} and ${otherRow.ref}`);
    });
    return NextResponse.json({ ok: true });
  }

  const flow = ['score', 'send', 'park', 'resume', 'reject'] as RequestAction[];
  if (!flow.includes(action as RequestAction)) return fail('Unknown action.');
  if (!staff) return fail('Only the Projects team can score, send, park or reject requests.', 403);

  const scored: Row = {};
  if (action === 'score') {
    for (const k of SCORE_KEYS) {
      const v = Number(fields[k]);
      if (!Number.isFinite(v) || v < 0 || v > 25) return fail('Each score is a number from 0 to 25.');
      scored[k] = Math.round(v);
    }
  }
  const result = requestTransition({ ...(current as unknown as ProjectRequest), ...scored }, action as RequestAction, { reason: text(fields.reason) });
  if (!result.ok) return fail(result.error, 409);

  const patch: Row = { id, status: result.next, version: Number(stored.version || 1) + 1, ...scored };
  if (action === 'park') patch.parkedReason = text(fields.reason);
  if (action === 'reject') patch.rejectedReason = text(fields.reason);
  if (action === 'score' && !stored.submittedAt) patch.submittedAt = now;

  let projectId = String(stored.projectId || '');
  commit(() => {
    if (action === 'send') {
      /* The approved idea becomes a governed draft project, linked both ways. The project
         manager completes its brief and submits it into the normal approval chain. */
      const dept = String(stored.dept || actor.dept || 'Projects');
      const number = makeProjectNumber(queryAll(db, 'projects').map(r => String(r.projectNumber || '')), dept);
      projectId = 'PRJ-' + randomUUID();
      const start = dubaiDate();
      const end = new Date(Date.parse(`${start}T00:00:00Z`) + Math.max(1, Number(stored.months) || 6) * 30 * 86400000).toISOString().slice(0, 10);
      const project = {
        id: projectId, projectNumber: number, code: number, name: stored.title, dept, pm: stored.requestedBy || by,
        startDate: start, endDate: end, budget: Number(stored.estimate || 0), estimatedBudget: Number(stored.estimate || 0), currency: 'AED',
        justification: stored.problem || '', objectives: stored.benefit || '', scope: stored.businessCase || '', successCriteria: stored.benefit || '',
        team: String(stored.team || '').split(',').map(s => s.trim()).filter(Boolean),
        workflowStage: 'draft', status: 'Draft', completion: 0, spent: 0, requestId: id, createdBy: by,
      };
      if (!upsert(db, 'projects', project)) throw new Error('save project');
      patch.projectId = projectId;
    }
    if (!upsert(db, 'project_requests', patch)) throw new Error('save request');
    const words: Record<string, string> = { score: 'Scored request', send: 'Sent request for approval', park: 'Parked request', resume: 'Took up parked request', reject: 'Rejected request' };
    log(projectId, words[action], `${stored.ref}${action === 'score' ? ` · ${SCORE_KEYS.map(k => scored[k]).join('/')}` : ''}${fields.reason ? ` · ${text(fields.reason, 300)}` : ''}`);
  });
  return NextResponse.json({ request: { ...stored, ...patch }, projectId: projectId || null });
}
