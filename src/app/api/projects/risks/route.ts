import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb, queryAll, queryById, saveDb, upsert } from '@/lib/db';
import { bumpDataStamp } from '@/app/api/sync/store';
import { hasOrganizationAccess, inDepartment, normalizeAccess, type AccessActor } from '@/lib/access-policy';
import { getSettings } from '@/lib/settings-store';
import { dubaiDate } from '@/lib/department-kpis';
import { parseProjectJson } from '@/lib/project-workspace';
import { computeEvm } from '@/lib/project-evm';
import type { Project, ProjectCostLine, ProjectTask } from '@/types';
import {
  DEFAULT_HEALTH_RULES, healthBreaches, LEVELS, nextRiskRef, occurToIssue, parseList, riskScore, riskTransition,
  type Decision, type HealthRules, type ProjectRiskRow, type ResponseAction, type RiskAction,
} from '@/lib/project-risks';

/*
 * Risks and issues register (Projects V2, Phase 1). Server-side rules: role
 * check, the expected current status, one project_activity line per action.
 * The first read copies the older workspace risk records in once (nothing is
 * deleted). Projects that break a health rule get one automatic issue each.
 */

export const dynamic = 'force-dynamic';

type Db = Awaited<ReturnType<typeof getDb>>;
type Row = Record<string, unknown>;
const text = (v: unknown, limit = 4000) => (typeof v === 'string' ? v.trim().slice(0, limit) : '');
const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
const staff = (a: AccessActor) => hasOrganizationAccess(a) || inDepartment(a, 'Projects', 'Project Management');
const same = (a: AccessActor, who: unknown) => !!who && [a.username, a.name].map(normalizeAccess).includes(normalizeAccess(who));
const teamOf = (p: Row) => parseList<string>(parseProjectJson<unknown>(p.team, []));
const memberOf = (a: AccessActor, p: Row) => staff(a) || same(a, p.pm) || teamOf(p).some(x => same(a, x));
const manages = (a: AccessActor, p: Row) => staff(a) || same(a, p.pm);
const validDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

function healthRules(raw: unknown): HealthRules {
  try {
    const r = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return { cpiMin: Number(r?.cpiMin) || DEFAULT_HEALTH_RULES.cpiMin, spiMin: Number(r?.spiMin) || DEFAULT_HEALTH_RULES.spiMin, daysLate: Number(r?.daysLate) || DEFAULT_HEALTH_RULES.daysLate };
  } catch { return DEFAULT_HEALTH_RULES; }
}

