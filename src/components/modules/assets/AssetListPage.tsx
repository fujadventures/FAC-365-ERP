'use client';

/* Shared list page for the Assets screens: head, breadcrumb, KPI deck, a table
   card with tabs/search/filters, a drawer and Excel/PDF exports. Each of the
   ten list screens is a config, not a copy (same idea as AdminConsole). */

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Activity, Download } from 'lucide-react';
import { apiJson } from '@/lib/api-client';
import { readTableReport } from '@/components/ui/ViewExport';
import { downloadReportTable } from '@/lib/report-export';
import {
  AssetButton, AssetChipSelect, AssetCrumbs, AssetHead, AssetKpis, AssetPager, AssetPill,
  AssetSearch, AssetTable, AssetTabs, useToast, type Kpi,
} from './AssetShell';
import AssetRecordDrawer, { type CommentRow, type HistoryRow } from './AssetRecordDrawer';
import { fmtDate, str, type AssetRow } from './types';
import './assets-prototype.css';

const PAGE_SIZE = 12;

export interface ListColumn {
  label: string;
  className?: string;
  render: (row: AssetRow) => ReactNode;
}

export interface ListFilter {
  label: string;
  get: (row: AssetRow) => string;
}

export interface ListPanel {
  title: string;
  sub: string;
  items?: { label: string; value: ReactNode }[];
  bars?: { label: string; value: number; max?: number; tone?: 'ok' | 'at' | 'cr' }[];
  empty?: string;
}

export interface ListConfig {
  icon: ReactNode;
  title: string;
  sub: string;
  /** GET endpoint that returns the records. */
  endpoint: string;
  /** Picks the record array out of the response. */
  rows: (data: Record<string, unknown>) => AssetRow[];
  kpis: (rows: AssetRow[]) => Kpi[];
  columns: ListColumn[];
  searchLabel: string;
  searchKeys: (row: AssetRow) => string;
  filters?: ListFilter[];
  tabs?: { id: string; label: string; test: (row: AssetRow) => boolean }[];
  detail: (row: AssetRow) => { label: string; value: ReactNode }[];
  detailTitle: (row: AssetRow) => string;
  detailTag: (row: AssetRow) => string;
  detailMeta?: (row: AssetRow) => string;
  note?: string;
  noteTone?: 'in' | 'at';
  panels?: (rows: AssetRow[]) => ListPanel[];
  kpiFilters?: Record<string, (row: AssetRow) => boolean>;
  widths?: string[];
  flow?: (row: AssetRow) => string[];
  statusOf?: (row: AssetRow) => string;
  /** Activity route entity: asset, request, work-order or the audit entity name. */
  activityEntity?: string;
  primary?: { label: string; onClick: () => void };
  secondary?: { label: string; onClick: () => void }[];
}

