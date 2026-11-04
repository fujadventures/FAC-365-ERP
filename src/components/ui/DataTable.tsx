'use client';
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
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
  searchable?: boolean;
  searchPlaceholder?: string;
  toolbar?: boolean;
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
  toolbar = true,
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
  emptyMessage = 'No records found.',
  loading = false,
  loadingRows = 5,
  footerNote,
}: DataTableProps<T>) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortState>(initialSort ?? null);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(pageSize > 0 ? pageSize : 0);
  const [dense, setDense] = useState(defaultDense);
  const [hiddenKeys, setHiddenKeys] = useState<Set<string>>(
    () => new Set(columns.filter(column => column.hidden).map(column => column.key)),
  );
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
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

  const exportCsv = () => {
    if (!exportName) return;
    const header = visible.map(column => column.label);
    const body = sorted.map(row => visible.map(column => {
      if (column.csv) return column.csv(row) ?? '';
      const raw = valueOf(row, column);
      return raw == null || typeof raw === 'object' ? '' : (raw as string | number);
    }));
    downloadCsv(exportName, [header, ...body]);
  };

  const bulkRows = rows.filter((row, index) => selected.has(keyFor(row, index)));
  const hasTotals = Boolean(totals && Object.keys(totals).length > 0);
  const showToolbar = toolbar && (searchable || columnControl || densityToggle || Boolean(exportName) || Boolean(toolbarExtra) || Boolean(title));
  const options = Array.from(new Set([...pageSizeOptions, size].filter(value => value > 0))).sort((a, b) => a - b);

  const pageNumbers: number[] = [];
  const firstPage = Math.max(1, Math.min(current - 2, pages - 4));
  for (let p = firstPage; p <= Math.min(pages, firstPage + 4); p++) pageNumbers.push(p);

  return (
    <div className={styles.root}>
      {showToolbar && (
        <div className={styles.toolbar}>
          {title && (
            <div className={styles.title}>
              {title}
              <span className={styles.count}>{sorted.length}</span>
            </div>
          )}
          {searchable && (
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
          )}
          <div className={styles.spacer} />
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
          {exportName && (
            <button type="button" className={`btn btn-outline btn-sm ${styles.iconButton}`} onClick={exportCsv} title="Download CSV">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                <path d="M10 3v9m0 0 3.5-3.5M10 12 6.5 8.5M4 15.5h12" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Export
            </button>
          )}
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
                      {column.render ? column.render(valueOf(row, column), row, offset + index) : (valueOf(row, column) as React.ReactNode)}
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
