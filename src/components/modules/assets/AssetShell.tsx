'use client';

/* The one inner-page frame for the Assets rewrite: head, breadcrumb, KPI deck,
   table card, pager, drawer and modal. Markup and class names follow
   design-mockups/assets-redesign/07-Assets--register.html, scoped by
   assets-prototype.css. Pages supply config and rows, not copies. */

import type { ReactNode } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, FileSpreadsheet, FileText, Home, Layers, RefreshCw, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

/* ── head ─────────────────────────────────────────────────────────────── */

export interface HeadProps {
  icon: ReactNode;
  title: string;
  sub: string;
  period?: string;
  onPeriod?: (value: string) => void;
  periods?: { value: string; label: string }[];
  year?: string;
  onYear?: (value: string) => void;
  years?: string[];
  onCustomize?: () => void;
  onRefresh?: () => void;
  onExcel?: () => void;
  onPdf?: () => void;
  busy?: boolean;
}

export function AssetHead({ icon, title, sub, period, onPeriod, periods, year, onYear, years, onCustomize, onRefresh, onExcel, onPdf, busy }: HeadProps) {
  return (
    <section className="head">
      <div className="ht">
        <span className="hic" aria-hidden="true">{icon}</span>
        <div>
          <h1>{title}</h1>
          <p>{sub}</p>
        </div>
      </div>
      <div className="hf">
        {periods && onPeriod && (
          <label className="sel">
            <small>Reporting period</small>
            <span>
              <CalendarDays size={16} aria-hidden="true" />
              <select value={period} onChange={event => onPeriod(event.target.value)} aria-label="Reporting period">
                {periods.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
              </select>
              <ChevronDown size={14} aria-hidden="true" />
            </span>
          </label>
        )}
        {years && onYear && (
          <label className="sel">
            <small>Fiscal year</small>
            <span>
              <Layers size={16} aria-hidden="true" />
              <select value={year} onChange={event => onYear(event.target.value)} aria-label="Fiscal year">
                <option value="all">All years</option>
                {years.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
              <ChevronDown size={14} aria-hidden="true" />
            </span>
          </label>
        )}
        {onCustomize && <button type="button" className="btn btn-secondary" onClick={onCustomize}><Layers size={16} aria-hidden="true" />Customize</button>}
        {onRefresh && <button type="button" className="btn btn-secondary" onClick={onRefresh} disabled={busy}><RefreshCw size={16} aria-hidden="true" />Refresh</button>}
        {(onExcel || onPdf) && (
          <div className="btn-group">
            {onExcel && <button type="button" className="btn btn-excel" onClick={onExcel}><FileSpreadsheet size={18} aria-hidden="true" />Excel</button>}
            {onPdf && <button type="button" className="btn btn-pdf" onClick={onPdf}><FileText size={18} aria-hidden="true" />PDF</button>}
          </div>
        )}
      </div>
    </section>
  );
}

export function AssetCrumbs({ current }: { current: string }) {
  return (
    <div className="crumb2">
      <Home size={14} aria-hidden="true" />
      <a href="/assets">Assets</a>
      <ChevronRight size={13} aria-hidden="true" />
      <b>{current}</b>
    </div>
  );
}

/* ── KPIs ─────────────────────────────────────────────────────────────── */

export type KpiTone = 'ok' | 'at' | 'cr';
export interface Kpi {
  label: string;
  value: ReactNode;
  foot: ReactNode;
  icon: ReactNode;
  tone?: KpiTone;
  /** Clicking a tile filters the table it belongs to. */
  onClick?: () => void;
  active?: boolean;
  /** Lets a page map a tile to a table filter. */
  filterKey?: string;
}

export function AssetKpis({ items }: { items: Kpi[] }) {
  return (
    <section className="row k6row" style={{ '--n': 6 } as React.CSSProperties} aria-label="Key indicators">
      {items.map(item => (
        <div
          key={item.label}
          className={`pn k6${item.active ? ' on' : ''}`}
          tabIndex={0}
          role={item.onClick ? 'button' : 'group'}
          aria-pressed={item.onClick ? Boolean(item.active) : undefined}
          aria-label={`${item.label}: ${typeof item.value === 'string' ? item.value : ''}`}
          onClick={item.onClick}
          onKeyDown={event => { if (item.onClick && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); item.onClick(); } }}
        >
          <div className="k6t">
            <span className={`li ${item.tone || 'ok'}`}>{item.icon}</span>
            <i className={`k6d ${item.tone || 'ok'}`} />
          </div>
          <div className="k6l">{item.label}</div>
          <div className="k6v">{item.value}</div>
          <div className="yoy">{item.foot}</div>
        </div>
      ))}
    </section>
  );
}

/* ── card + tabs + toolbar ────────────────────────────────────────────── */

export interface Tab { id: string; label: string; count: number }

export function AssetTabs({ tabs, value, onChange }: { tabs: Tab[]; value: string; onChange: (id: string) => void }) {
  return (
    <div className="tabs2" role="tablist">
      {tabs.map(tab => (
        <button key={tab.id} type="button" role="tab" aria-selected={value === tab.id} className={value === tab.id ? 'on' : ''} onClick={() => onChange(tab.id)}>
          {tab.label}<b>{tab.count}</b>
        </button>
      ))}
    </div>
  );
}

export function AssetSearch({ value, onChange, label, placeholder = 'Search.' }: { value: string; onChange: (value: string) => void; label: string; placeholder?: string }) {
  return (
    <label className="ts">
      <Search size={15} aria-hidden="true" />
      <input type="search" value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} aria-label={label} />
    </label>
  );
}

