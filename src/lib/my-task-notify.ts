/**
 * My Tasks & Daily Work — one place that sends the six alerts.
 *
 * Every alert goes to two channels: the in-app log (`my_task_notifications`)
 * and email. The log stops the same event from reaching the same person twice
 * per channel.
 *
 * Email is only sent in working hours and when the person is not on approved
 * leave. Outside those times the alert stays in the in-app log, so the person
 * sees it when they next open the page. Nothing is lost.
 */
import { getDb, queryAll } from '@/lib/db';
import { getSettings } from '@/lib/settings-store';
import { sendEmail, isEmailConfigured } from '@/lib/email';
import { TEMPLATES } from '@/lib/email-templates';
import { notificationAlreadySent, recordNotification, makeNotificationId } from '@/lib/my-task-store';
import { todayInDubai } from '@/lib/my-tasks';
import { USERS } from '@/data/users';
import type { MyTask, TaskComment, TaskNotificationKind, TaskReminder } from '@/types/my-tasks';
import type { EmployeeWorkReport } from '@/types/work-reports';
import type { SystemUser } from '@/types';

const TZ = 'Asia/Dubai';
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export type SkipReason =
  | 'not-configured'
  | 'no-address'
  | 'duplicate'
  | 'outside-hours'
  | 'rest-day'
  | 'on-leave'
  | 'send-failed';

export interface Gate {
  allowed: boolean;
  reason: Extract<SkipReason, 'outside-hours' | 'rest-day' | 'on-leave'> | '';
}

export interface AlertInput {
  eventKey: string;
  kind: TaskNotificationKind;
  username: string;
  subject: string;
  html: string;
  message: string;
  taskId?: string;
  reportId?: string;
  now?: Date;
}

export interface AlertResult {
  inApp: boolean;
  emailed: boolean;
  skipped?: SkipReason;
}

/* ── Working hours and approved leave ────────────────────────────────────────── */

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : NaN;
}

/** Local day name and minute of the day in Dubai. */
function dubaiClock(now: Date): { day: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => parts.find(p => p.type === t)?.value || '';
  const hour = Number(get('hour')) || 0;
  return { day: get('weekday'), minutes: hour * 60 + (Number(get('minute')) || 0) };
}

/** True when the person has an approved leave request that covers the date. */
export async function isOnApprovedLeave(username: string, date: string): Promise<boolean> {
  const user = (USERS as SystemUser[]).find(u => u.username === username);
  if (!user) return false;
  const db = await getDb();
  return queryAll(db, 'leave_requests').some(row => {
    if (String(row.status ?? '') !== 'Approved') return false;
    const empId = String(row.empId ?? '');
    const empName = String(row.empName ?? '');
    const mine = empId === username || empId === String((user as unknown as { id?: string }).id ?? '') || (!!empName && empName === user.name);
    if (!mine) return false;
    const from = String(row.from ?? row.startDate ?? '');
    const to = String(row.to ?? row.endDate ?? '') || from;
    return !!from && from <= date && date <= to;
  });
}

/**
 * Decide if an email may go to this person now.
 * Working days and hours come from the HR attendance settings, so a change in
 * HR Settings also changes when alerts are sent.
 */
export async function workingGate(username: string, now: Date = new Date()): Promise<Gate> {
  const settings = await getSettings();
  const start = toMinutes(settings.attendWorkStart || '08:00');
  const end = toMinutes(settings.attendWorkEnd || '16:00');
  const weekend = String(settings.attendWeekendDays ?? 'Sat,Sun')
    .split(',').map(s => s.trim()).filter(Boolean);
  const { day, minutes } = dubaiClock(now);

  if (Number.isFinite(start) && Number.isFinite(end) && (minutes < start || minutes >= end)) {
    return { allowed: false, reason: 'outside-hours' };
  }
  /* A weekend day that is not a one-off holiday. A person may still work on it. */
  if (weekend.includes(day) && !(await isOnApprovedLeave(username, todayInDubai(now)))) {
    const holiday = String(settings.attendPublicHolidays ?? '').split(',').map(s => s.trim());
    if (!holiday.includes(todayInDubai(now))) return { allowed: false, reason: 'rest-day' };
  }
  if (await isOnApprovedLeave(username, todayInDubai(now))) {
    return { allowed: false, reason: 'on-leave' };
  }
  return { allowed: true, reason: '' };
}

/* ── Delivery ────────────────────────────────────────────────────────────────── */

/**
 * Write the in-app record, then email the same alert when the person is at
 * work and not on leave. Safe to call from any route: it never throws.
 */
