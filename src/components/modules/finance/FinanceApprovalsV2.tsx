'use client';

import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { amountBand } from '@/components/proto-v2/PageV2';
import type { FormField, PageConfig, RowAction, Tone } from '@/components/proto-v2/types';
import { useRequestWorkflow } from '@/components/modules/finance/FinanceRequestsV2';
import { useProcurementWorkflow } from '@/components/modules/finance/FinanceProcurementV2';
import type { FinWfRequest } from '@/components/modules/FinanceRequestWorkflow';

/*
 * Finance · My Approvals — the approved prototype's inbox (03-Finance--approvals-new.html).
 *
 * "Waiting" lists every Finance request and purchase requisition where the
 * next step is yours, with exactly the buttons the Requests and Procurement
 * pages show for that step (the same code), so a decision made here is the
 * same decision, checked by the same server rules.
 */

type Req = FinWfRequest;
type PR = ReturnType<typeof useProcurementWorkflow>['rows'][number];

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
  mine: boolean;
  req?: Req;
  pr?: PR;
  history: { action: string; userName: string; date: string; details?: string }[];
  comments: { userName: string; date: string; text: string }[];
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
  other: 'Other',
};

const RETURNED = ['Returned for Correction', 'Returned by Manager', 'Rejected', 'Invoice Returned'];
const DONE = ['Completed', 'Paid', 'Closed', 'Payment Completed'];
const stageOf = (r: ApprovalRow) =>
  r.mine ? 'Waiting' : RETURNED.includes(r.status) ? 'Returned' : DONE.includes(r.status) ? 'Done' : 'With others';
const STAGE_TONE: Record<string, Tone> = { Waiting: 'at', 'With others': 'in', Done: 'ok', Returned: 'cr' };

const day = (v: string) => Date.parse((v || '').replace(' ', 'T')) || 0;
const hoursSince = (v: string) => (Date.now() - day(v)) / 36e5;
const money = (n: number) => 'AED ' + Math.round(n || 0).toLocaleString('en-US');
const waited = (since: string) => {
  if (!since) return '—';
  const h = hoursSince(since);
  if (!Number.isFinite(h) || h < 0) return '—';
  if (h < 1) return 'Just now';
  if (h < 24) return `${Math.round(h)} h`;
  return `${Math.floor(h / 24)} d ${Math.round(h % 24)} h`;
};
const budgetCheck = (r: Req) => {
  const c = r.budgetChoice;
  if (!c || typeof c.availableAtSelection !== 'number') return c ? 'Budget chosen' : 'No budget';
  const left = c.availableAtSelection - (r.estimatedAmount || 0);
  return left >= 0 ? 'OK' : `Over by ${money(-left)}`;
};

/** Wrap one page's step so it acts on the original record behind an inbox row. */
function wrap<T>(source: ApprovalRow['source'], pick: (r: ApprovalRow) => T | undefined, a: RowAction<T>): RowAction<ApprovalRow> {
  return {
    ...a,
    show: r => r.source === source && !!pick(r) && (a.show?.(pick(r)!) ?? true),
    fields: typeof a.fields === 'function' ? (r => (a.fields as (row: T) => FormField[])(pick(r)!)) : a.fields,
    run: (r, v) => a.run(pick(r)!, v),
  };
}

