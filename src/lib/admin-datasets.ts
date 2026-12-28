import type {
  AdminActionItem,
  AdminAttachment,
  AdminComment,
  AdminDocument,
  AdminLetter,
  AdminMeeting,
  AdminRecordClass,
  AdvancedLetter,
} from '@/types';
import type { DatasetCodec } from '@/lib/use-server-dataset';
import { INITIAL_LETTERS } from '@/data/administration';

/**
 * Server-backed datasets for the Administration department.
 *
 * Letters, meetings and documents used to live only in each browser's
 * localStorage (keys `admin_letters`, `adv_letters`, `admin_meetings`,
 * `admin_docs`), so different users never saw the same record and the two
 * letter screens kept two separate stores. This module is the single codec
 * layer that moves those records onto the shared server tables:
 *
 *   - headline columns stay queryable by the registers/dashboards,
 *   - the whole record travels as JSON in a `data` column,
 *   - legacy browser copies are folded in once, then uploaded, never lost.
 */

export const ADMIN_TABLES = {
  LETTERS: 'admin_letters',
  MEETINGS: 'admin_meetings',
  DOCUMENTS: 'admin_documents',
  ACTION_ITEMS: 'admin_action_items',
  RECORD_CLASSES: 'admin_record_classes',
} as const;

export const ADMIN_LS = {
  /** The live cache for both letter screens (the original editor key). */
  LETTERS: 'adv_letters',
  MEETINGS: 'admin_meetings',
  DOCUMENTS: 'admin_docs',
  ACTION_ITEMS: 'admin_action_items',
  RECORD_CLASSES: 'admin_record_classes',
  /** Pre-existing / interim browser stores, read only during the migration. */
  LEGACY_ADMIN_LETTERS: 'admin_letters',
  INTERIM_SHARED_LETTERS: 'admin_letters_v2',
  LETTERS_MERGED_FLAG: 'admin_letters_merged_v1',
} as const;

const str = (v: unknown, fallback = ''): string =>
  v === null || v === undefined || v === '' ? fallback : String(v);

const parseJson = <T,>(v: unknown, fallback: T): T => {
  if (v === null || v === undefined) return fallback;
  if (typeof v === 'string') {
    try { return JSON.parse(v) as T; } catch { return fallback; }
  }
  return (v as T) ?? fallback;
};

const parseBlob = <T,>(v: unknown): Partial<T> => {
  if (typeof v !== 'string' || !v) return {};
  try {
    const parsed: unknown = JSON.parse(v);
    return parsed && typeof parsed === 'object' ? (parsed as Partial<T>) : {};
  } catch {
    return {};
  }
};

function readArray<T>(key: string): T[] {
  if (typeof window === 'undefined') return [];
  try {
    const saved = localStorage.getItem(key);
    const value: unknown = saved ? JSON.parse(saved) : null;
    return Array.isArray(value) ? (value as T[]) : [];
  } catch {
    return [];
  }
}

/** Fill the extra AdvancedLetter fields a plain AdminLetter does not carry. */
export function toAdvancedLetter(letter: AdminLetter | AdvancedLetter): AdvancedLetter {
  const advanced = letter as Partial<AdvancedLetter>;
  const outgoing = letter.direction === 'Outgoing';
  return {
    ...(letter as AdvancedLetter),
    body: advanced.body ?? letter.description ?? '',
    signatures: Array.isArray(advanced.signatures) ? advanced.signatures : [],
    qrData: advanced.qrData ?? '',
    auditTrail: Array.isArray(advanced.auditTrail) ? advanced.auditTrail : [],
    /* A letter with no tags is not an FAC letterhead letter. Defaulting to 'FAC' put every
       outgoing and incoming letter on the FAC Official Letters page (48 instead of 3). */
    tags: Array.isArray(advanced.tags) ? advanced.tags : (outgoing ? ['OUTGOING'] : ['INCOMING']),
    cc: Array.isArray(advanced.cc) ? advanced.cc : [],
    bcc: Array.isArray(advanced.bcc) ? advanced.bcc : [],
    attachments: Array.isArray(letter.attachments) ? letter.attachments : [],
    comments: Array.isArray(letter.comments) ? letter.comments : [],
  };
}

/**
 * The letter seed used by BOTH screens. Starts from the initial register, then
 * folds in anything already saved in either legacy browser store (the richer
 * advanced copy wins by id) so a first load uploads it instead of dropping it.
 */
