'use client';

import { useMemo, type Dispatch, type SetStateAction } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { AdvancedLetter } from '@/types';
import { hoursWaiting, type AdminOutgoingUser } from './AdminOutgoingPage';
import { USERS } from '@/data/users';

/* The design's five stages, worked out from the ERP status (the status itself is not renamed). */
const STAGE_TONE: Record<string, Tone> = { Registered: 'nu', Assigned: 'at', 'In progress': 'in', Replied: 'ok', Closed: 'ok' };
function stageOfIncoming(l: AdvancedLetter, replied: boolean): string {
  if (['Archived', 'Completed', 'Rejected'].includes(l.status)) return 'Closed';
  if (l.status === 'Sent' || replied) return 'Replied';
  if (['Approved', 'Pending Manager Approval', 'Resubmitted', 'Returned for Correction'].includes(l.status)) return 'In progress';
  return l.assignTo ? 'Assigned' : 'Registered';
}
/** Reply limit: 5 working days, 2 for High and Urgent (same rule as Outgoing). */
function replyDue(received: string, priority: string): string {
  const d = new Date(received || Date.now());
  let left = priority === 'High' || priority === 'Urgent' ? 2 : 5;
  while (left > 0) { d.setDate(d.getDate() + 1); if (d.getDay() !== 5 && d.getDay() !== 6) left--; }
  return d.toISOString().slice(0, 10);
}

/*
 * Administration · Incoming Letters in the approved prototype layout
 * (design-mockups/prototype-v2/15-Administration--incoming-new.html,
 * specs `_build/specs_new/admin_new.py`). Rows are the real server letters
 * with direction "Incoming"; the ERP statuses are kept as they are.
 * Register and Edit open the existing incoming letter form.
 */

const STATUS_TONE: Record<string, Tone> = {
  New: 'nu',
  Received: 'nu',
  Draft: 'nu',
  'Pending Manager Approval': 'at',
  Resubmitted: 'at',
  'Returned for Correction': 'cr',
  Rejected: 'cr',
  Approved: 'in',
  Sent: 'ok',
  Completed: 'ok',
  Archived: 'nu',
};

const CLOSED = ['Archived', 'Rejected', 'Sent', 'Completed'];
const isOverdue = (l: AdvancedLetter) => {
  if (!l.dueDate || CLOSED.includes(l.status)) return false;
  return Date.parse(l.dueDate) < Date.now();
};

const uid = () => Math.random().toString(36).slice(2, 8).toUpperCase();
const today = () => new Date().toISOString().slice(0, 10);
const stamp = () => new Date().toISOString().slice(0, 16).replace('T', ' ');

function waitingText(l: AdvancedLetter): string {
  if (CLOSED.includes(l.status)) return '—';
  const h = hoursWaiting(l);
  const d = Math.floor(h / 24);
  return d ? `${d} d ${h % 24} h` : `${h} h`;
}

