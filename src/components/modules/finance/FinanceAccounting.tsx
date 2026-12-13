'use client';
/* Finance → Accounting — the markup of design-mockups/prototype/03-Finance--accounting.html.
   Rows come from the merged register (posted entries + purchase register, owner decision C).
   Sample parties in the prototype are never rendered. */
import React, { useMemo, useRef, useState } from 'react';
import { RefreshCw, Search, Wallet } from 'lucide-react';
import ViewExport from '@/components/ui/ViewExport';
import { accountingSummary, filterEntries, sortLatestFirst, type Entry } from '@/lib/finance-accounting';
import './finance-prototype.css';

const money = (value: number) => 'AED ' + Math.round(value).toLocaleString('en-GB');

export type AccountingRow = Entry & { id: string; reference: string; party: string };

type Props = {
  rows: AccountingRow[];
  today: string;
  onOpenRow?: (row: AccountingRow) => void;
  onRefresh?: () => void;
};

export default function FinanceAccounting({ rows, today, onOpenRow, onRefresh }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const sorted = useMemo(() => sortLatestFirst(rows) as AccountingRow[], [rows]);
  const visible = useMemo(() => filterEntries(sorted, query) as AccountingRow[], [sorted, query]);
  const summary = useMemo(() => accountingSummary(rows, today), [rows, today]);

  const cards = [
    { label: 'This month', value: summary.thisMonth, foot: 'Calendar month' },
    { label: 'Pending', value: summary.pending, foot: 'Awaiting a decision' },
    { label: 'Records', value: summary.records, foot: 'Posted + purchases' },
    { label: 'Overdue', value: summary.overdue, foot: 'Flagged overdue' },
    { label: 'Average', value: summary.average, foot: 'Per record this month' },
    { label: 'This year', value: summary.thisYear, foot: 'Calendar year' },
  ];

  return (
    <div className="fip" ref={root}>
      <section className="fip-head">
        <div className="fip-head-main">
          <span className="fip-head-icon" aria-hidden="true"><Wallet size={26} /></span>
          <div>
            <h1>Accounting</h1>
            <p>Finance &amp; Accounts — transactions and amounts</p>
          </div>
        </div>
        <div className="fip-head-actions">
          <button type="button" className="fip-btn" onClick={onRefresh}><RefreshCw size={16} aria-hidden="true" /> Refresh</button>
          <ViewExport getRoot={() => root.current} title="Accounting" section="Finance" />
        </div>
      </section>

      <div className="fip-cards">
        {cards.map(card => (
          <article key={card.label} className="fip-card">
            <div className="fip-label">{card.label}</div>
            <div className="fip-value">{card.label === 'Records' || card.label === 'Overdue' ? card.value : money(card.value)}</div>
            <div className="fip-foot">{card.foot}</div>
          </article>
        ))}
      </div>

      <section className="fip-pane">
        <div className="fip-pane-head">
          <div><h3>Accounting</h3><p>Latest first · click a row to open it</p></div>
          <label className="fip-search">
            <Search size={15} aria-hidden="true" />
            <input type="search" value={query} onChange={event => setQuery(event.target.value)}
              placeholder="Search reference, party or status" aria-label="Search the accounting register" />
          </label>
        </div>

        {visible.length === 0 ? (
          <p className="fip-empty">{rows.length ? 'No record matches your search.' : 'No accounting records yet.'}</p>
        ) : (
          <table className="fip-table">
            <caption className="fip-sr">Accounting register, latest first</caption>
            <thead>
              <tr><th scope="col">Date</th><th scope="col">Reference</th><th scope="col">Party</th><th scope="col">Type</th><th scope="col">Status</th><th scope="col" className="r">Amount</th></tr>
            </thead>
            <tbody>
              {visible.map(row => (
                <tr key={row.id} onClick={() => onOpenRow?.(row)} style={{ cursor: onOpenRow ? 'pointer' : undefined }}>
                  <td>{row.date}</td>
                  <td>{row.reference}</td>
                  <td>{row.party || '—'}</td>
                  <td>{row.kind || '—'}</td>
                  <td>{row.status || '—'}</td>
                  <td className="r">{money(row.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
