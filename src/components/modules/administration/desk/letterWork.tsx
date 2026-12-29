'use client';

import { keepNames } from '@/i18n/sentence-case';
import { useMemo } from 'react';
import type { RowAction, Tone } from '@/components/proto-v2/types';
import { answeredLetter, decidesLetter, handlesLetters, letterStage, mayInstruct, mayReadLetter } from '@/lib/letter-rules';
import { printSheets, sheetHtml } from '@/lib/letter-sheet';
import { isMe, text } from '@/lib/office-rules';
import { apiJson } from '@/lib/api-client';
import { ORG_DEPARTMENTS } from '@/lib/org-rules';
import { generateQRDataURL } from '@/lib/qr';
import type { AdvancedLetter, DigitalSignature } from '@/types';
import type { Marks } from '@/lib/letter-sheet';
import { checkAddress, go, nowText, openLetter, uid, useAdmin } from './shared';
import { useOffice } from './useOffice';

/* What people do with a letter: the lists, the paper page and the manager's desk use the same steps. */

export const OUT_LABEL: Record<string, string> = { draft: 'Draft', review: 'Review', sign: 'Signature', ready: 'Dispatch', sent: 'Sent', returned: 'Returned', closed: 'Filed' };
export const OUT_TONE: Record<string, Tone> = { Draft: 'nu', Review: 'at', Signature: 'at', Dispatch: 'in', Sent: 'ok', Received: 'ok', Returned: 'cr', Filed: 'nu' };
export const outFace = (l: AdvancedLetter) => (letterStage(l) === 'sent' && l.delivery ? 'Received' : OUT_LABEL[letterStage(l)]);
export const IN_TONE: Record<string, Tone> = { Registered: 'nu', Assigned: 'at', 'In progress': 'in', Replied: 'ok', Closed: 'ok' };
export const faceTone = (l: AdvancedLetter, face: string): Tone => (l.direction === 'Incoming' ? IN_TONE : OUT_TONE)[face] ?? 'nu';
export const INSTRUCTIONS = ['Study and reply', 'Give your opinion', 'Prepare a reply for me', 'For information', 'Meet with them'];

const hours = (from: unknown) => { const t = Date.parse(text(from).replace(' ', 'T') + (/[zZ]$|\d{2}:\d{2}$/.test(text(from)) && text(from).length > 10 ? 'Z' : '')); return Number.isFinite(t) ? Math.max(0, Math.round((Date.now() - t) / 36e5)) : 0; };
/** Hours since the letter came to the person it waits for. */
export const waited = (l: AdvancedLetter) => hours(l.direction === 'Outgoing' ? l.submittedAt || l.date : l.instructionAt || l.date);
export const spell = (h: number) => (h >= 24 ? `${Math.floor(h / 24)} d ${h % 24} h` : `${h} h`);
/** 5 working days for a letter on its way out, 2 when it is high or urgent. */
export const overLimit = (l: AdvancedLetter) => ['review', 'sign', 'ready', 'returned'].includes(letterStage(l)) && waited(l) >= (['High', 'Urgent'].includes(l.priority) ? 48 : 120);