/** Copy the older per-project risk records (project_workspace_records kind "risk") into the register once. */
function importWorkspaceRisks(db: Db): number {
  const done = new Set(queryAll(db, 'project_risks').map(r => String(r.id)));
  const old = queryAll(db, 'project_workspace_records').filter(r => r.kind === 'risk');
  let n = 0;
  const refs = queryAll(db, 'project_risks').map(r => String(r.ref || ''));
  for (const rec of old) {
    const id = 'WSR-' + String(rec.recordId || rec.id);
    if (done.has(id)) continue;
    const d = parseProjectJson<Row>(rec.data, {});
    const level = ['Low', 'Medium', 'High'].includes(String(d.severity)) ? String(d.severity) : 'Medium';
    const ref = nextRiskRef(refs, 'Risk');
    refs.push(ref);
    upsert(db, 'project_risks', {
      id, ref, projectId: rec.projectId, type: 'Risk', title: String(d.name || 'Risk'), likelihood: level, impact: level, score: riskScore(level, level),
      owner: String(d.owner || ''), plan: String(d.response || ''), reviewDate: String(d.dueDate || ''),
      status: /closed|resolved/i.test(String(d.status)) ? 'Closed' : 'Open', escalated: 0, decisions: '[]', responses: '[]',
      raisedBy: 'Workspace import', createdAt: new Date().toISOString(), version: 1,
    });
    n++;
  }
  return n;
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const actor = { ...auth.user, username: auth.username };
  const [db, settings] = await Promise.all([getDb(), getSettings()]);
  const projects = queryAll(db, 'projects').filter(p => !p.isDeleted);
  const byId = new Map(projects.map(p => [String(p.id), p]));

  /* One-off copy and the automatic health issues are writes; keep them in one transaction.
     CPI and SPI are worked out here from the saved tasks and cost lines, never taken from the browser. */
  const today = dubaiDate();
  const tasks = queryAll(db, 'project_tasks').filter(t => !t.isDeleted);
  const costs = queryAll(db, 'project_costs');
  const health = projects.filter(p => p.workflowStage && !['draft', 'returned', 'rejected', 'cancelled', 'completed'].includes(String(p.workflowStage))).map(p => {
    const m = computeEvm(p as unknown as Project, tasks.filter(t => t.projectId === p.id) as unknown as ProjectTask[], costs.filter(c => c.projectId === p.id) as unknown as ProjectCostLine[], today);
    return { id: String(p.id), cpi: m.bac > 0 && m.ac > 0 ? m.cpi : null, spi: m.bac > 0 && m.pv > 0 ? m.spi : null };
  });
  db.run('BEGIN');
  try {
    const imported = importWorkspaceRisks(db);
    let raised = 0;
    if (staff(actor) && health.length) {
      const rules = healthRules((settings as Record<string, unknown>).projectHealthRules);
      const metrics = health.filter(h => byId.has(String(h.id))).map(h => {
        const p = byId.get(String(h.id)) as Row;
        return { id: String(h.id), cpi: h.cpi == null ? null : Number(h.cpi), spi: h.spi == null ? null : Number(h.spi), endDate: String(p.endDate || ''), status: String(p.status || '') };
      });
      /* One automatic issue per project and rule. Closing it holds while the breach lasts;
         once the breach clears, the closed issue is marked cleared, so a new breach raises a new one. */
      const breaching = new Set(healthBreaches(metrics, rules, today, new Set()).map(b => `${b.projectId}|${b.rule}`));
      const autos = queryAll(db, 'project_risks').filter(r => r.sourceRule && !String(r.sourceRule).endsWith('|cleared'));
      for (const r of autos) {
        if (r.status === 'Closed' && !breaching.has(`${r.projectId}|${r.sourceRule}`)) upsert(db, 'project_risks', { id: r.id, sourceRule: `${r.sourceRule}|cleared` });
      }
      const open = new Set(autos.filter(r => r.status !== 'Closed' || breaching.has(`${r.projectId}|${r.sourceRule}`)).map(r => `${r.projectId}|${r.sourceRule}`));
      const refs = queryAll(db, 'project_risks').map(r => String(r.ref || ''));
      for (const b of healthBreaches(metrics, rules, today, open)) {
        const ref = nextRiskRef(refs, 'Issue');
        refs.push(ref);
        const p = byId.get(b.projectId) as Row;
        upsert(db, 'project_risks', {
          id: 'AUTO-' + randomUUID(), ref, projectId: b.projectId, type: 'Issue', title: b.title, likelihood: 'Happened', impact: 'High',
          score: riskScore('Happened', 'High'), owner: String(p.pm || ''), status: 'Open', escalated: 0, decisions: '[]', responses: '[]',
          sourceRule: b.rule, raisedBy: 'Health rule', createdAt: new Date().toISOString(), version: 1,
        });
        upsert(db, 'project_activity', { id: randomUUID(), projectId: b.projectId, user: 'System', action: 'Raised automatic issue', details: `${ref} ${b.title}`, date: new Date().toISOString() });
        raised++;
      }
    }
    db.run('COMMIT');
    if (imported || raised) { saveDb(); bumpDataStamp('project_risks', 'project_activity'); }
  } catch { db.run('ROLLBACK'); }

  const rows = queryAll(db, 'project_risks').filter(r => {
    const p = byId.get(String(r.projectId));
    return p && memberOf(actor, p);
  }).map(r => ({ ...r, project: String(byId.get(String(r.projectId))?.name || r.projectId) }));
  return NextResponse.json({ risks: rows }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const actor = { ...auth.user, username: auth.username };
  const by = actor.name || auth.username;
  let body: Row;
  try { body = await req.json(); } catch { return fail('Invalid request body'); }
  const action = text(body.action, 40);
  const f = (body.fields && typeof body.fields === 'object' ? body.fields : {}) as Row;
  const db = await getDb();
  const now = new Date().toISOString();
  const commit = (work: () => void) => {
    db.run('BEGIN');
    try { work(); db.run('COMMIT'); } catch (cause) { db.run('ROLLBACK'); throw cause; }
    saveDb();
    bumpDataStamp('project_risks', 'project_activity');
  };
  const log = (projectId: unknown, what: string, details: string) =>
    upsert(db, 'project_activity', { id: randomUUID(), projectId, user: by, action: what, details, date: now });

  if (action === 'create') {
    const projectId = text(f.projectId, 140);
    const project = projectId ? queryById(db, 'projects', projectId) : null;
    if (!project || project.isDeleted) return fail('Pick a project.');
    if (!memberOf(actor, project)) return fail('Only the project team can add risks or issues to this project.', 403);
    const type = text(f.type) === 'Issue' ? 'Issue' : 'Risk';
    const title = text(f.title, 300);
    const likelihood = type === 'Issue' ? 'Happened' : text(f.likelihood);
    const impact = text(f.impact);
    if (!title) return fail('Enter a title.');
    if (!LEVELS.includes(likelihood as never) || !LEVELS.includes(impact as never)) return fail('Pick the likelihood and the impact.');
    const reviewDate = text(f.reviewDate, 10);
    if (reviewDate && !validDate(reviewDate)) return fail('Pick a valid review date.');
    const ref = nextRiskRef(queryAll(db, 'project_risks').map(r => String(r.ref || '')), type);
    const row: ProjectRiskRow = {
      id: 'RSK-' + randomUUID(), ref, projectId, type, title, likelihood, impact, score: riskScore(likelihood, impact),
      owner: text(f.owner, 200) || by, plan: text(f.plan), reviewDate, status: 'Open', escalated: 0,
      costImpact: f.costImpact === undefined || f.costImpact === '' ? null : Number(f.costImpact) || 0,
      delayDays: f.delayDays === undefined || f.delayDays === '' ? null : Math.round(Number(f.delayDays) || 0),
      decisions: '[]', responses: '[]', linkedTaskIds: '', raisedBy: by, createdAt: now, version: 1,
    };
    commit(() => { if (!upsert(db, 'project_risks', row as unknown as Row)) throw new Error('save'); log(projectId, `Added ${type.toLowerCase()}`, `${ref} ${title}`); });
    return NextResponse.json({ risk: row });
  }

  const id = text(body.id, 140);
  const stored = id ? queryById(db, 'project_risks', id) : null;
  if (!stored) return fail('Item not found.', 404);
  const project = queryById(db, 'projects', String(stored.projectId));
  if (!project || !memberOf(actor, project)) return fail('Item not found.', 404);
  if (text(body.expected, 40) !== String(stored.status)) return fail('This item changed. Refresh before acting on it.', 409);
  const owner = same(actor, stored.owner);
  if (!owner && !manages(actor, project)) return fail('Only the owner or the project manager can change this item.', 403);

  const rtype = String(stored.type || 'Risk');
  if (action === 'link-task') {
    const taskId = text(f.taskId, 140);
    const task = taskId ? queryById(db, 'project_tasks', taskId) : null;
    if (!task || String(task.projectId) !== String(stored.projectId)) return fail('Pick a task of the same project.');
    const ids = [...new Set([...String(stored.linkedTaskIds || '').split(',').filter(Boolean), taskId])].join(',');
    commit(() => { upsert(db, 'project_risks', { id, linkedTaskIds: ids, version: Number(stored.version || 1) + 1 }); log(stored.projectId, 'Linked task to risk', `${stored.ref} → ${task.title || task.task || taskId}`); });
    return NextResponse.json({ ok: true });
  }
  if (action === 'add-response') {
    const t = text(f.text, 500);
    const due = text(f.due, 10);
    if (!t || !validDate(due)) return fail('Write the action and pick a due date.');
    if (stored.status === 'Closed') return fail('This item is closed. Reopen it first.', 409);
    const list = [...parseList<ResponseAction>(stored.responses), { id: randomUUID(), text: t, owner: text(f.owner, 200) || by, due, status: 'Open' as const }];
    commit(() => { upsert(db, 'project_risks', { id, responses: JSON.stringify(list), version: Number(stored.version || 1) + 1 }); log(stored.projectId, 'Added plan action', `${stored.ref} ${t}`); });
    return NextResponse.json({ ok: true });
  }
  if (action === 'response-status') {
    const rid = text(f.responseId, 80);
    const st = text(f.status) as ResponseAction['status'];
    if (!['Open', 'In progress', 'Done'].includes(st)) return fail('Pick a status.');
    const list = parseList<ResponseAction>(stored.responses);
    if (!list.some(x => x.id === rid)) return fail('Plan action not found.', 404);
    commit(() => { upsert(db, 'project_risks', { id, responses: JSON.stringify(list.map(x => x.id === rid ? { ...x, status: st } : x)), version: Number(stored.version || 1) + 1 }); log(stored.projectId, 'Updated plan action', `${stored.ref} ${st}`); });
    return NextResponse.json({ ok: true });
  }

  const flow: RiskAction[] = ['update-plan', 'escalate', 'log-decision', 'close', 'occurred', 'reopen', 'set-residual'];
  if (!flow.includes(action as RiskAction)) return fail('Unknown action.');
  const result = riskTransition({ status: String(stored.status), type: rtype }, action as RiskAction, f);
  if (!result.ok) return fail(result.error, 409);

  const decisions = parseList<Decision>(stored.decisions);
  const patch: Row = { id, status: result.next, version: Number(stored.version || 1) + 1 };
  let issue: ProjectRiskRow | null = null;
  switch (action) {
    case 'update-plan': {
      patch.plan = text(f.plan); patch.reviewDate = text(f.reviewDate, 10);
      if (!validDate(String(patch.reviewDate))) return fail('Pick a valid review date.');
      if (f.likelihood && LEVELS.includes(text(f.likelihood) as never)) patch.likelihood = text(f.likelihood);
      if (f.impact && LEVELS.includes(text(f.impact) as never)) patch.impact = text(f.impact);
      for (const k of ['costImpact', 'delayDays'] as const) if (f[k] !== undefined && f[k] !== '') patch[k] = k === 'delayDays' ? Math.round(Number(f[k]) || 0) : Number(f[k]) || 0;
      if (f.resolutionDate !== undefined) patch.resolutionDate = validDate(text(f.resolutionDate, 10)) ? text(f.resolutionDate, 10) : '';
      patch.score = riskScore(String(patch.likelihood ?? stored.likelihood), String(patch.impact ?? stored.impact));
      break;
    }
    case 'escalate': patch.escalated = 1; patch.decisions = JSON.stringify([...decisions, { who: by, when: now, text: `Escalated: ${text(f.reason, 500)}` }]); break;
    case 'log-decision': patch.decisions = JSON.stringify([...decisions, { who: by, when: now, text: text(f.text, 1000) }]); break;
    case 'close': patch.decisions = JSON.stringify([...decisions, { who: by, when: now, text: `Closed: ${text(f.reason, 500)}` }]); break;
    case 'reopen': patch.decisions = JSON.stringify([...decisions, { who: by, when: now, text: 'Reopened' }]); break;
    case 'set-residual': patch.residualLikelihood = text(f.residualLikelihood); patch.residualImpact = text(f.residualImpact); break;
    case 'occurred': {
      const ref = nextRiskRef(queryAll(db, 'project_risks').map(r => String(r.ref || '')), 'Issue');
      issue = occurToIssue(stored as unknown as ProjectRiskRow, { cost: Number(f.cost), days: Number(f.days) }, { id: 'RSK-' + randomUUID(), ref, who: by, now });
      patch.decisions = JSON.stringify([...decisions, { who: by, when: now, text: `Happened: became issue ${ref}` }]);
      break;
    }
  }
  const words: Record<string, string> = { 'update-plan': 'Updated plan', escalate: 'Escalated', 'log-decision': 'Logged decision', close: 'Closed', reopen: 'Reopened', 'set-residual': 'Set score after plan', occurred: 'Risk happened' };
  commit(() => {
    if (!upsert(db, 'project_risks', patch)) throw new Error('save');
    if (issue && !upsert(db, 'project_risks', issue as unknown as Row)) throw new Error('save issue');
    log(stored.projectId, words[action], `${stored.ref}${issue ? ` → ${issue.ref}` : ''}`);
  });
  return NextResponse.json({ risk: { ...stored, ...patch }, issue });
}
