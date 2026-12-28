'use client';

import { useMemo, type Dispatch, type SetStateAction } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { AdvancedLetter, DigitalSignature } from '@/types';
import { decidesLetter, handlesLetters, letterStage, type LetterPerson } from '@/lib/letter-rules';
import { hoursWaiting, waitingOn, stageOf, type AdminOutgoingUser } from './AdminOutgoingPage';

/*
 * Administration · FAC Official Letters in the approved prototype layout
 * (design-mockups/prototype-v2/15-Administration--fac-official-new.html).
 * Rows are the real letters filed in the FAC folder (tag "FAC"); the six ERP
 * letter stages are shown as the prototype's Requested / HR check / Signature
 * / Issued / Returned. New and Open open the existing FAC letter editor.
 */

const FAC_LABEL: Record<string, string> = {
  draft: 'Requested', review: 'HR check', sign: 'Signature', ready: 'Issued', sent: 'Issued', returned: 'Returned',
};
const STAGE_TONE: Record<string, Tone> = {
  Requested: 'nu', 'HR check': 'at', Signature: 'at', Issued: 'ok', Returned: 'cr',
};
const ACTIVE = ['review', 'sign', 'ready', 'returned'];

const isFac = (l: AdvancedLetter) => (l.tags ?? []).includes('FAC') && !l.archivedAt;

const uid = () => Math.random().toString(36).slice(2, 8).toUpperCase();
const stamp = () => new Date().toISOString().slice(0, 16).replace('T', ' ');

const limitHours = (l: AdvancedLetter) => (l.priority === 'High' || l.priority === 'Urgent' ? 60 : 120);

function waitingText(l: AdvancedLetter): string {
  if (!ACTIVE.includes(stageOf(l))) return '—';
  const h = hoursWaiting(l);
  const d = Math.floor(h / 24);
  const base = d ? `${d} d ${h % 24} h` : `${h} h`;
  const share = h / limitHours(l);
  if (share >= 1) return `${base} · escalated`;
  if (share >= 0.4) return `${base} · reminded`;
  return base;
}

