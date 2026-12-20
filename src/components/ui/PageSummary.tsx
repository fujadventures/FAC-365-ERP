'use client';
/**
 * PageSummary — the KPI strip that opens every working page (17 Dec 2026).
 * Same tiles as the department dashboards (DashboardMetric), so inner pages
 * read like the Home dashboard instead of "a heading and a table".
 *
 * Rules:
 *  · every value comes from the page's own records — no sample figures;
 *  · a tile that leads somewhere takes onClick (it becomes a button);
 *  · tone marks tiles that need attention (warn / crit) with the house dot.
 */
import type { ReactNode } from 'react';
import { DashboardMetric, DashboardMetricGrid } from './DashboardPrimitives';

export type SummaryTone = 'ok' | 'warn' | 'crit' | 'info';
export interface SummaryItem {
  label: string;
  value: ReactNode;
  caption?: ReactNode;
  tone?: SummaryTone;
  onClick?: () => void;
  /** Optional icon; when omitted the tile picks one from the label. */
  icon?: ReactNode;
}

const DOT: Record<SummaryTone, string> = { ok: '#4B471A', warn: '#A85622', crit: '#A32A22', info: '#005172' };

export function PageSummary({ items, label = 'Summary', className = '' }: { items: SummaryItem[]; label?: string; className?: string }) {
  if (!items.length) return null;
  return (
    <section aria-label={label} className={`fac-page-summary ${className}`.trim()} data-page-summary>
      <DashboardMetricGrid primaryLimit={6}>
        {items.map(item => (
          <DashboardMetric
            key={item.label}
            onClick={item.onClick}
            data-warning={item.tone === 'warn' || item.tone === 'crit' ? true : undefined}
            aria-label={item.onClick ? `${item.label}: ${typeof item.value === 'string' || typeof item.value === 'number' ? item.value : ''}` : undefined}
          >
            {item.icon ? <div data-metric-top><span data-metric-icon>{item.icon}</span></div> : null}
            <div data-metric-label>{item.label}</div>
            <div data-metric-value>{item.value}</div>
            {item.caption != null && item.caption !== '' ? <div data-metric-caption>{item.caption}</div> : null}
            {item.tone ? <span aria-hidden="true" className="fac-summary-dot" style={{ background: DOT[item.tone] }} /> : null}
          </DashboardMetric>
        ))}
      </DashboardMetricGrid>
    </section>
  );
}

/* ── small helpers so pages compute figures the same way ── */
export const n0 = (v: unknown): number => { const x = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[^0-9.-]/g, '')); return Number.isFinite(x) ? x : 0; };
export const aed = (v: number): string => `AED ${Math.round(v).toLocaleString('en-US')}`;
export const aedShort = (v: number): string => { const a = Math.abs(v); const s = a >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : a >= 1e3 ? `${(v / 1e3).toFixed(a >= 1e5 ? 0 : 1)}K` : String(Math.round(v)); return `AED ${s}`; };
export const isoToday = (): string => new Date().toISOString().slice(0, 10);
export const inYear = (d: unknown, y = new Date().getFullYear()): boolean => String(d ?? '').slice(0, 4) === String(y);
export const inMonth = (d: unknown, ref = new Date()): boolean => String(d ?? '').slice(0, 7) === ref.toISOString().slice(0, 7);
export const daysBetween = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
export const isPast = (d: unknown): boolean => { const s = String(d ?? '').slice(0, 10); return !!s && s < isoToday(); };
export const withinDays = (d: unknown, days: number): boolean => { const s = String(d ?? '').slice(0, 10); if (!s) return false; const diff = daysBetween(isoToday(), s); return diff >= 0 && diff <= days; };
export const count = <T,>(rows: T[], f: (r: T) => boolean): number => rows.reduce((k, r) => k + (f(r) ? 1 : 0), 0);
export const sum = <T,>(rows: T[], f: (r: T) => number): number => rows.reduce((k, r) => k + (f(r) || 0), 0);