export default function AssetListPage({ config }: { config: ListConfig }) {
  const [raw, setRaw] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState('All');
  const [kpiFilter, setKpiFilter] = useState('all');
  const [showPanels, setShowPanels] = useState(true);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<AssetRow | null>(null);
  const [activity, setActivity] = useState<{ history: HistoryRow[]; comments: CommentRow[] }>({ history: [], comments: [] });
  const toast = useToast();
  const tableRoot = useRef<HTMLDivElement>(null);
  const endpoint = config.endpoint;
  const rowsOf = useRef(config.rows);
  rowsOf.current = config.rows;

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setBusy(true);
    setError('');
    try {
      setRaw(await apiJson<Record<string, unknown>>(endpoint));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load this screen.');
    } finally {
      setBusy(false);
    }
  }, [endpoint]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setPage(0); }, [query, tab, filters, raw, kpiFilter]);

  const rows = useMemo(() => (raw ? rowsOf.current(raw) : []), [raw]);

  const loadActivity = useCallback(async (row: AssetRow | null) => {
    if (!row) { setActivity({ history: [], comments: [] }); return; }
    const entity = config.activityEntity || 'asset';
    try {
      const data = await apiJson<{ audit?: AssetRow[]; history?: AssetRow[]; comments?: AssetRow[] }>(
        `/api/assets/activity?entity=${encodeURIComponent(entity)}&id=${encodeURIComponent(config.detailTag(row))}`,
      );
      setActivity({
        history: (data.audit ?? data.history ?? []).map(entry => ({
          title: str(entry.action) || 'Updated',
          meta: `${str(entry.actor || entry.user) || 'Assets'} · ${fmtDate(str(entry.createdAt || entry.date))}${str(entry.reason) ? ` · ${str(entry.reason)}` : ''}`,
        })),
        comments: (data.comments ?? []).map(entry => ({ id: str(entry.id), author: str(entry.author), text: str(entry.text), createdAt: str(entry.createdAt) })),
      });
    } catch { setActivity({ history: [], comments: [] }); }
  }, [config.activityEntity, config.detailTag]);

  useEffect(() => { void loadActivity(selected); }, [selected, loadActivity]);

  const tabs = useMemo(() => ([
    { id: 'All', label: 'All', count: rows.length },
    ...(config.tabs ?? []).map(entry => ({ id: entry.id, label: entry.label, count: rows.filter(entry.test).length })),
  ]), [rows, config.tabs]);

  const filterOptions = useMemo(() => (config.filters ?? []).map(filter => ({
    label: filter.label,
    values: [...new Set(rows.map(filter.get).filter(Boolean))].sort(),
  })), [rows, config.filters]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const activeTab = (config.tabs ?? []).find(entry => entry.id === tab);
    const kpiTest = kpiFilter !== 'all' ? config.kpiFilters?.[kpiFilter] : undefined;
    return rows.filter(row => {
      if (kpiTest && !kpiTest(row)) return false;
      if (activeTab && !activeTab.test(row)) return false;
      for (const filter of config.filters ?? []) {
        if (filters[filter.label] && filter.get(row) !== filters[filter.label]) return false;
      }
      if (!needle) return true;
      return config.searchKeys(row).toLowerCase().includes(needle);
    });
  }, [rows, query, tab, filters, config.tabs, config.filters, config.searchKeys, kpiFilter, config.kpiFilters]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pages - 1);
  const visible = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  async function exportTable(format: 'xlsx' | 'pdf') {
    const report = readTableReport(tableRoot.current, config.title);
    if (!report) { toast.show('There is no table to export yet.'); return; }
    try {
      await downloadReportTable(report, format, 'Assets');
      toast.show(format === 'pdf' ? 'PDF downloaded.' : 'Excel file downloaded.');
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Export failed.');
    }
  }

  async function addComment(text: string) {
    if (!selected) return;
    const entity = config.activityEntity || 'asset';
    try {
      await apiJson('/api/assets/activity', { method: 'POST', body: JSON.stringify({ entity, id: config.detailTag(selected), text }) });
      toast.show('Comment posted.');
      await loadActivity(selected);
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Could not post the comment.');
    }
  }

  const kpiItems = config.kpis(rows).map(item => (
    item.filterKey && config.kpiFilters?.[item.filterKey]
      ? { ...item, active: kpiFilter === item.filterKey, onClick: () => setKpiFilter(current => current === item.filterKey ? 'all' : String(item.filterKey)) }
      : item
  ));
  const panels = config.panels ? config.panels(rows) : [];

  return (
    <div className="assetp">
      <AssetHead
        icon={config.icon}
        title={config.title}
        sub={config.sub}
        busy={busy}
        onCustomize={config.panels ? () => { setShowPanels(value => !value); toast.show(showPanels ? 'Panels hidden.' : 'Panels shown.'); } : undefined}
        onRefresh={() => { void load(); toast.show('Refreshed.'); }}
        onExcel={() => void exportTable('xlsx')}
        onPdf={() => void exportTable('pdf')}
      />
      <AssetCrumbs current={config.title} />

      {error && <p className="rnote at"><Activity size={16} aria-hidden="true" /><span>{error}</span></p>}
      {config.note && <p className={`rnote ${config.noteTone || 'in'}`}><Activity size={16} aria-hidden="true" /><span>{config.note}</span></p>}

      <AssetKpis items={kpiItems} />

      {showPanels && panels.length > 0 && (
        <section className="rgrid" style={{ '--c': 2 } as CSSProperties}>
          {panels.map(panel => (
            <article className="pn" key={panel.title}>
              <header className="ph">
                <span className="pic">{config.icon}</span>
                <div><h3>{panel.title}</h3><p>{panel.sub}</p></div>
              </header>
              {panel.items && panel.items.length > 0 && (
                <dl className="dlg">
                  {panel.items.map((item, index) => (
                    <div key={`${item.label}-${index}`} style={{ display: 'contents' }}>
                      <dt>{item.label}</dt><dd>{item.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {panel.bars?.map(bar => {
                const max = bar.max || Math.max(...(panel.bars ?? []).map(entry => entry.value), 1);
                return (
                  <div className="hbar" key={bar.label}>
                    <span>{bar.label}</span>
                    <div><i className={bar.tone || 'ok'} style={{ width: `${Math.round((bar.value / max) * 100)}%` }} /></div>
                    <b>{bar.value}</b>
                  </div>
                );
              })}
              {!panel.items?.length && !panel.bars?.length && <p className="muted">{panel.empty || 'Nothing recorded yet.'}</p>}
            </article>
          ))}
        </section>
      )}

      <article className="pn tp" ref={tableRoot}>
        <header className="ph">
          <span className="pic">{config.icon}</span>
          <div><h3>{config.title}</h3><p>Click a row to open it</p></div>
          <div className="pa"><span className="pill nu">{rows.length} records</span></div>
        </header>

        {config.tabs && <AssetTabs tabs={tabs} value={tab} onChange={setTab} />}

        <div className="tb">
          <AssetSearch value={query} onChange={setQuery} label={config.searchLabel} />
          {(config.filters ?? []).map((filter, index) => (
            <AssetChipSelect
              key={filter.label}
              label={filter.label}
              value={filters[filter.label] || 'All'}
              options={filterOptions[index]?.values ?? []}
              onChange={value => setFilters(current => ({ ...current, [filter.label]: value }))}
            />
          ))}
          <span className="sp" />
          {(config.secondary ?? []).map(action => (
            <AssetButton key={action.label} size="xs" onClick={action.onClick}>{action.label}</AssetButton>
          ))}
          <AssetButton size="xs" icon={<Download size={15} aria-hidden="true" />} onClick={() => void exportTable('xlsx')}>Export</AssetButton>
          {config.primary && <AssetButton size="xs" variant="primary" onClick={config.primary.onClick}>{config.primary.label}</AssetButton>}
        </div>

        <AssetTable
          head={config.columns.map(column => ({ label: column.label, className: column.className }))}
          widths={config.widths}
          empty={!visible.length}
        >
          {visible.map((row, index) => (
            <tr key={str(row.id) || index} onClick={() => setSelected(row)} tabIndex={0} onKeyDown={event => { if (event.key === 'Enter') setSelected(row); }}>
              {config.columns.map(column => <td key={column.label} className={column.className}>{column.render(row)}</td>)}
            </tr>
          ))}
        </AssetTable>

        {visible.length > 0 && (
          <AssetPager
            from={safePage * PAGE_SIZE + 1}
            to={safePage * PAGE_SIZE + visible.length}
            total={filtered.length}
            page={safePage}
            pages={pages}
            onPage={setPage}
          />
        )}

        <p className="foot">{config.title} · FAC 360 Enterprise ERP · ERP page <code>/assets/{config.endpoint.split('/').pop()}</code></p>
      </article>

      <AssetRecordDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        reference={selected ? config.detailTag(selected) : ''}
        title={selected ? config.detailTitle(selected) : ''}
        pill={selected ? <AssetPill status={config.statusOf ? config.statusOf(selected) : str(selected.status) || '—'} /> : null}
        flow={selected && config.flow ? config.flow(selected) : []}
        status={selected ? (config.statusOf ? config.statusOf(selected) : str(selected.status)) : ''}
        details={selected ? config.detail(selected) : []}
        documents={[]}
        history={activity.history}
        comments={activity.comments}
        onComment={config.activityEntity ? addComment : undefined}
      />

      {toast.node}
    </div>
  );
}

/** A drawer row helper so page configs stay terse. */
export const detailValue = (value: unknown): string => (str(value) || '—');
