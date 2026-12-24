/*
 * The rules of the Strategy pages, shared by the server, the jobs and the
 * screens. Nothing here reads the database or the clock; callers pass both in.
 */

import { day, dubaiDate, gap, num, shiftDays, text, type Rec } from '@/lib/exploration-rules';
import { STRATEGY_PILLARS } from '@/lib/strategy-kpi-rules';

export { day, dubaiDate, gap, linesOf, listOf, num, reportDue, SCHEDULES, shiftDays, shiftMonths, text, type Rec } from '@/lib/exploration-rules';

/* ── Who signs ─────────────────────────────────────────────────────────── */

export const STRATEGY = 'Strategy review';
export const FINANCE = 'Finance';
export const GM = 'General Manager';
export const OWNER = 'Owner check';
export const WAITING = 'Waiting approval';
/** Until its first approval a record may be changed freely and deleted. */
export const OPEN = ['Draft', 'Returned', 'Rejected'];
/** Running initiatives count towards their goal. */
export const RUNNING = ['Approved', 'In progress'];

/* ── Goals ─────────────────────────────────────────────────────────────── */

export const LEVELS = ['Strategic', 'Department', 'Individual'];
export const GOAL_PREFIX: Record<string, string> = { Strategic: 'SG-', Department: 'UG-', Individual: 'IG-' };
export const PILLARS: string[] = STRATEGY_PILLARS.map(pillar => pillar.label);
export const pillarIdOf = (label: unknown) => STRATEGY_PILLARS.find(pillar => pillar.label === label)?.id || '';
export const GOAL_FLOW = ['Draft', STRATEGY, GM, 'Active', 'Achieved'];
export const goalLive = (goal: Rec | undefined) => goal?.status === 'Active' || goal?.status === 'Achieved';
/** What a goal may serve: the level above it, or a department goal for a person. */
export const canServe = (level: unknown, parent: Rec) => goalLive(parent) && (level === 'Department' ? parent.level === 'Strategic' : level === 'Individual' && ['Strategic', 'Department'].includes(text(parent.level)));
/** Whether a goal reaches the vision through goals that are in force. */
export function goalLinked(goal: Rec, goals: Rec[]): boolean {
  let at: Rec | undefined = goal;
  for (let step = 0; at && step < 5; step++) {
    if (at !== goal && !goalLive(at)) return false;
    if (at.level === 'Strategic') return true;
    const up: string = text(at.parentId);
    at = goals.find(item => item.id === up);
  }
  return false;
}
export const childrenOf = (id: unknown, goals: Rec[]) => goals.filter(goal => goal.parentId === id);

export const clampPct = (value: number) => Math.max(0, Math.min(100, Math.round(value)));
const mean = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
export interface Measures { goals: Rec[]; kpiReached: Map<string, number | null>; kpis: Rec[]; initiatives: { goalId: string; done: number }[] }
/** Progress is never typed: it comes from the goal's KPIs, the goals under it and its initiatives. Null means nothing measures it yet. */
export function goalProgress(goal: Rec, from: Measures, seen: unknown[] = []): number | null {
  if (goal.status === 'Achieved') return 100;
  if (seen.includes(goal.id)) return null;
  const parts = [
    ...from.kpis.filter(kpi => kpi.goalId === goal.id).map(kpi => from.kpiReached.get(text(kpi.id)) ?? null),
    ...childrenOf(goal.id, from.goals).filter(goalLive).map(child => goalProgress(child, from, [...seen, goal.id])),
    ...from.initiatives.filter(item => item.goalId === goal.id).map(item => item.done),
  ].filter((part): part is number => part !== null);
  const value = mean(parts);
  return value === null ? null : clampPct(value);
}
/** How much of the time between two days has passed, 0 to 1. */
export const timeShare = (start: unknown, end: unknown, today: string) => day(start) && day(end) && day(end) > day(start) ? Math.max(0, Math.min(1, gap(day(start), today) / gap(day(start), day(end)))) : 0;
export const NOT_MEASURED = 'Not measured';
/** Progress against time: more than 10 points behind is at risk, more than 25 is behind. */
export function goalStage(goal: Rec, progress: number | null, today: string): string {
  if (goal.status !== 'Active') return text(goal.status) || 'Draft';
  if (progress === null) return NOT_MEASURED;
  const behind = timeShare(goal.startDate, goal.endDate, today) * 100 - progress;
  return progress >= 100 || behind <= 10 ? 'On track' : behind <= 25 ? 'At risk' : 'Behind';
}

