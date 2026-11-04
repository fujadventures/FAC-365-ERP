'use client';

/**
 * Minutes of Meeting (MoM) domain helpers.
 *
 * Pure functions only so the workflow rules are unit-testable without a DOM.
 * Persistence stays with the existing versioned localStorage store in
 * Administration.tsx (additive optional fields — never resets existing data).
 */

import type {
  AdminActionItem,
  AdminMeeting,
  MeetingMinutes,
  MomHistoryEntry,
  MomStatus,
} from '@/types';

export const MOM_STATUSES: MomStatus[] = [
  'None', 'Draft', 'Submitted for Approval', 'Approved', 'Returned for Correction', 'Finalized',
];

export const MOM_TYPES = ['Internal', 'Management', 'Project', 'Client', 'Operations', 'Other'] as const;

export const ACTION_STATUSES = ['Pending', 'In Progress', 'Completed', 'On Hold', 'Cancelled', 'Overdue'] as const;

export const ACTION_PRIORITIES = ['Low', 'Medium', 'High', 'Critical'] as const;

/** Default empty minutes document (status None until first Save Draft). */
export function emptyMom(): MeetingMinutes {
  return {
    status: 'None',
    summary: '',
    keyPoints: '',
    issues: '',
    risks: '',
    pending: '',
    comments: '',
    decisions: [],
    history: [],
  };
}

/** Returns the meeting's minutes document, creating the default if absent. */
export function ensureMom(m: AdminMeeting): MeetingMinutes {
  return m.mom ? { ...emptyMom(), ...m.mom, history: m.mom.history || [] } : emptyMom();
}

/**
 * Auto-generates the next meeting reference number in the form
 * MOM-<year>-<seq>. The sequence is scoped to the reference year and scans
 * existing refs of that year so numbers never collide.
 */
export function nextMomRefNo(meetings: AdminMeeting[], refDate: Date = new Date()): string {
  const year = refDate.getFullYear();
  let max = 0;
  for (const m of meetings) {
    const match = String(m.refNo || '').match(/^MOM-(\d{4})-(\d+)$/);
    if (match && Number(match[1]) === year) max = Math.max(max, Number(match[2]));
  }
  return `MOM-${year}-${String(max + 1).padStart(3, '0')}`;
}

/** True for roles allowed to review/approve minutes (chairperson or managers). */
export function canReviewMom(role: string | undefined | null, chairperson?: string, userName?: string): boolean {
  if (chairperson && userName && chairperson.trim() && userName.trim()
    && chairperson.trim().toLowerCase() === userName.trim().toLowerCase()) return true;
  if (!role) return false;
  const r = String(role).toLowerCase();
  return r === 'manager' || r === 'admin' || r === 'super admin';
}

/** True when the user may still change the minutes document itself. */
export function canEditMom(
  mom: MeetingMinutes | undefined,
  role: string | undefined | null,
  userName?: string,
): boolean {
  if (mom && (mom.status === 'Finalized' || mom.status === 'Approved' || mom.status === 'Submitted for Approval')) return false;
  if (!role) return false;
  const r = String(role).toLowerCase();
  if (r === 'manager' || r === 'admin' || r === 'super admin') return true;
  // Before the first save there is no author yet — the working user owns it.
  if (mom && mom.recordedBy == null) return true;
  return m1(mom, '', userName);
}

/** Author match between the minutes recorder and the current user. */
function m1(mom: MeetingMinutes | undefined, recordedBy: string | undefined, userName: string | undefined): boolean {
  const a = (mom?.recordedBy || recordedBy || '').trim().toLowerCase();
  const b = (userName || '').trim().toLowerCase();
  return !!a && !!b && a === b;
}

/** True when the minutes body lacks meaningful content. */
export function isMomEmpty(mom: MeetingMinutes): boolean {
  return !(
    mom.summary.trim() || mom.keyPoints.trim() || mom.issues.trim() || mom.risks.trim()
    || mom.pending.trim() || mom.comments.trim() || mom.decisions.some(d => d.text.trim())
  );
}

export type MomAction = 'save-draft' | 'submit' | 'approve' | 'return' | 'finalize' | 'revise';

/**
 * Actions allowed for the given role at the current MoM state.
 * Chairperson and managers review; managers finalize; returned/drafts are
 * editable by recorder or managers.
 */
