import { L, isDate, type L as Words } from './core';

/*
 * The Meetings card of the General Manager's Home: the meetings of today and the
 * next six days, from Administration's own register. Pure; also used in the browser,
 * where the clock runs on. A meeting without a time is listed, never guessed.
 */
export interface Meeting {
  id: string; title: string; date: string; start: string; end: string;
  /** No end time was entered, so one hour is assumed. */
  assumed: boolean;
  place: string; people: string[]; agenda: string;
  /** The reader leads it or is invited. */
  mine: boolean;
  /** Its minutes are being written or are done: it has been held. */
  held: boolean;
  go: string;
}
export interface Meetings { list: Meeting[]; lateActions: number; noMinutes: number }
export const NO_MEETINGS: Meetings = { list: [], lateActions: 0, noMinutes: 0 };

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const plus = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
/** Day and time in Dubai. */
export const dubaiNow = (at: number) => { const text = new Date(at + 4 * 36e5).toISOString(); return { date: text.slice(0, 10), time: text.slice(11, 16) }; };
const byTime = (a: Meeting, b: Meeting) => a.date.localeCompare(b.date) || (a.start || '99').localeCompare(b.start || '99');

export interface Placed { meeting: Meeting; lane: number; /** Per cent of the drawn hours. */ bar: number; width: number; text: number; room: number }
export interface DayView { hours: { label: string; at: number }[]; now: number | null; placed: Placed[]; lanes: number; untimed: Meeting[]; more: number }

const LANES = 3;
/** The words under a bar need this much of the width; a later meeting in the same lane starts after it. */
const TEXT = 22;
/** One day as a line of hours: working hours, or longer when a meeting is earlier or later. */
export function dayView(list: Meeting[], date: string, at: number): DayView {
  const here = list.filter(m => m.date === date).sort(byTime), timed = here.filter(m => m.start);
  const first = Math.min(8, ...timed.map(m => Math.floor(minutes(m.start) / 60))), last = Math.max(17, ...timed.map(m => Math.ceil(minutes(m.end) / 60)));
  const pos = (min: number) => Math.round(((min - first * 60) / ((last - first) * 60)) * 1000) / 10;
  const free: number[] = [], placed: Placed[] = [];
  let more = 0;
  for (const meeting of timed) {
    const bar = pos(minutes(meeting.start)), text = Math.min(bar, 100 - TEXT), width = Math.max(1.5, pos(minutes(meeting.end)) - bar);
    let lane = free.findIndex(end => end <= text);
    if (lane < 0) lane = free.length;
    if (lane >= LANES) { more++; continue; }
    free[lane] = Math.max(text + TEXT, bar + width);
    placed.push({ meeting, lane, bar, width, text, room: 100 - text });
  }
  // The words may use the space up to the next meeting of their lane.
  for (const one of placed) { const next = placed.find(x => x.lane === one.lane && x.text > one.text); if (next) one.room = next.text - one.text; }
  const today = dubaiNow(at), mark = today.date === date ? pos(minutes(today.time)) : -1, now = mark >= 0 && mark <= 100 ? mark : null;
  const step = last - first > 11 ? 2 : 1, hours: DayView['hours'] = [];
  for (let hour = first + step; hour < last; hour += step) hours.push({ label: `${String(hour).padStart(2, '0')}:00`, at: pos(hour * 60) });
  return { hours, now, placed, lanes: Math.max(1, free.length), untimed: here.filter(m => !m.start), more };
}

/** The meeting that runs now, or else the first one still to come. */
export function nextMeeting(list: Meeting[], at: number): { meeting: Meeting; running: boolean } | null {
  const { date, time } = dubaiNow(at);
  const open = list.filter(m => !m.held && (m.date > date || (m.date === date && (!m.start || m.end > time)))).sort(byTime);
  const running = open.find(m => m.date === date && !!m.start && m.start <= time);
  const meeting = running || open[0];
  return meeting ? { meeting, running: !!running } : null;
}

const DAY_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const weekdayOf = (date: string): Words => { const i = isDate(date) ? new Date(`${date}T12:00:00Z`).getUTCDay() : 0; return L(DAY_EN[i], DAY_AR[i]); };

/** When it starts, in words. */
export function startsIn({ meeting, running }: { meeting: Meeting; running: boolean }, at: number): Words {
  const { date, time } = dubaiNow(at);
  if (running) return L('Running now', 'جارٍ الآن');
  if (meeting.date === plus(date, 1)) return L('Tomorrow', 'غدًا');
  if (meeting.date !== date) return weekdayOf(meeting.date);
  if (!meeting.start) return L('Today', 'اليوم');
  const left = minutes(meeting.start) - minutes(time), hours = Math.floor(left / 60), min = left % 60;
  const en = [hours && `${hours} h`, min && `${min} min`].filter(Boolean).join(' '), ar = [hours && (hours === 1 ? 'ساعة' : hours === 2 ? 'ساعتين' : `${hours} ${hours > 10 ? 'ساعة' : 'ساعات'}`), min && `${min} دقيقة`].filter(Boolean).join(' و');
  return L(`in ${en}`, `بعد ${ar}`);
}

export const weekOf = (list: Meeting[], today: string) => Array.from({ length: 7 }, (_, i) => plus(today, i)).map(date => {
  const here = list.filter(m => m.date === date);
  return { date, mine: here.filter(m => m.mine).length, other: here.filter(m => !m.mine).length };
});