/* ── Periods ───────────────────────────────────────────────────────────── */

export const FREQUENCIES = ['Monthly', 'Quarterly', 'Annual'];
const STEP: Record<string, number> = { Monthly: 1, Quarterly: 3, Annual: 12 };
export const frequencyOf = (kpi: Rec) => FREQUENCIES.includes(text(kpi.frequency)) ? text(kpi.frequency) : /year|annual/i.test(text(kpi.frequency)) ? 'Annual' : /month/i.test(text(kpi.frequency)) ? 'Monthly' : 'Quarterly';
const pad = (n: number) => String(n).padStart(2, '0');
/** A period carries the name of its last month: 2026-12 is December, the fourth quarter or the year. */
export function periodOf(date: unknown, frequency: string): string {
  const [year, month] = text(date).split('-').map(Number);
  const step = STEP[frequency] || 1;
  return `${year}-${pad(Math.ceil((month || 12) / step) * step)}`;
}
export function shiftPeriod(period: string, count: number, frequency: string): string {
  const [year, month] = period.split('-').map(Number);
  const at = year * 12 + month - 1 + count * (STEP[frequency] || 1);
  return `${Math.floor(at / 12)}-${pad(at % 12 + 1)}`;
}
export const periodEnd = (period: string) => { const [year, month] = period.split('-').map(Number); return `${period}-${pad(new Date(Date.UTC(year, month, 0)).getUTCDate())}`; };
export const periodStart = (period: string, frequency: string) => { const [year, month] = period.split('-').map(Number); return `${year}-${pad(month - (STEP[frequency] || 1) + 1)}-01`; };
export function periodLabel(period: string, frequency: string): string {
  const [year, month] = period.split('-').map(Number);
  if (frequency === 'Annual') return String(year);
  if (frequency === 'Quarterly') return `Q${Math.ceil(month / 3)} ${year}`;
  return `${new Date(Date.UTC(year, month - 1, 15)).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }).slice(0, 3)} ${year}`;
}
export function periodsBetween(from: string, to: string, frequency: string): string[] {
  const list: string[] = [];
  for (let at = from; at <= to && list.length < 60; at = shiftPeriod(at, 1, frequency)) list.push(at);
  return list;
}
/** The last Monday-to-Friday day of a month. */
export function lastWorkingDay(period: string): string {
  let at = periodEnd(period);
  while ([0, 6].includes(new Date(at).getUTCDay())) at = shiftDays(at, -1);
  return at;
}

/* ── KPIs ──────────────────────────────────────────────────────────────── */

export const KINDS = ['Outcome', 'Output'];
export const UNITS = ['%', 'Number', 'AED', 'Days', 'Score'];
export const AUTOMATIC = 'Automatic from ERP';
export const BY_OWNER = 'Entered by owner';
export const SOURCES = [AUTOMATIC, BY_OWNER];
/** How the periods of a year make one figure. */
export const MEASURES: Record<string, string> = { total: 'Added up over the year', latest: 'The newest reading counts', average: 'Average of the readings' };
export interface AutoSource { id: string; label: string; from: string; formula: string; unit: string; measure: 'total' | 'average'; higher: boolean }
export const AUTO_SOURCES: AutoSource[] = [
  { id: 'visitors', label: 'Visitors', from: 'Destinations gate counts and entries', formula: 'People counted at the gate; booked entries on days without a count', unit: 'Number', measure: 'total', higher: true },
  { id: 'serious-incidents', label: 'Serious incidents', from: 'Exploration, Destinations, Events and Training incidents', formula: 'Count of serious and major incidents', unit: 'Number', measure: 'total', higher: false },
  { id: 'bookings', label: 'Bookings', from: 'Marketing bookings', formula: 'Count of bookings', unit: 'Number', measure: 'total', higher: true },
  { id: 'booking-value', label: 'Value of bookings', from: 'Marketing bookings', formula: 'Sum of booking values', unit: 'AED', measure: 'total', higher: true },
  { id: 'satisfaction', label: 'Visitor satisfaction', from: 'Marketing surveys, Events feedback and Destinations ratings', formula: 'Average mark out of 5', unit: 'Score', measure: 'average', higher: true },
  { id: 'training-hours', label: 'Training hours per employee', from: 'Training classes and logbooks', formula: 'Hours learned by employees divided by active employees', unit: 'Number', measure: 'total', higher: true },
  { id: 'event-attendance', label: 'Event attendance', from: 'Events check-in', formula: 'People checked in at events', unit: 'Number', measure: 'total', higher: true },
];
export const autoSourceOf = (kpi: Rec) => kpi.autoSource ? AUTO_SOURCES.find(source => source.id === kpi.autoSource) : undefined;