export function seedAdvancedLetters(): AdvancedLetter[] {
  const byId = new Map<string, AdvancedLetter>();
  for (const letter of INITIAL_LETTERS) byId.set(letter.id, toAdvancedLetter(letter));
  // Oldest → newest: the legacy register, then the original editor store, then
  // the interim shared cache (most recent), so the freshest copy wins by id.
  for (const letter of readArray<AdminLetter>(ADMIN_LS.LEGACY_ADMIN_LETTERS)) {
    byId.set(letter.id, toAdvancedLetter(letter));
  }
  for (const letter of readArray<AdvancedLetter>(ADMIN_LS.LETTERS)) {
    byId.set(letter.id, toAdvancedLetter(letter));
  }
  for (const letter of readArray<AdvancedLetter>(ADMIN_LS.INTERIM_SHARED_LETTERS)) {
    byId.set(letter.id, toAdvancedLetter(letter));
  }
  const merged = [...byId.values()];
  // One-time: fold the legacy stores into the live `adv_letters` key so the
  // dataset hook (which reads that key) uploads everything on first load.
  if (typeof window !== 'undefined') {
    try {
      if (!localStorage.getItem(ADMIN_LS.LETTERS_MERGED_FLAG)) {
        localStorage.setItem(ADMIN_LS.LETTERS, JSON.stringify(merged));
        localStorage.setItem(ADMIN_LS.LETTERS_MERGED_FLAG, '1');
      }
    } catch { /* quota / private mode */ }
  }
  return merged;
}

/**
 * Incoming letters used to be given OUT numbers. The letter shows the number it was registered with,
 * and the wrong one stays beside it as `issuedNo`; the stored column is not changed.
 */
const GIVEN_OUT = /^FAC-LTR-OUT-/;
function registeredNo(id: string, column: string, saved: Partial<AdvancedLetter>): Pick<AdvancedLetter, 'letterNo' | 'issuedNo'> {
  if (saved.direction !== 'Incoming' || !GIVEN_OUT.test(column)) return { letterNo: column || saved.letterNo || '', issuedNo: saved.issuedNo };
  const own = [saved.letterNo, INITIAL_LETTERS.find(letter => letter.id === id)?.letterNo].find(no => no && !GIVEN_OUT.test(no));
  return own ? { letterNo: own, issuedNo: column } : { letterNo: column, issuedNo: undefined };
}

export const adminLetterCodec: DatasetCodec<AdvancedLetter> = {
  idOf: letter => letter.id,
  toRow: letter => ({
    id: letter.id,
    refNo: letter.referenceNo ?? '',
    letterNo: letter.letterNo ?? '',
    subject: letter.subject ?? '',
    recipient: letter.recipient ?? '',
    body: letter.body ?? letter.description ?? '',
    category: (letter as { category?: string }).category ?? 'Administration',
    status: letter.status ?? 'Draft',
    date: letter.date ?? '',
    createdBy: letter.createdBy ?? '',
    attachments: JSON.stringify(letter.attachments ?? []),
    comments: JSON.stringify(letter.comments ?? []),
    data: JSON.stringify(letter),
  }),
  fromRow: raw => {
    const saved = parseBlob<AdvancedLetter>(raw.data);
    const base: AdminLetter = {
      ...(saved as unknown as AdminLetter),
      id: str(raw.id, saved.id ?? ''),
      letterNo: str(raw.letterNo, saved.letterNo ?? ''),
      subject: str(raw.subject, saved.subject ?? ''),
      recipient: str(raw.recipient, saved.recipient ?? ''),
      description: str(saved.description ?? raw.body ?? '', ''),
      priority: (str(saved.priority, 'Medium') as AdminLetter['priority']),
      status: (str(raw.status, saved.status ?? 'Draft') as AdminLetter['status']),
      date: str(raw.date, saved.date ?? ''),
      createdBy: str(raw.createdBy, saved.createdBy ?? ''),
      createdByName: str(saved.createdByName, saved.createdBy ?? str(raw.createdBy)),
      type: (saved.type ?? 'External') as AdminLetter['type'],
      direction: (saved.direction ?? 'Outgoing') as AdminLetter['direction'],
      referenceNo: str(raw.refNo, saved.referenceNo ?? ''),
      attachments: parseJson<AdminAttachment[]>(raw.attachments, saved.attachments ?? []),
      comments: parseJson<AdminComment[]>(raw.comments, saved.comments ?? []),
    };
    return toAdvancedLetter({
      ...(saved as unknown as AdvancedLetter),
      ...base,
      body: str(raw.body, saved.body ?? saved.description ?? ''),
      ...registeredNo(base.id, str(raw.letterNo), saved),
    });
  },
};

