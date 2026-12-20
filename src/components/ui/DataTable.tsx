'use client';
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useFinanceReport, useFinanceExtraReport, useReportScope } from '@/components/reports/FinanceReportDownloads';
import { useHasPageActionBar, useTableToolsLine } from '@/components/ui/PageActionBar';
import { statusTone } from '@/lib/status-tone';
import { downloadReportTable, type ReportTable } from '@/lib/report-export';
import styles from './DataTable.module.css';

export type DataTableAlign = 'left' | 'center' | 'right';
export type DataTableSortDir = 'asc' | 'desc';

export interface DataTableColumn<T> {
  key: string;
  label: string;
  width?: number | string;
  align?: DataTableAlign;
  /** Defaults to true. Set false for action columns and free-form cells. */
  sortable?: boolean;
  /** Initial visibility. Users can re-enable the column from the column menu. */
  hidden?: boolean;
  numeric?: boolean;
  render?: (value: unknown, row: T, index: number) => React.ReactNode;
  /** Raw value used for sorting/searching when render() shows something else. */
  value?: (row: T) => unknown;
  /** Raw value used by CSV export. Defaults to value() or row[key]. */
  csv?: (row: T) => string | number | null | undefined;
}

export interface DataTableProps<T extends object> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey?: keyof T | ((row: T) => string);
  className?: string;
  title?: string;
  caption?: string;
  ariaLabel?: string;
  /** Key for remembered preferences and saved views. Defaults to the page path + title. */
  viewKey?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  /** Search text owned by the page, so its action line can hold the box. */
  query?: string;
  onQueryChange?: (value: string) => void;
  /** False when the page already shows the search box on its action line. */
  searchInToolbar?: boolean;
  toolbar?: boolean;
  /** False when the register must keep a toolbar row of its own. */
  toolsInPageBar?: boolean;
  toolbarExtra?: React.ReactNode;
  columnControl?: boolean;
  densityToggle?: boolean;
  defaultDense?: boolean;
  /** 0 disables pagination and the page-size control. */
  pageSize?: number;
  pageSizeOptions?: number[];
  initialSort?: { key: string; dir: DataTableSortDir };
  selectable?: boolean;
  bulkActions?: (selected: T[]) => React.ReactNode;
  onRowClick?: (row: T) => void;
  stickyFirstColumn?: boolean;
  totals?: Partial<Record<string, React.ReactNode>>;
  exportName?: string;
  /** Use a separate table export when the page has a different primary report. */
  ownDownloads?: boolean;
  /** Replace the plain table export with the page's professional report. */
  reportOverride?: () => ReportTable | null;
  /** Section line on the exported PDF header. */
  exportSection?: string;
  emptyMessage?: string;
  loading?: boolean;
  loadingRows?: number;
  footerNote?: React.ReactNode;
}

type SortState = { key: string; dir: DataTableSortDir } | null;

const DEFAULT_PAGE_SIZE = 25;

function textOf(value: unknown): string {
  if (value == null) return '';
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') return '';
  return String(value);
}

function compareValues(a: unknown, b: unknown): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  const as = textOf(a).trim();
  const bs = textOf(b).trim();
  const an = as === '' ? NaN : Number(as.replace(/,/g, ''));
  const bn = bs === '' ? NaN : Number(bs.replace(/,/g, ''));
  if (!Number.isNaN(an) && !Number.isNaN(bn)) return an - bn;
  return as.localeCompare(bs, undefined, { numeric: true, sensitivity: 'base' });
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'records';
}