export function AssetChipSelect({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (value: string) => void }) {
  return (
    <label className={cx('chip', value !== 'All' && 'on')}>
      <span>{value === 'All' ? label : value}</span>
      <ChevronDown size={14} aria-hidden="true" />
      <select value={value} onChange={event => onChange(event.target.value)} aria-label={label}>
        <option value="All">{label}</option>
        {options.map(option => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
  );
}

export function AssetButton({ children, onClick, variant = 'secondary', size, icon, disabled, type = 'button', className }: {
  children?: ReactNode;
  onClick?: () => void;
  variant?: 'secondary' | 'primary' | 'excel' | 'pdf';
  size?: 'xs';
  icon?: ReactNode;
  disabled?: boolean;
  type?: 'button' | 'submit';
  className?: string;
}) {
  return (
    <button type={type} onClick={onClick} disabled={disabled} className={cx('btn', variant === 'primary' ? 'btn-primary' : variant === 'excel' ? 'btn-excel' : variant === 'pdf' ? 'btn-pdf' : 'btn-secondary', size === 'xs' && 'btn-xs', className)}>
      {icon}{children}
    </button>
  );
}

/* ── table + pager ────────────────────────────────────────────────────── */

export function AssetTable({ head, children, empty, emptyHint, widths }: { head: { label: string; className?: string }[]; children: ReactNode; empty: boolean; emptyHint?: string; widths?: string[] }) {
  if (empty) {
    return (
      <div className="empty">
        <Search size={22} aria-hidden="true" />
        <b>No records match</b>
        <span>{emptyHint || 'Change the search or the filters.'}</span>
      </div>
    );
  }
  return (
    <div className="tw">
      <table className="t" data-export-managed>
        {widths && <colgroup>{widths.map((width, index) => <col key={index} style={{ width }} />)}</colgroup>}
        <thead><tr>{head.map(cell => <th key={cell.label} scope="col" className={cell.className}>{cell.label}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function AssetPager({ from, to, total, page, pages, onPage }: { from: number; to: number; total: number; page: number; pages: number; onPage: (page: number) => void }) {
  return (
    <div className="pg2">
      <span>{total ? `Showing ${from}-${to} of ${total}` : 'No records'}</span>
      <div>
        <button type="button" className="btn btn-secondary btn-xs" aria-label="Previous page" disabled={page <= 0} onClick={() => onPage(page - 1)}><ChevronLeft size={15} aria-hidden="true" /></button>
        <b>{page + 1}</b>
        <button type="button" className="btn btn-secondary btn-xs" aria-label="Next page" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}><ChevronRight size={15} aria-hidden="true" /></button>
      </div>
    </div>
  );
}

/* ── drawer + modal ───────────────────────────────────────────────────── */

export function AssetDrawer({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: ReactNode; label: string }) {
  if (!open) return null;
  return (
    <div className="ov dr" role="dialog" aria-modal="true" aria-label={label} onClick={onClose}>
      <div className="drw" onClick={event => event.stopPropagation()}>{children}</div>
    </div>
  );
}

export function AssetDrawerHead({ tag, title, meta, onClose }: { tag: string; title: string; meta?: ReactNode; onClose: () => void }) {
  return (
    <header>
      <div>
        <small>{tag}</small>
        <h2>{title}</h2>
        {meta && <div className="meta">{meta}</div>}
      </div>
      <button type="button" className="xb" onClick={onClose} aria-label="Close"><X size={18} aria-hidden="true" /></button>
    </header>
  );
}

export function AssetModal({ open, title, children, footer, onClose, small }: { open: boolean; title: string; children: ReactNode; footer?: ReactNode; onClose: () => void; small?: boolean }) {
  if (!open) return null;
  return (
    <div className="ov" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className={cx('mdl', small && 'sm')} onClick={event => event.stopPropagation()}>
        <header>
          <h2>{title}</h2>
          <button type="button" className="xb" onClick={onClose} aria-label="Close"><X size={18} aria-hidden="true" /></button>
        </header>
        <div className="mb">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  );
}

export function AssetPill({ status, tone }: { status: string; tone?: 'ok' | 'at' | 'cr' | 'in' | 'nu' }) {
  const cls = tone || (
    status === 'In service' || status === 'Returned' || status === 'Done' || status === 'Completed' || status === 'Covered' ? 'ok'
      : status === 'Issued' || status === 'Approved' || status === 'Assigned' || status === 'In progress' || status === 'Ready to collect' ? 'in'
        : status === 'Under repair' || status === 'Submitted' || status === 'Waiting approval' || status === 'Fault reported' || status === 'Waiting for parts' ? 'at'
          : status === 'Quarantined' || status === 'Lost' || status === 'Overdue' || status === 'Rejected' || status === 'Cancelled' ? 'cr'
            : 'nu'
  );
  return <span className={`pill ${cls}`}>{status}</span>;
}

export function HealthBar({ value }: { value: number }) {
  const cls = value < 40 ? 'cr' : value < 65 ? 'at' : 'ok';
  return (
    <>
      <span className="pgb"><i className={cls} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></span>
      <span className="pgv">{Math.round(value)}%</span>
    </>
  );
}

export function DetailGrid({ rows }: { rows: { label: string; value: ReactNode }[] }) {
  return (
    <section className="fg">
      {rows.map(row => (
        <div key={row.label}>
          <small>{row.label}</small>
          <b>{row.value}</b>
        </div>
      ))}
    </section>
  );
}

/* ── tiny data hook ───────────────────────────────────────────────────── */

export function useToast() {
  const [message, setMessage] = useState('');
  const node = message ? (
    <div className="asset-toast" role="status">
      {message}
      <button type="button" className="xb" onClick={() => setMessage('')} aria-label="Dismiss"><X size={15} aria-hidden="true" /></button>
    </div>
  ) : null;
  const show = useMemo(() => (text: string) => {
    setMessage(text);
    window.setTimeout(() => setMessage(current => (current === text ? '' : current)), 4200);
  }, []);
  return { show, node };
}
