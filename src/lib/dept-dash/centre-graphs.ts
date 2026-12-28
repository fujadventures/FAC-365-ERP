import { shiftActive, siteStage } from '@/lib/destination-rules';
import { DISTRESS, lateBy, nextDue, teamStage } from '@/lib/exploration-rules';
import { leadStage } from '@/lib/marketing-rules';
import { typeOf } from '@/lib/services-rules';
import { SEATED } from '@/lib/training-rules';
import type { DestinationRows } from './tv';
import { L, countBy, day, daysBetween, is, isDate, lastMonths, num, pct, str, type DeptData, type L as Words, type Row } from './core';
import { DEPT_NAMES } from './names';

/*
 * The graphs of the General Manager's Home. Pure. Each department has the form
 * that fits its work. A graph is made from records only: without them it is
 * `none` and says what to enter, so an empty graph never looks like a zero.
 */
export type Tone = 'red' | 'amb' | 'main' | 'soft';
export interface Part { label: Words; value: number }
export interface Missing { kind: 'none'; add: Words; go: string }
/** Running totals of a day; `before` is the same weekday a week ago. The last hour of `now` is this hour. */
export interface DayLine { kind: 'day'; now: number[]; before: number[] | null; from: string; to: string; names: [Words, Words] }
export interface GanttRow { key: string; name: string; left: number; width: number; done: number; late: boolean; go: string }
export interface Gantt { kind: 'gantt'; rows: GanttRow[]; today: number; ends: [Words, Words] }
export type Graph = Missing | DayLine | Gantt
  | { kind: 'steps'; title: Words; steps: { name: Words; state: 'done' | 'late' | 'todo' }[] }
  | { kind: 'trips'; rows: { key: string; name: string; at: number; note: Words; late: boolean }[] }
  | { kind: 'funnel'; rows: Part[] }
  | { kind: 'gauge'; pct: number; tick: number; note: Words; tone: Tone }
  | { kind: 'ring'; pct: number; note: Words; tone: Tone }
  | { kind: 'people'; all: number; on: number; each: number; note: Words }
  | { kind: 'squares'; all: number; on: number; bad: number; note: Words }
  | { kind: 'dots'; rows: Part[]; note: Words }
  | { kind: 'trend'; days: Words[]; values: number[]; ends: [Words, Words]; note: Words }
  | { kind: 'split'; parts: Part[]; note: Words };

export interface DayCount { date: string; label: Words; value: number | null; before: number | null }
export interface CentreCharts {
  /** The last 15 days; null on a day nobody counted. */
  visitors: { days: DayCount[]; hours: { label: string; value: number }[] } | Missing;
  bySite: Part[] | Missing;
  /** Seven days from Monday, six blocks of hours, each 0 to 1 of the busiest. */
  heat: { rows: { label: Words; cells: number[] }[]; hours: string[] } | Missing;
  cash: { label: Words; in: number; out: number }[] | Missing;
  budgets: { rows: { id: string; label: Words; pct: number; tone: Tone; go: string }[]; passed: number } | Missing;
  projects: Gantt | Missing;
  incidents: { label: Words; high: number; other: number }[] | Missing;
}
/** The small graph in each card of the centre figures, by the key of the figure. */
export interface KpiGraphs {
  visitors?: number[]; sites?: { all: number; open: number }; duty?: { on: number; planned: number };
  incidents?: number[]; events?: { count: number; bad: boolean }[]; budget?: { pct: number; tick: number }; cash?: number[];
}

/** Rows only the graphs need; the figures have their own. */
export interface GraphRows {
  milestones: Row[]; leads: Row[]; checks: Row[]; sessions: Row[]; seats: Row[]; licences: Row[]; projects: Row[]; tickets: Row[]; letters: Row[];
  /** Money in and out of the bank and cash ledgers, one row an entry. */
  moves: { date: string; in: number; out: number }[]; opening: number;
}
export const NO_ROWS: GraphRows = { milestones: [], leads: [], checks: [], sessions: [], seats: [], licences: [], projects: [], tickets: [], letters: [], moves: [], opening: 0 };
export interface OneIncident { from: string; to: string; open: boolean; high: boolean }
export interface GraphSource {
  today: string; now: number; depts: Record<string, DeptData | null>; destination: DestinationRows; teams: Row[]; events: Row[]; permits: Row[];
  budget: { approved: number; spent: number }; hasBank: boolean; incidents: OneIncident[]; rows: GraphRows;
}

