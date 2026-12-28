import type { Database as SqlJsDatabase } from 'sql.js';
import { plural } from '@/components/ui/requestModel';
import { getAllowedModules } from '@/data/constants';
import { slaDueDate } from '@/data/it';
import { hasOrganizationAccess, isOrganizationManager, isSystemAdministrator, normalizeAccess } from '@/lib/access-policy';
import { queryAll, saveDb } from '@/lib/db';
import { day, daysBetween, is, isDate, live, num, openAt, str, unpack, type Row } from '@/lib/dept-dash/core';
import { DEPT_NAMES } from '@/lib/dept-dash/names';
import { inUnit } from '@/lib/dept-dash/work';
import { inspectionOpen, safeCapacity, SUPERVISOR, visitorsOn } from '@/lib/destination-rules';
import { destRecords, seatHolders } from '@/lib/destination-server';
import { applyBy, bookingFrom, bookingOpen, bookingTo, permitStage, riskScore, riskStage } from '@/lib/events-rules';
import { missionLive, peopleOf } from '@/lib/exploration-rules';
import type { Account } from '@/lib/exploration-server';
import { PAUSED_STATUSES, stampMs } from '@/lib/it-service-desk';
import { isItProject } from '@/lib/it-workflow';
import { approvedLeave } from '@/lib/leave-days';
import { campaignStage, leadStage } from '@/lib/marketing-rules';
import { headsOf, isPerson } from '@/lib/org-records';
import { budgetOfProject } from '@/lib/project-metrics';
import { listOf, permitActive, permitOpen, permitTitle } from '@/lib/services-rules';
import { sessionEnd } from '@/lib/training-rules';
import { saveWorkspaceRecord, workspaceRecords } from '@/lib/workspace-records';
import { dayName, own, type Said } from '@/lib/workspace-summary-rules';
import { tell, wants } from '@/lib/workspace-summaries';

/*
 * What the departments hear by themselves: bills, orders, tickets, tasks, letters,
 * permits, inspections and campaigns that reach their day. It only tells people;
 * it never approves, posts, pays, closes or changes a record.
 *
 * A finding is one thing and the people who should hear it. Its key holds its day
 * and stage, so a person hears each stage once, and again when the day is moved.
 * Everything new for one person in one department is one line in the bell.
 */
export interface Finding { dept: string; key: string; users: string[]; late: boolean; en: string; ar: string; link: string }

/** The days before a date when somebody is told, and the shares of a limit. The owner decides these. */
export const ALERT_DAYS = { bill: 7, owed: [60, 30, 1], milestone: 7, probation: [7, 14, 30], letter: 2, permit: 7, ready: [3, 7, 14], inspectionCycle: 90, content: 2, campaignStart: 3, campaignEnd: 7, newLead: 2, quietLead: 14 };
/* closed: how far ahead a closed site is compared with plans. leaver: days a part of a resignation may stay open before HR hears it too. */
export const LINK_DAYS = { closed: 30, leaver: 7 };
export const ALERT_SHARES = { sla: 0.75, budget: 0.9, crowd: 0.85 };

const CLOSED = /^(done|completed?|closed|resolved|cancel+ed|rejected|archived|delivered|posted|published)$/i;
const GONE = /inactive|terminated|resigned|left|deleted/i;
const OVER = /cancel|reject|archiv|complet|closed/i;
const dubai = (value: unknown) => { const raw = str(value); return raw.length > 10 && Number.isFinite(Date.parse(raw)) ? new Date(Date.parse(raw) + 4 * 36e5).toISOString().slice(0, 10) : day(raw); };
const short = (value: unknown, limit = 60) => { const words = str(value).replace(/\s+/g, ' ').trim(); return words.length > limit ? `${words.slice(0, limit - 1)}…` : words; };

/** Who hears what. A department without a manager is heard by the general manager. */
function hearers(accounts: Account[]) {
  const names = (list: Account[]) => list.map(user => user.username);
  const top = names(accounts.filter(isOrganizationManager));
  const manager = (user: Account) => normalizeAccess(user.role) === 'manager' && !hasOrganizationAccess(user);
  const heads = (dept: string) => { const found = names(accounts.filter(user => manager(user) && inUnit(user.dept, dept))); return found.length ? found : dept === 'events' ? marketing() : top; };
  const marketing = (): string[] => heads('marketing');
  const people = (...who: unknown[]) => names(accounts.filter(user => who.some(one => str(one).trim() && isPerson(user, one))));
  return {
    heads, people, top,
    team: (dept: string) => { const found = names(accounts.filter(user => inUnit(user.dept, dept) && !hasOrganizationAccess(user) && !isSystemAdministrator(user))); return found.length ? found : top; },
    /** Near: the person who does it. Late: the manager too. */
    both: (dept: string, late: boolean, ...who: unknown[]) => { const mine = people(...who); return late || !mine.length ? [...mine, ...heads(dept)] : mine; },
  };
}
type Words = { en: string; ar: string };
type Put = (dept: string, key: string, users: string[], late: boolean, words: Words, link: string) => void;
interface Look { db: SqlJsDatabase; accounts: Account[]; today: string; now: string; rows: (table: string) => Row[]; who: ReturnType<typeof hearers>; put: Put }

