'use client';

import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { inPeriod, PERIODS, refreshData, yearsOf, type PeriodId } from '@/lib/data-refresh';
import { navigateTo, subscribeToNavigation } from '@/lib/erp-routes';
import { downloadReportTable } from '@/lib/report-export';
import Icon from './icons';
import { DeskHead, DeskKpis, useDesk } from './desk';
import type { Column, FilterDef, FormField, PageConfig, RowAction, SaveResult, Tone } from './types';

/*
 * The one layout for rebuilt pages. Markup and class names come from the
 * approved prototype (`_build/build.py`: head, kpi_row, toolbar, tabs_bar,
 * table, drawer, form_modal) and the behaviour from `assets/v2.js`, but the
 * data and the actions are the ERP's own.
 *
 * The page must be rendered inside `ProtoV2`, which supplies the prototype
 * stylesheet in a shadow root.
 */

type SavedView = { name: string; tab: string; query: string; fvals: Record<string, string>; sort: { key: string; dir: 1 | -1 } | null };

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
  if (col.value) { const v = col.value(row); return col.kind === 'date' && /^\d{4}-\d\d-\d\d$/.test(v) ? dmy(v) : v; }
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

/** A save handler may answer with a SaveResult; anything else means it was accepted. */
async function settle(work: unknown): Promise<SaveResult> {
  try {
    const answer = await work;
    return answer && typeof answer === 'object' && ('error' in answer || 'message' in answer) ? answer as SaveResult : {};
  } catch {
    return { error: 'This could not be saved. Please try again.' };
  }
}

/** A long form is scrolled: bring the reason it was not saved into view. */
const showError = (el: HTMLElement | null) => el?.scrollIntoView?.({ block: 'nearest' });

/** Files travel as JSON [{ name, size, data }]; anything over the limit is left out and named in `tooBig`. */
async function readFiles(input: HTMLInputElement, maxMb = 10) {
  const picked = Array.from(input.files ?? []);
  input.value = '';
  return readPicked(picked, maxMb);
}
export async function readPicked(picked: File[], maxMb = 10) {
  const fits = picked.filter(f => f.size <= maxMb * 1024 * 1024);
  const files = await Promise.all(fits.map(f => new Promise<{ name: string; size: number; data: string }>(res => {
    const r = new FileReader();
    r.onload = () => res({ name: f.name, size: f.size, data: String(r.result) });
    r.readAsDataURL(f);
  })));
  return { files, tooBig: picked.filter(f => !fits.includes(f)).map(f => f.name) };
}

/** A saved value that is no longer offered stays selectable, so editing a record does not drop it. */
const fieldOptions = (field: FormField, values: Record<string, string>) => {
  if (field.optionsOf) return field.optionsOf(values);
  const options = field.options ?? [];
  const current = values[field.name];
  return current && !options.includes(current) ? [current, ...options] : options;
};

type PickedFile = { name: string; size: number; data: string };
export const pickedFiles = (value?: string): PickedFile[] => { try { const list = JSON.parse(value || '[]'); return Array.isArray(list) ? list : []; } catch { return []; } };

/** What a file field takes, as words and for the browser's own file window. */
const fileKinds = (video?: boolean, gpx?: boolean | 'only', mail?: boolean) => gpx === 'only' ? { words: 'GPX', accept: '.gpx' }
  : { words: ['PDF, JPG, PNG', video && 'MP4', gpx && 'GPX', mail && 'saved email'].filter(Boolean).join(', '), accept: ['.pdf,.jpg,.jpeg,.png', video && '.mp4', gpx && '.gpx', mail && '.eml,.msg'].filter(Boolean).join(',') };

/** The design's drop area for the file fields of a form or a question window. */
export function FileField({ id, value, video, gpx, mail, maxMb = 10, onChange, onTooBig }: { id: string; value?: string; video?: boolean; gpx?: boolean | 'only'; mail?: boolean; maxMb?: number; onChange: (value: string) => void; onTooBig: (names: string[]) => void }) {
  const list = pickedFiles(value);
  return (
    <>
      <label className="drop" htmlFor={id}>
        <Icon name="upload" size={18} />
        <span>Drop files or <u>browse</u></span>
        <small>{fileKinds(video, gpx, mail).words} · up to {maxMb} MB</small>
        <input id={id} type="file" multiple hidden accept={fileKinds(video, gpx, mail).accept}
          onChange={async e => {
            const { files, tooBig } = await readFiles(e.target, maxMb);
            if (tooBig.length) onTooBig(tooBig);
            if (files.length) onChange(JSON.stringify([...list, ...files]));
          }} />
      </label>
      {list.length ? <p className="fnote"><Icon name="clip" size={15} />{list.map(f => f.name).join(', ')}</p> : null}
    </>
  );
}