export async function deliverTaskAlert(input: AlertInput): Promise<AlertResult> {
  try {
    const now = input.now ?? new Date();
    const createdAt = now.toISOString();
    const data = JSON.stringify({ title: input.subject, message: input.message });

    let inApp = false;
    if (!(await notificationAlreadySent(input.eventKey, 'in-app'))) {
      await recordNotification({
        id: makeNotificationId(input.eventKey, 'in-app'),
        eventKey: input.eventKey,
        kind: input.kind,
        username: input.username,
        channel: 'in-app',
        taskId: input.taskId,
        reportId: input.reportId,
        createdAt,
        data,
      });
      inApp = true;
    }

    if (!isEmailConfigured()) return { inApp, emailed: false, skipped: 'not-configured' };
    const email = (USERS as SystemUser[]).find(u => u.username === input.username)?.email;
    if (!email) return { inApp, emailed: false, skipped: 'no-address' };
    if (await notificationAlreadySent(input.eventKey, 'email')) {
      return { inApp, emailed: false, skipped: 'duplicate' };
    }
    const gate = await workingGate(input.username, now);
    if (!gate.allowed) return { inApp, emailed: false, skipped: gate.reason || 'outside-hours' };

    const sent = await sendEmail({ to: [email], subject: input.subject, html: input.html });
    if (!sent.success) return { inApp, emailed: false, skipped: 'send-failed' };

    await recordNotification({
      id: makeNotificationId(input.eventKey, 'email'),
      eventKey: input.eventKey,
      kind: input.kind,
      username: input.username,
      channel: 'email',
      taskId: input.taskId,
      reportId: input.reportId,
      createdAt,
      data,
    });
    return { inApp, emailed: true };
  } catch (e) {
    console.error('[my-task-notify] alert failed:', e);
    return { inApp: false, emailed: false, skipped: 'send-failed' };
  }
}

/** Fire-and-forget wrapper for routes: a failed alert never blocks the action. */
export function deliverSafe(input: AlertInput): Promise<AlertResult> {
  return deliverTaskAlert(input);
}

/* ── The six alerts ─────────────────────────────────────────────────────────── */

const dateText = (iso?: string) => (iso ? new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'no date');

/** 1. A new task was given to somebody. */
export function alertTaskAssigned(task: MyTask): Promise<AlertResult> {
  if (!task.assignedTo || task.assignedTo === task.assignedBy) return Promise.resolve({ inApp: false, emailed: false });
  return deliverSafe({
    eventKey: `task-assigned:${task.id}:${task.assignedTo}`,
    kind: 'task-assigned',
    username: task.assignedTo,
    subject: `New task: ${task.title}`,
    message: `${task.assignedByName || 'Your manager'} gave you "${task.title}". Due ${dateText(task.dueDate)}.`,
    html: TEMPLATES.taskAssigned(
      task.assignedToName || task.assignedTo, task.title, task.assignedByName || task.assignedBy,
      task.dueDate, task.priority, task.description, task.id,
    ),
    taskId: task.id,
  });
}

/** 2. A manager, or the person who gave the task, wrote a comment. */
export function alertTaskComment(task: MyTask, comment: TaskComment, fromName: string): Promise<AlertResult> {
  const recipient = task.assignedTo === comment.user ? task.assignedBy : task.assignedTo;
  if (!recipient || recipient === comment.user) return Promise.resolve({ inApp: false, emailed: false });
  return deliverSafe({
    eventKey: `task-comment:${task.id}:${comment.id}:${recipient}`,
    kind: 'task-comment',
    username: recipient,
    subject: `Comment on "${task.title}"`,
    message: `${fromName} wrote: ${comment.text}`,
    html: TEMPLATES.taskComment(recipient, fromName, task.title, comment.text, dateText(comment.date), task.id),
    taskId: task.id,
  });
}

/** 3–5. Due soon, overdue and missing daily report reminders. */
export function alertReminder(reminder: TaskReminder, username: string, taskTitle: string, date = todayInDubai()): Promise<AlertResult> {
  let subject = reminder.title;
  let html = '';
  if (reminder.kind === 'task-overdue') {
    subject = `Task overdue: ${taskTitle}`;
    html = TEMPLATES.taskOverdue(username, taskTitle, dateText(reminder.due), reminder.taskId);
  } else if (reminder.kind === 'task-due') {
    subject = `Task due soon: ${taskTitle}`;
    html = TEMPLATES.taskDueSoon(username, taskTitle, dateText(reminder.due), reminder.taskId);
  } else if (reminder.kind === 'report-missing') {
    subject = `Daily work report missing — ${dateText(date)}`;
    html = TEMPLATES.dailyReportMissing(username, dateText(date));
  } else {
    return Promise.resolve({ inApp: false, emailed: false });
  }
  return deliverSafe({
    eventKey: reminder.key,
    kind: reminder.kind,
    username,
    subject,
    message: reminder.message,
    html,
    taskId: reminder.taskId,
    reportId: reminder.reportId,
  });
}

/** 6. A daily report was approved, rejected or sent back for changes. */
export function alertDailyDecision(
  report: EmployeeWorkReport,
  decision: 'approved' | 'rejected' | 'returned',
  decidedBy: string,
  comment: string,
): Promise<AlertResult> {
  const label = decision === 'approved' ? 'Approved' : decision === 'rejected' ? 'Not approved' : 'Returned for changes';
  return deliverSafe({
    eventKey: `report-decision:${report.id}:${decision}:${report.lastSubmittedAt || report.updatedAt}`,
    kind: decision === 'approved' ? 'report-approved' : 'report-rejected',
    username: report.empId,
    subject: `Daily report ${label} — ${report.periodLabel || report.periodKey}`,
    message: `${decidedBy} marked your daily report for ${report.periodLabel || report.periodKey} as ${label}.${comment ? ` ${comment}` : ''}`,
    html: TEMPLATES.dailyReportDecision(
      report.empName || report.empId, report.periodLabel || report.periodKey, decision, decidedBy, comment,
    ),
    reportId: report.id,
  });
}
