import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { checkRateLimit } from '@/lib/rate-limiter';
import { getDb, queryAll, queryById, saveDb, upsert } from '@/lib/db';
import { listResolvedUsernames, resolveSystemUser } from '@/lib/user-auth';
import { bumpDataStamp } from '@/app/api/sync/store';
import { hasOrganizationAccess, inDepartment, normalizeAccess } from '@/lib/access-policy';
import type { AccessActor } from '@/lib/access-policy';
import { makeProjectNumber, SUBMISSION_REQUIRED_FIELDS, currentStageId } from '@/lib/project-workflow';
import type { Project } from '@/types';
import { buildProjectCloseout } from '@/lib/project-closeout';
import { isFinanceStaff } from '@/lib/finance-access';
import { blankTaskUpdate, parseProjectJson } from '@/lib/project-workspace';
import type { ProjectTaskUpdate } from '@/lib/project-workspace';

type Db = Awaited<ReturnType<typeof getDb>>;
type Row = Record<string, unknown>;
const maxFileBytes = 8 * 1024 * 1024;
const asText = (value: unknown, limit = 4000) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const fullAccess = (actor: AccessActor) => hasOrganizationAccess(actor) || inDepartment(actor, 'Projects', 'Project Management');
const error = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
const matches = (actor: AccessActor, identity: unknown) =>
  !!identity && [actor.username, actor.name].map(normalizeAccess).includes(normalizeAccess(identity));
const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const array = <T,>(value: unknown): T[] => {
  const parsed = parseProjectJson<unknown>(value, []);
  return Array.isArray(parsed) ? parsed as T[] : [];
};
const assignedTo = (actor: AccessActor, task: Row) => task.assigneeUsername
  ? normalizeAccess(task.assigneeUsername) === normalizeAccess(actor.username)
  : matches(actor, task.assignee);
const member = (actor: AccessActor, project: Row) => fullAccess(actor) || matches(actor, project.pm) ||
  array<unknown>(project.team).some(person => matches(actor, person));
const canManage = (actor: AccessActor, project: Row) => fullAccess(actor) || matches(actor, project.pm);
const canReviewTask = (actor: AccessActor, project: Row) => canManage(actor, project) ||
  (normalizeAccess(actor.role) === 'manager' && !!project.dept && inDepartment(actor, String(project.dept)));

function projectFor(db: Db, id: string) {
  const row = queryById(db, 'projects', id);
  return row && !row.isDeleted ? row : null;
}

function write(db: Db, table: string, row: Row) {
  if (!upsert(db, table, row)) throw new Error('Could not save the project record.');
}

function activity(db: Db, projectId: unknown, actor: AccessActor, action: string, details: string) {
  write(db, 'project_activity', { id: randomUUID(), projectId, user: actor.name || actor.username, action, details, date: new Date().toISOString() });
}

