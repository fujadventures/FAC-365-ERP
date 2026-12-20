'use client';

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { inPeriod, PERIODS, refreshData, yearsOf, type PeriodId } from '@/lib/data-refresh';
import { downloadReportTable } from '@/lib/report-export';
import Icon from './icons';
import type { Column, PageConfig, Tone } from './types';

/*
 * The one layout for rebuilt pages. Markup and class names come from the
 * approved prototype (`_build/build.py`: head, kpi_row, toolbar, tabs_bar,
 * table, drawer, form_modal) and the behaviour from `assets/v2.js`, but the
 * data and the actions are the ERP's own.
 *
 * The page must be rendered inside `ProtoV2`, which supplies the prototype
 * stylesheet in a shadow root.
 */

const money = (n: number) => 'AED ' + Math.round(n).toLocaleString('en-US');

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('') || '—';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** `2026-12-11` or `2026-12-11 09:12` -> `11 Dec 2026`. */
const dmy = (value: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return value || '—';
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
};

export function cellText<T>(col: Column<T>, row: T): string {
  if (col.value) return col.value(row);
  const raw = (row as unknown as Record<string, unknown>)[col.key];
  if (raw === undefined || raw === null || raw === '') return '—';
  if (col.kind === 'money') return money(Number(raw));
  if (col.kind === 'date') return dmy(String(raw));
  return String(raw);
}

function drawBar(label: string, n: number, max: number, tone: Tone) {
  const width = max > 0 ? Math.max(4, Math.round((n / max) * 100)) : 0;
  return (
    <div className="hbar" key={label}>
      <span>{label}</span>
      <div><i className={tone} style={{ width: `${width}%` }} /></div>
      <b>{n}</b>
    </div>
  );
}

/** Horizontal bars panel, matching the prototype's `.pn` + `.hbar` block. */
export function BarsPanel({ title, sub, icon, items }: {
  title: string;
  sub: string;
  icon: Parameters<typeof Icon>[0]['name'];
  items: { label: string; value: number; tone?: Tone }[];
}) {
  const max = Math.max(...items.map(i => i.value), 0);
  return (
    <article className="pn">
      <header className="ph">
        <span className="pic"><Icon name={icon} size={19} /></span>
        <div><h3>{title}</h3><p>{sub}</p></div>
      </header>
      {items.map(i => drawBar(i.label, i.value, max, i.tone || 'ok'))}
    </article>
  );
}

/** Tiles are narrow: amounts of 100,000 and more show as AED 500K / AED 1.2M (full value on hover). */
export function compactTileValue(value: unknown): string {
  const text = String(value ?? '');
  const m = text.match(/^(AED|USD|EUR)\s?([\d,\u200b]+(?:\.\d+)?)$/);
  if (!m) return text;
  const n = Number(m[2].replace(/[,\u200b]/g, ''));
  if (!Number.isFinite(n) || Math.abs(n) < 100000) return text.replace(/\.00$/, '');
  const short = Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M' : Math.round(n / 1e3) + 'K';
  return m[1] + ' ' + short;
}

