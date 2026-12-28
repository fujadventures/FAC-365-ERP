/*
 * The rules of the Exploration pages, shared by the server, the jobs and the
 * screens. Nothing here reads the database or the clock; callers pass both in.
 */

export type Rec = Record<string, unknown>;
export const num = (value: unknown) => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
export const text = (value: unknown) => String(value ?? '').trim();
export const day = (value: unknown) => text(value).slice(0, 10);
export const listOf = (value: unknown): string[] => Array.isArray(value) ? value.map(text).filter(Boolean) : [];
/** The lines of a text box; a list marker at the start is dropped. */
export const linesOf = (value: unknown) => text(value).split('\n').map(line => line.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean);
const DAY = 86400000;
const MINUTE = 60000;
export const shiftDays = (date: string, days: number) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
export const gap = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
/** The same day some months later; the 31st becomes the last day of a shorter month. */
export function shiftMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}
const dubaiDay = (at: number) => new Date(at + 4 * 3600000).toISOString().slice(0, 10);

/* ── Who signs ─────────────────────────────────────────────────────────── */

export const RISK = 'Risk review';
export const HEAD = 'Exploration Manager';
export const FINANCE = 'Finance';
export const MAIN = 'Main Manager';
export const WAITING = 'Waiting approval';
export const isManagerTitle = (title: unknown) => /\bexploration\b[^/]*\bmanager\b/i.test(text(title));

/* ── Missions ──────────────────────────────────────────────────────────── */

export const OBJECTIVES = ['Survey', 'Documentation', 'Training', 'Rescue rehearsal', 'Research'];
export const RISKS = ['Low', 'Medium', 'High'];
export const MISSION_FLOW = ['Planning', RISK, HEAD, 'Go / no-go on the day', 'In the field', 'Debrief'];
export const DEBRIEF_DAYS = 7;
export const PEOPLE_PER_LEADER = 8;
/** Still to come or running; these hold their people and kit. */
export const missionLive = (m: Rec) => ['In approval', 'Approved', 'In the field'].includes(text(m.status));
export const missionDone = (m: Rec) => ['Completed', 'Cancelled'].includes(text(m.status));
export const debriefDue = (m: Rec) => shiftDays(day(m.returnedAt) || day(m.endDate), DEBRIEF_DAYS);
export const overlaps = (a: Rec, b: Rec) => day(a.startDate) <= day(b.endDate) && day(b.startDate) <= day(a.endDate);
export const peopleOf = (m: Rec) => [...new Set([text(m.leaderId), ...listOf(m.memberIds)].filter(Boolean))];
/** What a mission has promised or used of its budget line. */
export const missionMoney = (m: Rec) => m.status === 'Completed' ? { spent: num(m.actualCost), committed: 0 }
  : ['Approved', 'In the field', 'Debrief'].includes(text(m.status)) ? { spent: 0, committed: num(m.budget) } : { spent: 0, committed: 0 };
/** Every hazard needs its control: "Loose rock: helmets". Answers the line that has none. */
export const hazardWithoutControl = (value: unknown) => linesOf(value).find(line => !/^[^:]{2,}:\s*\S.{1,}/.test(line)) || '';

/* ── Check-ins ─────────────────────────────────────────────────────────── */

