import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll } from '@/lib/db';
import { isVehicle } from '@/lib/asset-care-rules';
import { itemsOf, requestOpen } from '@/lib/asset-rules';
import { hasRope, missionLive, needsAid, peopleOf } from '@/lib/exploration-rules';
import { memberRows } from '@/lib/exploration-server';
import { tableRows } from '@/lib/marketing-server';
import { dutyState } from '@/lib/training-links';
import { day, OPEN_ENROLMENT, shiftDays, text, type Rec } from '@/lib/training-rules';

/*
 * Who does safety work in the next days without a certificate that is good on
 * that day: rangers on a shift, the team of a mission, whoever takes a vehicle.
 * It reads the plans of the other departments and changes nothing.
 */

export const SAFETY_DAYS = 14;
export interface SafetyGap {
  empId: string; name: string; duty: 'First aid' | 'Rope access' | 'Driving'; state: 'Ended' | 'Missing' | 'Ends before'; until: string;
  work: 'shift' | 'mission' | 'vehicle'; date: string;
  /** The course that gives this certificate, or ''. */
  courseId: string;
  /** Where the person already stands on that course, or ''. */
  booked: string;
}

export function safetyGaps(db: SqlJsDatabase, today: string): SafetyGap[] {
  const until = shiftDays(today, SAFETY_DAYS);
  const live = (table: string) => tableRows(db, table).filter(row => !Number(row.softDeleted || 0));
  const near = (from: unknown, to: unknown = from) => !!day(from) && day(from) <= until && (day(to) || day(from)) >= today;
  const courses = live('training_courses').filter(row => row.status === 'Published');
  const enrolments = tableRows(db, 'training_enrollments').filter(row => OPEN_ENROLMENT.includes(text(row.status)));
  const staff = new Map(queryAll(db, 'employees').map(row => [text(row.id), row]));
  const found = new Map<string, SafetyGap>();
  /** `last` is the last day the certificate must hold; `ends` is the day it does. */
  const look = (empId: string, duty: SafetyGap['duty'], work: SafetyGap['work'], from: string, last: string, ends: string, has: boolean) => {
    const person = staff.get(empId);
    if (!person || (has && (!ends || ends >= last))) return;
    const key = `${empId}:${duty}`, before = found.get(key), date = from < today ? today : from;
    if (before && before.date <= date) return;
    const course = courses.find(row => row.duty === duty);
    found.set(key, {
      empId, name: text(person.name), duty, state: !has ? 'Missing' : ends < today ? 'Ended' : 'Ends before', until: has ? ends : '', work, date,
      courseId: text(course?.id), booked: text(enrolments.find(row => row.studentId === empId && row.courseId === course?.id)?.status),
    });
  };

  const cards = tableRows(db, 'destination_rangers');
  for (const shift of live('destination_assignments')) {
    if (!['Planned', 'Checked in', 'On patrol'].includes(text(shift.status)) || !near(shift.scheduledDate)) continue;
    const empId = text(shift.rangerId), date = day(shift.scheduledDate), aid = dutyState(db, empId, 'First aid', date);
    // As on the Rangers page: the date typed on the card counts only until Training has a certificate.
    const typed = day(cards.find(card => card.empId === empId)?.certificationExpiry);
    look(empId, 'First aid', 'shift', date, date, aid.state === 'none' ? typed : aid.until, aid.state !== 'none' || !!typed);
  }

  const missions = live('exploration_missions').filter(row => missionLive(row) && near(row.startDate, row.endDate));
  const team = new Map(missions.length ? memberRows(db, today).map((row): [string, Rec] => [text(row.id), row]) : []);
  for (const mission of missions) for (const id of peopleOf(mission)) {
    const member = team.get(id);
    if (!member) continue;
    const [from, last] = [day(mission.startDate), day(mission.endDate) || day(mission.startDate)];
    const aid = !!text(member.firstAid) && member.firstAid !== 'None';
    if (aid || needsAid(member)) look(id, 'First aid', 'mission', from, last, day(member.aidUntil), aid);
    if (hasRope(member)) look(id, 'Rope access', 'mission', from, last, day(member.ropeUntil), true);
  }

  // Without a driving course nobody can have its certificate; the licence itself is checked by Assets.
  if (courses.some(row => row.duty === 'Driving')) {
    const vehicles = new Set(live('assets').filter(isVehicle).map(row => text(row.id)));
    for (const request of tableRows(db, 'asset_requests')) {
      if (!requestOpen(request) || !near(request.requiredDate, request.returnDate) || !itemsOf(request).some(item => !item.returnedAt && vehicles.has(text(item.assetId)))) continue;
      const empId = text(request.empId), from = day(request.requiredDate), last = day(request.returnDate) || from, drive = dutyState(db, empId, 'Driving', last);
      look(empId, 'Driving', 'vehicle', from, last, drive.until, drive.state !== 'none');
    }
  }
  return [...found.values()].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name) || a.duty.localeCompare(b.duty));
}