export const adminMeetingCodec: DatasetCodec<AdminMeeting> = {
  idOf: meeting => meeting.id,
  toRow: meeting => ({
    id: meeting.id,
    title: meeting.title ?? '',
    date: meeting.date ?? '',
    time: meeting.time ?? '',
    location: meeting.location ?? '',
    organizer: meeting.organizer ?? '',
    attendees: JSON.stringify(meeting.participants ?? []),
    agenda: meeting.agenda ?? '',
    minutes: meeting.minutes ?? meeting.mom?.summary ?? '',
    status: meeting.status ?? 'Scheduled',
    notes: meeting.notes ?? '',
    attachments: JSON.stringify(meeting.attachments ?? []),
    data: JSON.stringify(meeting),
  }),
  fromRow: raw => {
    const saved = parseBlob<AdminMeeting>(raw.data);
    return {
      ...saved,
      id: str(raw.id, saved.id ?? ''),
      title: str(raw.title, saved.title ?? ''),
      date: str(raw.date, saved.date ?? ''),
      time: str(raw.time, saved.time ?? ''),
      location: str(raw.location, saved.location ?? ''),
      organizer: str(raw.organizer, saved.organizer ?? ''),
      participants: parseJson<string[]>(raw.attendees, saved.participants ?? []),
      agenda: str(raw.agenda, saved.agenda ?? ''),
      minutes: str(raw.minutes, saved.minutes ?? ''),
      status: (str(raw.status, saved.status ?? 'Scheduled') as AdminMeeting['status']),
      notes: str(raw.notes, saved.notes ?? ''),
      attachments: parseJson<AdminAttachment[]>(raw.attachments, saved.attachments ?? []),
      attendance: Array.isArray(saved.attendance) ? saved.attendance : [],
      reminderSent: Boolean(saved.reminderSent ?? false),
    } as AdminMeeting;
  },
};

/* Meeting action items used to live only in this browser's localStorage. */
export const adminActionItemCodec: DatasetCodec<AdminActionItem> = {
  idOf: item => item.id,
  toRow: item => ({
    id: item.id,
    meetingId: item.meetingId ?? '',
    description: item.description ?? '',
    assignee: item.assignee ?? '',
    dueDate: item.dueDate ?? '',
    priority: item.priority ?? 'Medium',
    status: item.status ?? 'Pending',
    notes: item.notes ?? '',
    data: JSON.stringify(item),
  }),
  fromRow: raw => {
    const saved = parseBlob<AdminActionItem>(raw.data);
    return {
      ...saved,
      id: str(raw.id, saved.id ?? ''),
      meetingId: str(raw.meetingId, saved.meetingId ?? ''),
      description: str(raw.description, saved.description ?? ''),
      assignee: str(raw.assignee, saved.assignee ?? ''),
      dueDate: str(raw.dueDate, saved.dueDate ?? ''),
      priority: (str(raw.priority, saved.priority ?? 'Medium') as AdminActionItem['priority']),
      status: (str(raw.status, saved.status ?? 'Pending') as AdminActionItem['status']),
      notes: str(raw.notes, saved.notes ?? ''),
    } as AdminActionItem;
  },
};

/* The Records & Retention file plan (new page, no earlier store). */
export const adminRecordClassCodec: DatasetCodec<AdminRecordClass> = {
  idOf: c => c.id,
  toRow: c => ({
    id: c.id,
    code: c.code ?? '',
    name: c.name ?? '',
    examples: c.examples ?? '',
    keepFor: c.keepFor ?? '',
    keepThen: c.keepThen ?? '',
    itemsDue: Number(c.itemsDue ?? 0) || 0,
    owner: c.owner ?? '',
    status: c.status ?? 'Active',
    data: JSON.stringify(c),
  }),
  fromRow: raw => {
    const saved = parseBlob<AdminRecordClass>(raw.data);
    return {
      ...saved,
      id: str(raw.id, saved.id ?? ''),
      code: str(raw.code, saved.code ?? ''),
      name: str(raw.name, saved.name ?? ''),
      examples: str(raw.examples, saved.examples ?? ''),
      keepFor: str(raw.keepFor, saved.keepFor ?? ''),
      keepThen: str(raw.keepThen, saved.keepThen ?? ''),
      itemsDue: Number(raw.itemsDue ?? saved.itemsDue ?? 0) || 0,
      owner: str(raw.owner, saved.owner ?? ''),
      status: (str(raw.status, saved.status ?? 'Active') as AdminRecordClass['status']),
      history: Array.isArray(saved.history) ? saved.history : [],
    } as AdminRecordClass;
  },
};

export const adminDocumentCodec: DatasetCodec<AdminDocument> = {
  idOf: doc => doc.id,
  toRow: doc => ({
    id: doc.id,
    title: doc.name ?? '',
    type: doc.type ?? '',
    dept: doc.category ?? '',
    desc: doc.description ?? '',
    status: doc.status ?? '',
    createdBy: doc.uploadedBy ?? '',
    date: doc.uploadDate ?? '',
    data: JSON.stringify(doc),
  }),
  fromRow: raw => {
    const saved = parseBlob<AdminDocument>(raw.data);
    return {
      ...saved,
      id: str(raw.id, saved.id ?? ''),
      name: str(raw.title, saved.name ?? ''),
      type: str(raw.type, saved.type ?? ''),
      category: str(raw.dept, saved.category ?? ''),
      description: str(raw.desc, saved.description ?? ''),
      status: str(raw.status, saved.status ?? ''),
      uploadedBy: str(raw.createdBy, saved.uploadedBy ?? ''),
      uploadDate: str(raw.date, saved.uploadDate ?? ''),
      size: Number(saved.size ?? 0) || 0,
      tags: Array.isArray(saved.tags) ? saved.tags : [],
      attachments: Array.isArray(saved.attachments) ? saved.attachments : [],
    } as AdminDocument;
  },
};