export const MESSAGES = ['OK', 'Delayed but OK', 'Need help', 'SOS'];
export const DISTRESS = ['Need help', 'SOS'];
export const LATE_DUTY = 45;
export const LATE_HEAD = 90;
export const LATE_RESCUE = 120;
export const DUE_SOON = 30;
export type TeamStage = 'On time' | 'Due soon' | 'Overdue' | 'Need help' | 'SOS' | 'Back safe';
export const nextDue = (team: Rec) => Date.parse(text(team.lastAt) || text(team.startedAt)) + Math.max(0.25, num(team.checkEvery)) * 60 * MINUTE;
/** Minutes past the due time; negative while there is still time. */
export const lateBy = (team: Rec, now: number) => Math.floor((now - nextDue(team)) / MINUTE);
export function teamStage(team: Rec, now: number): TeamStage {
  if (team.status === 'Back safe') return 'Back safe';
  if (DISTRESS.includes(text(team.lastMessage))) return text(team.lastMessage) as TeamStage;
  const late = lateBy(team, now);
  return late >= LATE_DUTY ? 'Overdue' : late >= -DUE_SOON ? 'Due soon' : 'On time';
}
/** Who must know by now: nobody, the duty officer, the manager, or everyone with the rescue call shown. */
export function alarmLevel(team: Rec, now: number): 0 | 1 | 2 | 3 {
  if (team.status === 'Back safe') return 0;
  if (team.lastMessage === 'SOS') return 3;
  const late = lateBy(team, now);
  const byClock = late >= LATE_RESCUE ? 3 : late >= LATE_HEAD ? 2 : late >= LATE_DUTY ? 1 : 0;
  return team.lastMessage === 'Need help' ? Math.max(2, byClock) as 2 | 3 : byClock;
}
export const fieldHours = (team: Rec, now: number) => Math.max(0, (Date.parse(text(team.backAt)) || now) - Date.parse(text(team.startedAt))) / 3600000 || 0;
export const personHours = (teams: Rec[], now: number) => teams.reduce((sum, team) => sum + fieldHours(team, now) * num(team.people), 0);

/* ── Team and guides ───────────────────────────────────────────────────── */

export const GRADES = ['Easy', 'Moderate', 'Hard', 'Expert'];
export const ROLES = ['Leader', 'Guide', 'Medic', 'Photographer', 'Participant'];
export const AID_LEVELS = ['WFR', 'WFA', 'Paramedic', 'None'];
export const ROPE_LEVELS = ['None', 'Rope access L1', 'Rope access L2', 'Cave rescue'];
export const CERT_SOON = 60;
/** These roles look after other people, so first aid is not optional for them. */
export const needsAid = (member: Rec) => ['Leader', 'Guide', 'Medic'].includes(text(member.role));
export const hasRope = (member: Rec) => !!text(member.ropeLevel) && member.ropeLevel !== 'None';
/** The first day on which one of the person's certificates no longer counts. */
export const certUntil = (member: Rec) => [text(member.firstAid) && member.firstAid !== 'None' ? day(member.aidUntil) : '', hasRope(member) ? day(member.ropeUntil) : ''].filter(Boolean).sort()[0] || '';
/** Why somebody may not go into the field on a day, or ''. */
export function notCleared(member: Rec | undefined, on: string): string {
  if (!member) return 'is not in the Exploration team';
  if (!member.active) return 'is no longer active';
  if (!member.clearedAt) return 'is not cleared yet';
  const aid = text(member.firstAid);
  if (needsAid(member) && (!aid || aid === 'None')) return 'has no first aid certificate';
  if (aid && aid !== 'None' && day(member.aidUntil) < on) return `has a first aid certificate that ends ${day(member.aidUntil) || 'on an unknown day'}`;
  if (hasRope(member) && day(member.ropeUntil) < on) return `has a rope or cave certificate that ends ${day(member.ropeUntil) || 'on an unknown day'}`;
  return '';
}
export type MemberStage = 'Available' | 'On mission' | 'Certificate expiring' | 'Not cleared';
export function memberStage(member: Rec, today: string, away: boolean): MemberStage {
  if (notCleared(member, today)) return 'Not cleared';
  if (away) return 'On mission';
  const until = certUntil(member);
  return until && gap(today, until) <= CERT_SOON ? 'Certificate expiring' : 'Available';
}
export const canLead = (member: Rec | undefined, grade: unknown) => GRADES.indexOf(text(member?.canLead)) >= Math.max(0, GRADES.indexOf(text(grade)));
/** Leaders a group needs, one for every eight people. */
export const leadersNeeded = (people: number) => Math.ceil(people / PEOPLE_PER_LEADER);
export const isLeader = (member: Rec | undefined) => !!member && GRADES.includes(text(member.canLead));

/* ── Kit ───────────────────────────────────────────────────────────────── */

