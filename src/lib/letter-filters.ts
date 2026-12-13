'use client';

/**
 * Advanced letter filtering engine — shared by the Incoming and Outgoing
 * letter views in OfficialLetters.tsx.
 *
 * Everything here is pure and deterministic so it can be unit-tested without
 * a DOM. Dates are compared by calendar day (local time) so "Today",
 * "This Week" etc. respect the user's timezone rather than UTC.
 */

import type { AdvancedLetter } from '@/types';

export type LetterDirection = 'All' | 'Incoming' | 'Outgoing';

export type DatePreset = 'any' | 'today' | 'week' | 'month' | 'year' | 'custom';

export interface LetterFilters {
  /** Free-text search: letter no, subject, sender, recipient, keywords, dept, assignee. */
  q: string;
  direction: LetterDirection;
  status: string;
  priority: string;
  dept: string;
  assignTo: string;
  /** '' = any; 'yes' = confidential only; 'no' = non-confidential only. */
  confidential: 'any' | 'yes' | 'no';
  datePreset: DatePreset;
  dateFrom: string; // YYYY-MM-DD, only meaningful for datePreset === 'custom'
  dateTo: string;   // YYYY-MM-DD, only meaningful for datePreset === 'custom'

  // ── Extended facets ──
  /** Letter type field: 'Internal' | 'External'. '' = any. */
  letterType: string;
  /** Author of the letter (username). '' = anyone. */
  createdBy: string;
  /** '' = any; 'yes' = has attachments; 'no' = has none. */
  hasAttachment: 'any' | 'yes' | 'no';
  /** '' = any; 'yes' = signed; 'no' = unsigned. */
  signed: 'any' | 'yes' | 'no';
  /** '' = any; 'yes' = has a due date; 'no' = no due date. */
  hasDueDate: 'any' | 'yes' | 'no';
  /** '' = any; 'yes' = due date passed and not completed; 'no' = not overdue. */
  overdue: 'any' | 'yes' | 'no';
  /** '' = any; 'yes' = archived; 'no' = active (not archived). */
  archived: 'any' | 'yes' | 'no';
}

export const EMPTY_FILTERS: LetterFilters = {
  q: '',
  direction: 'All',
  status: '',
  priority: '',
  dept: '',
  assignTo: '',
  confidential: 'any',
  datePreset: 'any',
  dateFrom: '',
  dateTo: '',
  letterType: '',
  createdBy: '',
  hasAttachment: 'any',
  signed: 'any',
  hasDueDate: 'any',
  overdue: 'any',
  archived: 'any',
};

/** Letter type options present in the data model. */
export const LETTER_TYPES = ['Internal', 'External'] as const;

export type SortKey =
  | 'letterNo'
  | 'subject'
  | 'date'
  | 'sender'
  | 'recipient'
  | 'type'
  | 'priority'
  | 'status'
  | 'attachmentCount'
  | 'dueDate';

export interface SortState {
  key: SortKey;
  dir: 'asc' | 'desc';
}

export const DEFAULT_SORT: SortState = { key: 'date', dir: 'desc' };

/** Statuses the module actually uses (from sBadge + AdminLetter.status). */
export const LETTER_STATUSES = [
  'Draft',
  'Pending Manager Approval',
  'Approved',
  'Rejected',
  'Sent',
  'Received',
  'Completed',
  'Returned for Correction',
  'Resubmitted',
  'New',
  'Archived',
] as const;

export const LETTER_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const;

/** Rank used for priority sorting so "Urgent" sorts above "Low". */
const PRIORITY_RANK: Record<string, number> = { Low: 0, Medium: 1, High: 2, Urgent: 3 };

