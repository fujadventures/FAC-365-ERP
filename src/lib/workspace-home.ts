import type { Database as SqlJsDatabase } from 'sql.js';
import { addDaysISO } from '@/lib/attendance';
import { queryAll } from '@/lib/db';
import { accountList } from '@/lib/exploration-server';
import { profileReach, profileSnapshot, WITHDRAWN } from '@/lib/hr-profile';
import { dubaiToday, tableRows } from '@/lib/marketing-server';
import { isPerson, orgRecords, requestRows } from '@/lib/org-records';
import { day, departmentName, departmentOf, requestDoneOn, requestDue, requestLate, requestOpen, requestStage, serviceOpen, text } from '@/lib/org-rules';
import type { Row } from '@/lib/project-records';
import { hoursOf, learnedOn } from '@/lib/training-rules';
import { calendarItems } from '@/lib/workspace-calendar';
import { hrPage, type HrItem } from '@/lib/workspace-hr';
import { journeysFor } from '@/lib/workspace-journeys';
import { clock, homeMonth, requestTrack, workStage, type Track } from '@/lib/workspace-rules';
import { workFeed, type FeedItem, type Me } from '@/lib/workspace-server';
import { updateRows } from '@/lib/workspace-updates';

/*
 * Home: one person's day on one page. Every part is read by the same code as the
 * page it links to, so a number here and the number there cannot differ.
 */

/** `kind` is "check-in", "due" or the kind of the calendar item. `time` is empty for something without an hour. */
export interface DayLine { id: string; kind: string; time: string; end: string; title: string; place: string; allDay: boolean; late: boolean; url: string }
export interface HomeRequest extends Track { id: string; ref: string; title: string; due: string; late: boolean; holder: string; needs: '' | 'answer' | 'correct' | 'rate'; url: string }
export interface HomeData {
  today: string; linked: boolean; items: FeedItem[]; day: DayLine[];
  leave: { left: number; total: number } | null; nextLeave: { from: string; to: string } | null;
  papers: { id: string; title: string; days: number }[]; notices: { id: string; title: string; from: string; must: boolean }[];
  month: { done: number; before: number; onTime: number | null; training: number }; journey: { title: string; done: number; total: number; late: boolean } | null;
  requests: HomeRequest[]; openRequests: number;
  /** The service that asks IT for help, or empty when IT has none open. */
  help: string;
}
/** How long a finished request stays on Home. */
const RECENT = 14;
const daysTo = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

function dayOf(db: SqlJsDatabase, me: Me, empId: string, items: FeedItem[], today: string): DayLine[] {
  const base = { time: '', end: '', title: '', place: '', allDay: false, late: false, url: '' };
  const present = empId ? queryAll(db, 'attendance').find(row => text(row.empId) === empId && day(row.date) === today && clock(text(row.checkIn))) : undefined;
  const planned = calendarItems(db, me, empId).filter(row => row.from <= today && row.to >= today)
    .map(row => ({ ...base, id: row.id, kind: row.kind, time: row.start, end: row.assumed ? '' : row.end, title: row.title, place: row.place, allDay: !row.start, url: row.url || '/calendar' }))
    .sort((a, b) => a.time.localeCompare(b.time));
  return [
    ...(present ? [{ ...base, id: 'check-in', kind: 'check-in', time: clock(text(present.checkIn)), late: text(present.status) === 'Late', url: '/calendar' }] : []),
    ...planned,
    ...items.filter(item => workStage(item, today) === 'Due today').map(item => ({ ...base, id: item.id, kind: 'due', title: item.title, url: '/planner' })),
  ];
}

function hrRequest(item: HrItem): HomeRequest {
  const leave = item.kind === 'Leave';
  const steps = leave ? ['Sent', 'Manager', 'HR', 'Done'] : ['Sent', 'HR', 'Done'];
  const end = item.status === 'Rejected' || item.status === 'Withdrawn' ? item.status : '';
  const at = end ? 0 : !item.pending ? steps.length - 1 : leave && item.status === 'Pending' ? 1 : steps.length - 2;
  return { id: item.id, ref: item.ref, title: item.title, due: '', late: false, holder: end || !item.pending ? '' : steps[at], needs: '', url: `/hr/self-service?open=${encodeURIComponent(item.id)}`, steps, at, end };
}

