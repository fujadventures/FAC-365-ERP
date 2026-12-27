import { NextRequest, NextResponse } from 'next/server';
import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll } from '@/lib/db';
import { inboxFor } from '@/lib/approval-inbox';
import { taskStage } from '@/lib/events-rules';
import { isItProject } from '@/lib/it-workflow';
import { accountList } from '@/lib/exploration-server';
import { dubaiToday, tableRows } from '@/lib/marketing-server';
import { getAllTasks } from '@/lib/my-task-store';
import { actorOf, canDecideExtension } from '@/lib/my-tasks';
import { ledgerNow } from '@/lib/org-ledger';
import { isPerson, requestRows, same } from '@/lib/org-records';
import { covered, day, departmentName, requestDoneOn, requestDue, requestOpen, requestStage, text } from '@/lib/org-rules';
import { parseProjectJson } from '@/lib/project-workspace';
import { projectRead, type Row } from '@/lib/project-records';
import { feedbackStage, letterSent, requestStage as governmentStage } from '@/lib/services-rules';
import { requestRows as governmentRows } from '@/lib/services-server';
import { READING, reminderStage, UPDATE_OPEN, updateRows } from '@/lib/strategy-rules';
import { strategyRows } from '@/lib/strategy-server';
import { activeGrants } from '@/lib/approval-engine';
import { profileReach, profileSnapshot, WITHDRAWN } from '@/lib/hr-profile';
import { getAllReports, getWrConfig } from '@/lib/work-report-store';
import { isWorkReportAdmin, isWorkReportManager, periodDeadline, periodFor } from '@/lib/work-reports';
import { calendarOf, meetingsOf } from '@/lib/workspace-calendar';
import { homeOf } from '@/lib/workspace-home';
import { hrPage } from '@/lib/workspace-hr';
import { journeysOf, templatesOf } from '@/lib/workspace-journeys';
import { updatesOf } from '@/lib/workspace-updates';
import { approvedHours, fromMyTask, namedIn, periodWork, reportStage, sortWork, type WorkItem, type WorkState } from '@/lib/workspace-rules';
import type { AccessActor } from '@/lib/access-policy';
import type { SystemUser } from '@/types';

/*
 * My workspace: what one person has to do, read from the register that owns it.
 * Nothing is copied. A line is finished where it lives, and is then finished here.
 */