/** Parses a letter date into a local-midnight Date, or null if unparseable. */
export function parseLetterDate(value: string | undefined | null): Date | null {
  if (!value) return null;
  const s = String(value).trim();
  // Accept "YYYY-MM-DD" and "YYYY-MM-DD HH:mm" without falling into UTC parsing.
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(s);
  if (isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Returns the inclusive [from, to] calendar-day window for a preset. */
export function resolveDateRange(
  preset: DatePreset,
  from: string,
  to: string,
  ref: Date = new Date(),
): { from: Date | null; to: Date | null } {
  const today = startOfDay(ref);
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'week': {
      // Week starts Monday.
      const dow = (today.getDay() + 6) % 7;
      const start = new Date(today);
      start.setDate(today.getDate() - dow);
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      return { from: start, to: end };
    }
    case 'month':
      return {
        from: new Date(today.getFullYear(), today.getMonth(), 1),
        to: new Date(today.getFullYear(), today.getMonth() + 1, 0),
      };
    case 'year':
      return {
        from: new Date(today.getFullYear(), 0, 1),
        to: new Date(today.getFullYear(), 11, 31),
      };
    case 'custom': {
      const f = parseLetterDate(from);
      const t = parseLetterDate(to);
      // Swapped range is tolerated: normalise so from <= to.
      if (f && t && f > t) return { from: t, to: f };
      return { from: f, to: t };
    }
    default:
      return { from: null, to: null };
  }
}

/** True when the filter object is at its default state. */
export function isFilterActive(f: LetterFilters): boolean {
  return f.q !== '' || f.direction !== 'All' || f.status !== '' || f.priority !== ''
    || f.dept !== '' || f.assignTo !== '' || f.confidential !== 'any'
    || f.datePreset !== 'any' || f.dateFrom !== '' || f.dateTo !== ''
    || f.letterType !== '' || f.createdBy !== '' || f.hasAttachment !== 'any'
    || f.signed !== 'any' || f.hasDueDate !== 'any' || f.overdue !== 'any'
    || f.archived !== 'any';
}

/** Count of active filter facets (excludes free-text search), for the badge. */
export function activeFilterCount(f: LetterFilters): number {
  let n = 0;
  if (f.direction !== 'All') n++;
  if (f.status) n++;
  if (f.priority) n++;
  if (f.dept) n++;
  if (f.assignTo) n++;
  if (f.confidential !== 'any') n++;
  if (f.datePreset !== 'any') n++;
  if (f.letterType) n++;
  if (f.createdBy) n++;
  if (f.hasAttachment !== 'any') n++;
  if (f.signed !== 'any') n++;
  if (f.hasDueDate !== 'any') n++;
  if (f.overdue !== 'any') n++;
  if (f.archived !== 'any') n++;
  return n;
}

/**
 * True when a letter's due date has passed and it is not in a terminal state.
 * Terminal states are Completed, Sent and Archived.
 */
export function isOverdue(
  l: Pick<AdvancedLetter, 'dueDate' | 'status' | 'archivedAt'>,
  now: Date = new Date(),
): boolean {
  if (!l.dueDate) return false;
  if (l.archivedAt) return false;
  const terminal = l.status === 'Completed' || l.status === 'Sent';
  if (terminal) return false;
  const due = parseLetterDate(l.dueDate);
  if (!due) return false;
  return due.getTime() < startOfDay(now).getTime();
}

/**
 * Role gate for confidential letters. Managers, admins and super admins may
 * see confidential correspondence; everyone else must not.
 */
export function canViewConfidential(role: string | undefined | null): boolean {
  if (!role) return false;
  const r = String(role).toLowerCase();
  return r === 'manager' || r === 'admin' || r === 'super admin';
}

export function canReviewOfficialLetter(
  letter: Pick<AdvancedLetter, 'status' | 'archivedAt' | 'managerAssignedTo'>,
  user: { role?: string; username?: string } | null | undefined,
): boolean {
  const role = user?.role?.toLowerCase();
  return canViewConfidential(role) && !letter.archivedAt &&
    (letter.status === 'Pending Manager Approval' || letter.status === 'Resubmitted') &&
    (!letter.managerAssignedTo || letter.managerAssignedTo === user?.username ||
      role === 'admin' || role === 'super admin');
}

/**
 * Applies role-based visibility first (confidential letters are removed
 * entirely for unauthorised roles), then the user's filter set.
 */
export function applyLetterFilters(
  items: AdvancedLetter[],
  filters: LetterFilters,
  opts: { role?: string | null; now?: Date } = {},
): AdvancedLetter[] {
  const allowConfidential = canViewConfidential(opts.role);
  const { from, to } = resolveDateRange(
    filters.datePreset,
    filters.dateFrom,
    filters.dateTo,
    opts.now ?? new Date(),
  );

  const needle = filters.q.trim().toLowerCase();
  const terms = needle ? needle.split(/\s+/).filter(Boolean) : [];

  return items.filter((l) => {
    // ── RBAC: never expose confidential letters to unauthorised roles ──
    if (l.isConfidential && !allowConfidential) return false;

    // ── Confidential facet ──
    if (filters.confidential === 'yes' && !l.isConfidential) return false;
    if (filters.confidential === 'no' && l.isConfidential) return false;

    // ── Direction ──
    if (filters.direction !== 'All' && l.direction !== filters.direction) return false;

    // ── Status / priority exact match ──
    if (filters.status && l.status !== filters.status) return false;
    if (filters.priority && l.priority !== filters.priority) return false;

    // ── Department (sender dept on incoming, creator dept when present) ──
    if (filters.dept) {
      const dept = (l.senderDept || '').toLowerCase();
      if (dept !== filters.dept.toLowerCase()) return false;
    }

    // ── Assigned employee ──
    if (filters.assignTo) {
      const a = (l.assignTo || '').toLowerCase();
      if (a !== filters.assignTo.toLowerCase()) return false;
    }

    // ── Letter type (Internal / External) ──
    if (filters.letterType && l.type !== filters.letterType) return false;

    // ── Author (createdBy) ──
    if (filters.createdBy) {
      const c = (l.createdBy || '').toLowerCase();
      if (c !== filters.createdBy.toLowerCase()) return false;
    }

    // ── Attachment presence ──
    if (filters.hasAttachment === 'yes' && !(l.attachments?.length > 0)) return false;
    if (filters.hasAttachment === 'no' && (l.attachments?.length > 0)) return false;

    // ── Signature presence ──
    if (filters.signed === 'yes' && !(l.signatures?.length > 0)) return false;
    if (filters.signed === 'no' && (l.signatures?.length > 0)) return false;

    // ── Due date presence ──
    if (filters.hasDueDate === 'yes' && !l.dueDate) return false;
    if (filters.hasDueDate === 'no' && l.dueDate) return false;

    // ── Overdue ──
    if (filters.overdue !== 'any') {
      const od = isOverdue(l, opts.now ?? new Date());
      if (filters.overdue === 'yes' && !od) return false;
      if (filters.overdue === 'no' && od) return false;
    }

    // ── Archived ──
    if (filters.archived === 'yes' && !l.archivedAt) return false;
    if (filters.archived === 'no' && l.archivedAt) return false;

    // ── Date window (calendar-day inclusive) ──
    if (from || to) {
      const d = parseLetterDate(l.date);
      if (!d) return false;
      if (from && d < from) return false;
      if (to && d > to) return false;
    }

    // ── Free-text: all terms must match somewhere in the searchable haystack ──
    if (terms.length) {
      const hay = [
        l.letterNo,
        l.subject,
        l.recipient,
        l.senderName,
        l.createdByName,
        l.description,
        l.referenceNo,
        l.senderDept,
        l.assignTo,
        l.internalName,
        l.dueDate,
        l.body,
        ...(l.tags || []),
        ...(l.cc || []),
        ...(l.bcc || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      for (const t of terms) {
        if (!hay.includes(t)) return false;
      }
    }

    return true;
  });
}

/** Sorts a copy of the list according to the sort state. */
export function sortLetters(items: AdvancedLetter[], sort: SortState): AdvancedLetter[] {
  const dir = sort.dir === 'asc' ? 1 : -1;
  const value = (l: AdvancedLetter): string | number => {
    switch (sort.key) {
      case 'letterNo': return l.letterNo || '';
      case 'subject': return (l.subject || '').toLowerCase();
      case 'sender': return (l.direction === 'Incoming' ? l.senderName : l.createdByName)?.toLowerCase() || '';
      case 'recipient': return (l.recipient || '').toLowerCase();
      case 'type': return l.type || '';
      case 'status': return l.status || '';
      case 'priority': return PRIORITY_RANK[l.priority] ?? -1;
      case 'attachmentCount': return l.attachments?.length ?? 0;
      case 'dueDate': {
        const d = parseLetterDate(l.dueDate);
        return d ? d.getTime() : 0;
      }
      case 'date': {
        const d = parseLetterDate(l.date);
        return d ? d.getTime() : 0;
      }
      default: return '';
    }
  };
  return [...items].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (va < vb) return -1 * dir;
    if (va > vb) return 1 * dir;
    return 0;
  });
}

/** Paginates an already filtered+sorted list. */
export function paginate<T>(items: T[], page: number, pageSize: number): { rows: T[]; total: number; pageCount: number } {
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), pageCount);
  const start = (safePage - 1) * pageSize;
  return { rows: items.slice(start, start + pageSize), total, pageCount };
}

/**
 * Builds a compact window of page numbers around the current page, with -1
 * marking an ellipsis. Keeps the pagination bar short for large result sets.
 */
export function pageWindow(current: number, count: number, span = 2): number[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1);
  const out: number[] = [];
  const from = Math.max(2, current - span);
  const to = Math.min(count - 1, current + span);
  out.push(1);
  if (from > 2) out.push(-1);
  for (let p = from; p <= to; p++) out.push(p);
  if (to < count - 1) out.push(-1);
  out.push(count);
  return out;
}