function downloadCsv(name: string, rows: (string | number)[][]): void {
  if (typeof document === 'undefined') return;
  const body = rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const blob = new Blob([`\uFEFF${body}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name.endsWith('.csv') ? name : `${name}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function DataTable<T extends object>({
  columns,
  rows,
  rowKey = 'id' as keyof T,
  className,
  title,
  caption,
  ariaLabel,
  searchable = true,
  searchPlaceholder = 'Search records…',
  query: controlledQuery,
  onQueryChange,
  searchInToolbar = true,
  toolbar = true,
  toolsInPageBar = true,
  toolbarExtra,
  columnControl = true,
  densityToggle = true,
  defaultDense = false,
  pageSize = DEFAULT_PAGE_SIZE,
  pageSizeOptions = [10, 25, 50, 100],
  initialSort,
  selectable = false,
  bulkActions,
  onRowClick,
  stickyFirstColumn = false,
  totals,
  exportName,
  ownDownloads = false,
  reportOverride,
  exportSection = 'Reports',
  emptyMessage = 'No records found.',
  loading = false,
  loadingRows = 5,
  footerNote,
  viewKey,
}: DataTableProps<T>) {
  const [innerQuery, setInnerQuery] = useState('');
  const query = controlledQuery ?? innerQuery;
  const setQuery = onQueryChange ?? setInnerQuery;
  const [sort, setSort] = useState<SortState>(initialSort ?? null);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(pageSize > 0 ? pageSize : 0);
  const [dense, setDense] = useState(defaultDense);
  const [hiddenKeys, setHiddenKeys] = useState<Set<string>>(
    () => new Set(columns.filter(column => column.hidden).map(column => column.key)),
  );
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  /* Remembered layout and saved views (16 Dec 2026): each table keeps the
     employee's columns, sort, row height and page size, and named views can
     be saved and reapplied. Stored in this browser only. */
  const prefKey = useMemo(() => {
    const path = typeof window !== 'undefined' ? window.location.pathname : '';
    return 'dt:' + (viewKey || `${path}|${title || exportName || ariaLabel || 'table'}|${columns.map(c => c.key).join(',')}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewKey, title, exportName, ariaLabel, columns.map(c => c.key).join(',')]);
  type SavedView = { name: string; query: string; sort: SortState; hidden: string[]; dense: boolean; size: number };
  const [views, setViews] = useState<SavedView[]>([]);
  const [viewName, setViewName] = useState('');
  const prefsLoaded = useRef(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(prefKey) || 'null') as { sort?: SortState; hidden?: string[]; dense?: boolean; size?: number } | null;
      if (saved) {
        if (saved.sort !== undefined) setSort(saved.sort);
        if (Array.isArray(saved.hidden)) setHiddenKeys(new Set(saved.hidden.filter(k => columns.some(c => c.key === k))));
        if (typeof saved.dense === 'boolean') setDense(saved.dense);
        if (typeof saved.size === 'number' && saved.size >= 0) setSize(saved.size);
      }
      setViews(JSON.parse(localStorage.getItem(prefKey + ':views') || '[]'));
    } catch { /* preferences are optional */ }
    prefsLoaded.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefKey]);
  const prefWrites = useRef(0);
  useEffect(() => {
    if (!prefsLoaded.current) return;
    /* The first pass is the restored layout itself; only the employee's own changes are written. */
    if (prefWrites.current++ < 1) return;
    try { localStorage.setItem(prefKey, JSON.stringify({ sort, hidden: [...hiddenKeys], dense, size })); } catch { /* optional */ }
  }, [prefKey, sort, hiddenKeys, dense, size]);
  const storeViews = (next: SavedView[]) => { setViews(next); try { localStorage.setItem(prefKey + ':views', JSON.stringify(next)); } catch { /* optional */ } };
  const saveView = () => {
    const name = viewName.trim();
    if (!name) return;
    storeViews([...views.filter(v => v.name !== name), { name, query, sort, hidden: [...hiddenKeys], dense, size }]);
    setViewName('');
  };
  const applyView = (v: SavedView) => { setQuery(v.query); setSort(v.sort); setHiddenKeys(new Set(v.hidden)); setDense(v.dense); setSize(v.size); };
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const selectAllRef = useRef<HTMLInputElement>(null);
  const searchId = useId();

  const visible = columns.filter(column => !hiddenKeys.has(column.key));
  const columnCount = visible.length + (selectable ? 1 : 0);
  const visibleKeys = visible.map(column => column.key).join('|');

  const keyFor = (row: T, index: number): string => {
    if (typeof rowKey === 'function') return rowKey(row);
    const raw = (row as Record<string, unknown>)[String(rowKey)];
    return raw == null || raw === '' ? `row-${index}` : String(raw);
  };

  const valueOf = (row: T, column: DataTableColumn<T>): unknown =>
    column.value ? column.value(row) : (row as Record<string, unknown>)[column.key];

  const renderCell = (column: DataTableColumn<T>, row: T, index: number): React.ReactNode => {
    const value = valueOf(row, column);
    if (column.render) return column.render(value, row, index);
    if (typeof value === 'string' && /status/i.test(column.key)) {
      return <span className={styles.pill} data-tone={statusTone(value)}>{value}</span>;
    }
    return value as React.ReactNode;
  };

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter(row => visible.some(column => textOf(valueOf(row, column)).toLowerCase().includes(needle)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, query, visibleKeys]);

  const sorted = useMemo(() => {
    if (!sort) return filtered;
    const column = visible.find(item => item.key === sort.key);
    if (!column) return filtered;
    const direction = sort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => compareValues(valueOf(a, column), valueOf(b, column)) * direction);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, sort, visibleKeys]);

  /* On a Finance screen the action line owns the export pair, so this table
     hands it exactly the rows and columns the user is looking at. A table that
     is its own register joins that line as a second, named pair. */
  const hasReportScope = useReportScope();
  const inReportScope = hasReportScope && !ownDownloads;
  useFinanceReport(() => (reportOverride ? reportOverride() : tableReport()), inReportScope);
  useFinanceExtraReport(title || 'Register', () => tableReport(), Boolean(ownDownloads) && hasReportScope);

  const pages = size > 0 ? Math.max(1, Math.ceil(sorted.length / size)) : 1;
  const current = Math.min(page, pages);
  const offset = size > 0 ? (current - 1) * size : 0;
  const displayed = size > 0 ? sorted.slice(offset, offset + size) : sorted;

  useEffect(() => { setPage(1); }, [query, sort?.key, sort?.dir, size, rows.length]);

  const displayedKeys = displayed.map((row, index) => keyFor(row, offset + index));
  const selectedOnPage = displayedKeys.filter(key => selected.has(key)).length;
  const allOnPage = displayedKeys.length > 0 && selectedOnPage === displayedKeys.length;
  const someOnPage = selectedOnPage > 0 && !allOnPage;

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someOnPage;
  }, [someOnPage]);

  const toggleSort = (column: DataTableColumn<T>) => {
    if (column.sortable === false) return;
    setSort(previous => {
      if (previous?.key !== column.key) return { key: column.key, dir: 'asc' };
      return previous.dir === 'asc' ? { key: column.key, dir: 'desc' } : null;
    });
  };

  const toggleSelected = (key: string) => {
    setSelected(previous => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const togglePage = () => {
    setSelected(previous => {
      const next = new Set(previous);
      if (allOnPage) displayedKeys.forEach(key => next.delete(key));
      else displayedKeys.forEach(key => next.add(key));
      return next;
    });
  };

  const toggleColumn = (key: string) => {
    setHiddenKeys(previous => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else if (columns.filter(column => !next.has(column.key)).length > 1) next.add(key);
      return next;
    });
  };

  const tableReport = () => {
    const headers = visible.map(column => column.label);
    const body = sorted.map(row => visible.map(column => {
      if (column.csv) return column.csv(row) ?? '';
      const raw = valueOf(row, column);
      return raw == null || typeof raw === 'object' ? '' : (raw as string | number);
    }));
    return { title: title || exportName || ariaLabel || 'Records', headers, rows: body };
  };

  const exportCsv = () => {
    const report = tableReport();
    downloadCsv(slug(report.title), [report.headers, ...report.rows]);
  };

  const exportAs = async (format: 'xlsx' | 'pdf') => {
    setExportError('');
    setExporting(true);
    try {
      await downloadReportTable(tableReport(), format, exportSection);
    } catch {
      setExportError('The report could not be downloaded. Please try again.');
    } finally {
      setExporting(false);
    }
  };

  const bulkRows = rows.filter((row, index) => selected.has(keyFor(row, index)));
  const hasTotals = Boolean(totals && Object.keys(totals).length > 0);

  /* The register's own controls. On a screen with an action line they move up
     onto it, so the table starts at its header instead of a second toolbar.
     The first register on the page gets the line; the rest keep a toolbar. */
  const line = useTableToolsLine(toolsInPageBar);
  const hasPageBar = useHasPageActionBar();

  const showToolbar = toolbar && ((searchable && searchInToolbar) || columnControl || densityToggle
    || Boolean(exportName) || Boolean(toolbarExtra) || (Boolean(title) && !line));
  const options = Array.from(new Set([...pageSizeOptions, size].filter(value => value > 0))).sort((a, b) => a - b);

  const pageNumbers: number[] = [];
  const firstPage = Math.max(1, Math.min(current - 2, pages - 4));
  for (let p = firstPage; p <= Math.min(pages, firstPage + 4); p++) pageNumbers.push(p);

  const titlePill = title && (
    <div className={styles.title}>
      {title}
      <span className={styles.count}>{sorted.length}</span>
    </div>
  );

  const searchNode = searchable && searchInToolbar && (line ? (
    <input
      id={searchId}
      type="search"
      className="form-input pa-search"
      placeholder={searchPlaceholder}
      value={query}
      onChange={event => setQuery(event.target.value)}
      aria-label={searchPlaceholder}
    />
  ) : (
    <div className={styles.searchWrap}>
      <svg className={styles.searchIcon} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <circle cx="8.5" cy="8.5" r="5.5" />
        <path d="m12.8 12.8 4 4" strokeLinecap="round" />
      </svg>
      <input
        id={searchId}
        type="search"
        className={`form-input ${styles.searchInput}`}
        placeholder={searchPlaceholder}
        value={query}
        onChange={event => setQuery(event.target.value)}
        aria-label={searchPlaceholder}
      />
    </div>
  ));

  const toolsNode = (
    <>
      {toolbarExtra}
      {columnControl && (
        <details className={styles.menu}>
          <summary className={`btn btn-outline btn-sm ${styles.menuButton}`}>
            Columns
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
              <path d="m6 8 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </summary>
          <div className={styles.menuPanel}>
            <div className={styles.menuHead}>Visible columns</div>
            {columns.map(column => {
              const isVisible = !hiddenKeys.has(column.key);
              return (
                <label key={column.key} className={styles.menuRow}>
                  <input
                    type="checkbox"
                    checked={isVisible}
                    disabled={isVisible && visible.length === 1}
                    onChange={() => toggleColumn(column.key)}
                  />
                  <span>{column.label}</span>
                </label>
              );
            })}
          </div>
        </details>
      )}
      <details className={styles.menu} data-saved-views>
        <summary className={`btn btn-outline btn-sm ${styles.menuButton}`}>
          Views{views.length ? ` (${views.length})` : ''}
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <path d="m6 8 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </summary>
        <div className={styles.menuPanel}>
          <div className={styles.menuHead}>Saved views</div>
          {views.length === 0 && <div className={styles.menuRow} style={{ color: 'var(--muted, #6c7b80)' }}>No saved views yet</div>}
          {views.map(v => (
            <div key={v.name} className={styles.menuRow} style={{ justifyContent: 'space-between', gap: 8 }}>
              <button type="button" className="btn btn-secondary btn-xs" onClick={() => applyView(v)} title="Apply this view">{v.name}</button>
              <button type="button" className="btn btn-ghost btn-xs" aria-label={`Delete view ${v.name}`} onClick={() => storeViews(views.filter(x => x.name !== v.name))}>Delete</button>
            </div>
          ))}
          <div className={styles.menuHead}>Save the current view</div>
          <div className={styles.menuRow} style={{ gap: 6 }}>
            <input className="form-input" style={{ minWidth: 0, flex: 1, height: 30 }} placeholder="View name" aria-label="View name" value={viewName}
              onChange={e => setViewName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); saveView(); } }} maxLength={40} />
            <button type="button" className="btn btn-primary btn-xs" disabled={!viewName.trim()} onClick={saveView}>Save</button>
          </div>
        </div>
      </details>
      {densityToggle && (
        <button
          type="button"
          className={`btn btn-outline btn-sm ${styles.iconButton}`}
          onClick={() => setDense(value => !value)}
          aria-pressed={dense}
          title={dense ? 'Comfortable row height' : 'Compact row height'}
        >
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <path d="M4 6h12M4 10h12M4 14h12" strokeLinecap="round" />
          </svg>
          {dense ? 'Comfortable' : 'Compact'}
        </button>
      )}
      {/* The page's action line owns the download pair; a register that is its
          own report still carries one, named beside the page's. */}
      {!hasReportScope && (!hasPageBar || ownDownloads) && (
        <div className={line ? `${styles.exportGroup} pa-pair` : styles.exportGroup} data-report-downloads>
          <button type="button" className={`btn btn-excel btn-sm ${styles.iconButton}`} onClick={() => void exportAs('xlsx')}
            disabled={exporting || sorted.length === 0} title="Download this view as Excel"><FileSpreadsheet aria-hidden="true" />Excel</button>
          <button type="button" className={`btn btn-pdf btn-sm ${styles.iconButton}`} onClick={() => void exportAs('pdf')}
            disabled={exporting || sorted.length === 0} title="Download this view as PDF"><FileText aria-hidden="true" />PDF</button>
          <button type="button" className={`btn btn-outline btn-sm ${styles.iconButton}`} onClick={exportCsv}
            disabled={sorted.length === 0} title="Download CSV">CSV</button>
          {exportError && <span role="status" className={styles.exportNote}>{exportError}</span>}
        </div>
      )}
    </>
  );

  return (
    <div className={styles.root} data-erp-register>
      {showToolbar && line?.mount && createPortal(
        <>
          {!line.titled && titlePill}
          {searchNode}
          {toolsNode}
        </>,
        line.mount,
      )}
      {showToolbar && !line && (
        <div className={styles.toolbar}>
          {titlePill}
          {searchNode}
          <div className={styles.spacer} />
          {toolsNode}
        </div>
      )}

      {selectable && selected.size > 0 && (
        <div className={styles.bulkBar} role="status">
          <strong>{selected.size} selected</strong>
          {bulkActions?.(bulkRows)}
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setSelected(new Set())}>Clear</button>
        </div>
      )}

      <div
        className={`table-wrap ${styles.wrap} ${className || ''}`}
        data-sticky-header="true"
        data-table-design="custom"
        role="region"
        aria-label={ariaLabel || title || caption || 'Data table'}
        tabIndex={0}
        aria-busy={loading || undefined}
      >
        <table className={`${styles.table} ${dense ? styles.dense : ''} ${stickyFirstColumn ? styles.stickyFirst : ''}`} data-sticky-first={stickyFirstColumn || undefined}>
          {caption && <caption className={styles.caption}>{caption}</caption>}
          <thead>
            <tr>
              {selectable && (
                <th scope="col" className={styles.selectCell}>
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    checked={allOnPage}
                    onChange={togglePage}
                    aria-label={allOnPage ? 'Deselect all rows on this page' : 'Select all rows on this page'}
                  />
                </th>
              )}
              {visible.map(column => {
                const active = sort?.key === column.key;
                const sortable = column.sortable !== false;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    className={styles.th}
                    style={{ width: column.width, textAlign: column.align || 'left' }}
                    aria-sort={active ? (sort?.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                  >
                    {sortable ? (
                      <button
                        type="button"
                        className={`${styles.sortButton} ${active ? styles.sortActive : ''}`}
                        onClick={() => toggleSort(column)}
                        title={`Sort by ${column.label}`}
                      >
                        <span>{column.label}</span>
                        <span className={styles.sortIcon} aria-hidden="true">{active ? (sort?.dir === 'asc' ? '▲' : '▼') : '↕'}</span>
                      </button>
                    ) : (
                      <span>{column.label}</span>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {loading && Array.from({ length: loadingRows }).map((_, rowIndex) => (
              <tr key={`loading-${rowIndex}`} aria-hidden="true">
                {Array.from({ length: Math.max(columnCount, 1) }).map((__, cellIndex) => (
                  <td key={cellIndex}><span className={styles.skeleton} /></td>
                ))}
              </tr>
            ))}
            {!loading && displayed.map((row, index) => {
              const key = displayedKeys[index];
              const isSelected = selectable && selected.has(key);
              return (
                <tr
                  key={key}
                  aria-selected={selectable ? isSelected : undefined}
                  className={onRowClick ? styles.clickable : undefined}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                >
                  {selectable && (
                    <td className={styles.selectCell} onClick={event => event.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelected(key)}
                        aria-label={`Select row ${key}`}
                      />
                    </td>
                  )}
                  {visible.map(column => (
                    <td
                      key={column.key}
                      className={column.numeric ? styles.numeric : undefined}
                      style={{ textAlign: column.align || 'left' }}
                    >
                      {renderCell(column, row, offset + index)}
                    </td>
                  ))}
                </tr>
              );
            })}
            {!loading && displayed.length === 0 && (
              <tr>
                <td colSpan={Math.max(columnCount, 1)} className={styles.empty}>
                  {rows.length > 0 && query.trim() ? `No records match “${query.trim()}”.` : emptyMessage}
                </td>
              </tr>
            )}
          </tbody>
          {hasTotals && (
            <tfoot>
              <tr>
                {selectable && <td className={styles.selectCell} />}
                {visible.map((column, index) => (
                  <td
                    key={column.key}
                    className={column.numeric ? styles.numeric : undefined}
                    style={{ textAlign: column.align || 'left' }}
                  >
                    {totals?.[column.key] ?? (index === 0 ? 'Total' : null)}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {(size > 0 || footerNote) && sorted.length > 0 && (
        <div className={styles.footer}>
          <div className={styles.footerInfo} role="status">
            {size > 0
              ? `Showing ${offset + 1}–${Math.min(offset + size, sorted.length)} of ${sorted.length}`
              : `${sorted.length} record${sorted.length === 1 ? '' : 's'}`}
            {sorted.length !== rows.length ? ` (filtered from ${rows.length})` : ''}
            {footerNote}
          </div>
          {size > 0 && (
            <div className={styles.pagination}>
              <label className={styles.pageSize}>
                Rows
                <select
                  className="form-select"
                  value={size}
                  onChange={event => setSize(Number(event.target.value))}
                  aria-label="Rows per page"
                >
                  {options.map(option => <option key={option} value={option}>{option}</option>)}
                </select>
              </label>
              <nav className={styles.pageNav} aria-label="Pagination">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setPage(1)} disabled={current === 1} aria-label="First page">«</button>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setPage(current - 1)} disabled={current === 1} aria-label="Previous page">‹</button>
                {pageNumbers.map(number => (
                  <button
                    key={number}
                    type="button"
                    className={`btn btn-sm ${number === current ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => setPage(number)}
                    aria-current={number === current ? 'page' : undefined}
                    aria-label={`Page ${number}`}
                  >
                    {number}
                  </button>
                ))}
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setPage(current + 1)} disabled={current === pages} aria-label="Next page">›</button>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setPage(pages)} disabled={current === pages} aria-label="Last page">»</button>
              </nav>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default DataTable;