export interface Point { period: string; value: number }
/** Zero is a real target when somebody set it, for example no serious injuries. */
export const hasTarget = (kpi: Rec) => kpi.targetSet === true || num(kpi.targetValue) > 0;
const lower = (kpi: Rec) => kpi.direction === 'lower';
/** A KPI's figures: worked out from the ERP, or the approved readings. */
export const pointsOf = (kpi: Rec, readings: Rec[], auto: Record<string, Point[]>) => kpi.autoSource ? auto[text(kpi.id)] || [] : approvedPoints(kpi, readings);
/** How well a figure meets a target, 100 at the target. */
export function reachedPct(value: number, target: number, isLower: boolean): number {
  if (isLower) return value <= target ? 100 : target > 0 ? Math.round(target / value * 100) : value <= 1 ? 75 : 0;
  return target > 0 ? Math.max(0, Math.min(999, Math.round(value / target * 100))) : 100;
}
export const KPI_STATES = ['On target', 'Slightly off', 'Off target', 'No reading'];
export interface KpiFace { actual: number | null; forecast: number | null; reached: number | null; status: string; trend: string; points: Point[]; lastPeriod: string }
const round2 = (value: number) => Math.round(value * 100) / 100;

/** One approved figure per period of a year, from readings that may be kept twice. */
export function approvedPoints(kpi: Rec, readings: Rec[]): Point[] {
  const frequency = frequencyOf(kpi);
  const newest = new Map<string, Rec>();
  for (const reading of readings) {
    if (reading.kpiId !== kpi.id || reading.status !== 'approved') continue;
    const period = periodOf(reading.period, frequency);
    const have = newest.get(period);
    if (!have || text(reading.enteredAt) > text(have.enteredAt)) newest.set(period, reading);
  }
  return [...newest].map(([period, reading]) => ({ period, value: num(reading.value) })).sort((a, b) => a.period.localeCompare(b.period));
}

