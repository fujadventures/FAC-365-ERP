/**
 * My Tasks & Daily Work — tasks.
 *
 * GET  /api/my-tasks            my tasks, plus the team's when I am a manager
 *      ?scope=mine|team|all
 * POST /api/my-tasks            create a task (for myself, or for my team)
 *
 * The role rules live in `src/lib/my-tasks.ts` and are enforced here, so the
 * screen never decides permissions on its own.
 */
import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getAllTasks, saveTask, getTaskById } from '@/lib/my-task-store';
import {
  actorOf, canAssignTo, canSeeTask, emptyExtension, taskReminders, TASK_STATUSES,
} from '@/lib/my-tasks';
import { USERS } from '@/data/users';
import { alertTaskAssigned } from '@/lib/my-task-notify';
import type { MyTask, MyTaskPriority, MyTaskStatus, TaskRecurrence, TaskSubtask } from '@/types/my-tasks';
import type { SystemUser } from '@/types';

const uid = () => `${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
const nowIso = () => new Date().toISOString();

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const actor = actorOf(auth.user);
  const scope = req.nextUrl.searchParams.get('scope') || 'mine';
  const all = await getAllTasks();
  const visible = all.filter(t => canSeeTask(t, actor));
  const list = scope === 'mine'
    ? visible.filter(t => t.assignedTo === actor.username || t.assignedBy === actor.username)
    : visible;
  return NextResponse.json({
    tasks: list,
    reminders: taskReminders(list, actor.username),
  });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const actor = actorOf(auth.user);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request body' }, { status: 400 }); }

  const title = String(body.title ?? '').trim();
  if (!title) return NextResponse.json({ error: 'Task name is required' }, { status: 400 });

  const status = String(body.status ?? 'Not Started') as MyTaskStatus;
  if (!TASK_STATUSES.includes(status)) return NextResponse.json({ error: `Unknown status: ${status}` }, { status: 400 });

  const targetUsername = String(body.assignedTo ?? actor.username);
  const target = (USERS as SystemUser[]).find(u => u.username === targetUsername);
  const targetDept = target?.dept || String(body.dept ?? actor.dept);

  if (!canAssignTo(actor, targetUsername, targetDept)) {
    return NextResponse.json({ error: 'You can only give tasks to people in your own team' }, { status: 403 });
  }

  const startDate = String(body.startDate ?? '');
  const dueDate = String(body.dueDate ?? '');
  if (startDate && dueDate && dueDate < startDate) {
    return NextResponse.json({ error: 'The due date is before the start date' }, { status: 400 });
  }

  const subtasks: TaskSubtask[] = Array.isArray(body.subtasks)
    ? (body.subtasks as { title?: string; done?: boolean }[])
      .filter(s => String(s.title ?? '').trim())
      .map(s => ({ id: uid(), title: String(s.title).trim(), done: !!s.done }))
    : [];

  const progress = Math.max(0, Math.min(100, Number(body.progress ?? 0) || 0));
  const parentId = String(body.parentId ?? '');
  if (parentId) {
    const parent = await getTaskById(parentId);
    if (!parent) return NextResponse.json({ error: 'Parent task not found' }, { status: 404 });
    if (!canSeeTask(parent, actor)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const task: MyTask = {
    id: `T-${uid()}`,
    title,
    description: String(body.description ?? ''),
    status,
    priority: (String(body.priority ?? 'Medium') as MyTaskPriority),
    assignedTo: targetUsername,
    assignedToName: target?.name || String(body.assignedToName ?? actor.name),
    assignedBy: actor.username,
    assignedByName: actor.name,
    dept: targetDept,
    startDate,
    dueDate,
    progress,
    parentId,
    subtasks,
    comments: [],
    attachments: Array.isArray(body.attachments) ? (body.attachments as MyTask['attachments']) : [],
    extension: emptyExtension(),
    recurrence: (String(body.recurrence ?? 'None') as TaskRecurrence),
    createdBy: actor.username,
    createdByName: actor.name,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    completedAt: '',
    auditTrail: [{
      id: uid(), action: 'Created', user: actor.username, userName: actor.name,
      date: nowIso(), details: targetUsername === actor.username ? 'Personal task' : `Given to ${target?.name || targetUsername}`,
    }],
  };

  const ok = await saveTask(task);
  if (!ok) return NextResponse.json({ error: 'The task could not be saved' }, { status: 500 });
  /* Tell the person who must do it: in-app always, email in working hours. */
  void alertTaskAssigned(task);
  return NextResponse.json({ success: true, task }, { status: 201 });
}
