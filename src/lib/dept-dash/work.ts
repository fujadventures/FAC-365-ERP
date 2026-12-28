import type { MyTask } from '@/types/my-tasks';
import { FAULT, jobDone, jobOpen, jobStage, inspectionWaiting, requestStage as assetRequestStage } from '@/lib/asset-rules';
import { inspectionOpen, incidentOpen, IN_HOUSE, workOpen } from '@/lib/destination-rules';
import { taskStage } from '@/lib/events-rules';
import { debriefDue, fixesOf } from '@/lib/exploration-rules';
import { PAUSED_STATUSES, stampMs } from '@/lib/it-service-desk';
import { isItProject } from '@/lib/it-workflow';
import { isPerson, same } from '@/lib/org-records';
import { departmentOf, requestDoneOn, requestDue, requestOwner, requestStage } from '@/lib/org-rules';
import { answeredOn, feedbackStage, permitStage, requestStage as governmentStage } from '@/lib/services-rules';
import { UPDATE_OPEN, type Update } from '@/lib/strategy-rules';
import { mayReadLetter } from '@/lib/letter-rules';
import type { AdvancedLetter } from '@/types';
import { CLOSED, day, daysBetween, is, isDate, L, live, openAt, str, type Row } from './core';
import { DEPT_DASHBOARDS } from './registry';

/*
 * Who does what in a unit, for the three views of a department dashboard.
 * Every register keeps its own word for "the person"; here they become one
 * list of jobs. Nothing is stored: a job is taken, given and finished in the
 * module that owns it.
 */
export interface WorkPerson { username: string; name: string; dept?: string | null; role?: string | null }
/** The owning module's own command behind Take or Remind. */
export interface WorkAct { kind: 'take' | 'remind'; url: string; body: Record<string, unknown>; method?: 'PATCH' }
export interface Job {
  key: string; title: string; kind: L; priority: string; due: string; since: string; days: number | null; late: boolean;
  state: 'todo' | 'doing' | 'waiting' | 'done'; doneOn: string; owner: string; go: string; withWho?: L; act?: WorkAct;
}
export interface JobSource {
  today: string; now: string; me: WorkPerson; people: WorkPerson[];
  /** Rows of a table with their `data` opened. */
  rows: (table: string) => Row[];
  /** Records of one kind in a register that keeps several (exploration, services, strategy). */
  records: (register: string, kind: string) => Row[];
  requests: Row[]; tasks: MyTask[]; updates: Pick<Update, 'id' | 'name' | 'owner' | 'due' | 'status' | 'auto' | 'kind'>[]; government: Row[]; feedback: Row[];
}
export interface UnitWork {
  mine: { jobs: Job[]; open: number; waiting: Job[]; late: number; today: number; /** Not started yet. */ todo: number; doneWeek: number; doneLast: number };
  free: Job[]; freeCount: number;
  /** Only for the manager of the unit and the organisation. */
  unit?: { jobs: Job[]; late: number; unassigned: number; people: { name: string; open: number; late: number }[]; /** On approved leave today (added by the route). */ away?: import('./today').Away[] };
}

const READS_ONLY: Record<string, string[]> = { assets: ['finance', 'accounting'] };
/** Belongs to the unit and does its work. Finance reads the Assets figures without being on its team. */
export const inUnit = (dept: unknown, id: string) => { const name = str(dept).trim().toLowerCase(); return !!DEPT_DASHBOARDS[id]?.aliases.some(alias => alias.toLowerCase() === name) && !READS_ONLY[id]?.includes(name); };

