'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { apiFetch } from '@/lib/api-client';
import { canonicalBudgetDept } from '@/lib/budget-plan';
import EnterpriseBudgetModule from '@/components/modules/EnterpriseBudgetModule';

/*
 * A department's "My Budget" in the shared budget-lines design
 * (08-IT--my-budget.html, also used by Exploration and Services).
 * Each row is one budget the department holds in finance_budgets for the
 * current fiscal year: approved amount, spent and committed come from Finance.
 * A plan Finance has not approved yet is listed as Planned and counts for
 * nothing. Budget transfers have no backend yet, so that button says so.
 */

interface Line {
  id: string;
  name: string;
  category: string;
  approved: number;
  committed: number;
  spent: number;
  owner: string;
  approval: string;
  year: number;
  raw: Record<string, unknown>;
}

const TONE: Record<string, Tone> = { 'On track': 'ok', 'Near limit': 'at', 'Over budget': 'cr', Planned: 'nu', Rejected: 'nu' };
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const blob = (v: unknown): Record<string, unknown> => { if (typeof v !== 'string') return {}; try { const o = JSON.parse(v); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };
const aed = (n: number) => 'AED ' + Math.round(n).toLocaleString('en-AE');
const short = (n: number) => (Math.abs(n) >= 1_000_000 ? `AED ${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M` : Math.abs(n) >= 1000 ? `AED ${Math.round(n / 1000)}K` : aed(n));
const usedPct = (l: Line) => (l.approved > 0 ? Math.round(((l.spent + l.committed) / l.approved) * 100) : 0);
const stageOf = (l: Line) => {
  if (l.approval === 'Rejected') return 'Rejected';
  if (l.approval !== 'Active') return 'Planned';
  const u = usedPct(l);
  return u > 100 ? 'Over budget' : u >= 90 ? 'Near limit' : 'On track';
};

function toLine(r: Record<string, unknown>): Line {
  const d = blob(r.data);
  const status = String(r.status || d.status || 'Draft');
  return {
    id: String(r.id),
    name: String(d.title || d.description || r.notes || `${r.dept || ''} ${r.fiscalYear || ''}`).trim() || String(r.id),
    category: String(d.type || r.category || '—'),
    approved: num(r.allocated ?? d.totalAllocated),
    committed: num(d.pendingAmount),
    spent: num(r.spent ?? d.usedAmount),
    owner: String(d.employeeName || d.createdBy || d.approvedBy || '—') || '—',
    approval: status === 'Approved' ? 'Active' : status,
    year: num(r.fiscalYear ?? d.fiscalYear ?? d.year),
    raw: r,
  };
}

export default function DeptBudgetV2({ department, aliases = [], home }: {
  /** Department name as Finance files it, e.g. "IT". */
  department: string;
  /** Other names the same department appears under. */
  aliases?: string[];
  home: { label: string; href: string };
}) {
  const [rows, setRows] = useState<Line[]>([]);
  const [history, setHistory] = useState<Record<string, unknown>[]>([]);
  const [error, setError] = useState('');
  const [showPlan, setShowPlan] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const year = new Date().getFullYear();
  const names = useMemo(() => new Set([department, ...aliases].map(n => canonicalBudgetDept(n).toLowerCase())), [department, aliases]);
  const ours = useCallback((r: Record<string, unknown>) => names.has(canonicalBudgetDept(r.dept ?? r.department ?? blob(r.data).department).toLowerCase()), [names]);

  const load = useCallback(() => {
    apiFetch('/api/data?table=finance_budgets')
      .then(async r => { if (!r.ok) { setError('Could not load the budget.'); return []; } return r.json(); })
      .then((d: unknown) => {
        if (!Array.isArray(d)) return;
        setRows((d as Record<string, unknown>[]).filter(r => !r.isDeleted && ours(r)).map(toLine).filter(l => l.year === year));
        setError('');
      })
      .catch(() => setError('Could not reach the server.'));
    apiFetch('/api/data?table=finance_budget_history')
      .then(r => (r.ok ? r.json() : []))
      .then((d: unknown) => setHistory(Array.isArray(d) ? (d as Record<string, unknown>[]).filter(ours) : []))
      .catch(() => setHistory([]));
  }, [ours, year]);
  useEffect(() => { load(); }, [load]);

  const config = useMemo<PageConfig<Line>>(() => ({
    title: 'My Budget',
    purpose: `${home.label} · approved budget, commitments and spend for ${year}`,
    titleFirst: true,
    crumb: 'My Budget',
    home,
    icon: 'wallet',
    idOf: l => l.id,
    detailTitle: l => l.name,
    statusOf: stageOf,
    statusTone: TONE,
    searchText: l => [l.name, l.category, l.owner].join(' '),
    listTitle: 'My Budget',
    listSub: 'Click a record to open it',
    emptyText: `No ${year} budget from Finance yet`,
    columns: [
      { key: 'name', label: 'Budget line' },
      { key: 'category', label: 'Category', value: l => l.category },
      { key: 'approved', label: 'Approved', kind: 'money', value: l => (l.approval === 'Active' ? aed(l.approved) : '—') },
      { key: 'committed', label: 'Committed', kind: 'money', value: l => aed(l.committed) },
      { key: 'spent', label: 'Spent', kind: 'money', value: l => aed(l.spent) },
      { key: 'used', label: 'Used', value: l => (l.approval === 'Active' ? `${usedPct(l)}%` : '—') },
      { key: 'status', label: 'Status', kind: 'status', value: stageOf },
    ],
    kpis: list => {
      const live = list.filter(l => l.approval === 'Active');
      const approved = live.reduce((s, l) => s + l.approved, 0);
      const committed = live.reduce((s, l) => s + l.committed, 0);
      const spent = live.reduce((s, l) => s + l.spent, 0);
      const over = live.filter(l => stageOf(l) === 'Over budget');
      const planned = list.filter(l => stageOf(l) === 'Planned');
      return [
        { label: 'Approved', value: live.length ? short(approved) : '—', note: live.length ? `Fiscal year ${year}` : planned.length ? `${planned.length} plan${planned.length === 1 ? '' : 's'} with Finance` : 'No budget from Finance yet', tone: 'ok', icon: 'wallet' },
        { label: 'Committed', value: short(committed), note: 'Ordered, not paid', tone: 'at', icon: 'receipt' },
        { label: 'Spent', value: short(spent), note: approved ? `${Math.round((spent / approved) * 100)}% of approved` : 'Nothing approved yet', tone: 'ok', icon: 'coins' },
        { label: 'Available', value: live.length ? short(approved - committed - spent) : '—', note: 'After commitments', tone: approved - committed - spent < 0 ? 'cr' : 'ok', icon: 'check' },
        { label: 'Transfers pending', value: '—', note: 'Transfers are not connected in Finance yet', tone: 'nu', icon: 'refresh' },
        { label: 'Lines over budget', value: String(over.length), note: over.length ? 'Needs a transfer' : 'None over', tone: over.length ? 'cr' : 'ok', icon: 'alert', tab: 'Over budget' },
      ];
    },
    tabs: ['On track', 'Near limit', 'Over budget'].map(s => ({ label: s, match: (l: Line) => stageOf(l) === s })),
    filters: [
      { key: 'status', label: 'Status', value: stageOf },
      { key: 'owner', label: 'Owner', value: l => l.owner },
    ],
    extraButtons: [
      { label: 'Budget history', icon: 'history', run: () => setShowHistory(true) },
      { label: 'Budget plan', icon: 'list', run: () => setShowPlan(true) },
      { label: 'Request budget transfer', icon: 'refresh', disabledReason: 'A transfer needs two budget rows and a second approver. Finance has not connected transfers yet.' },
    ],
    actions: [],
    canEdit: () => false,
    canDelete: () => 'Budgets are managed by Finance.',
    history: l => history.filter(h => h.budgetId === l.id).map(h => {
      const d = { ...h, ...blob(h.data) };
      return { title: `${String(d.action || 'Change')} · ${aed(num(d.amount))}`, meta: `${String(d.date || '').slice(0, 10)} · ${String(d.description || '')}` };
    }),
    more: l => [
      ['Approval', l.approval === 'Active' ? 'Approved by Finance' : l.approval],
      ['Approved', aed(l.approved)], ['Committed', aed(l.committed)], ['Spent', aed(l.spent)],
      ['Available', aed(l.approved - l.committed - l.spent)], ['Owner', l.owner], ['Fiscal year', String(l.year)],
    ],
  }), [home, year, history]);

  const close = () => { setShowPlan(false); setShowHistory(false); load(); };
  const ourHistory = history.map(h => ({ ...h, ...blob(h.data) })).sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 100);

  return (
    <>
      <ProtoV2 label={`${home.label} budget`}>
        <PageV2 config={config} rows={rows} error={error || undefined} />
      </ProtoV2>
      {showPlan || showHistory ? createPortal(
        <div className="modal-overlay" onClick={close}>
          <div className="modal" style={{ maxWidth: showPlan ? 1100 : 760, padding: 16, maxHeight: '86vh', overflow: 'auto' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <strong>{showPlan ? 'Budget plan' : 'Budget history'}</strong>
              <button type="button" className="btn-sm" onClick={close}>Close</button>
            </div>
            {showPlan ? <EnterpriseBudgetModule noHeader department={department} /> : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead><tr>{['Date', 'Action', 'Amount', 'Details'].map(h => <th key={h} style={{ textAlign: 'left', padding: 6 }}>{h}</th>)}</tr></thead>
                <tbody>
                  {ourHistory.length ? ourHistory.map(h => (
                    <tr key={String(h.id)} style={{ borderTop: '1px solid var(--fac-line)' }}>
                      <td style={{ padding: 6 }}>{String(h.date || '').slice(0, 10)}</td>
                      <td style={{ padding: 6 }}>{String(h.action || '—')}</td>
                      <td style={{ padding: 6 }}>{aed(num(h.amount))}</td>
                      <td style={{ padding: 6 }}>{String(h.description || '—')}</td>
                    </tr>
                  )) : <tr><td colSpan={4} style={{ padding: 10, color: 'var(--text-sub)' }}>No budget history yet.</td></tr>}
                </tbody>
              </table>
            )}
          </div>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
