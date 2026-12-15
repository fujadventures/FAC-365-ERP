'use client';
/* Budget Management — 1:1 with design-mockups/prototype/03-Finance--budgets.html.
   Six status cards always render; a status the records do not carry shows 0 (a real zero),
   never a sample figure. */
import React, { useMemo, useState } from 'react';
import { BookOpen, Check, Clock, Layers, Lock, Wallet } from 'lucide-react';
import type { FinanceBudget } from '@/types';
import { byDepartment, filterBudgets, statusCounts, totals, usedPercent, BUDGET_STATUSES } from '@/lib/finance-budget';
import '@/components/modules/finance/finance-prototype.css';

const money = (value: number) => 'AED ' + Math.round(value).toLocaleString('en-GB');

const STATUS_TONE: Record<string, { bg: string; fg: string }> = {
  Draft: { bg: '#EFEDE6', fg: '#5E5555' },
  Submitted: { bg: 'rgba(167,86,35,.13)', fg: '#8a4518' },
  Active: { bg: 'rgba(74,74,51,.12)', fg: '#3c3c28' },
  Frozen: { bg: 'rgba(0,77,114,.10)', fg: '#004D72' },
  Closed: { bg: '#EFEDE6', fg: '#5E5555' },
  Rejected: { bg: 'rgba(142,42,31,.11)', fg: '#8E2A1F' },
};

type Props = {
  budgets: FinanceBudget[];
  year: number;
  canManage?: boolean;
  onCreate?: () => void;
  onOpenRow?: (department: string) => void;
};