const MONTH_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const WEEK_EN = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const WEEK_AR = ['الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'];
const dm = (date: string): Words => { const m = Number(date.slice(5, 7)) - 1, d = Number(date.slice(8)); return L(`${d} ${MONTH_EN[m]}`, `\u2068${d} ${MONTH_AR[m]}\u2069`); };
const move = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
const weekday = (date: string) => (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
/** Day and hour in Dubai. */
const local = (value: unknown) => { const at = Date.parse(str(value)); if (!Number.isFinite(at)) return null; const text = new Date(at + 4 * 36e5).toISOString(); return { day: text.slice(0, 10), hour: Number(text.slice(11, 13)) }; };
const dayOf = (value: unknown) => (/T/.test(str(value)) ? local(value)?.day || '' : day(value));
const hh = (hour: number) => `${String(hour).padStart(2, '0')}:00`;
const none = (en: string, ar: string, go: string): Missing => ({ kind: 'none', add: L(en, ar), go });
export const missing = (x: unknown): x is Missing => !!x && !Array.isArray(x) && (x as Missing).kind === 'none';
const words = (value: unknown): Words => L(str(value), str(value));
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const until = (rows: Row[], date: string) => rows.filter(row => row.date === date).reduce((sum, row) => sum + num(row.in), 0);

/** Counts entered on their own day, so the hour is known. */
const timed = (counts: Row[]) => counts.flatMap(count => { const at = local(count.at); return at && at.day === count.date ? [{ date: at.day, hour: at.hour, came: num(count.in) }] : []; });

export function dayLine(counts: Row[], today: string, now: number): DayLine | Missing {
  const rows = timed(counts), last = move(today, -7);
  const mine = rows.filter(row => row.date === today), before = rows.filter(row => row.date === last);
  if (!mine.length) return none('Enter the visitors of each site during the day.', 'أدخل عدد زوار كل موقع خلال اليوم.', '/destination/sites');
  const hour = new Date(now + 4 * 36e5).getUTCHours();
  const all = [...mine, ...before].map(row => row.hour), from = Math.min(8, ...all), to = Math.max(18, hour + 1, ...all.map(h => h + 1));
  const sums = (list: typeof rows, end: number) => range(end - from + 1).map(i => list.filter(row => row.hour < from + i).reduce((sum, row) => sum + row.came, 0));
  const line = sums(mine, Math.min(to, hour + 1));
  return { kind: 'day', now: line, before: before.length ? sums(before, to) : null, from: hh(from), to: hh(to), names: [L('Today', 'اليوم'), L(`Last ${WEEK_EN[weekday(today)]}`, `${WEEK_AR[weekday(today)]} الماضي`)] };
}

const DONE = /^(completed?|done|closed)$/i;
const GRANTED = /approved|granted|issued/i;
function eventSteps(src: GraphSource): Graph {
  const { today } = src;
  const next = src.events.filter(e => isDate(day(e.startDate)) && (day(e.endDate) || day(e.startDate)) >= today).sort((a, b) => day(a.startDate).localeCompare(day(b.startDate)))[0];
  if (!next) return none('Add the next event with its milestones.', 'أضف الفعالية القادمة مع مراحلها.', '/events/all');
  const miles = src.rows.milestones.filter(m => m.eventId === next.id && !is(m.status, /cancel/i)).sort((a, b) => (day(a.dueDate) || '9999').localeCompare(day(b.dueDate) || '9999'));
  const papers = src.permits.filter(p => p.eventId === next.id && !is(p.approvalStatus, /cancel/i));
  if (!miles.length && !papers.length) return none(`Add milestones or permits to ${str(next.title)}.`, `أضف مراحل أو تصاريح إلى ${str(next.title)}.`, '/events/all');
  const near = daysBetween(today, day(next.startDate)) <= 7;
  const steps = [
    ...miles.map(m => ({ name: words(m.title), state: is(m.status, DONE) ? 'done' as const : isDate(day(m.dueDate)) && day(m.dueDate) < today ? 'late' as const : 'todo' as const })),
    ...papers.map(p => ({ name: L(`${str(p.permitType) || 'Event'} permit`, `تصريح ${str(p.permitType)}`.trim()), state: GRANTED.test(str(p.approvalStatus)) ? 'done' as const : near ? 'late' as const : 'todo' as const })),
  ];
  return { kind: 'steps', title: words(next.title), steps };
}

function trips(src: GraphSource): Graph {
  const out = src.teams.filter(t => t.status === 'Out').sort((a, b) => nextDue(a) - nextDue(b));
  if (!out.length) return none('No team is out now. A team shows here when it leaves.', 'لا فريق في الميدان الآن. يظهر الفريق هنا عند خروجه.', '/exploration/tracking');
  return { kind: 'trips', rows: out.slice(0, 3).map(t => {
    const stage = teamStage(t, src.now), late = lateBy(t, src.now), start = Date.parse(str(t.lastAt) || str(t.startedAt)), due = nextDue(t);
    const at = new Date(due + 4 * 36e5).toISOString().slice(11, 16);
    return { key: str(t.id), name: str(t.missionName || t.name), at: Math.round(Math.min(100, Math.max(0, pct(src.now - start, due - start)))), late: late > 0 || DISTRESS.includes(stage),
      note: DISTRESS.includes(stage) ? L(stage, stage === 'SOS' ? 'استغاثة' : 'يحتاج مساعدة') : late > 0 ? L(`${late} min late`, `متأخر ${late} دقيقة`) : L(`Check-in ${at}`, `التسجيل ${at}`) };
  }) };
}

function funnel(src: GraphSource): Graph {
  const year = src.today.slice(0, 4), leads = src.rows.leads.filter(l => day(l.createdAt).startsWith(year)), at = (names: string[]) => leads.filter(l => names.includes(leadStage(l))).length;
  if (!leads.length) return none('Add the people who asked about a visit or a course.', 'أضف من استفسر عن زيارة أو دورة.', '/marketing/leads');
  return { kind: 'funnel', rows: [{ label: L('leads', 'مهتم'), value: leads.length }, { label: L('contacted', 'تم التواصل'), value: at(['Contacted', 'Quote sent', 'Won']) }, { label: L('offers', 'عروض'), value: at(['Quote sent', 'Won']) }, { label: L('won', 'فوز'), value: at(['Won']) }] };
}

function checks(src: GraphSource): Graph {
  const month = src.today.slice(0, 7), rows = src.rows.checks.filter(c => day(c.date).startsWith(month) && !is(c.status, /cancel/i)), done = rows.filter(c => !is(c.status, /^(scheduled|in progress)$/i)).length;
  if (!rows.length) return none('Plan the equipment checks of this month.', 'خطط لفحوص المعدات لهذا الشهر.', '/assets/inspections');
  const [y, m] = month.split('-').map(Number), passed = Math.round(pct(Number(src.today.slice(8)), new Date(Date.UTC(y, m, 0)).getUTCDate())), share = Math.round(pct(done, rows.length));
  return { kind: 'gauge', pct: share, tick: passed, tone: share < passed - 15 ? 'amb' : 'main', note: L(`${done} of ${rows.length} checks of this month are done. The line is today.`, `أُنجز ${done} من ${rows.length} من فحوص الشهر. الخط هو اليوم.`) };
}

const card = (data: DeptData | null | undefined, key: string) => { const value = data?.kpis.find(k => k.key === key)?.value; return value === null || value === undefined ? null : Number(str(value).replace(/,/g, '')); };
const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : Math.round(n).toLocaleString('en-US'));
/** A figure with a letter (8.0M) keeps its order inside Arabic text. */
export const apart = (text: string) => `\u2066${text}\u2069`;
/** A Latin name inside an Arabic line, or an Arabic date beside Latin figures, keeps its own direction. */
export const inLine = (text: string) => (/[A-Za-z]/.test(text) ? `${/[\u0600-\u06FF]/.test(text) ? '\u2067' : '\u2066'}${text}\u2069` : text);
const percent = (part: number, whole: number) => Math.round(pct(part, whole));

