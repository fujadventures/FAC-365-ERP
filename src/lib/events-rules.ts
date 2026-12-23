/*
 * The rules of the Events pages, shared by the server and the screens. The
 * stored status words stay the ones the dashboards, Finance and the approval
 * chain already use; the functions here turn them into the design's words.
 */

export type Rec = Record<string, unknown>;

export const EVENT_KINDS = ['Camp', 'Family day', 'Trek', 'Competition', 'Cultural', 'Community'];
export const TASK_AREAS = ['Logistics', 'Safety', 'Catering', 'Media', 'Registration', 'Reporting'];
export const TICKETS = ['Adult', 'Child', 'Family', 'VIP'];
export const VENUE_OWNERS = ['FAC', 'Municipality', 'Tourism', 'Private'];
export const SERVICES = ['Catering', 'Tents', 'Sound', 'Security', 'Transport', 'Medical', 'Printing'];
export const SPLIT = ['Catering', 'Venue', 'Logistics', 'Safety', 'Media', 'Other'];
export const LEVELS = ['Low', 'Medium', 'High'];
export const FUNCTIONS = ['Catering', 'Set-up', 'Security', 'Media'];
export const SPONSOR_TIERS = ['Platinum', 'Gold', 'Silver', 'Bronze', 'Supporting'];
export const FORMATS = ['Online', 'Paper', 'Phone'];
export const PAYMENTS = ['Cash', 'Card', 'Bank transfer', 'Free ticket'];
export const SCHEDULES = ['On demand', 'Weekly', 'Monthly', 'After each event'];
export const REPORTS = ['Budget vs actual', 'Registrations and no-shows', 'Sponsor report'];
export const FINANCE_REVIEW = ['Always', 'Above AED 20K'];
export const CHAIN = ['Marketing Manager', 'Finance Manager', 'Main Manager'];

/** Days each authority needs before the event. A permit is applied for at least this long before. */
export const LEAD_DAYS: Record<string, number> = {
  'Department of Tourism': 21, 'Civil Defence': 14, 'Fujairah Police': 14, 'Environment Authority': 10, Municipality: 7,
};
export const REPORT_DUE_DAYS = 7;

export const SETTINGS = { financeReview: 'Always', gmAbove: 50000, defaultCapacity: 100, waitlistOn: true };
export type EventSettings = typeof SETTINGS;

export const num = (value: unknown) => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
const word = (value: unknown) => String(value ?? '').trim();
const day = (value: unknown) => word(value).slice(0, 10);
export const shiftDays = (date: unknown, days: number) => {
  const time = Date.parse(day(date));
  return Number.isNaN(time) ? '' : new Date(time + days * 86400000).toISOString().slice(0, 10);
};
const total = (rows: Rec[], of: (row: Rec) => number) => rows.reduce((sum, row) => sum + of(row), 0);

/* ── Events ────────────────────────────────────────────────────────────── */

export function eventStage(event: Rec): string {
  const status = word(event.status);
  if (/cancel|archiv/i.test(status)) return 'Cancelled';
  if (event.operationalStatus === 'Completed' || ['Completed', 'Post-Event Review', 'Closed'].includes(status)) return 'Completed';
  if (['In Progress', 'Live'].includes(status)) return 'Live';
  if (event.approvalStatus === 'Pending Review') return 'In approval';
  return event.approvalStatus === 'Approved' ? 'Approved' : 'Proposal';
}
export const isRunning = (event: Rec) => ['Approved', 'Live'].includes(eventStage(event));
export const lastDay = (event: Rec) => day(event.endDate) || day(event.startDate);

/** Who must act now on an event in approval. `revision` is a budget Finance has sent for release. */
export const approvalSeat = (event: Rec, revision: boolean) => event.approvalStage === 'Finance Review' ? (revision ? 'Main Manager' : 'Finance Manager') : 'Marketing Manager';

/* ── Tasks ─────────────────────────────────────────────────────────────── */