/** "what, name, day" in both languages; a typed name keeps its own direction inside an Arabic line. */
const said = (en: string, ar: string, name: unknown, date = ''): Words => ({ en: [`${en}: ${short(name)}`, date && dayName(date, false)].filter(Boolean).join(', '), ar: [`${ar}: ${own(short(name), true)}`, date && dayName(date, true)].filter(Boolean).join('، ') });
/** Before its day, on it, or after it. Null when the day is far or not written. */
const nearOrLate = (date: string, today: string, days: number) => !isDate(date) || daysBetween(today, date) > days ? null : date < today ? 'late' : 'soon';

function finance({ today, rows, who, put }: Look) {
  const team = who.team('finance');
  for (const i of rows('supplier_invoices')) {
    if (!live(i) || is(i.status, /^(draft|submitted|pending|awaiting approval|rejected|paid|cancel+ed|void)$/i) || num(i.totalAmount) - num(i.paidAmount) <= 0.005) continue;
    const due = day(i.dueDate), stage = nearOrLate(due, today, ALERT_DAYS.bill);
    if (stage) put('finance', `bill:${i.id}:${due}:${stage}`, team, stage === 'late', stage === 'late' ? said('Supplier bill past its day', 'فاتورة مورد تجاوزت موعدها', i.supplierInvoiceNo || i.invoiceNo, due) : said('Supplier bill to pay', 'فاتورة مورد للدفع', i.supplierInvoiceNo || i.invoiceNo, due), openAt('/finance/payables', i.id));
  }
  const received = new Map<string, number>();
  for (const a of rows('receipt_allocations')) received.set(str(a.invoiceId), (received.get(str(a.invoiceId)) || 0) + num(a.amount));
  const customers = new Map(rows('customers').map(c => [str(c.id), str(c.name)]));
  for (const i of rows('customer_invoices')) {
    const due = day(i.dueDate);
    if (!live(i) || !is(i.status, /^(sent|partial|partially paid|overdue)$/i) || !isDate(due) || due >= today || num(i.totalAmount) - (received.get(str(i.id)) || 0) <= 0.005) continue;
    const stage = ALERT_DAYS.owed.find(days => daysBetween(due, today) >= days);
    put('finance', `owed:${i.id}:${due}:${stage}`, team, true, said('Customer has not paid', 'عميل لم يدفع', [str(i.invoiceNo), customers.get(str(i.customerId))].filter(Boolean).join(' '), due), openAt('/finance/receivables', i.id));
  }
  for (const o of rows('lpos')) {
    const due = day(o.deliveryDate);
    if (!live(o) || !isDate(due) || due >= today || str(o.invoiceNo) || is(o.paymentStatus, /^paid$/i) || is(o.managerApproval, /^(pending|rejected)$/i) || is(o.status, /draft|pending|submitted|cancel|reject|void|deliver|receiv|complet|closed|paid/i)) continue;
    put('finance', `order:${o.id}:${due}:late`, team, true, said('Purchase order not delivered', 'أمر شراء لم يُسلَّم', [str(o.lpoNo), str(o.supplier)].filter(Boolean).join(' '), due), openAt('/finance/lpos', o.id));
  }
}

