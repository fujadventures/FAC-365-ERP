'use client';

import { useMemo, type Dispatch, type SetStateAction } from 'react';
import { openOutOfOffice } from '@/lib/approval-ui';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { AdminComment, AdvancedLetter, DigitalSignature } from '@/types';
import { hoursWaiting, stageOf, waitingOn, type AdminOutgoingUser } from './AdminOutgoingPage';
import { USERS } from '@/data/users';

/** The people a letter can be sent to for approval (same list the full letter editor uses). */
const APPROVERS = USERS.filter(u => u.role === 'Manager' || u.role === 'admin' || u.role === 'Super Admin');

/*
 * Administration · Outgoing Letters in the approved prototype layout
 * (design-mockups/prototype-v2/15-Administration--outgoing-new.html,
 * specs `_build/specs_new/admin_new.py`). Rows are the real server letters;
 * the ERP statuses are kept and shown as the prototype's six stages.
 * New and Edit open the existing letter editor (OfficialLetters).
 */

const STAGE_LABEL: Record<string, string> = {
  draft: 'Draft', review: 'Review', sign: 'Signature', ready: 'Dispatch', sent: 'Sent', returned: 'Returned',
};
const STAGE_TONE: Record<string, Tone> = {
  Draft: 'nu', Review: 'at', Signature: 'at', Dispatch: 'in', Sent: 'ok', Returned: 'cr',
};
const ACTIVE = ['review', 'sign', 'ready', 'returned'];

/** Reply limit: 120 h, or 60 h for High and Urgent. Reminders at 40% and 80%, escalated at 100%. */
const limitHours = (l: AdvancedLetter) => (l.priority === 'High' || l.priority === 'Urgent' ? 60 : 120);

function waitingText(l: AdvancedLetter): string {
  if (!ACTIVE.includes(stageOf(l))) return '—';
  const h = hoursWaiting(l);
  const d = Math.floor(h / 24);
  const base = d ? `${d} d ${h % 24}h` : `${h} h`;
  const share = h / limitHours(l);
  if (share >= 1) return `${base} · escalated`;
  if (share >= 0.4) return `${base} · reminded`;
  return base;
}

const uid = () => Math.random().toString(36).slice(2, 8).toUpperCase();
const today = () => new Date().toISOString().slice(0, 10);
const stamp = () => new Date().toISOString().slice(0, 16).replace('T', ' ');

