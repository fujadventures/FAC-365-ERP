import { gap, linesOf, listOf, num, shiftDays, shiftMonths, text, day, type Rec } from '@/lib/exploration-rules';

/*
 * The rules of the Services pages, shared by the server, the daily job, the
 * public check and the screens. Nothing here reads the database or the clock;
 * callers pass both in.
 */

export { day, gap, linesOf, listOf, num, shiftDays, shiftMonths, text, type Rec };
export const plain = (value: unknown) => text(value).toLowerCase().replace(/\s+/g, ' ');
const same = (a: unknown, b: unknown) => !!plain(a) && plain(a) === plain(b);

/* ── Who signs ─────────────────────────────────────────────────────────── */

export const HEAD = 'Services Manager';
export const FINANCE = 'Finance';
export const PAY_WAYS = ['Cash', 'Bank transfer', 'Card', 'Cheque', 'Online'];
export const MAIN = 'General Manager';
export const WAITING = 'Waiting approval';

/* ── Permits ───────────────────────────────────────────────────────────── */

export const PERMIT_TYPES = ['Tour operator', 'Camping', 'Diving', 'Filming', 'Event on site'];
export const EVENT = PERMIT_TYPES[4];
export const CATEGORIES = ['A', 'B', 'C'];
export const ALL_SITES = 'All sites';
export const NOTICE_DAYS = [60, 30, 7];
/** A day or week permit is not renewed, so only long ones become "Renewal due". */
const LONG_PERMIT = 180;
export type PermitStage = 'Draft' | 'Applied' | 'Under review' | 'Waiting payment' | 'Issued' | 'Renewal due' | 'Expired' | 'Suspended' | 'Rejected' | 'Renewed';
export const PERMIT_FLOW = ['Applied', 'Document check', HEAD, 'Invoice paid', 'Issued', 'Renewal'];
/** The old screens used other words for the first steps. */
const OLD_STAGE: Record<string, PermitStage> = { Submitted: 'Applied', Pending: 'Applied', New: 'Applied', Approved: 'Waiting payment', Active: 'Issued', Expired: 'Issued' };

/** The one place that says where a permit stands: the pages, the QR check, the job and the dashboards all ask here. */
export function permitStage(p: Rec, today: string, grace = 0): PermitStage {
  const saved = text(p.status);
  const status = OLD_STAGE[saved] || saved as PermitStage || 'Applied';
  if (!['Issued', 'Suspended'].includes(status)) return status;
  const end = day(p.expiryDate);
  if (end && shiftDays(end, grace) < today) return 'Expired';
  if (status === 'Suspended') return 'Suspended';
  return end && isLong(p) && gap(today, end) <= NOTICE_DAYS[0] ? 'Renewal due' : 'Issued';
}
export const isLong = (p: Rec) => {
  const [from, to] = [day(p.startDate) || day(p.issuedDate) || day(p.submittedDate), day(p.expiryDate)];
  return !!from && !!to && gap(from, to) >= LONG_PERMIT;
};
/** May work today. */
export const permitActive = (p: Rec, today: string, grace = 0) => ['Issued', 'Renewal due'].includes(permitStage(p, today, grace));
export const permitOpen = (p: Rec) => ['Applied', 'Under review', 'Waiting payment'].includes(permitStage(p, ''));
/** The renewal notice that belongs to today: 60, 30 or 7 days before the end. */
export function noticeStage(p: Rec, today: string): number {
  const left = gap(today, day(p.expiryDate));
  if (permitStage(p, today) !== 'Renewal due' || left < 0) return 0;
  return [...NOTICE_DAYS].reverse().find(days => left <= days) || 0;
}
export const typeOf = (p: Rec) => PERMIT_TYPES.includes(text(p.type)) ? text(p.type) : 'Not recorded';
export const permitTitle = (p: Rec) => typeOf(p) === 'Not recorded'
  ? [text(p.category), 'permit'].filter(Boolean).join(' ')
  : [typeOf(p), text(p.subject) || (text(p.category) ? `Category ${text(p.category)}` : '')].filter(Boolean).join(' · ');
export const permitRef = (p: Rec) => text(p.permitNo) || text(p.facRef) || text(p.id);
export const sitesOf = (p: Rec) => listOf(p.sites).join(', ') || 'Not recorded';

