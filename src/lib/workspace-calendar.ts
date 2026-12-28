import type { Database as SqlJsDatabase } from 'sql.js';
import { addDaysISO, isWorkingDay } from '@/lib/attendance';
import { queryAll } from '@/lib/db';
import { openAt } from '@/lib/dept-dash/core';
import type { Meetings } from '@/lib/dept-dash/meetings';
import { listOf } from '@/lib/exploration-rules';
import { profileReach } from '@/lib/hr-profile';
import { approvedLeave } from '@/lib/leave-days';
import { dubaiToday, tableRows } from '@/lib/marketing-server';
import { isPerson, same } from '@/lib/org-records';
import { day, departmentName, text } from '@/lib/org-rules';
import type { Row } from '@/lib/project-records';
import { svcRecords, workPolicy } from '@/lib/services-server';
import { list, SEATED, sessionEnd, trainersOf } from '@/lib/training-rules';
import { workspaceRecords } from '@/lib/workspace-records';
import { calendarStage, clashIds, clock, freeMinutes, hourAfter, isClash, TEAM_AWAY, teamAway, weekStart, type CalendarItem } from '@/lib/workspace-rules';
import type { Me } from '@/lib/workspace-server';

/*
 * My Calendar: one person's meetings, training, site checks, trips and leave,
 * read from the register that owns them, plus the entries they wrote here.
 * A colleague's leave gives the name and the days. The kind and the reason stay in HR.
 */