/** This year's figure, a straight-line look at the year end, and where that stands against the target. */
export function kpiFace(kpi: Rec, all: Point[], today: string): KpiFace {
  const year = today.slice(0, 4);
  const frequency = frequencyOf(kpi);
  const points = all.filter(point => point.period.startsWith(year)).sort((a, b) => a.period.localeCompare(b.period));
  const last = points[points.length - 1];
  const empty: KpiFace = { actual: null, forecast: null, reached: null, status: KPI_STATES[3], trend: '—', points, lastPeriod: last?.period || '' };
  if (!last) return empty;
  const values = points.map(point => point.value);
  const total = values.reduce((sum, value) => sum + value, 0);
  const measure = text(kpi.measure) || 'latest';
  const end = `${year}-12`;
  let actual = last.value;
  let forecast = last.value;
  if (measure === 'total') {
    actual = total;
    // Automatic figures count a period that is still running, so they use days; typed ones use whole periods.
    const from = periodStart(points[0].period, frequency);
    const days = gap(from, last.period === periodOf(today, frequency) && kpi.autoSource ? today : periodEnd(last.period)) + 1;
    forecast = total + total / Math.max(1, days) * Math.max(0, gap(from, `${year}-12-31`) + 1 - days);
  } else if (measure === 'average') { actual = total / values.length; forecast = actual; }
  else if (points.length > 1) {
    const ahead = periodsBetween(last.period, end, frequency).length - 1;
    const slope = (last.value - points[0].value) / (points.length - 1);
    forecast = Math.max(0, last.value + slope * ahead);
    if (kpi.unit === '%') forecast = Math.min(100, forecast);
  }
  const before = points[points.length - 2]?.value;
  const change = before === undefined ? null : last.value - before;
  const trend = change === null ? '—' : Math.abs(change) < 0.005 ? 'Same' : kpi.unit === '%' || !before ? `${change > 0 ? 'Up' : 'Down'} ${round2(Math.abs(change))}${kpi.unit === '%' ? ' pts' : ''}` : `${change > 0 ? 'Up' : 'Down'} ${Math.round(Math.abs(change) / Math.abs(before) * 100)}%`;
  if (!hasTarget(kpi)) return { ...empty, actual: round2(actual), forecast: round2(forecast), trend };
  // A running total is judged on where the year ends, everything else on what it is now.
  const reached = reachedPct(measure === 'total' ? forecast : actual, num(kpi.targetValue), lower(kpi));
  return { actual: round2(actual), forecast: round2(forecast), reached, status: reached >= 100 ? KPI_STATES[0] : reached >= 75 ? KPI_STATES[1] : KPI_STATES[2], trend, points, lastPeriod: last.period };
}
export const missesYear = (kpi: Rec, face: KpiFace) => hasTarget(kpi) && face.forecast !== null && reachedPct(face.forecast, num(kpi.targetValue), lower(kpi)) < 100;
/** How far along the target is today, for goals: a running total counts what is really there. */
export const kpiReached = (kpi: Rec, face: KpiFace) => !hasTarget(kpi) || face.actual === null ? null : clampPct(reachedPct(face.actual, num(kpi.targetValue), lower(kpi)));
/** The year end if the rest of the year runs `percent` faster or slower than now. No guessing beyond that. */
export function whatIf(kpi: Rec, face: KpiFace, percent: number): { forecast: number; reached: number } | null {
  if (face.actual === null || face.forecast === null || !hasTarget(kpi)) return null;
  const forecast = round2(text(kpi.measure) === 'total' ? face.actual + (face.forecast - face.actual) * (1 + percent / 100) : face.forecast * (1 + percent / 100));
  return { forecast, reached: reachedPct(forecast, num(kpi.targetValue), lower(kpi)) };
}
export function unitText(value: number | null | undefined, unit: unknown): string {
  if (value === null || value === undefined) return '—';
  const shown = round2(value).toLocaleString('en-US');
  return unit === '%' ? `${shown}%` : unit === 'AED' ? `AED ${shown}` : unit === 'Days' ? `${shown} days` : unit === 'Score' ? `${shown} / 5` : shown;
}
export const targetText = (kpi: Rec) => hasTarget(kpi) ? unitText(num(kpi.targetValue), kpi.unit) : 'Not set';

/** Every KPI's figures and what the goals can be measured with, worked out once for a page, a pack or a job. */
export function measure(from: { goals: Rec[]; kpis: Rec[]; readings: Rec[]; initiatives: Rec[]; auto: Record<string, Point[]> }, today: string): { faces: Map<string, KpiFace>; measures: Measures; progress: Map<string, number | null> } {
  const used = from.kpis.filter(kpi => kpi.status !== 'retired');
  const byKpi = new Map<string, Rec[]>();
  for (const reading of from.readings) byKpi.set(text(reading.kpiId), [...(byKpi.get(text(reading.kpiId)) || []), reading]);
  const faces = new Map(used.map(kpi => [text(kpi.id), kpiFace(kpi, pointsOf(kpi, byKpi.get(text(kpi.id)) || [], from.auto), today)]));
  const measures: Measures = {
    goals: from.goals, kpis: used, kpiReached: new Map(used.map(kpi => [text(kpi.id), kpiReached(kpi, faces.get(text(kpi.id))!)])),
    initiatives: from.initiatives.filter(item => [...RUNNING, 'Completed'].includes(text(item.status))).map(item => ({ goalId: text(item.goalId), done: num(item.done) })),
  };
  return { faces, measures, progress: new Map(from.goals.map(goal => [text(goal.id), goalProgress(goal, measures)])) };
}

