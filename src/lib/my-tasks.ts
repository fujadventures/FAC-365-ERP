/**
 * My Tasks & Daily Work — pure business rules (no React, no DB).
 *
 * Kept side-effect-free so the vitest suite can test permissions, status
 * rules and reminder building without starting sql.js.
 */
import type {
  MyTask,
  MyTaskPriority,
  MyTaskStatus,
  StickyNote,
  TaskExtension,
  TaskRecurrence,
  TaskReminder,
} from '@/types/my-tasks';
import type { SystemUser } from '@/types';

export const TASK_STATUSES: MyTaskStatus[] = [
  'Not Started', 'In Progress', 'Pending Approval', 'On Hold', 'Completed', 'Overdue', 'Cancelled',
];

/** Statuses an employee can still work on. */
export const OPEN_STATUSES: MyTaskStatus[] = ['Not Started', 'In Progress', 'Pending Approval', 'On Hold'];

export const TASK_PRIORITIES: MyTaskPriority[] = ['Low', 'Medium', 'High', 'Urgent'];

export const TASK_RECURRENCES: TaskRecurrence[] = ['None', 'Daily', 'Weekly', 'Monthly'];

/** Sticky note colours, all from the FAC360 palette. */
export const STICKY_COLOURS = ['Sand', 'Teal', 'Amber', 'Green', 'Crimson'] as const;

export const STICKY_COLOUR_HEX: Record<string, string> = {
  Sand: '#F3EEE3',
  Teal: '#E1EDF2',
  Amber: '#F7EBDF',
  Green: '#E4EFE8',
  Crimson: '#F4E4E1',
};

export const TASK_STATUS_TONE: Record<string, 'nu' | 'at' | 'in' | 'ok' | 'cr'> = {
  'Not Started': 'nu',
  'In Progress': 'in',
  'Pending Approval': 'at',
  'On Hold': 'at',
  Completed: 'ok',
  Overdue: 'cr',
  Cancelled: 'nu',
};

export interface TaskActor {
  username: string;
  name: string;
  role: string;
  dept: string;
}

export const isTaskAdmin = (a: TaskActor | null): boolean => !!a && a.role === 'Super Admin';

/** The signed-in user, reduced to the fields the task rules need. */
export function actorOf(user: SystemUser): TaskActor {
  return { username: user.username, name: user.name, role: user.role, dept: user.dept };
}

/** A task starts with no deadline-extension request. */
export function emptyExtension(): TaskExtension {
  return {
    status: 'None', requestedDue: '', reason: '',
    requestedBy: '', requestedByName: '', requestedAt: '',
  };
}

/** A manager is any Manager, an organisation manager or a Super Admin. */
export const isTaskManager = (a: TaskActor | null): boolean =>
  !!a && (a.role === 'Manager' || a.role === 'Super Admin');

/** Today in the org timezone (Asia/Dubai, UTC+4) as YYYY-MM-DD. */
export function todayInDubai(now: Date = new Date()): string {
  return new Date(now.getTime() + 4 * 3600_000).toISOString().slice(0, 10);
}

/** The status to show: an open task past its due date shows as Overdue. */
export function displayStatus(task: Pick<MyTask, 'status' | 'dueDate'>, today: string = todayInDubai()): MyTaskStatus {
  if (OPEN_STATUSES.includes(task.status) && task.dueDate && task.dueDate < today) return 'Overdue';
  return task.status;
}

export const isTaskDone = (t: Pick<MyTask, 'status'>) => t.status === 'Completed' || t.status === 'Cancelled';

/** Counters for the KPI cards. */
export function taskCounters(tasks: MyTask[], today: string = todayInDubai()) {
  const live = tasks.filter(t => t.status !== 'Cancelled');
  return {
    total: live.length,
    completed: live.filter(t => t.status === 'Completed').length,
    inProgress: live.filter(t => t.status === 'In Progress').length,
    dueToday: live.filter(t => !isTaskDone(t) && t.dueDate === today).length,
    overdue: live.filter(t => displayStatus(t, today) === 'Overdue').length,
    onHold: live.filter(t => t.status === 'On Hold').length,
    pendingApproval: live.filter(t => t.status === 'Pending Approval').length,
  };
}

/* ── Permissions ─────────────────────────────────────────────────────────────── */

/** Own task: the actor is the assignee or the person who gave the task. */
export function isMine(task: Pick<MyTask, 'assignedTo' | 'assignedBy' | 'createdBy'>, actor: TaskActor | null): boolean {
  if (!actor) return false;
  return [task.assignedTo, task.assignedBy, task.createdBy].includes(actor.username);
}

/** A manager sees the tasks of their own department; an administrator sees all. */
export function isInTeam(task: Pick<MyTask, 'dept'>, actor: TaskActor | null): boolean {
  if (!actor) return false;
  if (isTaskAdmin(actor)) return true;
  if (!isTaskManager(actor)) return false;
  return !!task.dept && task.dept === actor.dept;
}

export function canSeeTask(task: Pick<MyTask, 'assignedTo' | 'assignedBy' | 'createdBy' | 'dept'>, actor: TaskActor | null): boolean {
  return isMine(task, actor) || isInTeam(task, actor);
}

/** Change of title, dates, priority and so on. */
export function canEditTask(task: Pick<MyTask, 'assignedTo' | 'assignedBy' | 'createdBy' | 'dept'>, actor: TaskActor | null): boolean {
  if (!actor) return false;
  if (isMine(task, actor) || isTaskAdmin(actor)) return true;
  return isInTeam(task, actor);
}