export default function BudgetManagement({ budgets, year, canManage, onCreate, onOpenRow }: Props) {
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');

  const rows = useMemo(() => budgets.map(b => ({
    department: b.department,
    fiscalYear: (b as FinanceBudget & { fiscalYear?: number | string }).fiscalYear ?? year,
    totalAllocated: b.totalAllocated,
    pendingAmount: b.pendingAmount,
    usedAmount: b.usedAmount,
    remainingAmount: b.remainingAmount,
    status: (b as FinanceBudget & { status?: string }).status,
  })), [budgets, year]);

  const grouped = useMemo(() => byDepartment(rows), [rows]);
  const counts = useMemo(() => statusCounts(rows), [rows]);
  const sums = useMemo(() => totals(rows), [rows]);
  const visible = useMemo(() => filterBudgets(grouped, status, query), [grouped, status, query]);

  const cards = [
    { key: 'total', label: 'Total', value: counts.total, foot: 'Records on this page', icon: <Layers size={16} />, tone: 'in' },
    { key: 'Draft', label: 'Draft', value: counts.Draft, foot: 'In this list', icon: <BookOpen size={16} />, tone: 'ok' },
    { key: 'Submitted', label: 'Submitted', value: counts.Submitted, foot: 'Need action', icon: <Clock size={16} />, tone: 'at' },
    { key: 'Active', label: 'Active', value: counts.Active, foot: 'In this list', icon: <Check size={16} />, tone: 'ok' },
    { key: 'Frozen', label: 'Frozen', value: counts.Frozen, foot: 'In this list', icon: <Lock size={16} />, tone: 'in' },
    { key: 'Closed', label: 'Closed', value: counts.Closed, foot: 'In this list', icon: <Layers size={16} />, tone: 'ok' },
  ];

  return (
    <div className="fip">
      <section className="fip-head">
        <div className="fip-head-main">
          <span className="fip-head-icon" aria-hidden="true"><Wallet size={26} /></span>
          <div>
            <h1>Budgets</h1>
            <p>Finance · department budgets, transfers and history</p>
          </div>
        </div>
        <div className="fip-head-actions">
          <label className="fip-field"><small>Reporting period</small>
            <select value="month" disabled aria-label="Reporting period"><option value="month">This month</option></select>
          </label>
          <label className="fip-field"><small>Fiscal year</small>
            <select value={year} disabled aria-label="Fiscal year"><option>{year}</option></select>
          </label>
          {canManage && onCreate && (
            <button type="button" className="fip-btn fip-btn-p" onClick={onCreate}>+ Create Budget</button>
          )}
        </div>
      </section>

      <div className="fip-cards">
        {cards.map(card => (
          <article key={card.key} className="fip-card">
            <div className="fip-card-top">
              <span className={`fip-ic ${card.tone}`} aria-hidden="true">{card.icon}</span>
              <i className={`fip-dot ${card.tone}`} aria-hidden="true" />
            </div>
            <div className="fip-label">{card.label}</div>
            <div className="fip-value">{card.value}</div>
            <div className="fip-foot">{card.foot}</div>
          </article>
        ))}
      </div>

      <section className="fip-pane">
        <div className="fip-pane-head">
          <div><h3>Budgets</h3><p>Click a record to open it</p></div>
        </div>

        {/* status chips */}
        <div role="tablist" aria-label="Filter budgets by status" style={{ display: 'flex', gap: 18, flexWrap: 'wrap', borderBottom: '1px solid var(--fip-line)', marginBottom: 12 }}>
          {[{ key: '', label: 'All', count: counts.total }, ...BUDGET_STATUSES.map(s => ({ key: s, label: s, count: counts[s] }))].map(chip => {
            const active = status === chip.key;
            return (
              <button key={chip.label} type="button" role="tab" aria-selected={active}
                onClick={() => setStatus(chip.key)}
                style={{
                  border: 0, background: 'none', cursor: 'pointer', padding: '6px 0 10px', fontSize: 13,
                  fontWeight: active ? 700 : 500, color: active ? 'var(--fip-ocean)' : 'var(--fip-mute)',
                  borderBottom: active ? '2px solid var(--fip-ocean)' : '2px solid transparent',
                }}>
                {chip.label}
                <span style={{ marginLeft: 6, padding: '1px 7px', borderRadius: 999, background: '#EFEDE6', color: '#4d4747', fontSize: 12, fontWeight: 600 }}>{chip.count}</span>
              </button>
            );
          })}
        </div>

        {/* filter row */}
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
          <label className="fip-search" style={{ marginLeft: 0, width: 230 }}>
            <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search…" aria-label="Search budgets" />
          </label>
          <select className="fip-field" value={status} onChange={e => setStatus(e.target.value)} aria-label="Status"
            style={{ height: 36, borderRadius: 10, border: '1px solid var(--fip-line)', padding: '0 10px', fontSize: 13 }}>
            <option value="">All statuses</option>
            {BUDGET_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <select className="fip-field" aria-label="Owner" disabled
            style={{ height: 36, borderRadius: 10, border: '1px solid var(--fip-line)', padding: '0 10px', fontSize: 13 }}>
            <option>Owner</option>
          </select>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="fip-btn" disabled title="No extra filters on this register">Filters</button>
            <button type="button" className="fip-btn" onClick={() => window.print()}>Export</button>
            <a className="fip-btn" href="/finance/budget" title="Transfers are asked for and approved on the Budgets page">Budget transfers</a>
            {canManage && onCreate && <button type="button" className="fip-btn fip-btn-p" onClick={onCreate}>+ Create Budget</button>}
          </div>
        </div>

        {visible.length === 0 ? (
          <p className="fip-empty">{rows.length ? 'No records match — change the search or the filters.' : `No budgets for ${year}.`}</p>
        ) : (
          <table className="fip-table">
            <caption className="fip-sr">Department budgets</caption>
            <thead>
              <tr><th scope="col">Department</th><th scope="col">Fiscal year</th><th scope="col" className="r">Allocated</th>
                <th scope="col" className="r">Committed</th><th scope="col" className="r">Used</th><th scope="col">Used %</th><th scope="col">Status</th><th scope="col"><span className="fip-sr">Open</span></th></tr>
            </thead>
            <tbody>
              {visible.map(row => {
                const pct = usedPercent(row);
                const tone = STATUS_TONE[row.status || ''] ?? STATUS_TONE.Draft;
                return (
                  <tr key={row.department} onClick={() => onOpenRow?.(row.department)}
                    style={{ cursor: onOpenRow ? 'pointer' : undefined }}>
                    <td>{row.department}</td>
                    <td>{row.fiscalYear}</td>
                    <td className="r">{money(row.totalAllocated)}</td>
                    <td className="r">{money(row.pendingAmount || 0)}</td>
                    <td className="r">{money(row.usedAmount)}</td>
                    <td>
                      <span className="fip-bar" style={{ display: 'inline-block', width: 90, marginBottom: 0, verticalAlign: 'middle' }}>
                        <i style={{ width: pct + '%' }} />
                      </span>
                      <span style={{ marginLeft: 8 }}>{pct}%</span>
                    </td>
                    <td>
                      <span style={{ display: 'inline-block', padding: '3px 10px', borderRadius: 999, background: tone.bg, color: tone.fg, fontSize: 12, fontWeight: 600 }}>
                        {row.status || '—'}
                      </span>
                    </td>
                    <td aria-hidden="true" style={{ textAlign: 'right' }}>
                      <span style={{ color: '#8a8580', fontSize: 18, lineHeight: 1 }}>›</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr><th scope="row">Total</th><td /><td className="r">{money(sums.allocated)}</td>
                <td className="r">{money(sums.committed)}</td><td className="r">{money(sums.used)}</td><td /><td /><td /></tr>
            </tfoot>
          </table>
        )}
      </section>
    </div>
  );
}
