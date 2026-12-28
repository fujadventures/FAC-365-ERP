'use client';

import { useMemo, type Dispatch, type SetStateAction } from 'react';
import AdminConsole, { type AdminConsoleConfig, type AdminRow, type AdminRowContext } from './AdminConsole';
import type { AdminComment, AdvancedLetter, DigitalSignature } from '@/types';
import { printContent } from '@/lib/print';

/*
 * Phase 2 — Outgoing Letters, end to end.
 *
 * Real rows come from the Administration letter store (already server-backed).
 * The prototype's six stages are mapped onto the ERP statuses, exactly as the
 * brief requires:
 *   Draft → Draft
 *   Review → Pending Manager Approval / Resubmitted
 *   Signature → Approved, not signed
 *   Dispatch → Approved and signed
 *   Sent → Sent
 *   Returned → Returned for Correction
 * Urgent priority is kept even though the prototype has no such priority.
 */

export interface AdminOutgoingUser {
  name?: string;
  username?: string;
  role?: string;
  dept?: string;
}

const uid = () => Math.random().toString(36).slice(2, 8).toUpperCase();
const today = () => new Date().toISOString().slice(0, 10);
const stamp = () => new Date().toISOString().slice(0, 16).replace('T', ' ');

export function stageOf(letter: AdvancedLetter): string {
  const s = letter.status;
  if (s === 'Draft') return 'draft';
  if (s === 'Pending Manager Approval' || s === 'Resubmitted' || s === 'New') return 'review';
  if (s === 'Returned for Correction' || s === 'Rejected') return 'returned';
  // A letter with a sending date has left, also when the old register kept it as "Approved".
  if (s === 'Sent' || (letter.sentDate && ['Approved', 'Completed'].includes(s))) return 'sent';
  if (s === 'Approved' || s === 'Completed') {
    return (letter.signatures?.length ?? 0) > 0 ? 'ready' : 'sign';
  }
  return 'draft';
}

export function waitingOn(letter: AdvancedLetter): string {
  const stage = stageOf(letter);
  if (stage === 'draft') return letter.createdByName || letter.createdBy || 'Author';
  if (stage === 'review') return letter.managerAssignedTo || 'Manager';
  if (stage === 'sign') return 'GM';
  if (stage === 'ready') return 'Admin';
  if (stage === 'returned') return letter.createdByName || letter.createdBy || 'Author';
  return '—';
}

export function hoursWaiting(letter: AdvancedLetter): number {
  const ts = letter.auditTrail?.[0]?.date || letter.date;
  const start = ts ? Date.parse(ts) : NaN;
  if (!Number.isFinite(start)) return 0;
  return Math.max(0, Math.round((Date.now() - start) / 3_600_000));
}

const escHtml = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
const formatComment = (text: string) =>
  escHtml(text).replace(/@([A-Z][\w-]*(?: [A-Z][\w-]*)*)/g, '<span class="men">@$1</span>');