function people(src: GraphSource): Graph {
  const all = card(src.depts.hr, 'emp') || 0, on = card(src.depts.hr, 'present');
  if (!all || on === null) return none('No attendance is recorded today yet.', 'لم يُسجل حضور اليوم بعد.', '/hr/attendance');
  const each = Math.max(1, Math.ceil(all / 36));
  return { kind: 'people', all: Math.ceil(all / each), on: Math.min(Math.ceil(all / each), Math.round(on / each)), each, note: each > 1 ? L(`${on} of ${all} came. One figure is ${each} people`, `حضر ${on} من ${all}. كل شكل ${each} أشخاص`) : L(`${on} of ${all} came today`, `حضر ${on} من ${all} اليوم`) };
}

/** Squares on the screen: at most 40, each worth the same. */
const squares = (all: number, on: number, bad: number, note: Words): Graph => { const each = Math.max(1, all / 40); return { kind: 'squares', all: Math.round(all / each), on: Math.round(on / each), bad: Math.round(bad / each), note }; };

function seats(src: GraphSource): Graph {
  const { today } = src, end = (s: Row) => day(s.endDate) || day(s.startDate);
  const session = src.rows.sessions.filter(s => !is(s.status, /cancel|completed/i) && isDate(day(s.startDate)) && end(s) >= today && num(s.capacity) > 0).sort((a, b) => day(a.startDate).localeCompare(day(b.startDate)))[0];
  if (!session) return none('Add the next course with its places.', 'أضف الدورة القادمة مع عدد المقاعد.', '/training/batches');
  const places = num(session.capacity), taken = Math.min(places, src.rows.seats.filter(e => e.batchId === session.id && SEATED.includes(str(e.status))).length);
  const name = str(session.courseName || session.name || session.code);
  return squares(places, taken, 0, L(`${taken} of ${places} places, ${name}`, `${taken} من ${places} مقعد، ${name}`));
}