/** A list where more than one option may be chosen; the answers travel as "a, b". */
function MultiSelect({ id, value, options, onChange }: { id: string; value?: string; options: string[]; onChange: (value: string) => void }) {
  const chosen = (value || '').split(',').map(v => v.trim()).filter(Boolean);
  return (
    <>
      <select id={id} value="" onChange={e => { if (e.target.value) onChange([...chosen, e.target.value].join(', ')); }}>
        <option value="">{chosen.length ? 'Add another…' : 'Select…'}</option>
        {options.filter(o => !chosen.includes(o)).map(o => <option key={o} value={o}>{o}</option>)}
      </select>
      {chosen.length ? (
        <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {chosen.map(c => <button key={c} type="button" className="btn btn-secondary btn-xs" aria-label={`Remove ${c}`} onClick={() => onChange(chosen.filter(x => x !== c).join(', '))}>{c}<Icon name="x" size={13} /></button>)}
        </span>
      ) : null}
    </>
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

const askedRecord = () => new URLSearchParams(window.location.search).get('open') || '';
const askedForm = () => new URLSearchParams(window.location.search).has('add');
/** The same address without one word of its query. */
const dropParam = (name: string) => {
  const params = new URLSearchParams(window.location.search);
  params.delete(name);
  navigateTo(window.location.pathname + (params.size ? '?' + params : ''), true);
};

export default function PageV2<T>({ config, rows, loading, error }: {
  config: PageConfig<T>;
  rows: T[];
  loading?: boolean;
  error?: string;
}) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState(config.firstTab ?? (config.noAllTab ? config.tabs?.[0]?.label : undefined) ?? 'All');
  const [view, setView] = useState(config.firstView ?? 'Table');
  const desk = useDesk();
  const [openId, setOpenId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<'d' | 'f' | 'h' | 'c'>('d');
  const [formOpen, setFormOpen] = useState(false);
  /* Label of the extra button whose own form is open; '' = the page's form. */
  const [formOf, setFormOf] = useState('');
  const form = formOf ? config.extraButtons?.find(b => b.label === formOf)?.form : config.form;
  const [values, setValues] = useState<Record<string, string>>({});
  const [formErrors, setFormErrors] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<T | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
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
  /* Where the page goes back to when a tab is switched off: All, or the first tab of a page without All. */
  const homeTab = config.noAllTab ? tabs[0]?.label ?? 'All' : 'All';
  /* A tab that draws its own content (balances, a calendar, a summary) in place of the list. */
  const ownTab = tabs.find(t => t.label === tab);
  const tabCount = (label: string) =>
    label === 'All' ? scoped.length : scoped.filter(r => tabs.find(t => t.label === label)?.match?.(r) ?? false).length;

  /* Table standard (Dec 2026): filters, saved views, sort, pages, selection, row delete with Undo. */
  /* Filters: the page's own list, or the design's chip names matched to columns of the same name ("Year" uses the record date). */
  const filterDefs = useMemo<FilterDef<T>[]>(() => config.filters ?? (config.chips ?? []).flatMap(label => {
    if (/^year$/i.test(label) && dateOf) return [{ key: '__year', label, value: (r: T) => String(dateOf(r) ?? '').slice(0, 4) }];
    const col = config.columns.find(c => c.label.toLowerCase() === label.toLowerCase());
    return col ? [{ key: col.key, label, value: (r: T) => cellText(col, r) }] : [];
  }), [config.filters, config.chips, config.columns, dateOf]);
  const [fvals, setFvals] = useState<Record<string, string>>({});
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [panel, setPanel] = useState(false);
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(desk ? 10 : 25);
  const [selected, setSelected] = useState<string[]>([]);
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [confirmDel, setConfirmDel] = useState<T[] | null>(null);
  /* An action that asks a few questions first (RowAction.ask). */
  const [asking, setAsking] = useState<{ action: RowAction<T>; row: T } | null>(null);
  const [askVals, setAskVals] = useState<Record<string, string>>({});
  const [askBad, setAskBad] = useState<Record<string, boolean>>({});
  const runAction = (action: RowAction<T>, row: T) => {
    if (action.ask) { setAskVals(action.ask.initial?.(row) ?? {}); setAskBad({}); setSaveError(''); setAsking({ action, row }); setOpenId(null); return; }
    setOpenId(null);
    void settle(action.run(row)).then(r => { if (r.error || r.message) say(r.error || r.message || ''); });
  };
  const askFields = (row: T, ask: NonNullable<RowAction<T>['ask']>) => typeof ask.fields === 'function' ? ask.fields(row) : ask.fields;
  const submitAsk = async () => {
    if (!asking?.action.ask || saving) return;
    const bad: Record<string, boolean> = {};
    for (const f of askFields(asking.row, asking.action.ask)) if (f.required && !String(askVals[f.name] ?? '').trim()) bad[f.name] = true;
    setAskBad(bad);
    if (Object.keys(bad).length) return;
    const work = asking.action.run(asking.row, askVals);
    if (work instanceof Promise) setSaving(true);
    const result = await settle(work);
    setSaving(false);
    if (result.error) { setSaveError(result.error); return; }
    setAsking(null);
    if (result.message) say(result.message);
  };
  const [undo, setUndo] = useState<{ rows: T[]; timer: ReturnType<typeof setTimeout> } | null>(null);
  const undoRef = useRef(undo);
  undoRef.current = undo;
  const configRef = useRef(config);
  configRef.current = config;
  const filterOptions = useMemo(() => Object.fromEntries(filterDefs.map(f => [f.key,
    f.options ?? [...new Set(rows.flatMap(r => f.value(r)).filter(v => v && v !== '—'))].sort((a, b) => a.localeCompare(b))])) as Record<string, string[]>, [filterDefs, rows]);
  const activeFilters = Object.values(fvals).filter(Boolean).length + (dateFrom ? 1 : 0) + (dateTo ? 1 : 0) + (desk && period !== 'all' ? 1 : 0) + (desk && year !== 'all' ? 1 : 0);
  const resetFilters = () => { setFvals({}); setDateFrom(''); setDateTo(''); setQuery(''); setTab(homeTab); setSort(null); if (desk) { setPeriod('all'); setYear('all'); } };

  const viewKey = `pv2-views:${config.title}`;
  const [views, setViews] = useState<SavedView[]>(() => { try { return JSON.parse(localStorage.getItem(viewKey) || '[]'); } catch { return []; } });
  const [viewName, setViewName] = useState('');
  const storeViews = (next: SavedView[]) => { setViews(next); try { localStorage.setItem(viewKey, JSON.stringify(next)); } catch { /* preference only */ } };
  const saveView = () => {
    const name = viewName.trim();
    if (!name) return;
    storeViews([...views.filter(v => v.name !== name), { name, tab, query, fvals, sort }]);
    setViewName('');
    say(`View "${name}" saved`);
  };
  const applyView = (v: SavedView) => { setTab(v.tab); setQuery(v.query); setFvals(v.fvals); setSort(v.sort); say(`View "${v.name}" applied`); };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = scoped.filter(row => {
      if (hiddenIds.includes(config.idOf(row))) return false;
      const active = tabs.find(t => t.label === tab);
      if (tab !== 'All' && active?.match && !active.match(row)) return false;
      for (const f of filterDefs) {
        const want = fvals[f.key];
        if (want && ![f.value(row)].flat().includes(want)) return false;
      }
      if ((dateFrom || dateTo) && dateOf) {
        const d = String(dateOf(row) ?? '').slice(0, 10);
        if (!d || (dateFrom && d < dateFrom) || (dateTo && d > dateTo)) return false;
      }
      if (!q) return true;
      const text = config.searchText
        ? config.searchText(row)
        : columns.map(c => cellText(c, row)).join(' ');
      return text.toLowerCase().includes(q);
    });
    const col = sort ? columns.find(c => c.key === sort.key) : undefined;
    if (!sort || !col) return list;
    const keyOf = (r: T): number | string => {
      const raw = (r as unknown as Record<string, unknown>)[col.key];
      if ((col.kind === 'money' || col.kind === 'num') && raw !== '' && raw != null && Number.isFinite(Number(raw))) return Number(raw);
      if (col.kind === 'date' && (raw || col.value)) return String(raw || col.value?.(r) || '');
      return cellText(col, r).toLowerCase();
    };
    return [...list].sort((a, b) => { const x = keyOf(a), y = keyOf(b); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; });
  }, [scoped, tab, query, tabs, config, columns, hiddenIds, filterDefs, fvals, dateFrom, dateTo, dateOf, sort]);

  useEffect(() => { setPage(0); }, [tab, query, fvals, dateFrom, dateTo, pageSize, period, year]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = filtered.slice(safePage * pageSize, safePage * pageSize + pageSize);
  const selectedRows = useMemo(() => rows.filter(r => selected.includes(config.idOf(r)) && !hiddenIds.includes(config.idOf(r))), [rows, selected, hiddenIds, config]);
  const pageIds = pageRows.map(r => config.idOf(r));
  const allOnPage = pageIds.length > 0 && pageIds.every(id => selected.includes(id));
  const toggleRow = (id: string) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  const togglePage = () => setSelected(s => allOnPage ? s.filter(id => !pageIds.includes(id)) : [...new Set([...s, ...pageIds])]);
  const toggleSort = (key: string) => setSort(cur => !cur || cur.key !== key ? { key, dir: 1 } : cur.dir === 1 ? { key, dir: -1 } : null);

  const refOf = (row: T) => config.detailRef?.(row) ?? config.idOf(row);
  const delState = (row: T): boolean | string => (!config.onDelete ? false : config.canDelete ? config.canDelete(row) : true);
  const canEditRow = (row: T) => !!(config.onEdit || config.edit) && (config.canEdit ? config.canEdit(row) : true);
  const startEdit = (row: T) => {
    setOpenId(null);
    if (!config.edit) { config.onEdit?.(row); return; }
    setEditing(row); setValues(config.edit.values(row)); setFormErrors({}); setSaveError(''); setFormOpen(true);
  };
  const changeField = (name: string, value: string) => setValues(v => {
    const next = { ...v, [name]: value };
    return { ...next, ...(editing ? undefined : form?.onValue)?.(name, next) };
  });
  const openForm = (preset: Record<string, string> = {}, of = '') => { setFormOf(of); setEditing(null); setValues(preset); setFormErrors({}); setSaveError(''); setFormOpen(true); };
  /* A form that draws its own window; editing uses the same one unless it has fields of its own. */
  const drawn = [editing ? config.edit?.sections ? undefined : config.form : form].find(one => one?.render);
  const formSections = (editing && config.edit?.sections) || form?.sections || [];
  const commitDelete = (list: T[]) => {
    for (const r of list) {
      void settle(configRef.current.onDelete?.(r)).then(result => {
        if (!result.error) return;
        const id = configRef.current.idOf(r);
        setHiddenIds(h => h.filter(i => i !== id));
        say(`${configRef.current.detailRef?.(r) ?? id} could not be deleted. ${result.error}`);
      });
    }
  };
  useEffect(() => {
    const finish = () => {
      const u = undoRef.current;
      if (u) { clearTimeout(u.timer); undoRef.current = null; commitDelete(u.rows); }
    };
    // Closing or reloading the browser page does not unmount React, so a delete still waiting for Undo is saved here.
    window.addEventListener('pagehide', finish);
    return () => { window.removeEventListener('pagehide', finish); finish(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const startDelete = (list: T[]) => {
    if (undo) { clearTimeout(undo.timer); commitDelete(undo.rows); }
    const ids = list.map(r => config.idOf(r));
    setHiddenIds(h => [...h, ...ids]);
    setSelected(s => s.filter(i => !ids.includes(i)));
    const timer = setTimeout(() => { commitDelete(list); setUndo(null); }, 8000);
    setUndo({ rows: list, timer });
    setConfirmDel(null);
    setOpenId(null);
  };
  const undoDelete = () => {
    if (!undo) return;
    clearTimeout(undo.timer);
    const ids = undo.rows.map(r => config.idOf(r));
    setHiddenIds(h => h.filter(i => !ids.includes(i)));
    setUndo(null);
    say('Restored');
  };
  const openRow = (row: T) => { setOpenId(config.idOf(row)); setDrawerTab('d'); };

  const open = openId ? rows.find(r => config.idOf(r) === openId) ?? null : null;
  /* Tell the page once each time a record is opened (for example to count article views). */
  const onOpenRef = useRef(config.onOpen);
  onOpenRef.current = config.onOpen;
  useEffect(() => {
    if (!openId) return;
    const row = rows.find(r => config.idOf(r) === openId);
    if (row) onOpenRef.current?.(row);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);
  /* A link may ask for one record or a filled-in form; that happens once, after the rows are here. */
  const startKey = config.start?.key;
  const listRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const start = config.start;
    if (!start || loading) return;
    if (start.tab) { setTab(start.tab); listRef.current?.scrollIntoView?.({ block: 'start' }); }
    if (start.form) openForm(start.form, start.button); else if (start.id && rows.some(r => config.idOf(r) === start.id)) { setOpenId(start.id); setDrawerTab('d'); }
    start.done?.();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startKey, loading]);
  /* The search opens one record on any page: ?open=<id>. The id leaves the address, so the same record can be asked for again. */
  const asked = useSyncExternalStore(subscribeToNavigation, askedRecord, () => '');
  useEffect(() => {
    if (!asked || loading) return;
    // An approvals page lists a record as "kind:id"; the one already decided stays behind "done:".
    const ids = rows.map(r => config.idOf(r));
    const found = ids.includes(asked) ? asked : ids.find(id => id.endsWith(':' + asked) && !id.startsWith('done:'));
    if (found) { setOpenId(found); setDrawerTab('d'); dropParam('open'); return; }
    // Some pages do not say that they are loading: their rows may still be on the way.
    const timer = setTimeout(() => dropParam('open'), 15000);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked, loading, rows.length]);
  /* A dashboard's quick action opens the empty form: ?add=1. Only for a person who has the button. */
  const create = () => { config.onCreate?.(); openForm(config.createPreset); };
  const wantsForm = useSyncExternalStore(subscribeToNavigation, askedForm, () => false);
  useEffect(() => {
    if (!wantsForm || loading) return;
    if (config.onCreate) create();
    dropParam('add');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsForm, loading]);
  /** What the design calls this record; the stored status may have another name. */
  const stageText = (row: T) => config.stageOf?.(row) ?? config.statusOf(row);
  const flow = open && config.flow ? typeof config.flow === 'function' ? config.flow(open) : config.flow : [];

  /* Excel and PDF carry exactly what is on screen: the period, year, tab and search applied, every matching row (not one page). */
  const exportReport = async (format: 'xlsx' | 'pdf', list: T[] = filtered, viewLabel = tab) => {
    const filtered = list;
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
          { label: 'View', value: viewLabel },
          ...filterDefs.filter(f => fvals[f.key]).map(f => ({ label: f.label, value: fvals[f.key] })),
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

  /* One record as a PDF: every column plus the extra details. */
  const downloadRow = async (row: T) => {
    try {
      if (config.downloadRow) { await config.downloadRow(row); return; }
      const fields: [string, string][] = [...allColumns.map(c => [c.label, cellText(c, row)] as [string, string]), ...(config.more?.(row) ?? [])];
      await downloadReportTable({
        title: `${config.title} · ${refOf(row)}`,
        subtitle: config.detailTitle?.(row),
        headers: ['Field', 'Value'],
        rows: fields.map(([a, b]) => [a, b]),
        aligns: ['left', 'left'],
        meta: [{ label: 'Record', value: refOf(row) }, { label: 'Status', value: stageText(row) }],
      }, 'pdf', config.reportSection ?? config.home?.label ?? 'Finance');
      say('PDF downloaded');
    } catch {
      say('The file could not be created. Please try again.');
    }
  };

  const finishForm = async (work: unknown, fallback: string) => {
    if (work instanceof Promise) setSaving(true);
    const result = await settle(work);
    setSaving(false);
    if (result.error) { setSaveError(result.error); return; }
    setValues({});
    setFormOpen(false);
    say(result.message || fallback);
  };
  const submitForm = () => {
    if ((!form && !editing) || saving) return;
    const bad: Record<string, boolean> = {};
    for (const section of formSections) {
      for (const field of section.fields) {
        if (field.required && !String(values[field.name] ?? '').trim()) bad[field.name] = true;
      }
    }
    for (const name of drawn?.missing?.(values) ?? []) bad[name] = true;
    setFormErrors(bad);
    if (Object.keys(bad).length) return;
    setSaveError('');
    if (editing) { void finishForm(config.edit?.onSave(editing, values), 'Saved'); return; }
    void finishForm(form?.onSubmit(values), form?.flowNote ? `Submitted — now with ${form.flowNote}` : 'Saved');
  };

  const fileButtons = (
    <div className="btn-group">
      <button className="btn btn-excel" onClick={() => void exportReport('xlsx')}><Icon name="file" size={18} />Excel</button>
      <button className="btn btn-pdf" onClick={() => void exportReport('pdf')}><Icon name="file" size={18} />PDF</button>
    </div>
  );
  const headButtons = <>
    <button className="btn btn-secondary" aria-expanded={customize} onClick={() => setCustomize(v => !v)}><Icon name="grid" />Customise</button>
    <button className="btn btn-secondary" disabled={refreshing} aria-busy={refreshing} onClick={() => void refresh()} title={`Updated ${hhmm(updatedAt)}`}><Icon name="refresh" />{refreshing ? 'Refreshing…' : 'Refresh'}</button>
    {fileButtons}
  </>;
  const listCard = (
      <article className="pn tp">
        <header className="ph">
          <span className="pic"><Icon name={config.icon} size={19} /></span>
          <div>
            <h3 ref={listRef} style={{ scrollMarginTop: 90 }}>{config.listTitle || config.title}</h3>
            <p>{config.listSub || 'Click a row to open it'}</p>
          </div>
          {config.views?.length ? (
            <div className="pa">
              <span className="seg2" role="group" aria-label="Show as">
                {(config.viewOrder ?? [...(config.firstView && config.firstView !== 'Table' ? [config.firstView, 'Table'] : ['Table']), ...config.views.map(v => v.label).filter(l => l !== config.firstView)]).map(label => (
                  <button key={label} type="button" className={label === view ? 'on' : ''} aria-pressed={label === view} onClick={() => setView(label)}>{label}</button>
                ))}
              </span>
            </div>
          ) : null}
        </header>

        {tabs.length ? (
          <div className="tabs2" role="tablist">
            {[...(config.noAllTab ? [] : ['All']), ...tabs.map(t => t.label)].map(label => (
              <button
                key={label}
                className={label === tab ? 'on' : ''}
                data-tab={label}
                role="tab"
                aria-selected={label === tab}
                onClick={() => setTab(label)}
              >
                {label}{tabs.find(t => t.label === label)?.render ? null : <b>{tabCount(label)}</b>}
              </button>
            ))}
          </div>
        ) : null}

        {ownTab?.render ? <div data-tab-body={tab}>{ownTab.render(openRow)}</div> : <>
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
          {filterDefs.filter(f => (filterOptions[f.key] ?? []).length > 0).slice(0, 3).map(f => (
            <label key={f.key} className={`fchip${fvals[f.key] ? ' on' : ''}`}>
              <select aria-label={f.label} value={fvals[f.key] ?? ''} onChange={e => setFvals(v => ({ ...v, [f.key]: e.target.value }))}>
                <option value="">{f.label}</option>
                {(filterOptions[f.key] ?? []).map(o => <option key={o} value={o}>{o}</option>)}
              </select>
              <Icon name="down" size={14} />
            </label>
          ))}
          <span className="sp" />
          <button className="btn btn-secondary btn-xs" aria-expanded={panel} onClick={() => setPanel(v => !v)}>
            <Icon name="filter" size={15} />Filters{activeFilters ? <span className="cnt">{activeFilters}</span> : null}
          </button>
          <button className="btn btn-secondary btn-xs" disabled={!selectedRows.length} title={selectedRows.length ? `Excel file of the ${selectedRows.length} selected rows` : 'Tick rows to export only those rows. Excel and PDF at the top export the whole list.'}
            onClick={() => void exportReport('xlsx', selectedRows, `${selectedRows.length} selected rows`)}>
            <Icon name="download" size={15} />Export{selectedRows.length ? <span className="cnt">{selectedRows.length}</span> : null}
          </button>
          {(config.extraButtons ?? []).filter(b => !(config.onCreate && b.label.trim().toLowerCase() === (config.createLabel || 'New').trim().toLowerCase())).map(b => (
            <button key={b.label} className="btn btn-secondary btn-xs" disabled={!!b.disabledReason} title={b.disabledReason}
              onClick={() => {
                if (b.form || b.preset) { openForm(b.preset, b.form ? b.label : ''); return; }
                if (b.view || b.tab) { if (b.view) setView(b.view); if (b.tab) setTab(b.tab); return; }
                if (b.run) void settle(b.run({ query, tab })).then(r => { if (r.error || r.message) say(r.error || r.message || ''); });
              }}>
              {b.icon ? <Icon name={b.icon} size={15} /> : null}{b.label}
            </button>
          ))}
          {config.onCreate ? (
            <button className="btn btn-primary btn-xs" onClick={create}>
              <Icon name="plus" size={15} />{config.createLabel || 'New'}
            </button>
          ) : null}
        </div>

        {panel ? (
          <div className="fpanel" role="group" aria-label="Filters">
            {filterDefs.filter(f => (filterOptions[f.key] ?? []).length > 0).map(f => (
              <label key={f.key}>{f.label}
                <select value={fvals[f.key] ?? ''} onChange={e => setFvals(v => ({ ...v, [f.key]: e.target.value }))}>
                  <option value="">All</option>
                  {(filterOptions[f.key] ?? []).map(o => <option key={o} value={o}>{o}</option>)}
                </select>
              </label>
            ))}
            {dateOf && desk ? (
              <>
                <label>Reporting period<select value={period} onChange={e => setPeriod(e.target.value as PeriodId)}>{PERIODS.map(p => <option key={p.id} value={p.id}>{p.en}</option>)}</select></label>
                <label>Fiscal year<select value={year} onChange={e => setYear(e.target.value)}><option value="all">All years</option>{years.map(y => <option key={y} value={y}>{y}</option>)}</select></label>
              </>
            ) : null}
            {dateOf ? (
              <>
                <label>From date<input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} /></label>
                <label>To date<input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} /></label>
              </>
            ) : null}
            <div className="fpa">
              <button className="btn btn-secondary btn-xs" onClick={resetFilters}><Icon name="undo" size={15} />Reset all</button>
              <span className="sp" />
              {views.map(v => (
                <span key={v.name} className="vw">
                  <button onClick={() => applyView(v)} title="Apply this saved view">{v.name}</button>
                  <button className="vx" aria-label={`Delete saved view ${v.name}`} onClick={() => storeViews(views.filter(x => x.name !== v.name))}><Icon name="x" size={12} /></button>
                </span>
              ))}
              <label style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <input placeholder="Name this view" aria-label="Name for the saved view" value={viewName} onChange={e => setViewName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') saveView(); }} style={{ width: 160 }} />
              </label>
              <button className="btn btn-secondary btn-xs" disabled={!viewName.trim()} onClick={saveView}><Icon name="star" size={15} />Save view</button>
            </div>
          </div>
        ) : null}

        {selectedRows.length ? (
          <div className="bulk" role="region" aria-label="Selected rows">
            <b>{selectedRows.length} selected</b>
            <button className="btn btn-secondary btn-xs" onClick={() => void exportReport('xlsx', selectedRows, `${selectedRows.length} selected rows`)}><Icon name="download" size={15} />Excel</button>
            <button className="btn btn-secondary btn-xs" onClick={() => void exportReport('pdf', selectedRows, `${selectedRows.length} selected rows`)}><Icon name="file" size={15} />PDF</button>
            {(config.bulkActions ?? []).map(a => {
              const ok = selectedRows.filter(r => a.applies?.(r) ?? true);
              return (
                <button key={a.label} className={`btn btn-xs ${a.tone === 'primary' ? 'btn-primary' : 'btn-secondary'}`} disabled={!ok.length}
                  title={ok.length < selectedRows.length ? `Runs on ${ok.length} of the ${selectedRows.length} selected` : undefined}
                  onClick={() => { setSelected([]); void settle(a.run(ok)).then(r => say(r.error || r.message || `${a.label}: ${ok.length} done`)); }}>
                  {a.icon ? <Icon name={a.icon} size={15} /> : null}{a.label}
                </button>
              );
            })}
            {config.onDelete ? (() => {
              const ok = selectedRows.filter(r => delState(r) === true);
              return (
                <button className="btn btn-secondary btn-xs dng" disabled={!ok.length}
                  title={ok.length < selectedRows.length ? `${selectedRows.length - ok.length} of the selected cannot be deleted` : undefined}
                  onClick={() => setConfirmDel(ok)}><Icon name="trash" size={15} />Delete{ok.length ? ` (${ok.length})` : ''}</button>
              );
            })() : null}
            <span className="sp" />
            <button className="btn btn-secondary btn-xs" onClick={() => setSelected([])}>Clear selection</button>
          </div>
        ) : null}

        {error ? <p className="rnote cr"><Icon name="alert" /><span>{error}</span></p> : null}

        {loading ? (
          <div className="empty"><b>Loading records…</b></div>
        ) : view !== 'Table' && (filtered.length || config.views?.find(v => v.label === view)?.always) ? (
          config.views?.find(v => v.label === view)?.render(filtered, openRow)
        ) : (
          <>
          <div className="tw">
            <table className={`t${config.titleFirst ? ' tf' : ''}${config.titleFirst && config.columns.length > 7 ? ' many' : ''}${config.columns.length > 7 && config.columns.some(c => c.clamp) ? ' wide' : ''}`}>
              <thead>
                <tr>
                  <th className="cb"><input type="checkbox" aria-label="Select every row on this page" checked={allOnPage} onChange={togglePage} /></th>
                  {columns.map(col => {
                    const dir = sort?.key === col.key ? sort.dir : 0;
                    return (
                      <th key={col.key}
                        className={`sortable${col.kind === 'money' || col.kind === 'num' ? ' r' : ''}`}
                        aria-sort={dir === 1 ? 'ascending' : dir === -1 ? 'descending' : 'none'}
                        tabIndex={0}
                        title="Sort"
                        onClick={() => toggleSort(col.key)}
                        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleSort(col.key); } }}>
                        {col.label}<span className="si" aria-hidden="true">{dir === -1 ? '▼' : '▲'}</span>
                      </th>
                    );
                  })}
                  <th className="ra"><span className="sr">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map(row => {
                  const status = config.statusOf(row);
                  const id = config.idOf(row);
                  const del = delState(row);
                  return (
                    <tr
                      key={id}
                      data-i={id}
                      data-st={status}
                      className={selected.includes(id) ? 'sel' : undefined}
                      tabIndex={0}
                      onClick={() => openRow(row)}
                      onKeyDown={e => { if (e.key === 'Enter' && e.target === e.currentTarget) openRow(row); }}
                    >
                      <td className="cb" onClick={e => e.stopPropagation()}>
                        <input type="checkbox" aria-label={`Select ${refOf(row)}`} checked={selected.includes(id)} onChange={() => toggleRow(id)} />
                      </td>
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
                        if (col.clamp) return <td key={col.key}><span className="clamp2" title={cellText(col, row)}>{cellText(col, row)}</span></td>;
                        if (col.kind === 'progress' && cellText(col, row) === '—') return <td key={col.key}>—</td>;
                        if (col.kind === 'progress') {
                          const n = Number(cellText(col, row).replace(/[^\d.]/g, '')) || 0;
                          return <td key={col.key}><span className="pgb"><i style={{ width: `${n}%` }} /></span><span className="pgv">{n}%</span></td>;
                        }
                        return <td key={col.key} className={/^\d{1,2} \p{L}+ \d{4}|^\d{4}-\d\d-\d\d$/u.test(cellText(col, row)) ? 'dt' : undefined}>{cellText(col, row)}</td>;
                      })}
                      <td className="ra acts" onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
                        <button className="rbtn" title="View" aria-label={`View ${refOf(row)}`} onClick={() => openRow(row)}><Icon name="eye" size={16} /></button>
                        {canEditRow(row) ? <button className="rbtn" title="Edit" aria-label={`Edit ${refOf(row)}`} onClick={() => startEdit(row)}><Icon name="edit" size={16} /></button> : null}
                        <button className="rbtn" title="Download PDF" aria-label={`Download ${refOf(row)} as PDF`} onClick={() => void downloadRow(row)}><Icon name="download" size={16} /></button>
                        {del !== false ? (
                          <button className="rbtn del" title={typeof del === 'string' ? del : 'Delete'} aria-label={`Delete ${refOf(row)}`}
                            aria-disabled={typeof del === 'string'} onClick={() => (typeof del === 'string' ? say(del) : setConfirmDel([row]))}>
                            <Icon name="trash" size={16} />
                          </button>
                        ) : null}
                      </td>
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
          <span data-count>{filtered.length ? `Showing ${safePage * pageSize + 1}–${Math.min(filtered.length, (safePage + 1) * pageSize)} of ${filtered.length}` : 'Showing 0'}{filtered.length !== rows.length - hiddenIds.length ? ` · ${rows.length - hiddenIds.length} in total` : ''}</span>
          <div className="pgs">
            <label>Rows <select aria-label="Rows per page" value={pageSize} onChange={e => setPageSize(Number(e.target.value))}>
              {(desk ? [10, 25, 50, 100] : [25, 50, 100]).map(n => <option key={n} value={n}>{n}</option>)}
            </select></label>
            <button className="btn btn-secondary btn-xs" aria-label="Previous page" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}><Icon name="left" size={15} /></button>
            <b aria-live="polite">{safePage + 1} / {pageCount}</b>
            <button className="btn btn-secondary btn-xs" aria-label="Next page" disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)}><Icon name="right" size={15} /></button>
          </div>
        </div>
        </>}
      </article>
  );
  const whole = (
    <>
      {desk ? <DeskHead desk={desk} extra={headButtons} /> : <section className="head">
        <div className="ht">
          <span className="hic"><Icon name={config.icon} size={26} sw={1.7} /></span>
          <div>
            <h1>{config.title}</h1>
            <p>{config.purpose}</p>
          </div>
        </div>
        <div className="hf hact">
          {headButtons}
        </div>
      </section>}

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

      {desk ? null : <div className="hbar2">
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
      </div>}

      {desk ? <DeskKpis kpis={desk.kpis ?? kpis} trend={desk.trend} active={tab} onPick={desk.kpis ? undefined : name => setTab(name === tab ? homeTab : name)} /> : null}
      {desk?.strip}
      {kpis.length && !desk ? <section className="row k6row" style={{ '--n': kpis.length, '--kc': kpis.length <= 6 ? kpis.length : Math.ceil(kpis.length / 2) } as CSSProperties} aria-label="Key indicators">
        {kpis.map(kpi => {
          const tone = kpi.tone || 'ok';
          return (
            <div
              key={kpi.label}
              className={`pn k6${kpi.tab && kpi.tab === tab ? ' on' : ''}`}
              role="button"
              tabIndex={0}
              aria-label={`${kpi.label}: ${kpi.value}`}
              onClick={() => kpi.tab && setTab(kpi.tab === tab ? homeTab : kpi.tab)}
              onKeyDown={e => { if (e.key === 'Enter' && kpi.tab) setTab(kpi.tab === tab ? homeTab : kpi.tab); }}
            >
              <div className="k6t">
                <span className={`li ${tone}`}><Icon name={kpi.icon || 'grid'} /></span>
                <i className={`k6d ${tone}`} />
              </div>
              <div className="k6l">{kpi.label}</div>
              <div className={`k6v${compactTileValue(kpi.value).length > 7 ? ' long' : ''}`} title={String(kpi.value)}>{compactTileValue(kpi.value)}</div>
              <div className="yoy" title={typeof kpi.note === 'string' ? kpi.note : undefined}>{kpi.note}</div>
            </div>
          );
        })}
      </section> : null}

      {config.note && !desk ? <p className="rnote in"><Icon name="info" /><span>{config.note}</span></p> : null}
      {(desk ? [] : config.notes ?? []).map((n, i) => <p key={i} className={`rnote ${n.tone || 'in'}`}><Icon name="info" /><span>{n.text}</span></p>)}
      {desk?.panels}
      {config.panels && !desk ? <section className="rgrid" style={{ '--c': config.panelColumns ?? 2 } as CSSProperties}>{config.panels(rows)}</section> : null}

      {desk?.aside}
      {listCard}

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

            {flow.length ? (
              <ol className="wfs">
                {flow.map((stage, i) => {
                  const at = flow.indexOf(config.flowStage?.(open) ?? stageText(open));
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
                {config.detailTop?.(open)}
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
                    {config.documents(open).map((doc, i) => (
                      <li key={doc.href ?? doc.name + i}>
                        <span className="li in"><Icon name="file" size={17} /></span>
                        <div className="lt"><strong>{doc.name}</strong><small>{doc.meta}</small></div>
                        {doc.href ? <a className="btn btn-secondary btn-xs" href={doc.href} download={doc.name}><Icon name="download" size={15} />Download</a> : null}
                      </li>
                    ))}
                  </ul>
                ) : <p className="muted">No documents yet.</p>}
                {config.onAttach ? (
                  <label className="drop" aria-busy={saving}>
                    <Icon name="upload" size={18} />
                    <span>{saving ? 'Adding…' : <>Drop files or <u>browse</u></>}</span>
                    <small>{fileKinds(config.attachVideo, config.attachGpx).words} · up to 10 MB</small>
                    <input type="file" multiple hidden disabled={saving} accept={fileKinds(config.attachVideo, config.attachGpx).accept}
                      onChange={async e => {
                        const { files, tooBig } = await readFiles(e.target);
                        if (tooBig.length) say(`Too large (over 10 MB): ${tooBig.join(', ')}`);
                        if (!files.length) return;
                        setSaving(true);
                        const result = await settle(config.onAttach?.(open, JSON.stringify(files)));
                        setSaving(false);
                        say(result.error || result.message || 'Document added');
                      }} />
                  </label>
                ) : null}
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
                        onClick={async () => {
                          const text = comment.trim();
                          setComment('');
                          const result = await settle(config.onComment?.(open, text));
                          if (result.error) setComment(text);
                          say(result.error || 'Comment posted');
                        }}>Post</button>
                    </div>
                  ) : null}
                </section>
              ) : null}
            </div>

            {open ? (
              <footer>
                {canEditRow(open) ? <button className="btn btn-secondary" onClick={() => startEdit(open)}><Icon name="edit" size={15} />Edit</button> : null}
                <button className="btn btn-secondary" onClick={() => void downloadRow(open)}><Icon name="download" size={15} />PDF</button>
                {delState(open) === true ? <button className="btn btn-secondary dng" onClick={() => setConfirmDel([open])}><Icon name="trash" size={15} />Delete</button> : null}
                <span className="sp" />
                {(config.actions ?? []).filter(a => a.show?.(open) ?? true).map(action => (
                  <button
                    key={action.label}
                    className={`btn ${action.tone === 'danger' ? 'btn-secondary dng' : action.tone === 'primary' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => runAction(action, open)}
                  >
                    {action.label}
                  </button>
                ))}
              </footer>
            ) : null}
          </aside>
        </div>
      ) : null}

      {formOpen && drawn?.render ? (
        <div className="ov">
          <form className="mdl rq" role="dialog" aria-modal="true" aria-labelledby="mdlh" noValidate onSubmit={e => { e.preventDefault(); submitForm(); }}>
            {drawn.render({
              values, errors: formErrors, saving, error: saveError, editing: !!editing, say, close: () => setFormOpen(false),
              title: (editing ? config.edit?.title : drawn.title) || '', submit: (editing ? config.edit?.submit : drawn.submit) || '',
              fill: patch => setValues(v => ({ ...v, ...patch })),
              draft: !editing && drawn.onDraft ? () => { setSaveError(''); void finishForm(drawn.onDraft?.(values), 'Saved as draft'); } : undefined,
            })}
          </form>
        </div>
      ) : formOpen && (form || editing) ? (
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
              <h2 id="mdlh">{editing ? config.edit?.title : form?.title}</h2>
              <button type="button" className="xb" aria-label="Close" onClick={() => setFormOpen(false)}><Icon name="x" size={18} /></button>
            </header>
            <div className="mb">
              {formSections.map(section => (
                <fieldset key={section.legend}>
                  <legend>{section.legend}</legend>
                  <div className="fg">
                    {section.fields.map(field => {
                      const id = `f-${field.name}`;
                      const bad = formErrors[field.name];
                      if (field.bare && field.render) return <Fragment key={field.name}>{field.render({ id, value: values[field.name] ?? '', onChange: v => changeField(field.name, v), values })}</Fragment>;
                      return (
                        <div key={field.name} className={`ff${field.wide ? ' wide' : ''}${bad ? ' bad' : ''}`}>
                          <label htmlFor={id}>{field.label}{field.required ? <em aria-hidden="true">*</em> : null}</label>
                          {field.render ? field.render({ id, value: values[field.name] ?? '', onChange: v => changeField(field.name, v), values }) : field.kind === 'select' && field.multiple ? (
                            <MultiSelect id={id} value={values[field.name]} options={field.optionsOf?.(values) ?? field.options ?? []} onChange={v => changeField(field.name, v)} />
                          ) : field.kind === 'select' ? (
                            <select id={id} value={values[field.name] ?? ''} onChange={e => changeField(field.name, e.target.value)}>
                              <option value="">Select…</option>
                              {fieldOptions(field, values).map(o => <option key={o} value={o}>{o}</option>)}
                            </select>
                          ) : field.kind === 'textarea' ? (
                            <textarea id={id} rows={3} value={values[field.name] ?? ''} onChange={e => changeField(field.name, e.target.value)} />
                          ) : field.kind === 'file' ? (
                            <FileField id={id} value={values[field.name]} video={field.video} gpx={field.gpx} mail={field.mail} maxMb={field.maxMb} onChange={v => changeField(field.name, v)} onTooBig={names => say(`Too large (over ${field.maxMb || 10} MB): ${names.join(', ')}`)} />
                          ) : (
                            <input
                              id={id}
                              type={field.kind === 'number' || field.kind === 'money' ? 'number' : field.kind === 'date' ? 'date' : 'text'}
                              placeholder={field.kind === 'money' ? 'AED' : undefined}
                              value={values[field.name] ?? ''}
                              onChange={e => changeField(field.name, e.target.value)}
                            />
                          )}
                          <small className="err" hidden={!bad}>This field is required</small>
                        </div>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
              {form?.hint ? form.hint(values) : null}
              {!editing && form?.flowNote ? <p className="fnote"><Icon name="history" size={15} />After you submit: {form.flowNote}</p> : null}
              {saveError ? <p className="rnote cr" role="alert" ref={showError}><Icon name="alert" /><span>{saveError}</span></p> : null}
            </div>
            <footer>
              <button type="button" className="btn btn-secondary" onClick={() => setFormOpen(false)}>Cancel</button>
              {!editing && form?.onDraft ? <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => { setSaveError(''); void finishForm(form?.onDraft?.(values), 'Saved as draft'); }}>Save as draft</button> : null}
              <button type="submit" className="btn btn-primary" disabled={saving} aria-busy={saving}><Icon name="send" />{saving ? 'Saving…' : editing ? config.edit?.submit : form?.submit}</button>
            </footer>
          </form>
        </div>
      ) : null}

      {asking?.action.ask ? (
        <div className="ov" onClick={e => { if (e.target === e.currentTarget) setAsking(null); }}>
          <form className="mdl cfm" role="dialog" aria-modal="true" aria-labelledby="askh" noValidate onSubmit={e => { e.preventDefault(); setSaveError(''); void submitAsk(); }}>
            <header>
              <h2 id="askh">{asking.action.ask.title}</h2>
              <button type="button" className="xb" aria-label="Close" onClick={() => setAsking(null)}><Icon name="x" size={18} /></button>
            </header>
            <div className="mb">
              {asking.action.ask.note ? <p className="fnote"><Icon name="info" size={15} />{asking.action.ask.note}</p> : null}
              <div className="fg">
                {askFields(asking.row, asking.action.ask).map(field => {
                  const id = `a-${field.name}`;
                  const bad = askBad[field.name];
                  return (
                    <div key={field.name} className={`ff wide${bad ? ' bad' : ''}`}>
                      <label htmlFor={id}>{field.label}{field.required ? <em aria-hidden="true">*</em> : null}</label>
                      {field.render ? field.render({ id, value: askVals[field.name] ?? '', onChange: v => setAskVals(now => ({ ...now, [field.name]: v })), values: askVals }) : field.kind === 'select' && field.multiple ? (
                        <MultiSelect id={id} value={askVals[field.name]} options={field.optionsOf?.(askVals) ?? field.options ?? []} onChange={v => setAskVals(now => ({ ...now, [field.name]: v }))} />
                      ) : field.kind === 'select' ? (
                        <select id={id} value={askVals[field.name] ?? ''} onChange={e => { const next = { ...askVals, [field.name]: e.target.value }; setAskVals({ ...next, ...asking.action.ask?.onValue?.(field.name, next) }); }}>
                          <option value="">Select…</option>
                          {fieldOptions(field, askVals).map(o => <option key={o} value={o}>{o}</option>)}
                        </select>
                      ) : field.kind === 'textarea' ? (
                        <textarea id={id} rows={3} value={askVals[field.name] ?? ''} onChange={e => setAskVals(v => ({ ...v, [field.name]: e.target.value }))} />
                      ) : field.kind === 'file' ? (
                        <FileField id={id} value={askVals[field.name]} video={field.video} gpx={field.gpx} mail={field.mail} maxMb={field.maxMb} onChange={v => setAskVals(now => ({ ...now, [field.name]: v }))} onTooBig={names => say(`Too large (over ${field.maxMb || 10} MB): ${names.join(', ')}`)} />
                      ) : (
                        <input id={id} type={field.kind === 'date' ? 'date' : field.kind === 'number' || field.kind === 'money' ? 'number' : 'text'} value={askVals[field.name] ?? ''} onChange={e => setAskVals(v => ({ ...v, [field.name]: e.target.value }))} />
                      )}
                      <small className="err" hidden={!bad}>This field is required</small>
                    </div>
                  );
                })}
              </div>
              {saveError ? <p className="rnote cr" role="alert" ref={showError}><Icon name="alert" /><span>{saveError}</span></p> : null}
            </div>
            <footer>
              <button type="button" className="btn btn-secondary" onClick={() => setAsking(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={saving} aria-busy={saving}>{saving ? 'Saving…' : asking.action.ask.submit}</button>
            </footer>
          </form>
        </div>
      ) : null}

      {confirmDel ? (
        <div className="ov" onClick={e => { if (e.target === e.currentTarget) setConfirmDel(null); }}>
          <div className="mdl cfm" role="alertdialog" aria-modal="true" aria-labelledby="cfmh">
            <header>
              <h2 id="cfmh">Delete {confirmDel.length === 1 ? refOf(confirmDel[0]) : `${confirmDel.length} records`}?</h2>
              <button type="button" className="xb" aria-label="Close" onClick={() => setConfirmDel(null)}><Icon name="x" size={18} /></button>
            </header>
            <div className="mb"><p>{confirmDel.length === 1 ? 'This record' : 'These records'} will be removed from the list. You can undo for 8 seconds.</p></div>
            <footer>
              <button type="button" className="btn btn-secondary" autoFocus onClick={() => setConfirmDel(null)}>Cancel</button>
              <button type="button" className="btn btn-primary dng" onClick={() => startDelete(confirmDel)}><Icon name="trash" size={15} />Delete</button>
            </footer>
          </div>
        </div>
      ) : null}

      {undo ? (
        <div className="undo" role="status" aria-live="polite">
          <span>{undo.rows.length === 1 ? `${refOf(undo.rows[0])} deleted` : `${undo.rows.length} records deleted`}</span>
          <button onClick={undoDelete}>Undo</button>
        </div>
      ) : null}

      <div className={`toast${toast ? ' on' : ''}`} role="status" aria-live="polite">{toast}</div>
    </>
  );
  return desk ? <div className="v2g">{whole}</div> : whole;
}