export function taskStage(task: Rec, tasks: Rec[] = [], today = ''): string {
  const status = word(task.status).toLowerCase();
  if (/complete|done|cancel/.test(status)) return 'Done';
  if (status === 'blocked') return 'Blocked';
  // A late task holds up whatever waits for it.
  const before = tasks.find(other => other.id === task.dependencies);
  if (before && today && !/complete|done|cancel/i.test(word(before.status)) && day(before.dueDate) && day(before.dueDate) < today) return 'Blocked';
  return /progress|review/.test(status) ? 'In progress' : 'To do';
}

/** Whether making `from` wait for `to` would close a circle. */
export function dependsInCircle(tasks: Rec[], from: string, to: string): boolean {
  const seen = new Set<string>();
  for (let next = to; next && !seen.has(next); next = word(tasks.find(task => task.id === next)?.dependencies)) {
    if (next === from) return true;
    seen.add(next);
  }
  return false;
}

/* ── Proposals ─────────────────────────────────────────────────────────── */

export function requestStage(request: Rec): string {
  const status = word(request.status);
  if (status === 'Returned for Revision') return 'Returned';
  if (status === 'Under Review') return 'Under review';
  if (status === 'Converted') return 'Approved';
  if (status === 'Cancelled') return 'Rejected';
  return status || 'Submitted';
}

/* ── Registrations ─────────────────────────────────────────────────────── */

export const checkedIn = (row: Rec) => /checked.?in|attended|present/i.test(word(row.attendanceStatus)) || !!word(row.checkInTime);
export function guestStage(row: Rec, event?: Rec, today = ''): string {
  const status = word(row.registrationStatus);
  if (/cancel/i.test(status)) return 'Cancelled';
  if (checkedIn(row)) return 'Checked in';
  if (/wait/i.test(status)) return 'Waitlist';
  if (/no.?show/i.test(status) || (event && today && lastDay(event) && lastDay(event) < today)) return 'No-show';
  return 'Registered';
}
export const partyOf = (row: Rec) => Math.max(1, num(row.people));
export const dueOf = (row: Rec) => num(row.price) * (word(row.ticket) === 'Family' ? 1 : partyOf(row));
export const unpaid = (row: Rec) => Math.max(0, dueOf(row) - num(row.paidAmount));
/** Holds a place: registered or already in. */
const holdsPlace = (row: Rec) => !/cancel|wait|no.?show/i.test(word(row.registrationStatus));
export const placesTaken = (rows: Rec[]) => total(rows.filter(holdsPlace), partyOf);
export const capacityOf = (event: Rec, settings: EventSettings) => num(event.maxCapacity) || num(event.expectedCapacity) || settings.defaultCapacity;

/**
 * Why a guest cannot get a place, or '' when there is room. `rows` are the other
 * registrations of the same event; the ticket type and the time slot can each
 * have a limit of their own.
 */
export function noRoom(guest: Rec, rows: Rec[], capacity: number, types: Rec[], slots: Rec[]): string {
  const others = rows.filter(row => row.id !== guest.id && holdsPlace(row));
  const party = partyOf(guest);
  if (placesTaken(others) + party > capacity) return 'The event is full';
  const type = types.find(item => item.name === guest.ticket);
  if (num(type?.limit) && placesTaken(others.filter(row => row.ticket === guest.ticket)) + party > num(type?.limit)) return `${guest.ticket} tickets are sold out`;
  const slot = slots.find(item => item.id === guest.slotId);
  if (slot && placesTaken(others.filter(row => row.slotId === slot.id)) + party > num(slot.capacity)) return `The ${slot.name} slot is full`;
  return '';
}

/* ── Venues ────────────────────────────────────────────────────────────── */