export function allowedMomActions(
  mom: MeetingMinutes,
  opts: { role?: string | null; userName?: string; chairperson?: string },
): MomAction[] {
  const canEdit = canEditMom(mom, opts.role, opts.userName);
  const isReviewer = canReviewMom(opts.role, opts.chairperson, opts.userName);
  const acts: MomAction[] = [];
  switch (mom.status) {
    case 'None':
    case 'Returned for Correction':
      acts.push('save-draft');
      if (canEdit && !isMomEmpty(mom)) acts.push('submit');
      if (isReviewer && !isMomEmpty(mom)) acts.push('submit');
      break;
    case 'Draft':
      acts.push('save-draft');
      if (canEdit && !isMomEmpty(mom)) acts.push('submit');
      break;
    case 'Submitted for Approval':
      if (isReviewer) { acts.push('approve', 'return'); }
      break;
    case 'Approved':
      if (opts.role && canReviewMom(opts.role, opts.chairperson, opts.userName)) { acts.push('finalize', 'return'); }
      break;
    case 'Finalized':
      // Locked — amendments only by converting back to draft (revise).
      if (String(opts.role || '').toLowerCase() === 'super admin') acts.push('revise');
      break;
  }
  return acts;
}

/**
 * Applies a workflow transition to the minutes document (pure): returns the
 * next minutes object with an appended history entry.
 */
export function transitionMom(
  mom: MeetingMinutes,
  action: MomAction,
  user: string,
  comment?: string,
  recordedText?: Partial<MeetingMinutes>,
): MeetingMinutes {
  const ts = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const entry = (a: string, c?: string): MomHistoryEntry => ({ action: a, user, date: ts, ...(c ? { comment: c } : {}) });
  const history = [...(mom.history || [])];
  const base: MeetingMinutes = recordedText !== undefined
    ? { ...mom, summary: recordedText.summary || mom.summary, keyPoints: recordedText.keyPoints || mom.keyPoints, issues: recordedText.issues || mom.issues, risks: recordedText.risks || mom.risks, pending: recordedText.pending || mom.pending, comments: recordedText.comments || mom.comments, decisions: recordedText.decisions || mom.decisions }
    : mom;
  switch (action) {
    case 'save-draft': {
      const hm = base.status === 'Returned for Correction' ? [...history, entry('Draft Saved (revision)', comment)] : [...history, entry('Draft Saved')];
      return { ...base, status: base.status === 'Returned for Correction' ? 'Draft' : (base.status === 'None' ? 'Draft' : base.status), recordedBy: user, recordedAt: ts, history: hm };
    }
    case 'submit': {
      if (base.status !== 'None' && base.status !== 'Draft' && base.status !== 'Returned for Correction') {
        throw new Error(`Cannot submit minutes in state "${base.status}"`);
      }
      return {
        ...base,
        status: 'Submitted for Approval',
        submittedBy: user,
        submittedAt: ts,
        history: [...history, entry('Submitted for Approval', comment)],
      };
    }
    case 'approve': {
      if (base.status !== 'Submitted for Approval') throw new Error(`Cannot approve minutes in state "${base.status}"`);
      return {
        ...base,
        status: 'Approved',
        reviewedBy: user,
        reviewedAt: ts,
        reviewComment: comment || base.reviewComment,
        history: [...history, entry('Approved', comment)],
      };
    }
    case 'return': {
      if (base.status !== 'Submitted for Approval' && base.status !== 'Approved') throw new Error(`Cannot return minutes in state "${base.status}"`);
      if (!comment || !comment.trim()) throw new Error('A comment is required when returning minutes for correction');
      return {
        ...base,
        status: 'Returned for Correction',
        reviewedBy: user,
        reviewedAt: ts,
        reviewComment: comment,
        history: [...history, entry('Returned for Correction', comment)],
      };
    }
    case 'finalize': {
      if (base.status !== 'Approved') throw new Error(`Cannot finalize minutes in state "${base.status}"`);
      return { ...base, status: 'Finalized', history: [...history, entry('Finalized', comment)] };
    }
    case 'revise': {
      if (base.status !== 'Finalized') throw new Error(`Cannot revise minutes in state "${base.status}"`);
      return { ...base, status: 'Returned for Correction', history: [...history, entry('Revision Opened', comment)] };
    }
    default:
      return base;
  }
}