/* ── Updates and readings ──────────────────────────────────────────────── */

export const READING = 'KPI reading';
export const PROGRESS = 'Initiative update';
export const LATE_DAYS = 3;
const SENT: Record<string, string> = { submitted: 'Submitted', approved: 'Approved', returned: 'Returned' };
export interface Update {
  id: string; sourceId: string; kind: string; name: string; owner: string; goalId: string; frequency: string; period: string; due: string; auto: boolean; unit: string;
  status: string; value: number | null; note: string; next: string; by: string; at: string; firstAt: string; reviewNote: string; reviewedBy: string; readingId: string; reminders: number; managerTold: boolean;
}
export const updateId = (source: unknown, period: string) => `${text(source)}:${period}`;
export const initiativeDue = (period: string) => `${shiftPeriod(period, 1, 'Monthly')}-05`;
export interface UpdateSource { kpis: Rec[]; readings: Rec[]; initiatives: Rec[]; updates: Rec[]; reminders: Rec[]; auto: Record<string, Point[]> }

/** Every figure that is due, sent or approved. The same line keeps its id before and after it is sent. */
export function updateRows(from: UpdateSource, today: string): Update[] {
  const rows: Update[] = [];
  const told = (id: string) => { const sent = from.reminders.filter(item => item.updateId === id); return { reminders: sent.length, managerTold: sent.some(item => item.stage === 'late') }; };
  const put = (base: Pick<Update, 'sourceId' | 'kind' | 'name' | 'owner' | 'goalId' | 'frequency' | 'unit'>, period: string, due: string, sent: Rec | undefined, auto = false, value?: number) => {
    const id = updateId(base.sourceId, period);
    rows.push({
      ...base, id, period, due, auto, status: auto ? 'Approved' : sent ? SENT[text(sent.status)] || 'Submitted' : today > due ? 'Late' : 'Due', value: auto ? value ?? null : sent ? num(sent.value) : null,
      note: text(sent?.note), next: text(sent?.nextSteps), by: auto ? 'ERP data' : text(sent?.enteredBy), at: text(sent?.enteredAt), firstAt: text(sent?.firstAt) || text(sent?.enteredAt),
      reviewNote: text(sent?.reviewNote), reviewedBy: text(sent?.reviewedBy), readingId: text(sent?.id), ...told(id),
    });
  };
  for (const kpi of from.kpis) {
    const frequency = frequencyOf(kpi);
    const base = { sourceId: text(kpi.id), kind: READING, name: text(kpi.name), owner: text(kpi.owner), goalId: text(kpi.goalId), frequency, unit: text(kpi.unit) };
    if (kpi.autoSource) { if (hasTarget(kpi)) for (const point of (from.auto[text(kpi.id)] || []).filter(item => item.period >= shiftPeriod(periodOf(today, 'Monthly'), -11, 'Monthly'))) put(base, point.period, '', undefined, true, point.value); continue; }
    const own = new Map<string, Rec>();
    for (const reading of from.readings.filter(item => item.kpiId === kpi.id).sort((a, b) => text(a.enteredAt).localeCompare(text(b.enteredAt)))) own.set(periodOf(reading.period, frequency), reading);
    const now = periodOf(today, frequency);
    const since = day(kpi.targetSince) || day(kpi.updatedAt) || today;
    const first = [periodOf(since, frequency), shiftPeriod(now, -11, frequency)].sort().pop()!;
    const due = hasTarget(kpi) && text(kpi.status || 'active') === 'active' ? periodsBetween(first, now, frequency) : [];
    for (const period of new Set([...own.keys(), ...due])) put(base, period, periodEnd(period), own.get(period));
  }
  for (const item of from.initiatives) {
    const base = { sourceId: text(item.id), kind: PROGRESS, name: text(item.name), owner: text(item.lead), goalId: text(item.goalId), frequency: 'Monthly', unit: '%' };
    const own = new Map(from.updates.filter(update => update.initiativeId === item.id).map(update => [text(update.period), update]));
    const now = periodOf(today, 'Monthly');
    const first = [periodOf(day(item.startedOn) || today, 'Monthly'), shiftPeriod(now, -11, 'Monthly')].sort().pop()!;
    const due = item.status === 'In progress' ? periodsBetween(first, now, 'Monthly') : [];
    for (const period of new Set([...own.keys(), ...due])) put(base, period, initiativeDue(period), own.get(period));
  }
  return rows;
}
export const UPDATE_OPEN = ['Due', 'Late', 'Returned'];
/** The reminder a line has reached: a week before (or the last working day of the month), on the day, and three days late. */
export function reminderStage(row: Update, today: string): '' | 'before' | 'day' | 'late' {
  if (row.auto || !UPDATE_OPEN.includes(row.status)) return '';
  if (today >= shiftDays(row.due, LATE_DAYS)) return 'late';
  if (today >= row.due) return 'day';
  return today >= (row.kind === READING ? shiftDays(row.due, -7) : lastWorkingDay(row.period)) ? 'before' : '';
}
export const REMINDER_PLAN: Record<string, string> = { [READING]: '7 days before · on the day · 3 days late, then the manager is told', [PROGRESS]: 'Last working day of the month · on the 5th · 3 days late, then the manager is told' };
export const sentOnTime = (row: Update) => !!row.firstAt && dubaiDate(row.firstAt) <= row.due;

