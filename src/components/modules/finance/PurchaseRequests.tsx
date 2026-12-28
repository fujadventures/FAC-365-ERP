'use client';
/* Purchase Requests — 1:1 with design-mockups/prototype/03-Finance--purchase-requests.html.
   Six status cards always render; a status no record carries shows 0. */
import React, { useMemo, useState } from 'react';
import { Check, Clock, FileText, Layers, Package, Wallet } from 'lucide-react';
import '@/components/modules/finance/finance-prototype.css';

const money = (value: number) => 'AED ' + Math.round(value).toLocaleString('en-GB');

const STATUSES = ['Draft', 'Pending Manager Approval', 'Approved', 'Ordered', 'Received', 'Rejected'] as const;

const TONE: Record<string, { bg: string; fg: string }> = {
  Draft: { bg: '#EEEDE6', fg: '#5A5750' },
  'Pending Manager Approval': { bg: 'rgba(168,86,34,.13)', fg: '#8a4519' },
  Approved: { bg: 'rgba(75,71,26,.12)', fg: '#3c3625' },
  Ordered: { bg: 'rgba(0,81,114,.10)', fg: '#005172' },
  Received: { bg: 'rgba(0,81,114,.10)', fg: '#005172' },
  Rejected: { bg: 'rgba(142,42,34,.11)', fg: '#8E2A22' },
};

export type PurchaseRow = {
  id?: string;
  item?: string;
  itemName?: string;
  name?: string;
  reference?: string;
  facRef?: string;
  department: string;
  requestedBy?: string;
  requestedByName?: string;
  quantity?: number;
  amount?: number;
  estimatedCost?: number;
  priority?: string;
  status?: string;
};

type Props = {
  rows: PurchaseRow[];
  year: number;
  canCreate?: boolean;
  onCreate?: () => void;
  onOpenRow?: (row: PurchaseRow) => void;
};