const done = (value: unknown) => CLOSED.test(str(value).trim());
const cancelled = (value: unknown) => is(value, /^(cancel+ed|rejected|withdrawn|archived)$/i);
const busy = (value: unknown) => is(value, /progress|doing|started|investigat|review|respond/i);
const dubai = (value: unknown) => { const raw = str(value); return raw.length > 10 && Number.isFinite(Date.parse(raw)) ? new Date(Date.parse(raw) + 4 * 36e5).toISOString().slice(0, 10) : day(raw); };
const WITH = {
  user: L('With the user', 'لدى المستخدم'), supplier: L('With the supplier', 'لدى المورد'), requester: L('With the requester', 'لدى مقدم الطلب'), manager: L('With the manager', 'لدى المدير'),
  parts: L('Waiting for parts', 'بانتظار القطع'), signature: L('Waiting for a signature', 'بانتظار التوقيع'), payment: L('Waiting for the payment', 'بانتظار الدفع'), review: L('In review', 'قيد المراجعة'), other: L('Waits for another task', 'بانتظار مهمة أخرى'),
};

type Raw = Partial<Omit<Job, 'owner' | 'days'>> & Pick<Job, 'key' | 'title' | 'kind' | 'state' | 'go'> & { owner?: unknown };

/** Every open job of a unit, and the ones finished in the last weeks. */
export function deptJobs(dept: string, from: JobSource): Job[] {
  const { today, me, people, rows, records } = from;
  const list: Job[] = [];
  const nameOf = (who: unknown) => people.find(person => isPerson(person, who))?.name || str(who).trim();
  const put = ({ owner, ...raw }: Raw) => {
    const due = isDate(str(raw.due)) ? str(raw.due) : '';
    const open = raw.state !== 'done';
    list.push({ priority: '', since: '', doneOn: '', ...raw, title: raw.title.trim() || raw.key.split(':')[1], due, days: due ? daysBetween(today, due) : null, late: raw.late ?? (open && raw.state !== 'waiting' && !!due && due < today), owner: nameOf(owner) });
  };
  const take = (url: string, body: Record<string, unknown>, method?: 'PATCH'): WorkAct => ({ kind: 'take', url, body, ...(method ? { method } : {}) });
  const hasLogin = people.some(person => same(person.username, me.username));

  // Requests from the service catalogue reach every department.
  for (const r of from.requests) {
    if (departmentOf(r.targetDept)?.module !== dept || requestOwner(r)) continue;
    const stage = requestStage(r);
    if (!['In progress', 'Waiting for requester', 'Done'].includes(stage)) continue;
    const owner = str(r.assignedTo) || str(r.assignedOfficer);
    put({
      key: `request:${r.id}`, title: str(r.title) || str(r.serviceName) || str(r.category), kind: L('Request', 'طلب'), priority: str(r.priority), due: requestDue(r), since: dubai(r.sentAt || r.date), owner, go: openAt('/requests', r.id),
      state: stage === 'Done' ? 'done' : stage === 'In progress' ? /progress/i.test(str(r.status)) ? 'doing' : 'todo' : 'waiting', doneOn: requestDoneOn(r), withWho: WITH.requester,
      ...(!owner && r.serviceId && stage === 'In progress' ? { act: take('/api/org/requests', { action: 'assign', id: r.id, person: me.username }) } : {}),
    });
  }
  // Tasks one person gave to another. A private to-do is nobody else's business.
  for (const t of from.tasks) {
    const who = people.find(person => same(person.username, t.assignedTo));
    if (!who || !inUnit(who.dept, dept) || same(t.assignedBy, t.assignedTo) || t.status === 'Cancelled') continue;
    put({ key: `given:${t.id}`, title: t.title, kind: L('Task', 'مهمة'), priority: t.priority, due: day(t.dueDate), since: dubai(t.createdAt), owner: t.assignedTo, go: same(who.username, me.username) ? openAt('/planner', t.id) : '/planner?legacy=1',
      state: t.status === 'Completed' ? 'done' : t.status === 'In Progress' ? 'doing' : /hold|approval/i.test(t.status) ? 'waiting' : 'todo', doneOn: dubai(t.completedAt), withWho: /hold/i.test(t.status) ? L('On hold', 'معلّقة') : WITH.manager });
  }

  const projectTasks = (wanted: (project: Row) => boolean, page: string) => {
    const projects = new Map(rows('projects').filter(p => live(p) && wanted(p)).map(p => [str(p.id), p]));
    const notes = new Map(rows('project_workspace_records').filter(n => n.kind === 'task').map(n => [str(n.recordId), n]));
    for (const t of rows('project_tasks')) {
      const note = notes.get(str(t.id));
      if (!projects.has(str(t.projectId)) || !live(t) || cancelled(t.status)) continue;
      put({ key: `task:${t.id}`, title: str(t.task) || str(t.title) || str(t.name), kind: L(`Project · ${str(projects.get(str(t.projectId))!.name)}`, `مشروع · ${str(projects.get(str(t.projectId))!.name)}`), priority: str(t.priority), due: day(t.dueDate) || day(t.endDate), owner: str(t.assigneeUsername) || t.assignee, go: openAt(page, page.startsWith('/it') ? t.projectId : t.id),
        state: done(t.status) ? 'done' : is(t.status, /hold|review/i) || note?.blocker ? 'waiting' : busy(t.status) ? 'doing' : 'todo', doneOn: dubai(note?.completedAt), withWho: is(t.status, /review/i) ? WITH.review : L('On hold', 'معلّقة') });
    }
  };

  if (dept === 'it') {
    const now = Date.parse(from.now);
    for (const t of rows('tickets')) {
      if (!live(t) || cancelled(t.status)) continue;
      const at = stampMs(str(t.resolutionDue || t.dueDate)), paused = PAUSED_STATUSES.includes(str(t.status)), closed = done(t.status);
      // "IT Support" is the desk, not a person.
      const owner = same(t.assignee, 'IT Support') ? '' : t.assignee;
      put({
        key: `ticket:${t.id}`, title: str(t.title), kind: L(str(t.category) || 'Ticket', str(t.category) || 'تذكرة'), priority: str(t.priority), due: Number.isNaN(at) ? '' : dubai(new Date(at).toISOString()), late: !closed && !paused && at < now, since: dubai(t.createdDate), owner, go: openAt('/it/tickets', t.id),
        state: closed ? 'done' : paused ? 'waiting' : busy(t.status) ? 'doing' : 'todo', doneOn: dubai(t.resolvedDate || t.closedDate), withWho: is(t.status, /vendor/i) ? WITH.supplier : WITH.user,
        ...(!owner && !closed && !paused ? { act: take('/api/it', { kind: 'ticket', id: t.id, expected: t.status, action: 'Update ticket', fields: { assignee: me.name || me.username, ...(t.status === 'New' ? { status: 'Assigned' } : {}) } }, 'PATCH') } : {}),
      });
    }
    // A request with a ticket is counted as that ticket.
    for (const r of rows('it_requests')) if (!r.fulfilmentRef && is(r.status, /^(submitted|under review|pending approval|approved|assigned|in progress)$/i)) put({
      key: `it-request:${r.id}`, title: str(r.requiredItem) || str(r.type), kind: L(str(r.type) || 'IT request', str(r.type) || 'طلب تقني'), due: day(r.dueDate) || day(r.requiredDate), since: dubai(r.createdDate), go: openAt('/it/requests', r.id), state: is(r.status, /^pending approval$/i) ? 'waiting' : 'todo', withWho: WITH.manager,
    });
    projectTasks(isItProject, '/it/projects');
  }
  if (dept === 'projects') projectTasks(project => !isItProject(project), '/projects/tasks');
  if (dept === 'assets') {
    const staff = new Set(rows('employees').map(person => str(person.name)));
    for (const w of rows('work_orders')) {
      const stage = jobStage(w);
      if (!jobOpen(w) && !jobDone(w)) continue;
      const state = jobDone(w) ? 'done' : /^waiting/i.test(stage) ? 'waiting' : stage === 'In progress' ? 'doing' : 'todo';
      put({ key: `work:${w.id}`, title: str(w.title) || str(w.assetName), kind: L([stage === FAULT ? 'Fault' : 'Work order', str(w.title) ? str(w.assetName) : ''].filter(Boolean).join(' · '), [stage === FAULT ? 'عطل' : 'أمر عمل', str(w.title) ? str(w.assetName) : ''].filter(Boolean).join(' · ')), priority: str(w.priority), due: day(w.dueDate), since: dubai(w.requestedDate || w.createdAt), owner: w.assignedTo, go: openAt('/assets/work-orders', w.id), state, doneOn: dubai(w.completedDate), withWho: WITH.parts,
        ...(!w.assignedTo && state === 'todo' && stage !== FAULT && staff.has(me.name) ? { act: take('/api/assets/command/work-orders', { action: 'assign', id: w.id, assignedTo: me.name }) } : {}) });
    }
    for (const c of rows('asset_inspections')) if (inspectionWaiting(c)) put({ key: `inspection:${c.id}`, title: str(c.assetName), kind: L('Inspection', 'تفتيش'), due: day(c.date), owner: c.inspector, go: openAt('/assets/inspections', c.id), state: busy(c.status) ? 'doing' : 'todo' });
    for (const r of rows('asset_requests')) if (assetRequestStage(r, today) === 'Overdue') put({
      key: `return:${r.id}`, title: str(r.tripName) || str(r.assetType) || str(r.assetCat), kind: L('Equipment to return', 'معدات للإرجاع'), due: day(r.returnDate), late: true, go: openAt('/assets/requests', r.id), state: 'waiting', withWho: L(`With ${str(r.empName)}`, `لدى ${str(r.empName)}`), act: { kind: 'remind', url: '/api/assets/command/requests', body: { action: 'remind', id: r.id } },
    });
  }
  if (dept === 'services') {
    const names = (person: string) => people.some(one => one.name === person);
    for (const g of from.government) {
      if (!live(g)) continue;
      const letter = (g.letter as Row | null) || undefined, stage = governmentStage(g, letter, '');
      put({ key: `government:${g.id}`, title: str(g.subject) || str(g.requestType), kind: L(str(g.entity) || 'Government request', str(g.entity) || 'طلب حكومي'), due: day(g.due), since: dubai(g.submittedDate), owner: g.assignedTo, go: openAt('/services/government', g.id), state: stage === 'Answered' ? 'done' : stage === 'Waiting sign-off' ? 'waiting' : stage === 'In progress' ? 'doing' : 'todo', doneOn: answeredOn(g, letter), withWho: WITH.signature,
        ...(!g.assignedTo && stage === 'Received' && names(me.name) ? { act: take('/api/services/government', { action: 'assign', id: g.id, assignedTo: me.name }) } : {}) });
    }
    for (const f of from.feedback) {
      if (!live(f)) continue;
      const stage = feedbackStage(f, '');
      put({ key: `complaint:${f.id}`, title: str(f.subject) || str(f.description), kind: L('Complaint or feedback', 'شكوى أو ملاحظة'), due: day(f.due), since: dubai(f.submittedDate), owner: str(f.owner) || (names(str(f.assignedDept)) ? f.assignedDept : ''), go: openAt('/services/complaints', f.id), state: stage === 'Closed' || stage === 'Replied' ? 'done' : stage === 'Investigating' ? 'doing' : 'todo', doneOn: dubai(f.repliedAt || f.closedDate) });
    }
    for (const v of records('services_records', 'inspection')) if (live(v) && !cancelled(v.status)) put({ key: `visit:${v.id}`, title: [str(v.holder), str(v.site)].filter(Boolean).join(' · '), kind: L('Site check', 'زيارة تفتيش'), due: day(v.date), owner: v.inspector, go: openAt('/services/inspections', v.id), state: v.doneAt || done(v.status) ? 'done' : 'todo', doneOn: dubai(v.doneAt) });
    for (const p of rows('permits')) {
      const stage = permitStage(p, today);
      if (live(p) && ['Applied', 'Under review', 'Waiting payment'].includes(stage)) put({ key: `permit:${p.id}`, title: str(p.company) || str(p.type), kind: L(`Permit · ${str(p.type)}`, `تصريح · ${str(p.type)}`), since: dubai(p.submittedDate), go: openAt('/services/permits', p.id), state: stage === 'Waiting payment' ? 'waiting' : 'todo', withWho: WITH.payment });
    }
  }
  if (dept === 'events') {
    const events = new Map(rows('events').filter(live).map(event => [str(event.id), event]));
    const tasks = rows('event_tasks').filter(live);
    for (const t of tasks) {
      const event = events.get(str(t.eventId));
      if (!event || cancelled(t.status)) continue;
      const stage = taskStage(t, tasks.filter(other => other.eventId === t.eventId), today);
      put({ key: `task:${t.id}`, title: str(t.title), kind: L(str(event.title), str(event.title)), priority: str(t.priority), due: day(t.dueDate), since: dubai(t.createdDate), owner: t.assignee, go: '/events/workspace', state: stage === 'Done' ? 'done' : stage === 'Blocked' ? 'waiting' : stage === 'In progress' ? 'doing' : 'todo', doneOn: dubai(t.doneAt), withWho: WITH.other });
    }
    for (const m of rows('event_milestones')) {
      const event = events.get(str(m.eventId));
      if (event && live(m) && !cancelled(m.status) && !done(m.status)) put({ key: `milestone:${m.id}`, title: str(m.title), kind: L(`Milestone · ${str(event.title)}`, `محطة · ${str(event.title)}`), due: day(m.dueDate), owner: m.owner, go: openAt('/events/all', m.eventId), state: busy(m.status) ? 'doing' : 'todo' });
    }
  }
  if (dept === 'destination') {
    for (const i of rows('inspections')) if (live(i) && !cancelled(i.status)) { const open = inspectionOpen(i); if (open || is(i.status, /complete|done|closed/i)) put({ key: `inspection:${i.id}`, title: str(i.destName), kind: L(`Inspection · ${str(i.inspectionType)}`, `تفتيش · ${str(i.inspectionType)}`), due: day(i.inspectionDate), owner: i.inspector, go: openAt('/destination/inspections', i.id), state: !open ? 'done' : busy(i.status) ? 'doing' : 'todo', doneOn: dubai(i.completedAt || i.updatedDate) }); }
    for (const i of rows('incidents')) if (live(i) && incidentOpen(i)) put({ key: `incident:${i.id}`, title: `${str(i.type)} · ${str(i.destName)}`, kind: L('Incident', 'حادث'), priority: str(i.severity), since: dubai(i.dateTime), owner: i.responder, go: openAt('/destination/incidents', i.id), state: busy(i.status) ? 'doing' : 'todo' });
    for (const w of rows('destination_work_orders')) if (live(w) && workOpen(w)) {
      const contractor = str(w.assignedTo) && w.assignedTo !== IN_HOUSE ? str(w.assignedTo) : '', asked = w.status === 'Requested';
      put({ key: `work:${w.id}`, title: str(w.scopeOfWork), kind: L(`Repair · ${str(w.destName)}`, `إصلاح · ${str(w.destName)}`), priority: str(w.priority), due: day(w.scheduledEnd), late: !asked && isDate(day(w.scheduledEnd)) && day(w.scheduledEnd) < today, since: dubai(w.createdDate), go: openAt('/destination/maintenance', w.id), state: asked || contractor || is(w.status, /waiting/i) ? 'waiting' : busy(w.status) ? 'doing' : 'todo', withWho: asked ? WITH.manager : contractor ? L(`With ${contractor}`, `لدى ${contractor}`) : WITH.parts });
    }
  }
  if (dept === 'exploration') {
    for (const m of rows('exploration_missions')) {
      const status = str(m.status), base = { title: str(m.title), kind: L('Expedition', 'مهمة استكشاف'), owner: m.teamLead, go: openAt('/exploration/missions', m.id), key: `mission:${m.id}` };
      if (!live(m)) continue;
      if (status === 'Approved') put({ ...base, due: day(m.startDate), state: 'todo' });
      else if (status === 'In the field') put({ ...base, due: day(m.endDate), state: 'doing' });
      else if (status === 'Debrief') put({ ...base, kind: L('Field report to write', 'تقرير ميداني للكتابة'), due: isDate(day(m.returnedAt) || day(m.endDate)) ? debriefDue(m) : '', state: 'doing' });
      else if (status === 'In approval') put({ ...base, due: day(m.startDate), state: 'waiting', withWho: WITH.manager });
    }
    for (const i of records('exploration_records', 'incident')) {
      if (i.status !== 'Closed') put({ key: `incident:${i.id}`, title: str(i.what), kind: L('Incident', 'حادث'), priority: str(i.severity), since: dubai(i.at), owner: i.investigator, go: openAt('/exploration/incidents', i.id), state: busy(i.status) ? 'doing' : 'todo' });
      for (const fix of fixesOf(i)) put({ key: `fix:${fix.id}`, title: fix.text, kind: L(`Corrective action · ${str(i.id)}`, `إجراء تصحيحي · ${str(i.id)}`), due: day(fix.due), owner: fix.owner, go: openAt('/exploration/incidents', i.id), state: fix.doneAt ? 'done' : 'todo', doneOn: dubai(fix.doneAt) });
    }
  }
  if (dept === 'marketing') {
    for (const r of rows('marketing_requests')) {
      if (!live(r) || cancelled(r.status) || r.status === 'Draft') continue;
      const open = is(r.status, /^(submitted|under review|approved)$/i), state = is(r.status, /^(completed|closed|done)$/i) ? 'done' : is(r.status, /waiting/i) ? 'waiting' : open || is(r.status, /^new$/i) ? 'todo' : 'doing';
      put({ key: `request:${r.id}`, title: str(r.title), kind: L(str(r.type) || 'Request', str(r.type) || 'طلب'), priority: str(r.priority), due: day(r.requiredDate), since: dubai(r.createdAt), owner: r.assignedTo, go: openAt('/marketing/requests', r.id), state, doneOn: dubai(r.completedAt || r.closedAt), withWho: WITH.requester,
        ...(!r.assignedTo && open && hasLogin ? { act: take('/api/marketing/requests', { action: 'accept', id: r.id, assignedTo: me.name }) } : {}) });
    }
    for (const p of rows('social_posts')) {
      if (!live(p) || cancelled(p.status) || p.archived) continue;
      const posted = is(p.status, /^(posted|published)$/i);
      if (posted || is(p.status, /^(idea|draft|pending approval|approved|scheduled)$/i)) put({ key: `post:${p.id}`, title: str(p.title) || str(p.content), kind: L(`Post · ${str(p.platform)}`, `منشور · ${str(p.platform)}`), due: day(p.scheduledDate), owner: p.owner, go: openAt('/marketing/social', p.id), state: posted ? 'done' : is(p.status, /^pending/i) ? 'waiting' : 'todo', doneOn: dubai(p.postedDate), withWho: WITH.manager });
    }
  }
  if (dept === 'administration') {
    for (const t of rows('admin_tasks')) if (live(t) && !cancelled(t.status)) put({ key: `task:${t.id}`, title: str(t.title), kind: L('Task', 'مهمة'), priority: str(t.priority), due: day(t.dueDate), owner: t.assignee, go: '/administration', state: done(t.status) ? 'done' : busy(t.status) ? 'doing' : 'todo', doneOn: dubai(t.completedAt || t.updatedAt) });
    for (const a of rows('admin_action_items')) if (live(a) && !cancelled(a.status)) put({ key: `action:${a.id}`, title: str(a.description), kind: L('Meeting action', 'إجراء اجتماع'), priority: str(a.priority), due: day(a.dueDate), owner: a.assignee, go: openAt('/administration/meetings', a.meetingId), state: done(a.status) ? 'done' : busy(a.status) ? 'doing' : 'todo', doneOn: dubai(a.completedAt || a.updatedAt) });
    for (const l of rows('admin_letters')) if (live(l) && l.direction === 'Incoming' && !l.archivedAt && !is(l.status, /^(archived|rejected|sent|completed)$/i)) put({ key: `letter:${l.id}`, title: mayReadLetter(l as Partial<AdvancedLetter>, me) ? str(l.subject) || str(l.letterNo) : 'Confidential letter', kind: L('Incoming letter', 'خطاب وارد'), priority: str(l.priority), due: day(l.dueDate), since: dubai(l.date), owner: l.assignTo, go: openAt('/administration/incoming', l.id), state: l.assignTo && is(l.status, /^(approved|in progress)$/i) ? 'doing' : 'todo' });
  }
  if (dept === 'strategy') {
    const soon = (due: string) => isDate(due) && daysBetween(today, due) <= 7;
    for (const u of from.updates) if (!u.auto && UPDATE_OPEN.includes(u.status) && (u.status === 'Returned' || soon(u.due))) {
      const theirs = !isPerson(me, u.owner), late = u.due < today, person = people.some(one => isPerson(one, u.owner));
      put({ key: `figure:${u.id}`, title: u.name, kind: L(u.kind, u.kind === 'Initiative update' ? 'تحديث مبادرة' : 'قراءة مؤشر'), due: u.due, late, owner: theirs && u.owner ? '' : u.owner, go: u.kind === 'Initiative update' ? '/strategy/initiatives' : '/strategy/kpis-enter-readings', state: theirs && u.owner ? 'waiting' : 'todo', withWho: L(`With ${u.owner}`, `لدى ${u.owner}`),
        ...(theirs && person ? { act: { kind: 'remind' as const, url: '/api/strategy/updates', body: { action: 'remind', id: u.id } } } : {}) });
    }
    for (const a of records('strategy_records', 'action')) put({ key: `action:${a.id}`, title: str(a.text) || str(a.name) || str(a.title), kind: L('Corrective action', 'إجراء تصحيحي'), due: day(a.due), owner: a.owner, go: '/strategy/risks', state: a.status === 'Closed' ? 'done' : busy(a.status) ? 'doing' : 'todo', doneOn: dubai(a.closedAt || a.doneAt) });
  }
  if (dept === 'training') {
    for (const b of rows('training_batches')) {
      if (!live(b) || cancelled(b.status) || b.status === 'Planned') continue;
      const end = day(b.endDate) || day(b.startDate), closed = is(b.status, /^completed$/i);
      put({ key: `session:${b.id}`, title: str(b.courseName) || str(b.name), kind: L(`Session ${str(b.code)}`.trim(), `جلسة ${str(b.code)}`.trim()), due: end, owner: b.trainerName, go: openAt('/training/batches', b.id), state: closed ? 'done' : isDate(day(b.startDate)) && day(b.startDate) <= today ? 'doing' : 'todo', doneOn: closed ? end : '' });
    }
    for (const e of rows('training_enrollments')) if (live(e) && e.status === 'Requested') put({ key: `enrolment:${e.id}`, title: `${str(e.studentName)} · ${str(e.courseName)}`, kind: L('Place asked for', 'طلب مقعد'), since: dubai(e.enrollDate || e.createdDate), go: openAt('/training/enrollments', e.id), state: 'waiting', withWho: e.waitingFor ? L(`With: ${str(e.waitingFor)}`, `لدى: ${str(e.waitingFor)}`) : WITH.manager });
  }
  if (dept === 'hr') {
    for (const s of rows('hr_service_requests')) if (is(s.status, /^(pending|submitted|in progress)$/i)) put({ key: `hr:${s.id}`, title: str(s.type), kind: L(`HR service · ${str(s.empName)}`, `خدمة موارد بشرية · ${str(s.empName)}`), since: dubai(s.submittedDate), go: openAt('/hr/requests', s.id), state: busy(s.status) ? 'doing' : 'todo' });
    for (const p of rows('hr_doc_requests')) if (str(p.status) && !is(p.status, /draft|completed?|closed|reject|cancel|issued|delivered|^approved$/i)) put({ key: `paper:${p.id}`, title: str(p.type) || str(p.subject), kind: L(`Document · ${str(p.empName)}`, `مستند · ${str(p.empName)}`), priority: str(p.priority), due: day(p.requiredDate), since: dubai(p.submittedDate), go: openAt('/hr/requests', p.id), state: busy(p.status) ? 'doing' : 'todo' });
  }
  if (dept === 'finance') for (const i of rows('supplier_invoices')) {
    // A bill Finance has approved and still has to pay, from a week before its date.
    if (!live(i) || is(i.status, /^(draft|submitted|pending|awaiting approval|rejected|paid|cancel+ed|void)$/i) || Number(i.totalAmount || 0) - Number(i.paidAmount || 0) <= 0) continue;
    const due = day(i.dueDate);
    if (isDate(due) && daysBetween(today, due) <= 7) put({ key: `bill:${i.id}`, title: str(i.supplierInvoiceNo) || str(i.invoiceNo), kind: L('Supplier invoice to pay', 'فاتورة مورد للدفع'), due, go: openAt('/finance/payables', i.id), state: 'todo' });
  }
  // Late first, then the nearest date; work without a date by how long it waits.
  const order = (job: Job) => job.due || '9999';
  return list.sort((a, b) => Number(b.late) - Number(a.late) || order(a).localeCompare(order(b)) || (a.since || '9999').localeCompare(b.since || '9999') || a.title.localeCompare(b.title));
}