/** The papers asked for until the manager saves another list in the fee schedule. */
export const DOCUMENTS: Record<string, string[]> = {
  'Tour operator': ['Trade licence', 'Insurance', 'Guide certificates', 'Safety plan'], Camping: ['Trade licence', 'Insurance', 'Safety plan'], Diving: ['Trade licence', 'Insurance', 'Diving centre certificate', 'Safety plan'],
  Filming: ['Trade licence', 'Insurance', 'Filming plan'], 'Event on site': ['Event plan', 'Insurance', 'Safety plan', 'Site map'],
};
export const VAT: Record<string, { code: string; rate: number }> = {
  'Standard 5%': { code: 'STANDARD', rate: 5 }, 'Zero rated': { code: 'ZERO', rate: 0 }, Exempt: { code: 'EXEMPT', rate: 0 }, 'Outside VAT': { code: 'OUTSIDE', rate: 0 },
};
export const VAT_CHOICES = Object.keys(VAT);
export const withVat = (amount: number, vat: unknown) => Math.round(amount * (100 + (VAT[text(vat)]?.rate || 0))) / 100;
/** The saved rule for a type; one for its category comes before one for every category. */
export const feeRule = (rules: Rec[], type: unknown, category: unknown = '') =>
  rules.find(r => r.type === type && text(r.category) === text(category)) || rules.find(r => r.type === type && !text(r.category));
export const documentsFor = (rules: Rec[], type: unknown): string[] => {
  const saved = rules.find(r => r.type === type && Array.isArray(r.documents));
  return saved ? listOf(saved.documents) : DOCUMENTS[text(type)] || [];
};
export const missingDocuments = (p: Rec, rules: Rec[]) => documentsFor(rules, p.type).filter(name => !listOf(p.papers).includes(name));

/* ── Operators ─────────────────────────────────────────────────────────── */

export const DOCS_SOON = 30;
export type OperatorStage = 'Active' | 'Documents due' | 'Under review' | 'Blocked';
/** The papers of an operator that end soon or have ended, soonest first. */
export function papersDue(o: Rec, today: string): { name: string; until: string }[] {
  return [['Trade licence', o.licenseExpiry], ['Insurance', o.insuranceExpiry]].map(([name, until]) => ({ name: text(name), until: day(until) }))
    .filter(paper => paper.until && gap(today, paper.until) <= DOCS_SOON).sort((a, b) => a.until.localeCompare(b.until));
}
export function operatorStage(o: Rec, today: string): OperatorStage {
  if (o.status === 'Blocked') return 'Blocked';
  if (o.status === 'Under review') return 'Under review';
  return papersDue(o, today).length ? 'Documents due' : 'Active';
}
/** A permit or guide belongs to an operator by its saved link, or by the same company name. */
export const ofOperator = (row: Rec, o: Rec) => row.operatorId ? row.operatorId === o.id : same(row.company ?? row.holder, o.name);
/** Two records of one holder: the same operator, or the same company name. */
export const sameHolder = (a: Rec, b: Rec) => (!!a.operatorId && a.operatorId === b.operatorId) || plain(a.holder ?? a.company) === plain(b.holder ?? b.company);
export const operatorFor = (row: Rec, operators: Rec[]) => operators.find(o => ofOperator(row, o));

/* ── Inspections and violations ────────────────────────────────────────── */

export const CHECKLISTS: Record<string, string[]> = {
  Diving: ['Permit is shown', 'Diving leaders hold a valid certificate', 'Oxygen and first aid kit are on board', 'Group size is within the permit', 'Surface marker is used', 'Guests are briefed and listed'],
  Camping: ['Permit is shown', 'Camp is inside the permitted area', 'Fire point is safe and allowed', 'Waste is collected', 'First aid kit is on site', 'Toilets are arranged'],
  'Guided group': ['Permit is shown', 'Guide holds a valid licence', 'Group size is within the permit', 'First aid kit is carried', 'Guests have water and suitable shoes', 'Group stays on the trail'],
  Filming: ['Permit is shown', 'Crew stays in the permitted area', 'Drone approval is held, if a drone is used', 'No damage to rocks or plants', 'Waste is collected'],
  Event: ['Permit is shown', 'First aid and ambulance plan is in place', 'Entry and exit are controlled', 'Number of guests is within the permit', 'Waste is collected', 'Event stays in the permitted area'],
};
export const CHECKLIST_FOR: Record<string, string> = { 'Tour operator': 'Guided group', Camping: 'Camping', Diving: 'Diving', Filming: 'Filming', 'Event on site': 'Event' };
export const ANSWERS = ['OK', 'Problem', 'Not applicable'];
export interface CheckAnswer { item: string; answer: string }
export const answersOf = (i: Rec) => (Array.isArray(i.answers) ? i.answers : []) as CheckAnswer[];
export const problemsOf = (i: Rec) => answersOf(i).filter(a => a.answer === 'Problem').map(a => a.item);
export const FOLLOW_SOON = 7;
export type InspectionStage = 'Scheduled' | 'Passed' | 'Failed' | 'Follow-up due' | 'Closed';
export const inspectionStage = (i: Rec, today: string): InspectionStage =>
  i.status === 'Failed' && day(i.followUp) && gap(today, day(i.followUp)) <= FOLLOW_SOON ? 'Follow-up due' : (text(i.status) || 'Scheduled') as InspectionStage;