export const KIT_KINDS = ['Satellite device', 'Rope', 'Medical', 'Camera', 'Camping', 'Navigation'];
export const CHECK_RULES = ['Before each mission', '3 months', '6 months', '12 months'];
export const ROPE_YEARS = 5;
export const CHARGED = 80;
const months = (rule: unknown) => parseInt(text(rule), 10) || 0;
export const kitNextCheck = (item: Rec) => months(item.every) && day(item.lastCheck) ? shiftMonths(day(item.lastCheck), months(item.every)) : '';
export const ropeEnds = (item: Rec) => item.kind === 'Rope' && day(item.bought) ? shiftMonths(day(item.bought), ROPE_YEARS * 12) : '';
/** Why an item may not go on a mission on a day, or ''. `leaving` is the day the team leaves, which also wants the check made before each mission. */
export function kitProblem(item: Rec | undefined, on: string, leaving = ''): string {
  if (!item) return 'is not in the kit register';
  if (item.status === 'Retired') return 'is retired';
  if (ropeEnds(item) && ropeEnds(item) <= on) return `is older than ${ROPE_YEARS} years and must be retired`;
  if (item.lastResult === 'Failed') return 'failed its last check';
  if (!day(item.lastCheck)) return 'was never checked';
  const next = kitNextCheck(item);
  if (next && next < on) return `must be checked again by ${next}`;
  if (leaving && !months(item.every) && (item.checkedSince !== true || gap(day(item.lastCheck), leaving) > 1)) return 'needs its check before this mission';
  if (leaving && item.kind === 'Satellite device' && num(item.battery) < CHARGED) return `is charged to ${num(item.battery)}% only`;
  return '';
}
export type KitStage = 'Ready' | 'Out on mission' | 'Check due' | 'Retired';
export function kitStage(item: Rec, today: string): KitStage {
  if (item.status === 'Retired') return 'Retired';
  if (item.missionId) return 'Out on mission';
  return kitProblem(item, today) || (!months(item.every) && item.checkedSince !== true) ? 'Check due' : 'Ready';
}

/* ── Sites and trails ──────────────────────────────────────────────────── */

export const SITE_TYPES = ['Trail', 'Cave', 'Peak', 'Wadi', 'Coast'];
export const RESURVEY = ['12 months', '24 months', 'After heavy rain'];
/** The day a site must be surveyed again; the first day of heavy rain after the survey when that is its rule. */
export function resurveyDue(site: Rec, checks: Rec[]): string {
  const last = day(site.lastSurvey);
  if (!last) return '';
  if (site.resurveyEvery !== RESURVEY[2]) return shiftMonths(last, months(site.resurveyEvery) || 12);
  return checks.filter(c => c.siteId === site.id && day(c.date) > last && (c.flood === 'High' || c.weather === 'Heavy rain')).map(c => day(c.date)).sort()[0] || '';
}
export type SurveyStage = 'New' | 'Surveyed' | 'Re-survey due' | 'Closed';
export function surveyStage(site: Rec, checks: Rec[], today: string): SurveyStage {
  if (site.status === 'Closed') return 'Closed';
  if (!day(site.lastSurvey)) return 'New';
  const due = resurveyDue(site, checks);
  return due && due <= today ? 'Re-survey due' : 'Surveyed';
}