function save(db: Db, action: () => void) {
  db.run('BEGIN');
  try { action(); db.run('COMMIT'); }
  catch (cause) { db.run('ROLLBACK'); throw cause; }
  saveDb();
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const actor = { ...auth.user, username: auth.username };
  const db = await getDb();
  const reportId = req.nextUrl.searchParams.get('closeoutReport');
  if (reportId) {
    const project = projectFor(db, reportId);
    if (!project || (!canManage(actor, project) && !isFinanceStaff(actor))) return error('Project not found.', 404);
    if (project.status !== 'Completed') return error('Complete project closure before downloading the final report.', 409);
    const saved = queryById(db, 'project_workspace_records', 'closeout-report:' + reportId);
    return NextResponse.json(saved ? parseProjectJson(saved.data, null) : buildProjectCloseout(db, project),
      { headers: { 'Cache-Control': 'private, no-store' } });
  }
  const fileId = req.nextUrl.searchParams.get('file');
  if (fileId) {
    const file = queryById(db, 'project_workspace_files', fileId);
    const project = file ? projectFor(db, String(file.projectId)) : null;
    if (!file || !project || !member(actor, project) || !(file.content instanceof Uint8Array)) return error('File not found.', 404);
    return new NextResponse(new Uint8Array(file.content), { headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(String(file.name).toWellFormed()).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16)),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    } });
  }

  const mine = req.nextUrl.searchParams.get('mine') === '1' || !fullAccess(actor);
  const projects = new Map(queryAll(db, 'projects').filter(row => !row.isDeleted).map(row => [row.id, row]));
  const tasks = queryAll(db, 'project_tasks').filter(task => {
    const project = projects.get(task.projectId);
    return !task.isDeleted && project && (!mine || assignedTo(actor, task) || matches(actor, project.pm) ||
      task.status === 'Under Review' && canReviewTask(actor, project));
  });
  const taskIds = new Set(tasks.map(task => task.id));
  const documents = db.exec('SELECT id, projectId, name, type, size, uploadedBy, uploadedAt, content IS NOT NULL AS hasFile FROM project_workspace_files')
    .flatMap(result => result.values.map(row => Object.fromEntries(result.columns.map((key, index) => [key, row[index]]))))
    .filter(row => { const project = projects.get(row.projectId); return project && (!mine || member(actor, project)); });
  const shared = mine ? [] : queryAll(db, 'project_workspace_records');
  const records = (kind: string) => shared.filter(row => row.kind === kind && (!row.projectId || projects.has(row.projectId)))
    .map(row => ({ ...parseProjectJson<Row>(row.data, {}), version: row.version }));
  return NextResponse.json({
    ownedProjects: mine ? Array.from(projects.values()).filter(project => matches(actor, project.pm))
      .map(project => ({ ...project, workflowHistory: array(project.workflowHistory) })) : [],
    calendar: records('calendar'), templates: records('template'), risks: records('risk'), capacity: records('capacity'),
    milestones: mine ? [] : queryAll(db, 'project_workspace_records')
      .filter(row => row.kind === 'milestone' && projects.has(row.projectId))
      .map(row => ({ ...parseProjectJson<Row>(row.data, {}), version: row.version })),
    taskUpdates: queryAll(db, 'project_workspace_records').filter(row => row.kind === 'task' && taskIds.has(row.recordId))
      .map(row => parseProjectJson<ProjectTaskUpdate>(row.data, blankTaskUpdate(String(row.recordId)))),
    documents,
    tasks: mine ? tasks.map(task => ({
      id: task.id, projectId: task.projectId, projectName: projects.get(task.projectId)?.name,
      task: task.task, title: task.title || task.name, description: task.description, status: task.status, assignee: task.assignee,
      dueDate: task.dueDate || task.endDate, progress: task.progress || 0, actualHrs: task.actualHrs || 0,
      canReview: canReviewTask(actor, projects.get(task.projectId)!),
    })) : [],
  });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const actor = { ...auth.user, username: auth.username };
  try {
    if (req.headers.get('content-type')?.startsWith('multipart/form-data')) {
      const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
      if (!checkRateLimit(`project-upload:${auth.username.toLowerCase()}:${ip}`, 30, 60000)) {
        return error('Too many upload requests. Try again in 1 minute.', 429);
      }
      if (Number(req.headers.get('content-length') || 0) > maxFileBytes + 65536) return error('Choose a file up to 8 MB.', 413);
      const form = await req.formData();
      const file = form.get('file');
      if ((!file || typeof file === 'string') || !file.size || file.size > maxFileBytes) return error('Choose a file up to 8 MB.', 413);
      const safeName = file.name.replace(/[\r\n]/g, '').slice(0, 240);
      const ext = safeName.includes('.') ? safeName.slice(safeName.lastIndexOf('.')).toLowerCase() : '';
      const allowedExt = new Set(['.pdf','.png','.jpg','.jpeg','.webp','.doc','.docx','.xls','.xlsx','.csv','.txt','.ppt','.pptx']);
      if (!allowedExt.has(ext)) return error('Unsupported file type.', 415);
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!bytes.length || bytes.length > maxFileBytes) return error('Choose a file up to 8 MB.', 413);
      const head = Buffer.from(bytes.subarray(0, 8)).toString('hex');
      const sigOk = ext === '.pdf' ? head.startsWith('25504446')
        : (ext === '.jpg' || ext === '.jpeg') ? head.startsWith('ffd8ff')
        : ext === '.png' ? head.startsWith('89504e470d0a1a0a')
        : (ext === '.docx' || ext === '.xlsx' || ext === '.pptx') ? head.startsWith('504b0304')
        : ext === '.doc' ? head.startsWith('d0cf11e0a1b11ae1')
        : true;
      if (!sigOk) return error('The uploaded file content does not match its type.', 415);
      if (ext === '.txt' || ext === '.csv') {
        const text = Buffer.from(bytes.subarray(0, 512)).toString('utf8').trim().toLowerCase();
        if (text.startsWith('<!doctype html') || text.startsWith('<html') || text.includes('<script')) {
          return error('Text file contains unsafe markup.', 415);
        }
      }
      const db = await getDb();
      const project = projectFor(db, asText(form.get('projectId'), 120));
      if (!project || !member(actor, project)) return error('Project access required.', 403);
      if (['Completed', 'Cancelled'].includes(String(project.status))) return error('This project is closed.', 409);
      const record = {
        id: randomUUID(), projectId: project.id, name: safeName,
        type: asText(form.get('type'), 60) || 'Other', size: bytes.length, uploadedBy: actor.name || actor.username,
        uploadedAt: new Date().toISOString(),
      };
      save(db, () => {
        write(db, 'project_workspace_files', { ...record, content: bytes });
        activity(db, project.id, actor, 'Uploaded document', record.name);
      });
      bumpDataStamp('project_activity');
      return NextResponse.json({ ...record, hasFile: true });
    }

    const input = await req.json();
    const db = await getDb();
    const id = asText(input.id, 140);
    const now = new Date().toISOString();
    const by = actor.name || auth.username;
    if (input.kind === 'owned-project') {
      const existing = id ? projectFor(db, id) : null;
      if (id && (!existing || !matches(actor, existing.pm) ||
          !['draft', 'returned', 'rejected'].includes(currentStageId(existing as unknown as Project)))) {
        return error('Only the owner can edit an unapproved project.', 403);
      }
      const name = asText(input.name, 200);
      const startDate = asText(input.startDate, 10);
      const endDate = asText(input.endDate, 10);
      const budget = Number(input.estimatedBudget || 0);
      if (!name || !validDate(startDate) || !validDate(endDate) || endDate < startDate ||
          !Number.isFinite(budget) || budget < 0 || budget > 1e10 || !actor.dept) {
        return error('Enter a name, valid planned dates and a nonnegative budget.');
      }
      const department = String(existing?.dept || actor.dept);
      const projectId = String(existing?.id || 'PRJ-' + randomUUID());
      const projectNumber = existing?.projectNumber || makeProjectNumber(
        queryAll(db, 'projects').map(row => String(row.projectNumber || '')), department,
      );
      const brief = Object.fromEntries(SUBMISSION_REQUIRED_FIELDS.map(({ key }) => [key, asText(input[key])]));
      const patch = {
        id: projectId, projectNumber, name, dept: department, pm: existing?.pm || by, startDate, endDate,
        ...brief, team: asText(input.team, 2000).split(',').map(name => name.trim()).filter(Boolean),
        budget, estimatedBudget: budget, currency: 'AED', fundingSource: asText(input.fundingSource, 200),
        costType: asText(input.costType, 50), budgetBreakdown: asText(input.budgetBreakdown),
        /* Projects V2 request form (Dec 2026): saved only when sent, so older callers keep their values. */
        ...Object.fromEntries((['category', 'sponsor', 'priority', 'strategicRef'] as const)
          .filter(key => typeof input[key] === 'string').map(key => [key, asText(input[key], 200)])),
        ...(!existing ? { code: projectNumber, workflowStage: 'draft', status: 'Draft', completion: 0, spent: 0 } : {}),
      };
      save(db, () => {
        write(db, 'projects', patch);
        activity(db, projectId, actor, existing ? 'Updated project brief' : 'Created project', name);
      });
      bumpDataStamp('projects', 'project_activity');
      return NextResponse.json({ id: projectId });
    }
    if (input.kind === 'assignment') {
      const name = asText(input.name, 200);
      if (!/^TSK-[a-f0-9-]{36}$/i.test(id) && !queryById(db, 'project_tasks', id)) return error('Invalid task reference.');
      if (!name) return error('Enter a task name.');
      const assigneeId = asText(input.assigneeId, 140);
      const employee = assigneeId ? queryById(db, 'employees', assigneeId) : null;
      const self = input.assignSelf === true && !input.assign;
      if (input.assign && (!employee || employee.isDeleted || normalizeAccess(employee.status) !== 'active')) return error('Select an active employee.');
      let assigneeUsername = self ? auth.username : '';
      if (input.assign && employee) {
        const accounts = await Promise.all((await listResolvedUsernames()).map(resolveSystemUser));
        const eligible = accounts.filter(user => user?.status === 'Active');
        const email = normalizeAccess(employee.email);
        const exactEmail = email ? eligible.filter(user => normalizeAccess(user?.email) === email) : [];
        const candidates = exactEmail.length ? exactEmail : eligible.filter(user => normalizeAccess(user?.name) === normalizeAccess(employee.name));
        if (candidates.length !== 1 || !candidates[0]) return error('This employee needs one active ERP account before you can assign tasks.');
        assigneeUsername = candidates[0].username;
      }
      const prior = queryById(db, 'project_tasks', id);
      const project = projectFor(db, asText(input.projectId, 140));
      if (!project || !canManage(actor, project)) return error('Project manager access is required.', 403);
      if (prior?.isDeleted || ['Completed', 'Cancelled', 'On Hold'].includes(String(project.status))) return error('This project or task is closed or on hold.', 409);
      if (prior && prior.projectId !== project.id) return error('An existing task must stay in its project.', 409);
      const version = Number(prior?.assignmentVersion || 0);
      if (prior && !input.edit) {
        if (!version) return error('This task reference is already in use.', 409);
        return NextResponse.json({ task: prior, assignmentChanged: false });
      }
      if (Boolean(prior) !== Boolean(input.edit) || Number(input.version || 0) !== version) return error('This task changed. Refresh and try again.', 409);
      const date = asText(input.dueDate, 10);
      const hours = Number(input.estimatedHrs || 0);
      if ((date && !validDate(date)) || !Number.isFinite(hours) || hours < 0) return error('Enter a valid due date and nonnegative estimated hours.');
      const parentId = asText(input.parentTaskId, 140);
      if (parentId) {
        const parent = queryById(db, 'project_tasks', parentId);
        if (parentId === id || parent?.projectId !== project.id || parent?.isSubtask || parent?.isDeleted) return error('Select a top-level task in this project.');
        if (queryAll(db, 'project_tasks').some(task => !task.isDeleted && task.parentTaskId === id)) return error('Move this task’s subtasks before changing its parent.');
      }
      const assignee = self ? by : input.assign ? asText(employee?.name, 200) : '';
      const assignmentChanged = assigneeUsername !== String(prior?.assigneeUsername || '') || assignee !== String(prior?.assignee || '');
      if (prior && assignmentChanged && ['Under Review', 'Done', 'Completed'].includes(String(prior.status))) return error('This task is in review or completed.');
      if (prior && !assignee && assignmentChanged && (Number(prior.progress) > 0 || Number(prior.actualHrs) > 0)) return error('Assign a new owner for this task. Work has already been recorded.');
      const patch = { id, projectId: project.id, task: name, title: name, description: asText(input.description),
        assignee, assigneeUsername, assigneeEmployeeId: input.assign ? assigneeId : '', dueDate: date, endDate: date, estimatedHrs: hours,
        priority: asText(input.priority, 30), parentTaskId: parentId, isSubtask: !!parentId, assignmentVersion: version + 1,
        status: !prior || ['Assigned', 'Not Started'].includes(String(prior.status)) ? assignee ? 'Assigned' : 'Not Started' : prior.status,
        ...(!prior ? { progress: 0, actualHrs: 0, dependencies: [] } : {}),
      };
      save(db, () => {
        write(db, 'project_tasks', patch);
        if (input.addToTeam === true && assignee && !self && matches(actor, project.pm)) {
          const team = array<string>(project.team);
          if (!team.some(name => normalizeAccess(name) === normalizeAccess(assignee))) {
            write(db, 'projects', { id: project.id, team: [...team, assignee] });
          }
        }
        activity(db, project.id, actor, assignee && assignmentChanged ? 'Assigned task' : prior ? 'Edited task' : 'Created unassigned task',
          name + (assignee ? ' · ' + assignee : ''));
      });
      bumpDataStamp('project_tasks', 'project_activity', ...(input.addToTeam === true ? ['projects'] : []));
      return NextResponse.json({ task: { ...prior, ...patch }, assignmentChanged, assigneeUsername });
    }

    if (input.kind === 'task') {
      const task = queryById(db, 'project_tasks', id);
      const project = task ? projectFor(db, String(task.projectId)) : null;
      const reviewing = input.action === 'approve' || input.action === 'return';
      if (!task || task.isDeleted || !project ||
          (!canManage(actor, project) && !assignedTo(actor, task) && !(reviewing && canReviewTask(actor, project)))) return error('Task not found.', 404);
      if (['Completed', 'Cancelled', 'On Hold'].includes(String(project.status))) return error('This project is closed or on hold.', 409);
      const key = 'task:' + id;
      const prior = queryById(db, 'project_workspace_records', key);
      const record = parseProjectJson<ProjectTaskUpdate>(prior?.data, blankTaskUpdate(id, Number(task.progress || 0)));
      const taskPatch: Row = { id };
      const action = input.action;
      const text = asText(input.text);
      const execution = ['start', 'block', 'clear-blocker'].includes(action) || action === 'progress' || action === 'time' || action === 'approve' ||
        action === 'return' || action === 'status' && ['In Progress', 'Delayed'].includes(String(input.status));
      if (execution && project.workflowStage && !['in-progress', 'closure'].includes(String(project.workflowStage))) {
        return error('Start project execution before recording work.', 409);
      }
      if (execution && !task.assignee) return error('Assign an employee before recording work.', 409);
      if (action === 'start' || action === 'progress' || action === 'status' && input.status === 'In Progress') {
        if (action === 'start' && record.startedAt) return NextResponse.json({ task: { id, status: task.status, progress: task.progress }, update: record });
        const progress = action === 'start' ? Number(task.progress || 0) :
          action === 'status' ? Math.max(1, Number(task.progress || 0)) : Number(input.progress);
        if (!Number.isInteger(progress) || progress < 0 || progress > 100) return error('Enter progress from 0 to 100.');
        if (['Done', 'Completed', 'Under Review'].includes(String(task.status))) return error('Reopen the task before changing progress.', 409);
        const dependencies = array<{ taskId: string; type: string }>(task.dependencies);
        const blocked = dependencies.filter(dep => dep.type === 'FS').some(dep => {
          const predecessor = queryById(db, 'project_tasks', dep.taskId);
          return !predecessor || predecessor.isDeleted || !['Done', 'Completed'].includes(String(predecessor.status));
        });
        if ((action === 'start' || progress > 0) && blocked) return error('Complete the predecessor tasks first.', 409);
        if (progress === 100 && record.blocker) return error('Clear the blocker before submitting this task.', 409);
        if (progress === 100 && queryAll(db, 'project_task_checklist').some(c => c.taskId === id && c.result === 'Not OK')) {
          return error('A checklist line is marked Not OK. Fix it before marking the task done.', 409);
        }
        if (action === 'start' || progress > 0) record.startedAt ||= now;
        record.progress = progress;
        record.dailyUpdates.push({ date: now, text: text || (action === 'start' ? 'Task started' : 'Progress updated to ' + progress + '%') });
        record.completionApproved = false;
        if (progress === 100) record.returnedForRework = false;
        Object.assign(taskPatch, { progress, status: progress === 100 ? 'Under Review' : record.startedAt ? 'In Progress' : 'Assigned' });
      } else if (action === 'status') {
        const status = asText(input.status, 30);
        const states = ['Not Started', 'Assigned', 'In Progress', 'Delayed'];
        if (!states.includes(status) || ['Completed', 'Done', 'Under Review'].includes(String(task.status))) {
          return error('Use the task completion review to close or return this task.', 409);
        }
        taskPatch.status = status;
        if (status === 'Not Started' || status === 'Assigned') {
          record.progress = 0;
          taskPatch.progress = 0;
        }
      } else if (action === 'dependencies') {
        if (!canManage(actor, project)) return error('Project manager access is required.', 403);
        if (!Array.isArray(input.dependencies)) return error('Enter valid dependencies.');
        const ids = [...new Set((input.dependencies as unknown[]).map(String))];
        const seen = new Set<string>();
        const pending = [...ids];
        while (pending.length) {
          const next = pending.pop()!;
          if (next === id) return error('This dependency would create a cycle.', 409);
          if (seen.has(next)) continue;
          seen.add(next);
          const other = queryById(db, 'project_tasks', next);
          if (!other || other.isDeleted || other.projectId !== project.id) return error('Select dependencies from this project.');
          pending.push(...array<{ taskId: string }>(other.dependencies).map(link => link.taskId));
        }
        const priorLinks = array<{ taskId: string; type: string }>(task.dependencies);
        taskPatch.dependencies = ids.map(taskId => priorLinks.find(link => link.taskId === taskId) || { taskId, type: 'FS' });
      } else if (action === 'block' || action === 'clear-blocker') {
        if (['Completed', 'Done', 'Under Review'].includes(String(task.status))) return error('This task is already complete or under review.', 409);
        if (action === 'block' && !text) return error('Describe what is blocking the task.');
        if (action === 'clear-blocker' && !record.blocker) return error('This task has no open blocker.', 409);
        record.blocker = action === 'block' ? text : '';
        record.dailyUpdates.push({ date: now, text: action === 'block' ? 'Blocked: ' + text : 'Blocker cleared' });
      } else if (action === 'note' && text) {
        const nextStep = asText(input.nextStep, 1000);
        if (nextStep) record.nextStep = nextStep;
        record.dailyUpdates.push({ date: now, text: [text, nextStep && 'Next: ' + nextStep].filter(Boolean).join('\n') });
      } else if (action === 'comment' && text) {
        record.comments.push({ id: randomUUID(), user: by, text, date: now });
      } else if (action === 'time') {
        if (!task.assignee || ['Under Review', 'Done', 'Completed'].includes(String(task.status))) return error('Log time against an assigned task before completion review.', 409);
        if (array<{ taskId: string; type: string }>(task.dependencies).some(dep => dep.type === 'FS' && !['Done', 'Completed'].includes(String(queryById(db, 'project_tasks', dep.taskId)?.status)))) return error('Complete the predecessor tasks first.', 409);
        const hours = Number(input.hours);
        if (!Number.isFinite(hours) || hours <= 0 || hours > 24) return error('Enter up to 24 hours for one entry.');
        /* Optional progress facts with the hours (Projects V2): hours still needed, % complete, expected finish. */
        const remaining = input.remainingHours === undefined || input.remainingHours === '' ? null : Number(input.remainingHours);
        if (remaining !== null && (!Number.isFinite(remaining) || remaining < 0 || remaining > 10000)) return error('Enter the hours still needed (0 or more).');
        const pct = input.progress === undefined || input.progress === '' ? null : Number(input.progress);
        if (pct !== null && (!Number.isInteger(pct) || pct < 0 || pct > 99)) return error('Enter % complete from 0 to 99. Use Mark done at 100%.');
        const finish = asText(input.expectedFinish, 10);
        if (finish && !validDate(finish)) return error('Enter a valid expected finish date.');
        record.timeEntries.push({ id: randomUUID(), user: by, note: text || 'Time entry', hours, date: now });
        taskPatch.actualHrs = Math.round((Number(task.actualHrs || 0) + hours) * 100) / 100;
        if (remaining !== null) record.remainingHours = remaining;
        if (finish) record.expectedFinish = finish;
        /* A checklist can also raise the task's %, so compare with the higher of the two.
           Only a task not yet started moves to In Progress; Delayed and the like stay. */
        if (pct !== null && pct > Math.max(Number(record.progress) || 0, Number(task.progress) || 0)) {
          record.progress = pct;
          record.startedAt ||= now;
          taskPatch.progress = pct;
          if (['', 'Not Started', 'Assigned', 'To Do'].includes(String(task.status || ''))) taskPatch.status = 'In Progress';
        }
      } else if (action === 'approve' || action === 'return') {
        if (!canReviewTask(actor, project)) return error('Project reviewer access is required.', 403);
        if (task.status !== 'Under Review' || record.progress !== 100) return error('The task is not waiting for completion review.', 409);
        if (action === 'approve' && queryAll(db, 'project_task_checklist').some(c => c.taskId === id && c.result === 'Not OK')) {
          return error('A checklist line is marked Not OK. Return the task for rework instead.', 409);
        }
        if (action === 'return' && !text) return error('Enter a reason for rework.');
        record.completionApproved = action === 'approve';
        record.returnedForRework = action === 'return';
        record.reworkNote = text;
        if (action === 'return') record.progress = 90;
        else record.completedAt = now;
        Object.assign(taskPatch, { progress: record.progress, status: action === 'approve' ? 'Completed' : 'In Progress' });
      } else return error('Enter a valid task update.');
      save(db, () => {
        write(db, 'project_workspace_records', { id: key, kind: 'task', recordId: id, projectId: project.id, data: record, version: Number(prior?.version || 0) + 1 });
        if (Object.keys(taskPatch).length > 1) write(db, 'project_tasks', taskPatch);
        activity(db, project.id, actor, 'Task ' + action, String(task.task || task.title || id));
      });
      bumpDataStamp('project_tasks', 'project_workspace_records', 'project_activity');
      return NextResponse.json({ task: taskPatch, update: record });
    }

    if (input.kind === 'task-remove') {
      const task = queryById(db, 'project_tasks', id);
      const project = task ? projectFor(db, String(task.projectId)) : null;
      if (!task || task.isDeleted || !project || !canManage(actor, project)) return error('Task not found.', 404);
      if (['Completed', 'Cancelled', 'On Hold'].includes(String(project.status))) return error('This project is closed or on hold.', 409);
      if (Number(task.actualHrs) > 0 || Number(task.progress) > 0 || ['Under Review', 'Done', 'Completed'].includes(String(task.status))) return error('Keep tasks with recorded work for the audit trail.', 409);
      const linked = queryAll(db, 'project_tasks').some(other => !other.isDeleted && other.projectId === project.id &&
        (other.parentTaskId === id || array<{ taskId: string }>(other.dependencies).some(link => link.taskId === id))) ||
        queryAll(db, 'project_workspace_records').some(row => row.kind === 'milestone' && row.projectId === project.id &&
          array<string>(parseProjectJson<Row>(row.data, {}).taskIds).includes(id));
      if (linked) return error('Remove the task links or subtasks before deleting this task.', 409);
      save(db, () => {
        write(db, 'project_tasks', { id, isDeleted: true });
        activity(db, project.id, actor, 'Removed task', String(task.task || task.title || id));
      });
      bumpDataStamp('project_tasks', 'project_activity');
      return NextResponse.json({ ok: true });
    }

    if (['calendar', 'template', 'risk', 'capacity'].includes(input.kind)) {
      const kind = String(input.kind);
      const record = (input.record || {}) as Row;
      if (!/^[a-z0-9-]{1,140}$/i.test(id)) return error('Invalid workspace reference.');
      const key = kind + ':' + id;
      const prior = queryById(db, 'project_workspace_records', key);
      const projectId = String(prior?.projectId ?? record.projectId ?? '');
      const project = projectId ? projectFor(db, projectId) : null;
      if (projectId ? !project || !canManage(actor, project) : !fullAccess(actor) || kind === 'risk') return error('Project management access is required.', 403);
      if (project && ['Completed', 'Cancelled'].includes(String(project.status))) return error('This project is closed.', 409);
      if (prior && input.import) return NextResponse.json({ ...parseProjectJson<Row>(prior.data, {}), version: prior.version });
      if (Number(input.version || 0) !== Number(prior?.version || 0)) return error('This record changed. Refresh and try again.', 409);
      let data: Row = { id, projectId };
      if (input.action !== 'delete') {
        const name = asText(record.name, 200);
        if (kind === 'calendar') {
          const title = asText(record.title, 200);
          const date = asText(record.date, 10);
          const type = asText(record.type, 30);
          if (!title || !validDate(date) || !['Milestone', 'Deadline', 'Review', 'Meeting'].includes(type)) return error('Enter a title, date and event type.');
          data = { ...data, title, date, type, description: asText(record.description) };
        } else if (kind === 'template') {
          const fields = ['dept', 'category', 'priority', 'riskLevel', 'objectives', 'deliverables', 'desc', 'currency', 'procurementRequired', 'procurementNotes'];
          if (!name || !record.data || typeof record.data !== 'object') return error('Enter a template name.');
          const source = record.data as Row;
          data = { id, name, data: Object.fromEntries(fields.filter(field => typeof source[field] === 'string').map(field => [field, asText(source[field])])) };
        } else if (kind === 'risk') {
          const owner = asText(record.owner, 180);
          const dueDate = asText(record.dueDate, 10);
          if (!name || !owner || !validDate(dueDate) || !['Low', 'Medium', 'High', 'Critical'].includes(String(record.severity)) || !['Open', 'Monitoring', 'Resolved'].includes(String(record.status))) return error('Enter the risk, owner, due date, severity and status.');
          data = { ...data, name, owner, dueDate, severity: record.severity, status: record.status, response: asText(record.response) };
        } else {
          const hours = Number(record.hours);
          const employee = queryById(db, 'employees', id);
          if (!employee || employee.isDeleted || !Number.isFinite(hours) || hours < 0 || hours > 168 || record.hours === '') return error('Enter weekly availability between 0 and 168 hours.');
          data = { id, hours };
        }
      } else if (!prior) return error('Record not found.', 404);
      const version = Number(prior?.version || 0) + 1;
      save(db, () => {
        if (input.action === 'delete') db.run('DELETE FROM project_workspace_records WHERE id = ?', [key]);
        else write(db, 'project_workspace_records', { id: key, kind, recordId: id, projectId, data, version });
        if (project) activity(db, project.id, actor, input.action === 'delete' ? 'Removed ' + kind : 'Saved ' + kind, String(data.name || data.title || id));
      });
      bumpDataStamp('project_workspace_records', 'project_activity');
      return NextResponse.json({ ...data, version });
    }

    if (input.kind === 'legacy') {
      if (!fullAccess(actor)) return error('Project management access is required.', 403);
      const records = Array.isArray(input.records) ? input.records.slice(0, 500) as Row[] : [];
      let imported = 0;
      save(db, () => {
        for (const record of records) {
          const legacyId = asText(record.id, 120);
          const data = record.data as Row | undefined;
          if (!legacyId || !data || typeof data !== 'object') continue;
          if (record.type === 'document') {
            const project = projectFor(db, asText(data.projectId, 120));
            if (!project || queryById(db, 'project_workspace_files', legacyId)) continue;
            write(db, 'project_workspace_files', { id: legacyId, projectId: project.id, name: asText(data.name, 240) || 'Untitled document',
              type: asText(data.type, 60) || 'Other', size: Math.max(0, Number(data.size) || 0),
              uploadedBy: asText(data.uploadedBy, 140) || by, uploadedAt: asText(data.uploadedAt, 40) || now });
          } else if (record.type === 'task' || record.type === 'milestone') {
            const kind = record.type;
            const key = kind + ':' + legacyId;
            const task = kind === 'task' ? queryById(db, 'project_tasks', legacyId) : null;
            const project = projectFor(db, String(kind === 'task' ? task?.projectId || '' : data.projectId || ''));
            if (!project || queryById(db, 'project_workspace_records', key)) continue;
            const payload = kind === 'task' ? { ...blankTaskUpdate(legacyId, Number(task?.progress || 0)), ...data, taskId: legacyId } : { ...data, id: legacyId };
            write(db, 'project_workspace_records', { id: key, kind, recordId: legacyId, projectId: project.id, data: payload, version: 1 });
          } else continue;
          imported++;
        }
      });
      return NextResponse.json({ imported });
    }

    if (input.kind === 'milestone') {
      const record = input.record as Row | undefined;
      const key = 'milestone:' + id;
      const prior = queryById(db, 'project_workspace_records', key);
      const project = projectFor(db, String(prior?.projectId ?? record?.projectId ?? ''));
      if (!id || !project || !canManage(actor, project)) return error('Project manager access is required.', 403);
      if (['Completed', 'Cancelled'].includes(String(project.status))) return error('This project is closed.', 409);
      if (Number(input.version || 0) !== Number(prior?.version || 0)) return error('This milestone changed. Refresh and try again.', 409);
      if (input.action === 'delete' && prior) {
        save(db, () => {
          db.run('DELETE FROM project_workspace_records WHERE id = ?', [key]);
          activity(db, project.id, actor, 'Deleted milestone', asText(record?.name, 200) || id);
        });
        bumpDataStamp('project_activity');
        return NextResponse.json({ ok: true });
      }
      if (!record || !asText(record.name) || record.projectId !== project.id) return error('Enter a milestone name and project.');
      const taskIds = Array.isArray(record.taskIds) ? [...new Set(record.taskIds.map(String))] : [];
      if (taskIds.some(taskId => queryById(db, 'project_tasks', taskId)?.projectId !== project.id)) return error('Link tasks from this project.');
      const status = ['Pending', 'In Progress', 'Completed'].includes(String(record.status)) ? record.status : 'Pending';
      const previous = parseProjectJson<Row>(prior?.data, {});
      const data = { id, projectId: project.id, name: asText(record.name, 200), description: asText(record.description), taskIds,
        dueDate: asText(record.dueDate, 10), status, progress: Math.min(100, Math.max(0, Number(record.progress) || 0)),
        priority: asText(record.priority, 30), createdBy: previous.createdBy || by, createdAt: previous.createdAt || now,
        completedDate: status === 'Completed' ? previous.completedDate || now.slice(0, 10) : '',
        files: Array.isArray(record.files) ? record.files : previous.files,
      };
      const version = Number(prior?.version || 0) + 1;
      save(db, () => {
        write(db, 'project_workspace_records', { id: key, kind: 'milestone', recordId: id, projectId: project.id, data, version });
        activity(db, project.id, actor, prior ? 'Updated milestone' : 'Created milestone', data.name);
      });
      bumpDataStamp('project_activity');
      return NextResponse.json({ ...data, version });
    }
    return error('Unknown project workspace action.');
  } catch (cause) {
    console.error('[project workspace]', cause);
    return error('Could not save the project workspace update.', 500);
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const db = await getDb();
  const id = req.nextUrl.searchParams.get('file') || '';
  const file = queryById(db, 'project_workspace_files', id);
  const project = file ? projectFor(db, String(file.projectId)) : null;
  const actor = { ...auth.user, username: auth.username };
  if (!file || !project || !canManage(actor, project)) return error('File not found.', 404);
  if (['Completed', 'Cancelled'].includes(String(project.status))) return error('This project is closed.', 409);
  save(db, () => {
    db.run('DELETE FROM project_workspace_files WHERE id = ?', [id]);
    activity(db, project.id, actor, 'Deleted document', String(file.name));
  });
  bumpDataStamp('project_activity');
  return NextResponse.json({ ok: true });
}

