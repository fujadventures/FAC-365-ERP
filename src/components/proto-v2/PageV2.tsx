'use client';

import { useMemo, useState, type CSSProperties } from 'react';
import Icon from './icons';
import type { ChipFilter, Column, FormField, PageConfig, RowAction, Tone, ToolAction } from './types';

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

const readFiles = (value: string | undefined) => {
  try { return JSON.parse(value || '[]') as { name: string; size?: number; data?: string }[]; } catch { return []; }
};

/** The design's form fields (`.fg` / `.ff`). Files travel as JSON [{ name, size, data }]. */
function Fields({ fields, values, setValues, errors, prefix, say }: {
  fields: FormField[];
  values: Record<string, string>;
  setValues: (fn: (v: Record<string, string>) => Record<string, string>) => void;
  errors: Record<string, boolean>;
  prefix: string;
  say: (msg: string) => void;
}) {
  return (
    <div className="fg">
      {fields.map(field => {
        const id = `${prefix}-${field.name}`;
        const bad = errors[field.name];
        const set = (value: string) => setValues(v => ({ ...v, [field.name]: value }));
        return (
          <div key={field.name} className={`ff${field.wide ? ' wide' : ''}${bad ? ' bad' : ''}`}>
            <label htmlFor={id}>{field.label}{field.required ? <em aria-hidden="true">*</em> : null}</label>
            {field.kind === 'select' ? (
              <select id={id} value={values[field.name] ?? ''} onChange={e => set(e.target.value)}>
                <option value="">Select…</option>
                {(field.options ?? []).map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : field.kind === 'textarea' ? (
              <textarea id={id} rows={3} value={values[field.name] ?? ''} onChange={e => set(e.target.value)} />
            ) : field.kind === 'lines' ? (
              <LineItems id={id} value={values[field.name]} set={set} />
            ) : field.kind === 'custom' && field.render ? (
              <div id={id}>{field.render(values[field.name], set, id)}</div>
            ) : field.kind === 'file' ? (
              <>
              <label className="drop" htmlFor={id}>
                <Icon name="upload" size={18} />
                <span>Drop files or <u>browse</u></span>
                <small>PDF, JPG, PNG · up to 10 MB{field.maxFiles ? ` · ${field.maxFiles} file${field.maxFiles > 1 ? 's' : ''} at most` : ''}</small>
                <input id={id} type="file" multiple={field.maxFiles !== 1} hidden accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                  onChange={async e => {
                    const picked = Array.from(e.target.files ?? []);
                    const tooBig = picked.filter(f => f.size > 10 * 1024 * 1024);
                    if (tooBig.length) say(`Too large (over 10 MB): ${tooBig.map(f => f.name).join(', ')}`);
                    const read = (f: File) => new Promise<{ name: string; size: number; type: string; data: string }>(res => {
                      const r = new FileReader();
                      r.onload = () => res({ name: f.name, size: f.size, type: f.type, data: String(r.result) });
                      r.readAsDataURL(f);
                    });
                    const prev = field.maxFiles === 1 ? [] : readFiles(values[field.name]);
                    const added = await Promise.all(picked.filter(f => f.size <= 10 * 1024 * 1024).map(read));
                    let next = [...prev, ...added];
                    if (field.maxFiles && next.length > field.maxFiles) {
                      say(`${field.maxFiles} file${field.maxFiles > 1 ? 's' : ''} at most`);
                      next = next.slice(0, field.maxFiles);
                    }
                    set(JSON.stringify(next));
                    e.target.value = '';
                  }} />
              </label>
              {readFiles(values[field.name]).length ? (
                <p className="fnote"><Icon name="clip" size={15} />{readFiles(values[field.name]).map(f => f.name).join(', ')}
                  {' '}<button type="button" className="btn btn-secondary btn-xs" onClick={() => set('[]')}>Clear</button></p>
              ) : null}
              </>
            ) : (
              <input
                id={id}
                type={field.kind === 'number' || field.kind === 'money' ? 'number' : field.kind === 'date' ? 'date' : 'text'}
                placeholder={field.kind === 'money' ? 'AED' : undefined}
                value={values[field.name] ?? ''}
                onChange={e => set(e.target.value)}
              />
            )}
            {field.hint ? <small>{field.hint}</small> : null}
            <small className="err" hidden={!bad}>This field is required</small>
          </div>
        );
      })}
    </div>
  );
}

/** Line items travel as JSON [{ name, description, qty, unitPrice }]. */
export interface LineItem { name: string; description: string; qty: number; unitPrice: number }
export const readLines = (v: string | undefined): LineItem[] => {
  try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch { return []; }
};
const lineTotal = (lines: LineItem[]) => lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.unitPrice) || 0), 0);