/** `module` keeps only what was sent to that department. */
export async function requestsOf(db: SqlJsDatabase, me: Me, hr: HrItem[], today: string, module = ''): Promise<HomeRequest[]> {
  const people = await accountList();
  const nameOf = (id: unknown) => people.find(user => isPerson(user, id))?.name || text(id);
  const since = addDaysISO(today, -RECENT);
  const sent = requestRows(db).filter(r => isPerson(me, r.submittedBy) && (!module || departmentOf(r.targetDept)?.module === module) && requestStage(r) !== 'Draft' && (requestOpen(r) || requestDoneOn(r) >= since)).map((r): HomeRequest => {
    const track = requestTrack(r);
    const needs = r.status === 'On Hold' ? 'answer' : /^Returned/.test(text(r.status)) ? 'correct' : requestStage(r) === 'Done' && r.serviceId && !r.rating ? 'rate' : '';
    return {
      id: text(r.id), ref: text(r.id), title: text(r.title), due: requestOpen(r) ? requestDue(r) : '', late: requestLate(r, today), needs, ...track,
      holder: !requestOpen(r) || needs ? '' : requestStage(r) === 'Waiting approval' ? text(r.waitingFor) || nameOf(r.managerName) || departmentName(r.targetDept) : nameOf(r.assignedTo) || departmentName(r.targetDept),
      url: `/requests?mine=1&open=${encodeURIComponent(text(r.id))}`,
    };
  });
  const asked = hr.filter(item => (item.kind === 'Leave' || item.id.startsWith('ask:')) && item.status !== 'Withdrawn' && (item.pending || (item.steps.at(-1)?.at || '') >= since));
  // What the person must do first, then what runs, then what is finished.
  const rank = (r: HomeRequest) => r.needs === 'answer' || r.needs === 'correct' ? 0 : r.end || r.at === r.steps.length - 1 ? 2 : 1;
  return [...sent, ...asked.map(hrRequest)].sort((a, b) => rank(a) - rank(b) || (a.due || '9').localeCompare(b.due || '9'));
}

function trainingHours(db: SqlJsDatabase, empId: string, month: string): number {
  if (!empId) return 0;
  const source = { courses: tableRows(db, 'training_courses'), sessions: tableRows(db, 'training_batches'), attendance: tableRows(db, 'training_attendance'), results: tableRows(db, 'training_assessment_results') };
  return Math.round(tableRows(db, 'training_enrollments').filter(row => text(row.studentId) === empId && learnedOn(row, source.sessions).startsWith(month)).reduce((sum, row) => sum + hoursOf(row, source), 0) * 10) / 10;
}

export async function homeOf(db: SqlJsDatabase, me: Me): Promise<HomeData> {
  const today = dubaiToday();
  const reach = await profileReach(db, me);
  const empId = reach.own[0] || '';
  const snapshot = empId ? profileSnapshot(db, empId, reach.can(empId), reach) : null;
  const hr = snapshot ? hrPage(snapshot, WITHDRAWN) : null;
  const all = await workFeed(db, me, `${addDaysISO(`${today.slice(0, 7)}-01`, -1).slice(0, 7)}-01`);
  const items = all.filter(item => item.state !== 'Done');
  const annual = hr?.balance.find(bucket => bucket.key === 'annual' && bucket.total > 0);
  const next = (hr?.items || []).filter(item => item.kind === 'Leave' && item.status === 'Approved' && item.to >= today).sort((a, b) => a.from.localeCompare(b.from))[0];
  const requests = await requestsOf(db, me, hr?.items || [], today);
  const journey = (await journeysFor(db, me, today)).find(row => row.status !== 'Done');
  const it = orgRecords(db, 'service').filter(row => serviceOpen(row) && departmentName(row.dept) === 'IT' && row.who !== 'Managers' && !row.link);
  return {
    today, linked: !!hr, items, day: dayOf(db, me, empId, items, today),
    leave: annual ? { left: annual.left, total: annual.total } : null, nextLeave: next ? { from: next.from, to: next.to } : null,
    papers: (hr?.items || []).filter(item => item.to && ['Expired', 'Expiring', 'Expiring Soon'].includes(item.status) && item.kind !== 'Leave')
      .map(item => ({ id: item.id, title: item.title, days: daysTo(today, item.to) })).sort((a, b) => a.days - b.days),
    notices: (await updateRows(db, me)).filter(row => row.notice && ['Must confirm', 'Unread'].includes(row.status)).map(row => ({ id: row.id, title: row.title, from: row.from, must: row.status === 'Must confirm' })),
    month: { ...homeMonth(all, today), training: trainingHours(db, empId, today.slice(0, 7)) },
    journey: journey ? { title: journey.title, done: journey.done, total: journey.total, late: journey.overdue > 0 } : null,
    requests, openRequests: requests.filter(r => !r.end && r.at < r.steps.length - 1).length,
    help: text((it.find(row => /support|help/i.test(text(row.name))) || {}).id),
  };
}
