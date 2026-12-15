'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { FormField, PageConfig, RowAction, Tone } from '@/components/proto-v2/types';
import { apiJson } from '@/lib/api-client';
import type { BudgetHistoryEntry, FinanceBudget } from '@/types';

/*
 * Finance · Budgets — the approved design (03-Finance--budgets.html).
 *
 * Every row is a real budget row from `finance_budgets`: planned, spent,
 * committed and left. "Over budget" is computed from what is left, never from
 * the design's sample rows. A row the department has not planned yet shows 0.
 */

export interface FinanceBudgetRow {
  id: string;
  department: string;
  fiscalYear: number;
  totalAllocated: number;
  usedAmount: number;
  pendingAmount: number;
  remainingAmount: number;
  status: 'Draft' | 'Active' | 'Frozen' | 'Closed' | 'Rejected';
  description: string;
  approvedBy: string;
  comments?: { userName: string; date: string; text: string }[];
}

const money = (n: number) => 'AED ' + Math.round(n).toLocaleString('en-US');
const stageOf = (r: FinanceBudgetRow) => {
  if (Number(r.remainingAmount) < 0) return 'Over budget';
  if (r.status === 'Rejected') return 'Draft';
  return r.status;
};
/**
 * The Budgets workflow lives in the Finance module (create/edit form, the
 * server approval call, the return-for-revision dialog, delete and print).
 * Finance passes it in so this page keeps every action the old page had.
 */
export interface FinanceBudgetsActions {
  budgets?: FinanceBudgetRow[];
  history?: BudgetHistoryEntry[];
  canManage?: boolean;
  canApprove?: boolean;
  onCreate?: () => void;
  onEdit?: (row: FinanceBudgetRow) => void;
  onApprove?: (row: FinanceBudgetRow) => void;
  onReturn?: (row: FinanceBudgetRow) => void;
  onDelete?: (row: FinanceBudgetRow) => void;
  onPrint?: () => void;
  /** Budgets the server changed (an approved transfer); the parent keeps its list in step. */
  onBudgetsChanged?: (budgets: FinanceBudget[]) => void;
}

interface Transfer {
  id: string; transferNo: string; fromBudgetId: string; toBudgetId: string; fromDept: string; toDept: string;
  fiscalYear: number; amount: number; reason: string; status: string;
  requestedBy: string; requestedAt: string; decidedBy: string; decidedAt: string; decisionNote: string;
}

const STAGE_TONE: Record<string, Tone> = {
  Draft: 'nu', Submitted: 'at', Active: 'ok', 'Over budget': 'cr', Frozen: 'in', Closed: 'nu',
};