export interface Track { km: number; latitude: number; longitude: number; points: [number, number][] }
const far = ([aLat, aLng]: [number, number], [bLat, bLng]: [number, number]) => {
  const rad = Math.PI / 180;
  const h = Math.sin((bLat - aLat) * rad / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin((bLng - aLng) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
};
/** Reads a GPX track or route. Answers a sentence when the file cannot be used. */
export function readGpx(xml: string): Track | string {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) return 'This GPX file holds code that is not allowed. Export it again from the device.';
  if (!/<gpx[\s>]/i.test(xml)) return 'This is not a GPX file.';
  const segments = xml.match(/<trkseg[\s>][\s\S]*?<\/trkseg>/gi) || xml.match(/<rte[\s>][\s\S]*?<\/rte>/gi) || [];
  let km = 0;
  const all: [number, number][] = [];
  for (const segment of segments) {
    let before: [number, number] | null = null;
    for (const [tag] of segment.matchAll(/<(?:trkpt|rtept)\s[^>]*>/gi)) {
      const at: [number, number] = [Number(/\blat\s*=\s*["']([^"']+)/i.exec(tag)?.[1]), Number(/\blon\s*=\s*["']([^"']+)/i.exec(tag)?.[1])];
      if (!at.every(Number.isFinite) || Math.abs(at[0]) > 90 || Math.abs(at[1]) > 180) return 'This GPX file has a point that is not on the map.';
      if (before) km += far(before, at);
      before = at;
      all.push(at);
    }
  }
  if (all.length < 2) return 'This GPX file has no track in it.';
  const step = Math.max(1, Math.ceil(all.length / 200));
  const points = all.filter((_, index) => index % step === 0 || index === all.length - 1).map(([a, b]): [number, number] => [Number(a.toFixed(5)), Number(b.toFixed(5))]);
  return { km: Math.round(km * 10) / 10, latitude: points[0][0], longitude: points[0][1], points };
}
/** "25.12345, 56.12345" as two numbers, or null. */
export function gpsOf(value: unknown): { latitude: number; longitude: number } | null {
  const match = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(text(value));
  if (!match || Math.abs(Number(match[1])) > 90 || Math.abs(Number(match[2])) > 180) return null;
  return { latitude: Number(match[1]), longitude: Number(match[2]) };
}

/* ── Route conditions ──────────────────────────────────────────────────── */

export const WEATHER = ['Clear', 'Cloudy', 'Windy', 'Fog', 'Rain', 'Heavy rain', 'Storm'];
export const FLOOD = ['Low', 'Medium', 'High'];
export const WARNING_TYPES = ['Weather', 'Heat', 'Rockfall', 'Flood', 'Closure'];
/** Shade air temperature from which a route shows Caution. It never closes a route by itself. */
export const HEAT_CAUTION = 40;
export const warningActive = (w: Rec, today: string) => w.status === 'Active' && (w.type === 'Closure' || !day(w.until) || day(w.until) >= today);
export type RouteStage = 'Open' | 'Caution' | 'Closed';
/** `closedThere`: Destinations has closed the site this route was handed over to. */
export function routeStage(site: Rec, warnings: Rec[], check: Rec | undefined, today: string, closedThere = false): RouteStage {
  const mine = warnings.filter(w => w.siteId === site.id && warningActive(w, today));
  if (site.status === 'Closed' || closedThere || mine.some(w => w.type === 'Closure') || check?.flood === 'High' || check?.weather === 'Storm') return 'Closed';
  return mine.length || check?.flood === 'Medium' || check?.weather === 'Heavy rain' || num(check?.heat) >= HEAT_CAUTION ? 'Caution' : 'Open';
}
export const checkOn = (checks: Rec[], siteId: unknown, date: string) => checks.filter(c => c.siteId === siteId && day(c.date) === date).sort((a, b) => text(b.at).localeCompare(text(a.at)))[0];

/* ── Heritage finds ────────────────────────────────────────────────────── */

export const FIND_TYPES = ['Petroglyph', 'Structure', 'Surface find', 'Inscription'];
export const CONDITIONS = ['Good', 'Weathered', 'Damaged'];
export const THREATS = ['Flood', 'Walkers', 'Graffiti', 'Road works', 'Collectors'];
export const findPrefix = (type: unknown) => type === 'Petroglyph' || type === 'Inscription' ? 'PG-' : 'HS-';
/** Damaged, or weathered where people are the threat, comes first. */
export function findPriority(find: Rec): 'High' | 'Medium' | 'Low' {
  const byPeople = listOf(find.threats).some(threat => ['Graffiti', 'Road works', 'Collectors'].includes(threat));
  return find.condition === 'Damaged' || (find.condition === 'Weathered' && byPeople) ? 'High' : find.condition === 'Weathered' || byPeople ? 'Medium' : 'Low';
}
/** The checks of a find in order, starting with the condition it was recorded in. */
export const gotWorse = (find: Rec, checks: Rec[]) => {
  const words = [text(find.firstCondition), ...checks.filter(c => c.findId === find.id).sort((a, b) => text(a.at).localeCompare(text(b.at))).map(c => text(c.condition))];
  return words.length > 1 && CONDITIONS.indexOf(words[words.length - 1]) > CONDITIONS.indexOf(words[words.length - 2]);
};

/* ── Incidents ─────────────────────────────────────────────────────────── */

export const INCIDENT_KINDS = ['Injury', 'Near miss', 'Overdue team', 'Equipment failure', 'Fine'];
export const SEVERITIES = ['Minor', 'Serious', 'Major'];
export interface FixAction { id: string; text: string; owner: string; due: string; doneAt?: string; doneBy?: string }
export const fixesOf = (incident: Rec) => (Array.isArray(incident.actions) ? incident.actions : []) as FixAction[];
export const fixesLate = (incident: Rec, today: string) => fixesOf(incident).filter(fix => !fix.doneAt && fix.due < today);
/** Injuries, overdue teams and equipment failures for every 1,000 hours a person spent in the field. */
export const incidentRate = (incidents: Rec[], hours: number) =>
  hours > 0 ? Math.round(incidents.filter(i => ['Injury', 'Overdue team', 'Equipment failure'].includes(text(i.kind))).length / hours * 10000) / 10 : null;

/* ── Money ─────────────────────────────────────────────────────────────── */

export const LINES = ['Expeditions', 'Equipment', 'Training', 'Insurance'];
/** Money Finance gave the department that no line holds yet. */
export const UNPLANNED = 'Not on a line yet';
export const BUDGET_CHAIN = [HEAD, FINANCE, MAIN];
export interface LineMoney { id: string; line: string; approved: number; committed: number; spent: number; free: number; used: number; status: 'On track' | 'Near limit' | 'Over budget' }
export function budgetLines(source: { lines: Rec[]; missions: Rec[]; equipment: Rec[]; costs: Rec[] }, year: string): LineMoney[] {
  return LINES.map(line => {
    const approved = source.lines.filter(row => row.line === line && text(row.year) === year).reduce((sum, row) => sum + num(row.approved), 0);
    let [committed, spent] = [0, 0];
    for (const mission of source.missions) if ((text(mission.line) || LINES[0]) === line && day(mission.startDate).startsWith(year)) { const money = missionMoney(mission); committed += money.committed; spent += money.spent; }
    if (line === LINES[1]) for (const item of source.equipment) if (item.status === 'Approved' && day(item.decidedAt).startsWith(year)) { if (num(item.paidAmount)) spent += num(item.paidAmount); else if (item.finance !== 'Rejected by Finance') committed += num(item.amount); }
    for (const cost of source.costs) if (cost.line === line && day(cost.date).startsWith(year)) spent += num(cost.amount);
    const taken = committed + spent;
    return { id: line, line, approved, committed, spent, free: approved - taken, used: approved ? taken / approved : taken ? 1 : 0, status: taken > approved ? 'Over budget' : approved && taken / approved >= 0.9 ? 'Near limit' : 'On track' };
  });
}

/* ── Reports ───────────────────────────────────────────────────────────── */

export const SCHEDULES = ['On demand', 'Weekly', 'Monthly', 'Quarterly', 'Yearly'];
export const REPORTS: { name: string; area: 'Missions' | 'Safety' | 'Heritage'; schedule: string }[] = [
  { name: 'Missions summary', area: 'Missions', schedule: 'Monthly' }, { name: 'Safety review', area: 'Safety', schedule: 'Monthly' }, { name: 'Routes and sites', area: 'Missions', schedule: 'Monthly' },
  { name: 'Heritage condition', area: 'Heritage', schedule: 'Quarterly' }, { name: 'Team certificates', area: 'Safety', schedule: 'Weekly' }, { name: 'Management review', area: 'Safety', schedule: 'Yearly' },
];
const EVERY: Record<string, number> = { Weekly: 7, Monthly: 30, Quarterly: 91, Yearly: 365 };
/** A report runs by itself only after somebody has chosen its schedule and owner. */
export const reportDue = (item: Rec, today: string) => !!EVERY[text(item.schedule)] && !!text(item.owner) && gap(day(item.lastRun) || day(item.since) || today, today) >= EVERY[text(item.schedule)];

/** The day in Dubai of a stored moment. */
export const dubaiDate = (value: unknown) => { const at = Date.parse(text(value)); return Number.isNaN(at) ? '' : dubaiDay(at); };
