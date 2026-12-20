'use client';

import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { downloadReportTable, type ReportTable } from '@/lib/report-export';

type Cell = string | number | boolean | null;
type Column<T> = readonly [header: string, value: keyof T | ((row: T) => unknown)];

export function financeReport<T>(title: string, rows: readonly T[], columns: readonly Column<T>[], extras: Partial<ReportTable> = {}): ReportTable {
  return {
    title,
    headers: columns.map(([header]) => header),
    rows: rows.map(row => columns.map(([, value]) => {
      const cell = typeof value === 'function' ? value(row) : row[value];
      if (typeof cell === 'string' || typeof cell === 'boolean') return cell;
      return typeof cell === 'number' && Number.isFinite(cell) ? cell : null;
    })),
    ...extras,
  };
}

type BuildReport = () => ReportTable | null;
const ReportContext = createContext<((build: BuildReport) => () => void) | null>(null);

type ExtraSource = { key: string; title: string; build: BuildReport };
const ExtrasContext = createContext<((extra: ExtraSource) => () => void) | null>(null);

interface DownloadsValue {
  download: (format: 'xlsx' | 'pdf', key?: string) => void;
  busy: boolean;
  error: string;
  /** Registers below the main one when a screen shows a second register. */
  extras: ExtraSource[];
}
const DownloadsContext = createContext<DownloadsValue | null>(null);

/** The Excel/PDF pair. Renders inside whatever row the page puts it in, so a
   screen never shows its actions split across two lines. */
export function ReportDownloads() {
  const ctx = useContext(DownloadsContext);
  if (!ctx) return null;
  return (
    <>
      <span className="fac-primary-reports">
        <button type="button" data-report-downloads className="btn-sm btn-excel pa-btn" disabled={ctx.busy}
          onClick={() => ctx.download('xlsx')} aria-label="Download Excel" title="Download this view as Excel">
          <FileSpreadsheet size={13} aria-hidden="true" /><span className="pa-label">Excel</span>
        </button>
        <button type="button" data-report-downloads className="btn-sm btn-pdf pa-btn" disabled={ctx.busy}
          onClick={() => ctx.download('pdf')} aria-label="Download PDF" title="Download this view as PDF">
          <FileText size={13} aria-hidden="true" /><span className="pa-label">PDF</span>
        </button>
      </span>
      {ctx.extras.length > 0 && <details className="fac-extra-reports"><summary>More reports</summary><div>{ctx.extras.map(extra => (
        <span key={extra.key} className="pa-pair">
          <button type="button" data-report-downloads className="btn-sm btn-outline pa-btn" disabled={ctx.busy}
            onClick={() => ctx.download('xlsx', extra.key)} title={`Download ${extra.title} as Excel`}>
            <Download size={13} aria-hidden="true" /><span className="pa-label">{extra.title} Excel</span>
          </button>
          <button type="button" data-report-downloads className="btn-sm btn-outline pa-btn" disabled={ctx.busy}
            onClick={() => ctx.download('pdf', extra.key)} title={`Download ${extra.title} as PDF`}>
            <FileText size={13} aria-hidden="true" /><span className="pa-label">{extra.title} PDF</span>
          </button>
        </span>
      ))}</div></details>}
      {ctx.error && <span role="status" className="pa-note">{ctx.error}</span>}
    </>
  );
}

export function useFinanceReport(build: BuildReport, enabled = true) {
  const register = useContext(ReportContext);
  useEffect(() => enabled ? register?.(build) : undefined, [register, build, enabled]);
}

/** Puts a second register on the same action line as the page's own report.
   The caller's builder changes identity on every render, so the entry keeps a
   stable wrapper that reads the latest one when clicked — otherwise registering
   would re-render the page, which re-registers it, forever. */
export function useFinanceExtraReport(title: string, build: BuildReport, enabled = true) {
  const key = useId();
  const register = useContext(ExtrasContext);
  const latest = useRef(build);
  latest.current = build;
  const entry = useRef<ExtraSource>(null);
  if (!entry.current) entry.current = { key, title, build: () => latest.current() };
  entry.current.title = title;
  useEffect(() => enabled ? register?.(entry.current!) : undefined, [register, enabled]);
}

/** True when the page sits inside a FinanceReportScope, i.e. its actions line
   already carries the Excel/PDF pair. */
export function useReportScope() {
  return useContext(DownloadsContext) !== null;
}

/** Gives a register its export pair when it is opened on its own; the Finance
   shell already wraps its own views, so the guard stands down there. */
export function ReportScopeGuard({ children, section = 'Finance', enabled = true }: { children: ReactNode; section?: string; enabled?: boolean }) {
  const alreadyScoped = useReportScope();
  if (!enabled || alreadyScoped) return <>{children}</>;
  return <FinanceReportScope fallback={() => null} section={section}>{children}</FinanceReportScope>;
}

export function FinanceReportScope({ children, fallback, section = 'Finance' }: { children: ReactNode; fallback: BuildReport; section?: string }) {
  const current = useRef<BuildReport | null>(null);
  const register = useRef((build: BuildReport) => {
    current.current = build;
    return () => { if (current.current === build) current.current = null; };
  });
  const [extras, setExtras] = useState<ExtraSource[]>([]);
  const registerExtra = useRef((extra: ExtraSource) => {
    setExtras(list => list.includes(extra) ? list
      : list.some(item => item.key === extra.key)
        ? list.map(item => item.key === extra.key ? extra : item)
        : [...list, extra]);
    return () => setExtras(list => list.filter(item => item.key !== extra.key));
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const download = async (format: 'xlsx' | 'pdf', key?: string) => {
    setError('');
    setBusy(true);
    try {
      const source = key ? extras.find(extra => extra.key === key)?.build : null;
      const report = source ? source() : current.current ? current.current() : fallback();
      if (!report) { setError('Load the report on this page before downloading.'); return; }
      if (!report.rows.length) { setError('There are no records to download for this view.'); return; }
      await downloadReportTable(report, format, section);
    } catch {
      setError('The report could not be downloaded. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return <ReportContext.Provider value={register.current}>
    <ExtrasContext.Provider value={registerExtra.current}>
      <DownloadsContext.Provider value={{ download: (format, key) => void download(format, key), busy, error, extras }}>
        {children}
      </DownloadsContext.Provider>
    </ExtrasContext.Provider>
  </ReportContext.Provider>;
}
