'use client';

import { useMemo, type Dispatch, type SetStateAction } from 'react';
import { openOutOfOffice } from '@/lib/approval-ui';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { AdminDocument, AdvancedLetter } from '@/types';
import { hoursWaiting, type AdminOutgoingUser } from './AdminOutgoingPage';

/*
 * Administration · Pending Approvals in the approved prototype layout
 * (design-mockups/prototype-v2/15-Administration--approvals-new.html).
 * Shows the real letters and documents that wait for a decision. There is no
 * new approval store: each decision is written on the record itself, with the
 * history entry the other screens already read.
 */

const STAGE_TONE: Record<string, Tone> = {
  Waiting: 'at',
  Approved: 'ok',
  'Returned for Correction': 'cr',
  Rejected: 'cr',
};

type Row =
  | { kind: 'letter'; record: AdvancedLetter }
  | { kind: 'document'; record: AdminDocument };

const uid = () => Math.random().toString(36).slice(2, 8).toUpperCase();
const today = () => new Date().toISOString().slice(0, 10);
const stamp = () => new Date().toISOString().slice(0, 16).replace('T', ' ');

const waitings = (l: AdvancedLetter) => ['Pending Manager Approval', 'Resubmitted'].includes(l.status);
const LIMIT_H = 120;

export default function AdminApprovalsV2({
  letters, setLetters, documents, setDocuments, currentUser, isManager, isAdmin, onOpenLetter, onOpenDocument,
}: {
  letters: AdvancedLetter[];
  setLetters: Dispatch<SetStateAction<AdvancedLetter[]>>;
  documents: AdminDocument[];
  setDocuments: Dispatch<SetStateAction<AdminDocument[]>>;
  currentUser: AdminOutgoingUser | null;
  isManager: boolean;
  isAdmin: boolean;
  onOpenLetter: (id: string) => void;
  onOpenDocument: (id: string) => void;
}) {
  const rows = useMemo<Row[]>(() => {
    const list: Row[] = [];
    for (const l of letters) {
      if (l.archivedAt) continue;
      if (l.isConfidential && !isManager) continue;
      /* Waiting for a decision, or decided (approved / rejected / returned) so the tabs have their history. */
      if (!['Pending Manager Approval', 'Resubmitted', 'Approved', 'Rejected', 'Returned for Correction'].includes(l.status)) continue;
      list.push({ kind: 'letter', record: l });
    }
    for (const d of documents) {
      if ((d.status || '') === 'Pending' || (d.status || '') === 'Review') list.push({ kind: 'document', record: d });
    }
    return list;
  }, [documents, letters, isManager]);

  const idOf = (r: Row) => `${r.kind}:${r.record.id}`;
  const statusOf = (r: Row) => (r.kind === 'letter'
    ? (waitings(r.record) ? 'Waiting' : r.record.status === 'Approved' ? 'Approved' : 'Rejected')
    : 'Waiting');
  /** Real checks before approving; "OK" when nothing is wrong. */
  const checkOf = (r: Row): string => {
    if (r.kind === 'document') return (r.record.attachments ?? []).length ? 'OK' : 'No file attached';
    const l = r.record;
    if (!waitings(l)) return '—';
    if (!l.recipient) return 'No recipient';
    if (!(l.body || l.description)) return 'Letter has no text';
    if (hoursWaiting(l) >= LIMIT_H) return 'Over the reply limit';
    return 'OK';
  };
  const hasWarning = (r: Row) => statusOf(r) === 'Waiting' && checkOf(r) !== 'OK';
  const me = [currentUser?.username, currentUser?.name].filter(Boolean);
  const canDecide = isManager || isAdmin;

  const decideLetter = (l: AdvancedLetter, status: 'Approved' | 'Returned for Correction' | 'Rejected', action: string) => {
    const entry = {
      id: uid(), letterId: l.id, action,
      user: currentUser?.username || '', userName: currentUser?.name || '',
      date: stamp(), details: `Status set to ${status}`,
    };
    setLetters(prev => prev.map(x => (x.id === l.id
      ? {
        ...x,
        status,
        approvedBy: status === 'Approved' ? (currentUser?.name || '') : x.approvedBy,
        approvalDate: status === 'Approved' ? today() : x.approvalDate,
        auditTrail: [entry, ...(x.auditTrail ?? [])],
      } as AdvancedLetter
      : x)));
  };

  const decideDocument = (d: AdminDocument, status: 'Approved' | 'Pending' | 'Archived', note: string) => {
    setDocuments(prev => prev.map(x => (x.id === d.id
      ? {
        ...x,
        status,
        description: `${x.description ?? ''}${x.description ? ' · ' : ''}${note} · ${currentUser?.name || 'System'} · ${stamp()}`,
      }
      : x)));
  };

  const config = useMemo<PageConfig<Row>>(() => ({
    title: 'Pending Approvals',
    purpose: 'Administration · letters and documents waiting for your decision',
    crumb: 'Pending Approvals',
    home: { label: 'Administration', href: '/administration' },
    icon: 'grid',
    idOf,
    detailTitle: r => (r.kind === 'letter' ? r.record.subject : r.record.name),
    statusOf,
    statusTone: STAGE_TONE,
    searchText: r => (r.kind === 'letter'
      ? [r.record.letterNo, r.record.subject, r.record.createdByName, r.record.senderDept ?? '', r.record.status].join(' ')
      : [r.record.name, r.record.category, r.record.uploadedBy, r.record.status].join(' ')),
    columns: [
      { key: 'ref', label: 'Ref', kind: 'ref', value: r => (r.kind === 'letter' ? (r.record.letterNo || r.record.id) : r.record.id) },
      { key: 'request', label: 'Request', value: r => (r.kind === 'letter' ? r.record.subject : r.record.name) },
      { key: 'type', label: 'Type', value: r => (r.kind === 'letter' ? 'Letter' : 'Document') },
      { key: 'from', label: 'From', kind: 'person', value: r => (r.kind === 'letter' ? (r.record.createdByName || r.record.createdBy || '—') : (r.record.uploadedBy || '—')) },
      { key: 'amount', label: 'Amount', value: r => '—' },
      { key: 'check', label: 'Check', value: checkOf },
      { key: 'waiting', label: 'Waiting', value: r => (r.kind === 'letter' && waitings(r.record) ? `${Math.floor(hoursWaiting(r.record) / 24)} d` : '—') },
      { key: 'status', label: 'Status', kind: 'status', value: r => statusOf(r) },
    ],
    kpis: list => {
      const waiting = list.filter(r => statusOf(r) === 'Waiting');
      const mine = waiting.filter(r => r.kind === 'document' ? canDecide : (me.includes(r.record.managerAssignedTo || '') || (!r.record.managerAssignedTo && canDecide)));
      const escalated = waiting.filter(r => r.kind === 'letter' && hoursWaiting(r.record) >= LIMIT_H);
      const weekAgo = Date.now() - 7 * 86_400_000;
      const decided = letters.flatMap(l => l.auditTrail ?? []).filter(t => ['Approved', 'Rejected', 'Returned'].includes(t.action) && Date.parse(t.date) >= weekAgo);
      return [
        { label: 'Waiting on me', value: String(mine.length), note: 'Your own', tone: 'at', icon: 'checks' },
        { label: 'Covering', value: '0', note: 'Starts with company-wide delegation', tone: 'in', icon: 'users' },
        { label: 'With a warning', value: String(waiting.filter(hasWarning).length), note: 'Check before approving', tone: waiting.some(hasWarning) ? 'cr' : 'ok', icon: 'alert' },
        { label: 'Escalated', value: String(escalated.length), note: 'Over 5 working days', tone: escalated.length ? 'cr' : 'ok', icon: 'clock' },
        { label: 'Value waiting', value: '—', note: 'Letters and documents have no amount', tone: 'nu', icon: 'coins' },
        { label: 'Decided this week', value: String(decided.length), note: 'Approved, returned or rejected', tone: 'ok', icon: 'check' },
      ];
    },
    tabs: [
      { label: 'Waiting', match: r => statusOf(r) === 'Waiting' },
      { label: 'Covering', match: () => false },
      { label: 'Approved', match: r => statusOf(r) === 'Approved' },
      { label: 'Rejected', match: r => statusOf(r) === 'Rejected' },
    ],
    chips: ['Type', 'Department', 'Amount'],
    notes: [
      { text: 'Out of office: while an approver is away, the items waiting on them go to their delegate.', tone: 'in' },
      { text: 'Approve all skips items with a warning in the Check column.', tone: 'at' },
    ],
    panels: list => {
      const byWaiting = ['Waiting', 'Approved', 'Rejected'].map(label => ({
        label, value: list.filter(r => statusOf(r) === label).length,
      }));
      return <BarsPanel title="Waiting for a decision" sub="Records on this page" icon="checks" items={byWaiting} />;
    },
    flow: ['Submitted', 'Waiting', 'Approved'],
    actions: [
      {
        label: 'Approve', tone: 'primary',
        show: r => isManager && statusOf(r) === 'Waiting',
        run: r => {
          if (r.kind === 'letter') decideLetter(r.record, 'Approved', 'Approved');
          else decideDocument(r.record, 'Approved', 'Approved and published');
        },
      },
      {
        label: 'Return',
        show: r => isManager && statusOf(r) === 'Waiting',
        run: r => {
          if (r.kind === 'letter') decideLetter(r.record, 'Returned for Correction', 'Returned for correction');
          else decideDocument(r.record, 'Pending', 'Returned for correction');
        },
      },
      {
        label: 'Reject', tone: 'danger',
        show: r => isManager && statusOf(r) === 'Waiting',
        run: r => {
          if (r.kind === 'letter') decideLetter(r.record, 'Rejected', 'Rejected');
          else decideDocument(r.record, 'Archived', 'Rejected and archived');
        },
      },
      {
        label: 'Open record',
        run: r => {
          if (r.kind === 'letter') onOpenLetter(r.record.id);
          else onOpenDocument(r.record.id);
        },
      },
    ],
    history: r => (r.kind === 'letter'
      ? (r.record.auditTrail ?? []).map(t => ({ title: `${t.action}${t.userName ? ' · ' + t.userName : ''}`, meta: `${t.details ? t.details + ' · ' : ''}${t.date}` }))
      : [{ title: `Uploaded by ${r.record.uploadedBy || '—'}`, meta: r.record.uploadDate || '—' }]),
    documents: r => (r.kind === 'letter'
      ? (r.record.attachments ?? []).map(a => ({ name: a.name, meta: 'Attached to the letter', href: a.url }))
      : (r.record.attachments ?? []).map(a => ({ name: a.name, meta: 'Attached to the document', href: a.url }))),
    more: r => (r.kind === 'letter'
      ? [
        ['Ref', r.record.letterNo || r.record.id],
        ['From', r.record.createdByName || r.record.createdBy || '—'],
        ['Department', r.record.senderDept || '—'],
        ['Date', r.record.date || '—'],
        ['Priority', r.record.priority || '—'],
        ['Status', r.record.status],
        ['Comments', String(r.record.comments?.length ?? 0)],
      ]
      : [
        ['Document', r.record.name],
        ['Folder', r.record.category || '—'],
        ['Owner', r.record.uploadedBy || '—'],
        ['Uploaded', r.record.uploadDate || '—'],
        ['Status', r.record.status || '—'],
      ]),
    extraButtons: [
      { label: 'Approve all without warnings', icon: 'checks', disabledReason: canDecide ? undefined : 'Only managers and Administration can approve',
        run: () => {
          for (const r of rows) {
            if (statusOf(r) !== 'Waiting' || hasWarning(r)) continue;
            if (r.kind === 'letter') decideLetter(r.record, 'Approved', 'Approved (approve all)');
            else decideDocument(r.record, 'Approved', 'Approved and published (approve all)');
          }
        } },
      { label: 'Out of office', icon: 'users', run: () => openOutOfOffice() },
    ],
    comments: r => [],
    listTitle: 'Waiting for a decision',
    listSub: 'Click a row to open it',
    emptyText: 'Nothing is waiting for you',
  }), [currentUser, isAdmin, isManager, onOpenDocument, onOpenLetter, rows]);

  return (
    <ProtoV2 label="Pending approvals">
      <PageV2 config={config} rows={rows} />
    </ProtoV2>
  );
}