export const SEVERITIES = ['Minor', 'Serious'];
export const REVIEW_AFTER = 2;
/** Violations that still stand from the last 12 months. A fine cancelled in Destinations no longer counts. */
export const violationsNow = (violations: Rec[], today: string) => violations.filter(v => v.status !== 'Cancelled' && day(v.date) > shiftMonths(today, -12));
export const needsReview = (violations: Rec[], today: string) => violationsNow(violations, today).filter(v => v.severity === 'Serious').length >= REVIEW_AFTER;

/** Why a holder should be visited first; an empty list is no special reason. */
export function riskReasons(source: { stage: string; inspections: Rec[]; violations: Rec[]; papers?: number }, today: string): string[] {
  const done = source.inspections.filter(i => i.doneAt).sort((a, b) => text(b.doneAt).localeCompare(text(a.doneAt)));
  const standing = violationsNow(source.violations, today);
  return [
    source.stage === 'Expired' ? 'Permit has expired' : source.stage === 'Suspended' ? 'Permit is suspended' : '',
    standing.length ? `${standing.length} violation${standing.length === 1 ? '' : 's'} in 12 months` : '', done[0]?.result === 'Failed' ? 'Failed the last check' : '', source.papers ? 'Papers have ended or end soon' : '',
    !done.length ? 'Never checked' : day(done[0].doneAt) < shiftMonths(today, -12) ? 'Not checked for a year' : '',
  ].filter(Boolean);
}
const RISK_POINTS: [RegExp, number][] = [[/expired|suspended/, 4], [/violation/, 3], [/Failed/, 3], [/Papers/, 2], [/checked/, 1]];
export const riskScore = (reasons: string[]) => reasons.reduce((total, reason) => total + (RISK_POINTS.find(([rule]) => rule.test(reason))?.[1] || 0), 0);
/** From this score a check counts as chosen from the risk list. */
export const RISK_FROM = 2;

/**
 * Compliance in the last 12 months: papers in date, checks passed, and what
 * violations take away. Only what is on record counts; nothing recorded is null.
 */
export function compliance(o: Rec, inspections: Rec[], violations: Rec[], today: string): number | null {
  const parts: number[] = [];
  const papers = [day(o.licenseExpiry), day(o.insuranceExpiry)].filter(Boolean);
  if (papers.length) parts.push(papers.filter(until => until >= today).length / 2 * 100);
  const done = inspections.filter(i => i.doneAt && day(i.doneAt) > shiftMonths(today, -12));
  if (done.length) parts.push(done.filter(i => i.result === 'Passed').length / done.length * 100);
  const standing = violationsNow(violations, today);
  if (standing.length || done.length) parts.push(Math.max(0, 100 - standing.reduce((total, v) => total + (v.severity === 'Serious' ? 50 : 20), 0)));
  return parts.length ? Math.round(parts.reduce((total, n) => total + n, 0) / parts.length) : null;
}

/* ── Guides ────────────────────────────────────────────────────────────── */