export default function FinanceBudgetsV2(props: FinanceBudgetsActions = {}) {
  const { currentUser, deptBudgets, syncDeptBudgets } = useERP();
  const year = new Date().getFullYear();
  const { budgets, history, canManage, canApprove, onCreate, onEdit, onApprove, onReturn, onDelete, onPrint, onBudgetsChanged } = props;
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const loadTransfers = useCallback(async () => {
    try { setTransfers(await apiJson<Transfer[]>('/api/finance/budgets/transfers')); } catch { setTransfers([]); }
  }, []);
  useEffect(() => { void loadTransfers(); }, [loadTransfers]);

  const rows = useMemo<FinanceBudgetRow[]>(
    () => {
      const shared = (deptBudgets || []) as FinanceBudgetRow[];
      if (!budgets) return shared;
      // Comments typed on this page are kept on the shared copy, so show them here too.
      return budgets.map(b => ({ ...b, comments: shared.find(d => d.id === b.id)?.comments ?? b.comments }));
    },
    [budgets, deptBudgets],
  );
  /* Same rules as the old page: a Finance manager approves or returns a Draft;
     Finance admins edit and delete. */
  const actions = useMemo<RowAction<FinanceBudgetRow>[]>(() => {
    const list: RowAction<FinanceBudgetRow>[] = [];
    if (canApprove && onApprove) list.push({ label: 'Approve', tone: 'primary', show: r => r.status === 'Draft', run: onApprove });
    if (canApprove && onReturn) list.push({ label: 'Return', tone: 'secondary', show: r => r.status === 'Draft', run: onReturn });
    if (canManage && onDelete) list.push({ label: 'Delete', tone: 'danger', run: r => { if (confirm('Delete this budget?')) onDelete(r); } });
    /* Budget transfers (ENT-02): mirrors /api/finance/budgets/transfers. Finance, or the
       manager of the budget giving the money, asks; a different Finance manager decides. */
    const role = String(currentUser?.role || '').toLowerCase();
    const financeManager = ['super admin', 'admin'].includes(role) || (role === 'manager' && currentUser?.dept === 'Finance');
    const financeStaff = financeManager || currentUser?.dept === 'Finance' || currentUser?.dept === 'Accounting';
    const pendingOn = (r: FinanceBudgetRow) => transfers.filter(t => t.status === 'Pending' && (t.fromBudgetId === r.id || t.toBudgetId === r.id));
    const decidable = (r: FinanceBudgetRow) => pendingOn(r).filter(t => t.requestedBy !== currentUser?.username);
    const label = (t: Transfer) => `${t.transferNo} · ${money(t.amount)} from ${t.fromDept} to ${t.toDept}`;
    const pick = (list: Transfer[], value: string) => {
      const t = list.find(x => label(x) === value);
      if (!t) throw new Error('Choose the transfer.');
      return t;
    };
    const decide = async (id: string, action: string, note = '') => {
      const res = await apiJson<{ budgets: FinanceBudget[] }>('/api/finance/budgets/transfers', { method: 'POST', body: JSON.stringify({ id, action, note }) });
      if (res.budgets?.length) onBudgetsChanged?.(res.budgets);
      await loadTransfers();
    };
    list.push({
      label: 'Move money', tone: 'secondary',
      show: r => r.status === 'Active' && (financeStaff || (role === 'manager' && currentUser?.dept === r.department)),
      title: 'Move money to another budget',
      intro: 'A Finance manager who did not ask for it approves the transfer before any money moves.',
      fields: r => transferFields(rows, r),
      submit: 'Ask for approval',
      run: async (r, v) => {
        const to = rows.find(x => budgetLabel(x) === v.to);
        if (!to) throw new Error('Choose the budget that receives the money.');
        await apiJson('/api/finance/budgets/transfers', { method: 'POST', body: JSON.stringify({ action: 'request', fromBudgetId: r.id, toBudgetId: to.id, amount: Number(v.amount), reason: v.reason || '' }) });
        await loadTransfers();
        return 'Transfer sent for Finance approval';
      },
    });
    list.push({
      label: 'Approve transfer', tone: 'primary',
      show: r => financeManager && decidable(r).length > 0,
      title: 'Approve a budget transfer',
      intro: 'Approving moves the money now: the giving budget goes down and the receiving budget goes up by the same amount.',
      fields: r => [{ name: 'transfer', label: 'Transfer', kind: 'select', required: true, wide: true, options: decidable(r).map(label), value: decidable(r)[0] ? label(decidable(r)[0]) : '' }],
      submit: 'Approve and move',
      run: async (r, v) => { await decide(pick(decidable(r), v.transfer).id, 'approve'); return 'Transfer approved and the money moved'; },
    });
    list.push({
      label: 'Reject transfer', tone: 'danger',
      show: r => financeManager && decidable(r).length > 0,
      title: 'Reject a budget transfer',
      fields: r => [
        { name: 'transfer', label: 'Transfer', kind: 'select', required: true, wide: true, options: decidable(r).map(label), value: decidable(r)[0] ? label(decidable(r)[0]) : '' },
        { name: 'note', label: 'Reason', kind: 'textarea', required: true, wide: true },
      ],
      submit: 'Reject transfer',
      run: async (r, v) => { await decide(pick(decidable(r), v.transfer).id, 'reject', v.note || ''); return 'Transfer rejected'; },
    });
    list.push({
      label: 'Withdraw transfer', tone: 'secondary',
      show: r => pendingOn(r).some(t => t.requestedBy === currentUser?.username),
      title: 'Withdraw your transfer request',
      fields: r => {
        const mine = pendingOn(r).filter(t => t.requestedBy === currentUser?.username);
        return [{ name: 'transfer', label: 'Transfer', kind: 'select', required: true, wide: true, options: mine.map(label), value: mine[0] ? label(mine[0]) : '' }];
      },
      submit: 'Withdraw',
      run: async (r, v) => { await decide(pick(pendingOn(r).filter(t => t.requestedBy === currentUser?.username), v.transfer).id, 'cancel'); return 'Transfer withdrawn'; },
    });
    return list;
  }, [canApprove, canManage, onApprove, onReturn, onDelete, currentUser?.role, currentUser?.dept, currentUser?.username, transfers, rows, onBudgetsChanged, loadTransfers]);
  const config = useMemo<PageConfig<FinanceBudgetRow>>(() => ({
    title: 'Budgets',
    purpose: 'Finance · every department and project budget: planned, spent, committed and left',
    crumb: 'Budgets',
    home: { label: 'Finance', href: '/finance' },
    icon: 'wallet',
    idOf: r => r.id,
    detailTitle: r => r.description || `${r.department} ${r.fiscalYear}`,
    statusOf: r => r.status,
    stageOf,
    statusTone: STAGE_TONE,
    searchText: r => [r.id, r.department, r.description, r.status].join(' '),
    emptyText: 'No budgets yet',
    listTitle: 'Budgets',
    listSub: 'Click a row to open it',
    createLabel: 'New budget',
    onCreate: canManage && onCreate ? onCreate : undefined,
    onEdit: canManage && onEdit ? onEdit : undefined,
    columns: [
      { key: 'id', label: 'Ref', kind: 'ref' },
      { key: 'budget', label: 'Budget', value: r => r.description || `${r.department} ${r.fiscalYear}` },
      { key: 'kind', label: 'Kind', value: () => 'Department' },
      { key: 'owner', label: 'Owner', kind: 'person', value: r => r.approvedBy || '—' },
      { key: 'amount', label: 'Amount', kind: 'money', value: r => money(Number(r.totalAllocated) || 0) },
      {
        key: 'used', label: 'Used', kind: 'progress',
        value: r => `${Number(r.totalAllocated) ? Math.round(((Number(r.usedAmount) || 0) + (Number(r.pendingAmount) || 0)) / Number(r.totalAllocated) * 100) : 0}%`,
      },
      {
        key: 'left', label: 'Left',
        value: r => {
          const left = Number(r.remainingAmount) || 0;
          return left < 0 ? `${money(-left)} over` : money(left);
        },
      },
      { key: 'status', label: 'Status', kind: 'status', value: stageOf, tone: r => STAGE_TONE[stageOf(r)] ?? 'nu' },
    ],
    kpis: list => {
      const thisYear = list.filter(r => Number(r.fiscalYear) === year);
      const nextYear = list.filter(r => Number(r.fiscalYear) === year + 1);
      const allocated = thisYear.reduce((s, r) => s + (Number(r.totalAllocated) || 0), 0);
      const spent = thisYear.reduce((s, r) => s + (Number(r.usedAmount) || 0), 0);
      const committed = thisYear.reduce((s, r) => s + (Number(r.pendingAmount) || 0), 0);
      const over = thisYear.filter(r => Number(r.remainingAmount) < 0);
      const near = thisYear.filter(r => {
        const total = Number(r.totalAllocated) || 0;
        const used = (Number(r.usedAmount) || 0) + (Number(r.pendingAmount) || 0);
        return total > 0 && used / total >= 0.9 && Number(r.remainingAmount) >= 0;
      });
      return [
        { label: `Budget ${year}`, value: money(allocated), note: `${thisYear.length} budgets`, tone: 'ok', icon: 'wallet' },
        { label: 'Spent', value: money(spent), note: `${allocated ? Math.round((spent / allocated) * 100) : 0}%`, tone: 'ok', icon: 'coins' },
        { label: 'Committed', value: money(committed), note: 'Open LPOs', tone: 'at', icon: 'receipt' },
        { label: 'Over budget', value: String(over.length), note: over[0]?.department || 'None', tone: 'cr', icon: 'alert' },
        {
          label: 'Near the limit', value: String(near.length),
          note: near[0] ? `${near[0].department} · ${Math.round(((Number(near[0].usedAmount) || 0) + (Number(near[0].pendingAmount) || 0)) / (Number(near[0].totalAllocated) || 1) * 100)}%` : 'Nothing at 90%',
          tone: 'at', icon: 'clock',
        },
        { label: `${year + 1} budgets in`, value: `${nextYear.length} of ${list.length}`, note: 'Next fiscal year', tone: 'at', icon: 'cal' },
      ];
    },
    tabs: ['Active', 'Over budget', 'Submitted', 'Draft']
      .map(label => ({ label, match: (r: FinanceBudgetRow) => stageOf(r) === label })),
    chips: ['Kind', 'Owner', { label: 'Year', of: (r: FinanceBudgetRow) => String(r.fiscalYear || '') }],
    panels: list => {
      const byDept = new Map<string, number>();
      for (const r of list.filter(x => Number(x.fiscalYear) === year)) {
        const total = Number(r.totalAllocated) || 0;
        const used = (Number(r.usedAmount) || 0) + (Number(r.pendingAmount) || 0);
        const pct = total ? Math.round((used / total) * 100) : 0;
        byDept.set(r.department || 'Unassigned', Math.max(byDept.get(r.department || 'Unassigned') || 0, pct));
      }
      const items = [...byDept.entries()]
        .map(([label, value]) => ({ label, value, tone: (value >= 100 ? 'cr' : value >= 90 ? 'at' : 'ok') as Tone }))
        .sort((a, b) => b.value - a.value);
      return <BarsPanel title={`Used so far · ${year}`} sub="% of each budget, spent and committed" icon="chart" items={items} />;
    },
    flow: ['Draft', 'Submitted', 'GM approval', 'Active'],
    actions,
    history: r => [
      ...(history || []).filter(h => h.budgetId === r.id).map(h => ({
        title: `${h.action} · ${money(Number(h.amount) || 0)}`,
        meta: [h.date, h.description, h.approvedBy].filter(Boolean).join(' · '),
      })),
      ...transfers.filter(t => t.fromBudgetId === r.id || t.toBudgetId === r.id).map(t => ({
        title: `Transfer ${t.fromBudgetId === r.id ? 'out' : 'in'} · ${money(t.amount)} · ${t.status}`,
        meta: [t.requestedAt.slice(0, 10), `${t.fromDept} to ${t.toDept}`, t.reason, `asked by ${t.requestedBy}`, t.decidedBy ? `${t.status.toLowerCase()} by ${t.decidedBy}` : '', t.decisionNote].filter(Boolean).join(' · '),
      })),
    ],
    rowNotes: r => transfers.filter(t => t.status === 'Pending' && (t.fromBudgetId === r.id || t.toBudgetId === r.id))
      .map(t => ({ text: `Transfer ${t.transferNo} of ${money(t.amount)} ${t.fromBudgetId === r.id ? 'to ' + t.toDept : 'from ' + t.fromDept} is waiting for a Finance manager.`, tone: 'at' as Tone })),
    extraButtons: [
      ...(onPrint ? [{ label: 'Print', icon: 'download' as const, run: () => onPrint() }] : []),
    ],
    toolActions: [{
      label: 'Budget transfer', icon: 'refresh',
      show: rows.some(r => r.status === 'Active'),
      title: 'Move money between budgets',
      intro: 'A Finance manager who did not ask for it approves the transfer before any money moves.',
      fields: () => transferFields(rows, null),
      submit: 'Ask for approval',
      run: async v => {
        const from = rows.find(x => budgetLabel(x) === v.from), to = rows.find(x => budgetLabel(x) === v.to);
        if (!from || !to) throw new Error('Choose both budgets.');
        await apiJson('/api/finance/budgets/transfers', { method: 'POST', body: JSON.stringify({ action: 'request', fromBudgetId: from.id, toBudgetId: to.id, amount: Number(v.amount), reason: v.reason || '' }) });
        await loadTransfers();
        return 'Transfer sent for Finance approval';
      },
    }],
    comments: r => (r.comments || []).map(c => ({ who: c.userName, when: c.date, text: c.text })),
    onComment: (r, text) => {
      const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
      syncDeptBudgets((deptBudgets || []).map(b => b.id === r.id
        ? ({ ...b, comments: [...((b as FinanceBudgetRow).comments || []), { userName: currentUser?.name || '', date: stamp, text }] } as typeof b)
        : b));
    },
    more: r => [      ['Department', r.department || '—'],
      ['Fiscal year', String(r.fiscalYear)],
      ['Description', r.description || '—'],
      ['Approved by', r.approvedBy || '—'],
      ['Status', r.status],
      ['Allocated', money(Number(r.totalAllocated) || 0)],
      ['Spent', money(Number(r.usedAmount) || 0)],
      ['Committed', money(Number(r.pendingAmount) || 0)],
      ['Left', money(Number(r.remainingAmount) || 0)],
    ],
    /* The design's own form is only used when no real form is wired in. */
    form: onCreate ? undefined : {
      title: 'New budget',
      sections: [{
        legend: 'Budget',
        fields: [
          { name: 'name', label: 'Department or project', kind: 'text', required: true },
          { name: 'year', label: 'Year', kind: 'number', required: true },
          { name: 'amount', label: 'Total (AED)', kind: 'money', required: true },
          { name: 'lines', label: 'Lines', kind: 'textarea', wide: true },
          { name: 'document', label: 'Plan document', kind: 'file', wide: true },
        ],
      }],
      submit: 'Submit for approval',
      onSubmit: () => {},
    },
  }), [deptBudgets, year, actions, history, canManage, onCreate, onEdit, onPrint, transfers, rows, loadTransfers]);

  return (
    <ProtoV2 label="Finance budgets">
      <PageV2 config={config} rows={rows} error={undefined} />
    </ProtoV2>
  );
}

const budgetLabel = (r: FinanceBudgetRow) => `${r.description || r.department} · ${r.fiscalYear} · ${r.id.slice(-6)}`;

/** The giving and receiving budgets: Active rows of the same year. */
function transferFields(rows: FinanceBudgetRow[], from: FinanceBudgetRow | null): FormField[] {
  const active = rows.filter(r => r.status === 'Active');
  const targets = active.filter(r => !from || (r.id !== from.id && Number(r.fiscalYear) === Number(from.fiscalYear)));
  return [
    ...(from ? [] : [{ name: 'from', label: 'From budget', kind: 'select' as const, required: true, wide: true, options: active.map(budgetLabel) }]),
    { name: 'to', label: 'To budget', kind: 'select', required: true, wide: true, options: targets.map(budgetLabel), hint: targets.length ? undefined : 'There is no other Active budget for this year.' },
    { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true, hint: from ? `Free to move: ${money(Number(from.remainingAmount) || 0)}` : undefined },
    { name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true },
  ];
}
