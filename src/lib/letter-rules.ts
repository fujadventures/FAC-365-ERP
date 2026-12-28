import { hasOrganizationAccess, inDepartment, isGeneralManager, normalizeAccess, type AccessActor } from '@/lib/access-policy';
import { departmentOf } from '@/lib/org-rules';
import type { AdminComment, AdvancedLetter, DigitalSignature, LetterAuditEntry } from '@/types';

/*
 * Who may do what with an official letter. The pages use it to show their buttons
 * and /api/data uses it to check every save, so the two always agree.
 */

export type LetterPerson = AccessActor & { username?: string; name?: string };
type Letter = AdvancedLetter;
export type LetterStage = 'draft' | 'review' | 'sign' | 'ready' | 'sent' | 'returned' | 'closed';

const IN_REVIEW = ['Pending Manager Approval', 'Resubmitted', 'New'];
const DISPATCHED = ['Sent', 'Completed'];

export function letterStage(letter: Pick<Letter, 'status' | 'signatures' | 'sentDate'>): LetterStage {
  const s = letter.status;
  if (IN_REVIEW.includes(s)) return 'review';
  if (s === 'Returned for Correction' || s === 'Rejected') return 'returned';
  if (DISPATCHED.includes(s) || (s === 'Approved' && letter.sentDate)) return 'sent';
  if (s === 'Approved') return letter.signatures?.length ? 'ready' : 'sign';
  return s === 'Archived' ? 'closed' : 'draft';
}

const same = (a: unknown, b: unknown) => !!normalizeAccess(a) && normalizeAccess(a) === normalizeAccess(b);
const isPerson = (handle: unknown, who?: LetterPerson | null) => same(handle, who?.username) || same(handle, who?.name);
export const wroteLetter = (letter: Partial<Letter>, who?: LetterPerson | null) => isPerson(letter.createdBy, who) || isPerson(letter.createdByName, who);
const isManagerRole = (who?: LetterPerson | null) => ['manager', 'admin', 'super admin'].includes(normalizeAccess(who?.role));

/** The people who run Administration: its manager, the General Manager and the system administrator. */
export const canApproveLetters = (who?: LetterPerson | null) =>
  hasOrganizationAccess(who) || (normalizeAccess(who?.role) === 'manager' && inDepartment(who, 'Administration'));

/** Drafting, registering and sending are Administration work. */
export const handlesLetters = (who?: LetterPerson | null) => hasOrganizationAccess(who) || inDepartment(who, 'Administration');

/**
 * Approve, return, reject and sign: the General Manager decides every official letter (the owner's rule of
 * 28 December 2026). The system administrator may help out, and somebody covers for the General Manager.
 * Nobody decides a letter they wrote, except the General Manager, who has nobody above.
 */
export function mayDecideLetter(letter: Partial<Letter>, who?: LetterPerson | null): boolean {
  if (letter.direction === 'Incoming' || !isManagerRole(who)) return false;
  if (wroteLetter(letter, who) && !isGeneralManager(who)) return false;
  return hasOrganizationAccess(who);
}

/** The same, counting the people `who` covers for today. Nobody may use cover for a letter they wrote. */
export const decidesLetter = (letter: Partial<Letter>, who?: LetterPerson | null, covering: LetterPerson[] = []) =>
  mayDecideLetter(letter, who) || (!wroteLetter(letter, who) && covering.some(person => !wroteLetter(letter, person) && mayDecideLetter(letter, person)));

export const mayReadLetter = (letter: Partial<Letter>, who?: LetterPerson | null) =>
  !letter.isConfidential || isManagerRole(who) || wroteLetter(letter, who)
  || isPerson(letter.managerAssignedTo, who) || isPerson(letter.assignTo, who);

/** The General Manager and the Administration manager say what must be done with an incoming letter. */
export const mayInstruct = canApproveLetters;

const sameUnit = (a: unknown, b: unknown) => { const unit = departmentOf(a); return unit ? unit === departmentOf(b) : same(a, b); };
/**
 * An incoming letter given to this person, or to their department to answer or to know about.
 * They read it and write to Administration under it. A confidential one reaches the manager only.
 */
export const sentToMe = (letter: Partial<Letter>, who?: LetterPerson | null) =>
  letter.direction === 'Incoming' && !letter.archivedAt && (isPerson(letter.assignTo, who)
    || ((!letter.isConfidential || isManagerRole(who)) && [letter.respDept, ...(letter.copyTo ?? [])].some(unit => !!unit && sameUnit(unit, who?.dept))));