export const LANGUAGES = ['Arabic', 'English', 'Hindi', 'Malayalam', 'Urdu', 'Bengali', 'Tagalog', 'Russian', 'French', 'German', 'Spanish', 'Italian', 'Chinese'];
export const AID_LEVELS = ['First aid', 'WFA', 'WFR', 'EFR'];
export const TRAINING_HOURS = 12;
export type GuideStage = 'Licensed' | 'Renewal due' | 'Suspended' | 'Applied' | 'Rejected';
/** Why a licence is paused; the first aid and the licence itself are read from their dates, so it opens again by itself. */
export function pauseReason(g: Rec, today: string): string {
  if (g.status === 'Suspended') return text(g.suspendReason) || 'Suspended by the manager';
  if (!['Licensed', 'Approved', 'Expired'].includes(text(g.status))) return '';
  const [aid, end] = [day(g.aidUntil), day(g.expiryDate)];
  return !aid ? 'First aid certificate is not recorded' : aid < today ? 'First aid certificate has ended' : !end || end < today ? 'The licence has ended' : '';
}
export function guideStage(g: Rec, today: string): GuideStage {
  if (g.status === 'Rejected') return 'Rejected';
  if (pauseReason(g, today)) return 'Suspended';
  if (!['Licensed', 'Approved'].includes(text(g.status))) return 'Applied';
  return gap(today, day(g.expiryDate)) <= NOTICE_DAYS[0] ? 'Renewal due' : 'Licensed';
}
export const hoursThisYear = (guide: unknown, hours: Rec[], year: string) => hours.filter(h => h.guideId === guide && day(h.date).startsWith(year)).reduce((total, h) => total + num(h.hours), 0);

/* ── Invoices ──────────────────────────────────────────────────────────── */

export type InvoiceStage = 'With Finance' | 'Sent' | 'Part paid' | 'Overdue' | 'Paid' | 'Refunded' | 'Cancelled';
/** A Finance invoice in the words of the Fees page. A draft has not reached the customer yet. */
export function invoiceStage(i: Rec, today: string): InvoiceStage {
  const status = text(i.status);
  if (i.refundedAt) return 'Refunded';
  if (status === 'Paid' || status === 'Cancelled') return status;
  if (status === 'Draft' || !status) return 'With Finance';
  if (day(i.dueDate) && day(i.dueDate) < today) return 'Overdue';
  return status === 'Partial' ? 'Part paid' : 'Sent';
}
export const invoiceLive = (i: Rec | undefined) => !!i && !['Cancelled', 'Refunded'].includes(invoiceStage(i, ''));
export const balanceOf = (i: Rec) => ['Paid', 'Cancelled', 'Draft'].includes(text(i.status)) ? 0 : Math.max(0, Math.round((num(i.totalAmount) - num(i.paidAmount)) * 100) / 100);

/* ── Government requests ───────────────────────────────────────────────── */

export const AUTHORITIES = ['Municipality', 'Police', 'Civil Defence', 'Tourism', 'Environment', 'Ministry'];
export type RequestStage = 'Received' | 'In progress' | 'Waiting sign-off' | 'Answered' | 'Late';
const AT_SIGNATURE = ['Pending Manager Approval', 'Resubmitted', 'New'];
const LETTER_GONE = ['Sent', 'Completed'];
export const letterSent = (letter: Rec | undefined) => !!letter && (LETTER_GONE.includes(text(letter.status)) || !!text(letter.sentDate));
/** The reply letter in Administration decides whether a request waits for a signature and when it is answered. */
export function requestStage(r: Rec, letter: Rec | undefined, today: string): RequestStage {
  if (letterSent(letter) || day(r.completedDate) || ['Completed', 'Answered'].includes(text(r.status))) return 'Answered';
  if (day(r.due) && day(r.due) < today) return 'Late';
  if (letter && AT_SIGNATURE.includes(text(letter.status))) return 'Waiting sign-off';
  return letter || ['In progress', 'In Review', 'Assigned'].includes(text(r.status)) ? 'In progress' : 'Received';
}
export const answeredOn = (r: Rec, letter: Rec | undefined) => letterSent(letter) ? day(letter!.sentDate) || day(letter!.date) : day(r.completedDate);
export function letterText(letter: Rec | undefined): string {
  if (!letter) return '—';
  const status = text(letter.status);
  const words = letterSent(letter) ? 'sent' : AT_SIGNATURE.includes(status) ? 'waiting for signature' : status === 'Approved' ? 'signed, ready to send' : status === 'Returned for Correction' ? 'returned' : status.toLowerCase() || 'draft';
  return `${text(letter.letterNo) || 'Letter'} · ${words}`;
}

/* ── Complaints and feedback ───────────────────────────────────────────── */