function licences(src: GraphSource): Graph {
  const year = src.today.slice(0, 4), rows = src.rows.licences.filter(p => day(p.issuedDate).startsWith(year));
  if (!rows.length) return none('No permit was issued this year yet.', 'لم يصدر أي تصريح هذه السنة بعد.', '/services/permits');
  return { kind: 'dots', rows: countBy(rows, p => typeOf(p)).slice(0, 3).map(([name, value]) => ({ label: words(name), value })), note: L(`Issued in ${year}`, `صدرت في ${year}`) };
}

export function gantt(rows: Row[], today: string, max: number): Gantt | Missing {
  const list = rows.filter(p => !num(p.softDeleted) && is(p.status, /active|in progress|ongoing|execution|approved/i) && isDate(day(p.startDate)) && isDate(day(p.endDate)) && day(p.endDate) >= day(p.startDate))
    .sort((a, b) => day(a.endDate).localeCompare(day(b.endDate))).slice(0, max);
  if (!list.length) return none('Add the start and end dates of the active projects.', 'أضف تاريخي البدء والانتهاء للمشاريع النشطة.', '/projects/projects');
  const from = [today, ...list.map(p => day(p.startDate))].sort()[0], to = [today, ...list.map(p => day(p.endDate))].sort().at(-1)!, all = Math.max(1, daysBetween(from, to));
  const x = (date: string) => Math.round(pct(daysBetween(from, date), all) * 10) / 10;
  const now = x(today);
  return { kind: 'gantt', today: now, ends: [dm(from), dm(to)], rows: list.map(p => {
    const left = x(day(p.startDate)), width = Math.max(2, x(day(p.endDate)) - left), done = Math.min(100, Math.max(0, num(p.progress)));
    // Behind when the work done is well short of the time that has passed.
    const time = Math.min(100, Math.max(0, pct(now - left, width)));
    return { key: str(p.id), name: str(p.name || p.code || p.id), left, width, done, late: done < 100 && time - done > 15, go: `/projects/projects?open=${encodeURIComponent(str(p.id))}` };
  }) };
}

function ticketTrend(src: GraphSource): Graph {
  const opened = (t: Row) => dayOf(t.createdDate || t.createdDateFallback), closed = (t: Row) => dayOf(t.resolvedDate || t.closedDate), shut = (t: Row) => is(t.status, /^(resolved|closed|cancel+ed|done|completed?)$/i);
  // A closed ticket without its date would stand open for ever in the past, so it is left out.
  const rows = src.rows.tickets.filter(t => isDate(opened(t)) && (!shut(t) || isDate(closed(t))));
  if (!rows.length) return none('No IT ticket is recorded yet.', 'لا تذاكر تقنية مسجلة بعد.', '/it/tickets');
  const days = range(14).map(i => move(src.today, i - 13));
  const values = days.map(date => rows.filter(t => opened(t) <= date && (!shut(t) || closed(t) > date)).length);
  return { kind: 'trend', days: days.map(dm), values, ends: [dm(days[0]), L('Today', 'اليوم')], note: L('Open tickets, last 14 days', 'التذاكر المفتوحة، آخر 14 يومًا') };
}

