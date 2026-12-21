import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb, queryAll, queryById, saveDb, upsert } from '@/lib/db';
import { bumpDataStamp } from '@/app/api/sync/store';
import { hasOrganizationAccess, inDepartment, normalizeAccess, type AccessActor } from '@/lib/access-policy';
import { parseProjectJson } from '@/lib/project-workspace';
import { CHECK_RESULTS, checklistProgress, type CheckLine } from '@/lib/task-checklist';
import { parseList } from '@/lib/project-risks';

/*
 * Task checklists (Projects V2, Phase 1). Lines are OK / Not OK / N/A, can come
 * from a saved template ("Jetty handover"), and set the task's % complete. A
 * Not OK line stops the task from being marked done (workspace route).
 */

export const dynamic = 'force-dynamic';

type Row = Record<string, unknown>;
const text = (v: unknown, limit = 300) => (typeof v === 'string' ? v.trim().slice(0, limit) : '');
const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
const same = (a: AccessActor, who: unknown) => !!who && [a.username, a.name].map(normalizeAccess).includes(normalizeAccess(who));
const staff = (a: AccessActor) => hasOrganizationAccess(a) || inDepartment(a, 'Projects', 'Project Management');

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const db = await getDb();
  const templates = queryAll(db, 'project_checklist_templates').map(t => ({ id: t.id, name: t.name, items: parseProjectJson<string[]>(t.items, []) }));
  const actor = { ...auth.user, username: auth.username };
  const taskId = req.nextUrl.searchParams.get('task');
  let lines: Row[] = [];
  if (taskId) {
    /* Only the project team reads a task's checklist: Projects staff, the
       project manager, team members and the task's assignee. */
    const task = queryById(db, 'project_tasks', taskId);
    const project = task ? queryById(db, 'projects', String(task.projectId)) : null;
    if (!task || task.isDeleted || !project || project.isDeleted) return fail('Task not found.', 404);
    const team = parseList<string>(parseProjectJson<unknown>(project.team, []));
    const member = staff(actor) || same(actor, project.pm) || same(actor, task.assignee)
      || normalizeAccess(task.assigneeUsername) === normalizeAccess(auth.username)
      || team.some(x => same(actor, x));
    if (!member) return fail('Only the project team can see this checklist.', 403);
    lines = queryAll(db, 'project_task_checklist').filter(c => c.taskId === taskId).sort((a, b) => Number(a.sort) - Number(b.sort));
  }
  return NextResponse.json({ templates, lines }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const actor = { ...auth.user, username: auth.username };
  const by = actor.name || auth.username;
  let body: Row;
  try { body = await req.json(); } catch { return fail('Invalid request body'); }
  const action = text(body.action, 40);
  const db = await getDb();
  const now = new Date().toISOString();

  if (action === 'save-template') {
    if (!staff(actor)) return fail('Only the Projects team can save checklist templates.', 403);
    const name = text(body.name, 120);
    const items = (Array.isArray(body.items) ? body.items : []).map(i => text(i)).filter(Boolean).slice(0, 60);
    if (!name || !items.length) return fail('Name the template and add at least one line.');
    const id = 'CLT-' + randomUUID();
    db.run('BEGIN');
    try {
      upsert(db, 'project_checklist_templates', { id, name, items: JSON.stringify(items), createdBy: by, createdAt: now });
      upsert(db, 'project_activity', { id: randomUUID(), projectId: '', user: by, action: 'Saved checklist template', details: name, date: now });
      db.run('COMMIT');
    } catch (e) { db.run('ROLLBACK'); throw e; }
    saveDb(); bumpDataStamp('project_activity');
    return NextResponse.json({ id });
  }

  const taskId = text(body.taskId, 140);
  const task = taskId ? queryById(db, 'project_tasks', taskId) : null;
  const project = task ? queryById(db, 'projects', String(task.projectId)) : null;
  if (!task || task.isDeleted || !project || project.isDeleted) return fail('Task not found.', 404);
  const canEdit = staff(actor) || same(actor, project.pm) || same(actor, task.assignee) || normalizeAccess(task.assigneeUsername) === normalizeAccess(auth.username);
  if (!canEdit) return fail('Only the assignee or the project manager can change this checklist.', 403);
  if (['Completed', 'Done', 'Under Review'].includes(String(task.status))) return fail(String(task.status) === 'Under Review' ? 'This task is waiting for review. Return it to change its checklist.' : 'This task is done. Reopen it to change its checklist.', 409);
  const current = queryAll(db, 'project_task_checklist').filter(c => c.taskId === taskId) as unknown as (CheckLine & Row)[];

  let changes: Row[] = [];
  let what = '';
  if (action === 'add') {
    const item = text(body.item);
    if (!item) return fail('Write the checklist line.');
    changes = [{ id: 'CHK-' + randomUUID(), taskId, item, result: '', weight: 1, sort: current.length + 1 }];
    what = `Added checklist line: ${item}`;
  } else if (action === 'from-template') {
    const tpl = queryById(db, 'project_checklist_templates', text(body.templateId, 140));
    if (!tpl) return fail('Template not found.', 404);
    const items = parseProjectJson<string[]>(tpl.items, []);
    changes = items.map((item, i) => ({ id: 'CHK-' + randomUUID(), taskId, item, result: '', weight: 1, sort: current.length + i + 1, templateId: tpl.id }));
    what = `Checklist from template ${tpl.name}`;
  } else if (action === 'mark') {
    const line = current.find(c => c.id === text(body.lineId, 140));
    const result = text(body.result, 10);
    if (!line) return fail('Checklist line not found.', 404);
    if (!(CHECK_RESULTS as readonly string[]).includes(result)) return fail('Pick OK, Not OK or N/A.');
    changes = [{ id: line.id, result }];
    what = `${line.item}: ${result || 'cleared'}`;
  } else return fail('Unknown action.');

  const after = current.map(c => ({ ...c, ...(changes.find(x => x.id === c.id) || {}) })).concat(changes.filter(x => !current.some(c => c.id === x.id)) as never[]);
  const pct = checklistProgress(after as CheckLine[]);
  db.run('BEGIN');
  try {
    for (const c of changes) if (!upsert(db, 'project_task_checklist', c)) throw new Error('save');
    /* The checklist sets % complete while the task is open (never 100: Mark done sends it for review). */
    if (pct !== null && !['Under Review', 'Completed', 'Done'].includes(String(task.status))) {
      upsert(db, 'project_tasks', { id: taskId, progress: Math.min(99, pct) });
    }
    upsert(db, 'project_activity', { id: randomUUID(), projectId: project.id, user: by, action: 'Task checklist', details: `${task.title || task.task || taskId} · ${what}`, date: now });
    db.run('COMMIT');
  } catch (e) { db.run('ROLLBACK'); throw e; }
  saveDb();
  bumpDataStamp('project_tasks', 'project_activity');
  return NextResponse.json({ lines: after, progress: pct });
}