/* ── Checking a save ──────────────────────────────────────────────────── */

export interface LetterWriter { who: LetterPerson; covering?: LetterPerson[]; /** UTC, yyyy-mm-dd hh:mm */ now: string; today: string }
export type LetterVerdict = { letter: Letter; action: string | null } | { error: string; status: 400 | 403 | 409 };

const text = (value: unknown): string => (value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length) ? '' : JSON.stringify(value));
const differs = (a: Letter, b: Letter, fields: (keyof Letter)[]) => fields.some(field => text(a[field]) !== text(b[field]));
/** What the reader of the letter sees, and who approves it. Fixed once the letter is approved. */
const CONTENT: (keyof Letter)[] = ['subject', 'recipient', 'body', 'date', 'cc', 'bcc', 'closing', 'signatoryName', 'signatoryPosition', 'arRef', 'arDate', 'attachments', 'managerAssignedTo', 'isConfidential'];

const newOnes = <T extends { id: string }>(next: T[] | undefined, stored: T[] | undefined): T[] => {
  const held = new Set((stored ?? []).map(entry => entry.id));
  return (Array.isArray(next) ? next : []).filter(entry => entry?.id && !held.has(entry.id));
};
const no = (error: string, status: 400 | 403 | 409): LetterVerdict => ({ error, status });