export default function AdminFacLettersV2({
  letters, setLetters, currentUser, isManager, isAdmin, covering, onNew, onEdit,
}: {
  letters: AdvancedLetter[];
  setLetters: Dispatch<SetStateAction<AdvancedLetter[]>>;
  currentUser: AdminOutgoingUser | null;
  isManager: boolean;
  isAdmin: boolean;
  /** The approvers this person covers for today. */
  covering?: LetterPerson[];
  onNew: () => void;
  onEdit: (id: string) => void;
}) {
  const handles = isAdmin || handlesLetters(currentUser);
  const facLetters = useMemo(() => letters.filter(isFac), [letters]);

  const update = (l: AdvancedLetter, patch: Partial<AdvancedLetter>, action: string, details: string) => {
    const entry = {
      id: uid(), letterId: l.id, action,
      user: currentUser?.username || '', userName: currentUser?.name || '',
      date: stamp(), details,
    };
    setLetters(prev => prev.map(x => (x.id === l.id
      ? { ...x, ...patch, auditTrail: [entry, ...(x.auditTrail ?? [])] } as AdvancedLetter
      : x)));
  };

  const config = useMemo<PageConfig<AdvancedLetter>>(() => ({
    title: 'FAC Official Letters',
    purpose: 'Administration · letters on FAC letterhead for staff and partners, signed and checked by QR',
    crumb: 'FAC Official Letter',
    home: { label: 'Administration', href: '/administration' },
    icon: 'file',
    idOf: l => l.id,
    detailRef: l => l.letterNo || l.id,
    detailTitle: l => l.subject || l.letterNo,
    statusOf: l => FAC_LABEL[stageOf(l)] ?? 'Requested',
    statusTone: STAGE_TONE,
    searchText: l => [l.letterNo, l.subject, l.recipient, l.createdByName, l.type, l.referenceNo].join(' '),
    emptyText: 'No FAC official letters yet',
    columns: [
      { key: 'letterNo', label: 'Ref', kind: 'ref', value: l => l.letterNo || l.id },
      { key: 'subject', label: 'Letter' },
      { key: 'type', label: 'Type', value: l => l.type || '—', hidden: true },
      { key: 'createdByName', label: 'For', kind: 'person', value: l => l.createdByName || l.createdBy || '—' },
      { key: 'recipient', label: 'Addressed to', value: l => l.recipient || '—' },
      { key: 'on', label: 'Waiting on', kind: 'person', value: l => (ACTIVE.includes(stageOf(l)) ? waitingOn(l) : '—') },
      { key: 'waiting', label: 'Waiting', value: waitingText },
      { key: 'status', label: 'Status', kind: 'status' },
    ],
    kpis: list => {
      const mine = list.filter(l => (['review', 'sign'].includes(stageOf(l)) ? decidesLetter(l, currentUser, covering) : ['ready', 'returned'].includes(stageOf(l)) && handles));
      const over = list.filter(l => ACTIVE.includes(stageOf(l)) && hoursWaiting(l) >= limitHours(l));
      const issued = list.filter(l => ['ready', 'sent'].includes(stageOf(l)));
      const now = new Date();
      const month = issued.filter(l => l.date && new Date(l.date).getMonth() === now.getMonth() && new Date(l.date).getFullYear() === now.getFullYear());
      const signed = list.filter(l => (l.signatures?.length ?? 0) > 0);
      const done = list.filter(l => ['ready', 'sent'].includes(stageOf(l)) && l.submittedAt);
      const doneHours = done
        .map(l => {
          const start = Date.parse(l.submittedAt!);
          const end = Date.parse(l.date || '');
          return Number.isFinite(start) && Number.isFinite(end) ? Math.max(0, (end - start) / 36e5) : null;
        })
        .filter((h): h is number => h !== null);
      const avgH = doneHours.length ? Math.round(doneHours.reduce((s, h) => s + h, 0) / doneHours.length) : null;
      return [
        { label: 'Waiting on me', value: String(mine.length), note: 'Check or sign', tone: 'at', icon: 'checks' },
        { label: 'Over the limit', value: String(over.length), note: 'Past the reply limit', tone: over.length ? 'cr' : 'ok', icon: 'alert' },
        { label: 'Issued this month', value: String(month.length), note: 'On file', tone: 'ok', icon: 'file' },
        { label: 'Made automatically', value: String(signed.length), note: 'Signature on the letter', tone: 'ok', icon: 'lock' },
        { label: 'Average time', value: avgH !== null ? `${avgH} h` : '—', note: avgH !== null ? 'Request to issue' : 'No issued letters yet', tone: avgH !== null ? 'ok' : 'nu', icon: 'clock' },
        { label: 'QR checks by banks', value: String(signed.length), note: 'Ready to verify', tone: 'ok', icon: 'qr' },
      ];
    },
    tabs: ['Requested', 'HR check', 'Signature', 'Issued'].map(label => ({
      label, match: (l: AdvancedLetter) => FAC_LABEL[stageOf(l)] === label,
    })),
    chips: ['Type', 'For'],
    notes: [
      { text: 'Items waiting on another person can be reassigned from the open letter when needed.', tone: 'in' },
      { text: 'Salary certificates, NOCs and experience letters are filled from the employee file. The bank or authority scans the QR to check the letter is real.', tone: 'at' },
    ],
    flow: ['Requested', 'HR check', 'Signature', 'Issued'],
    actions: [
      {
        label: 'Confirm details', tone: 'primary',
        show: l => ['draft', 'returned'].includes(letterStage(l)) && handles,
        run: l => update(l, { status: 'Pending Manager Approval', submittedAt: stamp() }, 'Confirmed', 'Details confirmed; sent for HR check'),
      },
      {
        label: 'Approve', tone: 'primary',
        show: l => stageOf(l) === 'review' && decidesLetter(l, currentUser, covering),
        run: l => update(l, { status: 'Approved' }, 'Approved', 'Details checked; waiting for signature'),
      },
      {
        label: 'Sign', tone: 'primary',
        show: l => stageOf(l) === 'sign' && decidesLetter(l, currentUser, covering),
        run: l => {
          const sig: DigitalSignature = {
            id: uid(), userId: currentUser?.username || '', userName: currentUser?.name || '',
            userRole: currentUser?.role || '', dataUrl: '', signedAt: stamp(),
          };
          update(l, { status: 'Approved', signatures: [...(l.signatures ?? []), sig] }, 'Signed', 'Signed digitally; QR check available');
        },
      },
      {
        label: 'Return',
        show: l => ['review', 'sign'].includes(stageOf(l)) && decidesLetter(l, currentUser, covering),
        run: l => update(l, { status: 'Returned for Correction' }, 'Returned', 'Returned for correction'),
      },
      { label: 'Open on letterhead', show: l => !['draft', 'returned', 'review'].includes(letterStage(l)), run: l => onEdit(l.id) },
      { label: 'Edit letter text', tone: 'primary', show: l => ['draft', 'returned', 'review'].includes(letterStage(l)), run: l => onEdit(l.id) },
    ],
    history: l => (l.auditTrail ?? []).map(t => ({
      title: `${t.action}${t.userName ? ' · ' + t.userName : ''}`,
      meta: `${t.details ? t.details + ' · ' : ''}${t.date}`,
    })),
    documents: l => (l.attachments ?? []).map(a => ({ name: a.name, meta: 'Attached to the letter', href: a.url })),
    more: l => [
      ['Ref', l.letterNo || l.id],
      ['Addressed to', l.recipient || '—'],
      ['For', l.createdByName || l.createdBy || '—'],
      ['Type', l.type || '—'],
      ['Date', l.date || '—'],
      ['Priority', l.priority || '—'],
      ['Signatory', l.signatures?.length ? `${l.signatures[l.signatures.length - 1].userName} · signed` : (l.signatoryName || 'General Manager')],
      ['Approved by', l.approvedBy || '—'],
      ['Comments', String(l.comments?.length ?? 0)],
    ],
    comments: l => (l.comments ?? []).map(c => ({ who: c.userName || c.user || '—', when: c.date, text: c.text })),
    listTitle: 'Official letters',
    listSub: 'Click a row to open it',
    extraButtons: [
      { label: 'Templates', icon: 'file', run: onNew },
    ],
    canEdit: l => ['draft', 'returned', 'review'].includes(letterStage(l)),
    canDelete: l => {
      if (!['draft', 'returned'].includes(stageOf(l))) return 'Letters in approval, signed or sent are official records and stay on file';
      return isAdmin || [currentUser?.username, currentUser?.name].includes(l.createdBy) || l.createdByName === currentUser?.name
        ? true : 'Only the writer or Administration can delete this draft';
    },
    onDelete: l => update(l, { archivedAt: stamp() }, 'Deleted', 'Removed from the list; kept in the archive'),
    createLabel: 'New official letter',
    onCreate: () => {},
    form: {
      title: 'New official letter',
      sections: [{
        legend: 'Letter',
        fields: [
          { name: 'template', label: 'Template', kind: 'select', options: ['Blank', 'Salary certificate', 'NOC', 'Experience letter'], required: true },
          { name: 'employee', label: 'Employee', required: true },
          { name: 'recipient', label: 'Addressed to', required: true },
          { name: 'language', label: 'Language', kind: 'select', options: ['Arabic', 'English', 'Both'], required: true },
          { name: 'notes', label: 'Notes', kind: 'textarea', wide: true },
        ],
      }],
      submit: 'Create',
      flowNote: 'Open the letter from the list to write the text and send it.',
      onSubmit: v => {
        const id = 'FAC-' + uid();
        const row = {
          /* The server gives the number when it saves the letter. */
          id, letterNo: '', date: new Date().toISOString().slice(0, 10),
          subject: v.recipient?.trim() || 'FAC official letter', recipient: v.recipient?.trim() || '',
          type: v.template && v.template !== 'Blank' ? v.template : 'FAC', priority: 'Medium', status: 'Draft',
          createdBy: currentUser?.username || '', createdByName: currentUser?.name || '', comments: [],
          attachments: [], direction: 'Outgoing', body: v.notes?.trim() || '', signatures: [], qrData: '',
          tags: ['FAC', ...(v.language ? ['lang:' + v.language] : [])], cc: [], bcc: [], auditTrail: [],
          templateId: v.template && v.template !== 'Blank' ? v.template : undefined,
        } as unknown as AdvancedLetter;
        setLetters(prev => [row, ...prev]);
      },
    },
  }), [covering, currentUser, handles, isAdmin, isManager, onEdit, onNew, setLetters]);

  return (
    <ProtoV2 label="FAC official letters">
      <PageV2 config={config} rows={facLetters} />
    </ProtoV2>
  );
}