const [MINE, FREE, UNIT] = [30, 30, 400];
/** What one reader sees of it. Without `manages` nothing about the work of other people leaves the server. */
export function unitWork(dept: string, jobs: Job[], from: Pick<JobSource, 'me' | 'today' | 'people'>, manages: boolean): UnitWork {
  const { me, today } = from;
  const own = (job: Job) => isPerson(me, job.owner);
  const open = jobs.filter(job => job.state !== 'done');
  const active = open.filter(job => job.state !== 'waiting');
  const mine = active.filter(own), free = active.filter(job => !job.owner);
  const { monday, before } = weekOf(today);
  const finished = jobs.filter(job => job.state === 'done' && own(job));
  const work: UnitWork = {
    mine: {
      jobs: mine.slice(0, MINE), open: mine.length, waiting: open.filter(job => job.state === 'waiting' && (own(job) || !job.owner)).slice(0, MINE), late: mine.filter(job => job.late).length, today: mine.filter(job => job.days === 0).length, todo: mine.filter(job => job.state === 'todo').length,
      doneWeek: finished.filter(job => job.doneOn >= monday && job.doneOn <= today).length, doneLast: finished.filter(job => job.doneOn >= before && job.doneOn < monday).length,
    },
    free: free.slice(0, FREE), freeCount: free.length,
  };
  if (!manages) return work;
  const load = new Map(from.people.filter(person => inUnit(person.dept, dept)).map(person => [person.name, { name: person.name, open: 0, late: 0 }]));
  for (const job of open) if (job.owner) { const line = load.get(job.owner) || { name: job.owner, open: 0, late: 0 }; line.open++; if (job.late) line.late++; load.set(job.owner, line); }
  return { ...work, unit: { jobs: open.slice(0, UNIT), late: open.filter(job => job.late).length, unassigned: free.length, people: [...load.values()].sort((a, b) => b.open - a.open || b.late - a.late) } };
}
const shift = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
/** The Monday of this week and of the week before. */
export const weekOf = (today: string) => { const monday = shift(today, -((today ? new Date(`${today}T12:00:00Z`).getUTCDay() + 6 : 0) % 7)); return { monday, before: shift(monday, -7) }; };