/** Decides what is saved when `next` arrives for a letter that is `stored` (null for a new letter). */
export function letterSave(stored: Letter | null, next: Letter, writer: LetterWriter): LetterVerdict {
  const { who, covering = [], now, today } = writer;
  const by = { user: who.username || '', userName: who.name || who.username || '' };
  const comments = (list: AdminComment[]) => list.map(c => ({ ...c, ...by, date: now }));
  const trail = (list: LetterAuditEntry[], note = '') => list.map(t => ({ ...t, letterId: next.id, ...by, date: now, details: [t.details, note].filter(Boolean).join(' · ') }));

  if (!stored) {
    if (!handlesLetters(who)) return no('Only Administration can add a letter.', 403);
    const incoming = next.direction === 'Incoming';
    if (incoming && next.instruction && !mayInstruct(who)) return no('Only the General Manager or the Administration manager writes the instruction.', 403);
    const asked = incoming && next.instruction ? { instructionBy: by.userName, instructionAt: now } : { instruction: undefined, instructionBy: undefined, instructionAt: undefined };
    const status = (incoming ? ['New', 'Received', 'Draft'] : ['Draft', 'Pending Manager Approval', 'Archived']).includes(next.status) ? next.status : incoming ? 'New' : 'Draft';
    return {
      action: 'Created',
      letter: {
        ...next, ...asked, status, rev: 1, checkCode: undefined, delivery: undefined, direction: incoming ? 'Incoming' : 'Outgoing', createdBy: by.user, createdByName: by.userName, signatures: [],
        approvedBy: undefined, approvalDate: undefined, sentDate: undefined, submittedAt: status === 'Pending Manager Approval' ? now : undefined,
        comments: comments(newOnes(next.comments, [])), auditTrail: trail(newOnes(next.auditTrail, [])),
      },
    };
  }

  const decides = decidesLetter(stored, who, covering);
  const told = !handlesLetters(who) && !decides && sentToMe(stored, who);
  if (told) {
    const words = comments(newOnes(next.comments, stored.comments));
    return words.length ? { action: null, letter: { ...stored, comments: [...(stored.comments ?? []), ...words], rev: Number(stored.rev || 0) + 1 } } : no('Only Administration can change this letter. Write your answer under it.', 403);
  }
  if (!handlesLetters(who) && !decides) return no('Only Administration or the approver can change this letter.', 403);
  if (Number(next.rev || 0) !== Number(stored.rev || 0)) return no('Somebody else changed this letter first. The latest version is now shown; please make your change again.', 409);

  const incoming = stored.direction === 'Incoming';
  const stage = letterStage(stored);
  const moved = next.status !== stored.status;
  const signing = (next.signatures?.length ?? 0) > (stored.signatures?.length ?? 0);
  const letter: Letter = {
    ...next, id: stored.id, letterNo: stored.letterNo, issuedNo: stored.issuedNo, direction: stored.direction, createdBy: stored.createdBy, createdByName: stored.createdByName,
    signatures: stored.signatures ?? [], approvedBy: stored.approvedBy, approvalDate: stored.approvalDate, sentDate: stored.sentDate, submittedAt: stored.submittedAt,
    checkCode: stored.checkCode, instructionBy: stored.instructionBy, instructionAt: stored.instructionAt, delivery: stored.delivery,
    comments: [...(stored.comments ?? []), ...comments(newOnes(next.comments, stored.comments))], rev: Number(stored.rev || 0) + 1,
  };
  const borrowed = decides && !mayDecideLetter(stored, who) ? covering.find(person => !wroteLetter(stored, person) && mayDecideLetter(stored, person)) : undefined;
  let action: string | null = null;

  if (incoming) {
    if (signing) return no('An incoming letter is not signed here.', 409);
    if (text(next.instruction) !== text(stored.instruction)) {
      if (!mayInstruct(who)) return no('Only the General Manager or the Administration manager writes the instruction.', 403);
      Object.assign(letter, { instructionBy: by.userName, instructionAt: now });
      action = 'Instructed';
    }
    if (moved && letterStage(stored) === 'closed' && !isManagerRole(who)) return no('This letter is closed. A manager can open it again.', 403);
    if (moved && DISPATCHED.includes(next.status)) letter.sentDate = today;
    if (moved) action = next.status;
  } else {
    const locked = !['draft', 'returned', 'review'].includes(stage);
    if (locked && differs(stored, letter, CONTENT)) return no('An approved letter cannot be changed. The approver can return it for correction first.', 409);
    if (!handlesLetters(who) && differs(stored, letter, CONTENT)) return no('Only Administration can change the text of this letter.', 403);
    if (stage === 'review' && stored.managerAssignedTo && text(next.managerAssignedTo) !== text(stored.managerAssignedTo) && next.status !== 'Draft' && !decides) return no('Only the approver can pass this letter to somebody else.', 403);
    if (text(next.archivedAt) && !text(stored.archivedAt) && ['review', 'sign', 'ready'].includes(stage) && !DISPATCHED.includes(next.status)) return no('This letter is still being approved or sent. It stays in the list until that is done.', 409);

    if (text(next.delivery) !== text(stored.delivery)) {
      if (!handlesLetters(who)) return no('Only Administration records that a letter was received.', 403);
      if (stage !== 'sent') return no('A letter is received after it is sent.', 409);
      if (!next.delivery?.receivedBy || !next.delivery.date) return no('Write who received the letter and when.', 400);
      letter.delivery = { ...next.delivery, by: by.userName, at: now };
      action = 'Received';
    }

    const to = next.status;
    if (moved || signing) {
      if (['Pending Manager Approval', 'Resubmitted'].includes(to) && ['draft', 'returned', 'review'].includes(stage)) {
        if (!handlesLetters(who)) return no('Only Administration can send this letter for approval.', 403);
        Object.assign(letter, { submittedAt: now, signatures: [], approvedBy: undefined, approvalDate: undefined });
        action = 'Submitted';
      } else if (to === 'Draft' && ['draft', 'returned', 'review'].includes(stage)) {
        action = 'Back to draft';
      } else if (to === 'Approved' && ['review', 'sign'].includes(stage)) {
        if (!decides) return no(wroteLetter(stored, who) ? 'Somebody else must approve and sign a letter you wrote.' : 'This letter waits for another approver.', 403);
        if (stage === 'review') Object.assign(letter, { approvedBy: by.userName, approvalDate: today });
        if (signing) {
          const drawn = next.signatures[next.signatures.length - 1];
          const signature: DigitalSignature = { id: drawn.id, dataUrl: '', userId: by.user, userName: by.userName, userRole: String(who.role || ''), signedAt: now };
          letter.signatures = [signature];
        }
        action = signing ? 'Signed' : 'Approved';
      } else if (['Returned for Correction', 'Rejected'].includes(to) && ['review', 'sign'].includes(stage)) {
        if (!decides) return no('Only the approver can return or reject this letter.', 403);
        Object.assign(letter, { signatures: [], approvedBy: undefined, approvalDate: undefined });
        action = to === 'Rejected' ? 'Rejected' : 'Returned';
      } else if (DISPATCHED.includes(to) && stage === 'ready') {
        letter.sentDate = today;
        action = 'Sent';
      } else if (to === 'Archived' && ['draft', 'returned', 'sent'].includes(stage)) {
        action = 'Archived';
      } else {
        return no(DISPATCHED.includes(to) ? 'A letter is sent after it is approved and signed.' : `A letter cannot go from "${stored.status}" to "${to}".`, 409);
      }
    }
  }
  const entries = newOnes(next.auditTrail, stored.auditTrail);
  if (action && !entries.length) entries.push({ id: `${stored.id}-${letter.rev}`, letterId: stored.id, action, user: '', userName: '', date: now, details: '' });
  letter.auditTrail = [...trail(entries, borrowed ? `on behalf of ${borrowed.name || borrowed.username}` : ''), ...(stored.auditTrail ?? [])];
  return { letter, action };
}

