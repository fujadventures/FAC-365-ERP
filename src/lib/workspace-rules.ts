import { addDaysISO } from '@/lib/attendance';
import { todayInDubai } from '@/lib/my-tasks';
import { requestStage } from '@/lib/org-rules';
import type { MyTask } from '@/types/my-tasks';
import type { EmployeeWorkReport, WorkReportPeriodType } from '@/types/work-reports';

/*
 * My workspace: the calculations of its pages. No database and no React, so the
 * server, the pages and the tests use the same answers.
 * Plan: docs/superpowers/plans/2026-12-25-my-workspace-v2.md
 */

export type Tone = 'ok' | 'at' | 'in' | 'cr' | 'nu';
/** The next working day after a last day of leave. The weekend is Saturday and Sunday. */
export function dayAfter(day: string): string {
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) return '';
  let next = addDaysISO(day, 1);
  while ([0, 6].includes(new Date(`${next}T00:00:00Z`).getUTCDay())) next = addDaysISO(next, 1);
  return next;
}

/* ── My Tasks ─────────────────────────────────────────────────────────── */

export type WorkState = 'To do' | 'In progress' | 'Waiting' | 'Done';
export type WorkStage = WorkState | 'Overdue' | 'Due today';

/** One line of My Tasks. The record itself stays in its own register; `url` opens it there. */
export interface WorkItem {
  id: string; title: string; from: string; ref: string; due: string; priority: string;
  state: WorkState; doneOn: string; url: string;
  /** A to-do the person wrote. Only these can be changed on the page. */
  own: boolean;
  approval?: boolean;
}

const TASK_STATE: Record<string, WorkState> = {
  'Not Started': 'To do', Overdue: 'To do', 'In Progress': 'In progress', 'Pending Approval': 'Waiting', 'On Hold': 'Waiting', Completed: 'Done',
};

/** Null for a cancelled task: it is no work any more. */
export function fromMyTask(task: MyTask, username: string): WorkItem | null {
  const state = TASK_STATE[task.status];
  if (!state) return null;
  const own = task.createdBy === username && task.assignedTo === username;
  return {
    id: task.id, title: task.title, from: own ? 'My own' : task.assignedByName || task.dept, ref: task.id, due: task.dueDate.slice(0, 10), priority: task.priority,
    state, doneOn: state === 'Done' && task.completedAt ? todayInDubai(new Date(task.completedAt)) : '', url: '/planner', own,
  };
}

/** Waiting stays Waiting after its day: the next step is with somebody else. */
export function workStage(item: Pick<WorkItem, 'state' | 'due'>, today: string): WorkStage {
  if (item.state === 'Done' || item.state === 'Waiting' || !item.due) return item.state;
  if (item.due < today) return 'Overdue';
  return item.due === today ? 'Due today' : item.state;
}

/** Earliest due first, then lines without a day, then finished lines with the newest first. */
export function sortWork(items: WorkItem[]): WorkItem[] {
  const done = (item: WorkItem) => (item.state === 'Done' ? 1 : 0);
  return [...items].sort((a, b) => done(a) - done(b)
    || (done(a) ? b.doneOn.localeCompare(a.doneOn) : (a.due || '9999').localeCompare(b.due || '9999'))
    || a.title.localeCompare(b.title));
}