function LineItems({ id, value, set }: { id: string; value: string | undefined; set: (v: string) => void }) {
  const stored = readLines(value);
  const lines = stored.length ? stored : [{ name: '', description: '', qty: 1, unitPrice: 0 }];
  const put = (next: LineItem[]) => set(JSON.stringify(next));
  const edit = (i: number, patch: Partial<LineItem>) => put(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const grid = { display: 'grid', gridTemplateColumns: '2fr 2fr 70px 110px 32px', gap: 8, alignItems: 'center' } as const;
  return (
    <div className="lines" id={id}>
      <div style={{ ...grid, fontSize: 12, opacity: 0.7 }}><span>Item</span><span>Description</span><span>Qty</span><span>Unit price</span><span /></div>
      {lines.map((l, i) => (
        <div key={i} style={{ ...grid, marginTop: 6 }}>
          <input aria-label={`Item ${i + 1}`} value={l.name} onChange={e => edit(i, { name: e.target.value })} />
          <input aria-label={`Description ${i + 1}`} value={l.description} onChange={e => edit(i, { description: e.target.value })} />
          <input aria-label={`Quantity ${i + 1}`} type="number" min={1} value={l.qty || ''} onChange={e => edit(i, { qty: Number(e.target.value) || 0 })} />
          <input aria-label={`Unit price ${i + 1}`} type="number" min={0} step="0.01" value={l.unitPrice || ''} onChange={e => edit(i, { unitPrice: Number(e.target.value) || 0 })} />
          {lines.length > 1
            ? <button type="button" className="btn btn-secondary btn-xs" aria-label={`Remove item ${i + 1}`} onClick={() => put(lines.filter((_, j) => j !== i))}>×</button>
            : <span />}
        </div>
      ))}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
        <button type="button" className="btn btn-secondary btn-xs" onClick={() => put([...lines, { name: '', description: '', qty: 1, unitPrice: 0 }])}>Add item</button>
        <b>Total AED {lineTotal(lines).toLocaleString('en-US', { maximumFractionDigits: 2 })}</b>
      </div>
    </div>
  );
}

/** Amount bands for an "Amount" filter chip. */
export function amountBand(n: number): string {
  const v = Number(n) || 0;
  if (v < 5000) return 'Under AED 5,000';
  if (v <= 50000) return 'AED 5,000 to 50,000';
  return 'Over AED 50,000';
}

/** A native select laid over the design's picker, so it keeps the design's look. */
const overlaySelect: CSSProperties = { position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%', height: '100%' };
const plainSelect: CSSProperties = { font: 'inherit', padding: '6px 8px', border: '1px solid var(--line)', borderRadius: 9, background: '#fff' };

const PERIODS = [
  { value: 'all', label: 'All dates' },
  { value: 'month', label: 'This month' },
  { value: 'last', label: 'Last month' },
  { value: 'quarter', label: 'This quarter' },
  { value: 'year', label: 'This year' },
] as const;

/** Whether a YYYY-MM-DD date falls in the period, counted from today in the browser's own time. */
export function inPeriod(date: string | undefined, period: string, year: string, today = new Date()): boolean {
  if (period === 'all' && year === 'all') return true;
  const d = String(date || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const y = Number(d.slice(0, 4));
  const m = Number(d.slice(5, 7));
  if (year !== 'all' && String(y) !== year) return false;
  const ty = today.getFullYear();
  const tm = today.getMonth() + 1;
  if (period === 'month') return y === ty && m === tm;
  if (period === 'last') return tm === 1 ? y === ty - 1 && m === 12 : y === ty && m === tm - 1;
  if (period === 'quarter') return y === ty && Math.ceil(m / 3) === Math.ceil(tm / 3);
  if (period === 'year') return y === ty;
  return true;
}

const startValues = (fields: FormField[]) =>
  Object.fromEntries(fields.filter(f => f.value !== undefined).map(f => [f.name, f.value as string]));

const missing = (fields: FormField[], values: Record<string, string>) => {
  const bad: Record<string, boolean> = {};
  for (const f of fields) {
    const v = String(values[f.name] ?? '').trim();
    if (f.required && (!v || (f.kind === 'file' && readFiles(v).length === 0))) bad[f.name] = true;
    if (f.kind === 'lines' && f.required) {
      const lines = readLines(v);
      if (!lines.length || lines.some(l => !String(l.name || '').trim() || !(Number(l.qty) > 0) || !(Number(l.unitPrice) >= 0))) bad[f.name] = true;
    }
  }
  return bad;
};

export default function PageV2<T>({ config, rows, loading, error }: {
  config: PageConfig<T>;
  rows: T[];
  loading?: boolean;
  error?: string;
}) {
  /* A link that names a record (?q=…), as the approvals inbox sends, opens
     the page already searched for it. */
  const [query, setQuery] = useState(() => config.start?.query
    ?? (typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('q') ?? ''));
  const [tab, setTab] = useState(config.start?.tab ?? 'All');
  const [openId, setOpenId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<'d' | 'f' | 'h' | 'c'>('d');
  const [formOpen, setFormOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [formErrors, setFormErrors] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState('');
  const [toastTimer, setToastTimer] = useState<ReturnType<typeof setTimeout> | null>(null);
  /** The record the form was opened to edit, if any. */
  const [editing, setEditing] = useState<T | null>(null);
  const [formMessage, setFormMessage] = useState('');
  /** An action that needs input: the row, the action and its fields. */
  /** `row` is null for a toolbar form that is not tied to one record. */
  const [pending, setPending] = useState<{ row: T | null; action: RowAction<T>; fields: FormField[] } | null>(null);
  const [actionValues, setActionValues] = useState<Record<string, string>>({});
  const [actionErrors, setActionErrors] = useState<Record<string, boolean>>({});
  const [actionMessage, setActionMessage] = useState('');
  const [busy, setBusy] = useState(false);
  /** Chip filters: chip label → chosen value. */
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [period, setPeriod] = useState('all');
  const [year, setYear] = useState('all');
  const [showFilters, setShowFilters] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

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
  const kpis = useMemo(() => config.kpis(rows), [config, rows]);
  const tabs = config.tabs ?? [];
  const tabCount = (label: string) =>
    label === 'All' ? rows.filter(r => config.allMatch?.(r) ?? true).length : rows.filter(r => tabs.find(t => t.label === label)?.match?.(r) ?? false).length;

  /** Chips that can really filter: a column with the same label, or the page's own `of`. */
  const chipFilters: ChipFilter<T>[] = (config.chips ?? []).flatMap(chip => {
    if (typeof chip !== 'string') return [chip];
    const col = config.columns.find(c => c.label.toLowerCase() === chip.toLowerCase());
    return col ? [{ label: chip, of: (row: T) => cellText(col, row) }] : [];
  });
  const chipValue = (f: ChipFilter<T>, row: T) => String(f.of(row) ?? '').trim();
  const chipOptions = (f: ChipFilter<T>) =>
    [...new Set(rows.map(r => chipValue(f, r)).filter(v => v && v !== '—'))].sort((a, b) => a.localeCompare(b));
  const years = config.dateOf
    ? [...new Set(rows.map(r => String(config.dateOf?.(r) || '').slice(0, 4)).filter(y => /^\d{4}$/.test(y)))].sort().reverse()
    : [];
  const activeFilters = Object.values(filters).filter(Boolean).length + (period !== 'all' ? 1 : 0) + (year !== 'all' ? 1 : 0);
  const setFilter = (label: string, value: string) => setFilters(prev => ({ ...prev, [label]: value }));
  const clearFilters = () => { setFilters({}); setPeriod('all'); setYear('all'); };

  const refresh = async () => {
    if (!config.onRefresh) return;
    setRefreshing(true);
    try {
      await config.onRefresh();
      say('Records reloaded');
    } catch (e) {
      say(e instanceof Error ? e.message : 'Could not reload the records');
    } finally {
      setRefreshing(false);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(row => {
      const active = tabs.find(t => t.label === tab);
      if (tab !== 'All' && active?.match && !active.match(row)) return false;
      if (tab === 'All' && config.allMatch && !config.allMatch(row)) return false;
      if (config.dateOf && !inPeriod(config.dateOf(row), period, year)) return false;
      for (const f of chipFilters) {
        const want = filters[f.label];
        if (want && chipValue(f, row) !== want) return false;
      }
      if (!q) return true;
      const text = config.searchText
        ? config.searchText(row)
        : columns.map(c => cellText(c, row)).join(' ');
      return text.toLowerCase().includes(q);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, tab, query, tabs, config, columns, filters, period, year]);

  const open = openId ? rows.find(r => config.idOf(r) === openId) ?? null : null;
  /** What the design calls this record; the stored status may have another name. */
  const stageText = (row: T) => config.stageOf?.(row) ?? config.statusOf(row);

  const exportCsv = () => {
    const head = columns.map(c => `"${c.label}"`).join(',');
    const body = filtered.map(r => columns.map(c => `"${cellText(c, r).replace(/"/g, '""')}"`).join(','));
    const blob = new Blob([[head, ...body].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${config.title.toLowerCase().replace(/\s+/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    say('Excel file downloaded');
  };

  const openForm = (row: T | null, start: Record<string, string>) => {
    if (!config.form) return;
    const defaults = startValues(config.form.sections.flatMap(sec => sec.fields));
    setEditing(row);
    setValues({ ...defaults, ...start });
    setFormErrors({});
    setFormMessage('');
    setFormOpen(true);
  };

  const submitForm = async (draft = false) => {
    if (!config.form || busy) return;
    if (!draft) {
      const bad = missing(config.form.sections.flatMap(sec => sec.fields), values);
      setFormErrors(bad);
      if (Object.keys(bad).length) return;
    }
    let done: void | string;
    setBusy(true);
    try {
      done = await config.form.onSubmit(values, { row: editing ?? undefined, draft });
    } catch (e) {
      setFormMessage((e as Error).message || 'This could not be saved.');
      return;
    } finally {
      setBusy(false);
    }
    setValues({});
    setEditing(null);
    setFormOpen(false);
    say(typeof done === 'string' ? done : draft ? 'Saved as draft' : config.form.flowNote ? `Submitted — now with ${config.form.flowNote}` : 'Saved');
  };

  const runAction = async (row: T | null, action: RowAction<T>, input: Record<string, string>) => {
    setBusy(true);
    setActionMessage('');
    try {
      const done = await action.run(row as T, input);
      setPending(null);
      if (!action.keepOpen) setOpenId(null);
      say(typeof done === 'string' ? done : `${action.label} — done`);
    } catch (e) {
      const msg = (e as Error).message || `${action.label} could not be completed.`;
      if (pending) setActionMessage(msg); else say(msg);
    } finally {
      setBusy(false);
    }
  };

  const startTool = (tool: ToolAction) => {
    const fields = typeof tool.fields === 'function' ? tool.fields() : tool.fields;
    const action: RowAction<T> = { label: tool.label, title: tool.title, intro: tool.intro, submit: tool.submit, keepOpen: true, run: (_row, values) => tool.run(values) };
    setActionValues(startValues(fields));
    setActionErrors({});
    setActionMessage('');
    setPending({ row: null, action, fields });
  };

  const startAction = (row: T, action: RowAction<T>) => {
    const fields = typeof action.fields === 'function' ? action.fields(row) : action.fields;
    if (!fields?.length) { void runAction(row, action, {}); return; }
    setActionValues(startValues(fields));
    setActionErrors({});
    setActionMessage('');
    setPending({ row, action, fields });
  };

  const submitAction = () => {
    if (!pending) return;
    const bad = missing(pending.fields, actionValues);
    setActionErrors(bad);
    if (Object.keys(bad).length) return;
    void runAction(pending.row, pending.action, actionValues);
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
        <div className="hf">
          {config.dateOf ? (
            <>
              <label className="sel" style={{ position: 'relative' }}>
                <small>Reporting period</small>
                <span style={{ whiteSpace: 'nowrap' }}><Icon name="cal" />{PERIODS.find(p => p.value === period)?.label}<Icon name="down" size={15} /></span>
                <select aria-label="Reporting period" value={period} onChange={e => setPeriod(e.target.value)} style={overlaySelect}>
                  {PERIODS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
                </select>
              </label>
              <label className="sel" style={{ position: 'relative' }}>
                <small>Fiscal year</small>
                <span style={{ whiteSpace: 'nowrap' }}><Icon name="layers" />{year === 'all' ? 'All years' : year}<Icon name="down" size={15} /></span>
                <select aria-label="Fiscal year" value={year} onChange={e => setYear(e.target.value)} style={overlaySelect}>
                  <option value="all">All years</option>
                  {years.map(y => <option key={y} value={y}>{y}</option>)}
                </select>
              </label>
            </>
          ) : null}
          <button className="btn btn-secondary" aria-expanded={customize} onClick={() => setCustomize(v => !v)}><Icon name="grid" />Customize</button>
          {config.onRefresh ? (
            <button className="btn btn-secondary" disabled={refreshing} onClick={() => void refresh()}><Icon name="refresh" />{refreshing ? 'Refreshing…' : 'Refresh'}</button>
          ) : null}
          <div className="btn-group">
            <button className="btn btn-excel" onClick={exportCsv}><Icon name="file" size={18} />Excel</button>
            <button className="btn btn-pdf" onClick={() => window.print()}><Icon name="file" size={18} />PDF</button>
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

      <div className="crumb2">
        <Icon name="home" size={14} />
        <a href={config.home?.href ?? '/finance'}>{config.home?.label ?? 'Finance'}</a>
        <Icon name="right" size={13} />
        <b>{config.crumb}</b>
      </div>

      <section className="row k6row" style={{ '--n': kpis.length } as CSSProperties} aria-label="Key indicators">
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
              <div className="k6v">{kpi.value}</div>
              <div className="yoy">{kpi.note}</div>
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
          {chipFilters.map(f => {
            const value = filters[f.label] || '';
            return (
              <label key={f.label} className="chip" style={{ position: 'relative', cursor: 'pointer', ...(value ? { borderColor: 'var(--ocean)', color: 'var(--ocean)' } : {}) }}>
                {value ? `${f.label}: ${value}` : f.label}<Icon name="down" size={14} />
                <select aria-label={`Filter by ${f.label}`} value={value} onChange={e => setFilter(f.label, e.target.value)} style={overlaySelect}>
                  <option value="">All</option>
                  {chipOptions(f).map(o => <option key={o} value={o}>{o}</option>)}
                </select>
              </label>
            );
          })}
          <span className="sp" />
          <button className="btn btn-secondary btn-xs" aria-expanded={showFilters} onClick={() => setShowFilters(v => !v)}>
            <Icon name="filter" size={15} />Filters{activeFilters ? <span className="count">{activeFilters}</span> : null}
          </button>
          <button className="btn btn-secondary btn-xs" onClick={exportCsv}><Icon name="download" size={15} />Export</button>
          {(config.extraButtons ?? []).map(b => (
            <button key={b.label} className="btn btn-secondary btn-xs" disabled={!!b.disabledReason} title={b.disabledReason}
              onClick={() => {
                if (b.preset) { openForm(null, b.preset); return; }
                if (b.run) b.run({ query, tab });
              }}>
              {b.icon ? <Icon name={b.icon} size={15} /> : null}{b.label}
            </button>
          ))}
          {(config.toolActions ?? []).filter(t => t.show !== false).map(t => (
            <button key={t.label} className="btn btn-secondary btn-xs" onClick={() => startTool(t)}>
              {t.icon ? <Icon name={t.icon} size={15} /> : null}{t.label}
            </button>
          ))}
          {config.onCreate ? (
            <button className="btn btn-primary btn-xs" onClick={() => { config.onCreate?.(); openForm(null, {}); }}>
              <Icon name="plus" size={15} />{config.createLabel || 'New'}
            </button>
          ) : null}
        </div>

        {showFilters ? (
          <div className="rnote in" role="group" aria-label="Filters" style={{ flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
            <Icon name="filter" />
            {config.dateOf ? (
              <>
                <label>Period{' '}
                  <select aria-label="Period" value={period} onChange={e => setPeriod(e.target.value)} style={plainSelect}>
                    {PERIODS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
                  </select>
                </label>
                <label>Year{' '}
                  <select aria-label="Year" value={year} onChange={e => setYear(e.target.value)} style={plainSelect}>
                    <option value="all">All years</option>
                    {years.map(y => <option key={y} value={y}>{y}</option>)}
                  </select>
                </label>
              </>
            ) : null}
            {chipFilters.map(f => (
              <label key={f.label}>{f.label}{' '}
                <select aria-label={f.label} value={filters[f.label] || ''} onChange={e => setFilter(f.label, e.target.value)} style={plainSelect}>
                  <option value="">All</option>
                  {chipOptions(f).map(o => <option key={o} value={o}>{o}</option>)}
                </select>
              </label>
            ))}
            {!config.dateOf && !chipFilters.length ? <span>Use the search box and tabs to narrow this list.</span> : null}
            <span style={{ flex: 1 }} />
            <span>{filtered.length} of {rows.length} shown</span>
            <button type="button" className="btn btn-secondary btn-xs" disabled={!activeFilters} onClick={clearFilters}>Clear filters</button>
          </div>
        ) : null}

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
          <span data-count>Showing {filtered.length} of {tabCount(tab)}</span>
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
                <small>{(config.refOf ?? config.idOf)(open)}</small>
                <h2 id="drh">{config.detailTitle?.(open) ?? cellText(columns[1] ?? columns[0], open)}</h2>
                <div><span className={`pill ${config.statusTone?.[stageText(open)] ?? 'nu'}`}>{stageText(open)}</span></div>
              </div>
              <button className="xb" aria-label="Close" onClick={() => setOpenId(null)}><Icon name="x" size={18} /></button>
            </header>

            {(() => { const flow = config.flowFor ? config.flowFor(open) : config.flow; return flow?.length ? (
              <ol className="wfs">
                {flow.map((stage, i) => {
                  const at = flow.indexOf(stageText(open));
                  const cls = at < 0 ? '' : i < at ? 'done' : i === at ? 'cur' : '';
                  return <li key={stage} className={cls}><i>{cls === 'done' ? '✓' : i + 1}</i>{stage}</li>;
                })}
              </ol>
            ) : null; })()}

            <div className="tabs2 dtabs" role="tablist">
              <button className={drawerTab === 'd' ? 'on' : ''} onClick={() => setDrawerTab('d')}>Details</button>
              <button className={drawerTab === 'f' ? 'on' : ''} onClick={() => setDrawerTab('f')}>Documents{config.documents?.(open).length ? <b>{config.documents(open).length}</b> : null}</button>
              <button className={drawerTab === 'h' ? 'on' : ''} onClick={() => setDrawerTab('h')}>History</button>
              {config.comments ? <button className={drawerTab === 'c' ? 'on' : ''} onClick={() => setDrawerTab('c')}>Comments{config.comments(open).length ? <b>{config.comments(open).length}</b> : null}</button> : null}
            </div>

            <div className="dbody">
              <section hidden={drawerTab !== 'd'}>
                {(config.rowNotes?.(open) ?? []).map((n, i) => (
                  <p key={i} className={`rnote ${n.tone || 'in'}`}><Icon name="info" /><span>{n.text}</span></p>
                ))}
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
                        {doc.href ? <a className="btn btn-secondary btn-xs" href={doc.href} download={doc.name} onClick={() => doc.onOpen?.()}><Icon name="download" size={15} />Download</a> : null}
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

            {config.actions?.filter(a => a.show?.(open) ?? true).length || config.onEdit || config.editForm?.show(open) ? (
              <footer>
                {config.onEdit ? <button className="btn btn-secondary" onClick={() => { config.onEdit?.(open); setOpenId(null); }}>Edit</button> : null}
                {config.editForm?.show(open) ? (
                  <button className="btn btn-secondary" onClick={() => { const row = open; setOpenId(null); openForm(row, config.editForm!.values(row)); }}>
                    {config.editForm.label || 'Edit'}
                  </button>
                ) : null}
                <span className="sp" />
                {(config.actions ?? []).filter(a => a.show?.(open) ?? true).map(action => (
                  <button
                    key={action.label}
                    className={`btn ${action.tone === 'danger' ? 'btn-secondary dng' : action.tone === 'primary' ? 'btn-primary' : 'btn-secondary'}`}
                    disabled={busy}
                    onClick={() => startAction(open, action)}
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
            onSubmit={e => { e.preventDefault(); void submitForm(); }}
          >
            <header>
              <h2 id="mdlh">{editing ? `Edit ${config.detailTitle?.(editing) ?? config.idOf(editing)}` : config.form.title}</h2>
              <button type="button" className="xb" aria-label="Close" onClick={() => setFormOpen(false)}><Icon name="x" size={18} /></button>
            </header>
            <div className="mb">
              {config.form.sections.map(section => (
                <fieldset key={section.legend}>
                  <legend>{section.legend}</legend>
                  <Fields fields={section.fields} values={values} setValues={setValues} errors={formErrors} prefix="f" say={say} />
                </fieldset>
              ))}
              {formMessage ? <p className="rnote cr"><Icon name="alert" /><span>{formMessage}</span></p> : null}
              {config.form.flowNote ? <p className="fnote"><Icon name="history" size={15} />After you submit: {config.form.flowNote}</p> : null}
            </div>
            <footer>
              <button type="button" className="btn btn-secondary" onClick={() => setFormOpen(false)}>Cancel</button>
              {config.form.allowDraft ? <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void submitForm(true)}>Save as draft</button> : null}
              <button type="submit" className="btn btn-primary" disabled={busy}><Icon name="send" />{config.form.submit}</button>
            </footer>
          </form>
        </div>
      ) : null}

      {pending ? (
        <div className="ov" onClick={e => { if (e.target === e.currentTarget && !busy) setPending(null); }}>
          <form
            className="mdl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="acth"
            noValidate
            onSubmit={e => { e.preventDefault(); submitAction(); }}
          >
            <header>
              <h2 id="acth">{pending.action.title || pending.action.label}{pending.row ? ` · ${(config.refOf ?? config.idOf)(pending.row)}` : ''}</h2>
              <button type="button" className="xb" aria-label="Close" onClick={() => setPending(null)}><Icon name="x" size={18} /></button>
            </header>
            <div className="mb">
              {pending.action.intro ? <p className="fnote"><Icon name="info" size={15} />{pending.action.intro}</p> : null}
              <Fields fields={pending.fields} values={actionValues} setValues={setActionValues} errors={actionErrors} prefix="a" say={say} />
              {actionMessage ? <p className="rnote cr"><Icon name="alert" /><span>{actionMessage}</span></p> : null}
            </div>
            <footer>
              <button type="button" className="btn btn-secondary" onClick={() => setPending(null)}>Cancel</button>
              <button type="submit" disabled={busy} className={`btn ${pending.action.tone === 'danger' ? 'btn-secondary dng' : 'btn-primary'}`}>
                {pending.action.submit || pending.action.label}
              </button>
            </footer>
          </form>
        </div>
      ) : null}

      <div className={`toast${toast ? ' on' : ''}`} role="status" aria-live="polite">{toast}</div>
    </>
  );
}