export interface CalendarRow extends CalendarItem {
  place: string; people: string; notes: string; url: string; own: boolean;
  /** The meeting has no end time, so one hour is assumed. */
  assumed?: boolean;
  status: string; clashes: string[];
}
const HOUR = 60;
const gone = (row: Row) => [row.isDeleted, row.softDeleted, row.archived].some(value => /^(1|true)$/i.test(String(value ?? '')));
const cancelled = (value: unknown) => /cancel|reject|withdraw/i.test(text(value));
const names = (value: unknown): string[] => (Array.isArray(value) ? value.map(text) : text(value).replace(/[[\]"]/g, '').split(/[,;\n]/)).map(name => name.trim()).filter(Boolean);

const inMeeting = (row: Row) => [...new Set([text(row.organizer), ...names(row.participants), ...names(row.attendees)])].filter(Boolean);
const liveMeetings = (db: SqlJsDatabase) => tableRows(db, 'admin_meetings').filter(row => !gone(row) && day(row.date) && !cancelled(row.status));
/** Without an end time, or with one before the start, a meeting counts as one hour. */
const hoursOf = (row: Row) => { const start = clock(text(row.time)), typed = clock(text(row.endTime)), end = start && typed > start ? typed : hourAfter(start); return { start, end, assumed: !!start && end !== typed }; };
/** Meetings the person leads or is invited to. The list of people is in the record, not in a column. */
export const meetingsOf = (db: SqlJsDatabase, me: Me): Row[] => liveMeetings(db).filter(row => inMeeting(row).some(name => isPerson(me, name)));

const HELD = /completed|minutes pending|submitted|closed/i;
/** The meetings of the whole centre in the next seven days, and what is left to do after the others. For the General Manager's Home. */
export function centreMeetings(db: SqlJsDatabase, me: Pick<Me, 'username' | 'name'>, today: string): Meetings {
  const all = liveMeetings(db), from = addDaysISO(today, -30), to = addDaysISO(today, 6);
  return {
    list: all.filter(row => day(row.date) >= today && day(row.date) <= to).map(row => {
      const people = inMeeting(row);
      return { id: text(row.id), title: text(row.title) || 'Meeting', date: day(row.date), ...hoursOf(row), place: text(row.location), people, agenda: text(row.agenda).slice(0, 200),
        mine: people.some(name => isPerson(me, name)), held: HELD.test(text(row.status)), go: openAt('/administration/meetings', row.id) };
    }),
    // The same rule as the late actions on the Meetings page.
    lateActions: tableRows(db, 'admin_action_items').filter(row => !gone(row) && !/completed|cancel/i.test(text(row.status)) && !!day(row.dueDate) && day(row.dueDate) < today).length,
    noMinutes: all.filter(row => day(row.date) < today && day(row.date) >= from && !text(row.minutes) && !/submitted|closed/i.test(text(row.status))).length,
  };
}

type Base = Omit<CalendarRow, 'status' | 'clashes'>;
const item = (row: Partial<Base> & Pick<Base, 'id' | 'kind' | 'title' | 'from'>): Base => ({ start: '', end: '', place: '', people: '', notes: '', url: '', own: false, ...row, to: row.to || row.from });

/** `empId` is the person's own employee record, or empty when the account has none. */
export function calendarItems(db: SqlJsDatabase, me: Me, empId: string): Base[] {
  const items: Base[] = [];
  for (const m of meetingsOf(db, me)) {
    const { start, end, assumed } = hoursOf(m);
    const people = inMeeting(m).filter(name => !isPerson(me, name));
    items.push(item({ id: `meeting:${m.id}`, kind: 'Meeting', title: text(m.title) || 'Meeting', from: day(m.date), start, end, assumed, place: text(m.location), people: people.join(', '), notes: text(m.agenda), url: '/administration/meetings' }));
  }

  if (empId) {
    const teaches = new Set(tableRows(db, 'training_trainers').filter(row => !gone(row) && same(row.empId, empId)).map(row => text(row.id)));
    const seats = new Set(tableRows(db, 'training_enrollments').filter(row => same(row.studentId, empId) && SEATED.includes(text(row.status))).map(row => text(row.batchId)));
    for (const s of tableRows(db, 'training_batches')) {
      const trainer = trainersOf(s).some(id => teaches.has(id));
      if (gone(s) || cancelled(s.status) || !day(s.startDate) || !(trainer || seats.has(text(s.id)))) continue;
      items.push(item({ id: `training:${s.id}`, kind: 'Training', title: text(s.courseName) || text(s.name), from: day(s.startDate), to: sessionEnd(s), place: text(s.venue), people: trainer ? '' : text(s.trainerName), notes: trainer ? 'You are the trainer.' : '', url: trainer ? '/training/sessions' : '/my-training' }));
    }
    for (const [i, leave] of approvedLeave(db, { id: empId }, '0000', '9999').entries()) items.push(item({ id: `leave:${leave.from}:${i}`, kind: 'Leave', title: 'My leave', from: leave.from, to: leave.to, leave: true, url: '/hr/self-service' }));
  }

  for (const i of svcRecords(db, 'inspection')) {
    if (gone(i) || cancelled(i.status) || !day(i.date) || !isPerson(me, i.inspector)) continue;
    items.push(item({ id: `inspection:${i.id}`, kind: 'Site visit', title: text(i.holder) || text(i.checklist) || text(i.id), from: day(i.date), place: text(i.site), notes: text(i.checklist), url: '/services/inspections' }));
  }

  // A team member is the employee record, or a card for somebody from outside.
  const crew = new Map([...tableRows(db, 'exploration_team'), ...queryAll(db, 'employees')].filter(row => row.name).map(row => [text(row.id), text(row.name)]));
  for (const m of tableRows(db, 'exploration_missions')) {
    if (gone(m) || cancelled(m.status) || !day(m.startDate)) continue;
    const ids = [text(m.leaderId), ...listOf(m.memberIds)].filter(Boolean);
    const team = [text(m.teamLead), ...names(m.teamMembers), ...ids.map(id => crew.get(id) || '')].filter(Boolean);
    if (!team.some(name => isPerson(me, name)) && !ids.includes(empId)) continue;
    items.push(item({ id: `trip:${m.id}`, kind: 'Field trip', title: text(m.title), from: day(m.startDate), to: day(m.endDate) || day(m.startDate), place: text(m.targetArea), people: [...new Set(team)].filter(name => !isPerson(me, name)).join(', '), url: '/exploration/missions' }));
  }

  for (const e of workspaceRecords(db, me.username, 'entry')) {
    items.push(item({ id: text(e.id), kind: text(e.kind), title: text(e.title), from: day(e.from), to: day(e.to), start: text(e.start), end: text(e.end), place: text(e.place), people: text(e.people), notes: text(e.notes), own: true }));
  }
  return items.map(row => row.to < row.from ? { ...row, to: row.from } : row);
}

/** Colleagues of the same department on approved leave. */
function awayOf(db: SqlJsDatabase, me: Me, empId: string, from: string, to: string) {
  const people = queryAll(db, 'employees').filter(row => !gone(row) && !/^(inactive|resigned|terminated|left)$/i.test(text(row.status)));
  const dept = departmentName(text(people.find(row => same(row.id, empId))?.dept) || me.dept);
  if (!dept) return [];
  return teamAway(people.filter(row => departmentName(row.dept) === dept && !isPerson(me, row.name))
    .flatMap(row => approvedLeave(db, row, from, to).map(leave => ({ username: text(row.id), name: text(row.name), ...leave, status: 'Approved' }))), empId, from, to);
}

const wholeDay = (row: Base) => !!row.leave || ['Training', 'Field trip'].includes(row.kind) || (row.own && !row.start && row.kind !== 'Reminder');

export async function calendarOf(db: SqlJsDatabase, me: Me): Promise<Row> {
  const today = dubaiToday();
  const empId = (await profileReach(db, me)).own[0] || '';
  // The month before, for the month view, and a year ahead.
  const [from, to] = [addDaysISO(`${today.slice(0, 7)}-01`, -31), addDaysISO(today, 366)];
  const mine = calendarItems(db, me, empId).filter(row => row.to >= from && row.from <= to);
  const clashes = clashIds(mine);
  const away = awayOf(db, me, empId, from, to);
  const monday = weekStart(today);
  const sunday = addDaysISO(monday, 6);
  const policy = workPolicy(db);
  const left = Array.from({ length: 7 }, (_, i) => addDaysISO(monday, i)).filter(date => date >= today && isWorkingDay(date, policy)).map(date => ({ date, start: policy.workStart, end: policy.workEnd }));
  const rows: CalendarRow[] = [
    ...mine.map(row => ({ ...row, status: calendarStage(row, clashes, today), clashes: clashes.has(row.id) ? mine.filter(other => isClash(row, other)).map(other => other.title) : [] })),
    ...away.map((row, i) => { const base = item({ id: `away:${i}:${row.from}`, kind: TEAM_AWAY, title: row.name, from: row.from, to: row.to }); return { ...base, status: calendarStage(base, new Set(), today), clashes: [] }; }),
  ];
  return {
    today, week: { from: monday, to: sunday }, linked: !!empId,
    items: rows.sort((a, b) => Number(a.status === 'Past') - Number(b.status === 'Past') || (a.status === 'Past' ? b.from.localeCompare(a.from) : a.from.localeCompare(b.from)) || a.start.localeCompare(b.start) || a.title.localeCompare(b.title)) as unknown as Row[],
    freeHours: Math.round(freeMinutes(left, mine, wholeDay) / HOUR * 10) / 10, workHours: Math.round(freeMinutes(left, [], wholeDay) / HOUR * 10) / 10,
  };
}
