'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import '@/styles/admin-console.css';

/*
 * The ONE shared inner-page layout for the Administration department, ported
 * from `design-mockups/prototype-v2/assets/admin-redesign.js`.
 *
 * Each page supplies a config (stages, tabs, columns, actions, details) and its
 * rows; this component owns the frame, KPI strip, filters, table, drawer,
 * modals, comments/@mention and toast. New pages are configs, not copies.
 */

export interface AdminRow {
  id: string;
  no: string;
  title: string;
  sub?: string;
  to?: string;
  by?: string;
  stage: string;
  on?: string;
  h?: number;
  pri?: string;
  date?: string;
  thread?: string;
  comments?: number;
  search?: string;
}

export interface AdminStage { id: string; label: string; sub: string }
export interface AdminStageLabel { label: string; cls: string; short: string }
export interface AdminKpi { label: string; sub: string; tab?: string; bad?: boolean; value: (rows: AdminRow[]) => ReactNode }
export interface AdminFilter { key: string; label: string; options: string[] }
export interface AdminColumn {
  header: string;
  key?: keyof AdminRow | string;
  render?: (row: AdminRow, ctx: AdminRowContext) => ReactNode;
  sortValue?: (row: AdminRow) => string | number;
}
export interface AdminAction { id: string; label: string; primary?: boolean }

export interface AdminRowContext {
  me: string;
  isManager: boolean;
  slaState: (row: AdminRow) => '' | 'warn' | 'bad';
  waiting: (row: AdminRow) => boolean;
}

export interface AdminConsoleConfig {
  title: string;
  purpose: string;
  icon: ReactNode;
  noun: string;
  me: string;
  isManager: boolean;
  deleg?: string;
  delegFrom?: string;
  outOfOffice?: boolean;
  reminderRules?: boolean;
  rules?: boolean;
  secondaryActions?: { label: string; onClick: () => void }[];
  primaryAction?: { label: string; onClick: () => void };
  stages: AdminStage[];
  stepIds: string[];
  stageLabels: Record<string, AdminStageLabel>;
  activeStages: string[];
  kpis: AdminKpi[];
  tabs: { id: string; label: string; test: (row: AdminRow) => boolean }[];
  filters: AdminFilter[];
  columns: AdminColumn[];
  bulk?: { id: string; label: string }[];
  onBulk?: (action: string, rows: AdminRow[]) => string | void;
  isWaiting: (row: AdminRow) => boolean;
  actions: (row: AdminRow) => AdminAction[];
  onAction: (action: string, row: AdminRow) => string | void;
  details: (row: AdminRow, ctx: AdminRowContext) => { label: string; value: ReactNode }[];
  activity?: (row: AdminRow) => { kind: string; title: ReactNode; when: string }[];
  comments?: (row: AdminRow) => { id: string; author: string; text: string; when: string }[];
  onComment?: (row: AdminRow, text: string) => void;
  thread?: (row: AdminRow) => { kind: string; no: string; title: string; date: string }[] | null;
  meta?: (row: AdminRow) => string;
  foot?: string;
  empty?: string;
  onOpen: (row: AdminRow) => void;
  onNew?: () => void;
  onExport?: (kind: 'excel' | 'pdf') => void;
}

const I = (p: ReactNode, w = 18) => (
  <svg className="gx-i" width={w} height={w} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p}</svg>
);
const IC = {
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  chev: <path d="m6 9 6 6 6-6" />,
  filter: <path d="M3 5h18l-7 8v6l-4 2v-8z" />,
  cols: <path d="M4 4v16M10 4v16M16 4v16M20 4v16M4 9h16M4 15h16" />,
  stage: <path d="M4 6h16M4 12h10M4 18h6" />,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  chat: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />,
  more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
  ooo: <><circle cx="9" cy="8" r="4" /><path d="M2 21a7 7 0 0 1 14 0M17 11l2 2 4-4" /></>,
  bell: <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21a2 2 0 0 0 4 0" />,
  exp: <path d="M12 3v12M7 10l5 5 5-5M4 20h16" />,
  arrowUp: <path d="m8 14 4-4 4 4" />,
  arrowDown: <path d="m16 10-4 4-4-4" />,
  arrows: <path d="m8 9 4-4 4 4M16 15l-4 4-4-4" />,
};