export type Me = AccessActor & { username: string; name: string };
/** How long a finished line stays in the list. */
export const DONE_DAYS = 30;
const back = (today: string, days: number) => new Date(Date.parse(today) - days * 86400000).toISOString().slice(0, 10);
const gone = (row: Row) => [row.isDeleted, row.softDeleted, row.archived].some(value => /^(1|true)$/i.test(String(value ?? '')));
const closed = (value: unknown) => /^(done|completed|closed|resolved|approved)$/i.test(text(value).trim());
const cancelled = (value: unknown) => /cancel|reject|withdraw/i.test(text(value));
const dubaiDay = (value: unknown) => { const at = Date.parse(text(value)); return Number.isNaN(at) ? '' : text(value).length > 10 ? new Date(at).toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' }) : day(value); };

/** One line, with the words the drawer shows. */
export interface FeedItem extends WorkItem {
  /** Written in My Tasks, by the person or by a manager: its status changes here. */
  task: boolean;
  notes: string; asked: string; more?: string;
  /** The owning module's own approve, return and reject, when a yes or a reason is enough. */
  decide?: import('@/lib/approval-inbox').Decision;
  extension?: string; recurrence?: string;
  history?: { title: string; at: string; by: string }[];
  comments?: { who: string; at: string; text: string }[];
}
/** A long code made by the computer tells nobody anything. */
const shortRef = (value: unknown) => /[0-9a-f]{8}-[0-9a-f]{4}-/i.test(text(value)) ? '' : text(value);
const line = (item: Partial<FeedItem> & Pick<FeedItem, 'id' | 'title' | 'from' | 'url' | 'state'>): FeedItem => ({ due: '', priority: '', doneOn: '', own: false, task: false, notes: '', asked: '', ...item, ref: shortRef(item.ref) });

/** Everything given to one person or waiting for their decision. Finished lines go back to `since`. */
export async function workFeed(db: SqlJsDatabase, me: Me, since = back(dubaiToday(), DONE_DAYS)): Promise<FeedItem[]> {
  const today = dubaiToday();
  const mine = (...who: unknown[]) => who.some(id => isPerson(me, id));
  const items: FeedItem[] = [];
  const put = (item: Parameters<typeof line>[0]) => { items.push(line(item)); };

  // Own to-dos, and tasks a manager gave in My Tasks.
  const actor = actorOf({ ...me } as unknown as SystemUser);
  for (const task of await getAllTasks()) {
    if (task.extension?.status === 'Pending' && canDecideExtension(task, actor)) {
      put({ id: `more-time:${task.id}`, title: task.title, from: 'My team', ref: task.id, state: 'To do', approval: true, url: '/planner?legacy=1', asked: task.extension.requestedByName, notes: task.extension.reason, more: 'Asks for more time' });
    }
    if (task.assignedTo !== me.username) continue;
    const item = fromMyTask(task, me.username);
    if (item) put({
      ...item, task: true, notes: task.description, asked: item.own ? '' : task.assignedByName, extension: task.extension?.status === 'None' ? '' : task.extension?.status, recurrence: task.recurrence,
      history: (task.auditTrail || []).map(entry => ({ title: [entry.action, entry.details].filter(Boolean).join(' · '), at: entry.date, by: entry.userName })),
      comments: (task.comments || []).map(entry => ({ who: entry.userName, at: entry.date, text: entry.text })),
    });
  }

  // Decisions. The person's own records wait for somebody else.
  for (const item of await inboxFor({ username: me.username, name: me.name, role: text(me.role), dept: text(me.dept) })) {
    if (!item.preparedByMe) put({ id: `approval:${item.key}`, title: item.title, from: departmentName(item.dept || item.module), ref: item.id, state: 'To do', approval: true, url: `/approvals-inbox?open=${encodeURIComponent(text(item.key))}`, asked: item.submittedBy, more: item.kind, ...(item.decide ? { decide: item.decide } : {}) });
  }
  const from = since;
  const ledger = await ledgerNow(db, await accountList());
  for (const row of ledger.rows) {
    if (row.endedAt && same(row.decidedBy, me.username) && dubaiDay(row.endedAt) >= from) put({ id: `decided:${row.id}`, title: text(row.title), from: departmentName(row.dept || row.module), ref: text(row.refId), state: 'Done', doneOn: dubaiDay(row.endedAt), approval: true, url: '/approvals-inbox', asked: text(row.by), more: text(row.result) });
  }

  // Requests: work given to the person, and answers or corrections they owe.
  for (const r of requestRows(db)) {
    const base = { title: text(r.title), from: departmentName(r.targetDept) || 'Organization', ref: text(r.id), priority: text(r.priority), url: '/requests', due: requestDue(r), notes: text(r.description) };
    if (!r.serviceId) {
      // Older requests have no service: a manager's yes, or work given by name. The approvals list already holds what it can decide.
      if (!requestOpen(r) || /^approved$/i.test(text(r.status)) || mine(r.submittedBy) || items.some(item => item.approval && item.ref === r.id)) continue;
      const decide = r.managerApproval === 'Pending' && mine(r.managerName);
      if (decide || mine(r.assignedTo, r.assignedOfficer)) put({ ...base, id: `older:${r.id}`, url: `/requests?open=${encodeURIComponent(text(r.id))}`, state: requestStage(r) === 'Waiting for requester' ? 'Waiting' : decide ? 'To do' : 'In progress', asked: text(r.submittedName) || text(r.submittedBy), ...(decide ? { approval: true } : {}) });
      continue;
    }
    const stage = requestStage(r);
    if (mine(r.assignedTo) && (requestOpen(r) || stage === 'Done')) put({ ...base, id: `request:${r.id}`, state: stage === 'Done' ? 'Done' : stage === 'Waiting for requester' ? 'Waiting' : 'In progress', doneOn: requestDoneOn(r), asked: text(r.submittedBy) });
    if (!mine(r.submittedBy)) continue;
    if (r.status === 'On Hold') put({ ...base, id: `answer:${r.id}`, state: 'To do', due: '', more: 'Answer the question' });
    if (r.status === 'Returned for Correction') put({ ...base, id: `correct:${r.id}`, state: 'To do', due: '', more: 'Correct and send again' });
    if (stage === 'Done' && !r.rating && requestDoneOn(r) >= back(today, DONE_DAYS)) put({ ...base, id: `rate:${r.id}`, state: 'To do', due: '', more: 'Rate the service' });
  }

  // Project tasks. IT projects are in the same table.
  const projects = new Map(queryAll(db, 'projects').filter(row => !gone(row)).map(row => [row.id, row]));
  const updates = new Map(queryAll(db, 'project_workspace_records').filter(row => row.kind === 'task').map(row => [row.recordId, parseProjectJson<Row>(row.data, {})]));
  for (const t of queryAll(db, 'project_tasks')) {
    const project = projects.get(t.projectId);
    if (gone(t) || !project || cancelled(t.status) || !(t.assigneeUsername ? same(t.assigneeUsername, me.username) : mine(t.assignee))) continue;
    const update = updates.get(t.id) || {};
    const state: WorkState = closed(t.status) ? 'Done' : /review|hold/i.test(text(t.status)) || update.blocker ? 'Waiting' : /progress|delayed/i.test(text(t.status)) ? 'In progress' : 'To do';
    put({ id: `project:${t.id}`, title: text(t.task) || text(t.title) || text(t.name), from: isItProject(project) ? 'IT' : 'Projects', ref: text(project.name), due: day(t.dueDate) || day(t.endDate), priority: text(t.priority), state, doneOn: state === 'Done' ? dubaiDay(update.completedAt) : '', url: isItProject(project) ? '/it/projects' : '/projects/mytasks', notes: text(t.description) || text(t.notes), more: text(update.blocker) });
  }

  // Event tasks.
  const events = new Map(queryAll(db, 'events').filter(row => !gone(row)).map(row => [row.id, row]));
  const eventTasks = tableRows(db, 'event_tasks').filter(row => !gone(row));
  for (const t of eventTasks) {
    const event = events.get(text(t.eventId));
    if (!event || cancelled(t.status) || !mine(t.assignee)) continue;
    const stage = taskStage(t, eventTasks.filter(other => other.eventId === t.eventId), today);
    put({ id: `event:${t.id}`, title: text(t.title), from: 'Events', ref: text(event.title), due: day(t.dueDate), priority: text(t.priority), state: stage === 'Blocked' ? 'Waiting' : stage as WorkState, doneOn: stage === 'Done' ? dubaiDay(t.doneAt) : '', url: '/events/workspace', notes: text(t.description), more: text(t.blockedReason) });
  }

  // Government requests and complaints of Services.
  for (const r of governmentRows(db)) {
    if (gone(r) || !mine(r.assignedTo)) continue;
    const letter = (r.letter as Row | null) || undefined;
    const stage = governmentStage(r, letter, '');
    put({ id: `government:${r.id}`, title: text(r.subject) || text(r.requestType) || 'Request', from: 'Services', ref: text(r.id), due: day(r.due), state: stage === 'Answered' ? 'Done' : stage === 'Waiting sign-off' ? 'Waiting' : stage === 'In progress' ? 'In progress' : 'To do', doneOn: letterSent(letter) ? day(letter!.sentDate) || day(letter!.date) : day(r.completedDate), url: '/services/government', asked: text(r.entity) });
  }
  for (const f of tableRows(db, 'service_complaints')) {
    if (gone(f) || !mine(f.owner)) continue;
    const stage = feedbackStage(f, '');
    put({ id: `complaint:${f.id}`, title: text(f.subject) || text(f.description), from: 'Services', ref: text(f.id), due: day(f.due), state: stage === 'Closed' || stage === 'Replied' ? 'Done' : stage === 'Investigating' ? 'In progress' : 'To do', doneOn: day(f.repliedAt) || day(f.closedDate), url: '/services/complaints', asked: text(f.name) });
  }

  // IT tickets, Administration tasks and actions from meetings.
  for (const t of queryAll(db, 'tickets')) {
    if (gone(t) || cancelled(t.status) || !mine(t.assignee)) continue;
    const state: WorkState = closed(t.status) ? 'Done' : /pending/i.test(text(t.status)) ? 'Waiting' : /progress/i.test(text(t.status)) ? 'In progress' : 'To do';
    put({ id: `ticket:${t.id}`, title: text(t.title), from: 'IT', ref: text(t.id), due: day(t.slaDeadline) || day(t.dueDate), priority: text(t.priority), state, doneOn: state === 'Done' ? dubaiDay(t.resolvedDate) : '', url: '/it/tickets', asked: text(t.requester), notes: text(t.desc) });
  }
  for (const [table, url, name] of [['admin_tasks', '/administration', 'title'], ['admin_action_items', '/administration/meetings', 'description']] as const) for (const t of queryAll(db, table)) {
    if (gone(t) || cancelled(t.status) || !mine(t.assignee)) continue;
    const state: WorkState = closed(t.status) ? 'Done' : /progress/i.test(text(t.status)) ? 'In progress' : 'To do';
    put({ id: `${table}:${t.id}`, title: text(t[name]), from: 'Administration', ref: text(t.id), due: day(t.dueDate), priority: text(t.priority), state, doneOn: state === 'Done' ? dubaiDay(t.completedAt || t.updatedAt) : '', url, notes: text(t.notes) });
  }

  // KPI readings and initiative updates, from the day their first reminder goes out.
  for (const u of updateRows(strategyRows(db, today), today)) {
    if (u.auto || !mine(u.owner) || !UPDATE_OPEN.includes(u.status) || (u.status !== 'Returned' && !reminderStage(u, today))) continue;
    put({ id: `figure:${u.id}`, title: u.name, from: 'Strategy', ref: u.period, due: u.due, state: 'To do', url: u.kind === READING ? '/strategy/kpis-enter-readings' : '/strategy/initiatives', more: u.kind, notes: u.reviewNote });
  }

  // Work reports sent back to the person.
  for (const report of await getAllReports()) {
    if (report.empId === me.username && /^Returned/.test(report.status)) put({ id: `report:${report.id}`, title: report.periodLabel, from: 'Work report', ref: report.reportNo, state: 'To do', url: '/my-work-reports', more: 'Correct and send again' });
  }

  return sortWork(items.filter(item => item.state !== 'Done' || (item.doneOn >= from && item.doneOn <= today))) as FeedItem[];
}

/** The person's meetings of one day. */
export function meetingsOn(db: SqlJsDatabase, me: Me, date: string): Row[] {
  return meetingsOf(db, me).filter(row => day(row.date) === date).map((row): Row => ({ id: row.id, title: row.title, time: row.time, location: row.location })).sort((a, b) => text(a.time).localeCompare(text(b.time)));
}

/** My HR & Pay: the person's own employee record and no other. The id comes from the account, never from the address. */
async function hrOf(db: SqlJsDatabase, me: Me): Promise<Row> {
  const reach = await profileReach(db, me);
  const id = reach.own[0];
  const snapshot = id ? profileSnapshot(db, id, reach.can(id), reach) : null;
  return snapshot ? hrPage(snapshot, WITHDRAWN) as unknown as Row : { linked: false };
}

/** The kinds of report a person starts here. The daily one is written in My Tasks. */
const PERIODS = ['weekly', 'monthly', 'quarterly', 'yearly'] as const;

/** My Work Reports: the person's own reports, and for each open period what the registers already know. */
async function reportsOf(db: SqlJsDatabase, me: Me): Promise<Row> {
  const today = dubaiToday();
  const config = await getWrConfig();
  const all = await getAllReports();
  const own = all.filter(report => report.empId === me.username);
  const open = PERIODS.flatMap(type => {
    const now = periodFor(type, new Date(), config.timezone);
    return [now, periodFor(type, new Date(back(now.periodStart, 1) + 'T08:00:00Z'), config.timezone)].map((period, i) => ({ ...period, type, last: i === 1 }));
  });
  const month = periodFor('monthly', new Date(), config.timezone);
  const week = open[0];
  const since = [...open, ...own].map(item => item.periodStart).filter(Boolean).sort()[0] || month.periodStart;
  const items = await workFeed(db, me, since);
  const sheets = queryAll(db, 'project_timesheets').filter(row => !gone(row) && isPerson(me, row.person)).map(row => ({ person: me.username, weekStart: day(row.weekStart), hours: Number(row.hours) || 0, status: text(row.status) }));
  const hours = (from: string, to: string) => approvedHours(sheets, me.username, from, to);

  const rows = own.map((report): Row => {
    const { done } = periodWork(items, report.periodStart, report.periodEnd, today);
    const stage = reportStage(report.status);
    const sent = report.firstSubmittedAt || report.submittedAt || '';
    return {
      id: report.id, ref: report.reportNo, type: report.periodType, key: report.periodKey, label: report.periodLabel, from: report.periodStart, to: report.periodEnd, stage, status: report.status,
      done: done.length, filled: namedIn(done, report), hours: hours(report.periodStart, report.periodEnd), reviewer: stage === 'Submitted' ? 'Administration' : report.managerName, sent,
      onTime: sent ? sent <= periodDeadline(report.periodType, report.periodStart, config) : null, reason: stage === 'Returned' || stage === 'Rejected' ? report.returnReason || '' : '', updated: report.updatedAt,
      words: Object.fromEntries((['responsibilities', 'activities', 'achievements', 'pending', 'planned', 'challenges', 'support', 'remarks'] as const).map(key => [key, report[key] || ''])),
      files: (report.attachments || []).map(file => ({ name: file.name, size: file.size })),
      // What Administration notes for itself stays there.
      history: (report.history || []).filter(entry => entry.visibility !== 'internal').map(entry => ({ title: [entry.action, entry.comment].filter(Boolean).join(' · '), by: entry.actorName, at: entry.date })),
    };
  }).sort((a, b) => text(b.from).localeCompare(text(a.from)) || text(b.updated).localeCompare(text(a.updated)));

  const covering = (await activeGrants(me.username)).filter(grant => covered(grant, { money: false, amount: null })).map(grant => grant.delegator);
  const who = { username: me.username, name: me.name, role: text(me.role), dept: text(me.dept) };
  const toReview = all.filter(report => report.empId !== me.username && (report.status === 'Pending Manager Approval' ? [me.username, ...covering].includes(report.managerUsername) : isWorkReportAdmin(who) && ['Submitted', 'Pending Administration Review'].includes(report.status))).length;
  const year = today.slice(0, 4);
  const sentThisYear = rows.filter(row => row.onTime !== null && text(row.to).startsWith(year));
  const monthWork = periodWork(items, month.periodStart, month.periodEnd, today);
  return {
    today, year, reports: rows, reviews: toReview, reviewer: isWorkReportAdmin(who) || isWorkReportManager(who) || covering.length > 0,
    periods: open.filter(period => !own.some(report => report.periodType === period.type && report.periodKey === period.periodKey)).map(period => {
      const work = periodWork(items, period.periodStart, period.periodEnd, today);
      return { type: period.type, key: period.periodKey, label: period.periodLabel, from: period.periodStart, to: period.periodEnd, last: period.last, deadline: periodDeadline(period.type, period.periodStart, config), done: work.done.length, hours: hours(period.periodStart, period.periodEnd), fill: work.fill };
    }),
    needs: { planned: config.requirePlanned, file: config.requireAttachments },
    week: { stage: rows.find(row => row.type === 'weekly' && row.key === week.periodKey)?.stage ?? '', done: periodWork(items, week.periodStart, week.periodEnd, today).done.length, deadline: periodDeadline('weekly', week.periodStart, config) },
    month: { done: monthWork.done.length, hours: hours(month.periodStart, month.periodEnd) },
    onTime: sentThisYear.length ? { on: sentThisYear.filter(row => row.onTime).length, of: sentThisYear.length } : null,
  };
}

const PAGES: Record<string, (db: SqlJsDatabase, me: Me) => Promise<Row | null>> = {
  planner: async (db, me) => { const today = dubaiToday(); return { today, items: await workFeed(db, me) as unknown as Row[], meetings: meetingsOn(db, me, today) }; },
  home: async (db, me) => await homeOf(db, me) as unknown as Row,
  hr: hrOf,
  reports: reportsOf,
  calendar: calendarOf,
  updates: updatesOf,
  journeys: journeysOf,
  'journey-templates': templatesOf,
};

/** GET /api/workspace/pages?page=home|planner|hr|reports|calendar|updates|journeys|journey-templates. A person gets their own work and nobody else's. */
export async function workspaceRead(req: NextRequest) {
  return projectRead(req, async (db, { user, username }) => {
    const page = req.nextUrl.searchParams.get('page') || '';
    if (!Object.hasOwn(PAGES, page)) return NextResponse.json({ error: 'Unknown page.' }, { status: 400 });
    return await PAGES[page](db, { ...user, username, name: text(user.name) || username }) ?? NextResponse.json({ error: 'Only HR can open this page.' }, { status: 403 });
  });
}
