'use client';

import { useMemo } from 'react';
import { openOutOfOffice } from '@/lib/approval-ui';
import { useERP } from '@/context/ERPContext';
import { useFinanceWorkflow } from '@/lib/use-finance-workflow';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';

/*
 * Finance · My Approvals — the approved prototype's inbox (03-Finance--approvals-new.html).
 *
 * Every row is a real record waiting somewhere in the Finance chain: a request
 * from the workflow store, or a purchase request from procurement. The design's
 * "Covering" column needs a delegation store, which does not exist yet, so it is
 * shown empty and the note says so instead of naming a colleague.
 */

interface Comment { userName: string; date: string; text: string }
interface HistoryEntry { action: string; userName: string; date: string; details?: string }

interface FinReq {
  id: string;
  type: string;
  title: string;
  status: string;
  dept: string;
  date: string;
  estimatedAmount: number;
  submittedName: string;
  budgetChoice?: { availableAtSelection?: number };
  history?: HistoryEntry[];
  comments?: Comment[];
  attachments?: { name: string; data?: string }[];
}

interface PurchaseRow {
  id: string;
  status: string;
  dept?: string;
  date?: string;
  totalEstimated?: number;
  requesterName?: string;
  justification?: string;
  items?: { name: string; qty: number }[];
  comments?: Comment[];
}

interface ApprovalRow {
  id: string;
  source: 'requests' | 'procurement';
  ref: string;
  what: string;
  type: string;
  dept: string;
  amount: number;
  from: string;
  check: string;
  since: string;
  status: string;
  history: HistoryEntry[];
  comments: Comment[];
  attachments: { name: string; data?: string }[];
}

const TYPE_LABEL: Record<string, string> = {
  'purchase-requisition': 'Purchase',
  lpo: 'LPO',
  'supplier-invoice': 'Invoice',
  'petty-cash': 'Petty cash',
  'payment-request': 'Payment',
  'asset-purchase': 'Asset',
  'service-purchase': 'Service',
  'expense-claim': 'Expense claim',
  other: 'Other',
};

/* The design's four reviews. The record keeps the status it already has. */
const RETURNED = ['Returned for Correction', 'Returned by Manager', 'Rejected', 'Returned', 'Cancelled'];
const APPROVED = [
  'Approved', 'LPO Created', 'LPO Uploaded', 'LPO Available for Download', 'LPO Downloaded',
  'Invoice Approved', 'Payment Processing', 'Payment Completed', 'Completed', 'Paid', 'Ordered',
  'Received (GRN)', 'Sent to supplier', 'Invoiced',
];
const stageOf = (status: string) =>
  APPROVED.includes(status) ? 'Approved' : RETURNED.includes(status) ? 'Returned' : 'Waiting';

const STAGE_TONE: Record<string, Tone> = { Waiting: 'at', Covering: 'in', Approved: 'ok', Returned: 'cr' };

/** The next status a Finance approver moves a request to. */
const NEXT: Record<string, string> = {
  Submitted: 'Under Finance Review',
  Assigned: 'Under Finance Review',
  'Under Finance Review': 'Pending Manager Approval',
  'Pending Manager Approval': 'Approved',
  Approved: 'LPO Created',
  'Returned for Correction': 'Assigned',
  'Returned by Manager': 'Assigned',
};

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const day = (v: string) => Date.parse((v || '').replace(' ', 'T')) || 0;
const hoursSince = (v: string) => (Date.now() - day(v)) / 36e5;
const money = (n: number) => 'AED ' + Math.round(n).toLocaleString('en-US');

const waited = (since: string) => {
  if (!since) return '—';
  const h = hoursSince(since);
  if (!Number.isFinite(h) || h < 0) return '—';
  if (h < 1) return 'Just now';
  if (h < 24) return `${Math.round(h)}\u200Bh`;
  return `${Math.floor(h / 24)}\u200Bd ${Math.round(h % 24)}\u200Bh`;
};

const budgetCheck = (r: FinReq) => {
  if (!r.budgetChoice) return 'No budget';
  const left = (r.budgetChoice.availableAtSelection ?? 0) - (r.estimatedAmount || 0);
  return left >= 0 ? 'OK' : `Over by ${money(-left)}`;
};

