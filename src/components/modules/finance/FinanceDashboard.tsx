'use client';
/* Finance dashboard — the markup of design-mockups/prototype/03-Finance.html, filled with real records.
   The prototype's year-on-year deltas have no source in the ERP, so the same slot carries a real
   caption instead. Sample parties (Emirates Outdoor Supply, Al Dhaid Rentals) are never rendered:
   every row comes from the AP/AR and purchase queues. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, ArrowRight, CalendarClock, Check, Clock, CreditCard, FileText, RefreshCw,
  TrendingUp, Wallet, X,
} from 'lucide-react';
import ViewExport from '@/components/ui/ViewExport';
import { apiJson } from '@/lib/api-client';
import type { FinanceBudget } from '@/types';
import {
  attentionItems, bucketShares, budgetTotals, outstandingTotal, receivablesAging, recentMonths,
  utilisation, type AttentionItem,
} from '@/lib/finance-dashboard';
import './finance-prototype.css';

const money = (value: number) => 'AED ' + Math.round(value).toLocaleString('en-GB');
const monthName = (month: number) => new Date(2026, month - 1, 1).toLocaleDateString('en-GB', { month: 'short' });

type Invoice = { invoiceId: string; invoiceNo: string; dueDate: string; date: string; balance: number; currency: string; supplierName?: string; customerName?: string };
type Period = { name: string; status: string; periodType: string; startDate: string; endDate: string; checklist?: { task: string }[]; evidence?: { bank: number; depreciationDrafts: number; journalDrafts: number } };
type Overview = { budgets: FinanceBudget[]; cashBalance: number; pettyCash: number; openLpos: number; openRequests: number; legacyRecords: number; assetBookValue: number; monthly: { month: number; revenue: number; expenses: number }[] };

function useSource<T>(url: string, enabled: boolean) {
  const [data, setData] = useState<T>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    apiJson<T>(url).then(value => { if (live) setData(value); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [url, enabled]);
  return { data, failed };
}

type Props = {
  year: number;
  years: number[];
  setYear: (year: number) => void;
  budgets: FinanceBudget[];
  canViewFinance: boolean;
  pending: number;
  readyToOrder: number;
  today: string;
  links: { budget: string; approvals: string; ordering: string; payables: string; receivables: string; close: string };
  onQuickAction?: (key: 'receipt' | 'payment' | 'invoice' | 'budget') => void;
};

export default function FinanceDashboard({ year, years, setYear, budgets, canViewFinance, pending, readyToOrder, today, links, onQuickAction }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const ap = useSource<{ aging: Invoice[] }>('/api/ap/aging?asOf=' + today, canViewFinance);
  const ar = useSource<{ aging: Invoice[] }>('/api/ar/aging?asOf=' + today, canViewFinance);
  const periods = useSource<Period[]>('/api/finance/periods', canViewFinance);
  const awaiting = useSource<{ id: string }[]>('/api/finance/purchase-requests', canViewFinance);
  const overview = useSource<Overview>('/api/finance/overview?year=' + year, canViewFinance);

  const sourceBudgets = overview.data?.budgets ?? budgets;
  const totals = useMemo(() => budgetTotals(sourceBudgets), [sourceBudgets]);

  const activeAr = (ar.data?.aging ?? []).filter(invoice => invoice.balance > 0);
  const activeAp = (ap.data?.aging ?? []).filter(invoice => invoice.balance > 0);
  const buckets = receivablesAging(activeAr, today);
  const shares = bucketShares(buckets);
  const months = recentMonths(overview.data?.monthly);
  const maxMonth = Math.max(1, ...months.flatMap(m => [Math.abs(m.revenue), Math.abs(m.expenses)]));

  const cutoff = new Date(today + 'T00:00:00Z');
  cutoff.setUTCDate(cutoff.getUTCDate() + 7);
  const weekAhead = cutoff.toISOString().slice(0, 10);
  const supplierBills = activeAp.filter(invoice => invoice.dueDate && invoice.dueDate <= weekAhead);
  const customerBills = activeAr.filter(invoice => invoice.dueDate && invoice.dueDate < today);

  const attention = attentionItems({
    pending, readyToOrder: readyToOrder,
    awaitingInvoice: awaiting.data?.length ?? 0,
    supplierBills: supplierBills.length, customerBills: customerBills.length,
    links,
  }).filter(item => item.count > 0);

  const openPeriod = periods.data?.filter(p => p.status === 'Open' && p.periodType === 'Month' && p.startDate <= today)
    .sort((a, b) => a.endDate.localeCompare(b.endDate))[0];
  const checklist = openPeriod?.checklist ?? [];
  const doneChecks = checklist.length;

  const activity = [...activeAp.map(i => ({ ...i, party: i.supplierName || 'Supplier', kind: 'Supplier bill', href: links.payables })),
    ...activeAr.map(i => ({ ...i, party: i.customerName || 'Customer', kind: 'Customer invoice', href: links.receivables }))]
    .sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 6);

  const deadlines = [...supplierBills].sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 4);

  const delta = (label: string) => <div className="fip-foot">{label}</div>;

  return (
    <div className="fip" ref={root}>
      {/* head */}
      <section className="fip-head">
        <div className="fip-head-main">
          <span className="fip-head-icon" aria-hidden="true"><Wallet size={26} /></span>
          <div>
            <h1>Finance &amp; Accounts</h1>
            <p>Cash, receivables, payables and live budget</p>
          </div>
        </div>
        <div className="fip-head-actions">
          <label className="fip-field"><small>Reporting period</small>
            <select value="month" aria-label="Reporting period" disabled><option value="month">This month</option></select>
          </label>
          <label className="fip-field"><small>Fiscal year</small>
            <select value={year} onChange={event => setYear(Number(event.target.value))} aria-label="Fiscal year">
              {years.map(option => <option key={option} value={option}>{option}</option>)}
            </select>
          </label>
          <button type="button" className="fip-btn" onClick={() => window.dispatchEvent(new Event('finance-records-changed'))}>
            <RefreshCw size={16} aria-hidden="true" /> Refresh
          </button>
          <ViewExport getRoot={() => root.current} title={'Finance Overview'} section="Finance" />
        </div>
      </section>

      {/* KPI cards */}
      <div className="fip-cards">
        {[
          { label: 'Approved budget', value: sourceBudgets.length ? money(totals.allocated) : '—', foot: 'Fiscal ' + year, tone: 'in' },
          { label: 'Open commitments', value: sourceBudgets.length ? money(totals.committed) : '—', foot: pending + ' awaiting approval', tone: 'at' },
          { label: 'Actual spending', value: sourceBudgets.length ? money(totals.spent) : '—', foot: 'Posted to date', tone: 'ok' },
          { label: 'Available budget', value: sourceBudgets.length ? money(totals.available) : '—', foot: totals.available < 0 ? 'Over budget' : 'Remaining', tone: totals.available < 0 ? 'cr' : 'ok' },
          { label: 'Cash position', value: overview.data ? money(overview.data.cashBalance) : '—', foot: 'Posted cash and bank', tone: 'in' },
          { label: 'Receivables due', value: ar.data ? money(outstandingTotal(activeAr)) : '—', foot: customerBills.length + ' overdue', tone: customerBills.length ? 'at' : 'ok' },
        ].map(card => (
          <article key={card.label} className="fip-card">
            <div className="fip-card-top">
              <span className={'fip-ic ' + card.tone} aria-hidden="true"><Wallet size={16} /></span>
              <i className={'fip-dot ' + card.tone} aria-hidden="true" />
            </div>
            <div className="fip-label">{card.label}</div>
            <div className="fip-value">{card.value}</div>
            {delta(card.foot)}
          </article>
        ))}
      </div>

      {/* needs my action */}
      <section className={`fip-pane fac-act-hero${attention.length === 0 ? ' fac-act-empty' : ''}`}>
        <div className="fip-pane-head">
          <div><h3>Needs my action</h3><p>{attention.length === 0 ? 'Nothing is waiting for you' : `${attention.length} ${attention.length === 1 ? 'queue' : 'queues'} waiting for you`}</p></div>
          <a className="fip-link" href={links.approvals}>All my tasks <ArrowRight size={15} aria-hidden="true" /></a>
        </div>
        {attention.length === 0
          ? null
          : (
            <div className="fip-actions">
              {attention.slice(0, 4).map(item => (
                <div key={item.key} className="fip-action">
                  <span className="fip-ic at" aria-hidden="true"><AlertTriangle size={16} /></span>
                  <div><b>{item.count} {item.title}</b><small>{item.detail}</small></div>
                  <a className="fip-btn fip-btn-s" href={item.href}>{item.action}</a>
                </div>
              ))}
            </div>
          )}
      </section>

      {/* quick actions */}
      <div className="fip-quick">
        <h2>Quick actions</h2>
        <button type="button" className="fip-btn fip-btn-p" onClick={() => onQuickAction?.('receipt')}><CreditCard size={16} aria-hidden="true" /> Create receipt</button>
        <button type="button" className="fip-btn" onClick={() => onQuickAction?.('payment')}><Wallet size={16} aria-hidden="true" /> Record payment</button>
        <button type="button" className="fip-btn" onClick={() => onQuickAction?.('invoice')}><FileText size={16} aria-hidden="true" /> Purchase invoice</button>
        <a className="fip-btn" href={links.budget}>Open budget</a>
        <a className="fip-btn" href={links.approvals}>Approval queue <span className="fip-count">{pending}</span></a>
      </div>

      {/* cash flow + aging */}
      <div className="fip-row fip-row-2">
        <section className="fip-pane">
          <div className="fip-pane-head">
            <span className="fip-ic in" aria-hidden="true"><TrendingUp size={18} /></span>
            <div><h3>Cash flow</h3><p>Money in and out, AED</p></div>
            <span className="fip-chip">Last 6 months</span>
          </div>
          <div className="fip-legend">
            <span><i style={{ background: 'var(--fip-ocean)' }} />Cash in</span>
            <span><i style={{ background: 'var(--fip-sun)' }} />Cash out</span>
          </div>
          {months.every(m => !m.revenue && !m.expenses)
            ? <p className="fip-empty">No posted revenue or expenses for {year}.</p>
            : (
              <svg className="fip-chart" viewBox="0 0 420 180" role="img" aria-label="Cash in and cash out per month">
                {[0, 1, 2, 3, 4].map(step => {
                  const y = 150 - (step / 4) * 130;
                  return <g key={step}><line x1="30" x2="410" y1={y} y2={y} className="fip-grid" /><text x="24" y={y + 4} textAnchor="end" className="fip-axis">{Math.round((maxMonth / 4) * step / 1000)}k</text></g>;
                })}
                {months.map((m, index) => {
                  const x = 44 + index * 60;
                  const hIn = (Math.abs(m.revenue) / maxMonth) * 130;
                  const hOut = (Math.abs(m.expenses) / maxMonth) * 130;
                  return <g key={m.month}>
                    <rect x={x} y={150 - hIn} width="14" height={hIn} rx="2" fill="var(--fip-ocean)" />
                    <rect x={x + 17} y={150 - hOut} width="14" height={hOut} rx="2" fill="var(--fip-sun)" />
                    <text x={x + 15} y={168} textAnchor="middle" className="fip-axis">{monthName(m.month)}</text>
                  </g>;
                })}
              </svg>
            )}
        </section>

        <section className="fip-pane">
          <div className="fip-pane-head">
            <span className="fip-ic at" aria-hidden="true"><Clock size={18} /></span>
            <div><h3>Receivables aging</h3><p>{money(outstandingTotal(activeAr))} owed by customers</p></div>
          </div>
          <div className="fip-stack" aria-hidden="true">
            {buckets.map((bucket, index) => (
              <i key={bucket.key} style={{ width: shares[index] + '%', opacity: 1 - index * 0.15 }} />
            ))}
          </div>
          <ul className="fip-list">
            {buckets.map((bucket, index) => (
              <li key={bucket.key}>
                <i className="fip-bullet" style={{ opacity: 1 - index * 0.15 }} aria-hidden="true" />
                <span>{bucket.label}</span>
                <b>{money(bucket.amount)}</b>
                <small>{shares[index]}%</small>
              </li>
            ))}
          </ul>
          <a className="fip-link" href={links.receivables}>Customer list <ArrowRight size={15} aria-hidden="true" /></a>
        </section>
      </div>

      {/* month-end close + activity */}
      <div className="fip-row fip-row-2">
        <section className="fip-pane">
          <div className="fip-pane-head">
            <span className="fip-ic ok" aria-hidden="true"><CalendarClock size={18} /></span>
            <div><h3>Month-end close</h3>
              <p>{openPeriod ? openPeriod.name + ' · ' + doneChecks + ' checks recorded' : (periods.failed ? 'Period data unavailable' : periods.data ? 'No open monthly period through today' : 'Loading periods…')}</p>
            </div>
            <a className="fip-btn fip-btn-s" href={links.close}>Open close</a>
          </div>
          {openPeriod?.evidence && (
            <ul className="fip-list">
              <li><span>Unmatched bank statement lines</span><b>{openPeriod.evidence.bank}</b></li>
              <li><span>Draft depreciation runs</span><b>{openPeriod.evidence.depreciationDrafts}</b></li>
              <li><span>Draft journals</span><b>{openPeriod.evidence.journalDrafts}</b></li>
            </ul>
          )}
        </section>

        <section className="fip-pane">
          <div className="fip-pane-head">
            <span className="fip-ic in" aria-hidden="true"><FileText size={18} /></span>
            <div><h3>Recent finance activity</h3><p>Latest open supplier and customer records</p></div>
            <a className="fip-link" href={links.payables}>View all <ArrowRight size={15} aria-hidden="true" /></a>
          </div>
          {activity.length === 0
            ? <p className="fip-empty">No open supplier or customer records.</p>
            : (
              <table className="fip-table">
                <caption className="fip-sr">Recent open invoices</caption>
                <thead><tr><th scope="col">Date</th><th scope="col">Type</th><th scope="col">Reference</th><th scope="col">Party</th><th scope="col" className="r">Amount</th></tr></thead>
                <tbody>
                  {activity.map(row => (
                    <tr key={row.kind + row.invoiceId}>
                      <td>{row.date}</td><td>{row.kind}</td>
                      <td><a href={row.href}>{row.invoiceNo}</a></td>
                      <td>{row.party}</td><td className="r">{money(row.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
        </section>
      </div>

      {/* deadlines + budget snapshot */}
      <div className="fip-row fip-row-2">
        <section className="fip-pane">
          <div className="fip-pane-head">
            <span className="fip-ic at" aria-hidden="true"><CalendarClock size={18} /></span>
            <div><h3>Upcoming deadlines</h3><p>Supplier bills due within 7 days</p></div>
          </div>
          {deadlines.length === 0
            ? <p className="fip-empty">No supplier bill is due in the next 7 days.</p>
            : (
              <ul className="fip-list fip-dates">
                {deadlines.map(row => (
                  <li key={row.invoiceId}>
                    <span className="fip-date">
                      <small>{row.dueDate.slice(5, 7)}</small>
                      <b>{row.dueDate.slice(8, 10)}</b>
                    </span>
                    <span className="fip-date-text"><strong>{row.invoiceNo}</strong><small>{row.supplierName || 'Supplier'}</small></span>
                    <b>{money(row.balance)}</b>
                  </li>
                ))}
              </ul>
            )}
        </section>

        <section className="fip-pane">
          <div className="fip-pane-head">
            <span className="fip-ic ok" aria-hidden="true"><Check size={18} /></span>
            <div><h3>Budget snapshot</h3><p>{utilisation(totals)}% of {money(totals.allocated)} used</p></div>
          </div>
          <div className="fip-bar"><i style={{ width: utilisation(totals) + '%' }} /></div>
          <div className="fip-mini">
            <div><small>Spent</small><b>{money(totals.spent)}</b></div>
            <div><small>Committed</small><b>{money(totals.committed)}</b></div>
            <div><small>Available</small><b>{money(totals.available)}</b></div>
          </div>
          <a className="fip-link" href={links.budget}>Open in Finance <ArrowRight size={15} aria-hidden="true" /></a>
        </section>
      </div>
    </div>
  );
}