function projects({ today, rows, who, put }: Look) {
  const open = new Map(rows('projects').filter(p => live(p) && !OVER.test(str(p.status))).map(p => [str(p.id), p]));
  const unit = (p: Row) => isItProject(p) ? 'it' : 'projects';
  const page = (p: Row, name: string) => isItProject(p) ? '/it/projects' : `/projects/${name}`;
  const lead = (p: Row) => [p.lead, p.pm];
  for (const t of rows('project_tasks')) {
    const p = open.get(str(t.projectId)), due = day(t.dueDate) || day(t.endDate);
    if (!p || !live(t) || CLOSED.test(str(t.status)) || !isDate(due) || due >= today) continue;
    // The person who does the task has it in My Tasks and in the morning summary.
    const doer = who.people(t.assigneeUsername || t.assignee);
    put(unit(p), `task:${t.id}:${due}:late`, who.both(unit(p), true, ...lead(p)).filter(user => !doer.includes(user)), true, said('Late task', 'مهمة متأخرة', `${short(t.task || t.title || t.name, 40)} (${short(p.name, 30)})`, due), page(p, 'tasks'));
  }
  for (const m of rows('project_milestones')) {
    const p = open.get(str(m.projectId)), due = day(m.forecastDate) || day(m.baselineDate);
    if (!p || !live(m) || day(m.actualDate) || CLOSED.test(str(m.status))) continue;
    const stage = nearOrLate(due, today, ALERT_DAYS.milestone);
    if (stage) put(unit(p), `milestone:${m.id}:${due}:${stage}`, who.both(unit(p), stage === 'late', m.owner, ...lead(p)), stage === 'late', said(stage === 'late' ? 'Late milestone' : 'Milestone is near', stage === 'late' ? 'مرحلة رئيسية متأخرة' : 'مرحلة رئيسية قريبة', `${short(m.name, 40)} (${short(p.name, 30)})`, due), page(p, 'projects'));
  }
  const costs = new Map<string, number>();
  for (const c of rows('project_costs')) if (is(c.approvalStatus, /^(approved|recorded|paid)$/i)) costs.set(str(c.projectId), (costs.get(str(c.projectId)) || 0) + num(c.total));
  for (const [id, p] of open) {
    const budget = budgetOfProject(p), share = budget > 0 ? (costs.get(id) || 0) / budget : 0;
    if (share < ALERT_SHARES.budget) continue;
    const over = share > 1, used = Math.round(share * 100);
    put(unit(p), `budget:${id}:${budget}:${over ? 100 : 90}`, who.both(unit(p), true, ...lead(p)), over, said(over ? `Project over its budget (${used}% used)` : `Project budget ${used}% used`, over ? `مشروع تجاوز ميزانيته (صُرف ${used}%)` : `صُرف ${used}% من ميزانية المشروع`, p.name), page(p, 'budget'));
  }
}

function hr({ accounts, today, rows, who, put }: Look) {
  for (const e of rows('employees')) {
    const end = day(e.probationEnd);
    if (GONE.test(str(e.status)) || !isDate(end) || end < today) continue;
    const stage = ALERT_DAYS.probation.find(days => daysBetween(today, end) <= days);
    if (stage) put('hr', `probation:${e.id}:${end}:${stage}`, [...who.heads('hr'), ...headsOf(accounts, e.dept).filter(user => !isPerson(user, e.name)).map(user => user.username)], false, said('Probation ends, decide before', 'تنتهي فترة التجربة، القرار قبل', e.name, end), '/hr/employees');
  }
}

function administration({ today, rows, who, put }: Look) {
  for (const l of rows('admin_letters')) {
    if (!live(l) || l.direction !== 'Incoming' || l.archivedAt || is(l.status, /^(archived|rejected|sent|completed)$/i)) continue;
    const due = day(l.dueDate), stage = nearOrLate(due, today, ALERT_DAYS.letter);
    if (stage) put('administration', `letter:${l.id}:${due}:${stage}`, who.both('administration', stage === 'late', l.assignTo), stage === 'late', said(stage === 'late' ? 'Letter without a reply' : 'Letter to answer', stage === 'late' ? 'خطاب بلا رد' : 'خطاب يحتاج ردًا', l.subject || l.letterNo, due), openAt('/administration/incoming', l.id));
  }
  // The person who does the action has it in My Tasks and in the morning summary.
  for (const a of rows('admin_action_items')) {
    const due = day(a.dueDate), doer = who.people(a.assignee);
    if (live(a) && !CLOSED.test(str(a.status)) && isDate(due) && due < today) put('administration', `action:${a.id}:${due}:late`, who.heads('administration').filter(user => !doer.includes(user)), true, said('Late meeting action', 'إجراء اجتماع متأخر', a.description, due), openAt('/administration/meetings', a.meetingId));
  }
}