export default function PageV2<T>({ config, rows, loading, error }: {
  config: PageConfig<T>;
  rows: T[];
  loading?: boolean;
  error?: string;
}) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState('All');
  const [openId, setOpenId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<'d' | 'f' | 'h' | 'c'>('d');
  const [formOpen, setFormOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [formErrors, setFormErrors] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState('');
  const [toastTimer, setToastTimer] = useState<ReturnType<typeof setTimeout> | null>(null);

  const say = (msg: string) => {
    setToast(msg);
    if (toastTimer) clearTimeout(toastTimer);
    setToastTimer(setTimeout(() => setToast(''), 2600));
  };

  const colKey = `pv2-cols:${config.title}`;
  const [hiddenCols, setHiddenCols] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(colKey) || '[]'); } catch { return []; } });
  const [customize, setCustomize] = useState(false);
  const toggleCol = (key: string) => setHiddenCols(prev => {
    const next = prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key];
    try { localStorage.setItem(colKey, JSON.stringify(next)); } catch { /* preference only */ }
    return next;
  });
  const allColumns = useMemo(() => config.columns.filter(c => !c.hidden), [config.columns]);
  const columns = useMemo(() => allColumns.filter(c => c.kind === 'status' || !hiddenCols.includes(c.key)), [allColumns, hiddenCols]);
  const [comment, setComment] = useState('');
  /* Reporting period and fiscal year filter the whole page (KPIs, tabs, list, exports). */
  const dateCol = useMemo(() => config.columns.find(c => c.kind === 'date'), [config.columns]);
  const dateOf = useMemo(() => config.dateOf ?? (dateCol ? (r: T) => String((r as unknown as Record<string, unknown>)[dateCol.key] ?? '') : undefined), [config.dateOf, dateCol]);
  const [period, setPeriod] = useState<PeriodId>('all');
  const [year, setYear] = useState('all');
  const years = useMemo(() => (dateOf ? yearsOf(rows.map(dateOf)) : []), [rows, dateOf]);
  const scoped = useMemo(() => (dateOf ? rows.filter(r => inPeriod(dateOf(r), period, year)) : rows), [rows, dateOf, period, year]);
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number>(() => Date.now());
  useEffect(() => { setUpdatedAt(Date.now()); }, [rows]);
  const refresh = async () => {
    setRefreshing(true);
    try { setUpdatedAt(await refreshData(config.onRefresh)); say('Data reloaded from the server'); }
    finally { setRefreshing(false); }
  };
  const hhmm = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' });

  const kpis = useMemo(() => config.kpis(scoped), [config, scoped]);
  const tabs = config.tabs ?? [];
  const tabCount = (label: string) =>
    label === 'All' ? scoped.length : scoped.filter(r => tabs.find(t => t.label === label)?.match?.(r) ?? false).length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scoped.filter(row => {
      const active = tabs.find(t => t.label === tab);
      if (tab !== 'All' && active?.match && !active.match(row)) return false;
      if (!q) return true;
      const text = config.searchText
        ? config.searchText(row)
        : columns.map(c => cellText(c, row)).join(' ');
      return text.toLowerCase().includes(q);
    });
  }, [scoped, tab, query, tabs, config, columns]);

  const open = openId ? rows.find(r => config.idOf(r) === openId) ?? null : null;
  /** What the design calls this record; the stored status may have another name. */
  const stageText = (row: T) => config.stageOf?.(row) ?? config.statusOf(row);

  /* Excel and PDF carry exactly what is on screen: the period, year, tab and search applied, every matching row (not one page). */
  const exportReport = async (format: 'xlsx' | 'pdf') => {
    const periodLabel = PERIODS.find(p => p.id === period)?.en ?? 'All time';
    const moneyCols = columns.map(c => c.kind === 'money');
    const totals = moneyCols.some(Boolean)
      ? columns.map((c, i) => i === 0 ? `Total (${filtered.length})` : c.kind === 'money'
        ? money(filtered.reduce((n, r) => n + (Number((r as unknown as Record<string, unknown>)[c.key]) || 0), 0)) : '')
      : undefined;
    try {
      await downloadReportTable({
        title: config.title,
        subtitle: config.purpose,
        headers: columns.map(c => c.label),
        rows: filtered.map(r => columns.map(c => cellText(c, r))),
        totals,
        aligns: columns.map(c => (c.kind === 'money' || c.kind === 'num') ? 'right' : 'left'),
        meta: [
          { label: 'Reporting period', value: periodLabel },
          { label: 'Fiscal year', value: year === 'all' ? 'All years' : year },
          { label: 'View', value: tab },
          ...(query.trim() ? [{ label: 'Search', value: query.trim() }] : []),
          { label: 'Records', value: String(filtered.length) },
        ],
        summary: kpis.slice(0, 4).map(k => ({ label: k.label, value: k.value })),
      }, format, config.reportSection ?? config.home?.label ?? 'Finance');
      say(format === 'pdf' ? 'PDF report downloaded' : 'Excel file downloaded');
    } catch {
      say('The file could not be created. Please try again.');
    }
  };

  const submitForm = () => {
    if (!config.form) return;
    const bad: Record<string, boolean> = {};
    for (const section of config.form.sections) {
      for (const field of section.fields) {
        if (field.required && !String(values[field.name] ?? '').trim()) bad[field.name] = true;
      }
    }
    setFormErrors(bad);
    if (Object.keys(bad).length) return;
    config.form.onSubmit(values);
    setValues({});
    setFormOpen(false);
    say(config.form.flowNote ? `Submitted — now with ${config.form.flowNote}` : 'Saved');
  };

  return (
    <>
      <section className="head">
        <div className="ht">
          <span className="hic"><Icon name={config.icon} size={26} sw={1.7} /></span>
          <div>
            <h1>{config.title}</h1>
            <p>{config.purpose}</p>
          </div>
        </div>
        <div className="hf hact">
          <button className="btn btn-secondary" aria-expanded={customize} onClick={() => setCustomize(v => !v)}><Icon name="grid" />Customise</button>
          <button className="btn btn-secondary" disabled={refreshing} aria-busy={refreshing} onClick={() => void refresh()} title={`Updated ${hhmm(updatedAt)}`}><Icon name="refresh" />{refreshing ? 'Refreshing…' : 'Refresh'}</button>
          <div className="btn-group">
            <button className="btn btn-excel" onClick={() => void exportReport('xlsx')}><Icon name="file" size={18} />Excel</button>
            <button className="btn btn-pdf" onClick={() => void exportReport('pdf')}><Icon name="file" size={18} />PDF</button>
          </div>
        </div>
      </section>

      {customize ? (
        <div className="rnote in" role="group" aria-label="Choose columns">
          <Icon name="grid" />
          <span><b>Columns shown:</b>{' '}
            {allColumns.filter(c => c.kind !== 'status').map(c => (
              <label key={c.key} style={{ marginInlineEnd: 14, whiteSpace: 'nowrap', cursor: 'pointer' }}>
                <input type="checkbox" checked={!hiddenCols.includes(c.key)} onChange={() => toggleCol(c.key)} /> {c.label}
              </label>
            ))}
          </span>
        </div>
      ) : null}

      <div className="hbar2">
        <div className="crumb2">
          <Icon name="home" size={14} />
          <a href={config.home?.href ?? '/finance'}>{config.home?.label ?? 'Finance'}</a>
          <Icon name="right" size={13} />
          <b>{config.crumb}</b>
        </div>
        <div className="hfil">
          <label className="sel"><small>Reporting period</small>
            <span><Icon name="cal" />
              <select aria-label="Reporting period" value={period} disabled={!dateOf} title={dateOf ? undefined : 'This list has no dates to filter on'} onChange={e => setPeriod(e.target.value as PeriodId)}>
                {PERIODS.map(p => <option key={p.id} value={p.id}>{p.en}</option>)}
              </select>
              <Icon name="down" size={15} /></span>
          </label>
          <label className="sel"><small>Fiscal year</small>
            <span><Icon name="layers" />
              <select aria-label="Fiscal year" value={year} disabled={!dateOf} onChange={e => setYear(e.target.value)}>
                <option value="all">All years</option>
                {years.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
              <Icon name="down" size={15} /></span>
          </label>
          <small className="upd" aria-live="polite">Updated {hhmm(updatedAt)}{period !== 'all' || year !== 'all' ? ` · ${scoped.length} of ${rows.length} records in period` : ''}</small>
        </div>
      </div>

      <section className="row k6row" style={{ '--n': kpis.length, '--kc': kpis.length <= 6 ? kpis.length : Math.ceil(kpis.length / 2) } as CSSProperties} aria-label="Key indicators">
        {kpis.map(kpi => {
          const tone = kpi.tone || 'ok';
          return (
            <div
              key={kpi.label}
              className={`pn k6${kpi.tab && kpi.tab === tab ? ' on' : ''}`}
              role="button"
              tabIndex={0}
              aria-label={`${kpi.label}: ${kpi.value}`}
              onClick={() => kpi.tab && setTab(kpi.tab === tab ? 'All' : kpi.tab)}
              onKeyDown={e => { if (e.key === 'Enter' && kpi.tab) setTab(kpi.tab === tab ? 'All' : kpi.tab); }}
            >
              <div className="k6t">
                <span className={`li ${tone}`}><Icon name={kpi.icon || 'grid'} /></span>
                <i className={`k6d ${tone}`} />
              </div>
              <div className="k6l">{kpi.label}</div>
              <div className="k6v" title={String(kpi.value)}>{compactTileValue(kpi.value)}</div>
              <div className="yoy" title={typeof kpi.note === 'string' ? kpi.note : undefined}>{kpi.note}</div>
            </div>
          );
        })}
      </section>

      {config.note ? <p className="rnote in"><Icon name="info" /><span>{config.note}</span></p> : null}
      {(config.notes ?? []).map((n, i) => <p key={i} className={`rnote ${n.tone || 'in'}`}><Icon name="info" /><span>{n.text}</span></p>)}
      {config.panels ? <section className="rgrid" style={{ '--c': 2 } as CSSProperties}>{config.panels(rows)}</section> : null}

      <article className="pn tp">
        <header className="ph">
          <span className="pic"><Icon name={config.icon} size={19} /></span>
          <div>
            <h3>{config.listTitle || config.title}</h3>
            <p>{config.listSub || 'Click a row to open it'}</p>
          </div>
        </header>

        {tabs.length ? (
          <div className="tabs2" role="tablist">
            {['All', ...tabs.map(t => t.label)].map(label => (
              <button
                key={label}
                className={label === tab ? 'on' : ''}
                data-tab={label}
                role="tab"
                aria-selected={label === tab}
                onClick={() => setTab(label)}
              >
                {label}<b>{tabCount(label)}</b>
              </button>
            ))}
          </div>
        ) : null}

        <div className="tb">
          <label className="ts">
            <Icon name="search" size={15} />
            <input
              type="search"
              placeholder="Search…"
              aria-label={`Search ${config.title}`}
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
          </label>
          {/* Filter chips and the Filters/Export buttons were removed (Dec 2026): they only showed a message, and Export did the same as Excel in the page head. */}
          <span className="sp" />
          {(config.extraButtons ?? []).filter(b => !(config.onCreate && b.label.trim().toLowerCase() === (config.createLabel || 'New').trim().toLowerCase())).map(b => (
            <button key={b.label} className="btn btn-secondary btn-xs" disabled={!!b.disabledReason} title={b.disabledReason}
              onClick={() => {
                if (b.preset) { setValues(b.preset); setFormErrors({}); setFormOpen(true); return; }
                if (b.run) b.run({ query, tab });
              }}>
              {b.icon ? <Icon name={b.icon} size={15} /> : null}{b.label}
            </button>
          ))}
          {config.onCreate ? (
            <button className="btn btn-primary btn-xs" onClick={() => { setValues({}); setFormErrors({}); config.onCreate?.(); setFormOpen(true); }}>
              <Icon name="plus" size={15} />{config.createLabel || 'New'}
            </button>
          ) : null}
        </div>

        {error ? <p className="rnote cr"><Icon name="alert" /><span>{error}</span></p> : null}

        {loading ? (
          <div className="empty"><b>Loading records…</b></div>
        ) : (
          <>
          <div className="tw">
            <table className="t">
              <thead>
                <tr>
                  {columns.map(col => (
                    <th key={col.key} className={col.kind === 'money' || col.kind === 'num' ? 'r' : undefined}>{col.label}</th>
                  ))}
                  <th className="ra"><span className="sr">Open</span></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(row => {
                  const status = config.statusOf(row);
                  return (
                    <tr
                      key={config.idOf(row)}
                      data-i={config.idOf(row)}
                      data-st={status}
                      tabIndex={0}
                      onClick={() => { setOpenId(config.idOf(row)); setDrawerTab('d'); }}
                      onKeyDown={e => { if (e.key === 'Enter') { setOpenId(config.idOf(row)); setDrawerTab('d'); } }}
                    >
                      {columns.map(col => {
                        if (col.kind === 'status') {
                          const tone = col.tone?.(row) ?? config.statusTone?.[status] ?? 'nu';
                          return <td key={col.key}><span className={`pill ${tone}`}>{cellText(col, row)}</span></td>;
                        }
                        if (col.kind === 'person') {
                          const name = cellText(col, row);
                          return name === '—'
                            ? <td key={col.key}>{name}</td>
                            : <td key={col.key} className="b"><span className="avs">{initials(name)}</span>{name}</td>;
                        }
                        if (col.kind === 'ref') return <td key={col.key} className="ref">{cellText(col, row)}</td>;
                        if (col.kind === 'money' || col.kind === 'num') return <td key={col.key} className="r">{cellText(col, row)}</td>;
                        if (col.kind === 'progress') {
                          const n = Number(cellText(col, row).replace(/[^\d.]/g, '')) || 0;
                          return <td key={col.key}><span className="pgb"><i style={{ width: `${n}%` }} /></span><span className="pgv">{n}%</span></td>;
                        }
                        return <td key={col.key}>{cellText(col, row)}</td>;
                      })}
                      <td className="ra"><button className="rbtn" aria-label="Open record"><Icon name="right" size={15} /></button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {filtered.length === 0 ? (
            /* The design keeps the table header and shows this under it. */
            <div className="empty">
              <Icon name="search" size={22} />
              <b>{rows.length ? 'No records match' : (config.emptyText || 'No records yet')}</b>
              <span>{rows.length ? 'Change the search or the filters.' : 'New records appear here as soon as they are saved.'}</span>
            </div>
          ) : null}
          </>
        )}

        <div className="pg2">
          <span data-count>Showing {filtered.length} of {rows.length}</span>
          <div>
            <button className="btn btn-secondary btn-xs" aria-label="Previous page" disabled><Icon name="left" size={15} /></button>
            <b>1</b>
            <button className="btn btn-secondary btn-xs" aria-label="Next page" disabled><Icon name="right" size={15} /></button>
          </div>
        </div>
      </article>

      {open ? (
        <div className="ov dr" onClick={e => { if (e.target === e.currentTarget) setOpenId(null); }}>
          <aside className="drw" role="dialog" aria-modal="true" aria-labelledby="drh">
            <header>
              <div>
                <small>{config.detailRef ? config.detailRef(open) : config.idOf(open)}</small>
                <h2 id="drh">{config.detailTitle?.(open) ?? cellText(columns[1] ?? columns[0], open)}</h2>
                <div><span className={`pill ${config.statusTone?.[stageText(open)] ?? 'nu'}`}>{stageText(open)}</span></div>
              </div>
              <button className="xb" aria-label="Close" onClick={() => setOpenId(null)}><Icon name="x" size={18} /></button>
            </header>

            {config.flow?.length ? (
              <ol className="wfs">
                {config.flow.map((stage, i) => {
                  const at = config.flow?.indexOf(stageText(open)) ?? -1;
                  const cls = at < 0 ? '' : i < at ? 'done' : i === at ? 'cur' : '';
                  return <li key={stage} className={cls}><i>{cls === 'done' ? '✓' : i + 1}</i>{stage}</li>;
                })}
              </ol>
            ) : null}

            <div className="tabs2 dtabs" role="tablist">
              <button className={drawerTab === 'd' ? 'on' : ''} onClick={() => setDrawerTab('d')}>Details</button>
              <button className={drawerTab === 'f' ? 'on' : ''} onClick={() => setDrawerTab('f')}>Documents{config.documents?.(open).length ? <b>{config.documents(open).length}</b> : null}</button>
              <button className={drawerTab === 'h' ? 'on' : ''} onClick={() => setDrawerTab('h')}>History</button>
              {config.comments ? <button className={drawerTab === 'c' ? 'on' : ''} onClick={() => setDrawerTab('c')}>Comments{config.comments(open).length ? <b>{config.comments(open).length}</b> : null}</button> : null}
            </div>

            <div className="dbody">
              <section hidden={drawerTab !== 'd'}>
                <dl className="dlg">
                  <div className="sec">Summary</div>
                  {columns.slice(1).map(col => (
                    <div key={col.key} style={{ display: 'contents' }}>
                      <dt>{col.label}</dt>
                      <dd>{cellText(col, open)}</dd>
                    </div>
                  ))}
                  {config.more?.(open).length ? (
                    <>
                      <div className="sec">More details</div>
                      {config.more(open).map(([label, value]) => (
                        <div key={label} style={{ display: 'contents' }}>
                          <dt>{label}</dt><dd>{value}</dd>
                        </div>
                      ))}
                    </>
                  ) : null}
                </dl>
              </section>

              <section hidden={drawerTab !== 'f'}>
                {config.documents?.(open).length ? (
                  <ul className="ls">
                    {config.documents(open).map(doc => (
                      <li key={doc.name}>
                        <span className="li in"><Icon name="file" size={17} /></span>
                        <div className="lt"><strong>{doc.name}</strong><small>{doc.meta}</small></div>
                        {doc.href ? <a className="btn btn-secondary btn-xs" href={doc.href} download={doc.name}><Icon name="download" size={15} />Download</a> : null}
                      </li>
                    ))}
                  </ul>
                ) : <p className="muted">No documents yet.</p>}
              </section>

              <section hidden={drawerTab !== 'h'}>
                {config.history?.(open).length ? (
                  <ul className="hist">
                    {config.history(open).map((h, i) => (
                      <li key={i}><i /><div><b>{h.title}</b><small>{h.meta}</small></div></li>
                    ))}
                  </ul>
                ) : <p className="muted">No history yet.</p>}
              </section>
              {config.comments ? (
                <section hidden={drawerTab !== 'c'}>
                  {config.comments(open).map((c, i) => (
                    <div className="cm" key={i}>
                      <span className="avs">{initials(c.who)}</span>
                      <div><b>{c.who}</b><small>{c.when}</small><p>{c.text}</p></div>
                    </div>
                  ))}
                  {config.onComment ? (
                    <div className="cmi">
                      <textarea rows={2} placeholder="Write a comment… use @ to mention" aria-label="Comment" value={comment} onChange={e => setComment(e.target.value)} />
                      <button className="btn btn-primary btn-xs" disabled={!comment.trim()}
                        onClick={() => { config.onComment?.(open, comment.trim()); setComment(''); say('Comment posted'); }}>Post</button>
                    </div>
                  ) : null}
                </section>
              ) : null}
            </div>

            {config.actions?.filter(a => a.show?.(open) ?? true).length || config.onEdit ? (
              <footer>
                {config.onEdit ? <button className="btn btn-secondary" onClick={() => { config.onEdit?.(open); setOpenId(null); }}>Edit</button> : null}
                <span className="sp" />
                {(config.actions ?? []).filter(a => a.show?.(open) ?? true).map(action => (
                  <button
                    key={action.label}
                    className={`btn ${action.tone === 'danger' ? 'btn-secondary dng' : action.tone === 'primary' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => { action.run(open); setOpenId(null); }}
                  >
                    {action.label}
                  </button>
                ))}
              </footer>
            ) : null}
          </aside>
        </div>
      ) : null}

      {formOpen && config.form ? (
        <div className="ov" onClick={e => { if (e.target === e.currentTarget) setFormOpen(false); }}>
          <form
            className="mdl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mdlh"
            noValidate
            onSubmit={e => { e.preventDefault(); submitForm(); }}
          >
            <header>
              <h2 id="mdlh">{config.form.title}</h2>
              <button type="button" className="xb" aria-label="Close" onClick={() => setFormOpen(false)}><Icon name="x" size={18} /></button>
            </header>
            <div className="mb">
              {config.form.sections.map(section => (
                <fieldset key={section.legend}>
                  <legend>{section.legend}</legend>
                  <div className="fg">
                    {section.fields.map(field => {
                      const id = `f-${field.name}`;
                      const bad = formErrors[field.name];
                      return (
                        <div key={field.name} className={`ff${field.wide ? ' wide' : ''}${bad ? ' bad' : ''}`}>
                          <label htmlFor={id}>{field.label}{field.required ? <em aria-hidden="true">*</em> : null}</label>
                          {field.kind === 'select' ? (
                            <select id={id} value={values[field.name] ?? ''} onChange={e => setValues(v => ({ ...v, [field.name]: e.target.value }))}>
                              <option value="">Select…</option>
                              {(field.options ?? []).map(o => <option key={o} value={o}>{o}</option>)}
                            </select>
                          ) : field.kind === 'textarea' ? (
                            <textarea id={id} rows={3} value={values[field.name] ?? ''} onChange={e => setValues(v => ({ ...v, [field.name]: e.target.value }))} />
                          ) : field.kind === 'file' ? (
                            <>
                            <label className="drop" htmlFor={id}>
                              <Icon name="upload" size={18} />
                              <span>Drop files or <u>browse</u></span>
                              <small>PDF, JPG, PNG · up to 10 MB</small>
                              <input id={id} type="file" multiple hidden accept=".pdf,.jpg,.jpeg,.png"
                                onChange={async e => {
                                  /* Files travel as JSON [{ name, size, data }] in the form value; the page saves them. */
                                  const picked = Array.from(e.target.files ?? []);
                                  const tooBig = picked.filter(f => f.size > 10 * 1024 * 1024);
                                  if (tooBig.length) say(`Too large (over 10 MB): ${tooBig.map(f => f.name).join(', ')}`);
                                  const read = (f: File) => new Promise<{ name: string; size: number; data: string }>(res => {
                                    const r = new FileReader();
                                    r.onload = () => res({ name: f.name, size: f.size, data: String(r.result) });
                                    r.readAsDataURL(f);
                                  });
                                  const prev = (() => { try { return JSON.parse(values[field.name] || '[]'); } catch { return []; } })();
                                  const added = await Promise.all(picked.filter(f => f.size <= 10 * 1024 * 1024).map(read));
                                  setValues(v => ({ ...v, [field.name]: JSON.stringify([...prev, ...added]) }));
                                  e.target.value = '';
                                }} />
                            </label>
                            {(() => { try { const list = JSON.parse(values[field.name] || '[]') as { name: string }[]; return list.length ? <p className="fnote"><Icon name="clip" size={15} />{list.map(f => f.name).join(', ')}</p> : null; } catch { return null; } })()}
                            </>
                          ) : (
                            <input
                              id={id}
                              type={field.kind === 'number' || field.kind === 'money' ? 'number' : field.kind === 'date' ? 'date' : 'text'}
                              placeholder={field.kind === 'money' ? 'AED' : undefined}
                              value={values[field.name] ?? ''}
                              onChange={e => setValues(v => ({ ...v, [field.name]: e.target.value }))}
                            />
                          )}
                          <small className="err" hidden={!bad}>This field is required</small>
                        </div>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
              {config.form.flowNote ? <p className="fnote"><Icon name="history" size={15} />After you submit: {config.form.flowNote}</p> : null}
            </div>
            <footer>
              <button type="button" className="btn btn-secondary" onClick={() => setFormOpen(false)}>Cancel</button>
              <button type="button" className="btn btn-secondary" onClick={() => { setFormOpen(false); say('Saved as draft'); }}>Save as draft</button>
              <button type="submit" className="btn btn-primary"><Icon name="send" />{config.form.submit}</button>
            </footer>
          </form>
        </div>
      ) : null}

      <div className={`toast${toast ? ' on' : ''}`} role="status" aria-live="polite">{toast}</div>
    </>
  );
}