/** Monday of the week, as in the work reports. */
export function weekStart(day: string): string {
  return addDaysISO(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
}

export function workCounts(items: WorkItem[], today: string) {
  const open = items.filter(item => item.state !== 'Done');
  const monday = weekStart(today);
  return {
    open: open.length,
    dueToday: open.filter(item => workStage(item, today) === 'Due today').length,
    overdue: open.filter(item => workStage(item, today) === 'Overdue').length,
    approvals: open.filter(item => item.approval).length,
    doneThisWeek: items.filter(item => item.state === 'Done' && item.doneOn >= monday && item.doneOn <= today).length,
    own: open.filter(item => item.own).length,
  };
}

/* ── My Calendar ──────────────────────────────────────────────────────── */

/** `start` and `end` are "HH:MM", or empty for a whole day. `leave` is the person's own approved leave. */
export interface CalendarItem { id: string; kind: string; title: string; from: string; to: string; start: string; end: string; leave?: boolean }

/** Two items with times that cross on a shared day, or anything during the person's own approved leave. */
export function isClash(a: CalendarItem, b: CalendarItem): boolean {
  if (a.id === b.id || a.from > b.to || b.from > a.to) return false;
  if (a.leave || b.leave) return !(a.leave && b.leave);
  return !!(a.start && a.end && b.start && b.end) && a.start < b.end && b.start < a.end;
}

export function clashIds(items: CalendarItem[]): Set<string> {
  const found = new Set<string>();
  items.forEach((a, i) => items.slice(i + 1).forEach(b => { if (isClash(a, b)) { found.add(a.id); found.add(b.id); } }));
  return found;
}

export function calendarStage(item: CalendarItem, clashes: Set<string>, today: string): 'Clash' | 'Today' | 'Upcoming' | 'Past' {
  if (item.to < today) return 'Past';
  if (clashes.has(item.id)) return 'Clash';
  return item.from <= today ? 'Today' : 'Upcoming';
}

/** Colleagues away between two days. The kind of leave and its reason never leave this function. */
export function teamAway(leaves: { username: string; name: string; from: string; to: string; status: string }[], me: string, from: string, to: string): { name: string; from: string; to: string }[] {
  return leaves.filter(leave => leave.status === 'Approved' && leave.username !== me && leave.from <= to && leave.to >= from)
    .map(leave => ({ name: leave.name, from: leave.from, to: leave.to })).sort((a, b) => a.from.localeCompare(b.from) || a.name.localeCompare(b.name));
}

/** Colleagues away share the calendar but never clash with the person's own items. */
export const TEAM_AWAY = 'Team away';
/** What a person can add. The other kinds come from the registers. */
export const OWN_KINDS = ['Appointment', 'Site visit', 'Focus time', 'Travel', 'Reminder'];
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
/** "9:30" as "09:30", and empty for anything that is not a time. */
export function clock(value: string): string {
  const m = /^(\d{1,2}):([0-5]\d)(?!\d)\s*(am|pm)?/i.exec(value.trim());
  if (!m) return '';
  const hour = Number(m[1]) % (m[3] ? 12 : 24) + (/pm/i.test(m[3] || '') ? 12 : 0);
  return Number(m[1]) > 23 ? '' : `${String(hour).padStart(2, '0')}:${m[2]}`;
}
/** A meeting without an end time counts as one hour. */
export const hourAfter = (start: string) => { if (!start) return ''; const end = Math.min(minutes(start) + 60, 23 * 60 + 59); return `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`; };

export interface WorkDay { date: string; start: string; end: string }
/** Working minutes with nothing in them. Leave, training and trips take the whole day; another item without a time takes none. */
export function freeMinutes<T extends CalendarItem>(days: WorkDay[], items: T[], wholeDay: (item: T) => boolean): number {
  return days.reduce((sum, { date, start, end }) => {
    const here = items.filter(item => item.from <= date && item.to >= date);
    if (here.some(wholeDay)) return sum;
    let [free, at] = [Math.max(0, minutes(end) - minutes(start)), minutes(start)];
    for (const [a, b] of here.filter(item => item.start && item.end).map(item => [minutes(item.start), minutes(item.end)]).sort((x, y) => x[0] - y[0])) {
      const from = Math.max(a, at), to = Math.min(b, minutes(end));
      if (to > from) { free -= to - from; at = to; }
    }
    return sum + free;
  }, 0);
}

/* ── My Journeys ──────────────────────────────────────────────────────── */

export interface JourneyStep { id: string; title: string; url: string; required: boolean; due: string; doneOn: string; skipped?: boolean }

const settled = (step: JourneyStep) => !!step.doneOn || (!!step.skipped && !step.required);

export function journeyState(steps: JourneyStep[], today: string) {
  const left = steps.filter(step => !settled(step));
  const late = left.filter(step => step.due && step.due < today);
  const status = !steps.length ? 'Not started' : !left.length ? 'Done' : late.length ? 'Overdue step' : left.length < steps.length ? 'In progress' : 'Not started';
  // The late step first, then the order HR gave. A person may still do any other step before it.
  return { status, done: steps.length - left.length, total: steps.length, overdue: late.length, next: late[0] || left[0] || null };
}

/** Who a journey is for, and what starts it. HR chooses both. */
export const JOURNEY_FOR = ['All staff', 'New staff', 'New managers', 'Managers', 'Back from leave'];
export const LONG_LEAVE = 30;
export const JOURNEY_STARTS = ['By hand', 'When somebody joins', 'When somebody becomes a manager', 'Back after 30 days of leave or more'];
/** The first kind is ticked by the person; the ERP sees the others by itself. */
export const STEP_KINDS = ['Open a page', 'Pass a course', 'Confirm a notice', 'Fill in my details', 'Send a work report', 'Ask for a service'];
export const DETAIL_GROUPS = ['Personal contact', 'Emergency contact', 'Bank account'];
/** Pages that every employee can open. */
export const STEP_PAGES = [
  { label: 'My Tasks', url: '/planner' }, { label: 'My Requests', url: '/requests?mine=1' }, { label: 'My HR & Pay', url: '/hr/self-service' }, { label: 'My Work Reports', url: '/my-work-reports' }, { label: 'My Calendar', url: '/calendar' },
  { label: 'Announcements & Alerts', url: '/notifications' }, { label: 'My Training', url: '/my-training' }, { label: 'My Job & KPIs', url: '/my-job' }, { label: 'Service Catalogue', url: '/services-catalogue' }, { label: 'Employee Grievances', url: '/employee-grievances' },
];
/** Two steps may have one title; the number tells them apart. */
export const stepName = (index: number, title: string) => `${index + 1}. ${title}`;

/* ── Announcements & Alerts, My Work Reports ──────────────────────────── */

export const canMute = (kind: string) => kind !== 'Safety';

export type UpdateKind = 'Announcement' | 'Alert' | 'Safety';
const SOURCES: Record<string, string> = {
  assets: 'Assets', 'work-order': 'Assets', disposal: 'Assets', claim: 'Assets', delegation: 'Approvals', escalation: 'Approvals', destination: 'Destinations', exploration: 'Exploration', organization: 'Organization',
  services: 'Services', strategy: 'Strategy', training: 'Training', marketing: 'Marketing', administration: 'Administration', events: 'Events', projects: 'Projects', it: 'IT', hr: 'HR', finance: 'Finance', letters: 'Letters', survey: 'Customer Experience',
  morning: 'Morning summary', 'morning-report': 'Morning report', weekly: 'Weekly team summary', 'monthly-report': 'Monthly report', 'late-task': 'My Tasks',
};
/** The part of the ERP that sent an alert. Older alerts carry no type, only a message about a request. */
export function alertSource(alert: { type?: unknown; module?: unknown; message?: unknown; requestId?: unknown }): string {
  const message = String(alert.message ?? '');
  return SOURCES[String(alert.type ?? '').toLowerCase()] || SOURCES[String(alert.module ?? '').toLowerCase()]
    || (/^\[/.test(message) ? 'My Tasks' : /work report/i.test(message) ? 'Work report' : /^Task "/.test(message) ? 'Projects' : alert.requestId ? 'Requests' : 'ERP');
}
const SAFETY = /\bSOS\b|\b999\b|need help|team needs you|search and rescue|did not check in|safety|\bincident\b|route is closed|(weather|heat|rockfall|flood|closure) warning|stopped by the weather|weather check|please go and check/i;
/** Read from the alert's title only: the message can hold a name or a comment somebody typed. */
export const isSafetyAlert = (alert: { title?: unknown }) => SAFETY.test(String(alert.title ?? ''));
export const alertMuted = (alert: Parameters<typeof alertSource>[0] & { title?: unknown }, muted: string[]) => canMute(isSafetyAlert(alert) ? 'Safety' : 'Alert') && muted.includes(alertSource(alert));

/** Hours of a period from approved timesheets only. Null when there is none, so the page shows a dash and not 0. */
export function approvedHours(sheets: { person: string; weekStart: string; hours: number; status: string }[], person: string, from: string, to: string): number | null {
  const mine = sheets.filter(sheet => sheet.person === person && sheet.status === 'Approved' && sheet.weekStart >= from && sheet.weekStart <= to);
  return mine.length ? mine.reduce((sum, sheet) => sum + (Number(sheet.hours) || 0), 0) : null;
}

export type ReportStage = 'Draft' | 'Submitted' | 'Manager review' | 'Approved' | 'Returned' | 'Rejected';
/** The design's names for the steps of a work report. */
export function reportStage(status: string): ReportStage {
  if (/^Returned/.test(status)) return 'Returned';
  if (status === 'Pending Manager Approval') return 'Manager review';
  return status === 'Draft' || status === 'Approved' || status === 'Rejected' ? status : 'Submitted';
}

export type ReportWords = Pick<EmployeeWorkReport, 'responsibilities' | 'activities' | 'achievements' | 'pending' | 'planned' | 'challenges' | 'support' | 'remarks'>;
export interface PeriodWork { done: string[]; decisions: number; fill: Pick<ReportWords, 'responsibilities' | 'activities' | 'pending' | 'planned'> }
const MAX_LINES = 60;
const bullets = (items: WorkItem[], none = '') => {
  const lines = [...new Set(items.map(item => '- ' + [item.title, item.from === 'My own' ? '' : item.from].filter(Boolean).join(' (') + (item.from === 'My own' || !item.from ? '' : ')')))];
  return lines.length ? [...lines.slice(0, MAX_LINES), ...(lines.length > MAX_LINES ? [`- and ${lines.length - MAX_LINES} more`] : [])].join('\n') : none;
};
/** What the registers say about one period. The person adds the results and the notes. */
export function periodWork(items: WorkItem[], from: string, to: string, today: string): PeriodWork {
  const finished = items.filter(item => item.state === 'Done' && item.doneOn >= from && item.doneOn <= to);
  const done = finished.filter(item => !item.approval);
  const decisions = finished.length - done.length;
  const open = items.filter(item => item.state !== 'Done' && !item.approval);
  const late = open.filter(item => item.state === 'Waiting' || workStage(item, today) === 'Overdue');
  const next = addDaysISO(to, Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1);
  return {
    done: done.map(item => item.title), decisions,
    fill: {
      responsibilities: bullets(done),
      activities: [bullets(open.filter(item => item.state === 'In progress')), decisions ? `- Approvals decided: ${decisions}` : ''].filter(Boolean).join('\n'),
      pending: bullets(late, 'Nothing is late or waiting.'),
      planned: bullets(open.filter(item => item.due > to && item.due <= next)),
    },
  };
}
/** How many of the finished tasks the report names. */
export const namedIn = (done: string[], report: Pick<ReportWords, 'responsibilities' | 'activities' | 'achievements'>) => {
  const words = [report.responsibilities, report.activities, report.achievements].join('\n').toLowerCase();
  return done.filter(title => words.includes(title.toLowerCase())).length;
};
export const PERIOD_WORD: Record<WorkReportPeriodType, string> = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly' };

/* ── Home ─────────────────────────────────────────────────────────────── */

/** Tasks finished this month so far and in the month before. On time counts only the tasks that had a date; null when none had. */
export function homeMonth(items: WorkItem[], today: string): { done: number; before: number; onTime: number | null } {
  const month = today.slice(0, 7);
  const previous = addDaysISO(`${month}-01`, -1).slice(0, 7);
  const finished = items.filter(item => item.state === 'Done' && !item.approval && item.doneOn);
  const now = finished.filter(item => item.doneOn.startsWith(month));
  const dated = now.filter(item => item.due);
  return {
    done: now.length, before: finished.filter(item => item.doneOn.startsWith(previous)).length,
    onTime: dated.length ? Math.round(dated.filter(item => item.doneOn <= item.due).length / dated.length * 100) : null,
  };
}

export interface Track { steps: string[]; at: number; end: '' | 'Rejected' | 'Withdrawn' }
/** Where a request is, on the steps of its own service. An older request has no chain, so it shows one approval. */
export function requestTrack(r: Record<string, unknown>): Track {
  const stage = requestStage(r);
  const approvals = Array.isArray(r.chain) ? r.chain.map(String) : ['Approval'];
  const steps = ['Sent', ...approvals, 'In progress', 'Done'];
  if (stage === 'Rejected' || stage === 'Withdrawn') return { steps, at: 0, end: stage };
  const at = stage === 'Done' ? steps.length - 1 : stage === 'Waiting approval' ? Math.max(1, steps.indexOf(String(r.waitingFor || '')))
    : stage === 'Draft' || /^Returned/.test(String(r.status)) ? 0 : steps.length - 2;
  return { steps, at, end: '' };
}