/** Only the person who gave the task, or an administrator, can delete it. */
export function canDeleteTask(task: Pick<MyTask, 'assignedTo' | 'assignedBy' | 'createdBy' | 'dept'>, actor: TaskActor | null): boolean {
  if (!actor) return false;
  if (isTaskAdmin(actor)) return true;
  if (task.assignedBy === actor.username || task.createdBy === actor.username) return true;
  return false;
}

/** Give a task to another person. Employees give tasks to themselves only. */
export function canAssignTo(actor: TaskActor | null, targetUsername: string, targetDept: string): boolean {
  if (!actor) return false;
  if (targetUsername === actor.username) return true;
  if (isTaskAdmin(actor)) return true;
  return isTaskManager(actor) && targetDept === actor.dept;
}

/** Only the assignee can ask for more time. */
export function canRequestExtension(task: Pick<MyTask, 'assignedTo'>, actor: TaskActor | null): boolean {
  return !!actor && task.assignedTo === actor.username;
}

/** The manager of the task's department, or an administrator, decides. */
export function canDecideExtension(task: Pick<MyTask, 'assignedTo' | 'dept'>, actor: TaskActor | null): boolean {
  if (!actor) return false;
  if (isTaskAdmin(actor)) return true;
  return isTaskManager(actor) && task.dept === actor.dept && task.assignedTo !== actor.username;
}

/* ── Validation ──────────────────────────────────────────────────────────────── */

export interface TaskInput {
  title?: string;
  description?: string;
  status?: string;
  priority?: string;
  assignedTo?: string;
  assignedToName?: string;
  dept?: string;
  startDate?: string;
  dueDate?: string;
  progress?: number;
  parentId?: string;
  recurrence?: string;
  cancelledReason?: string;
}

/** Returns the list of problems; empty means the input is accepted. */
export function validateTaskInput(input: TaskInput): string[] {
  const errors: string[] = [];
  if (!String(input.title ?? '').trim()) errors.push('Task name is required');
  if (input.status && !TASK_STATUSES.includes(input.status as MyTaskStatus)) errors.push(`Unknown status: ${input.status}`);
  if (input.priority && !TASK_PRIORITIES.includes(input.priority as MyTaskPriority)) errors.push(`Unknown priority: ${input.priority}`);
  if (input.recurrence && !TASK_RECURRENCES.includes(input.recurrence as TaskRecurrence)) errors.push(`Unknown repeat rule: ${input.recurrence}`);
  if (input.startDate && input.dueDate && input.dueDate < input.startDate) errors.push('The due date is before the start date');
  if (input.progress !== undefined && (input.progress < 0 || input.progress > 100 || Number.isNaN(input.progress))) {
    errors.push('Progress must be between 0 and 100');
  }
  return errors;
}

/** Next due date for a repeating task, or '' when it does not repeat. */
export function nextDueDate(dueDate: string, recurrence: TaskRecurrence): string {
  if (!dueDate || recurrence === 'None') return '';
  const d = new Date(dueDate + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return '';
  if (recurrence === 'Daily') d.setUTCDate(d.getUTCDate() + 1);
  if (recurrence === 'Weekly') d.setUTCDate(d.getUTCDate() + 7);
  if (recurrence === 'Monthly') d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString().slice(0, 10);
}

/* ── Sticky note privacy ─────────────────────────────────────────────────────── */

export function canSeeNote(note: Pick<StickyNote, 'owner' | 'sharedWith'>, actor: TaskActor | null): boolean {
  if (!actor) return false;
  if (note.owner === actor.username) return true;
  if ((note.sharedWith ?? []).includes(actor.username)) return true;
  return isTaskAdmin(actor);
}

/* ── Reminders ───────────────────────────────────────────────────────────────── */

/**
 * Reminders that should be sent today for one person's tasks.
 * The store keeps a log, so a key that was already delivered is skipped.
 */
export function taskReminders(
  tasks: MyTask[],
  username: string,
  today: string = todayInDubai(),
  daysAhead = 1,
): TaskReminder[] {
  const limit = new Date(today + 'T00:00:00Z');
  limit.setUTCDate(limit.getUTCDate() + daysAhead);
  const soon = limit.toISOString().slice(0, 10);
  const out: TaskReminder[] = [];
  for (const t of tasks) {
    if (t.assignedTo !== username) continue;
    if (isTaskDone(t)) continue;
    if (!t.dueDate) continue;
    const state = displayStatus(t, today);
    if (state === 'Overdue') {
      out.push({
        key: `task-overdue:${t.id}:${username}:${today}`,
        kind: 'task-overdue',
        title: 'Task overdue',
        message: `"${t.title}" was due on ${t.dueDate}.`,
        due: t.dueDate,
        taskId: t.id,
      });
    } else if (t.dueDate >= today && t.dueDate <= soon) {
      out.push({
        key: `task-due:${t.id}:${username}:${t.dueDate}`,
        kind: 'task-due',
        title: 'Task due soon',
        message: `"${t.title}" is due on ${t.dueDate}.`,
        due: t.dueDate,
        taskId: t.id,
      });
    }
  }
  return out;
}

/** Reminder for a day with no submitted daily report. */
export function missingDailyReportReminder(
  hasReportToday: boolean,
  username: string,
  today: string = todayInDubai(),
): TaskReminder | null {
  if (hasReportToday) return null;
  return {
    key: `report-missing:${username}:${today}`,
    kind: 'report-missing',
    title: 'Daily report missing',
    message: `Your daily work report for ${today} is not submitted yet.`,
    due: today,
  };
}