export const KINDS = ['Complaint', 'Suggestion', 'Compliment'];
export const CHANNELS = ['Phone', 'Email', 'Website', 'Walk-in', 'Happiness meter'];
export const REPLY_DAYS = 3;
export type FeedbackStage = 'New' | 'Investigating' | 'Replied' | 'Closed' | 'Late';
export const kindOf = (f: Rec) => KINDS.includes(text(f.kind)) ? text(f.kind) : /suggest/i.test(text(f.category)) ? 'Suggestion' : 'Complaint';
export function feedbackStage(f: Rec, today: string): FeedbackStage {
  const status = text(f.status);
  if (status === 'Closed') return 'Closed';
  if (day(f.repliedAt) || status === 'Replied') return 'Replied';
  if (day(f.due) && day(f.due) < today) return 'Late';
  return ['Investigating', 'Investigation', 'Assigned'].includes(status) ? 'Investigating' : 'New';
}
export const METER_CHANNELS = ['Online portal', 'Front desk', 'Phone', 'On site'];
/** Happy faces among all faces, or null when nobody pressed one. */
export function happyShare(rows: Rec[]): number | null {
  const total = rows.reduce((n, row) => n + num(row.happy) + num(row.neutral) + num(row.unhappy), 0);
  return total ? rows.reduce((n, row) => n + num(row.happy), 0) / total : null;
}
export const meterSince = (rows: Rec[], today: string, days = 30) => rows.filter(row => day(row.date) > shiftDays(today, -days) && day(row.date) <= today);

/* ── Service standards ─────────────────────────────────────────────────── */

export interface Service { id: string; name: string; days: number; page: string }
export const SERVICES: Service[] = [
  { id: 'permit', name: 'Issue a tour operator permit', days: 5, page: '/services/permits' }, { id: 'renewal', name: 'Renew a permit', days: 2, page: '/services/permits' }, { id: 'guide', name: 'Register a guide', days: 3, page: '/services/guides' },
  { id: 'event', name: 'Event on site permit', days: 7, page: '/services/permits' }, { id: 'complaint', name: 'Reply to a complaint', days: REPLY_DAYS, page: '/services/complaints' },
];
/** Which published service a permit belongs to. The other types have no published standard. */
export const serviceOf = (p: Rec) => p.renewalOf ? 'renewal' : p.type === PERMIT_TYPES[0] ? 'permit' : p.type === EVENT ? 'event' : '';
export const MEETS = 0.9;
export const BELOW = 0.7;
export type ServiceStage = 'Meets standard' | 'Below standard' | 'Failing' | 'Not measured';
export function serviceStage(taken: number[], target: number): ServiceStage {
  if (!taken.length) return 'Not measured';
  const share = taken.filter(n => n <= target).length / taken.length;
  return share >= MEETS ? 'Meets standard' : share >= BELOW ? 'Below standard' : 'Failing';
}
export interface ServiceResult extends Service { target: number; count: number; actual: number | null; onTime: number | null; happy: number | null; mystery: number | null; status: ServiceStage; fix: string; fixOwner: string; fixDue: string }

/* ── Money ─────────────────────────────────────────────────────────────── */

export const LINES = ['Permits office', 'Inspections', 'Systems'];
export const LINE_CATEGORY: Record<string, string> = { 'Permits office': 'Operating', Inspections: 'Operating', Systems: 'Maintenance' };
/** Money Finance gave the department that no line holds yet. */
export const UNPLANNED = 'Not on a line yet';
export const BUDGET_CHAIN = [HEAD, FINANCE, MAIN];
export interface LineMoney { id: string; line: string; approved: number; committed: number; spent: number; free: number; used: number; status: 'On track' | 'Near limit' | 'Over budget' }
export function budgetLines(source: { lines: Rec[]; purchases: Rec[]; costs: Rec[] }, year: string): LineMoney[] {
  return LINES.map(line => {
    const approved = source.lines.filter(row => row.line === line && text(row.year) === year).reduce((sum, row) => sum + num(row.approved), 0);
    let [committed, spent] = [0, 0];
    for (const item of source.purchases) if (item.line === line && day(item.date).startsWith(year)) { if (item.finance === 'Paid') spent += num(item.paidAmount); else if (item.finance !== 'Rejected by Finance') committed += num(item.amount); }
    for (const cost of source.costs) if (cost.line === line && day(cost.date).startsWith(year)) spent += num(cost.amount);
    const taken = committed + spent;
    return { id: line, line, approved, committed, spent, free: approved - taken, used: approved ? taken / approved : taken ? 1 : 0, status: taken > approved ? 'Over budget' : approved && taken / approved >= 0.9 ? 'Near limit' : 'On track' };
  });
}

/* ── Settings ──────────────────────────────────────────────────────────── */

/** `grace`: days a holder may still work after the last day. None until the manager sets it. */
export const SETTINGS = { grace: 0 };
export type ServicesSettings = typeof SETTINGS;
