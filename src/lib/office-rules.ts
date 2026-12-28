import { isGeneralManager, isSystemAdministrator, normalizeAccess } from '@/lib/access-policy';
import { canApproveLetters, handlesLetters, type LetterPerson } from '@/lib/letter-rules';
import { departmentOf } from '@/lib/org-rules';
import type { AdminMeeting } from '@/types';

/*
 * Administration: the rules of directives, decisions, circulars, committees, rooms, visitors,
 * travel, gifts, contracts and contacts. The pages use them to show their buttons and the
 * server uses them to check every change, so the two always agree.
 */

export type OfficeKind = 'directive' | 'paper' | 'committee' | 'room' | 'booking' | 'visit' | 'trip' | 'gift' | 'contract' | 'contact' | 'hold' | 'disposal' | 'rule' | 'search' | 'template' | 'auto';
export type OfficeRow = Record<string, unknown> & { id: string; code: string; createdAt: string };
export type Person = LetterPerson & { username: string; name: string };

export const text = (v: unknown) => (v === null || v === undefined ? '' : String(v)).trim();
export const listOf = (v: unknown): string[] => (Array.isArray(v) ? v.map(text) : text(v).split(',')).map(x => x.trim()).filter(Boolean);
const same = (a: unknown, b: unknown) => !!normalizeAccess(a) && normalizeAccess(a) === normalizeAccess(b);
export const isMe = (who: { username?: string | null; name?: string | null } | null | undefined, id: unknown) => same(id, who?.username) || same(id, who?.name);

/** Administration staff, the General Manager and the system administrator. */
export const inOffice = handlesLetters;
/** The Administration manager, the General Manager and the system administrator. */
export const headOfOffice = canApproveLetters;
export const isManager = (who?: LetterPerson | null) => ['manager', 'admin', 'super admin'].includes(normalizeAccess(who?.role));
/** Decisions and circulars carry the General Manager's name; the system administrator may help out. */
export const signsPapers = (who?: LetterPerson | null) => isGeneralManager(who) || isSystemAdministrator(who);

/* ── Dates ─────────────────────────────────────────────────────────────── */

export const daysTo = (day: unknown, today: string) => { const n = Math.round((Date.parse(text(day).slice(0, 10)) - Date.parse(today)) / 86400000); return Number.isFinite(n) ? n : null; };
/** How much of the time between two days is used, 0 to 1 and more. */
export function timeUsed(from: unknown, due: unknown, today: string): number | null {
  const start = Date.parse(text(from).slice(0, 10)), end = Date.parse(text(due).slice(0, 10)), now = Date.parse(today);
  if (![start, end, now].every(Number.isFinite)) return null;
  return end <= start ? (now >= end ? 1 : 0) : (now - start) / (end - start);
}
/** The reminder that is due: 40, 80 or 100 percent of the time. */
export const reminderMark = (used: number | null) => (used === null ? 0 : used >= 1 ? 100 : used >= 0.8 ? 80 : used >= 0.4 ? 40 : 0);

/* ── Directives ────────────────────────────────────────────────────────── */

export const DIRECTIVE_FACES = ['New', 'In progress', 'Late', 'Waiting for closing', 'Closed', 'Cancelled'] as const;
export const directiveOpen = (r: OfficeRow) => ['New', 'In progress'].includes(text(r.status));
export function directiveFace(r: OfficeRow, today: string): (typeof DIRECTIVE_FACES)[number] {
  const s = text(r.status);
  if (s === 'Done') return 'Waiting for closing';
  if (s === 'Closed' || s === 'Cancelled') return s;
  return text(r.due) && text(r.due) < today ? 'Late' : s === 'In progress' ? 'In progress' : 'New';
}
/** Who asked closes it. The General Manager may close every one. */
export const closesDirective = (r: OfficeRow, who?: LetterPerson | null) => isMe(who, r.asker) || signsPapers(who);
export const worksOnDirective = (r: OfficeRow, who?: LetterPerson | null) => isMe(who, r.owner);

/* ── Decisions and circulars ───────────────────────────────────────────── */

export const PAPER_TYPES = ['Circular', 'Decision', 'Committee decision'] as const;
export const EVERYBODY = 'All staff', MANAGERS = 'Managers';
export function paperFace(r: OfficeRow, today: string): string {
  const s = text(r.status);
  if (s !== 'In force') return s;
  return text(r.until) && text(r.until) < today ? 'Ended' : text(r.from) > today ? 'Starts later' : 'In force';
}
/** The people a circular is for: everybody, the managers, departments or named people. */
export function isFor(audience: unknown, who?: LetterPerson | null): boolean {
  if (!who) return false;
  return listOf(audience).some(one => one === EVERYBODY || (one === MANAGERS && isManager(who)) || isMe(who, one)
    || (!!departmentOf(one) && departmentOf(one)?.module === departmentOf(who.dept)?.module));
}
export const mayReadPaper = (r: OfficeRow, who?: LetterPerson | null) =>
  inOffice(who) || isMe(who, r.createdBy) || (['In force', 'Replaced', 'Ended'].includes(text(r.status)) && isFor(r.audience, who));

