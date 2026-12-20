'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import {useReportScope} from '@/components/reports/FinanceReportDownloads';
import { downloadReportTable, type ReportTable } from '@/lib/report-export';

/** Picks up the register the user is looking at — after their search, filters
   and paging — so a download always matches the screen, not a hidden dataset. */
export function readTableReport(root: ParentNode | null, title: string): ReportTable | null {
  const table = root instanceof HTMLTableElement ? root : root?.querySelector('table');
  if (!table) return null;
  const headerCells = Array.from(table.querySelectorAll('thead tr:first-child th'));
  if (!headerCells.length) return null;
  const kept = headerCells
    .map((cell, index) => ({ index, label: (cell.textContent || '').trim() }))
    .filter(column => column.label && !/^(actions?|options?|select)$/i.test(column.label));
  if (!kept.length) return null;
  const width = headerCells.length;
  const rows = Array.from(table.querySelectorAll('tbody tr'))
    .filter(row => row.children.length >= width && !(row as HTMLElement).hidden && (row as HTMLElement).style.display !== 'none')
     .map(row => kept.map(column => {
      const cell=row.children[column.index];
      const fields=Array.from(cell?.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>('input:not([type=hidden]),select,textarea')||[]);
      if(fields.length)return fields.map(field=>field instanceof HTMLInputElement&&field.type==='checkbox'?(field.checked?'Yes':'No'):field.value).join(' · ');
      return (cell?.textContent||'').trim();
    }));
  return { title, headers: kept.map(column => column.label), rows };
}

/** Dashboards lead with indicators instead of a register, so the same pair
   falls back to the Key indicators deck on screen. The tile markup is
   <strong>value</strong> then <span>label</span>, in that order. */
export function readKpiReport(root: ParentNode | null, title: string): ReportTable | null {
  const tiles = Array.from(root?.querySelectorAll('[data-department-kpi]') ?? []);
  if (!tiles.length) return null;
  const rows = tiles.map(tile => {
    const value = tile.querySelector('strong');
    return [(value?.nextElementSibling?.textContent || '').trim(), (value?.textContent || '').trim()];
  }).filter(row => row[0]);
  return rows.length ? { title: title + ' — Key indicators', headers: ['Indicator', 'Value'], rows } : null;
}

interface ViewExportProps {
  /** Where to look for the on-screen table. */
  getRoot?: () => HTMLElement | null;
  title: string;
  section?: string;
  className?: string;
  /** 'header' (default) stands down when the screen has its own action line;
     'bar' is the copy that lives inside that line, and only the first bar on
     a page gets it. */
  where?: 'header' | 'bar';
  /** The bar this pair belongs to, for 'bar'. */
  barRef?: RefObject<HTMLElement | null>;
}

/** The page container a bar sits in — the same area the header pair reads. */
function barRoot(bar: HTMLElement | null) {
  return (bar?.closest('main') ?? document.body) as HTMLElement | null;
}

export default function ViewExport({ getRoot, title, section = 'Reports', className, where = 'header', barRef }: ViewExportProps) {
  const scopedReport = useReportScope();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [downloadable, setDownloadable] = useState(false);
  const readRoot = useRef(getRoot);
  readRoot.current = getRoot;

  function pageRoot() {
    return where === 'bar' ? barRoot(barRef?.current ?? null) : readRoot.current?.() ?? null;
  }

  /* Nothing to download until the screen actually shows a register or an
     indicator deck, so the pair only appears once one of them is there. A
     page whose own action bar already carries the pair gets none up here,
     and the header hands over to the bar so actions stay on one line.
     Rows often arrive after the header has already painted, so the screen is
     watched rather than sampled once. */
  useEffect(() => {
    const bar = where === 'bar' ? barRef?.current ?? null : null;
    if (where === 'bar' && (!bar || bar.closest('[role=dialog], .modal'))) return;
    const root = pageRoot();
    if (!root) return;
    let timer: ReturnType<typeof setTimeout> | 0 = 0;
    const probe = () => {
      timer = 0;
      const owned = Boolean(root.querySelector('[data-report-downloads]'));
      const firstBar = root.querySelector('.page-action-bar');
      const hasSource = Boolean(root.querySelector('table') || root.querySelector('[data-department-kpi]'));
      const next = !owned && hasSource
        && (where === 'bar' ? firstBar === bar : !firstBar);
      setDownloadable(current => current === next ? current : next);
    };
    probe();
    /* A timer, not an animation frame: a frame never runs while the tab is in
       the background, so rows that arrive after the header would stay unseen. */
    const observer = new MutationObserver(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(probe, 0);
    });
    observer.observe(root, { childList: true, subtree: true });
    return () => { clearTimeout(timer); observer.disconnect(); };
  }, [title, where, barRef]);

  if (!downloadable || scopedReport) return null;

  const download = async (format: 'xlsx' | 'pdf') => {
    setError('');
    const root = pageRoot();
    const name = title || (root?.querySelector('h1, h2')?.textContent || '').trim() || 'Report';
    const report = readTableReport(root, name) || readKpiReport(root, name);
    if (!report || !report.rows.length) { setError('This screen has nothing to download yet.'); return; }
    setBusy(true);
    try {
      await downloadReportTable(report, format, section);
    } catch {
      setError('The report could not be downloaded. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const buttonClass = `btn-sm btn-outline pa-btn ${className || ''}`.trim();

  return (
    <>
      <button type="button" className={`${buttonClass} btn-excel`} disabled={busy} onClick={() => void download('xlsx')} title="Download this view as Excel">
        <FileSpreadsheet size={13} aria-hidden="true" /><span className="pa-label">Excel</span>
      </button>
      <button type="button" className={`${buttonClass} btn-pdf`} disabled={busy} onClick={() => void download('pdf')} title="Download this view as PDF">
        <FileText size={13} aria-hidden="true" /><span className="pa-label">PDF</span>
      </button>
      {error && <span role="status" className="pa-note">{error}</span>}
    </>
  );
}
