'use client';

import { useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import { useFinanceWorkflow } from '@/lib/use-finance-workflow';
import { nextFacRequestNo } from '@/lib/request-number';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import Icon from '@/components/proto-v2/icons';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { RequestBudgetChoice } from '@/components/modules/RequestBudgetChoice';

/*
 * Finance · Requests — the approved prototype's page (03-Finance--requests-new.html).
 *
 * The design's stage names are shown on screen (Manager · Finance review · GM
 * approval · Approved · Done); the record keeps the ERP status it has always
 * had, so dashboards, reports and the old screens keep reading the same values.
 * Every number on the page is computed from the server rows; the design's
 * sample rows only showed the shape.
 */

type ReqType =
  | 'purchase-requisition' | 'lpo' | 'supplier-invoice' | 'petty-cash'
  | 'payment-request' | 'asset-purchase' | 'service-purchase' | 'expense-claim' | 'other';

interface HistoryEntry { action: string; userName: string; date: string; details: string }
interface Attachment { name: string; data?: string }
interface Comment { userName: string; date: string; text: string }

interface FinReq {
  id: string;
  type: ReqType;
  title: string;
  purpose: string;
  description: string;
  status: string;
  submittedBy: string;
  submittedName: string;
  dept: string;
  date: string;
  requiredDate: string;
  vendorName: string;
  estimatedAmount: number;
  assignedToName: string;
  managerApproval: string;
  lpoNumber: string;
  invoiceNumber: string;
  budgetChoice?: RequestBudgetChoice;
  history: HistoryEntry[];
  attachments: Attachment[];
  comments: Comment[];
  lastUpdated: string;
}

const TYPE_LABEL: Record<ReqType, string> = {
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

/* The design's five stage names, mapped from the status the record really has. */
const STAGE: Record<string, string> = {
  Draft: 'Manager',
  Submitted: 'Manager',
  Assigned: 'Manager',
  'Under Finance Review': 'Finance review',
  'Pending Manager Approval': 'GM approval',
  Approved: 'Approved',
  'LPO Created': 'Approved',
  'LPO Uploaded': 'Approved',
  'LPO Available for Download': 'Approved',
  'LPO Downloaded': 'Approved',
  'Invoice Submitted': 'Approved',
  'Invoice Under Review': 'Approved',
  'Invoice Approved': 'Approved',
  'Payment Processing': 'Approved',
  'Payment Completed': 'Done',
  Completed: 'Done',
  'Returned for Correction': 'Returned',
  'Returned by Manager': 'Returned',
  Rejected: 'Returned',
};

const STAGE_TONE: Record<string, Tone> = {
  Manager: 'at',
  'Finance review': 'at',
  'GM approval': 'in',
  Approved: 'ok',
  Done: 'ok',
  Returned: 'cr',
};

const STATUS_TONE: Record<string, Tone> = {
  Draft: 'nu',
  Submitted: 'at',
  Assigned: 'at',
  'Under Finance Review': 'at',
  'Pending Manager Approval': 'in',
  'Returned for Correction': 'cr',
  'Returned by Manager': 'cr',
  Rejected: 'cr',
  Approved: 'ok',
  'LPO Created': 'in',
  'LPO Uploaded': 'in',
  'LPO Available for Download': 'in',
  'LPO Downloaded': 'in',
  'Invoice Submitted': 'in',
  'Invoice Under Review': 'in',
  'Invoice Returned': 'cr',
  'Invoice Approved': 'ok',
  'Payment Processing': 'in',
  'Payment Completed': 'ok',
  Completed: 'ok',
  ...STAGE_TONE,
};

const DONE = ['Payment Completed', 'Completed'];
const CLOSED = [...DONE, 'Rejected'];
const OPEN = (r: FinReq) => !CLOSED.includes(r.status);
const stageOf = (r: FinReq) => STAGE[r.status] ?? 'Manager';

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const day = (v: string) => Date.parse((v || '').replace(' ', 'T')) || 0;
const hoursSince = (v: string) => (Date.now() - day(v)) / 36e5;

/** "1 d 6 h" — how long the record has waited where it is. */
const waited = (r: FinReq) => {
  const since = r.history?.[0]?.date || r.date;
  if (!since) return '—';
  const h = Math.max(0, hoursSince(since));
  if (!Number.isFinite(h)) return '—';
  if (h < 1) return 'Just now';
  if (h < 24) return `${Math.round(h)} h`;
  return `${Math.floor(h / 24)} d ${Math.round(h % 24)} h`;
};

/** Who holds the request now, in the words the design uses. */
const waitingOn = (r: FinReq) => {
  if (r.assignedToName) return r.assignedToName;
  switch (stageOf(r)) {
    case 'Manager': return 'Department manager';
    case 'Finance review': return 'Finance';
    case 'GM approval': return 'General Manager';
    default: return '—';
  }
};

const budgetCheck = (r: FinReq) => {
  if (!r.budgetChoice) return 'No budget';
  const left = (r.budgetChoice.availableAtSelection ?? 0) - (r.estimatedAmount || 0);
  return left >= 0 ? `OK · ${money(left)} left` : `Over by ${money(-left)}`;
};

/** Days from the first history entry to the approval, for the average tile. */
const approvalDays = (r: FinReq) => {
  const hist = r.history || [];
  if (!hist.length) return null;
  const start = day(hist[hist.length - 1].date);
  const end = day(hist[0].date);
  return start && end > start ? (end - start) / 864e5 : null;
};

/** The stage a finance officer moves a request to when they approve it. */
const NEXT: Record<string, string> = {
  Submitted: 'Under Finance Review',
  Assigned: 'Under Finance Review',
  'Under Finance Review': 'Pending Manager Approval',
  'Pending Manager Approval': 'Approved',
  Approved: 'LPO Created',
  'LPO Created': 'LPO Available for Download',
  'LPO Available for Download': 'Invoice Submitted',
  'Invoice Submitted': 'Invoice Under Review',
  'Invoice Under Review': 'Invoice Approved',
  'Invoice Approved': 'Payment Processing',
  'Payment Processing': 'Payment Completed',
  'Returned for Correction': 'Assigned',
  'Returned by Manager': 'Assigned',
};

function money(n: number) {
  return 'AED ' + Math.round(n).toLocaleString('en-US');
}

/* The design's type list and its ERP type. */
const FORM_TYPES: { label: string; type: ReqType }[] = [
  { label: 'Purchase', type: 'purchase-requisition' },
  { label: 'Payment', type: 'payment-request' },
  { label: 'Petty cash', type: 'petty-cash' },
  { label: 'Expense claim', type: 'expense-claim' },
  { label: 'Asset', type: 'asset-purchase' },
];

export default function FinanceRequestsV2() {
  const { currentUser, deptBudgets } = useERP();
  const { rows, setRows, error } = useFinanceWorkflow<FinReq>('requests', 'fin_wf_reqs_v2');

  /* Same rule the old Requests screen used: Finance department or Super Admin. */
  const canAct = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance';

  /* The real budget lines, so "Budget line" is a choice, never a typed guess.
     Two budget rows can share a description; one option per visible label. */
  const budgetOptions = useMemo(
    () => [...new Set((deptBudgets || [])
      .filter(b => b.status === 'Active' && Number.isFinite(b.remainingAmount))
      .map(b => `${b.description || b.department} · ${b.department} ${b.fiscalYear}`))],
    [deptBudgets],
  );

  const changeStatus = (row: FinReq, status: string, action: string) => {
    const entry: HistoryEntry = {
      action,
      userName: currentUser?.name || currentUser?.username || 'System',
      date: now(),
      details: `Status set to ${status}`,
    };
    setRows(list => list.map(r => r.id === row.id
      ? {
        ...r,
        status,
        managerApproval: status === 'Approved' ? 'Approved' : r.managerApproval,
        history: [entry, ...(r.history || [])],
        lastUpdated: now(),
      }
      : r));
  };

  const addComment = (row: FinReq, text: string) => {
    setRows(list => list.map(r => r.id === row.id
      ? {
        ...r,
        comments: [...(r.comments || []), {
          userName: currentUser?.name || currentUser?.username || 'System',
          date: now(),
          text,
        }],
        lastUpdated: now(),
      }
      : r));
  };

  const config = useMemo<PageConfig<FinReq>>(() => ({
    title: 'Requests',
    purpose: 'Finance · ask for a purchase, payment, petty cash, expense claim or asset. The budget is checked before it is sent',
    crumb: 'Requests',
    icon: 'inbox',
    idOf: r => r.id,
    detailTitle: r => r.title,
    statusOf: r => r.status,
    stageOf,
    statusTone: STATUS_TONE,
    searchText: r => [r.id, r.title, r.submittedName, r.dept, r.vendorName, r.lpoNumber, r.invoiceNumber, r.status].join(' '),
    emptyText: 'No requests yet',
    listTitle: 'All requests',
    listSub: 'Click a row to open it',
    createLabel: 'New request',
    onCreate: () => {},
    columns: [
      { key: 'id', label: 'Ref', kind: 'ref' },
      { key: 'title', label: 'Request' },
      { key: 'type', label: 'Type', value: r => TYPE_LABEL[r.type] || r.type },
      { key: 'estimatedAmount', label: 'Amount', kind: 'money', value: r => (r.estimatedAmount ? money(r.estimatedAmount) : '—') },
      { key: 'budget', label: 'Budget check', value: budgetCheck },
      { key: 'waitingOn', label: 'Waiting on', kind: 'person', value: waitingOn },
      { key: 'waiting', label: 'Waiting', value: waited },
      { key: 'status', label: 'Status', kind: 'status', value: stageOf, tone: r => STAGE_TONE[stageOf(r)] ?? 'nu' },
    ],
    kpis: list => {
      const open = list.filter(OPEN);
      const over = list.filter(r => r.budgetChoice
        && (r.budgetChoice.availableAtSelection ?? 0) - (r.estimatedAmount || 0) < 0);
      const mine = list.filter(r => ['Manager', 'Finance review'].includes(stageOf(r)));
      const approvals = list
        .filter(r => ['Approved', 'Done'].includes(stageOf(r)))
        .map(approvalDays)
        .filter((d): d is number => d !== null);
      const average = approvals.length
        ? (approvals.reduce((s, d) => s + d, 0) / approvals.length)
        : null;
      const month = new Date().toISOString().slice(0, 7);
      const petty = list.filter(r => r.type === 'petty-cash' && (r.date || '').startsWith(month));
      const claims = list.filter(r => r.type === 'expense-claim');
      return [
        { label: 'Open requests', value: String(open.length), note: 'Not approved yet', tone: 'at', icon: 'inbox', tab: 'All' },
        { label: 'Over budget', value: String(over.length), note: 'Needs a transfer', tone: 'cr', icon: 'alert' },
        { label: 'Waiting on me', value: String(mine.length), note: 'Finance review', tone: 'at', icon: 'checks', tab: 'Finance review' },
        {
          label: 'Average approval',
          value: average === null ? '—' : `${average.toFixed(1)} days`,
          note: 'Target 2 days', tone: 'ok', icon: 'clock',
        },
        {
          label: 'Petty cash this month',
          value: money(petty.reduce((s, r) => s + (r.estimatedAmount || 0), 0)),
          note: `${petty.length} requests`, tone: 'ok', icon: 'wallet',
        },
        { label: 'Expense claims', value: String(claims.length), note: `${claims.length} recorded`, tone: 'ok', icon: 'receipt' },
      ];
    },
    tabs: ['Manager', 'Finance review', 'GM approval', 'Approved', 'Returned']
      .map(label => ({ label, match: (r: FinReq) => stageOf(r) === label })),
    chips: ['Type', 'Department', 'Budget'],
    note: 'Requests are saved on the server. Approving a request moves it to the next step and writes the history.',
    panels: list => {
      const types = Object.keys(TYPE_LABEL) as ReqType[];
      const items = types
        .map(t => ({ label: TYPE_LABEL[t], value: list.filter(r => r.type === t).length }))
        .filter(i => i.value > 0)
        .sort((a, b) => b.value - a.value);
      return (
        <>
          <BarsPanel title="Requests by type · this month" sub="Number of requests" icon="chart" items={items} />
          <article className="pn">
            <header className="ph">
              <span className="pic"><Icon name="route" size={19} /></span>
              <div><h3>Who approves</h3><p>Reference only · not yet confirmed</p></div>
            </header>
            <dl className="dlg rdl">
              <dt>Up to AED 5,\u200B000</dt><dd>Department manager</dd>
              <dt>AED 5,\u200B000 – 50,\u200B000</dt><dd>Manager, then Finance</dd>
              <dt>Above AED 50,\u200B000</dt><dd>Manager, Finance, then GM</dd>
              <dt>Assets above AED 3,000</dt><dd>Always GM</dd>
              <dt>Over budget</dt><dd>Budget transfer first</dd>
            </dl>
            <p style={{ margin: '12px 0 0', fontSize: 12, lineHeight: 1.5, color: '#5A5750' }}>
              These amounts are not yet confirmed against FAC’s delegation-of-authority policy and procurement manual, and the system does not enforce them.
            </p>
          </article>
        </>
      );
    },
    flow: ['Manager', 'Finance review', 'GM approval', 'Approved', 'Done'],
    actions: [
      {
        label: 'Approve',
        tone: 'primary',
        show: r => canAct && !!NEXT[r.status],
        run: r => changeStatus(r, NEXT[r.status], 'Approved'),
      },
      {
        label: 'Return',
        show: r => canAct && OPEN(r),
        run: r => changeStatus(r, 'Returned for Correction', 'Returned for correction'),
      },
      {
        label: 'Reject',
        tone: 'danger',
        show: r => canAct && OPEN(r),
        run: r => changeStatus(r, 'Rejected', 'Rejected'),
      },
    ],
    history: r => (r.history || []).map(h => ({ title: h.action, meta: `${h.userName || 'System'} · ${h.date}${h.details ? ' · ' + h.details : ''}` })),
    documents: r => (r.attachments || []).map(a => ({ name: a.name, meta: 'Uploaded with the request', href: a.data })),
    comments: r => (r.comments || []).map(c => ({ who: c.userName || '—', when: c.date, text: c.text })),
    onComment: addComment,
    more: r => [
      ['Requester', r.submittedName || '—'],
      ['Department', r.dept || '—'],
      ['Supplier', r.vendorName || '—'],
      ['Budget line', r.budgetChoice ? r.budgetChoice.description || r.budgetChoice.budgetId : '—'],
      ['LPO', r.lpoNumber || '—'],
      ['Invoice', r.invoiceNumber || '—'],
      ['Assigned to', r.assignedToName || '—'],
      ['Manager approval', r.managerApproval || 'Pending'],
      ['Last updated', r.lastUpdated || '—'],
    ],
    extraButtons: [
      { label: 'Expense claim from phone', icon: 'receipt', preset: { type: 'Expense claim' } },
    ],
    form: {
      title: 'New request',
      sections: [{
        legend: 'Request',
        fields: [
          { name: 'type', label: 'Type', kind: 'select', options: FORM_TYPES.map(t => t.label), required: true },
          { name: 'title', label: 'What do you need', kind: 'text', required: true },
          { name: 'budgetLine', label: 'Budget line', kind: 'select', options: budgetOptions, required: budgetOptions.length > 0 },
          { name: 'estimatedAmount', label: 'Amount (AED)', kind: 'money', required: true },
          { name: 'supplier', label: 'Supplier', kind: 'text' },
          { name: 'why', label: 'Why', kind: 'textarea', required: true, wide: true },
          { name: 'quotation', label: 'Quotation or receipt', kind: 'file', wide: true },
        ],
      }],
      submit: 'Send for approval',
      onSubmit: values => {
        const picked = FORM_TYPES.find(t => t.label === values.type);
        const budget = (deptBudgets || []).find(b =>
          `${b.description || b.department} · ${b.department} ${b.fiscalYear}` === values.budgetLine);
        const files = (() => {
          try { return (JSON.parse(values.quotation || '[]') as { name: string; data?: string }[]); } catch { return []; }
        })();
        const row: FinReq = {
          id: nextFacRequestNo(rows, 'FAC-REQ'),
          type: picked?.type || 'purchase-requisition',
          title: values.title?.trim() || 'Untitled request',
          purpose: values.why?.trim() || '',
          description: '',
          status: 'Submitted',
          submittedBy: currentUser?.username || '',
          submittedName: currentUser?.name || '',
          dept: currentUser?.dept || '',
          date: now(),
          requiredDate: '',
          vendorName: values.supplier?.trim() || '',
          estimatedAmount: Number(values.estimatedAmount) || 0,
          assignedToName: '',
          managerApproval: 'Pending',
          lpoNumber: '',
          invoiceNumber: '',
          budgetChoice: budget ? {
            budgetId: budget.id,
            department: budget.department,
            fiscalYear: budget.fiscalYear,
            description: budget.description,
            availableAtSelection: budget.remainingAmount,
            selectedAt: now(),
            selectedBy: currentUser?.username || '',
          } : undefined,
          history: [{
            action: 'Submitted',
            userName: currentUser?.name || '',
            date: now(),
            details: `New ${picked?.label || 'Purchase'} request`,
          }],
          attachments: files.map(f => ({ name: f.name, data: f.data })),
          comments: [],
          lastUpdated: now(),
        };
        setRows(list => [row, ...list]);
      },
    },
  }), [budgetOptions, canAct, currentUser, deptBudgets, rows, setRows]);

  return (
    <ProtoV2 label="Finance requests">
      <PageV2 config={config} rows={rows} error={error || undefined} />
    </ProtoV2>
  );
}
