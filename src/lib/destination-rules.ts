/*
 * The rules of the Destinations pages, shared by the server and the screens.
 * Nothing here reads the database or the clock; callers pass both in.
 */

export type Rec = Record<string, unknown>;
export const num = (value: unknown) => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
const text = (value: unknown) => String(value ?? '').trim();
const day = (value: unknown) => text(value).slice(0, 10);
const DAY = 86400000;
export const shiftDays = (date: string, days: number) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
const gap = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

/* ── Settings ──────────────────────────────────────────────────────────── */

export interface DestinationSettings { openTime: string; closeTime: string; heatAbove: number; supervisorConfirms: boolean; paymentDays: number }
export const SETTINGS: DestinationSettings = { openTime: '06:00', closeTime: '18:00', heatAbove: 43, supervisorConfirms: true, paymentDays: 30 };

/* ── Sites, warnings and visitors ──────────────────────────────────────── */

export const SITE_TYPES = ['Beach', 'Wadi', 'Mountain trail', 'Heritage', 'Park', 'Camp', 'Other'];
export const WARNING_TYPES = ['Heat', 'Flash flood', 'Capacity', 'Repair', 'Wildlife', 'Event'];
export const WARNING_ACTIONS = ['Warning only', 'Limited access', 'Close site'];
export type SiteStage = 'Open' | 'Limited access' | 'Closed';

export const warningOpen = (warning: Rec) => warning.status !== 'Closed';
/**
 * In force today. A closure stays in force until somebody reopens the site: a
 * date that passes must not open a dangerous place by itself.
 */
export const warningNow = (warning: Rec, today: string) => warningOpen(warning) && day(warning.dateIdentified) <= today
  && (warning.accessRestriction === 'Close site' || !day(warning.reviewDate) || day(warning.reviewDate) >= today);
export function siteStage(siteId: unknown, warnings: Rec[], today: string): SiteStage {
  const actions = warnings.filter(w => w.destId === siteId && warningNow(w, today)).map(w => w.accessRestriction);
  return actions.includes('Close site') ? 'Closed' : actions.includes('Limited access') ? 'Limited access' : 'Open';
}
/** Days a site was closed inside a period, both ends included. */
export function closedDays(warning: Rec, from: string, to: string): number {
  if (warning.accessRestriction !== 'Close site') return 0;
  const start = day(warning.dateIdentified) > from ? day(warning.dateIdentified) : from;
  const ended = warningOpen(warning) ? to : day(warning.endedAt) || to;
  const end = ended < to ? ended : to;
  return end < start ? 0 : gap(start, end) + 1;
}

export interface Limit { name: string; people: number }
/** "Beach: 120" on each line. Answers null for a line that is not a name and a number. */
export function limitsOf(value: unknown): Limit[] | null {
  if (Array.isArray(value)) return value as Limit[];
  const list = text(value).split('\n').map(line => line.trim()).filter(Boolean).map(line => /^(.+?)[\s:=-]+(\d{1,6})$/.exec(line));
  return list.some(match => !match || !Number(match[2])) ? null : list.map(match => ({ name: match![1].trim().slice(0, 60), people: Number(match![2]) }));
}
/** The number of people a site can hold: the smallest of its own limits. */
export function safeCapacity(site: Rec): Limit {
  const list = [...(limitsOf(site.limits) || []), ...(num(site.visitorCapacity) ? [{ name: 'Whole site', people: num(site.visitorCapacity) }] : [])];
  return list.reduce((low, item) => !low.people || item.people < low.people ? item : low, { name: '', people: 0 });
}
export interface Visitors { today: number; now: number }
export function visitorsOn(counts: Rec[], siteId: unknown, today: string): Visitors {
  const mine = counts.filter(c => c.destId === siteId && c.date === today);
  const came = mine.reduce((sum, c) => sum + num(c.in), 0);
  return { today: came, now: Math.max(0, came - mine.reduce((sum, c) => sum + num(c.out), 0)) };
}
export const visitorsBetween = (counts: Rec[], from: string, to: string, siteId?: unknown) =>
  counts.filter(c => (!siteId || c.destId === siteId) && text(c.date) >= from && text(c.date) <= to).reduce((sum, c) => sum + num(c.in), 0);