export interface EventParts { tasks: Row[]; permits: Row[]; milestones: Row[]; risks: Row[] }
/** How much of an event is ready: its approval, permits, tasks, milestones and the control of its high risks, each counted as one. */
export function readiness(event: Row, parts: EventParts): { share: number; open: number } {
  const mine = (list: Row[]) => list.filter(row => row.eventId === event.id && live(row) && !is(row.status, /cancel/i));
  const checks = [
    is(event.approvalStatus, /^approved$/i), ...mine(parts.permits).filter(p => !is(p.approvalStatus, /cancel/i)).map(p => permitStage(p) === 'Approved'),
    ...[...mine(parts.tasks), ...mine(parts.milestones)].map(row => CLOSED.test(str(row.status))), ...mine(parts.risks).filter(r => riskScore(r) >= 6).map(r => riskStage(r) === 'Controlled'),
  ];
  const done = checks.filter(Boolean).length;
  return { share: Math.floor(done / checks.length * 100), open: checks.length - done };
}
function events({ today, rows, who, put }: Look) {
  const parts: EventParts = { tasks: rows('event_tasks'), permits: rows('event_permits'), milestones: rows('event_milestones'), risks: rows('event_risks') };
  for (const e of rows('events')) {
    const start = day(e.startDate);
    if (!live(e) || OVER.test(str(e.status)) || !isDate(start) || start < today) continue;
    for (const p of parts.permits.filter(row => row.eventId === e.id && live(row) && permitStage(row) === 'Not started' && !is(row.approvalStatus, /cancel/i))) {
      const by = applyBy(p, e), stage = nearOrLate(by, today, ALERT_DAYS.permit);
      if (stage) put('events', `permit:${p.id}:${by}:${stage}`, who.both('events', stage === 'late', p.responsibleEmployee, e.eventManager), stage === 'late', said(stage === 'late' ? 'Permit not asked for in time' : 'Last day to ask for a permit', stage === 'late' ? 'تصريح لم يُطلب في موعده' : 'آخر يوم لطلب التصريح', `${short(p.permitType || 'Permit', 30)} (${short(e.title, 40)})`, by), '/events/safety');
    }
    const stage = ALERT_DAYS.ready.find(days => daysBetween(today, start) <= days), ready = readiness(e, parts);
    if (stage && ready.open) put('events', `ready:${e.id}:${start}:${stage}`, who.both('events', true, e.eventManager), stage === ALERT_DAYS.ready[0], said(`Event ${ready.share}% ready, ${ready.open} open`, `فعالية جاهزة بنسبة ${ready.share}%، المتبقي ${ready.open}`, e.title, start), openAt('/events/all', e.id));
  }
}

function destinations({ accounts, today, rows, put, who }: Look) {
  const watchers = seatHolders(accounts, SUPERVISOR).map(user => user.username);
  const checks = rows('inspections').filter(live);
  for (const i of checks) {
    const due = day(i.inspectionDate);
    if (inspectionOpen(i) && isDate(due) && due < today) put('destination', `inspection:${i.id}:${due}:late`, [...who.people(i.inspector), ...watchers], true, said('Inspection not made', 'تفتيش لم يُنفَّذ', i.destName, due), openAt('/destination/inspections', i.id));
  }
  for (const s of rows('destinations')) {
    if (!live(s) || is(s.status, /closed|archiv|inactive/i) || checks.some(i => i.destId === s.id && inspectionOpen(i))) continue;
    const last = day(s.lastInspection), known = isDate(last);
    if (known && daysBetween(last, today) <= ALERT_DAYS.inspectionCycle) continue;
    put('destination', `cycle:${s.id}:${known ? last : 'never'}`, watchers, false, known ? said(`Site not inspected for ${ALERT_DAYS.inspectionCycle} days, last on`, `موقع لم يُفتَّش منذ ${ALERT_DAYS.inspectionCycle} يومًا، آخر تفتيش`, s.name, last) : said('Site with no inspection yet', 'موقع بلا أي تفتيش', s.name), '/destination/inspections');
  }
}

