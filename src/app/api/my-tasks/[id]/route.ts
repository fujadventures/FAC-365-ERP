/**
 * My Tasks & Daily Work — one task.
 *
 * GET    /api/my-tasks/[id]   read one task I am allowed to see
 * PATCH  /api/my-tasks/[id]   change it (fields, status, progress, assignment,
 *                             deadline extension request or decision)
 * DELETE /api/my-tasks/[id]   delete it (assigner or administrator only)
 */
import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getTaskById, saveTask, deleteTask, getAllTasks } from '@/lib/my-task-store';
import {
  actorOf, canAssignTo, canDecideExtension, canDeleteTask, canEditTask, canRequestExtension, canSeeTask,
  emptyExtension, nextDueDate, TASK_PRIORITIES, TASK_RECURRENCES, TASK_STATUSES,
  type TaskActor,
} from '@/lib/my-tasks';
import { USERS } from '@/data/users';
import { alertTaskAssigned } from '@/lib/my-task-notify';
import type { MyTask, MyTaskPriority, MyTaskStatus, TaskRecurrence } from '@/types/my-tasks';
import type { SystemUser } from '@/types';

const uid = () => `${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
const nowIso = () => new Date().toISOString();

function audit(task: MyTask, actor: TaskActor, action: string, details: string) {
  task.auditTrail = [{
    id: uid(), action, user: actor.username, userName: actor.name, date: nowIso(), details,
  }, ...(task.auditTrail ?? [])];
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const task = await getTaskById(id);
  if (!task) return NextResponse.json({ error: 'Task not found' }, { status: 404 });
  if (!canSeeTask(task, actorOf(auth.user))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  return NextResponse.json({ task });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const actor = actorOf(auth.user);
  const { id } = await params;
  const task = await getTaskById(id);
  if (!task) return NextResponse.json({ error: 'Task not found' }, { status: 404 });
  if (!canSeeTask(task, actor)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request body' }, { status: 400 }); }
  const action = String(body.action ?? 'update');

  /* ── Deadline extension ─────────────────────────────────────────────────── */
  if (action === 'request-extension') {
    if (!canRequestExtension(task, actor)) {
      return NextResponse.json({ error: 'Only the person doing the task can ask for more time' }, { status: 403 });
    }
    const requestedDue = String(body.requestedDue ?? '');
    const reason = String(body.reason ?? '').trim();
    if (!requestedDue) return NextResponse.json({ error: 'Choose the new due date' }, { status: 400 });
    if (!reason) return NextResponse.json({ error: 'Say why you need more time' }, { status: 400 });
    if (requestedDue <= task.dueDate) return NextResponse.json({ error: 'The new date must be after the current due date' }, { status: 400 });
    task.extension = {
      status: 'Pending', requestedDue, reason,
      requestedBy: actor.username, requestedByName: actor.name, requestedAt: nowIso(),
    };
    audit(task, actor, 'Extension requested', `New due date ${requestedDue}: ${reason}`);
    task.updatedAt = nowIso();
    await saveTask(task);
    return NextResponse.json({ success: true, task });
  }

  if (action === 'decide-extension') {
    if (!canDecideExtension(task, actor)) {
      return NextResponse.json({ error: 'Only the manager of this team can decide' }, { status: 403 });
    }
    if (task.extension?.status !== 'Pending') {
      return NextResponse.json({ error: 'There is no open extension request' }, { status: 400 });
    }
    const approve = !!body.approve;
    const comment = String(body.comment ?? '');
    task.extension = {
      ...task.extension,
      status: approve ? 'Approved' : 'Rejected',
      decidedBy: actor.username,
      decidedByName: actor.name,
      decidedAt: nowIso(),
      comment,
    };
    if (approve) {
      audit(task, actor, 'Extension approved', `Due date moved to ${task.extension.requestedDue}`);
      task.dueDate = task.extension.requestedDue;
      if (task.status === 'Overdue') task.status = 'In Progress';
    } else {
      audit(task, actor, 'Extension refused', comment || 'The due date stays the same');
    }
    task.updatedAt = nowIso();
    await saveTask(task);
    return NextResponse.json({ success: true, task });
  }

  /* ── Everything else changes the task fields ─────────────────────────────── */
  if (!canEditTask(task, actor)) {
    return NextResponse.json({ error: 'You cannot change this task' }, { status: 403 });
  }

  let reassigned = false;
  if (body.assignedTo !== undefined) {
    const targetUsername = String(body.assignedTo);
    const target = (USERS as SystemUser[]).find(u => u.username === targetUsername);
    const targetDept = target?.dept || task.dept;
    if (!canAssignTo(actor, targetUsername, targetDept)) {
      return NextResponse.json({ error: 'You can only give tasks to people in your own team' }, { status: 403 });
    }
    if (targetUsername !== task.assignedTo) {
      const previous = task.assignedToName || task.assignedTo;
      task.assignedTo = targetUsername;
      task.assignedToName = target?.name || targetUsername;
      task.dept = targetDept;
      reassigned = true;
      audit(task, actor, 'Reassigned', `Moved from ${previous} to ${task.assignedToName}`);
    }
  }

  if (body.title !== undefined) {
    const title = String(body.title).trim();
    if (!title) return NextResponse.json({ error: 'Task name is required' }, { status: 400 });
    task.title = title;
  }
  if (body.description !== undefined) task.description = String(body.description);
  if (body.priority !== undefined) {
    const p = String(body.priority) as MyTaskPriority;
    if (!TASK_PRIORITIES.includes(p)) return NextResponse.json({ error: `Unknown priority: ${p}` }, { status: 400 });
    task.priority = p;
  }
  if (body.recurrence !== undefined) {
    const r = String(body.recurrence) as TaskRecurrence;
    if (!TASK_RECURRENCES.includes(r)) return NextResponse.json({ error: `Unknown repeat rule: ${r}` }, { status: 400 });
    task.recurrence = r;
  }
  if (body.startDate !== undefined) task.startDate = String(body.startDate);
  if (body.dueDate !== undefined) task.dueDate = String(body.dueDate);
  if (task.startDate && task.dueDate && task.dueDate < task.startDate) {
    return NextResponse.json({ error: 'The due date is before the start date' }, { status: 400 });
  }
  if (body.progress !== undefined) {
    const n = Number(body.progress);
    if (Number.isNaN(n) || n < 0 || n > 100) return NextResponse.json({ error: 'Progress must be between 0 and 100' }, { status: 400 });
    task.progress = n;
  }
  if (Array.isArray(body.subtasks)) {
    task.subtasks = (body.subtasks as { id?: string; title?: string; done?: boolean }[])
      .filter(s => String(s.title ?? '').trim())
      .map(s => ({ id: s.id || uid(), title: String(s.title).trim(), done: !!s.done }));
    const done = task.subtasks.filter(s => s.done).length;
    task.progress = task.subtasks.length ? Math.round((done / task.subtasks.length) * 100) : task.progress;
  }
  if (Array.isArray(body.attachments)) task.attachments = body.attachments as MyTask['attachments'];

  /* ── Status changes ─────────────────────────────────────────────────────── */
  if (body.status !== undefined) {
    const next = String(body.status) as MyTaskStatus;
    if (!TASK_STATUSES.includes(next)) return NextResponse.json({ error: `Unknown status: ${next}` }, { status: 400 });
    if (next !== task.status) {
      task.status = next;
      if (next === 'Completed') {
        task.progress = 100;
        task.completedAt = nowIso();
        audit(task, actor, 'Completed', 'Task marked as completed');
      } else if (next === 'Cancelled') {
        task.cancelledReason = String(body.cancelledReason ?? '');
        audit(task, actor, 'Cancelled', task.cancelledReason || 'Task cancelled');
      } else {
        if (next === 'In Progress' && !task.startDate) task.startDate = nowIso().slice(0, 10);
        task.completedAt = '';
        audit(task, actor, 'Status changed', `Now ${next}`);
      }
    }
  }

  if (body.action === 'complete' && task.status !== 'Completed') {
    task.status = 'Completed';
    task.progress = 100;
    task.completedAt = nowIso();
    audit(task, actor, 'Completed', 'Task marked as completed');
  }

  task.updatedAt = nowIso();
  await saveTask(task);

  /* A new owner hears about the task, by email in working hours. */
  if (reassigned) void alertTaskAssigned(task);

  /* A repeating task makes its next occurrence once it is finished. */
  let nextTask: MyTask | null = null;
  if (task.status === 'Completed' && task.recurrence !== 'None') {
    const nextDue = nextDueDate(task.dueDate, task.recurrence);
    if (nextDue) {
      const already = (await getAllTasks()).some(t => t.parentId === task.id && t.dueDate === nextDue);
      if (!already) {
        const priorStart = task.startDate;
        nextTask = {
          ...task,
          id: `T-${uid()}`,
          status: 'Not Started',
          progress: 0,
          startDate: priorStart ? nextDueDate(priorStart, task.recurrence) : '',
          dueDate: nextDue,
          completedAt: '',
          extension: emptyExtension(),
          subtasks: task.subtasks.map(s => ({ ...s, id: uid(), done: false })),
          comments: [],
          createdAt: nowIso(),
          updatedAt: nowIso(),
          auditTrail: [{
            id: uid(), action: 'Created', user: actor.username, userName: actor.name,
            date: nowIso(), details: `Next ${task.recurrence.toLowerCase()} occurrence of ${task.title}`,
          }],
        };
        await saveTask(nextTask);
      }
    }
  }

  return NextResponse.json({ success: true, task, nextTask });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const task = await getTaskById(id);
  if (!task) return NextResponse.json({ error: 'Task not found' }, { status: 404 });
  if (!canDeleteTask(task, actorOf(auth.user))) {
    return NextResponse.json({ error: 'Only the person who gave the task can delete it' }, { status: 403 });
  }
  const ok = await deleteTask(id);
  if (!ok) return NextResponse.json({ error: 'The task could not be deleted' }, { status: 500 });
  return NextResponse.json({ success: true });
}