export const bookingOpen = (booking: Rec) => !/cancel|reject|return/i.test(word(booking.status));
export const bookingFrom = (booking: Rec) => day(booking.setupStart) || day(booking.startDate);
export const bookingTo = (booking: Rec) => [day(booking.endDate) || day(booking.startDate), day(booking.dismantlingEnd)].sort().pop() || '';
export function bookingStage(booking: Rec, today: string): string {
  if (!bookingOpen(booking)) return 'Cancelled';
  if (!/approved|confirmed|completed/i.test(word(booking.status))) return 'Requested';
  return bookingTo(booking) < today ? 'Used' : 'Booked';
}
/** An open booking of the same venue on any of the same days, set-up days included. */
export const clashOf = (bookings: Rec[], venueId: string, from: string, to: string, except = '') =>
  bookings.find(row => row.venueId === venueId && row.id !== except && bookingOpen(row) && bookingFrom(row) <= to && bookingTo(row) >= from);
export function venueStage(venue: Rec, bookings: Rec[], today: string): string {
  if (!['', 'active', 'available'].includes(word(venue.status).toLowerCase())) return 'Closed';
  const mine = bookings.filter(row => row.venueId === venue.id && bookingTo(row) >= today);
  if (mine.some(row => bookingStage(row, today) === 'Booked' && bookingFrom(row) <= today)) return 'Booked';
  return mine.some(row => bookingStage(row, today) === 'Requested') ? 'Requested' : 'Available';
}
export const venueOwner = (venue: Rec) => word(venue.owner) || (/internal/i.test(word(venue.internalExternal)) ? 'FAC' : 'Private');
/** Booked days of a venue from `from` for `days` days. */
export function bookedDays(venueId: unknown, bookings: Rec[], from: string, days: number): number {
  const mine = bookings.filter(row => row.venueId === venueId && bookingOpen(row));
  return Array.from({ length: days }, (_, i) => shiftDays(from, i)).filter(date => mine.some(row => bookingFrom(row) <= date && bookingTo(row) >= date)).length;
}
export const bookingCost = (booking: Rec, venue?: Rec) => {
  const span = Math.round((Date.parse(bookingTo(booking)) - Date.parse(bookingFrom(booking))) / 86400000) + 1;
  return num(venue?.rentalCost) * (span > 0 ? span : 1);
};

/* ── Purchases ─────────────────────────────────────────────────────────── */

export interface Quote { vendor: string; amount: number }
export const quotesOf = (row: Rec): Quote[] => (Array.isArray(row.quotes) ? row.quotes as Quote[] : []).filter(q => q && word(q.vendor));
export const cheapest = (row: Rec) => quotesOf(row).reduce<Quote | null>((best, q) => !best || q.amount < best.amount ? q : best, null);

/** The people a purchase of this size must pass, in order. */
export function purchaseChain(amount: number, settings: EventSettings): string[] {
  return CHAIN.filter(seat => seat === 'Marketing Manager'
    || (seat === 'Finance Manager' && (settings.financeReview === 'Always' || amount > 20000 || amount > settings.gmAbove))
    || (seat === 'Main Manager' && amount > settings.gmAbove));
}

/** Where a purchase stands. `request` is Finance's own requisition for it, `order` the LPO raised on that. */
export function purchaseStage(row: Rec, request?: Rec, order?: Rec): { status: string; stage: string } {
  const status = word(row.status);
  if (order && !order.voided) {
    if (/^(paid|payment completed|completed)$/i.test(word(order.paymentStatus))) return { status: 'Settled', stage: 'Paid by Finance' };
    if (order.invoiced) return { status: 'Invoiced', stage: 'Finance pays the invoice' };
    return { status: 'LPO issued', stage: `LPO ${word(order.number)}` };
  }
  if (request && /reject|cancel/i.test(word(request.status))) return { status: 'Rejected', stage: 'Finance' };
  if (request && word(request.poRef)) return { status: 'LPO issued', stage: `LPO ${word(request.poRef)}` };
  if (request) return { status: 'Waiting approval', stage: 'Finance raises the LPO' };
  if (status === 'Rejected') return { status, stage: 'Closed' };
  if (status === 'Approved') return { status: 'Waiting approval', stage: 'Send to Finance' };
  if (status === 'Waiting approval') return { status, stage: word(row.waitingFor) || 'Marketing Manager' };
  return { status: 'Quotes requested', stage: status === 'Returned' ? 'Returned for changes' : 'Collecting quotes' };
}

