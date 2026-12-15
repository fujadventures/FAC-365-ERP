'use client';

import { useEffect, useMemo, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { useERP } from '@/context/ERPContext';
import { useFinanceWorkflow } from '@/lib/use-finance-workflow';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';

/*
 * Administration · My Budget — the approved design (15-Administration--my-budget.html).
 *
 * The numbers are the department's Finance budget rows for the current fiscal
 * year and its own spending requests; the design's sample amounts are only the
 * shape. Nothing is estimated: a total with no rows behind it shows 0.
 */

interface Req {
  id: string;
  title: string;
  type: string;
  status: string;
  dept: string;
  date: string;
  estimatedAmount: number;
  vendorName: string;
  submittedName: string;
  budgetChoice?: { description?: string; availableAtSelection?: number };
  history?: { action: string; userName: string; date: string }[];
  attachments?: { name: string; data?: string }[];
  comments?: { userName: string; date: string; text: string }[];
}

const STAGE: Record<string, string> = {
  Draft: 'Requested',
  Submitted: 'Requested',
  Assigned: 'Requested',
  'Under Finance Review': 'Requested',
  'Pending Manager Approval': 'Requested',
  'Returned for Correction': 'Requested',
  'Returned by Manager': 'Requested',
  Approved: 'Approved',
  'Invoice Approved': 'Approved',
  'LPO Created': 'Ordered',
  'LPO Uploaded': 'Ordered',
  'LPO Available for Download': 'Ordered',
  'Invoice Submitted': 'Ordered',
  'Payment Processing': 'Ordered',
  'Payment Completed': 'Paid',
  Completed: 'Paid',
  Rejected: 'Rejected',
};

const STAGE_TONE: Record<string, Tone> = { Requested: 'at', Approved: 'in', Ordered: 'in', Paid: 'ok', Rejected: 'cr' };

const NEXT: Record<string, string> = {
  Submitted: 'Under Finance Review',
  Assigned: 'Under Finance Review',
  'Under Finance Review': 'Pending Manager Approval',
  'Pending Manager Approval': 'Approved',
  Approved: 'LPO Created',
  'Returned for Correction': 'Assigned',
  'Returned by Manager': 'Assigned',
};

const money = (n: number) => 'AED ' + Math.round(n).toLocaleString('en-US');
const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const hours = (v: string) => (Date.now() - (Date.parse((v || '').replace(' ', 'T')) || 0)) / 36e5;
const waited = (v: string) => {
  const h = hours(v);
  if (!v || !Number.isFinite(h) || h < 0) return '—';
  if (h < 1) return 'Just now';
  if (h < 24) return `${Math.round(h)} h`;
  return `${Math.floor(h / 24)} d ${Math.round(h % 24)} h`;
};
const stageOf = (r: Req) => STAGE[r.status] ?? 'Requested';

export default function AdminMyBudgetV2() {
  const { currentUser, deptBudgets } = useERP();
  const { rows, setRows, error } = useFinanceWorkflow<Req>('requests', 'fin_wf_reqs_v2');
  const canAct = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance' || currentUser?.dept === 'Administration';

  /* Budget transfers (ENT-02): the manager asks here; a Finance manager approves in Finance › Budgets. */
  type Target = { id: string; department: string; description: string; fiscalYear: number; own: boolean; free: number | null };
  const [targets, setTargets] = useState<Target[]>([]);
  useEffect(() => {
    apiJson<Target[]>('/api/finance/budgets/transfers?budgets=1').then(setTargets).catch(() => setTargets([]));
  }, []);
  const canTransfer = currentUser?.role === 'Super Admin' || (String(currentUser?.role || '').toLowerCase() === 'manager' && currentUser?.dept === 'Administration');
  const targetLabel = (t: Target) => `${t.department}${t.description ? ' · ' + t.description : ''} · ${t.fiscalYear} · ${t.id.slice(-6)}`;

  const year = new Date().getFullYear();
  const budgets = (deptBudgets || []).filter(b =>
    String(b.department || '').toLowerCase() === 'administration' && Number(b.fiscalYear) === year);
  const allocated = budgets.reduce((s, b) => s + (Number(b.totalAllocated) || 0), 0);
  const spent = budgets.reduce((s, b) => s + (Number(b.usedAmount) || 0), 0);
  const committed = budgets.reduce((s, b) => s + (Number(b.pendingAmount) || 0), 0);
  const left = budgets.reduce((s, b) => s + (Number(b.remainingAmount) || 0), 0);
  const nearLimit = budgets.filter(b => {
    const total = Number(b.totalAllocated) || 0;
    return total > 0 && ((Number(b.usedAmount) || 0) + (Number(b.pendingAmount) || 0)) / total >= 0.9;
  });
  const mine = useMemo(() => rows.filter(r => String(r.dept || '').toLowerCase() === 'administration'), [rows]);
  const waiting = mine.filter(r => stageOf(r) === 'Requested');

  const setStatus = (row: Req, status: string, action: string) => {
    setRows(list => list.map(r => r.id === row.id
      ? {
        ...r,
        status,
        history: [{
          action,
          userName: currentUser?.name || currentUser?.username || 'System',
          date: now(),
        }, ...(r.history || [])],
      }
      : r));
  };

  const config = useMemo<PageConfig<Req>>(() => ({
    title: 'My Budget',
    purpose: 'Administration · the ' + year + ' budget: spent, committed and left, and every spending request',
    crumb: 'My Budget',
    home: { label: 'Administration', href: '/administration' },
    icon: 'wallet',
    idOf: r => r.id,
    detailTitle: r => r.title,
    statusOf: r => r.status,
    stageOf,
    statusTone: { ...STAGE_TONE },
    searchText: r => [r.id, r.title, r.vendorName, r.budgetChoice?.description, r.status].join(' '),
    emptyText: 'No spending requests yet',
    listTitle: 'Spending requests',
    listSub: 'Click a row to open it',
    createLabel: 'New request',
    onCreate: () => {},
    columns: [
      { key: 'id', label: 'Ref', kind: 'ref' },
      { key: 'title', label: 'Request' },
      { key: 'budgetLine', label: 'Budget line', value: r => r.budgetChoice?.description || '—' },
      { key: 'estimatedAmount', label: 'Amount', kind: 'money', value: r => (r.estimatedAmount ? money(r.estimatedAmount) : '—') },
      { key: 'vendorName', label: 'Supplier', value: r => r.vendorName || '—' },
      {
        key: 'waitingOn', label: 'Waiting on', kind: 'person',
        value: r => {
          const stage = stageOf(r);
          return stage === 'Requested' ? 'Finance' : stage === 'Approved' ? 'Procurement' : '—';
        },
      },
      { key: 'waiting', label: 'Waiting', value: r => (stageOf(r) === 'Requested' ? waited(r.history?.[0]?.date || r.date) : '—') },
      { key: 'status', label: 'Status', kind: 'status', value: stageOf, tone: r => STAGE_TONE[stageOf(r)] },
    ],
    kpis: () => [
      { label: 'Budget ' + year, value: money(allocated), note: 'Administration', tone: 'ok', icon: 'wallet' },
      { label: 'Spent', value: money(spent), note: `${allocated ? Math.round((spent / allocated) * 100) : 0}%`, tone: 'ok', icon: 'coins' },
      { label: 'Committed', value: money(committed), note: 'Ordered, not paid', tone: 'at', icon: 'receipt' },
      { label: 'Left', value: money(left), note: 'After commitments', tone: 'ok', icon: 'check' },
      {
        label: 'Near the limit', value: String(nearLimit.length),
        note: nearLimit.length ? `${nearLimit[0].description || 'Budget line'} at 90%+` : 'Nothing at 90%',
        tone: 'cr', icon: 'alert',
      },
      { label: 'Waiting on me', value: String(waiting.length), note: 'Requests', tone: 'at', icon: 'checks', tab: 'Requested' },
    ],
    tabs: ['Requested', 'Approved', 'Ordered', 'Paid', 'Rejected']
      .map(label => ({ label, match: (r: Req) => stageOf(r) === label })),
    chips: ['Budget line'],
    panels: () => (
      <BarsPanel
        title="Budget lines · used so far"
        sub="% of each line, spent and committed"
        icon="chart"
        items={budgets
          .map(b => {
            const total = Number(b.totalAllocated) || 0;
            const used = (Number(b.usedAmount) || 0) + (Number(b.pendingAmount) || 0);
            const pct = total ? Math.round((used / total) * 100) : 0;
            return { label: b.description || b.id, value: pct, tone: (pct >= 90 ? 'cr' : pct >= 75 ? 'at' : 'ok') as Tone };
          })
          .sort((a, b) => b.value - a.value)}
      />
    ),
    flow: ['Requested', 'Approved', 'Ordered', 'Paid'],
    actions: [
      {
        label: 'Approve', tone: 'primary',
        show: r => canAct && !!NEXT[r.status],
        run: r => setStatus(r, NEXT[r.status], 'Approved'),
      },
      {
        label: 'Return',
        show: r => canAct && stageOf(r) === 'Requested',
        run: r => setStatus(r, 'Returned for Correction', 'Returned for correction'),
      },
      {
        label: 'Reject', tone: 'danger',
        show: r => canAct && stageOf(r) === 'Requested',
        run: r => setStatus(r, 'Rejected', 'Rejected'),
      },
    ],
    toolActions: [{
      label: 'Ask for a transfer',
      icon: 'refresh',
      show: canTransfer && targets.some(t => t.own && t.department.toLowerCase() === 'administration'),
      title: 'Ask Finance to move budget money',
      intro: 'Moves money from an Administration budget to another budget. A Finance manager approves it before anything moves.',
      fields: () => {
        const own = targets.filter(t => t.own && t.department.toLowerCase() === 'administration');
        return [
          { name: 'from', label: 'From budget', kind: 'select', required: true, wide: true, options: own.map(targetLabel), value: own[0] ? targetLabel(own[0]) : '', hint: own[0]?.free != null ? `Free to move on the first one: AED ${Math.round(own[0].free).toLocaleString('en-US')}` : undefined },
          { name: 'to', label: 'To budget', kind: 'select', required: true, wide: true, options: targets.map(targetLabel) },
          { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true },
          { name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true },
        ];
      },
      submit: 'Send to Finance',
      run: async v => {
        const from = targets.find(t => targetLabel(t) === v.from), to = targets.find(t => targetLabel(t) === v.to);
        if (!from || !to) throw new Error('Choose both budgets.');
        await apiJson('/api/finance/budgets/transfers', { method: 'POST', body: JSON.stringify({ action: 'request', fromBudgetId: from.id, toBudgetId: to.id, amount: Number(v.amount), reason: v.reason || '' }) });
        return 'Transfer sent to Finance for approval';
      },
    }],
    history: r => (r.history || []).map(h => ({ title: h.action, meta: `${h.userName || 'System'} · ${h.date}` })),
    documents: r => (r.attachments || []).map(a => ({ name: a.name, meta: 'Uploaded with the request', href: a.data })),
    comments: r => (r.comments || []).map(c => ({ who: c.userName, when: c.date, text: c.text })),
    onComment: (r, text) => setRows(list => list.map(x => x.id === r.id
      ? { ...x, comments: [...(x.comments || []), { userName: currentUser?.name || '', date: now(), text }] }
      : x)),
    more: r => [
      ['Department', r.dept || '—'],
      ['Requester', r.submittedName || '—'],
      ['Supplier', r.vendorName || '—'],
      ['Budget line', r.budgetChoice?.description || '—'],
      ['Status', r.status],
      ['Last activity', r.history?.[0]?.date || r.date || '—'],
    ],
    form: {
      title: 'New request',
      sections: [{
        legend: 'Request',
        fields: [
          { name: 'budgetLine', label: 'Budget line', kind: 'select', options: budgets.map(b => b.description || b.id), required: budgets.length > 0 },
          { name: 'title', label: 'What', kind: 'text', required: true },
          { name: 'estimatedAmount', label: 'Amount (AED)', kind: 'money', required: true },
          { name: 'supplier', label: 'Supplier', kind: 'text' },
          { name: 'why', label: 'Why', kind: 'textarea', required: true, wide: true },
          { name: 'quotation', label: 'Quotation', kind: 'file', wide: true },
        ],
      }],
      submit: 'Send for approval',
      onSubmit: values => {
        const budget = budgets.find(b => (b.description || b.id) === values.budgetLine);
        const files = (() => { try { return JSON.parse(values.quotation || '[]') as { name: string; data?: string }[]; } catch { return []; } })();
        setRows(list => [{
          id: 'REQ-' + Math.random().toString(36).slice(2, 8).toUpperCase(),
          title: values.title?.trim() || 'Spending request',
          type: 'purchase-requisition',
          status: 'Submitted',
          dept: 'Administration',
          date: now(),
          estimatedAmount: Number(values.estimatedAmount) || 0,
          vendorName: values.supplier?.trim() || '',
          submittedName: currentUser?.name || '',
          budgetChoice: budget ? {
            description: budget.description,
            availableAtSelection: Number(budget.remainingAmount) || 0,
          } : undefined,
          history: [{ action: 'Submitted', userName: currentUser?.name || '', date: now() }],
          attachments: files.map(f => ({ name: f.name, data: f.data })),
          comments: [],
        }, ...list]);
      },
    },
  }), [budgets, canAct, canTransfer, currentUser, mine, rows, setRows, targets, waiting.length, allocated, spent, committed, left, nearLimit, year]);

  return (
    <ProtoV2 label="Administration budget">
      <PageV2 config={config} rows={mine} error={error || undefined} />
    </ProtoV2>
  );
}