function marketing({ today, rows, who, put }: Look) {
  const send = (kind: string, id: unknown, due: string, stage: 'late' | 'soon', owner: unknown, words: Words, link: string) => put('marketing', `${kind}:${id}:${due}:${stage}`, who.both('marketing', stage === 'late', owner), stage === 'late', words, link);
  for (const r of rows('marketing_requests')) {
    const due = day(r.requiredDate), stage = nearOrLate(due, today, ALERT_DAYS.content);
    if (stage && live(r) && r.status !== 'Draft' && !CLOSED.test(str(r.status))) send('request', r.id, due, stage, r.assignedTo, said(stage === 'late' ? 'Late content request' : 'Content request is due', stage === 'late' ? 'طلب محتوى متأخر' : 'طلب محتوى اقترب موعده', r.title, due), openAt('/marketing/requests', r.id));
  }
  for (const p of rows('social_posts')) {
    const due = day(p.scheduledDate);
    if (live(p) && isDate(due) && due < today && !day(p.postedDate) && !CLOSED.test(str(p.status))) send('post', p.id, due, 'late', p.owner, said('Post not published', 'منشور لم يُنشر', p.title || p.content, due), openAt('/marketing/social', p.id));
  }
  for (const c of rows('campaigns')) {
    if (!live(c) || OVER.test(str(c.status))) continue;
    const [start, end, stage] = [day(c.startDate), day(c.endDate), campaignStage(c, today)];
    if (stage === 'In approval' && isDate(start) && daysBetween(today, start) <= ALERT_DAYS.campaignStart) put('marketing', `start:${c.id}:${start}`, who.heads('marketing'), start < today, said('Campaign starts without approval', 'حملة تبدأ دون اعتماد', c.name, start), openAt('/marketing/campaigns', c.id));
    if (stage === 'Live' && nearOrLate(end, today, ALERT_DAYS.campaignEnd) === 'soon') put('marketing', `end:${c.id}:${end}`, who.both('marketing', false, c.owner), false, said('Campaign ends soon', 'حملة تنتهي قريبًا', c.name, end), openAt('/marketing/campaigns', c.id));
  }
  for (const l of rows('crm_leads')) {
    const stage = leadStage(l), [came, last] = [dubai(l.createdAt), dubai(l.lastContacted)], name = l.company || [str(l.firstName), str(l.lastName)].join(' ');
    if (!live(l) || stage === 'Won' || stage === 'Lost') continue;
    if (!last && stage === 'New') { if (isDate(came) && daysBetween(came, today) >= ALERT_DAYS.newLead) put('marketing', `lead:${l.id}:new`, who.both('marketing', false, l.owner), false, said('New lead nobody called', 'عميل محتمل جديد لم يُتصل به', name, came), openAt('/marketing/leads', l.id)); }
    else if (isDate(last || came) && daysBetween(last || came, today) >= ALERT_DAYS.quietLead) put('marketing', `lead:${l.id}:${last || came}`, who.both('marketing', false, l.owner), false, said('Lead without contact since', 'عميل محتمل بلا تواصل منذ', name, last || came), openAt('/marketing/leads', l.id));
  }
}

/** Tickets by the hour: three quarters of the time used, and over it. A ticket that waits for somebody else has no clock. */
function tickets({ now, rows, who, put }: Look) {
  const policies = rows('it_sla_policies').filter(p => num(p.active));
  const at = Date.parse(now), stamp = now.slice(0, 16).replace('T', ' ');
  for (const t of rows('tickets')) {
    const raw = str(t.resolutionDue) || str(t.dueDate), due = stampMs(raw);
    if (!live(t) || CLOSED.test(str(t.status)) || PAUSED_STATUSES.includes(str(t.status)) || Number.isNaN(due)) continue;
    const policy = policies.find(p => p.priority === t.priority);
    // A due day without an hour lasts until the end of that day in Dubai.
    const ends = raw.length <= 10 ? due + 20 * 36e5 : due;
    const near = !!policy && raw.length > 10 && stampMs(slaDueDate(stamp, num(policy.resolutionHours) * (1 - ALERT_SHARES.sla), !!num(policy.businessHoursOnly))) >= ends;
    const stage = at > ends ? 'late' : near ? 'soon' : null;
    if (stage) put('it', `sla:${t.id}:${raw}:${stage}`, who.both('it', stage === 'late', t.assignee), stage === 'late', said(stage === 'late' ? 'Ticket past its time' : 'Ticket has little time left', stage === 'late' ? 'تذكرة تجاوزت وقتها' : 'تذكرة أوشك وقتها على الانتهاء', `${str(t.id)} ${short(t.title, 45)}`), openAt('/it/tickets', t.id));
  }
}
function leave({ rows, who, put }: Look) {
  for (const l of rows('leave_requests')) if (live(l) && l.status === 'Pending') {
    const asker = who.people(l.empName);
    put('hr', `leave:${l.id}`, who.heads('hr').filter(user => !asker.includes(user)), false, said('Leave request waits for you', 'طلب إجازة بانتظارك', l.empName, day(l.from)), '/hr/leave');
  }
}
function crowd({ db, accounts, today, rows, put }: Look) {
  const counts = destRecords(db, 'count');
  for (const s of rows('destinations')) {
    const room = safeCapacity(s).people, inside = visitorsOn(counts, s.id, today).now;
    if (!live(s) || !room || inside / room < ALERT_SHARES.crowd) continue;
    const full = inside >= room;
    put('destination', `crowd:${s.id}:${today}:${full ? 100 : 85}`, seatHolders(accounts, SUPERVISOR).map(user => user.username), full, said(full ? `Site is full (${inside} of ${room})` : `Site is nearly full (${inside} of ${room})`, full ? `الموقع ممتلئ (${inside} من ${room})` : `الموقع قارب الامتلاء (${inside} من ${room})`, s.name), '/destination/sites');
  }
}

