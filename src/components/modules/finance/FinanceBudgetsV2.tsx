'use client';

import { useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { PageConfig, RowAction, Tone } from '@/components/proto-v2/types';
import type { BudgetHistoryEntry } from '@/types';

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
}

const STAGE_TONE: Record<string, Tone> = {
  Draft: 'nu', Submitted: 'at', Active: 'ok', 'Over budget': 'cr', Frozen: 'in', Closed: 'nu',
};

export default function FinanceBudgetsV2(props: FinanceBudgetsActions = {}) {
  const { currentUser, deptBudgets, syncDeptBudgets } = useERP();
  const year = new Date().getFullYear();
  const { budgets, history, canManage, canApprove, onCreate, onEdit, onApprove, onReturn, onDelete, onPrint } = props;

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
    return list;
  }, [canApprove, canManage, onApprove, onReturn, onDelete]);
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
    history: history ? r => history
      .filter(h => h.budgetId === r.id)
      .map(h => ({
        title: `${h.action} · ${money(Number(h.amount) || 0)}`,
        meta: [h.date, h.description, h.approvedBy].filter(Boolean).join(' · '),
      })) : undefined,
    extraButtons: [
      ...(onPrint ? [{ label: 'Print', icon: 'download' as const, run: () => onPrint() }] : []),
      { label: 'Budget transfer', icon: 'refresh', disabledReason: 'A transfer needs two budget rows and a second approver. Not connected on this page yet.' },
    ],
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
  }), [deptBudgets, year, actions, history, canManage, onCreate, onEdit, onPrint]);

  return (
    <ProtoV2 label="Finance budgets">
      <PageV2 config={config} rows={rows} error={undefined} />
    </ProtoV2>
  );
}