function letters(src: GraphSource): Graph {
  const month = src.today.slice(0, 7), rows = src.rows.letters.filter(l => day(l.date).startsWith(month) && !is(l.status, /^(draft|rejected|cancel+ed)$/i));
  if (!rows.length) return none('No letter is recorded this month yet.', 'لا خطابات مسجلة هذا الشهر بعد.', '/administration/outgoing');
  const came = rows.filter(l => l.direction === 'Incoming').length;
  return { kind: 'split', parts: [{ label: L('Sent', 'صادر'), value: rows.length - came }, { label: L('Received', 'وارد'), value: came }], note: L('This month', 'هذا الشهر') };
}

function plan(src: GraphSource): Graph {
  const all = card(src.depts.strategy, 'inits') || 0, on = card(src.depts.strategy, 'on') || 0;
  if (!all) return none('Add the initiatives of the strategy.', 'أضف مبادرات الاستراتيجية.', '/strategy/initiatives');
  return squares(all, on, 0, L(`${on} of ${all} initiatives on track`, `${on} من ${all} مبادرات على المسار`));
}

/** The part of the year that has passed, in percent. */
export const yearPassed = (today: string) => { const year = today.slice(0, 4); return Math.round(pct(daysBetween(`${year}-01-01`, today) + 1, daysBetween(`${year}-01-01`, `${year}-12-31`) + 1)); };
const spendTone = (used: number, passed: number): Tone => (used > 100 ? 'red' : used > passed + 10 ? 'amb' : 'main');

export function deptGraphs(src: GraphSource): Record<string, Graph> {
  const { approved, spent } = src.budget, used = percent(spent, approved);
  return {
    destination: dayLine(src.destination.counts, src.today, src.now), events: eventSteps(src), exploration: trips(src), marketing: funnel(src), assets: checks(src),
    finance: approved > 0 ? { kind: 'ring', pct: used, tone: spendTone(used, yearPassed(src.today)), note: L(`AED ${short(spent)} of ${short(approved)}`, `${apart(short(spent))} من ${apart(short(approved))} درهم`) } : none('Add the approved budget of this year.', 'أضف الميزانية المعتمدة لهذه السنة.', '/finance/budget'),
    hr: people(src), training: seats(src), services: licences(src), projects: gantt(src.rows.projects, src.today, 4), it: ticketTrend(src), administration: letters(src), strategy: plan(src),
  };
}

/** How many incidents were open at the end of a day. */
const openOn = (rows: OneIncident[], date: string, today: string) => rows.filter(i => dayOf(i.from) <= date && (date === today ? i.open : i.open || (!!i.to && i.to > date))).length;

export function kpiGraphs(src: GraphSource): KpiGraphs {
  const { today, destination: d, budget } = src, week = range(7).map(i => move(today, i - 6)), out: KpiGraphs = {};
  const counted = week.filter(date => d.counts.some(c => c.date === date));
  if (counted.length > 1) out.visitors = counted.map(date => until(d.counts, date));
  if (d.sites.length) out.sites = { all: d.sites.length, open: d.sites.filter(site => siteStage(site.id, d.warnings, today) !== 'Closed').length };
  const who = (rows: Row[]) => new Set(rows.map(row => str(row.rangerId))).size;
  const on = who(d.shifts.filter(shiftActive)), planned = who(d.shifts.filter(s => day(s.scheduledDate) === today && !/cancel/i.test(str(s.status))));
  if (planned || on) out.duty = { on, planned: Math.max(planned, on) };
  if (src.incidents.length) out.incidents = week.map(date => openOn(src.incidents, date, today));
  if (src.events.length) out.events = range(7).map(i => { const date = move(today, i), list = src.events.filter(e => day(e.startDate) <= date && (day(e.endDate) || day(e.startDate)) >= date); return { count: list.length, bad: list.some(e => src.permits.some(p => p.eventId === e.id && !GRANTED.test(str(p.approvalStatus)) && !is(p.approvalStatus, /cancel/i))) }; });
  if (budget.approved > 0) out.budget = { pct: percent(budget.spent, budget.approved), tick: yearPassed(today) };
  if (src.hasBank && src.rows.moves.length) out.cash = range(8).map(i => { const date = move(today, (i - 7) * 7); return src.rows.opening + src.rows.moves.filter(m => m.date <= date).reduce((sum, m) => sum + m.in - m.out, 0); });
  return out;
}