export default function FinanceApprovalsV2() {
  const { currentUser } = useERP();
  const { rows: requests, setRows: setRequests, error } = useFinanceWorkflow<FinReq>('requests', 'fin_wf_reqs_v2');
  const { rows: purchases, setRows: setPurchases, error: prError } = useFinanceWorkflow<PurchaseRow>('procurement', 'procurement_v1');

  const canAct = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance';

  const rows = useMemo<ApprovalRow[]>(() => {
    const fromRequests = requests.map(r => ({
      id: 'REQ:' + r.id,
      source: 'requests' as const,
      ref: r.id,
      what: r.title || 'Request',
      type: TYPE_LABEL[r.type] || r.type || 'Request',
      dept: r.dept || '—',
      amount: Number(r.estimatedAmount) || 0,
      from: r.submittedName || '—',
      check: budgetCheck(r),
      since: r.history?.[0]?.date || r.date || '',
      status: r.status,
      history: r.history || [],
      comments: r.comments || [],
      attachments: r.attachments || [],
    }));
    const fromPurchases = purchases.map(p => ({
      id: 'PR:' + p.id,
      source: 'procurement' as const,
      ref: p.id,
      what: p.justification || (p.items || []).map(i => i.name).join(', ') || 'Purchase request',
      type: 'Purchase request',
      dept: p.dept || '—',
      amount: Number(p.totalEstimated) || 0,
      from: p.requesterName || '—',
      check: '—',
      since: p.date || '',
      status: p.status,
      history: [] as HistoryEntry[],
      comments: p.comments || [],
      attachments: [] as { name: string; data?: string }[],
    }));
    return [...fromRequests, ...fromPurchases];
  }, [requests, purchases]);

  const setStatus = (row: ApprovalRow, status: string, action: string) => {
    const entry: HistoryEntry = {
      action,
      userName: currentUser?.name || currentUser?.username || 'System',
      date: now(),
      details: `Status set to ${status}`,
    };
    if (row.source === 'requests') {
      setRequests(list => list.map(r => r.id === row.ref
        ? { ...r, status, history: [entry, ...(r.history || [])] }
        : r));
      return;
    }
    setPurchases(list => list.map(p => p.id === row.ref ? { ...p, status } : p));
  };

  const approve = (row: ApprovalRow) => {
    const next = row.source === 'procurement' ? 'Approved' : NEXT[row.status] || 'Approved';
    setStatus(row, next, 'Approved');
  };

  const addComment = (row: ApprovalRow, text: string) => {
    const entry: Comment = { userName: currentUser?.name || currentUser?.username || 'System', date: now(), text };
    if (row.source === 'requests') {
      setRequests(list => list.map(r => r.id === row.ref
        ? { ...r, comments: [...(r.comments || []), entry] }
        : r));
      return;
    }
    setPurchases(list => list.map(p => p.id === row.ref ? { ...p, comments: [...(p.comments || []), entry] } : p));
  };

  const config = useMemo<PageConfig<ApprovalRow>>(() => ({
    title: 'My Approvals',
    purpose: 'Finance · everything waiting for your decision: requests, LPOs, invoices, payment runs, budgets and journals',
    crumb: 'My Approvals',
    icon: 'checks',
    idOf: r => r.id,
    detailTitle: r => r.what,
    statusOf: r => r.status,
    stageOf: r => stageOf(r.status),
    statusTone: STAGE_TONE,
    searchText: r => [r.ref, r.what, r.type, r.dept, r.from, r.check, r.status].join(' '),
    emptyText: 'Nothing waiting for you',
    listTitle: 'Waiting for a decision',
    listSub: 'Click a row to open it',
    columns: [
      { key: 'ref', label: 'Ref', kind: 'ref' },
      { key: 'what', label: 'What' },
      { key: 'type', label: 'Type' },
      { key: 'amount', label: 'Amount', kind: 'money', value: r => (r.amount ? money(r.amount) : '—') },
      { key: 'from', label: 'From', kind: 'person' },
      { key: 'check', label: 'Check' },
      { key: 'waiting', label: 'Waiting', value: r => waited(r.since) },
      { key: 'status', label: 'Status', kind: 'status', value: r => stageOf(r.status), tone: r => STAGE_TONE[stageOf(r.status)] },
    ],
    kpis: list => {
      const waiting = list.filter(r => stageOf(r.status) === 'Waiting');
      const warnings = waiting.filter(r => r.check.startsWith('Over'));
      const overdue = waiting.filter(r => hoursSince(r.since) > 72);
      const approvedWeek = list.filter(r => stageOf(r.status) === 'Approved'
        && r.history.some(h => hoursSince(h.date) <= 168));
      const approvals = list
        .filter(r => stageOf(r.status) === 'Approved' && r.history.length > 1)
        .map(r => {
          const start = day(r.history[r.history.length - 1].date);
          const end = day(r.history[0].date);
          return start && end > start ? (end - start) / 864e5 : null;
        })
        .filter((d): d is number => d !== null);
      const average = approvals.length ? `${(approvals.reduce((s, d) => s + d, 0) / approvals.length).toFixed(1)} days` : '—';
      return [
        { label: 'Waiting on me', value: String(waiting.length), note: 'Your own', tone: 'at', icon: 'checks', tab: 'Waiting' },
        { label: 'Covering', value: '0', note: 'No delegation set', tone: 'in', icon: 'users', tab: 'Covering' },
        { label: 'With a warning', value: String(warnings.length), note: 'Check before approving', tone: 'cr', icon: 'alert' },
        { label: 'Over 3\u200Bdays', value: String(overdue.length), note: 'Reminded or escalated', tone: 'cr', icon: 'clock' },
        {
          label: 'Value waiting',
          value: money(waiting.reduce((s, r) => s + r.amount, 0)),
          note: `${waiting.length} items`, tone: 'ok', icon: 'coins',
        },
        { label: 'Approved this week', value: String(approvedWeek.length), note: `Average ${average}`, tone: 'ok', icon: 'check' },
      ];
    },
    tabs: ['Waiting', 'Covering', 'Approved', 'Returned']
      .map(label => ({ label, match: (r: ApprovalRow) => stageOf(r.status) === label })),
    chips: ['Type', 'Department', 'Amount'],
    notes: [
      { text: 'You have no delegation set. When a colleague delegates their approvals, their items appear under Covering.', tone: 'in' },
      { text: 'Approve all skips items with a warning in the Check column. Reminders go at 48 h and 96 h; after 5 working days the item moves to your manager.', tone: 'at' },
    ],
    flow: ['Submitted', 'Waiting', 'Approved'],
    actions: [
      { label: 'Approve', tone: 'primary', show: r => canAct && stageOf(r.status) === 'Waiting', run: approve },
      { label: 'Return', show: r => canAct && stageOf(r.status) === 'Waiting', run: r => setStatus(r, r.source === 'requests' ? 'Returned for Correction' : 'Returned', 'Returned for correction') },
      { label: 'Reject', tone: 'danger', show: r => canAct && stageOf(r.status) === 'Waiting', run: r => setStatus(r, 'Rejected', 'Rejected') },
    ],
    extraButtons: [
      {
        label: 'Approve all without warnings',
        icon: 'checks',
        run: () => {
          if (!canAct) return;
          rows
            .filter(r => stageOf(r.status) === 'Waiting' && !r.check.startsWith('Over'))
            .forEach(r => approve(r));
        },
      },
      {
        label: 'Out of office',
        icon: 'cal',
        run: () => openOutOfOffice(),
      },
    ],
    history: r => r.history.map(h => ({ title: h.action, meta: `${h.userName || 'System'} · ${h.date}${h.details ? ' · ' + h.details : ''}` })),
    documents: r => r.attachments.map(a => ({ name: a.name, meta: 'Uploaded with the record', href: a.data })),
    comments: r => r.comments.map(c => ({ who: c.userName || '—', when: c.date, text: c.text })),
    onComment: addComment,
    more: r => [
      ['Department', r.dept],
      ['Why it is with you', r.check.startsWith('Over') ? 'Over budget' : 'In the approval chain'],
      ['Status', r.status],
      ['Source', r.source === 'requests' ? 'Finance request' : 'Purchase request'],
      ['Waiting', waited(r.since)],
    ],
  }), [canAct, currentUser, rows]);

  return (
    <ProtoV2 label="Finance approvals">
      <PageV2 config={config} rows={rows} error={error || prError || undefined} />
    </ProtoV2>
  );
}