function downloadCsv(filename: string, rows: AdminRow[]) {
  const head = ['Letter no.', 'Subject', 'To', 'Written by', 'Stage', 'Waiting on', 'Priority', 'Date'];
  const body = rows.map(r => [r.no, r.title, r.to ?? '', r.by ?? '', r.stage, r.on ?? '', r.pri ?? '', r.date ?? '']);
  const csv = [head, ...body]
    .map(line => line.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\r\n');
  const blob = new Blob(["\ufeff" + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

export default function AdminOutgoingPage({
  letters,
  setLetters,
  currentUser,
  isManager,
  isAdmin,
  onNew,
  onEdit,
  onNotify,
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
  const me = currentUser?.name || currentUser?.username || 'You';
  const outgoing = useMemo(
    () => letters.filter(l => l.direction === 'Outgoing' && !l.archivedAt),
    [letters],
  );

  const waiting = (row: AdminRow): boolean => {
    if (!['review', 'sign', 'ready', 'returned'].includes(row.stage)) return false;
    if (row.stage === 'returned') return isAdmin || row.by === me;
    return isManager || isAdmin;
  };

  const rows = useMemo<AdminRow[]>(() => outgoing.map(l => ({
    id: l.id,
    no: l.letterNo || l.id,
    title: l.subject,
    sub: `${l.recipient || '—'} · ${l.date || ''}`,
    to: l.recipient || '—',
    by: l.createdByName || l.createdBy || '—',
    stage: stageOf(l),
    on: waitingOn(l),
    h: hoursWaiting(l),
    pri: l.priority,
    date: l.date,
    thread: (l as { threadId?: string }).threadId,
    comments: l.comments?.length ?? 0,
    search: `${l.description ?? ''} ${l.referenceNo ?? ''}`.slice(0, 200),
  })), [outgoing]);

  const applyAction = (action: string, row: AdminRow): string => {
    if (action === 'edit') { onEdit(row.id); return ''; }
    const letter = outgoing.find(l => l.id === row.id);
    if (!letter) return '';
    const actor = { username: currentUser?.username || '', name: currentUser?.name || '' };
    const audit = (entry: string, details = '') => ({
      id: uid(), letterId: letter.id, action: entry, user: actor.username, userName: actor.name, date: stamp(), details,
    });
    let next: AdvancedLetter | null = null;
    let message = '';

    if (action === 'submit') {
      next = {
        ...letter,
        status: 'Pending Manager Approval',
        submittedAt: stamp(),
        auditTrail: [audit('Submitted', 'Sent for manager approval'), ...(letter.auditTrail ?? [])],
      };
      message = `Sent for approval: ${letter.letterNo}`;
    } else if (action === 'approve') {
      next = {
        ...letter,
        status: 'Approved',
        approvedBy: actor.name,
        approvalDate: today(),
        auditTrail: [audit('Approved', `Approved by ${actor.name}; waiting for signature`), ...(letter.auditTrail ?? [])],
      };
      message = 'Approved. Sent to the General Manager to sign.';
    } else if (action === 'return') {
      next = {
        ...letter,
        status: 'Returned for Correction',
        auditTrail: [audit('Returned', 'Returned for correction'), ...(letter.auditTrail ?? [])],
      };
      message = `Returned to ${letter.createdByName || 'the author'} for correction.`;
    } else if (action === 'sign') {
      const signature: DigitalSignature = {
        id: uid(),
        userId: actor.username,
        userName: actor.name,
        userRole: currentUser?.role || '',
        dataUrl: '',
        signedAt: stamp(),
      };
      next = {
        ...letter,
        status: 'Approved',
        signatures: [...(letter.signatures ?? []), signature],
        auditTrail: [audit('Signed', 'Signed digitally; QR check available'), ...(letter.auditTrail ?? [])],
      };
      message = 'Signed. Ready to stamp and send.';
    } else if (action === 'send') {
      next = {
        ...letter,
        status: 'Sent',
        sentDate: today(),
        auditTrail: [audit('Sent', 'Marked as sent'), ...(letter.auditTrail ?? [])],
      };
      message = `Marked as sent: ${letter.letterNo}`;
    }

    if (next) setLetters(prev => prev.map(l => l.id === letter.id ? next as AdvancedLetter : l));
    return message;
  };

  const addComment = (row: AdminRow, text: string) => {
    const letter = outgoing.find(l => l.id === row.id);
    if (!letter) return;
    const comment: AdminComment = {
      id: uid(),
      user: currentUser?.username || '',
      userName: currentUser?.name || 'You',
      text,
      date: stamp(),
    };
    setLetters(prev => prev.map(l => l.id === letter.id ? { ...l, comments: [...(l.comments ?? []), comment] } : l));
    const mentions = [...new Set([...text.matchAll(/@([A-Z][\w-]*(?: [A-Z][\w-]*)*)/g)].map(m => m[1]))];
    if (mentions.length) onNotify?.('mention', `${mentions.join(', ')} mentioned on ${letter.letterNo}`);
  };

  const config: AdminConsoleConfig = {
    title: 'Outgoing Letters',
    purpose: 'Write, approve, sign and send every official letter, and see who each one is waiting on.',
    icon: (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4z" />
      </svg>
    ),
    noun: 'letters',
    me,
    isManager,
    outOfOffice: true,
    reminderRules: true,
    secondaryActions: [],
    primaryAction: { label: '+ New letter', onClick: onNew },
    stages: [
      { id: 'draft', label: 'Draft', sub: 'Being written' },
      { id: 'review', label: 'Review', sub: 'Manager approval' },
      { id: 'sign', label: 'Signature', sub: 'Signatory signs' },
      { id: 'ready', label: 'Dispatch', sub: 'Stamp and send' },
      { id: 'sent', label: 'Sent', sub: 'Delivered' },
      { id: 'returned', label: 'Returned', sub: 'Needs correction' },
    ],
    stepIds: ['draft', 'review', 'sign', 'ready', 'sent'],
    stageLabels: {
      draft: { label: 'Draft', cls: 'st-draft', short: 'Draft' },
      review: { label: 'In review', cls: 'st-review', short: 'Review' },
      sign: { label: 'Waiting signature', cls: 'st-sign', short: 'Signature' },
      ready: { label: 'Ready to dispatch', cls: 'st-ready', short: 'Dispatch' },
      sent: { label: 'Sent', cls: 'st-sent', short: 'Sent' },
      returned: { label: 'Returned', cls: 'st-returned', short: 'Returned' },
    },
    activeStages: ['review', 'sign', 'ready', 'returned'],
    kpis: [
      { label: 'Waiting on me', sub: 'Approve, sign or send', tab: 'waiting', value: rs => rs.filter(r => waiting(r)).length },
      { label: 'Over the limit', sub: 'Past the reminder limit', tab: 'overdue', bad: true, value: rs => rs.filter(r => slaBad(r)).length },
      {
        label: 'Sent this month', sub: 'Delivered and logged',
        value: rs => {
          const now = new Date();
          return rs.filter(r => r.stage === 'sent' && r.date && new Date(r.date).getMonth() === now.getMonth() && new Date(r.date).getFullYear() === now.getFullYear()).length;
        },
      },
      { label: 'Average approval', sub: 'From draft to sent', value: () => averageApproval(outgoing) },
    ],
    tabs: [
      { id: 'waiting', label: 'Waiting on me', test: waiting },
      { id: 'mine', label: 'Written by me', test: r => r.by === me },
      { id: 'all', label: 'All letters', test: () => true },
      { id: 'overdue', label: 'Over the limit', test: slaBad },
    ],
    filters: [
      { key: 'to', label: 'All recipients', options: [...new Set(rows.map(r => r.to ?? '').filter(Boolean))].sort() },
      { key: 'pri', label: 'All priorities', options: [...new Set(rows.map(r => r.pri ?? '').filter(Boolean))].sort() },
    ],
    columns: [
      { header: 'Letter no.', key: 'no', render: r => <span className="ol-no">{r.no}</span> },
      { header: 'Subject', key: 'title', render: r => (
        <div className="ol-subj">{r.title}
          <small>{r.thread ? <span className="ol-thr">Thread</span> : null}{r.sub}</small>
        </div>
      ) },
      { header: 'To', key: 'to' },
      { header: 'Written by', key: 'by', render: (r, c) => (
        r.by ? <span className="ol-who"><span className="ol-av" style={{ background: avatarColor(r.by) }}>{initials(r.by)}</span>{r.by}</span> : '—'
      ) },
      { header: 'Stage', key: 'stage', render: (r, c) => <StagePill row={r} labels={config.stageLabels} /> },
      { header: 'Waiting on', key: 'who', render: (r, c) => whoCell(r, me) },
      { header: 'Waiting', key: 'sla', render: (r, c) => slaCell(r, c) },
      { header: 'Priority', key: 'pri' },
    ],
    bulk: [
      { id: 'approve', label: 'Approve' },
      { id: 'remind', label: 'Remind' },
      { id: 'export', label: 'Export' },
    ],
    onBulk: (action, chosen) => {
      if (action === 'approve') {
        const review = chosen.filter(r => r.stage === 'review');
        review.forEach(r => applyAction('approve', r));
        return `${review.length} letter(s) approved and sent on for signature`;
      }
      if (action === 'remind') return `Reminder sent for ${chosen.length} letter(s)`;
      return `${chosen.length} letters exported to Excel`;
    },
    isWaiting: waiting,
    actions: row => {
      const edit = { id: 'edit', label: 'Edit letter' };
      if (row.stage === 'draft' || row.stage === 'returned') {
        return [{ id: 'submit', label: row.stage === 'returned' ? 'Resubmit' : 'Send for approval', primary: true }, { id: 'comment', label: 'Comment' }, edit];
      }
      if (row.stage === 'review') return [{ id: 'approve', label: 'Approve', primary: true }, { id: 'return', label: 'Return for correction' }, { id: 'comment', label: 'Comment' }, edit];
      if (row.stage === 'sign') return [{ id: 'sign', label: 'Sign', primary: true }, { id: 'return', label: 'Return for correction' }, { id: 'comment', label: 'Comment' }, edit];
      if (row.stage === 'ready') return [{ id: 'send', label: 'Mark as sent', primary: true }, { id: 'comment', label: 'Comment' }, edit];
      return [{ id: 'comment', label: 'Comment' }, edit];
    },
    onAction: applyAction,
    details: (row, c) => {
      const letter = outgoing.find(l => l.id === row.id);
      return [
        { label: 'Letter no.', value: <span className="ol-no">{row.no}</span> },
        { label: 'To', value: row.to },
        { label: 'Written by', value: row.by },
        { label: 'Date', value: row.date || '—' },
        { label: 'Priority', value: row.pri || '—' },
        { label: 'Waiting on', value: row.on === me ? 'You' : row.on },
        { label: 'Signatory', value: letter?.signatures?.length ? `${letter.signatures[letter.signatures.length - 1].userName} · signed` : 'General Manager' },
        { label: 'QR check', value: row.stage === 'sent' || row.stage === 'ready' ? 'Printed on the letter · anyone can check it is genuine' : 'Added when the letter is signed' },
        { label: 'Attachments', value: letter?.attachments?.length ? letter.attachments.map(a => a.name).join(', ') : 'None' },
      ];
    },
    activity: row => {
      const letter = outgoing.find(l => l.id === row.id);
      const trail = letter?.auditTrail ?? [];
      if (!trail.length) return [];
      return trail.map(t => ({
        kind: t.action === 'Returned' || t.action === 'Rejected' ? 'sys' : 'ok',
        title: `${t.action}${t.userName ? ` · ${t.userName}` : ''}`,
        when: `${t.details || ''}${t.details ? ' · ' : ''}${t.date}`,
      }));
    },
    comments: row => (outgoing.find(l => l.id === row.id)?.comments ?? []).map(c => ({
      id: c.id, author: c.userName || c.user, text: formatComment(c.text), when: c.date,
    })),
    onComment: addComment,
    thread: row => {
      if (!row.thread) return null;
      return outgoing.filter(l => (l as { threadId?: string }).threadId === row.thread)
        .map(l => ({ kind: 'out', no: l.letterNo, title: l.subject, date: l.date }));
    },
    meta: row => `To ${row.to} · written by ${row.by} · ${row.date} · ${row.pri} priority`,
    foot: 'Reminder at 48 h and 96 h · escalated to the manager after 5 working days · High priority: half the time',
    empty: 'No letters match this view.',
    onOpen: row => onEdit(row.id),
    onNew,
    onExport: kind => {
      if (kind === 'excel') downloadCsv('outgoing-letters.csv', rows);
      else printContent('Outgoing Letters', `
        <table><thead><tr><th>Letter no.</th><th>Subject</th><th>To</th><th>Written by</th><th>Stage</th><th>Priority</th><th>Date</th></tr></thead>
        <tbody>${rows.map(r => `<tr><td>${escHtml(r.no)}</td><td>${escHtml(r.title)}</td><td>${escHtml(r.to ?? '')}</td><td>${escHtml(r.by ?? '')}</td><td>${escHtml(config.stageLabels[r.stage]?.label ?? r.stage)}</td><td>${escHtml(r.pri ?? '')}</td><td>${escHtml(r.date ?? '')}</td></tr>`).join('')}</tbody></table>
      `);
    },
  };

  return <AdminConsole config={config} rows={rows} />;
}

function slaBad(row: AdminRow): boolean {
  if (!row.h) return false;
  const lim = row.pri === 'High' || row.pri === 'Urgent' ? 60 : 120;
  return row.h >= lim;
}
function avatarColor(name: string): string {
  const AVC = ['#005172', '#A85622', '#4B471A', '#5A5750', '#c6bc89', '#7a3c14'];
  let s = 0;
  for (let i = 0; i < name.length; i++) s += name.charCodeAt(i);
  return AVC[s % AVC.length];
}
function initials(name: string): string {
  return name.split(' ').map(w => w[0]).slice(0, 2).join('');
}
function whoCell(row: AdminRow, me: string) {
  if (!row.on || row.on === '—') return '—';
  return (
    <span className="ol-who">
      <span className="ol-av" style={{ background: avatarColor(row.on) }}>{initials(row.on)}</span>
      {row.on === me ? 'You' : row.on}
    </span>
  );
}
function slaCell(row: AdminRow, ctx: AdminRowContext) {
  if (!row.h) return '—';
  const c = ctx.slaState(row);
  if (!c) return <span className="ol-sla"><i />{`${Math.floor(row.h / 24)}d ${row.h % 24}h`}</span>;
  const lim = row.pri === 'High' || row.pri === 'Urgent' ? 60 : 120;
  const label = c === 'bad' ? 'Escalated' : row.h >= lim * 0.8 ? '2nd reminder' : 'Reminded';
  return <span className={`ol-sla ${c}`}><i />{`${Math.floor(row.h / 24)}d ${row.h % 24}h`} · {label}</span>;
}
function StagePill({ row, labels }: { row: AdminRow; labels: AdminConsoleConfig['stageLabels'] }) {
  const s = labels[row.stage] ?? { label: row.stage, cls: 'st-draft' };
  return <span className={`ol-stage ${s.cls}`}>{s.label}</span>;
}
function averageApproval(letters: AdvancedLetter[]): string {
  const spans: number[] = [];
  for (const l of letters) {
    if (l.status !== 'Sent' || !l.date || !l.sentDate) continue;
    const a = Date.parse(l.date), b = Date.parse(l.sentDate);
    if (Number.isFinite(a) && Number.isFinite(b) && b >= a) spans.push((b - a) / 86_400_000);
  }
  if (!spans.length) return '—';
  return `${(spans.reduce((s, n) => s + n, 0) / spans.length).toFixed(1)} days`;
}