/** Maps a MoM workflow state to the legacy AdminMeeting.status flow. */
export function momMeetingStatus(status: MomStatus, current: AdminMeeting['status'] | undefined): AdminMeeting['status'] | undefined {
  switch (status) {
    case 'Draft': case 'Returned for Correction': return 'Minutes Pending';
    case 'Submitted for Approval': return 'Submitted';
    case 'Approved': case 'Finalized': return 'Closed';
    default: return current;
  }
}

/** Calendar-day overdue check for an action item. */
export function isActionOverdue(a: Pick<AdminActionItem, 'dueDate' | 'status'>, refDate: Date = new Date()): boolean {
  if (!a.dueDate) return false;
  if (a.status === 'Completed' || a.status === 'Cancelled') return false;
  return a.dueDate < refDate.toISOString().slice(0, 10);
}

/** Compares action items for the "outstanding from previous meetings" list. */
export function outstandingActions(items: AdminActionItem[], refDate: Date = new Date()): AdminActionItem[] {
  return items
    .filter(a => a.status !== 'Completed' && a.status !== 'Cancelled')
    .sort((a, b) => (isActionOverdue(a, refDate) ? 0 : 1) - (isActionOverdue(b, refDate) ? 0 : 1) || a.dueDate.localeCompare(b.dueDate));
}

/** Builds a plain-text minutes draft from the meeting data (auto-generate). */
export function buildMomText(m: AdminMeeting, recordedBy?: string): string {
  const L: string[] = [];
  L.push(`Title: ${m.title}`);
  L.push(`Ref: ${m.refNo || '—'}`);
  L.push(`Date: ${m.date}    Time: ${m.time || '—'}${m.endTime ? ` - ${m.endTime}` : ''}`);
  L.push(`Location: ${m.onlineLink ? `Online — ${m.onlineLink}` : (m.location || '—')}`);
  L.push(`Organizer: ${m.organizer || '—'}    Chairperson: ${m.chairperson || '—'}`);
  L.push(`Department: ${m.department || 'Administration'}${m.project ? `    Project: ${m.project}` : ''}`);
  L.push('');
  if (m.attendance?.length) {
    L.push('ATTENDANCE');
    const g = (st: string) => m.attendance.filter(a => a.status === st).map(a => a.name).join(', ');
    const present = g('Present'), absent = g('Absent'), late = g('Late'), apolo = g('Apologies');
    L.push(`Present (${m.attendance.filter(a => a.status === 'Present').length}/${m.participants?.length || m.attendance.length}): ${present || '—'}`);
    if (late) L.push(`Late: ${late}`);
    if (apolo) L.push(`Apologies: ${apolo}`);
    if (absent) L.push(`Absent: ${absent}`);
    if (m.externalParticipants?.length) L.push(`External participants: ${m.externalParticipants.join(', ')}`);
    L.push('');
  } else if (m.participants?.length) {
    L.push('ATTENDANCE');
    L.push(`Invited (${m.participants.length}): ${m.participants.join(', ')}`);
    L.push('');
  }
  const items = m.agendaItems?.length
    ? m.agendaItems
    : (m.agenda || '').split('\n').map(s => s.replace(/^\s*(\d+[.)]\s*|[-•*]\s*)/, '').trim()).filter(Boolean).map((topic, i) => ({ no: i + 1, topic, presentedBy: '', objective: '', discussion: '' }));
  if (items.length) {
    L.push('AGENDA & DISCUSSION');
    items.forEach(it => {
      L.push(`${it.no}. ${it.topic}`);
      if (it.presentedBy) L.push(`   Presented by: ${it.presentedBy}`);
      L.push(`   Discussion: ${it.discussion || ''}`);
    });
    L.push('');
  } else if (m.agenda) {
    L.push('AGENDA & DISCUSSION');
    L.push(m.agenda);
    L.push('');
  }
  L.push('KEY POINTS & OBSERVATIONS');
  L.push('- ');
  L.push('');
  L.push('DECISIONS');
  L.push('- ');
  L.push('');
  L.push('ISSUES & CHALLENGES');
  L.push('- ');
  L.push('');
  L.push('ACTION ITEMS');
  L.push('#   Task                                   Owner          Due date');
  L.push('1   ');
  L.push('');
  L.push('PENDING MATTERS / NEXT MEETING');
  L.push('Date:            Time:');
  L.push('');
  L.push(`Recorded by: ${recordedBy || '—'}    on ${new Date().toISOString().slice(0, 10).replace(/-/g, '/')}`);
  return L.join('\n');
}