const AVC = ['#004D72', '#A75623', '#4A4A33', '#5E5555', '#00618f', '#7a3c14'];
const avatarColor = (name: string) => {
  let s = 0;
  for (let i = 0; i < name.length; i++) s += name.charCodeAt(i);
  return AVC[s % AVC.length];
};
const initials = (name: string) => name.split(' ').map(w => w[0]).slice(0, 2).join('');
const waitLabel = (h?: number) => {
  if (!h) return '—';
  const d = Math.floor(h / 24), r = h % 24;
  return `${d ? `${d}d ` : ''}${r}h`;
};
const parseWhen = (date?: string): number => {
  if (!date) return 0;
  const ms = Date.parse(date);
  return Number.isFinite(ms) ? ms : 0;
};

export default function AdminConsole({ config, rows }: { config: AdminConsoleConfig; rows: AdminRow[] }) {
  const [tab, setTab] = useState(config.tabs[0]?.id ?? 'all');
  const [stage, setStage] = useState('');
  const [query, setQuery] = useState('');
  const [filterVals, setFilterVals] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [sort, setSort] = useState<{ index: number; dir: 1 | -1 }>({ index: -1, dir: 1 });
  const [openId, setOpenId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<'details' | 'thread' | 'activity' | 'comments'>('details');
  const [comment, setComment] = useState('');
  const [mentionOpen, setMentionOpen] = useState(false);
  const [modal, setModal] = useState<null | 'ooo' | 'rules'>(null);
  const [toast, setToast] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  const active = (row: AdminRow) => config.activeStages.includes(row.stage);
  const slaState = (row: AdminRow): '' | 'warn' | 'bad' => {
    if (!row.h || !active(row)) return '';
    const lim = row.pri === 'High' || row.pri === 'Urgent' ? 60 : 120;
    if (row.h >= lim) return 'bad';
    if (row.h >= lim * 0.4) return 'warn';
    return '';
  };
  const slaLabel = (row: AdminRow) => {
    const c = slaState(row);
    if (!c) return '';
    const lim = row.pri === 'High' || row.pri === 'Urgent' ? 60 : 120;
    return c === 'bad' ? 'Escalated' : (row.h ?? 0) >= lim * 0.8 ? '2nd reminder' : 'Reminded';
  };
  const ctx: AdminRowContext = {
    me: config.me,
    isManager: config.isManager,
    slaState,
    waiting: config.isWaiting,
  };

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2600);
  };
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  const tabs = useMemo(() => config.tabs.map(t => ({
    ...t, count: rows.filter(t.test).length,
  })), [config.tabs, rows]);

  const currentTab = config.tabs.find(t => t.id === tab);
  const listed = useMemo(() => {
    const q = query.trim().toLowerCase();
    let out = rows.filter(r => {
      if (currentTab && !currentTab.test(r)) return false;
      if (stage && r.stage !== stage) return false;
      for (const [k, v] of Object.entries(filterVals)) {
        if (v && String((r as unknown as Record<string, unknown>)[k] ?? '') !== v) return false;
      }
      if (q) {
        const hay = `${r.no} ${r.title} ${r.sub ?? ''} ${r.search ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (sort.index >= 0 && config.columns[sort.index]) {
      const col = config.columns[sort.index];
      const val = (r: AdminRow) => {
        if (col.sortValue) return col.sortValue(r);
        if (col.key === 'no') return r.no;
        if (col.key === 'title') return r.title;
        if (col.key === 'stage') return config.stageLabels[r.stage]?.label ?? r.stage;
        if (col.key === 'who') return r.on ?? '';
        if (col.key === 'sla') return r.h ?? 0;
        if (col.key) return String((r as unknown as Record<string, unknown>)[col.key] ?? '');
        return '';
      };
      out = [...out].sort((a, b) => {
        const x = val(a), y = val(b);
        return (x > y ? 1 : x < y ? -1 : 0) * sort.dir;
      });
    }
    return out;
  }, [rows, currentTab, stage, query, filterVals, sort, config.columns, config.stageLabels]);

  const openRow = rows.find(r => r.id === openId) ?? null;
  const toggleSort = (index: number) => {
    setSort(s => s.index === index ? { index, dir: s.dir === 1 ? -1 : 1 } : { index, dir: 1 });
  };
  const toggleSelect = (id: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const openDrawer = (row: AdminRow, initial: typeof drawerTab = 'details') => {
    setOpenId(row.id);
    setDrawerTab(initial);
    setComment('');
    setMentionOpen(false);
  };
  const doAction = (action: string, row: AdminRow) => {
    if (action === 'comment') { setDrawerTab('comments'); return; }
    const msg = config.onAction(action, row);
    if (typeof msg === 'string' && msg) showToast(msg);
  };
  const runBulk = (action: string) => {
    if (action === 'clear') { setSelected(new Set()); return; }
    const chosen = rows.filter(r => selected.has(r.id));
    if (action === 'export' && config.onExport) config.onExport('excel');
    const msg = config.onBulk?.(action, chosen);
    setSelected(new Set());
    if (typeof msg === 'string' && msg) showToast(msg);
  };

  const people = useMemo(() => {
    const set = new Set<string>([config.me]);
    rows.forEach(r => { if (r.by) set.add(r.by); if (r.on && r.on !== '—') set.add(r.on); });
    return [...set].filter(Boolean).sort();
  }, [rows, config.me]);
  const mentionQuery = (() => {
    const m = comment.slice(0, textRef.current?.selectionStart ?? comment.length).match(/@([\w ]*)$/);
    return m ? m[1].toLowerCase() : null;
  })();
  const mentionList = mentionQuery === null ? [] : people.filter(p =>
    p.toLowerCase().startsWith(mentionQuery) || p.toLowerCase().includes(` ${mentionQuery}`));

  const sendComment = () => {
    if (!openRow) return;
    const text = comment.trim();
    if (!text) return;
    config.onComment?.(openRow, text);
    setComment('');
    setMentionOpen(false);
    showToast('Comment added');
  };

  const stagePill = (row: AdminRow) => {
    const s = config.stageLabels[row.stage] ?? { label: row.stage, cls: 'st-draft', short: row.stage };
    return <span className={`ol-stage ${s.cls}`}>{s.label}</span>;
  };
  const whoCell = (row: AdminRow) => {
    if (!row.on || row.on === '—') return '—';
    return (
      <span className="ol-who">
        <span className="ol-av" style={{ background: avatarColor(row.on) }}>{initials(row.on)}</span>
        {row.on === config.me ? 'You' : row.on}
      </span>
    );
  };
  const slaCell = (row: AdminRow) => {
    if (!row.h || !active(row)) return '—';
    const c = slaState(row);
    return <span className={`ol-sla ${c}`}><i />{waitLabel(row.h)}{slaLabel(row) ? ` · ${slaLabel(row)}` : ''}</span>;
  };
  const defaultActivity = (row: AdminRow) => {
    const list: { kind: string; title: ReactNode; when: string }[] = [
      { kind: 'ok', title: `Created by ${row.by || 'system'}`, when: row.date || '' },
    ];
    if (active(row) && row.h) {
      const lim = row.pri === 'High' || row.pri === 'Urgent' ? 60 : 120;
      if (row.h >= lim * 0.4) list.push({ kind: 'sys', title: `Automatic reminder sent to ${row.on}`, when: `after ${Math.round(lim * 0.4)} h` });
      if (row.h >= lim * 0.8) list.push({ kind: 'sys', title: `Second reminder sent to ${row.on}`, when: `after ${Math.round(lim * 0.8)} h` });
      if (row.h >= lim) list.push({ kind: 'sys', title: `Escalated to ${row.on === config.me ? 'the Administration head' : 'their manager'}`, when: `after ${row.pri === 'High' ? '2.5' : '5'} working days` });
    }
    return list;
  };

  const steps = config.stepIds;
  const stepIndex = openRow ? (openRow.stage === 'returned' ? 0 : steps.indexOf(openRow.stage)) : -1;
  const drawerActions = openRow ? config.actions(openRow) : [];

  return (
    <div className="admin-console">
      <section className="ol-head">
        <div className="ht">
          <span className="hic" aria-hidden="true">{config.icon}</span>
          <div>
            <h1>{config.title}</h1>
            <p>{config.purpose}</p>
          </div>
        </div>
        <div className="ol-acts">
          {config.outOfOffice && (
            <button type="button" className="btn btn-secondary" onClick={() => setModal('ooo')}>{I(IC.ooo, 16)} Out of office</button>
          )}
          {config.reminderRules && (
            <button type="button" className="btn btn-secondary" onClick={() => setModal('rules')}>{I(IC.bell, 16)} Reminder rules</button>
          )}
          {config.secondaryActions?.map(a => (
            <button key={a.label} type="button" className="btn btn-secondary" onClick={a.onClick}>{a.label}</button>
          ))}
          <div className="btn-group">
            <button type="button" className="btn btn-excel" onClick={() => config.onExport?.('excel')} disabled={!config.onExport}>
              {I(IC.exp, 15)} Excel
            </button>
            <button type="button" className="btn btn-pdf" onClick={() => config.onExport?.('pdf')} disabled={!config.onExport}>
              {I(IC.exp, 15)} PDF
            </button>
          </div>
          {config.primaryAction && (
            <button type="button" className="btn btn-primary" onClick={config.primaryAction.onClick}>{config.primaryAction.label}</button>
          )}
        </div>
      </section>

      {config.deleg && (
        <div className="ol-deleg" role="status">
          {I(IC.ooo, 18)}
          <span>You are covering for <b>{config.delegFrom ?? 'a colleague'}</b>. {config.deleg}</span>
          <span className="sp" />
        </div>
      )}

      <section className="ol-k4" aria-label="Key indicators">
        {config.kpis.map(k => (
          <button key={k.label} type="button" className={`pn${k.bad ? ' bad' : ''}`}
            aria-pressed={k.tab ? tab === k.tab : undefined}
            onClick={() => { if (k.tab) { setTab(k.tab); setStage(''); setSelected(new Set()); } }}>
            <small>{k.label}</small>
            <strong>{k.value(rows)}</strong>
            <em>{k.sub}</em>
          </button>
        ))}
      </section>

      <div className="gx-bar">
        <label className="gx-fld gxg gx-search">
          {I(IC.search)}
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by number, subject or recipient" aria-label="Search" />
        </label>
        <label className="gx-fld gxg gx-sel gx-view">
          {I(IC.cols)}
          <select value={tab} onChange={e => { setTab(e.target.value); setStage(''); setSelected(new Set()); }} aria-label="Show">
            {tabs.map(t => <option key={t.id} value={t.id}>{t.label} ({t.count})</option>)}
          </select>
        </label>
        <label className="gx-fld gxg gx-sel">
          {I(IC.stage)}
          <select value={stage} onChange={e => setStage(e.target.value)} aria-label="Stage">
            <option value="">All stages</option>
            {config.stages.map(s => (
              <option key={s.id} value={s.id}>{s.label} ({rows.filter(r => r.stage === s.id).length})</option>
            ))}
          </select>
        </label>
        {config.filters.map(f => (
          <label key={f.key} className="gx-fld gxg gx-sel">
            {I(IC.filter, 16)}
            <select value={filterVals[f.key] ?? ''} onChange={e => setFilterVals(v => ({ ...v, [f.key]: e.target.value }))} aria-label={f.label}>
              <option value="">{f.label}</option>
              {f.options.map(o => <option key={o} value={o}>{o}</option>)}
            </select>
          </label>
        ))}
        <button type="button" className="gx-btn gxg ico big" onClick={() => showToast('More filters: date range, amount, created by')} aria-label="More filters">
          {I(IC.filter)}
        </button>
        <button type="button" className="gx-btn gxg ico big" onClick={() => showToast('Choose and reorder columns')} aria-label="Choose columns">
          {I(IC.cols)}
        </button>
      </div>

      <article className="gxg gx-tbl">
        {config.bulk && (
          <div className={`ol-bulk gx-bulk${selected.size ? ' on' : ''}`} role="region" aria-label="Bulk actions">
            <b>{selected.size} selected</b><span className="sp" />
            {config.bulk.map(b => (
              <button key={b.id} type="button" className="gx-btn gxg sm" onClick={() => runBulk(b.id)}>{b.label}</button>
            ))}
            <button type="button" className="gx-btn gxg sm" onClick={() => runBulk('clear')}>Clear</button>
          </div>
        )}
        <div style={{ overflow: 'auto' }}>
          <table className="ol-tbl gx-t" data-table-design="custom">
            <thead>
              <tr>
                {config.bulk && (
                  <th style={{ width: 44 }}>
                    <input type="checkbox" className="gx-ck" aria-label="Select all"
                      checked={listed.length > 0 && listed.every(r => selected.has(r.id))}
                      onChange={e => setSelected(e.target.checked ? new Set(listed.map(r => r.id)) : new Set())} />
                  </th>
                )}
                {config.columns.map((c, i) => (
                  <th key={`${c.header}-${i}`} aria-sort={sort.index === i ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" className={`gx-sort${sort.index === i ? ' on' : ''}`} onClick={() => toggleSort(i)}>
                      {c.header}
                      {I(sort.index === i ? (sort.dir > 0 ? IC.arrowUp : IC.arrowDown) : IC.arrows, 13)}
                    </button>
                  </th>
                ))}
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {listed.length === 0 ? (
                <tr><td colSpan={config.columns.length + (config.bulk ? 2 : 1)} className="ol-empty">{config.empty ?? 'Nothing here. Good work.'}</td></tr>
              ) : listed.map(r => (
                <tr key={r.id} className={selected.has(r.id) ? 'sel' : ''} data-id={r.id}
                  onClick={() => openDrawer(r)}>
                  {config.bulk && (
                    <td onClick={e => e.stopPropagation()}>
                      <input type="checkbox" className="gx-ck" data-c={r.id} checked={selected.has(r.id)}
                        aria-label={`Select ${r.no}`} onChange={() => toggleSelect(r.id)} />
                    </td>
                  )}
                  {config.columns.map((c, i) => (
                    <td key={`${r.id}-${i}`}>{c.render ? c.render(r, ctx) : String((r as unknown as Record<string, unknown>)[c.key ?? ''] ?? '—')}</td>
                  ))}
                  <td>
                    <div className="gx-ra">
                      <button type="button" className="gx-btn gxg ico sm" aria-label={`Open ${r.no}`}
                        onClick={e => { e.stopPropagation(); openDrawer(r); }}>{I(IC.eye, 16)}</button>
                      <button type="button" className="gx-btn gxg ico sm gx-cmb" aria-label={`Comments on ${r.no}`}
                        onClick={e => { e.stopPropagation(); openDrawer(r, 'comments'); }}>
                        {I(IC.chat, 16)}{r.comments ? <i>{r.comments}</i> : null}
                      </button>
                      <button type="button" className="gx-btn gxg ico sm" aria-label={`More for ${r.no}`}
                        onClick={e => { e.stopPropagation(); showToast('More: duplicate, print, link, delete'); }}>{I(IC.more, 16)}</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="gx-ft">
          <span>Showing {listed.length} of {rows.length} {config.noun}</span>
          <span className="gx-note">{config.foot}</span>
          <span className="sp" />
          <span>Rows per page</span>
          <span className="gx-rpp gxg">25{I(IC.chev, 16)}</span>
          <span className="gx-pg">
            <button type="button" className="gx-btn gxg ico sm" aria-label="Previous page">‹</button>
            <button type="button" className="gx-btn pri ico sm" aria-current="page">1</button>
            <button type="button" className="gx-btn gxg ico sm" aria-label="Next page">›</button>
          </span>
        </div>
      </article>

      {/* drawer */}
      <div className={`ol-ov${openRow ? ' on' : ''}`} onClick={() => setOpenId(null)} />
      <aside className={`ol-dr${openRow ? ' on' : ''}`} role="dialog" aria-modal="true" aria-labelledby="olDrT">
        {openRow && (
          <>
            <div className="ol-dh">
              <div className="r1">
                <div>
                  <span className="ol-no">{openRow.no}</span> {stagePill(openRow)}
                  <h2 id="olDrT">{openRow.title}</h2>
                  <div className="meta">{config.meta ? config.meta(openRow) : openRow.sub}</div>
                </div>
                <button type="button" className="ol-x" aria-label="Close" onClick={() => setOpenId(null)}>×</button>
              </div>
              {steps.length > 0 && (
                <>
                  <div className="ol-steps">
                    {steps.map((s, j) => (
                      <span key={s} className={j < stepIndex || stepIndex === steps.length - 1 ? 'done' : j === stepIndex ? 'now' : ''} />
                    ))}
                  </div>
                  <div className="ol-stepl">
                    {steps.map(s => <span key={s}>{config.stageLabels[s]?.short ?? s}</span>)}
                  </div>
                </>
              )}
            </div>
            <div className="ol-da">
              {drawerActions.map((a, j) => (
                <button key={a.id} type="button" className={`btn ${a.primary ?? j === 0 ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => doAction(a.id, openRow)}>{a.label}</button>
              ))}
            </div>
            <div className="ol-dt" role="tablist">
              {(['details', 'thread', 'activity', 'comments'] as const).map(t => (
                <button key={t} type="button" role="tab" aria-selected={drawerTab === t}
                  onClick={() => setDrawerTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>
              ))}
            </div>
            <div className="ol-db">
              {drawerTab === 'details' && (
                <dl className="ol-grid">
                  {config.details(openRow, ctx).map(d => (
                    <div key={d.label} style={{ display: 'contents' }}>
                      <dt>{d.label}</dt><dd>{d.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {drawerTab === 'thread' && (() => {
                const th = config.thread?.(openRow) ?? null;
                return th ? (
                  <>
                    <p style={{ margin: '0 0 14px', fontSize: 13, color: '#6B6464' }}>Every letter on this subject, incoming and outgoing, in order.</p>
                    <ul className="ol-tl">
                      {th.map((x, i) => (
                        <li key={`${x.no}-${i}`} className={x.kind}>
                          <b>{x.kind === 'in' ? 'Received' : 'Sent'} · <span className="lnk">{x.no}</span></b>
                          <small>{x.title} · {x.date}</small>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p style={{ color: '#6B6464', fontSize: 13 }}>Not part of a thread yet.</p>
                );
              })()}
              {drawerTab === 'activity' && (() => {
                const acts = config.activity?.(openRow);
                const list = acts && acts.length ? acts : defaultActivity(openRow);
                return (
                  <ul className="ol-tl">
                    {list.map((a, i) => (
                      <li key={i} className={a.kind}><b>{a.title}</b><small>{a.when}</small></li>
                    ))}
                  </ul>
                );
              })()}
              {drawerTab === 'comments' && (() => {
                const list = config.comments?.(openRow) ?? [];
                return list.length ? list.map(c => (
                  <div key={c.id} className="ol-cmt">
                    <span className="ol-av" style={{ background: avatarColor(c.author) }}>{initials(c.author)}</span>
                    <div className="bub">
                      <b>{c.author}</b><small>{c.when}</small>
                      <div style={{ marginTop: 4 }} dangerouslySetInnerHTML={{ __html: c.text }} />
                    </div>
                  </div>
                )) : (
                  <p style={{ color: '#6B6464', fontSize: 13 }}>No comments yet. Ask your question here instead of by email, so it stays with the record.</p>
                );
              })()}
            </div>
            <div className="ol-comp" hidden={drawerTab !== 'comments'}>
              <div className={`ol-ment${mentionOpen && mentionList.length ? ' on' : ''}`} role="listbox" aria-label="Mention someone">
                {mentionList.map(p => (
                  <button key={p} type="button" role="option" onClick={() => {
                    const pos = textRef.current?.selectionStart ?? comment.length;
                    const next = comment.slice(0, pos).replace(/@[\w ]*$/, `@${p} `) + comment.slice(pos);
                    setComment(next); setMentionOpen(false); textRef.current?.focus();
                  }}>
                    <span className="ol-av" style={{ background: avatarColor(p) }}>{initials(p)}</span>{p}
                  </button>
                ))}
              </div>
              <textarea ref={textRef} value={comment} aria-label="Comment"
                placeholder="Write a comment… type @ to mention someone"
                onChange={e => {
                  const v = e.target.value; setComment(v);
                  const m = v.slice(0, e.target.selectionStart).match(/@([\w ]*)$/);
                  setMentionOpen(!!m);
                }} />
              <button type="button" className="btn btn-primary" onClick={sendComment}>Send</button>
            </div>
          </>
        )}
      </aside>

      {/* Out of office */}
      <div className={`ol-md${modal === 'ooo' ? ' on' : ''}`} role="dialog" aria-modal="true" aria-labelledby="oooT">
        <div className="ol-mb">
          <h3 id="oooT">Out of office</h3>
          <p>While you are away, new items waiting for you go to your delegate. It ends by itself on the return date.</p>
          <div className="ol-2">
            <div className="ol-f"><label>From</label><input type="date" defaultValue="2026-12-14" /></div>
            <div className="ol-f"><label>Back on</label><input type="date" defaultValue="2026-12-18" /></div>
          </div>
          <div className="ol-f"><label>Delegate to</label>
            <select defaultValue={people[0] ?? ''}>{people.map(p => <option key={p}>{p}</option>)}</select>
          </div>
          <div className="ol-chk"><input type="checkbox" defaultChecked /><label>Approvals</label></div>
          <div className="ol-chk"><input type="checkbox" /><label>Signatures (needs the same signing level)</label></div>
          <div className="ol-chk"><input type="checkbox" defaultChecked /><label>Move items already waiting for me</label></div>
          <div className="ol-mf">
            <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
            <button type="button" className="btn btn-primary" onClick={() => { setModal(null); showToast('Out of office is on. Your delegate receives your items.'); }}>Turn on</button>
          </div>
        </div>
      </div>

      {/* Reminder rules */}
      <div className={`ol-md${modal === 'rules' ? ' on' : ''}`} role="dialog" aria-modal="true" aria-labelledby="rT">
        <div className="ol-mb">
          <h3 id="rT">Reminder rules</h3>
          <p>What happens when an item waits too long at one person.</p>
          <div className="ol-2">
            <div className="ol-f"><label>First reminder after</label><select defaultValue="48 hours"><option>24 hours</option><option>48 hours</option><option>72 hours</option></select></div>
            <div className="ol-f"><label>Second reminder after</label><select defaultValue="96 hours"><option>96 hours</option><option>120 hours</option></select></div>
          </div>
          <div className="ol-2">
            <div className="ol-f"><label>Escalate after</label><select defaultValue="5 working days"><option>3 working days</option><option>5 working days</option><option>7 working days</option></select></div>
            <div className="ol-f"><label>Escalate to</label><select defaultValue="Their manager"><option>Their manager</option><option>Administration head</option><option>General Manager</option></select></div>
          </div>
          <div className="ol-chk"><input type="checkbox" defaultChecked /><label>High priority: half the time</label></div>
          <div className="ol-mf">
            <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
            <button type="button" className="btn btn-primary" onClick={() => { setModal(null); showToast('Reminder rules saved.'); }}>Save rules</button>
          </div>
        </div>
      </div>

      <div className={`ol-toast${toast ? ' on' : ''}`} role="status" aria-live="polite">{toast}</div>
    </div>
  );
}
