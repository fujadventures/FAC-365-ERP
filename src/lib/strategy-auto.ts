import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll } from '@/lib/db';
import { destRecords } from '@/lib/destination-server';
import { eventRecords } from '@/lib/events-server';
import { expRecords } from '@/lib/exploration-server';
import { records, tableRows } from '@/lib/marketing-server';
import { AUTO_SOURCES, day, dubaiDate, frequencyOf, num, periodOf, periodsBetween, text, type Point, type Rec } from '@/lib/strategy-rules';
import { trainingRecords } from '@/lib/training-server';
import { hoursOf, learnedOn } from '@/lib/training-rules';

/*
 * The figures other departments already record. A KPI with one of these sources
 * is never typed: it is worked out from the same rows those pages show.
 */

type Fact = { date: string; value: number };
const alive = (row: Rec) => !Number(row.softDeleted || 0) && !/cancel/i.test(text(row.status));
/** A stored moment counts on its day in Dubai; a plain day stays itself. */
const on = (value: unknown) => text(value).length > 10 ? dubaiDate(value) : day(value);

/** Gate counts where a site has them that day, otherwise the people who booked. The two are never added together. */
function visitors(db: SqlJsDatabase): Fact[] {
  const counts = destRecords(db, 'count');
  const counted = new Set(counts.map(row => `${text(row.destId)}|${day(row.date)}`));
  return [
    ...counts.map(row => ({ date: day(row.date), value: num(row.in) })),
    ...destRecords(db, 'entry').filter(row => alive(row) && !counted.has(`${text(row.destId)}|${day(row.date)}`)).map(row => ({ date: day(row.date), value: num(row.people) })),
  ];
}
const SERIOUS = /serious|major|high|critical|severe/i;
const seriousIncidents = (db: SqlJsDatabase): Fact[] => [
  ...expRecords(db, 'incident').map(row => [row, row.at]), ...tableRows(db, 'incidents').map(row => [row, row.dateTime]),
  ...tableRows(db, 'event_incidents').map(row => [row, row.reportedDate]), ...trainingRecords(db, 'injury').map(row => [row, row.at || row.day || row.date || row.createdAt]),
].filter(([row]) => alive(row as Rec) && SERIOUS.test(text((row as Rec).severity || (row as Rec).level))).map(([, at]) => ({ date: on(at), value: 1 }));
const satisfaction = (db: SqlJsDatabase): Fact[] => [
  ...queryAll(db, 'survey_responses').map(row => [row.rating, row.submittedAt || row.date]), ...tableRows(db, 'event_feedback').map(row => [row.rating, row.createdDate]), ...destRecords(db, 'rating').map(row => [row.rating, row.date]),
].filter(([mark]) => num(mark) >= 1 && num(mark) <= 5).map(([mark, at]) => ({ date: on(at), value: num(mark) }));
function trainingHours(db: SqlJsDatabase): Fact[] {
  const staff = new Set(queryAll(db, 'employees').filter(row => /^active$/i.test(text(row.status) || 'active')).map(row => text(row.id)));
  if (!staff.size) return [];
  const sessions = tableRows(db, 'training_batches');
  const source = { courses: tableRows(db, 'training_courses'), sessions, attendance: tableRows(db, 'training_attendance'), results: tableRows(db, 'training_assessment_results') };
  return tableRows(db, 'training_enrollments').filter(row => staff.has(text(row.studentId))).map(row => ({ date: learnedOn(row, sessions), value: hoursOf(row, source) / staff.size }));
}
const bookings = (db: SqlJsDatabase, value: (row: Rec) => number): Fact[] => records(db, 'booking').filter(alive).map(row => ({ date: day(row.date), value: value(row) }));

const FACTS: Record<string, (db: SqlJsDatabase) => Fact[]> = {
  visitors, 'serious-incidents': seriousIncidents, satisfaction, 'training-hours': trainingHours,
  bookings: db => bookings(db, row => num(row.count) || 1), 'booking-value': db => bookings(db, row => num(row.value)),
  'event-attendance': db => tableRows(db, 'event_attendees').filter(row => row.checkInTime).map(row => ({ date: on(row.checkInTime), value: num(row.people) || 1 })),
};

/** One figure per period of this year and last year. A register nobody has used gives nothing, but no serious incident is a real zero. */
export function factsToPoints(facts: Fact[], source: { measure: string; higher: boolean }, frequency: string, today: string): Point[] {
  const from = `${Number(today.slice(0, 4)) - 1}-01-01`;
  const seen = facts.filter(fact => fact.date >= from && fact.date <= today);
  const start = source.higher ? seen.map(fact => fact.date).sort()[0] : `${today.slice(0, 4)}-01-01`;
  if (!start) return [];
  const byPeriod = new Map<string, number[]>();
  for (const fact of seen) { const period = periodOf(fact.date, frequency); byPeriod.set(period, [...(byPeriod.get(period) || []), fact.value]); }
  return periodsBetween(periodOf(start, frequency), periodOf(today, frequency), frequency).flatMap((period): Point[] => {
    const values = byPeriod.get(period) || [];
    const total = values.reduce((sum, value) => sum + value, 0);
    if (source.measure === 'average') return values.length ? [{ period, value: Math.round(total / values.length * 100) / 100 }] : [];
    return [{ period, value: Math.round(total * 100) / 100 }];
  });
}

/** The figures of every automatic KPI, by KPI. */
export function autoPoints(db: SqlJsDatabase, kpis: Rec[], today: string): Record<string, Point[]> {
  const read = new Map<string, Fact[]>();
  const all: Record<string, Point[]> = {};
  for (const kpi of kpis) {
    const source = AUTO_SOURCES.find(item => item.id === kpi.autoSource);
    if (!source) continue;
    if (!read.has(source.id)) read.set(source.id, FACTS[source.id](db));
    all[text(kpi.id)] = factsToPoints(read.get(source.id)!, source, frequencyOf(kpi), today);
  }
  return all;
}