/* ── What one department does to another ────────────────────────────────── */

const FINISHED = /cancel|complet|closed|reject|archiv/i;
/** Leave that HR approved after the work was planned. Nothing is moved: a person chooses who goes. */
function awayOnDuty({ db, accounts, today, rows, who, put }: Look) {
  const watchers = seatHolders(accounts, SUPERVISOR).map(user => user.username);
  for (const s of rows('destination_assignments')) {
    const date = day(s.scheduledDate);
    if (!live(s) || s.status !== 'Planned' || !isDate(date) || date < today) continue;
    const away = approvedLeave(db, { id: s.rangerId, name: s.rangerName }, date, date)[0];
    if (away) put('destination', `away:${s.id}:${away.from}`, watchers, false, said('On approved leave on the day of a shift', 'في إجازة معتمدة يوم المناوبة', `${str(s.rangerName)} (${short(s.destName, 30)})`, date), openAt('/destination/rangers', s.rangerId));
  }
  for (const m of rows('exploration_missions').filter(row => live(row) && missionLive(row) && day(row.endDate) >= today)) for (const id of peopleOf(m)) {
    const member = rows('employees').find(row => row.id === id);
    const away = member && approvedLeave(db, member, day(m.startDate) < today ? today : day(m.startDate), day(m.endDate))[0];
    if (away) put('exploration', `away:${m.id}:${id}:${away.from}`, who.both('exploration', true, m.teamLead), false, said('Team member on approved leave during a mission', 'عضو فريق في إجازة معتمدة أثناء مهمة', `${str(member.name)} (${short(m.title || m.id, 40)})`, away.from), openAt('/exploration/missions', m.id));
  }
}

/** Everybody who planned to use a site that Destinations closed. A closure has no end of its own: it holds until somebody reopens the site. */
function closedSites({ today, rows, who, put }: Look) {
  const until = new Date(Date.parse(today) + LINK_DAYS.closed * 864e5).toISOString().slice(0, 10);
  for (const w of rows('warnings')) {
    const first = day(w.dateIdentified);
    if (!live(w) || w.status === 'Closed' || w.accessRestriction !== 'Close site' || first > until) continue;
    const site = str(rows('destinations').find(row => row.id === w.destId)?.name || w.destName);
    const here = (place: unknown) => !!normalizeAccess(site) && normalizeAccess(place) === normalizeAccess(site);
    const hit = (from: string, to: string) => isDate(from) && (to || from) >= (first > today ? first : today) && from <= until;
    const tell = (dept: string, id: unknown, users: string[], en: string, ar: string, name: unknown, date: string, link: string) => put(dept, `closed:${w.id}:${id}`, users, true, said(en, ar, `${short(name, 40)} (${short(site, 30)})`, date), link);
    for (const e of rows('events')) if (live(e) && !FINISHED.test(str(e.status))) {
      const booked = rows('venue_bookings').find(b => b.eventId === e.id && live(b) && bookingOpen(b) && here(b.venueName) && hit(bookingFrom(b), bookingTo(b)));
      if (booked || (here(e.venue) && hit(day(e.startDate), day(e.endDate)))) tell('events', e.id, who.both('events', true, e.eventManager), 'Event at a closed site', 'فعالية في موقع مغلق', e.title, day(e.startDate), openAt('/events/all', e.id));
    }
    for (const p of rows('permits')) if (live(p) && listOf(p.sites).some(here) && (permitOpen(p) || permitActive(p, today)) && (!day(p.expiryDate) || day(p.expiryDate) >= first))
      tell('services', p.id, who.team('services'), 'Permit for a closed site, tell the holder', 'تصريح لموقع مغلق، أبلغوا صاحبه', `${permitTitle(p)} ${str(p.company)}`.trim(), '', openAt('/services/permits', p.id));
    const routes = rows('exploration_sites').filter(row => row.destId && row.destId === w.destId).map(row => row.id);
    for (const m of rows('exploration_missions')) if (live(m) && missionLive(m) && routes.includes(m.siteId) && hit(day(m.startDate), day(m.endDate)))
      tell('exploration', m.id, who.both('exploration', true, m.teamLead), 'Mission on a closed site', 'مهمة في موقع مغلق', m.title || m.id, day(m.startDate), openAt('/exploration/missions', m.id));
    for (const b of rows('training_batches')) if (live(b) && !FINISHED.test(str(b.status)) && here(b.venue) && hit(day(b.startDate), sessionEnd(b)))
      tell('training', b.id, who.both('training', true, b.trainerName), 'Training at a closed site', 'تدريب في موقع مغلق', b.courseName || b.name, day(b.startDate), openAt('/training/batches', b.id));
  }
}