export function useLetterWork() {
  const { letters, setLetters, currentUser, isAdmin, covering } = useAdmin();
  const office = useOffice();
  return useMemo(() => {
    const me = currentUser;
    const handles = isAdmin || handlesLetters(me);
    const mail = letters.filter(l => !l.archivedAt);
    keepNames(mail.flatMap(l => [l.recipient, l.senderName, l.senderDept].filter((n): n is string => !!n)));
    const answered = new Set(mail.filter(l => l.direction === 'Outgoing').flatMap(l => [l.threadId, l.referenceNo]).filter(Boolean) as string[]);
    const inFace = (l: AdvancedLetter) => {
      if (['Archived', 'Completed', 'Rejected'].includes(l.status)) return l.status === 'Completed' ? 'Replied' : 'Closed';
      if (l.status === 'Sent') return 'Replied';
      if (['Approved', 'Pending Manager Approval', 'Resubmitted', 'Returned for Correction'].includes(l.status) || [l.letterNo, l.issuedNo].some(no => !!no && answered.has(no))) return 'In progress';
      return l.assignTo || l.respDept ? 'Assigned' : 'Registered';
    };
    const face = (l: AdvancedLetter) => (l.direction === 'Incoming' ? inFace(l) : outFace(l));
    const open = (l: AdvancedLetter) => (l.direction === 'Incoming' ? !['Replied', 'Closed'].includes(inFace(l)) : ['review', 'sign', 'ready', 'returned'].includes(letterStage(l)));
    const late = (l: AdvancedLetter) => (l.direction === 'Incoming' ? open(l) && !!l.dueDate && l.dueDate.slice(0, 10) < office.today : overLimit(l));
    const needsWord = (l: AdvancedLetter) => l.direction === 'Incoming' && ['Registered', 'Assigned'].includes(inFace(l)) && !l.instruction;
    /** Who the letter waits for, as a name. */
    const holder = (l: AdvancedLetter) => {
      if (!open(l)) return letterStage(l) === 'draft' && l.direction !== 'Incoming' ? l.createdByName || l.createdBy || '—' : '—';
      if (l.direction === 'Incoming') return l.assignTo ? office.nameOf(l.assignTo) : l.respDept || 'General Manager';
      const s = letterStage(l);
      return s === 'returned' ? l.createdByName || l.createdBy || '—' : s === 'ready' ? 'Administration' : l.managerAssignedTo ? office.nameOf(l.managerAssignedTo) : office.signer?.name || 'General Manager';
    };
    const decides = (l: AdvancedLetter) => ['review', 'sign'].includes(letterStage(l)) && l.direction !== 'Incoming' && decidesLetter(l, me, covering);
    const mine = (l: AdvancedLetter) => {
      if (!open(l)) return false;
      if (l.direction === 'Incoming') return isMe(me, l.assignTo) || (needsWord(l) && mayInstruct(me) && !l.assignTo);
      const s = letterStage(l);
      return decides(l) || (s === 'ready' && handles) || (s === 'returned' && (isMe(me, l.createdBy) || isMe(me, l.createdByName)));
    };
    const line = (id: string, action: string, details: string) => ({ id: uid(), letterId: id, action, user: me?.username || '', userName: me?.name || '', date: nowText(), details });
    const update = (l: AdvancedLetter, patch: Partial<AdvancedLetter>, action: string, details = '', words = '') => setLetters(prev => prev.map(x => (x.id === l.id ? {
      ...x, ...patch, auditTrail: [line(l.id, action, details), ...(x.auditTrail ?? [])],
      ...(words ? { comments: [...(x.comments ?? []), { id: uid(), user: me?.username || '', userName: me?.name || '', text: words, date: nowText() }] } : {}),
    } : x)));
    const comment = (l: AdvancedLetter, words: string) => setLetters(prev => prev.map(x => (x.id === l.id ? { ...x, comments: [...(x.comments ?? []), { id: uid(), user: me?.username || '', userName: me?.name || '', text: words, date: nowText() }] } : x)));
    const submit = (l: AdvancedLetter) => update(l, { status: 'Pending Manager Approval' }, 'Submitted', 'Sent to the General Manager');
    const sign = (l: AdvancedLetter) => {
      const drawn: DigitalSignature = { id: uid(), userId: me?.username || '', userName: me?.name || '', userRole: me?.role || '', dataUrl: '', signedAt: nowText() };
      update(l, { status: 'Approved', signatures: [...(l.signatures ?? []), drawn] }, 'Signed', 'Approved and signed');
    };
    const back = (l: AdvancedLetter, reason: string) => update(l, { status: 'Returned for Correction', revisionComment: reason }, 'Returned', reason, reason);
    const sent = (l: AdvancedLetter, how = '') => update(l, { status: 'Sent' }, 'Sent', how);
    const received = (l: AdvancedLetter, v: Record<string, string>) => update(l, { delivery: { method: v.method, receivedBy: v.receivedBy.trim(), date: v.date, note: v.note?.trim() || undefined } }, 'Received', `${v.receivedBy} · ${v.method}`);
    const instruct = (l: AdvancedLetter, v: Record<string, string>) => {
      const person = v.assign ? office.handleOf(v.assign) : l.assignTo, due = v.due || l.dueDate?.slice(0, 10) || '', follow = v.follow === 'Yes' && !!person;
      // Checked before the letter is saved: a directive without a date would be refused after it.
      if (follow && (!due || due < office.today)) return { error: 'A directive needs a date to answer by, today or later.' };
      update(l, {
        instruction: [v.kind, v.note?.trim()].filter(Boolean).join(': '), assignTo: person || undefined, respDept: v.dept || l.respDept, copyTo: v.copies ? v.copies.split(',').map(c => c.trim()).filter(Boolean) : l.copyTo, dueDate: v.due || l.dueDate,
      }, 'Instructed', [v.kind, v.dept].filter(Boolean).join(' · '));
      if (follow) return office.act('directive.add', { title: l.subject, owner: person, due, note: v.note, source: l.letterNo }, 'Sent, and followed up as a directive');
      return { message: 'Instruction sent' };
    };
    const print = async (l: AdvancedLetter): Promise<{ error?: string }> => {
      try {
        const marks = await apiJson<Marks>('/api/letters/print?id=' + encodeURIComponent(l.id));
        const address = checkAddress(marks), qr = address ? await generateQRDataURL(address, 260) : '';
        return printSheets(sheetHtml(l.signatoryName || l.signatures?.length ? l : { ...l, signatoryName: office.signer?.name }, marks, qr), l.letterNo || 'Letter') ? {} : { error: 'The browser blocked the print window. Allow pop-ups for the ERP and try again.' };
      } catch (cause) { return { error: cause instanceof Error ? cause.message : 'The letter could not be printed.' }; }
    };
    const removable = (l: AdvancedLetter) => (!['draft', 'returned'].includes(letterStage(l)) ? 'Letters in approval, signed or sent are official records and stay on file'
      : handles || isMe(me, l.createdBy) ? true : 'Only the writer or Administration can delete this draft');
    const outActions: RowAction<AdvancedLetter>[] = [
      { label: 'Approve and sign', tone: 'primary', show: decides, run: sign },
      { label: 'Send for approval', tone: 'primary', show: l => l.direction !== 'Incoming' && handles && letterStage(l) === 'returned', run: submit },
      { label: 'Mark as sent', tone: 'primary', show: l => l.direction !== 'Incoming' && letterStage(l) === 'ready' && handles, run: (l, v) => sent(l, v?.method),
        ask: { title: 'Send the letter', submit: 'Mark as sent', fields: [{ name: 'method', label: 'How it goes', kind: 'select', required: true, options: ['Email', 'By hand', 'Courier', 'Government portal'] }] } },
      { label: 'Record receipt', tone: 'primary', show: l => l.direction !== 'Incoming' && letterStage(l) === 'sent' && !l.delivery && handles, run: (l, v) => received(l, v ?? {}),
        ask: { title: 'Who received the letter', submit: 'Save receipt', initial: () => ({ date: office.today }), fields: [{ name: 'receivedBy', label: 'Received by', required: true }, { name: 'method', label: 'Proof', kind: 'select', required: true, options: ['Stamped copy', 'Email answer', 'Courier receipt', 'Portal receipt'] }, { name: 'date', label: 'Date', kind: 'date', required: true }, { name: 'note', label: 'Note' }] } },
      { label: 'Return', show: decides, run: (l, v) => back(l, v?.reason || ''), ask: { title: 'Return for correction', submit: 'Return', fields: [{ name: 'reason', label: 'What must change', kind: 'textarea', required: true, wide: true }] } },
      { label: 'Open the letter', show: l => l.direction !== 'Incoming', run: l => openLetter(l.id) },
      { label: 'Print', show: l => l.direction !== 'Incoming' && ['ready', 'sent', 'closed'].includes(letterStage(l)), run: print },
    ];
    const canWork = (l: AdvancedLetter) => handles || isMe(me, l.assignTo);
    const inActions: RowAction<AdvancedLetter>[] = [
      { label: 'Give instruction', tone: 'primary', show: l => l.direction === 'Incoming' && open(l) && mayInstruct(me), run: (l, v) => instruct(l, v ?? {}),
        ask: {
          title: 'What must be done', submit: 'Send', initial: l => ({ kind: INSTRUCTIONS.find(i => l.instruction?.startsWith(i)) ?? '', dept: l.respDept ?? '', assign: l.assignTo ? office.labelOf(l.assignTo) : '', copies: (l.copyTo ?? []).join(', '), due: l.dueDate?.slice(0, 10) ?? '', follow: 'No' }),
          fields: [
            { name: 'kind', label: 'Instruction', kind: 'select', required: true, options: INSTRUCTIONS }, { name: 'dept', label: 'Department that answers', kind: 'select', options: [...DEPARTMENT_NAMES] },
            { name: 'assign', label: 'Person who answers', kind: 'select', options: office.names }, { name: 'due', label: 'Answer by', kind: 'date' },
            { name: 'copies', label: 'Copies to', kind: 'select', multiple: true, options: [...DEPARTMENT_NAMES], wide: true }, { name: 'follow', label: 'Follow it up as a directive', kind: 'select', options: ['No', 'Yes'] },
            { name: 'note', label: 'In your words', kind: 'textarea', wide: true },
          ],
        } },
      { label: 'Accept', tone: 'primary', show: l => l.direction === 'Incoming' && ['Registered', 'Assigned'].includes(inFace(l)) && canWork(l) && !!l.instruction, run: l => update(l, { status: 'Approved', assignTo: l.assignTo || me?.name || me?.username }, 'Accepted', 'Work on the reply started') },
      { label: 'Write a reply', tone: 'primary', show: l => l.direction === 'Incoming' && open(l) && handles, run: l => go('write', { reply: l.id }) },
      { label: 'Close without a reply', tone: 'danger', show: l => l.direction === 'Incoming' && open(l) && handles, run: (l, v) => update(l, { status: 'Archived' }, 'Closed', v?.reason || '', v?.reason || ''),
        ask: { title: 'Close the letter', submit: 'Close', fields: [{ name: 'reason', label: 'Why it needs no reply', kind: 'textarea', required: true, wide: true }] } },
    ];
    /** The letters, meetings and directives that belong together: what came in, and what answered it. */
    const thread = (l: AdvancedLetter) => {
      const first = l.direction === 'Incoming' ? l : answeredLetter(l, mail);
      const nos = [first?.letterNo, first?.issuedNo].filter(Boolean) as string[];
      return { first, answers: first ? mail.filter(o => o.direction === 'Outgoing' && [o.threadId, o.referenceNo].some(r => !!r && nos.includes(r))) : l.direction === 'Incoming' ? [] : [l], directives: office.records.directive.filter(d => [l.letterNo, ...nos].includes(text(d.source))) };
    };
    return { mail, me, handles, face, inFace, open, late, needsWord, holder, decides, mine, line, update, comment, submit, sign, back, sent, received, instruct, print, removable, outActions, inActions, thread, reads: (l: AdvancedLetter) => mayReadLetter(l, me) };
  }, [letters, setLetters, currentUser, isAdmin, covering, office]);
}
export type LetterWork = ReturnType<typeof useLetterWork>;
/** The names of the departments a letter can go to. */
export const DEPARTMENT_NAMES: string[] = ORG_DEPARTMENTS.map(d => d.name);