/* ── Rooms ─────────────────────────────────────────────────────────────── */

export const minutesOf = (time: unknown) => { const m = /^(\d{1,2}):(\d{2})/.exec(text(time)); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
export const timeText = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
export interface Slot { id: string; room: string; date: string; from: number; to: number; title: string; kind: 'meeting' | 'booking' | 'visit' }
const HOUR = 60;
export const meetingSlot = (m: AdminMeeting): Slot | null => {
  const from = minutesOf(m.time);
  return from === null || !m.date || !text(m.location) || m.status === 'Cancelled' ? null : { id: m.id, room: text(m.location), date: m.date, from, to: Math.max(from + 15, minutesOf(m.endTime) ?? from + HOUR), title: m.confidential ? 'Busy' : m.title, kind: 'meeting' };
};
export const recordSlot = (r: OfficeRow, kind: 'booking' | 'visit'): Slot | null => {
  const from = minutesOf(r.start);
  if (from === null || !text(r.room) || ['Cancelled', 'Declined', 'Did not come'].includes(text(r.status))) return null;
  return { id: r.id, room: text(r.room), date: text(r.date), from, to: minutesOf(r.end) ?? from + (Number(r.minutes) || HOUR), title: text(r.title || r.subject), kind };
};
/** What already stands in this room at this time. */
export const clashWith = (slots: Slot[], one: Pick<Slot, 'room' | 'date' | 'from' | 'to'> & { id?: string }) =>
  slots.find(s => s.id !== one.id && same(s.room, one.room) && s.date === one.date && s.from < one.to && one.from < s.to) ?? null;
export function freeTimes(slots: Slot[], room: string, date: string, minutes: number, from = 8 * 60, to = 15 * 60): string[] {
  const out: string[] = [];
  for (let t = from; t + minutes <= to; t += 30) if (!clashWith(slots, { room, date, from: t, to: t + minutes })) out.push(timeText(t));
  return out;
}

/* ── Visitors, travel, contracts ───────────────────────────────────────── */

export const VISIT_FACES = ['Waiting', 'Confirmed', 'Here now', 'Finished', 'Did not come', 'Declined', 'Cancelled'] as const;
export const hosts = (r: OfficeRow, who?: LetterPerson | null) => isMe(who, r.host);
export const TRIP_FACES = ['To answer', 'Accepted', 'Finished', 'Declined'] as const;
/** What must be ready before somebody travels. */
export const TRIP_ITEMS = ['Car and driver', 'Hotel', 'Speech', 'Cover', 'Gift', 'Papers'] as const;
export const CONTRACT_TYPES = ['Contract', 'MoU', 'Licence', 'Insurance', 'Certificate'] as const;
export function contractFace(r: OfficeRow, today: string): string {
  if (text(r.status) === 'Ended') return 'Ended';
  const left = daysTo(r.end, today);
  if (left !== null && left < 0) return 'Expired';
  if (text(r.status) === 'Renewal') return 'In renewal';
  return left !== null && left <= (Number(r.notice) || 60) ? 'Ending soon' : 'In force';
}
export const RENEWAL_STEPS = ['Started', 'Papers', 'Sent', 'Renewed'] as const;

/* ── Meetings ──────────────────────────────────────────────────────────── */

/** A confidential meeting is for the people in it, its organiser, and the managers who run the centre. */
export const mayReadMeeting = (m: Partial<AdminMeeting>, who?: LetterPerson | null) =>
  !m.confidential || headOfOffice(who) || [m.organizer, m.chairperson, m.createdBy, ...(m.participants ?? [])].some(one => isMe(who, one));

/* ── What the ERP does by itself ───────────────────────────────────────── */

export const RULES = [
  { key: 'reply-date', when: 'A letter is given to somebody', does: 'Set the reply date: 5 working days, 2 when it is high or urgent' },
  { key: 'letter-remind', when: '40, 80 and 100% of the reply time', does: 'Remind the person; at 100% tell the manager too' },
  { key: 'link-reply', when: 'A reply is sent', does: 'Link both letters and close the first one' },
  { key: 'proof', when: 'No proof 3 days after sending', does: 'Ask Administration for the stamped copy' },
  { key: 'directive-remind', when: 'A directive comes near its date', does: 'Remind the person; when it is late tell who asked' },
  { key: 'renewal', when: 'A contract or licence is ending', does: 'Tell its owner at the notice date, 30 and 7 days before' },
  { key: 'circular-remind', when: 'A circular is not read', does: 'Remind the person every 2 days' },
  { key: 'action-remind', when: 'A meeting action is due', does: 'Remind the person on the day before and when it is late' },
  { key: 'document-end', when: 'A document is about to expire', does: 'Tell Administration 30 and 7 days before' },
] as const;
export type RuleKey = (typeof RULES)[number]['key'];
export const ruleOn = (rules: OfficeRow[], key: RuleKey) => rules.find(r => r.id === `rule:${key}`)?.on !== false;