export default function PurchaseRequests({ rows, year, canCreate, onCreate, onOpenRow }: Props) {
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');

  const counts = useMemo(() => {
    const base: Record<string, number> = { total: rows.length };
    for (const s of STATUSES) base[s] = 0;
    for (const row of rows) {
      const key = row.status || '';
      if ((STATUSES as readonly string[]).includes(key)) base[key] += 1;
    }
    return base;
  }, [rows]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter(row => {
      if (status && (row.status || '') !== status) return false;
      if (!needle) return true;
      return `${row.itemName ?? row.item ?? row.name ?? ''} ${row.reference ?? row.facRef ?? row.id ?? ''} ${row.department} ${row.requestedBy ?? row.requestedByName ?? ''}`
        .toLowerCase().includes(needle);
    });
  }, [rows, status, query]);

  const cards = [
    { label: 'Total', value: counts.total, foot: 'Records on this page', icon: <Layers size={16} />, tone: 'in' },
    { label: 'Draft', value: counts.Draft, foot: 'In this list', icon: <FileText size={16} />, tone: 'ok' },
    { label: 'Pending manager approval', value: counts['Pending Manager Approval'], foot: 'Need action', icon: <Clock size={16} />, tone: 'at' },
    { label: 'Approved', value: counts.Approved, foot: 'In this list', icon: <Check size={16} />, tone: 'ok' },
    { label: 'Ordered', value: counts.Ordered, foot: 'In this list', icon: <Package size={16} />, tone: 'in' },
    { label: 'Received', value: counts.Received, foot: 'In this list', icon: <Package size={16} />, tone: 'ok' },
  ];

  return (
    <div className="fip">
      <section className="fip-head">
        <div className="fip-head-main">
          <span className="fip-head-icon" aria-hidden="true"><Wallet size={26} /></span>
          <div>
            <h1>Purchase Requests</h1>
            <p>Finance · what departments want to buy, before an LPO is raised</p>
          </div>
        </div>
        <div className="fip-head-actions">
          <label className="fip-field"><small>Fiscal year</small>
            <select value={year} disabled aria-label="Fiscal year"><option>{year}</option></select>
          </label>
          {canCreate && onCreate && <button type="button" className="fip-btn fip-btn-p" onClick={onCreate}>+ New Purchase Request</button>}
        </div>
      </section>

      <div className="fip-cards">
        {cards.map(card => (
          <article key={card.label} className="fip-card">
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
          <div><h3>Purchase Requests</h3><p>Click a record to open it</p></div>
        </div>

        <div role="tablist" aria-label="Filter by status" style={{ display: 'flex', gap: 18, flexWrap: 'wrap', borderBottom: '1px solid var(--fip-line)', marginBottom: 12 }}>
          {[{ key: '', label: 'All', count: counts.total }, ...STATUSES.map(s => ({ key: s, label: s, count: counts[s] }))].map(chip => {
            const active = status === chip.key;
            return (
              <button key={chip.label} type="button" role="tab" aria-selected={active} onClick={() => setStatus(chip.key)}
                style={{
                  border: 0, background: 'none', cursor: 'pointer', padding: '6px 0 10px', fontSize: 14,
                  fontWeight: active ? 700 : 500, color: active ? 'var(--fip-ocean)' : 'var(--fip-mute)',
                  borderBottom: active ? '2px solid var(--fip-ocean)' : '2px solid transparent',
                }}>
                {chip.label}
                <span style={{ marginLeft: 6, padding: '1px 7px', borderRadius: 999, background: '#EEEDE6', color: '#4a4944', fontSize: 12, fontWeight: 600 }}>{chip.count}</span>
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
          <label className="fip-search" style={{ marginLeft: 0, width: 230 }}>
            <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search…" aria-label="Search purchase requests" />
          </label>
          <select className="fip-field" value={status} onChange={e => setStatus(e.target.value)} aria-label="Status"
            style={{ height: 36, borderRadius: 10, border: '1px solid var(--fip-line)', padding: '0 10px', fontSize: 14 }}>
            <option value="">All statuses</option>
            {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <select className="fip-field" aria-label="Owner" disabled style={{ height: 36, borderRadius: 10, border: '1px solid var(--fip-line)', padding: '0 10px', fontSize: 14 }}>
            <option>Owner</option>
          </select>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="fip-btn" disabled>Filters</button>
            <button type="button" className="fip-btn" onClick={() => window.print()}>Export</button>
            {canCreate && onCreate && <button type="button" className="fip-btn fip-btn-p" onClick={onCreate}>+ New Purchase Request</button>}
          </div>
        </div>

        {visible.length === 0 ? (
          <p className="fip-empty">{rows.length ? 'No records match — change the search or the filters.' : `No purchase requests for ${year}.`}</p>
        ) : (
          <table className="fip-table">
            <caption className="fip-sr">Purchase requests</caption>
            <thead>
              <tr><th scope="col">Item</th><th scope="col">FAC ref.</th><th scope="col">Department</th><th scope="col">Requested by</th>
                <th scope="col" className="r">Quantity</th><th scope="col" className="r">Estimated cost</th><th scope="col">Priority</th><th scope="col">Status</th></tr>
            </thead>
            <tbody>
              {visible.map(row => {
                const tone = TONE[row.status || ''] ?? TONE.Draft;
                return (
                  <tr key={row.id ?? row.reference ?? row.itemName} onClick={() => onOpenRow?.(row)} style={{ cursor: onOpenRow ? 'pointer' : undefined }}>
                    <td>{row.itemName ?? row.item ?? row.name ?? '—'}</td>
                    <td>{row.reference ?? row.facRef ?? row.id ?? '—'}</td>
                    <td>{row.department}</td>
                    <td>{row.requestedBy ?? row.requestedByName ?? '—'}</td>
                    <td className="r">{row.quantity ?? '—'}</td>
                    <td className="r">{money(row.estimatedCost ?? row.amount ?? 0)}</td>
                    <td>{row.priority ?? '—'}</td>
                    <td><span style={{ display: 'inline-block', padding: '3px 10px', borderRadius: 999, background: tone.bg, color: tone.fg, fontSize: 12, fontWeight: 600 }}>{row.status || '—'}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