/* ── Initiatives ───────────────────────────────────────────────────────── */

export const INITIATIVE_FLOW = ['Proposed', STRATEGY, FINANCE, GM, 'In progress', 'Benefit review'];
/** What the page calls it. "At risk" is worked out: money over budget, or progress more than 20 points behind time. */
export function initiativeStage(item: Rec, today: string): string {
  const status = text(item.status) || 'Draft';
  if (status === WAITING) return 'Proposed';
  if (status !== 'In progress') return status;
  const late = timeShare(item.startDate, item.endDate, today) * 100 - num(item.done) > 20;
  return late || (num(item.budget) > 0 && num(item.spentNow) > num(item.budget)) ? 'At risk' : status;
}
export const BENEFIT_STATES = ['On track', 'Behind', 'Not yet measurable'];
export const benefitsOf = (item: Rec): Rec[] => Array.isArray(item.benefits) ? item.benefits as Rec[] : [];
export const lastBenefit = (item: Rec): Rec | undefined => benefitsOf(item).slice(-1)[0];

/* ── Risks and actions ─────────────────────────────────────────────────── */

export const RISK_FLOW = ['Open', 'Treating', 'Reviewed', 'Closed'];
export const RISK = 'Risk';
export const ACTION = 'Corrective action';
export const riskScore = (risk: Rec) => num(risk.probability) * num(risk.impact);
export const riskLevel = (score: number) => score >= 12 ? 'High' : score >= 5 ? 'Medium' : 'Low';
export const actionLate = (action: Rec, today: string) => action.status !== 'Closed' && !!day(action.due) && day(action.due) < today;
export const actionsOf = (actions: Rec[], type: string, id: unknown) => actions.filter(action => action.fromType === type && action.fromId === id);
/** Off-target KPIs, and the ones nobody is working on. */
export function offTarget(kpis: Rec[], faces: Map<string, KpiFace>, actions: Rec[]): { off: Rec[]; bare: Rec[] } {
  const off = kpis.filter(kpi => faces.get(text(kpi.id))?.status === KPI_STATES[2]);
  return { off, bare: off.filter(kpi => !actionsOf(actions, 'kpi', kpi.id).some(action => action.status !== 'Closed')) };
}

/* ── Excellence ────────────────────────────────────────────────────────── */