/* ── Money ─────────────────────────────────────────────────────────────── */

export interface EventMoney {
  eventId: string; budget: number; allocated: boolean; released: boolean; waitingRelease: boolean; closed: boolean;
  spent: number; committed: number; reserved: number; available: number; lpoFree: number; open: number; blockers: string[];
}
/** What the event will have cost when everything already asked for is paid. */
export const forecastOf = (m: EventMoney) => m.spent + m.committed + m.reserved + m.open;
export const usedShare = (m: EventMoney) => { const used = m.spent + m.committed; return m.budget ? used / m.budget : used ? 1 : 0; };
export function moneyStatus(m: EventMoney): string {
  if (m.closed) return 'Closed';
  if (forecastOf(m) > m.budget) return 'Over budget';
  return m.budget && forecastOf(m) / m.budget >= 0.9 ? 'Watch' : 'On track';
}

export interface Deliverable { text: string; due?: string; done?: boolean }
export const deliverablesOf = (row: Rec): Deliverable[] => Array.isArray(row.deliverables) ? row.deliverables as Deliverable[] : [];

/* ── Safety ────────────────────────────────────────────────────────────── */

export function permitStage(permit: Rec): string {
  const approval = word(permit.approvalStatus);
  const sent = word(permit.submissionStatus);
  if (/^approved$/i.test(approval)) return 'Approved';
  if (/reject/i.test(approval)) return 'Rejected';
  if (/waiting|review/i.test(sent)) return 'Waiting authority';
  return /applied|submitted/i.test(sent) ? 'Applied' : 'Not started';
}
export const leadDays = (authority: unknown) => LEAD_DAYS[word(authority)] ?? 14;
/** The last day to apply: the day the permit is needed, less the authority's own time. */
export const applyBy = (permit: Rec, event?: Rec) => shiftDays(day(permit.neededBy) || event?.startDate, -leadDays(permit.issuingAuthority));
export const lateToApply = (permit: Rec, event: Rec | undefined, today: string) => { const by = applyBy(permit, event); return permitStage(permit) === 'Not started' && !!by && by < today; };

const level = (value: unknown) => LEVELS.findIndex(name => name.toLowerCase() === word(value).toLowerCase()) + 1;
export const riskScore = (risk: Rec) => level(risk.likelihood) * level(risk.impact) || num(risk.riskScore);
export const riskLevel = (score: number) => score >= 6 ? 'High' : score >= 3 ? 'Medium' : 'Low';
export const riskStage = (risk: Rec) => /mitigat|closed|accept|control/i.test(word(risk.status)) ? 'Controlled' : 'Open risk';
export const incidentOpen = (incident: Rec) => !/closed|resolved/i.test(word(incident.status));

/** What still stops an event from going live: every permit approved, every high risk controlled. */
export function liveBlockers(eventId: unknown, permits: Rec[], risks: Rec[]): string[] {
  return [
    ...permits.filter(row => row.eventId === eventId && permitStage(row) !== 'Approved').map(row => `${/permit/i.test(word(row.permitType)) ? word(row.permitType) : `${word(row.permitType)} permit`} is ${permitStage(row).toLowerCase()}`),
    ...risks.filter(row => row.eventId === eventId && riskScore(row) >= 6 && (riskStage(row) !== 'Controlled' || !word(row.preventiveControls))).map(row => `High risk without a control: ${word(row.description)}`),
  ];
}

/* ── After the event ───────────────────────────────────────────────────── */

export const reportDue = (event: Rec) => shiftDays(lastDay(event), REPORT_DUE_DAYS);
export const surveyStage = (survey: Rec, today: string) => day(survey.opensOn) > today ? 'Scheduled' : survey.closedAt || (day(survey.closesOn) && day(survey.closesOn) < today) ? 'Ready' : 'Collecting';