const PARTS: { part: string; dept: string; en: string; ar: string; link: string }[] = [
  { part: 'IT', dept: 'it', en: 'Somebody leaves, close the accounts', ar: 'موظف يغادر، أغلقوا حساباته', link: '/it' },
  { part: 'Assets', dept: 'assets', en: 'Somebody leaves, take back the assets', ar: 'موظف يغادر، استعيدوا الأصول', link: '/assets' },
  { part: 'Finance', dept: 'finance', en: 'Somebody leaves, check advances and the last payment', ar: 'موظف يغادر، راجعوا السلف والمستحقات', link: '/finance' },
  { part: 'Documents', dept: 'hr', en: 'Somebody leaves, collect the documents', ar: 'موظف يغادر، اجمعوا المستندات', link: '/hr/service-requests' },
];
/** The four parts HR needs before a resignation can be completed. A resignation that still waits for the manager is private. */
function leavers({ today, rows, who, put }: Look) {
  for (const r of rows('hr_service_requests')) {
    if (!live(r) || r.type !== 'Resignation' || !is(r.status, /^(manager approved|hr processing)$/i)) continue;
    let approved = '';
    try { approved = day(JSON.parse(str(r.managerApproval) || '{}')?.date); } catch { /* the day it was sent still counts */ }
    const since = isDate(approved) ? approved : day(r.submittedDate), late = isDate(since) && daysBetween(since, today) >= LINK_DAYS.leaver;
    const own = who.people(r.empName);
    for (const { part, dept, en, ar, link } of PARTS) {
      if (rows('hr_lifecycle_reviews').some(row => row.requestId === r.id && row.kind === `Resignation ${part}` && is(row.decision, /^(cleared|not applicable)$/i))) continue;
      const users = [...who.heads(dept), ...(late ? who.heads('hr') : [])].filter(user => !own.includes(user));
      put(dept, `leaver:${r.id}:${part}:${late ? 'late' : 'new'}`, users.length ? users : who.top, late, said(en, ar, r.empName), link);
    }
  }
}
/** An ERP account that is still open for a person HR marked as gone. IT closes it; the ERP does not. */
function openAccounts({ accounts, rows, who, put }: Look) {
  const staff = rows('employees'), gone = (e: Row) => GONE.test(str(e.status));
  for (const user of accounts) {
    const cards = staff.filter(e => (!!str(e.email) && normalizeAccess(e.email) === normalizeAccess(user.email)) || isPerson(user, e.name));
    if (cards.length && cards.every(gone)) put('it', `account:${user.username}`, who.heads('it').filter(name => name !== user.username), true, said('ERP account still open for somebody who left', 'حساب مفتوح لموظف غادر', user.name || user.username), '/it');
  }
}

/** One department that cannot be read does not silence the others. */
function look(parts: ((from: Look) => void)[], db: SqlJsDatabase, accounts: Account[], today: string, now: string): Finding[] {
  const found: Finding[] = [];
  const read = new Map<string, Row[]>();
  const rows = (table: string) => { if (!read.has(table)) read.set(table, unpack(queryAll(db, table) as Row[])); return read.get(table)!; };
  const put: Put = (dept, key, users, late, words, link) => { if (users.length) found.push({ dept, key, users: [...new Set(users)], late, ...words, link }); };
  for (const part of parts) try { part({ db, accounts, today, now, rows, put, who: hearers(accounts) }); } catch (cause) { console.error(`[alerts] ${part.name} not checked:`, cause instanceof Error ? cause.message : ''); }
  return found;
}
/** Once each working morning. */
export const dailyFindings = (db: SqlJsDatabase, accounts: Account[], today: string) => look([finance, projects, hr, administration, events, destinations, marketing, openAccounts], db, accounts, today, `${today}T04:00:00.000Z`);
/** Every few minutes: what cannot wait for the morning. */
export const watchFindings = (db: SqlJsDatabase, accounts: Account[], today: string, now: string) => look([tickets, leave, crowd, awayOnDuty, closedSites, leavers], db, accounts, today, now);