export const GEM_NOTE = 'Criterion names are our short labels. Use the official GEM 2.1 manual wording before an assessment.';
export const EXCELLENCE_FLOW = ['Not started', 'Evidence', 'Self score', STRATEGY, 'Done'];
export const GEM_PILLARS = ['Vision realisation', 'Distinctive value', 'Enablers'];
export const CRITERIA = [
  { id: 'GEM-1', name: 'Reaching the vision and goals', pillar: GEM_PILLARS[0] }, { id: 'GEM-2', name: 'Services for visitors', pillar: GEM_PILLARS[1] }, { id: 'GEM-3', name: 'Smart and digital services', pillar: GEM_PILLARS[1] },
  { id: 'GEM-4', name: 'Our people', pillar: GEM_PILLARS[2] }, { id: 'GEM-5', name: 'Money and assets', pillar: GEM_PILLARS[2] },
];
export const gapsOf = (criterion: Rec): Rec[] => Array.isArray(criterion.gaps) ? criterion.gaps as Rec[] : [];
/** The five criteria with this year's work on each and last year's score. */
export function criterionRows(stored: Rec[], year: string): Rec[] {
  return CRITERIA.map(base => {
    const now = stored.find(row => row.id === `${base.id}:${year}`) || {};
    const before = stored.find(row => row.id === `${base.id}:${Number(year) - 1}`);
    return { status: 'Not started', gaps: [], ...now, ...base, key: `${base.id}:${year}`, year, lead: text(now.lead) || text(before?.lead), lastScore: before?.score ?? null };
  });
}

/* ── Processes ─────────────────────────────────────────────────────────── */

export const PROCESS_FLOW = ['Draft', OWNER, STRATEGY, 'Documented', 'Yearly review'];
export const PROCESS_KINDS = ['Service', 'Process'];
export const TIME_UNITS = ['minutes', 'hours', 'days'];
export const REVIEW_DAYS = 365;
export const processStage = (row: Rec, today: string) => row.status === WAITING ? 'Under review' : row.status === 'Documented' && gap(day(row.lastReview) || today, today) > REVIEW_DAYS ? 'Review due' : text(row.status) || 'Draft';
export const onTime = (row: Rec) => num(row.targetTime) > 0 && num(row.nowTime) > 0 ? num(row.nowTime) <= num(row.targetTime) : null;

/* ── Reviews ───────────────────────────────────────────────────────────── */

export const REVIEW_KINDS = ['Quarterly', 'Board', 'Deep dive', 'Annual'];
export const REVIEW_FLOW = ['Planned', 'Pack ready', 'Held', 'Minutes approved', 'Actions closed'];
export const PACK_DAYS = 7;
export const decisionsOf = (review: Rec): Rec[] => Array.isArray(review.decisions) ? review.decisions as Rec[] : [];
export const packDue = (review: Rec, today: string) => review.status === 'Planned' && !!day(review.date) && day(review.date) >= today && gap(today, day(review.date)) <= PACK_DAYS;

/* ── Reports ───────────────────────────────────────────────────────────── */

export const REPORT_AREAS = ['Performance', 'Board', 'Excellence', 'Audit'];
export const REPORTS: { name: string; area: string; schedule: string; about: string }[] = [
  { name: 'Balanced scorecard', area: 'Performance', schedule: 'Monthly', about: 'All goals and KPIs on one page' }, { name: 'Board pack', area: 'Board', schedule: 'Quarterly', about: 'Scorecard, initiatives, risks, decisions' },
  { name: 'Initiatives and benefits', area: 'Performance', schedule: 'Monthly', about: 'Progress, money and benefits' }, { name: 'Alignment report', area: 'Performance', schedule: 'Monthly', about: 'Goals with no link, people goals coverage' },
  { name: 'Excellence readiness', area: 'Excellence', schedule: 'Quarterly', about: 'GEM self scores and gaps' }, { name: 'Strategy audit trail', area: 'Audit', schedule: 'On demand', about: 'Who changed targets and when' },
];
/** Lists the old Strategy screens carried inside the program. They stay readable here. */
export const OLD_REPORTS = [
  { name: 'Department KPI framework', area: 'Performance', schedule: 'On demand', about: 'The first KPI list of each unit, kept from the old Strategy screens' },
  { name: 'KPI evidence links', area: 'Audit', schedule: 'On demand', about: 'Evidence folders collected each month before this page' },
  { name: 'Old Strategy records', area: 'Audit', schedule: 'On demand', about: 'Records from the old browser-only screens that have no page of their own' },
];
export const ALL_REPORTS = [...REPORTS, ...OLD_REPORTS];