/** The incoming letter this outgoing one answers. */
export const answeredLetter = <T extends Letter>(letter: Partial<Letter>, all: T[]): T | undefined => {
  const refs = [letter.threadId, letter.referenceNo].filter(Boolean);
  return letter.direction === 'Outgoing' && refs.length ? all.find(l => l.direction === 'Incoming' && refs.some(ref => ref === l.letterNo || ref === l.issuedNo)) : undefined;
};
/** Working days to answer a letter: 5, or 2 when it is high or urgent. */
export const replyDays = (priority: unknown) => (priority === 'High' || priority === 'Urgent' ? 2 : 5);

/** The refusals above in Arabic. The server answers in English, like every other route. */
const REFUSALS_AR: [RegExp, string][] = [
  [/^Somebody else changed/, 'غيّر شخص آخر هذا الخطاب قبلك. تظهر الآن أحدث نسخة؛ أعد إدخال تغييرك.'],
  [/^Only Administration can add/, 'الإدارة وحدها تضيف الخطابات.'],
  [/^Only the General Manager or the Administration manager/, 'المدير العام أو مدير الإدارة فقط يكتب التوجيه.'],
  [/^Only Administration records/, 'الإدارة وحدها تسجّل استلام الخطاب.'],
  [/^A letter is received after/, 'يُسجَّل الاستلام بعد إرسال الخطاب.'],
  [/^Write who received/, 'اكتب من استلم الخطاب ومتى.'],
  [/^Human Resources has no salary/, 'لا يوجد راتب مسجل لهذا الموظف في الموارد البشرية. أعد الخطاب للتصحيح.'],
  [/^Only Administration can change this letter/, 'الإدارة وحدها تغيّر هذا الخطاب. اكتب ردك أسفله.'],
  [/^Only Administration or the approver/, 'الإدارة أو المعتمِد فقط يمكنهما تغيير هذا الخطاب.'],
  [/^An incoming letter is not signed/, 'الخطاب الوارد لا يُوقّع هنا.'],
  [/^This letter is closed/, 'هذا الخطاب مغلق. يمكن للمدير إعادة فتحه.'],
  [/^An approved letter cannot be changed/, 'لا يمكن تغيير خطاب معتمد. يعيده المعتمِد للتصحيح أولًا.'],
  [/^Only Administration can change the text/, 'الإدارة وحدها تغيّر نص هذا الخطاب.'],
  [/^Only the approver can pass/, 'المعتمِد وحده يحوّل هذا الخطاب إلى شخص آخر.'],
  [/^This letter is still being approved/, 'ما زال هذا الخطاب قيد الاعتماد أو الإرسال، ويبقى في القائمة حتى يكتمل ذلك.'],
  [/^Only Administration can send/, 'الإدارة وحدها ترسل هذا الخطاب للاعتماد.'],
  [/^Somebody else must approve/, 'يجب أن يعتمد ويوقّع شخص آخر الخطاب الذي كتبته.'],
  [/^This letter waits for another/, 'هذا الخطاب بانتظار معتمِد آخر.'],
  [/^Only the approver can return/, 'المعتمِد وحده يعيد هذا الخطاب أو يرفضه.'],
  [/^A letter is sent after/, 'يُرسل الخطاب بعد اعتماده وتوقيعه.'],
  [/^A letter cannot go/, 'لا يمكن نقل الخطاب إلى هذه المرحلة.'],
  [/^This letter is confidential/, 'هذا الخطاب سري.'],
  [/^Official letters stay/, 'تبقى الخطابات الرسمية محفوظة. أرشف الخطاب بدلًا من حذفه.'],
  [/^Choose somebody else/, 'اختر معتمِدًا آخر: لا يعتمد أحد خطابًا كتبه.'],
  [/^There is no General Manager/, 'لا يوجد حساب للمدير العام. أضفه في حسابات المستخدمين أولًا.'],
  [/^Could not reach/, 'تعذر الوصول إلى الخادم. التغيير محفوظ في هذا المتصفح ويُرسل مع تغييرك التالي.'],
];
export const letterErrorText = (error: string, arabic: boolean) => (arabic ? REFUSALS_AR.find(([words]) => words.test(error))?.[1] ?? 'لم يُحفظ التغيير. حاول مرة أخرى.' : error);