export default function AdminIncomingV2({
  letters, setLetters, currentUser, isManager, isAdmin, onNew, onEdit,
}: {
  letters: AdvancedLetter[];
  setLetters: Dispatch<SetStateAction<AdvancedLetter[]>>;
  currentUser: AdminOutgoingUser | null;
  isManager: boolean;
  isAdmin: boolean;
  onNew: () => void;
  onEdit: (id: string) => void;
}) {
  const incoming = useMemo(
    () => letters.filter(l => l.direction === 'Incoming' && !l.archivedAt),
    [letters],
  );

  /** A letter counts as replied when an outgoing letter points back to it. */
  const repliedNos = useMemo(() => new Set(letters.filter(o => o.direction === 'Outgoing')
    .flatMap(o => [o.referenceNo, (o as { threadId?: string }).threadId]).filter(Boolean) as string[]), [letters]);
  const stage = (l: AdvancedLetter) => stageOfIncoming(l, !!l.letterNo && repliedNos.has(l.letterNo));
  const me = [currentUser?.name, currentUser?.username].filter(Boolean);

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
    title: 'Incoming Letters',
    purpose: 'Administration · register every letter we receive, send it to the right person and reply on time',
    crumb: 'Incoming Letters',
    home: { label: 'Administration', href: '/administration' },
    icon: 'mail',
    idOf: l => l.id,
    detailTitle: l => l.subject || l.letterNo,
    statusOf: stage,
    statusTone: STAGE_TONE,
    searchText: l => [l.letterNo, l.subject, l.senderName, l.senderDept, l.referenceNo, l.assignTo, l.status].join(' '),
    emptyText: 'No incoming letters yet',
    columns: [
      { key: 'letterNo', label: 'Letter no.', kind: 'ref', value: l => l.letterNo || l.id },
      { key: 'subject', label: 'Subject' },
      { key: 'senderName', label: 'From', value: l => l.senderName || '—' },
      { key: 'senderDept', label: 'Department', value: l => l.senderDept || '—', hidden: true },
      { key: 'assignTo', label: 'Assigned to', kind: 'person', value: l => l.assignTo || '—' },
      { key: 'dueDate', label: 'Reply due', value: l => {
        const due = l.dueDate || (l.date ? replyDue(l.date, l.priority) : '');
        if (!due) return '—';
        const st = stage(l);
        const nice = new Date(due).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
        if (st === 'Replied' || st === 'Closed') return `${st} ${new Date(l.sentDate || due).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
        const late = Math.floor((Date.now() - Date.parse(due)) / 86_400_000);
        return late > 0 ? `${nice} · ${late} day${late > 1 ? 's' : ''} late` : nice;
      } },
      { key: 'priority', label: 'Priority', value: l => l.priority || '—' },
      { key: 'status', label: 'Status', kind: 'status', value: stage },
    ],
    kpis: list => {
      const mine = list.filter(l => l.assignTo && me.includes(l.assignTo) && ['Assigned', 'In progress'].includes(stage(l)));
      const late = list.filter(isOverdue);
      const now = new Date();
      const month = list.filter(l => l.date && new Date(l.date).getMonth() === now.getMonth() && new Date(l.date).getFullYear() === now.getFullYear());
      const replied = list.filter(l => ['Sent', 'Completed', 'Archived'].includes(l.status));
      const onTime = replied.filter(l => !l.dueDate || (l.sentDate && Date.parse(l.sentDate) <= Date.parse(l.dueDate)));
      return [
        { label: 'Waiting on me', value: String(mine.length), note: 'Accept or reply', tone: 'at', icon: 'checks' },
        { label: 'Reply late', value: String(late.length), note: 'Past the due date', tone: late.length ? 'cr' : 'ok', icon: 'alert' },
        { label: 'Received this month', value: String(month.length), note: 'Registered letters', tone: 'ok', icon: 'mail' },
        { label: 'Replied on time', value: replied.length ? `${Math.round((onTime.length / replied.length) * 100)}%` : '—', note: 'Target 95%', tone: 'at', icon: 'clock' },
        { label: 'Not assigned', value: String(list.filter(l => !l.assignTo && !CLOSED.includes(l.status)).length), note: 'No owner yet', tone: 'at', icon: 'inbox' },
        { label: 'Linked to a reply', value: String(list.filter(l => l.letterNo && letters.some(o => o.direction === 'Outgoing' && o.referenceNo === l.letterNo)).length), note: 'Reply on file', tone: 'ok', icon: 'share' },
      ];
    },
    tabs: ['Registered', 'Assigned', 'In progress', 'Replied', 'Closed'].map(label => ({
      label, match: (l: AdvancedLetter) => stage(l) === label,
    })),
    chips: ['From', 'Department', 'Priority'],
    notes: [{ text: 'Reply limit 5 working days (2 for High and Urgent). Reminder at 40% and 80% of the time; at 100% it goes to the manager.', tone: 'at' }],
    extraButtons: [{ label: 'Scan letter', icon: 'upload', run: onNew }],
    panels: list => {
      const year = new Date().getFullYear();
      const bySender = Object.entries(list.filter(l => (l.date || '').startsWith(String(year))).reduce<Record<string, number>>((m, l) => {
        const k = l.senderName || '—';
        m[k] = (m[k] || 0) + 1;
        return m;
      }, {})).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, value]) => ({ label, value }));
      return <BarsPanel title={`Received by sender · ${year}`} sub="Number of letters" icon="chart" items={bySender} />;
    },
    flow: ['Registered', 'Assigned', 'In progress', 'Replied', 'Closed'],
    actions: [
      {
        label: 'Accept', tone: 'primary',
        show: l => ['Registered', 'Assigned'].includes(stage(l)) && (isManager || isAdmin || me.includes(l.assignTo || '')),
        run: l => update(l, { status: 'Approved', assignTo: l.assignTo || currentUser?.name || '' }, 'Accepted', 'Accepted; work on the reply started'),
      },
      {
        label: 'Write reply', tone: 'primary',
        show: l => ['Assigned', 'In progress'].includes(stage(l)) && (isManager || isAdmin || me.includes(l.assignTo || '')),
        run: l => {
          /* A draft reply in Outgoing Letters, linked to this letter, so the thread and "Replied" work. */
          const id = 'ADV-' + uid();
          const seq = letters.filter(x => x.direction === 'Outgoing').length + 1;
          const draft = {
            id, letterNo: `FAC/LTR/${new Date().getFullYear()}/${String(seq).padStart(3, '0')}`, date: today(),
            subject: `Re: ${l.subject}`, recipient: l.senderName || '', description: `Reply to ${l.letterNo}`, type: 'External',
            priority: l.priority, status: 'Draft', createdBy: currentUser?.username || '', createdByName: currentUser?.name || '',
            attachments: [], comments: [], direction: 'Outgoing', body: '', signatures: [], qrData: '', tags: ['OUTGOING'], cc: [], bcc: [],
            referenceNo: l.letterNo, threadId: l.letterNo,
            auditTrail: [{ id: uid(), letterId: id, action: 'Created', user: currentUser?.username || '', userName: currentUser?.name || '', date: stamp(), details: `Reply to ${l.letterNo}` }],
          } as AdvancedLetter;
          setLetters(prev => [draft, ...prev.map(x => (x.id === l.id && x.status !== 'Approved'
            ? { ...x, status: 'Approved' as AdvancedLetter['status'], auditTrail: [{ id: uid(), letterId: l.id, action: 'Reply started', user: currentUser?.username || '', userName: currentUser?.name || '', date: stamp(), details: `Draft reply ${draft.letterNo} in Outgoing Letters` }, ...(x.auditTrail ?? [])] }
            : x))]);
        },
      },
      {
        label: 'Reassign',
        show: l => !['Replied', 'Closed'].includes(stage(l)) && (isManager || isAdmin),
        run: l => onEdit(l.id),
      },
      {
        label: 'Close', tone: 'danger',
        show: l => stage(l) !== 'Closed' && (isManager || isAdmin),
        run: l => update(l, { status: 'Archived' }, 'Closed', 'Letter closed'),
      },
    ],
    onEdit: l => onEdit(l.id),
    history: l => (l.auditTrail ?? []).map(t => ({
      title: `${t.action}${t.userName ? ' · ' + t.userName : ''}`,
      meta: `${t.details ? t.details + ' · ' : ''}${t.date}`,
    })),
    documents: l => (l.attachments ?? []).map(a => ({ name: a.name, meta: 'Scanned copy', href: a.url })),
    more: l => [
      ['Letter no.', l.letterNo || l.id],
      ['Sender reference', l.referenceNo || '—'],
      ['From', l.senderName || '—'],
      ['Sender department', l.senderDept || '—'],
      ['Received', l.date || '—'],
      ['Assigned to', l.assignTo || '—'],
      ['Reply due', l.dueDate || '—'],
      ['Priority', l.priority || '—'],
      ['Type', l.type || '—'],
      ['Waiting', waitingText(l)],
      ['Comments', String(l.comments?.length ?? 0)],
    ],
    comments: l => (l.comments ?? []).map(c => ({ who: c.userName || c.user || '—', when: c.date, text: c.text })),
    onComment: (l, text) => setLetters(prev => prev.map(x => (x.id === l.id ? { ...x, comments: [...(x.comments ?? []), { id: Math.random().toString(36).slice(2, 8).toUpperCase(), user: currentUser?.username || '', userName: currentUser?.name || '', text, date: new Date().toISOString().slice(0, 16).replace('T', ' ') }] } : x))),
    listTitle: 'Letters received',
    listSub: 'Click a row to open it',
    canDelete: l => (stage(l) !== 'Registered'
      ? 'Letters being handled stay on file. Close the letter instead.'
      : (isAdmin || isManager) ? true : 'Only Administration can delete a registered letter'),
    onDelete: l => update(l, { archivedAt: stamp() }, 'Deleted', 'Registered by mistake; kept in the archive'),
    createLabel: 'Register letter',
    onCreate: () => {},
    form: {
      title: 'Register letter',
      sections: [{
        legend: 'Letter',
        fields: [
          { name: 'from', label: 'From', required: true },
          { name: 'senderRef', label: 'Sender reference' },
          { name: 'subject', label: 'Subject', required: true, wide: true },
          { name: 'received', label: 'Date received', kind: 'date', required: true },
          { name: 'dept', label: 'Department', kind: 'select', options: ['Administration', 'Finance', 'HR', 'Destinations', 'Events', 'Exploration', 'Projects', 'Assets', 'IT', 'Marketing', 'Strategy', 'Training', 'Services'], required: true },
          { name: 'assign', label: 'Assign to', kind: 'select', options: USERS.map(u => u.name), required: true },
          { name: 'priority', label: 'Priority', kind: 'select', options: ['Low', 'Medium', 'High', 'Urgent'] },
          { name: 'notes', label: 'Notes', kind: 'textarea', wide: true },
          { name: 'scan', label: 'Scanned copy', kind: 'file', required: true, wide: true },
        ],
      }],
      submit: 'Register',
      flowNote: 'Assigned → In progress → Replied → Closed',
      onSubmit: v => {
        const year = new Date().getFullYear();
        const n = letters.filter(x => x.direction === 'Incoming' && (x.letterNo || '').startsWith(`INC-${year}`)).length + 1;
        const id = 'INC-' + uid();
        const priority = (v.priority || 'Medium') as AdvancedLetter['priority'];
        const files = (() => { try { return JSON.parse(v.scan || '[]') as { name: string; size: number; data: string }[]; } catch { return []; } })();
        const row = {
          id, letterNo: `INC-${year}-${String(n).padStart(4, '0')}`, date: v.received || today(), subject: v.subject?.trim() || '',
          type: 'External', recipient: 'FAC', description: v.notes?.trim() || v.subject?.trim() || '', priority, status: 'New',
          createdBy: currentUser?.username || '', createdByName: currentUser?.name || '', comments: [], direction: 'Incoming',
          senderName: v.from?.trim() || '', senderDept: v.dept || '', referenceNo: v.senderRef?.trim() || undefined,
          assignTo: v.assign || '', dueDate: replyDue(v.received || today(), priority),
          attachments: files.map(f => ({ name: f.name, size: f.size, type: f.data.slice(5, f.data.indexOf(';')), url: f.data })),
          body: '', signatures: [], qrData: '', tags: ['INCOMING'], cc: [], bcc: [],
          auditTrail: [{ id: uid(), letterId: id, action: 'Registered', user: currentUser?.username || '', userName: currentUser?.name || '', date: stamp(), details: `Assigned to ${v.assign}` }],
        } as AdvancedLetter;
        setLetters(prev => [row, ...prev]);
      },
    },
  }), [currentUser, isAdmin, isManager, letters, me, onEdit, onNew, repliedNos, setLetters, stage]);

  return (
    <ProtoV2 label="Incoming letters">
      <PageV2 config={config} rows={incoming} />
    </ProtoV2>
  );
}