const minutes = (time: string) => { const [h, m] = time.split(':').map(Number); return h * 60 + m; };
const clock = (n: number) => `${String(Math.floor(n / 60) % 24).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
export const isTime = (value: unknown) => /^([01]\d|2[0-3]):[0-5]\d$/.test(text(value));
export const hoursOf = (site: Rec, settings: DestinationSettings) => ({ open: isTime(site.openTime) ? text(site.openTime) : settings.openTime, close: isTime(site.closeTime) ? text(site.closeTime) : settings.closeTime });
/** Start times of a site's timed entry; empty when the site does not use it. */
export function slotsOf(site: Rec, settings: DestinationSettings): string[] {
  if (!num(site.slotPlaces)) return [];
  const { open, close } = hoursOf(site, settings);
  const step = Math.max(15, num(site.slotMinutes) || 60);
  const out: string[] = [];
  for (let at = minutes(open); at + step <= minutes(close); at += step) out.push(clock(at));
  return out;
}
export const entryOpen = (entry: Rec) => entry.status !== 'Cancelled';
export const booked = (entries: Rec[], siteId: unknown, date: string, slot: string) =>
  entries.filter(e => entryOpen(e) && e.destId === siteId && e.date === date && e.slot === slot).reduce((sum, e) => sum + num(e.people), 0);

/* ── Rangers and patrols ───────────────────────────────────────────────── */

export const ROUTES = ['Full loop', 'Trail only', 'Gate and car park'];
export const OBSERVATIONS = ['Litter', 'Damage', 'Wildlife', 'Hazard', 'Visitors', 'Other'];
export const CHECK_IN_EVERY = 30;
export const MISSED_AFTER = 45;
const points = (value: unknown) => Array.isArray(value) ? value.map(text).filter(Boolean) : text(value).split('\n').map(line => line.trim()).filter(Boolean);
export function checkpointsOf(site: Rec | undefined, route: unknown = 'Full loop'): string[] {
  if (!site) return [];
  return [...new Set([...(route === 'Trail only' ? [] : points(site.gatePoints)), ...(route === 'Gate and car park' ? [] : points(site.trailPoints))])];
}
/** A shift's start and end as moments. The times are Dubai time; an end before the start is the next morning. */
export function shiftSpan(shift: Rec): { from: number; to: number } {
  const at = (date: string, time: unknown) => Date.parse(`${date}T${isTime(time) ? text(time) : '00:00'}:00+04:00`);
  const date = day(shift.scheduledDate);
  const from = at(date, shift.startTime);
  const to = at(date, shift.endTime);
  return { from, to: to <= from ? to + DAY : to };
}
export const shiftActive = (shift: Rec) => ['Checked in', 'On patrol'].includes(text(shift.status));
/** No sign of life for 45 minutes, or not checked in 45 minutes after the shift began. */
export function missedCheckIn(shift: Rec, now: number): boolean {
  if (shiftActive(shift)) return now - Date.parse(text(shift.lastSeen)) > MISSED_AFTER * 60000;
  const { from, to } = shiftSpan(shift);
  return shift.status === 'Planned' && now > from + MISSED_AFTER * 60000 && now < to;
}
export type RangerStage = 'On patrol' | 'On duty' | 'Missed check-in' | 'Off duty' | 'On leave';
export function rangerStage(shift: Rec | undefined, onLeave: boolean, now: number): RangerStage {
  if (shift && missedCheckIn(shift, now)) return 'Missed check-in';
  if (shift && shiftActive(shift)) return shift.status === 'On patrol' ? 'On patrol' : 'On duty';
  return onLeave ? 'On leave' : 'Off duty';
}
/** Hours worked beyond the planned shift, in quarter hours. */
export function overtimeOf(shift: Rec, outAt: string): number {
  const { from, to } = shiftSpan(shift);
  const extra = (Date.parse(outAt) - Date.parse(text(shift.checkedInAt)) - (to - from)) / 3600000;
  return extra > 0 ? Math.floor(extra * 4) / 4 : 0;
}
export const scannedOf = (shift: Rec, scans: Rec[]) => new Set(scans.filter(s => s.shiftId === shift.id).map(s => text(s.point)));
/** Checkpoints scanned against those the shifts should have passed. */
export function patrolCover(shifts: Rec[], scans: Rec[], sites: Rec[]) {
  let [done, due] = [0, 0];
  for (const shift of shifts) {
    const want = checkpointsOf(sites.find(s => s.id === shift.destId), shift.route);
    const seen = scannedOf(shift, scans);
    due += want.length;
    done += want.filter(point => seen.has(point)).length;
  }
  return { done, due, share: due ? done / due : 0 };
}

/* ── Inspections ───────────────────────────────────────────────────────── */

export const ANSWERS = ['OK', 'Needs work', 'Failed', 'Not applicable'];
export const CHECKLISTS: Record<string, string[]> = {
  'Trail and signs': ['Trail surface is safe to walk', 'Signs are in place and readable', 'Barriers and handrails are firm', 'Trail markers are visible', 'No loose rocks or fallen branches', 'Emergency numbers are shown'],
  Facilities: ['Toilets are clean and working', 'Water points are working', 'Shades and benches are safe', 'Bins are emptied', 'Lights are working', 'Car park is clear and marked'],
  'Beach safety': ['Lifebuoys and rescue equipment are in place', 'Warning flags are correct', 'Swimming area is marked', 'No sharp objects or fishing lines', 'First aid point is stocked', 'Safety signs are readable'],
  'Heritage safety': ['Walls and roofs show no new cracks', 'Closed areas are fenced', 'Steps and floors are safe', 'No damage or writing on the walls', 'Fire extinguishers are in date', 'Visitor route is marked'],
  'Flood readiness': ['Water level marker is readable', 'Escape route is clear and signed', 'Drain and wadi bed are not blocked', 'Warning siren or loudspeaker works', 'Closing barrier works', 'Radio signal reaches the control room'],
};
export interface CheckItem { text: string; answer?: string; note?: string }
export const checkItems = (inspection: Rec): CheckItem[] => Array.isArray(inspection.items) ? inspection.items as CheckItem[] : [];
export const answered = (inspection: Rec) => checkItems(inspection).length > 0 && checkItems(inspection).every(item => item.answer);
export const findingsOf = (inspection: Rec) => checkItems(inspection).filter(item => item.answer === 'Needs work' || item.answer === 'Failed');
export function scoreOf(items: CheckItem[]): number {
  const counted = items.filter(item => item.answer && item.answer !== 'Not applicable');
  return counted.length ? Math.round(counted.reduce((sum, item) => sum + (item.answer === 'OK' ? 1 : item.answer === 'Needs work' ? 0.5 : 0), 0) / counted.length * 100) : 100;
}
export const inspectionOpen = (inspection: Rec) => ['Scheduled', 'In progress'].includes(text(inspection.status));
export const inspectionStage = (inspection: Rec, today: string) => inspectionOpen(inspection) && day(inspection.inspectionDate) < today ? 'Overdue' : text(inspection.status) || 'Scheduled';

/* ── Incidents ─────────────────────────────────────────────────────────── */

export const INCIDENT_TYPES = ['Medical', 'Missing person', 'Vehicle', 'Fire', 'Damage', 'Wildlife', 'Other'];
export const SEVERITIES = ['Low', 'Medium', 'High'];
export const ALERT_RULES = ['Any incident', 'High severity', 'Missing person', 'Fire'];
export const ALERT_TO = ['Supervisors', 'Supervisors and Main Manager', 'Everyone in Destinations'];
/** UAE emergency numbers. */
export const EMERGENCY = { police: '999', ambulance: '998', fire: '997' };
export const incidentOpen = (incident: Rec) => incident.status !== 'Closed';
export const responseMinutes = (incident: Rec): number | null => {
  const n = (Date.parse(text(incident.respondedAt)) - Date.parse(text(incident.dateTime))) / 60000;
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
};
/** Places with three or more incidents in the last 30 days. */
export function repeatPlaces(incidents: Rec[], today: string) {
  const from = shiftDays(today, -29);
  const places = new Map<string, { destId: string; place: string; count: number }>();
  for (const incident of incidents) {
    if (day(incident.dateTime) < from) continue;
    const place = text(incident.location);
    if (!place) continue;
    const key = `${incident.destId}|${place.toLowerCase()}`;
    const known = places.get(key) || { destId: text(incident.destId), place, count: 0 };
    places.set(key, { ...known, count: known.count + 1 });
  }
  return [...places.values()].sort((a, b) => b.count - a.count);
}

/* ── Fines ─────────────────────────────────────────────────────────────── */

export const OFFENCES = ['Driving in the wadi bed', 'Open fire', 'Leaving rubbish', 'Swimming in closed area', 'Drone without permit', 'Damage to site', 'Group over the limit', 'Working without a valid permit'];
export const APPEAL_DAYS = 14;
export const CONFIRM_HOURS = 48;
export const APPEAL_RESULTS = ['Fine stays', 'Fine cancelled', 'Amount reduced'];
export const fineDue = (fine: Rec, settings: DestinationSettings) => day(fine.confirmedAt) ? shiftDays(day(fine.confirmedAt), settings.paymentDays) : '';
export const canAppeal = (fine: Rec, today: string) => fine.status === 'Confirmed' && !fine.appealedAt && today <= shiftDays(day(fine.confirmedAt), APPEAL_DAYS);
/** 784-1990-1234567-1 is shown as "•••• 567-1". */
export const maskId = (value: unknown) => { const id = text(value); return id.length > 4 ? '•••• ' + id.slice(-4) : id ? '••••' : ''; };

/* ── Works, stock and money ────────────────────────────────────────────── */

export const WORK_TYPES = ['Repair', 'Planned', 'Improvement'];
export const IN_HOUSE = 'In-house';
export const WORK_STAGES = ['Requested', 'Approved', 'In progress', 'Waiting materials', 'Completed'];
const RUNNING = ['Approved', 'In progress', 'Waiting materials'];
export const workRunning = (work: Rec) => RUNNING.includes(text(work.status));
export const workOpen = (work: Rec) => workRunning(work) || work.status === 'Requested';
export const workDone = (work: Rec) => ['Completed', 'Checked'].includes(text(work.status));
export const workLate = (work: Rec, today: string) => workOpen(work) && !!day(work.scheduledEnd) && day(work.scheduledEnd) < today;
/** Safety work may start before its budget line has money. */
export const urgentWork = (work: Rec) => !!work.inspectionId || work.closesSite === true;
export const contractorName = (work: Rec) => text(work.assignedTo) || IN_HOUSE;

export const LINES = ['Site maintenance', 'Ranger overtime', 'Heritage repairs', 'Visitor supplies', 'Signs and safety'];
export const lineFor = (site?: Rec) => site?.type === 'Heritage' ? 'Heritage repairs' : 'Site maintenance';

export const KINDS = ['Facility', 'Stock'];
export type ItemStage = 'Working' | 'Needs repair' | 'Out of order' | 'In stock' | 'Low stock' | 'Out of stock';
export function itemStage(item: Rec): ItemStage {
  if (item.type !== 'Stock') return (['Needs repair', 'Out of order'].find(s => s === item.status) as ItemStage) || 'Working';
  return num(item.quantity) <= 0 ? 'Out of stock' : num(item.quantity) <= num(item.reorder) ? 'Low stock' : 'In stock';
}

export interface LineMoney { id: string; line: string; destId: string; approved: number; committed: number; spent: number; free: number; used: number; forecast: number; status: 'On track' | 'Near limit' | 'Over budget'; budgetId: string }
/** `works` and `orders` may carry `paidAmount`, the invoice Finance paid. */
export function budgetLines(source: { budgets: Rec[]; works: Rec[]; orders: Rec[]; costs: Rec[] }, today: string): LineMoney[] {
  const year = today.slice(0, 4);
  const lines = new Map<string, LineMoney>();
  const add = (line: string, destId: string, budgetId = '') => {
    const key = `${line}|${destId}`;
    const found = lines.get(key) || { id: key, line, destId, approved: 0, committed: 0, spent: 0, free: 0, used: 0, forecast: 0, status: 'On track' as const, budgetId };
    lines.set(key, found);
    return found;
  };
  for (const budget of source.budgets) if (text(budget.year) === year) add(text(budget.category), text(budget.destId), text(budget.id)).approved += num(budget.planned);
  // Money goes to the site's own line when there is one, else to the line for all sites.
  const at = (line: unknown, destId: unknown) => lines.get(`${line}|${destId}`) || add(text(line) || LINES[0], '');
  const inYear = (...dates: unknown[]) => day(dates.find(Boolean)).startsWith(year);
  for (const work of source.works) {
    const row = () => at(work.line, work.destId);
    if (num(work.paidAmount)) { if (inYear(work.paidAt, work.actualEnd, work.approvedAt)) row().spent += num(work.paidAmount); }
    else if (workRunning(work)) { if (num(work.approvedCost)) row().committed += num(work.approvedCost); }
    else if (workDone(work) && num(work.actualCost) && inYear(work.actualEnd)) row().spent += num(work.actualCost);
  }
  for (const order of source.orders) {
    if (!num(order.cost) || !['Ordered', 'Received'].includes(text(order.status))) continue;
    if (num(order.paidAmount)) { if (inYear(order.paidAt, order.receivedAt, order.createdAt)) at('Visitor supplies', order.destId).spent += num(order.paidAmount); }
    else if (order.status === 'Received') { if (inYear(order.receivedAt)) at('Visitor supplies', order.destId).spent += num(order.cost); }
    else at('Visitor supplies', order.destId).committed += num(order.cost);
  }
  for (const cost of source.costs) if (inYear(cost.date, cost.createdDate)) at(cost.category, cost.destId).spent += num(cost.amount);
  const passed = Math.max(1, gap(`${year}-01-01`, today) + 1) / 365;
  return [...lines.values()].map((row): LineMoney => {
    const taken = row.spent + row.committed;
    // What is already promised, or the year at today's speed when that is more.
    const forecast = Math.max(taken, passed >= 0.25 ? row.spent / passed : 0);
    const used = row.approved ? taken / row.approved : taken ? 1.01 : 0;
    return { ...row, free: row.approved - taken, used, forecast, status: used > 1 ? 'Over budget' : used >= 0.85 || (row.approved && forecast > row.approved) ? 'Near limit' : 'On track' };
  }).sort((a, b) => LINES.indexOf(a.line) - LINES.indexOf(b.line) || a.destId.localeCompare(b.destId));
}
/** The line a cost would fall on, with its free money. */
export const lineOf = (lines: LineMoney[], line: string, destId: unknown) =>
  lines.find(row => row.line === line && row.destId === destId) || lines.find(row => row.line === line && !row.destId);

/* ── Approvals and reports ─────────────────────────────────────────────── */

export const SUPERVISOR = 'Supervisor';
export const HEAD = 'Destinations manager';
export const FINANCE = 'Finance Manager';
export const MAIN = 'Main Manager';
export const BUDGET_CHAIN = [HEAD, FINANCE, MAIN];
export const WAITING = 'Waiting approval';

export const RATING_TOPICS = ['Cleanliness', 'Facilities', 'Staff', 'Safety', 'Access', 'Other'];
export const REPORTS = ['Visitors by site', 'Incidents and response', 'Fines and payments', 'Patrol cover', 'Site condition'];
export const SCHEDULES = ['On demand', 'Daily', 'Weekly', 'Monthly'];
export const FORMATS = ['Excel', 'PDF'];
