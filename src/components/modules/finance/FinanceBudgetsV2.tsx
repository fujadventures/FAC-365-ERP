'use client';

import { useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import { ORG_DEPARTMENTS_FINANCE } from '@/data/finance';
import { useAdminDeptNames } from '@/hooks/useAdminDepts';
import { apiFetch } from '@/lib/api-client';
import { budgetCodec } from '@/lib/finance-datasets';
import type { FinanceBudget } from '@/types';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';

/*
 * Finance · Budgets — the approved design (03-Finance--budgets.html).
 *
 * Every row is a real budget row from `finance_budgets`: planned, spent,
 * committed and left. "Over budget" is computed from what is left, never from
 * the design's sample rows. A row the department has not planned yet shows 0.
 */

interface FinanceBudgetRow {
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
  createdBy?: string;
  /** Set on a plan a department is still writing or has sent. */
  items?: unknown[];
  attachmentName?: string;
  attachmentData?: string;
  comments?: { userName: string; date: string; text: string }[];
}

const money = (n: number) => 'AED ' + Math.round(n).toLocaleString('en-US').replace(/,/g, ',\u200B');
const stageOf = (r: FinanceBudgetRow) => {
  if (Number(r.remainingAmount) < 0) return 'Over budget';
  if (r.status === 'Rejected') return 'Draft';
  // A budget made by Finance goes straight to approval; a department's own plan stays a draft until it is sent.
  if (r.status === 'Draft' && !Array.isArray(r.items)) return 'Submitted';
  return r.status;
};
const STAGE_TONE: Record<string, Tone> = {
  Draft: 'nu', Submitted: 'at', Active: 'ok', 'Over budget': 'cr', Frozen: 'in', Closed: 'nu',
};

/** The same lines as the dashboards count: a draft or a rejected line is not money yet. */
const approved = (r: FinanceBudgetRow) => /^(active|approved)$/i.test(r.status);
const MAX_PLAN = 2 * 1024 * 1024;
async function answerOf(response: Response, fallback: string): Promise<{ error?: string; budget?: FinanceBudget; saved?: number }> {
  const body = await response.json().catch(() => ({})) as { error?: string; budget?: FinanceBudget; saved?: number };
  return response.ok ? body : { error: body.error || fallback };
}

/** `budgets` carry what is held for events; `onSaved` gives the page's own list a row the server accepted. */
export default function FinanceBudgetsV2({ budgets, onSaved }: { budgets?: FinanceBudget[]; onSaved?: (budget: FinanceBudget) => void }) {
  const { currentUser, deptBudgets, syncDeptBudgets } = useERP();
  const canAct = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance';
  const year = new Date().getFullYear();

  const rows = useMemo<FinanceBudgetRow[]>(
    () => (budgets || deptBudgets || []) as FinanceBudgetRow[],
    [budgets, deptBudgets],
  );
  const departments = useAdminDeptNames(ORG_DEPARTMENTS_FINANCE);
  const isManager = currentUser?.role === 'Super Admin' || (canAct && currentUser?.role === 'Manager');
  const mayDecide = (r: FinanceBudgetRow) => isManager && stageOf(r) === 'Submitted' && String(r.createdBy || '').toLowerCase() !== String(currentUser?.username || '').toLowerCase();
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
    ...(canAct ? { onCreate: () => {} } : {}),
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
      const thisYear = list.filter(r => Number(r.fiscalYear) === year && approved(r));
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
        { label: 'Committed', value: money(committed), note: 'LPOs and events', tone: 'at', icon: 'receipt' },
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
    chips: ['Kind', 'Owner'],
    panels: list => {
      const byDept = new Map<string, number>();
      for (const r of list.filter(x => Number(x.fiscalYear) === year && approved(x))) {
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
    actions: [
      { label: 'Approve', tone: 'primary', show: mayDecide, run: async r => {
        const answer = await answerOf(await apiFetch('/api/finance/budgets/approve', { method: 'POST', body: JSON.stringify({ id: r.id, action: 'approve' }) }), 'The budget could not be approved.');
        if (answer.error || !answer.budget) return { error: answer.error };
        onSaved?.(answer.budget);
        return { message: 'Budget approved' };
      } },
      { label: 'Reject', tone: 'danger', show: mayDecide,
        ask: { title: 'Reject this budget', submit: 'Reject', fields: [{ name: 'why', label: 'Why', kind: 'textarea', required: true, wide: true }] },
        run: async (r, values) => {
          const answer = await answerOf(await apiFetch('/api/finance/budgets/approve', { method: 'POST', body: JSON.stringify({ id: r.id, action: 'reject', comment: values?.why || '' }) }), 'The budget could not be rejected.');
          if (answer.error || !answer.budget) return { error: answer.error };
          onSaved?.(answer.budget);
          return { message: 'Budget rejected' };
        } },
    ],
    documents: r => (r.attachmentData ? [{ name: r.attachmentName || 'Plan document', meta: 'Uploaded with the budget', href: r.attachmentData }] : []),
    extraButtons: [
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
    form: {
      title: 'New budget',
      sections: [{
        legend: 'Budget',
        fields: [
          { name: 'name', label: 'Department', kind: 'select', options: departments, required: true },
          { name: 'year', label: 'Year', kind: 'number', required: true },
          { name: 'amount', label: 'Total (AED)', kind: 'money', required: true },
          { name: 'lines', label: 'Lines', kind: 'textarea', wide: true },
          { name: 'document', label: 'Plan document', kind: 'file', wide: true, maxMb: 2 },
        ],
      }],
      submit: 'Submit for approval',
      flowNote: 'another Finance manager approves it',
      onSubmit: async values => {
        const forYear = Number(values.year), amount = Number(values.amount);
        if (!Number.isInteger(forYear) || forYear < year - 1 || forYear > year + 5) return { error: `Year must be between ${year - 1} and ${year + 5}.` };
        if (!(amount > 0)) return { error: 'Total must be more than 0.' };
        const [file] = (() => { try { return JSON.parse(values.document || '[]') as { name: string; size: number; data: string }[]; } catch { return []; } })();
        if (file && file.size > MAX_PLAN) return { error: 'The plan document must be up to 2 MB.' };
        const budget: FinanceBudget = {
          id: `BUD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, department: values.name, fiscalYear: forYear, fiscalMonth: 0,
          totalAllocated: amount, usedAmount: 0, pendingAmount: 0, remainingAmount: amount, status: 'Draft', description: (values.lines || '').trim(),
          attachmentName: file?.name || '', attachmentData: file?.data || '',
          createdBy: currentUser?.username || '', createdAt: new Date().toISOString().slice(0, 10), approvedBy: '', approvedAt: '',
        };
        const answer = await answerOf(await apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table: 'finance_budgets', data: budgetCodec.toRow(budget) }) }), 'The budget could not be saved.');
        if (answer.error || !answer.saved) return { error: answer.error || 'The budget could not be saved.' };
        onSaved?.(budget);
        return { message: 'Submitted for approval' };
      },
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [rows, deptBudgets, departments, currentUser, onSaved, year]);

  return (
    <ProtoV2 label="Finance budgets">
      <PageV2 config={config} rows={rows} error={undefined} />
    </ProtoV2>
  );
}