const SITES = 4, BLOCKS = [8, 10, 12, 14, 16, 18];
export function centreCharts(src: GraphSource): CentreCharts {
  const { today, destination: d } = src, passed = yearPassed(today);
  const days = range(15).map((i): DayCount => {
    const date = move(today, i - 14), before = move(date, -364), has = (at: string) => d.counts.some(c => c.date === at);
    return { date, label: i === 14 ? L('Today', 'اليوم') : dm(date), value: has(date) ? until(d.counts, date) : null, before: has(before) ? until(d.counts, before) : null };
  });
  const rows = timed(d.counts), now = rows.filter(row => row.date === today), hours = now.map(row => row.hour);
  const add = none('Enter the visitors of each site every day.', 'أدخل عدد زوار كل موقع كل يوم.', '/destination/sites');

  const sites = d.sites.map(site => ({ label: words(site.name), value: until(d.counts.filter(c => c.destId === site.id), today) })).filter(x => x.value > 0).sort((a, b) => b.value - a.value);
  const rest = sites.slice(SITES - 1);
  const bySite = sites.length > SITES ? [...sites.slice(0, SITES - 1), { label: L(`${rest.length} other sites`, `${rest.length} مواقع أخرى`), value: rest.reduce((sum, x) => sum + x.value, 0) }] : sites;

  const month = rows.filter(row => row.date > move(today, -28) && row.date <= today);
  const block = (hour: number) => BLOCKS.reduce((at, start, i) => (hour >= start ? i : at), 0);
  const grid = range(7).map(w => BLOCKS.map((_, i) => month.filter(row => weekday(row.date) === w && block(row.hour) === i).reduce((sum, row) => sum + row.came, 0)));
  const top = Math.max(0, ...grid.flat());

  const months = lastMonths(today, 6), cash = months.map(m => { const list = src.rows.moves.filter(x => x.date.startsWith(m.ym)); return { label: m.label, in: list.reduce((sum, x) => sum + x.in, 0), out: list.reduce((sum, x) => sum + x.out, 0) }; });
  const budgets = Object.entries(src.depts).flatMap(([id, data]) => (data?.budget && data.budget.approved > 0 ? [{ id, label: DEPT_NAMES[id].title, pct: percent(data.budget.spent, data.budget.approved), go: data.budget.go }] : []))
    .map(x => ({ ...x, tone: spendTone(x.pct, passed) })).sort((a, b) => b.pct - a.pct).slice(0, 7);
  const incidents = months.map(m => { const list = src.incidents.filter(i => dayOf(i.from).startsWith(m.ym)), high = list.filter(i => i.high).length; return { label: m.label, high, other: list.length - high }; });

  return {
    visitors: days.some(x => x.value !== null) ? { days, hours: hours.length ? range(Math.max(...hours) - Math.min(...hours) + 1).map(i => { const hour = Math.min(...hours) + i; return { label: hh(hour), value: now.filter(row => row.hour === hour).reduce((sum, row) => sum + row.came, 0) }; }) : [] } : add,
    bySite: bySite.length ? bySite : none('Enter today’s visitors of each site.', 'أدخل زوار اليوم لكل موقع.', '/destination/sites'),
    heat: top > 0 ? { hours: BLOCKS.map(hh), rows: grid.map((cells, i) => ({ label: L(WEEK_EN[i].slice(0, 3), WEEK_AR[i]), cells: cells.map(n => n / top) })) } : none('Enter visitors several times a day; the hour is kept.', 'أدخل عدد الزوار عدة مرات في اليوم؛ يُحفظ الوقت.', '/destination/sites'),
    cash: cash.some(m => m.in || m.out) ? cash : none('Post the receipts and payments of the bank in Finance.', 'رحّل مقبوضات ومدفوعات البنك في المالية.', '/finance'),
    budgets: budgets.length ? { rows: budgets, passed } : none('Approve the budget of each department.', 'اعتمد ميزانية كل وحدة.', '/finance/budget'),
    projects: gantt(src.rows.projects, today, 6),
    incidents: incidents.some(m => m.high || m.other) ? incidents : none('No incident in the last 6 months.', 'لا حوادث في آخر 6 أشهر.', '/destination/incidents'),
  };
}