const SHOWN = 3;
/** Everything new of one department in one line. It opens the most urgent one. */
export function alertText(dept: string, items: Finding[]): { title: Said; said: Said; link: string } {
  const list = [...items].sort((a, b) => Number(b.late) - Number(a.late)), late = items.filter(item => item.late).length, rest = list.length - SHOWN;
  const { title } = DEPT_NAMES[dept];
  return {
    title: {
      en: `${title.en}: ${list.length} ${list.length === 1 ? 'thing' : 'things'} to look at${late ? `, ${late} late` : ''}`,
      ar: `${title.ar}: ${plural(list.length, 'ar', 'أمر واحد', 'أمران', 'أمور', 'أمرًا')} للمتابعة${late ? `، المتأخر منها ${late}` : ''}`,
    },
    said: { en: [...list.slice(0, SHOWN).map(item => item.en), ...(rest > 0 ? [`and ${rest} more`] : [])].join('; ') + '.', ar: [...list.slice(0, SHOWN).map(item => item.ar), ...(rest > 0 ? [`و${rest} غيرها`] : [])].join('؛ ') + '.' },
    link: list[0].link,
  };
}
const TOLD = 'dept-told';
/** An event manager or a project lead can sit in another department: the page would not open, so the alert opens the own alerts, where all of it is written. */
const linkFor = (user: Account | undefined, dept: string, link: string) => user && getAllowedModules(str(user.dept), str(user.role)).includes(dept) ? link : '/notifications';
/** One line for each person and department, with only what that person has not heard yet. */
export async function sendFindings(db: SqlJsDatabase, findings: Finding[], now: string, accounts: Account[]): Promise<number> {
  const lines = new Map<string, { user: string; dept: string; items: Finding[] }>();
  const told = new Map<string, Set<string>>();
  for (const item of findings) for (const user of item.users) {
    if (!told.has(user)) told.set(user, new Set(workspaceRecords(db, user, TOLD).map(row => str(row.id))));
    if (told.get(user)!.has(`${TOLD}:${user}:${item.key}`) || !wants(db, user, item.dept)) continue;
    const line = lines.get(`${user}|${item.dept}`) || { user, dept: item.dept, items: [] };
    line.items.push(item);
    lines.set(`${user}|${item.dept}`, line);
  }
  let sent = 0;
  for (const { user, dept, items } of lines.values()) try {
    const text = alertText(dept, items);
    await tell(user, dept, text.title, text.said, linkFor(accounts.find(one => one.username === user), dept, text.link));
    for (const item of items) saveWorkspaceRecord(db, user, TOLD, `${TOLD}:${user}:${item.key}`, {}, now);
    sent++;
  } catch (cause) { console.error('[alerts] an alert was not saved:', cause instanceof Error ? cause.message : ''); }
  if (sent) saveDb();
  return sent;
}

const MOVED: Record<string, { title: Said; said: Said }> = {
  Assigned: { title: { en: 'IT has your ticket', ar: 'استلمت تقنية المعلومات تذكرتك' }, said: { en: 'a technician was named', ar: 'حُدِّد فني لها' } },
  'In Progress': { title: { en: 'IT is working on your ticket', ar: 'تقنية المعلومات تعمل على تذكرتك' }, said: { en: 'the work has started', ar: 'بدأ العمل عليها' } },
  'Pending User': { title: { en: 'IT needs your answer', ar: 'تقنية المعلومات بحاجة إلى ردك' }, said: { en: 'the work waits for you', ar: 'العمل متوقف بانتظارك' } },
  Resolved: { title: { en: 'Your ticket is resolved', ar: 'حُلَّت تذكرتك' }, said: { en: 'tell IT if it still does not work', ar: 'أخبر تقنية المعلومات إن لم تُحل المشكلة' } },
  Cancelled: { title: { en: 'Your ticket was cancelled', ar: 'أُلغيت تذكرتك' }, said: { en: 'ask IT for the reason', ar: 'اسأل تقنية المعلومات عن السبب' } },
};
/** The person who asked hears it when IT moves their ticket. */
export function ticketNotice(before: Row, after: Row, accounts: Account[], by: string): { user: string; title: Said; said: Said; link: string } | null {
  const words = MOVED[str(after.status)];
  if (!words || after.status === before.status) return null;
  const asker = accounts.find(user => isPerson(user, before.createdBy) && isPerson(user, before.requester)) || accounts.find(user => isPerson(user, before.requester));
  if (!asker || normalizeAccess(asker.username) === normalizeAccess(by)) return null;
  const name = `${str(before.id)} ${short(before.title)}`.trim();
  return { user: asker.username, title: words.title, said: { en: `${name}, ${words.said.en}.`, ar: `${own(name, true)}، ${words.said.ar}.` }, link: linkFor(asker, 'it', openAt('/it/tickets', before.id)) };
}