export default function AdminOutgoingV2({
  letters, setLetters, currentUser, isManager, isAdmin, onNew, onEdit, onNotify,
}: {
  letters: AdvancedLetter[];
  setLetters: Dispatch<SetStateAction<AdvancedLetter[]>>;
  currentUser: AdminOutgoingUser | null;
  isManager: boolean;
  isAdmin: boolean;
  onNew: () => void;
  onEdit: (id: string) => void;
  onNotify?: (type: string, message: string) => void;
}) {
  const me = currentUser?.name || currentUser?.username || '';
  const outgoing = useMemo(() => letters.filter(l => l.direction === 'Outgoing' && !l.archivedAt), [letters]);

  /** Same rule as before: managers and Administration act on letters in review, signature and dispatch; authors fix returned ones. */
  const waitingOnMe = (l: AdvancedLetter) => {
    const s = stageOf(l);
    if (s === 'returned') return isAdmin || (l.createdByName || l.createdBy) === me;
    return ['review', 'sign', 'ready'].includes(s) && (isManager || isAdmin);
  };

  const update = (l: AdvancedLetter, patch: Partial<AdvancedLetter>, action: string, details: string) => {
    const entry = { id: uid(), letterId: l.id, action, user: currentUser?.username || '', userName: currentUser?.name || '', date: stamp(), details };
    setLetters(prev => prev.map(x => (x.id === l.id ? { ...x, ...patch, auditTrail: [entry, ...(x.auditTrail ?? [])] } as AdvancedLetter : x)));
  };

  const config = useMemo<PageConfig<AdvancedLetter>>(() => ({
    title: 'Outgoing Letters',
    purpose: 'Administration · write, approve, sign and send every official letter, and see who it is waiting on',
    crumb: 'Outgoing Letters',
    home: { label: 'Administration', href: '/administration' },
    icon: 'send',
    idOf: l => l.id,
    detailTitle: l => l.subject || l.letterNo,
    statusOf: l => STAGE_LABEL[stageOf(l)],
    statusTone: STAGE_TONE,
    searchText: l => [l.letterNo, l.subject, l.recipient, l.createdByName, l.referenceNo, l.status].join(' '),
    emptyText: 'No outgoing letters yet',
    columns: [
      { key: 'letterNo', label: 'Letter no.', kind: 'ref', value: l => l.letterNo || l.id },
      { key: 'subject', label: 'Subject' },
      { key: 'recipient', label: 'To', value: l => l.recipient || '—' },
      { key: 'createdByName', label: 'Written by', kind: 'person', value: l => l.createdByName || l.createdBy || '—', hidden: true },
      { key: 'on', label: 'Waiting on', kind: 'person', value: l => (ACTIVE.includes(stageOf(l)) ? waitingOn(l) : '—') },
      { key: 'waiting', label: 'Waiting', value: waitingText },
      { key: 'priority', label: 'Priority', value: l => l.priority || '—' },
      { key: 'status', label: 'Status', kind: 'status', value: l => STAGE_LABEL[stageOf(l)] },
    ],
    kpis: list => {
      const now = new Date();
      const mine = list.filter(waitingOnMe);
      const over = list.filter(l => ACTIVE.includes(stageOf(l)) && hoursWaiting(l) >= limitHours(l));
      const sent = list.filter(l => stageOf(l) === 'sent' && l.date && new Date(l.date).getMonth() === now.getMonth() && new Date(l.date).getFullYear() === now.getFullYear());
      const returned = list.filter(l => stageOf(l) === 'returned');
      const signed = list.filter(l => ['ready', 'sent'].includes(stageOf(l)));
      const done = list.filter(l => stageOf(l) === 'sent' && l.approvalDate && l.date);
      const avg = done.length
        ? done.reduce((s, l) => s + Math.max(0, (Date.parse(l.approvalDate as string) - Date.parse(l.date)) / 86_400_000), 0) / done.length
        : 0;
      return [
        { label: 'Waiting on me', value: String(mine.length), note: 'Review, sign or send', tone: 'at', icon: 'checks' },
        { label: 'Over the limit', value: String(over.length), note: 'Escalated to the manager', tone: over.length ? 'cr' : 'ok', icon: 'alert' },
        { label: 'Sent this month', value: String(sent.length), note: 'Delivered and logged', tone: 'ok', icon: 'send', tab: 'Sent' },
        { label: 'Average approval', value: done.length ? `${avg.toFixed(1)} days` : '—', note: 'Target 2 days', tone: 'ok', icon: 'clock' },
        { label: 'Returned', value: String(returned.length), note: 'Needs correction', tone: returned.length ? 'cr' : 'ok', icon: 'undo' },
        { label: 'QR verified', value: signed.length ? `${Math.round((signed.filter(l => (l.signatures?.length ?? 0) > 0).length / signed.length) * 100)}%` : '—', note: 'Every signed letter', tone: 'ok', icon: 'qr' },
      ];
    },
    tabs: [
      ...['Draft', 'Review', 'Signature', 'Dispatch', 'Sent'].map(label => ({ label, match: (l: AdvancedLetter) => STAGE_LABEL[stageOf(l)] === label })),
    ],
    chips: ['To', 'Priority', 'Written by'],
    notes: [
      { text: 'Out of office: while an approver is away, the letters waiting on them go to their delegate.', tone: 'in' },
      { text: 'Reply limit 5 working days (2 for High and Urgent). Reminder at 40% and 80% of the time; at 100% it goes to the manager.', tone: 'at' },
    ],
    extraButtons: [
      { label: 'Templates', icon: 'file', run: onNew },
      { label: 'Sign with UAE PASS', icon: 'shield', disabledReason: 'Needs a UAE PASS service-provider account for FAC' },
      { label: 'Out of office', icon: 'users', run: () => openOutOfOffice() },
    ],
    flow: ['Draft', 'Review', 'Signature', 'Dispatch', 'Sent'],
    actions: [
      { label: 'Send for approval', tone: 'primary', show: l => ['draft', 'returned'].includes(stageOf(l)),
        run: l => update(l, { status: 'Pending Manager Approval', submittedAt: stamp() }, 'Submitted', 'Sent for manager approval') },
      { label: 'Approve', tone: 'primary', show: l => stageOf(l) === 'review' && (isManager || isAdmin),
        run: l => update(l, { status: 'Approved', approvedBy: currentUser?.name, approvalDate: today() }, 'Approved', 'Approved; waiting for signature') },
      { label: 'Sign', tone: 'primary', show: l => stageOf(l) === 'sign' && (isManager || isAdmin),
        run: l => {
          const sig: DigitalSignature = { id: uid(), userId: currentUser?.username || '', userName: currentUser?.name || '', userRole: currentUser?.role || '', dataUrl: '', signedAt: stamp() };
          update(l, { status: 'Approved', signatures: [...(l.signatures ?? []), sig] }, 'Signed', 'Signed digitally');
        } },
      { label: 'Mark as sent', tone: 'primary', show: l => stageOf(l) === 'ready' && (isManager || isAdmin),
        run: l => update(l, { status: 'Sent', sentDate: today() }, 'Sent', 'Marked as sent') },
      { label: 'Return', show: l => ['review', 'sign'].includes(stageOf(l)) && (isManager || isAdmin),
        run: l => update(l, { status: 'Returned for Correction' }, 'Returned', 'Returned for correction') },
    ],
    onEdit: l => onEdit(l.id),
    comments: l => (l.comments ?? []).map(c => ({ who: c.userName || c.user || '—', when: c.date, text: c.text })),
    onComment: (l, text) => {
      const c: AdminComment = { id: uid(), user: currentUser?.username || '', userName: currentUser?.name || '', text, date: stamp() };
      setLetters(prev => prev.map(x => (x.id === l.id ? { ...x, comments: [...(x.comments ?? []), c] } : x)));
      const mentions = [...new Set([...text.matchAll(/@([A-Z][\w-]*(?: [A-Z][\w-]*)*)/g)].map(m => m[1]))];
      if (mentions.length) onNotify?.('mention', `${mentions.join(', ')} mentioned on ${l.letterNo}`);
    },
    history: l => (l.auditTrail ?? []).map(t => ({ title: `${t.action}${t.userName ? ' · ' + t.userName : ''}`, meta: `${t.details ? t.details + ' · ' : ''}${t.date}` })),
    documents: l => (l.attachments ?? []).map(a => ({ name: a.name, meta: 'Attached to the letter', href: a.url })),
    more: l => [
      ['Written by', l.createdByName || l.createdBy || '—'],
      ['Letter no.', l.letterNo || l.id],
      ['Reference', l.referenceNo || '—'],
      ['Date', l.date || '—'],
      ['Type', l.type || '—'],
      ['Priority', l.priority || '—'],
      ['Signatory', l.signatures?.length ? `${l.signatures[l.signatures.length - 1].userName} · signed` : (l.signatoryName || 'General Manager')],
      ['Approved by', l.approvedBy || '—'],
      ['Comments', String(l.comments?.length ?? 0)],
    ],
    listTitle: 'Letters',
    listSub: 'Click a row to open it',
    canEdit: l => ['draft', 'returned', 'review'].includes(stageOf(l)) || isAdmin,
    canDelete: l => {
      if (!['draft', 'returned'].includes(stageOf(l))) return 'Letters in approval, signed or sent are official records and stay on file';
      return isAdmin || [currentUser?.username, currentUser?.name].includes(l.createdBy) || l.createdByName === currentUser?.name
        ? true : 'Only the writer or Administration can delete this draft';
    },
    onDelete: l => update(l, { archivedAt: stamp() }, 'Deleted', 'Removed from the list; kept in the archive'),
    createLabel: 'New letter',
    onCreate: () => {},
    form: {
      title: 'New letter',
      sections: [{
        legend: 'Letter',
        fields: [
          { name: 'template', label: 'Template', kind: 'select', options: ['Blank', 'Permit request', 'NOC request', 'Thank you', 'Bank letter'], required: true },
          { name: 'recipient', label: 'To', required: true },
          { name: 'subject', label: 'Subject', required: true },
          { name: 'language', label: 'Language', kind: 'select', options: ['Arabic', 'English', 'Both'], required: true },
          { name: 'priority', label: 'Priority', kind: 'select', options: ['Low', 'Medium', 'High', 'Urgent'] },
          { name: 'replyTo', label: 'Reply to incoming letter', kind: 'select', options: ['—', ...letters.filter(x => x.direction === 'Incoming').slice(0, 30).map(x => x.letterNo)] },
          { name: 'letterDate', label: 'Letter date', kind: 'date', required: true },
          { name: 'manager', label: 'Send for approval to', kind: 'select', options: APPROVERS.map(u => `${u.name} (${u.username})`), required: true },
          { name: 'signatoryName', label: 'Signed by (name)' },
          { name: 'signatoryPosition', label: 'Signatory position' },
          { name: 'body', label: 'Body', kind: 'textarea', required: true, wide: true },
          { name: 'closing', label: 'Closing line', wide: true },
          { name: 'attachments', label: 'Attachments', kind: 'file', wide: true },
        ],
      }],
      submit: 'Send for review',
      flowNote: 'Review → Signature → Dispatch. Letterhead layout and field positions: open the letter and choose Edit.',
      onSubmit: v => {
        const seq = letters.filter(x => x.direction === 'Outgoing').length + 1;
        const id = 'ADV-' + uid();
        const replyTo = v.replyTo && v.replyTo !== '—' ? v.replyTo : '';
        const row = {
          id, letterNo: `FAC/LTR/${new Date().getFullYear()}/${String(seq).padStart(3, '0')}`, date: v.letterDate || today(),
          managerAssignedTo: /\(([^)]+)\)$/.exec(v.manager || '')?.[1] || '',
          signatoryName: v.signatoryName?.trim() || undefined, signatoryPosition: v.signatoryPosition?.trim() || undefined, closing: v.closing?.trim() || undefined,
          subject: v.subject?.trim() || '', recipient: v.recipient?.trim() || '', description: v.subject?.trim() || '',
          type: 'External', priority: (v.priority || 'Medium') as AdvancedLetter['priority'], status: 'Pending Manager Approval',
          createdBy: currentUser?.username || '', createdByName: currentUser?.name || '', comments: [],
          attachments: (() => { try { return (JSON.parse(v.attachments || '[]') as { name: string; size: number; data: string }[]).map(f => ({ id: uid(), name: f.name, size: f.size, type: f.data.slice(5, f.data.indexOf(';')), url: f.data, uploadedAt: stamp(), uploadedBy: currentUser?.name || '' })); } catch { return []; } })(),
          direction: 'Outgoing', body: v.body || '', signatures: [], qrData: '', submittedAt: stamp(),
          templateId: v.template && v.template !== 'Blank' ? v.template : undefined,
          tags: ['OUTGOING', ...(v.language ? ['lang:' + v.language] : [])], cc: [], bcc: [],
          auditTrail: [{ id: uid(), letterId: id, action: 'Submitted', user: currentUser?.username || '', userName: currentUser?.name || '', date: stamp(), details: replyTo ? `Sent for review · reply to ${replyTo}` : 'Sent for review' }],
          ...(replyTo ? { threadId: replyTo } : {}),
        } as AdvancedLetter;
        setLetters(prev => [row, ...prev]);
      },
    },
  }), [currentUser, isAdmin, isManager, letters, me, onEdit, onNew, onNotify]);

  return (
    <ProtoV2 label="Outgoing letters">
      <PageV2 config={config} rows={outgoing} />
    </ProtoV2>
  );
}