export default function FinanceApprovalsV2() {
  const reqs = useRequestWorkflow();
  const procs = useProcurementWorkflow();

  const rows = useMemo<ApprovalRow[]>(() => {
    const fromRequests: ApprovalRow[] = reqs.rows.filter(r => r.status !== 'Draft').map(r => ({
      id: r.id,
      source: 'requests',
      ref: r.id,
      what: r.title || 'Request',
      type: TYPE_LABEL[r.type] || r.type || 'Request',
      dept: r.dept || '—',
      amount: Number(r.invoiceAmount || r.estimatedAmount) || 0,
      from: r.submittedName || '—',
      check: budgetCheck(r),
      since: r.history?.[0]?.date || r.date || '',
      status: r.status,
      mine: reqs.isMyStep(r),
      req: r,
      history: (r.history || []).map(h => ({ action: h.action, userName: h.userName || 'System', date: h.date, details: h.details })),
      comments: (r.comments || []).map(c => ({ userName: c.userName || '—', date: c.date, text: c.text })),
      attachments: (r.attachments || []).map(a => ({ name: a.name, data: a.data })),
    }));
    const fromPurchases: ApprovalRow[] = procs.rows.filter(p => p.status !== 'Draft').map(p => ({
      id: p.id,
      source: 'procurement',
      ref: p.lpoNumber || p.id,
      what: (p.items || []).map(i => i.name).filter(Boolean).join(', ') || p.justification || 'Purchase requisition',
      type: 'Purchase requisition',
      dept: p.dept || '—',
      amount: Number(p.lpoTotal || p.totalEstimated) || 0,
      from: p.requesterName || '—',
      check: (p.quotations || []).filter(q => q.vendor).length >= 3 ? '3 quotations' : p.singleSourceJustification ? 'Single source' : '—',
      since: p.history?.[0]?.date || p.date || '',
      status: p.status,
      mine: procs.isMyStep(p),
      pr: p,
      history: p.history || [],
      comments: p.comments || [],
      attachments: (p.attachments || []).map(a => ({ name: a.name, data: a.data })),
    }));
    return [...fromRequests, ...fromPurchases].sort((a, b) => Number(b.mine) - Number(a.mine) || day(b.since) - day(a.since));
  }, [reqs, procs]);

  const actions: RowAction<ApprovalRow>[] = [
    ...reqs.actions.filter(a => a.label !== 'Official letter').map(a => wrap('requests', r => r.req, a)),
    ...procs.actions.map(a => wrap('procurement', r => r.pr, a)),
  ];

  const config: PageConfig<ApprovalRow> = {
    title: 'My Approvals',
    purpose: 'Finance · every request and requisition where the next step is yours',
    crumb: 'My Approvals',
    icon: 'checks',
    idOf: r => r.id,
    detailTitle: r => r.what,
    statusOf: r => r.status,
    stageOf,
    statusTone: STAGE_TONE,
    searchText: r => [r.ref, r.what, r.type, r.dept, r.from, r.check, r.status].join(' '),
    emptyText: 'Nothing waiting for you',
    listTitle: 'Requests and requisitions',
    listSub: 'Click a row to open it',
    columns: [
      { key: 'ref', label: 'Ref', kind: 'ref' },
      { key: 'what', label: 'What' },
      { key: 'type', label: 'Type' },
      { key: 'amount', label: 'Amount', kind: 'money', value: r => (r.amount ? money(r.amount) : '—') },
      { key: 'from', label: 'From', kind: 'person' },
      { key: 'check', label: 'Check' },
      { key: 'step', label: 'Step', value: r => r.status },
      { key: 'waiting', label: 'Waiting', value: r => waited(r.since) },
      { key: 'status', label: 'Status', kind: 'status', value: stageOf, tone: r => STAGE_TONE[stageOf(r)] },
    ],
    kpis: list => {
      const waiting = list.filter(r => r.mine);
      const warnings = waiting.filter(r => r.check.startsWith('Over'));
      const overdue = waiting.filter(r => hoursSince(r.since) > 72);
      const doneWeek = list.filter(r => stageOf(r) === 'Done' && hoursSince(r.since) <= 168);
      return [
        { label: 'Waiting on me', value: String(waiting.length), note: 'The next step is yours', tone: 'at', icon: 'checks', tab: 'Waiting' },
        { label: 'With a warning', value: String(warnings.length), note: 'Over the chosen budget line', tone: 'cr', icon: 'alert' },
        { label: 'Over 3 days', value: String(overdue.length), note: 'Waiting more than 72 hours', tone: 'cr', icon: 'clock' },
        { label: 'Value waiting', value: money(waiting.reduce((s, r) => s + r.amount, 0)), note: `${waiting.length} items`, tone: 'ok', icon: 'coins' },
        { label: 'With others', value: String(list.filter(r => stageOf(r) === 'With others').length), note: 'Another person’s step', tone: 'in', icon: 'users', tab: 'With others' },
        { label: 'Finished this week', value: String(doneWeek.length), note: 'Paid or completed', tone: 'ok', icon: 'check', tab: 'Done' },
      ];
    },
    tabs: ['Waiting', 'With others', 'Returned', 'Done']
      .map(label => ({ label, match: (r: ApprovalRow) => stageOf(r) === label })),
    chips: [
      'Type',
      { label: 'Department', of: (r: ApprovalRow) => r.dept || '' },
      { label: 'Amount', of: (r: ApprovalRow) => amountBand(r.amount) },
    ],
    dateOf: (r: ApprovalRow) => r.since,
    onRefresh: async () => { await Promise.all([reqs.refresh(), procs.refresh()]); },
    notes: [
      { text: 'Each button is the same step as on the Requests and Procurement pages, with the same checks.', tone: 'in' },
    ],
    flow: ['Waiting', 'With others', 'Done'],
    actions,
    extraButtons: [
      { label: 'Out of office', icon: 'cal', disabledReason: 'Delegation is not stored yet. Ask the ERP administrator to add it.' },
    ],
    history: r => r.history.map(h => ({ title: h.action, meta: `${h.userName || 'System'} · ${h.date}${h.details ? ' · ' + h.details : ''}` })),
    documents: r => r.attachments.map(a => ({ name: a.name, meta: 'Uploaded with the record', href: a.data })),
    comments: r => r.comments.map(c => ({ who: c.userName || '—', when: c.date, text: c.text })),
    onComment: (row, text) => {
      const at = new Date().toISOString().slice(0, 16).replace('T', ' ');
      if (row.source === 'requests' && row.req) {
        reqs.save(row.req, { ...row.req, comments: [...(row.req.comments || []), { id: crypto.randomUUID(), user: reqs.me, userName: reqs.myName, date: at, text }], lastUpdated: at });
      } else if (row.pr) {
        const pr = row.pr;
        procs.setRows(list => list.map(x => x.id === pr.id ? { ...x, comments: [...(x.comments || []), { userName: procs.myName || procs.me, date: at, text }] } : x));
      }
    },
    more: r => [
      ['Department', r.dept],
      ['Step', r.status],
      ['Source', r.source === 'requests' ? 'Finance request' : 'Purchase requisition'],
      ['Waiting', waited(r.since)],
    ],
  };

  return (
    <ProtoV2 label="Finance approvals">
      <PageV2 config={config} rows={rows} error={reqs.error || procs.error || undefined} />
    </ProtoV2>
  );
}
