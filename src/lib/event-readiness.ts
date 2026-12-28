import { bookingFrom, bookingOpen, bookingStage, bookingTo, eventStage, lastDay, permitStage, riskScore, riskStage, type EventMoney, type Rec } from '@/lib/events-rules';

/*
 * How ready an event is for its day: six parts, each finished or not. The box
 * in the drawer of All Events and the bell's "Event N% ready" both ask here,
 * so they always say the same number.
 */

export interface ReadinessParts {
  tasks: Rec[]; milestones: Rec[]; permits: Rec[]; risks: Rec[]; bookings: Rec[]; weather: Rec[];
  money?: Pick<EventMoney, 'budget' | 'allocated' | 'released'>;
}
export type PartId = 'approval' | 'budget' | 'venue' | 'permits' | 'safety' | 'team';
export interface ReadyPart {
  id: PartId; done: boolean;
  /** Why it is open, or how it was finished; the screen has the words. */
  state: string;
  /** How many things are open in it. */
  count: number;
  /** Who has them, as stored (a username or a name), and what they are. */
  who: string[]; items: string[];
}

const word = (value: unknown) => String(value ?? '').trim();
const day = (value: unknown) => word(value).slice(0, 10);
const FINISHED = /complet|done|closed|cancel/i;
const names = (rows: Rec[], key: string) => [...new Set(rows.map(row => word(row[key])).filter(Boolean))];

export function eventReadiness(event: Rec, all: ReadinessParts): { share: number; open: number; parts: ReadyPart[] } {
  const mine = (rows: Rec[]) => rows.filter(row => row.eventId === event.id && !Number(row.softDeleted || 0));
  const end = lastDay(event);
  const part = (id: PartId, done: boolean, state: string, count = 0, who: string[] = [], items: string[] = []): ReadyPart => ({ id, done, state, count, who, items });

  const approved = word(event.approvalStatus) === 'Approved';
  const money = all.money;
  const noMoney = !!money && !money.allocated && !money.budget;

  const bookings = mine(all.bookings).filter(bookingOpen);
  const booked = bookings.some(row => bookingStage(row, bookingFrom(row)) === 'Booked' && (!day(event.startDate) || (bookingFrom(row) <= day(event.startDate) && bookingTo(row) >= end)));

  const permits = mine(all.permits).filter(row => !/cancel/i.test(word(row.approvalStatus)));
  const missing = permits.filter(row => permitStage(row) !== 'Approved');

  const weather = mine(all.weather).sort((a, b) => word(b.at).localeCompare(word(a.at)))[0];
  // The same rule as going live: a high risk needs its control written down.
  const risks = mine(all.risks).filter(row => riskScore(row) >= 6 && (riskStage(row) !== 'Controlled' || !word(row.preventiveControls)));
  const go = word(weather?.decision) === 'Go';

  // The report and the thank-you letters come after the event; they do not hold it up.
  const before = (row: Rec) => !FINISHED.test(word(row.status)) && (!end || !day(row.dueDate) || day(row.dueDate) <= end);
  const planned = [...mine(all.tasks), ...mine(all.milestones)];
  const tasks = mine(all.tasks).filter(before), steps = mine(all.milestones).filter(before);
  const lead = word(event.eventManager), waiting = tasks.length + steps.length;

  const parts = [
    part('approval', approved, approved ? 'done' : eventStage(event) === 'In approval' ? 'waiting' : 'not sent'),
    part('budget', noMoney || !!money?.released, noMoney ? 'none' : money?.released ? 'done' : 'not released'),
    part('venue', booked, booked ? 'done' : bookings.length ? 'other days or not confirmed' : 'none'),
    part('permits', !missing.length, !permits.length ? 'none' : missing.length ? 'missing' : 'done', missing.length, names(missing, 'responsibleEmployee'), names(missing, 'permitType')),
    part('safety', go && !risks.length, !weather ? 'no weather check' : !go ? 'no-go' : risks.length ? 'risks' : 'done', risks.length + (go ? 0 : 1), [], names(risks, 'description')),
    part('team', !!lead && !!planned.length && !waiting, !lead ? 'no lead' : !planned.length ? 'no tasks' : waiting ? 'open' : 'done', waiting, names(tasks, 'assignee'), names([...tasks, ...steps], 'title')),
  ];
  const done = parts.filter(item => item.done).length;
  return { share: Math.floor(done / parts.length * 100), open: parts.length - done, parts };
}
