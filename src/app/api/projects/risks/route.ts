import { randomUUID } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { queryAll, queryById } from '@/lib/db';
import { parseProjectJson } from '@/lib/project-workspace';
import {
  canRun, clean, dateField, isActor, logActivity, nextTableRef, openProject, projectCommand, projectRead, putRow,
  refuse, saveFiles, visibleProjects, type Row,
} from '@/lib/project-records';

/*
 * Risk, issue and decision register (06-Projects--risks.html).
 * Score = likelihood × impact, Low 1 / Medium 3 / High 5, out of 25. An issue
 * has already happened, so its likelihood is always High. A decision has no score.
 * Open → Watching (once the owner has a plan) → Closed; Escalated on the side.
 */

const LEVEL: Record<string, number> = { Low: 1, Medium: 3, High: 5 };
const TYPES = ['Risk', 'Issue', 'Decision'];

function assess(type: string, likelihoodIn: unknown, impactIn: unknown) {
  if (type === 'Decision') return { likelihood: '', impact: '', score: 0 };
  const likelihood = type === 'Issue' ? 'High' : clean(likelihoodIn, 10) || 'Medium';
  const impact = clean(impactIn, 10) || (type === 'Issue' ? 'High' : 'Medium');
  if (!LEVEL[likelihood] || !LEVEL[impact]) refuse('Choose Low, Medium or High.');
  return { likelihood, impact, score: LEVEL[likelihood] * LEVEL[impact] };
}

export async function GET(req: NextRequest) {
  return projectRead(req, db => {
    const visible = visibleProjects(db);
    return {
      risks: queryAll(db, 'project_risks').filter(row => !row.isDeleted && visible.has(String(row.projectId)))
        .map((row): Row => ({ ...row, decisions: parseProjectJson<Row[]>(row.decisions, []) }))
        .sort((a, b) => Number(b.score || 0) - Number(a.score || 0) || String(a.reviewDate || '9999').localeCompare(String(b.reviewDate || '9999'))),
    };
  });
}

export async function POST(req: NextRequest) {
  return projectCommand(req, 'projects-risks', cmd => {
    const { db, body, action, username, now } = cmd;
    const done = (target: string, details: string, extra: Row = {}) =>
      ({ target, details, stamps: ['project_risks', 'project_activity'], body: extra });

    if (action === 'create') {
      const project = openProject(db, body.projectId);
      const title = clean(body.title, 200) || refuse('Enter the title.');
      const type = clean(body.type, 20) || 'Risk';
      if (!TYPES.includes(type)) refuse('Choose Risk, Issue or Decision.');
      const rated = assess(type, body.likelihood, body.impact);
      const id = 'RSK-' + randomUUID();
      const decision = type === 'Decision';
      putRow(db, 'project_risks', {
        id, ref: nextTableRef(db, 'project_risks', 'PRJ-RSK-'), projectId: project.id, type, title,
        description: clean(body.description), ...rated, owner: clean(body.owner, 180) || username, plan: clean(body.plan),
        reviewDate: decision ? '' : dateField(body.reviewDate, 'review date'), status: decision ? 'Closed' : 'Open',
        decisions: decision ? JSON.stringify([{ by: cmd.actorName, date: now, note: clean(body.plan, 500) || title }]) : '',
        createdBy: username, createdDate: now, closedDate: decision ? now : '',
      });
      saveFiles(cmd, body.files, id, String(project.id));
      logActivity(cmd, project.id, decision ? 'Decision logged' : 'Raised ' + type.toLowerCase(), title);
      return done(id, `${title}${decision ? '' : ` · score ${rated.score}`}`, { id });
    }

    const id = clean(body.id, 140);
    const row = queryById(db, 'project_risks', id);
    if (!row || row.isDeleted) return refuse('This item was not found.', 404);
    const project = queryById(db, 'projects', String(row.projectId));
    const status = String(row.status || 'Open');
    const title = String(row.title);
    const manager = canRun(cmd, project);
    if (action === 'escalate' && !manager) refuse('Only a manager can escalate.', 403);
    if (!manager && !isActor(cmd, row.owner)) refuse('Only the owner or a manager can change this item.', 403);
    if (status === 'Closed') refuse('This item is closed.', 409);
    const set = (patch: Row) => putRow(db, 'project_risks', { id, ...patch });

    if (action === 'update') {
      const next = body.title === undefined ? title : clean(body.title, 200) || refuse('Enter the title.');
      const rerate = body.likelihood !== undefined || body.impact !== undefined;
      set({
        title: next,
        ...(rerate ? assess(String(row.type), body.likelihood ?? row.likelihood, body.impact ?? row.impact) : {}),
        ...(body.owner !== undefined ? { owner: clean(body.owner, 180) || row.owner } : {}),
        ...(body.plan !== undefined ? { plan: clean(body.plan) } : {}),
        ...(body.reviewDate !== undefined ? { reviewDate: dateField(body.reviewDate, 'review date') } : {}),
      });
      logActivity(cmd, row.projectId, 'Updated risk or issue', next);
      return done(id, next);
    }
    if (action === 'plan') {
      const plan = clean(body.plan) || refuse('Enter the plan.');
      set({ plan, reviewDate: dateField(body.reviewDate, 'review date', true), status: status === 'Escalated' ? status : 'Watching' });
      logActivity(cmd, row.projectId, 'Plan updated', title);
      return done(id, plan);
    }
    if (action === 'escalate') {
      const reason = clean(body.reason, 500) || refuse('Enter the reason for escalating.');
      set({ escalated: 1, escalatedAt: now, escalatedBy: username, status: 'Escalated' });
      logActivity(cmd, row.projectId, 'Escalated', `${title}: ${reason}`);
      return done(id, reason);
    }
    if (action === 'close') {
      const resolution = clean(body.resolution, 500) || refuse('Enter how this item was resolved.');
      set({ status: 'Closed', closedDate: now, resolution });
      logActivity(cmd, row.projectId, 'Closed', `${title}: ${resolution}`);
      return done(id, resolution);
    }
    if (action === 'decision') {
      const note = clean(body.note, 500) || refuse('Enter the decision note.');
      set({ decisions: JSON.stringify([...parseProjectJson<Row[]>(row.decisions, []), { by: cmd.actorName, date: now, note }]) });
      logActivity(cmd, row.projectId, 'Decision logged', `${title}: ${note}`);
      return done(id, note);
    }
    return refuse('Unknown action.');
  });
}
