'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Icon, { type IconName } from '@/components/proto-v2/icons';
import type { FormField, SaveResult, Tone } from '@/components/proto-v2/types';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import { navigateTo } from '@/lib/erp-routes';
import { isItProject } from '@/lib/it-workflow';
import { hasOrganizationAccess, inDepartment, normalizeAccess } from '@/lib/access-policy';
import type { Project } from '@/types';

/*
 * What every Projects page shares: loading, saving through /api/projects/*,
 * people and project names, the drawer's Documents / History / Comments, and the
 * Cards, Board, Calendar, Timeline and Heatmap views of the design's switch.
 */

export type Rec = Record<string, unknown>;
export type Prj = Project & { desc?: string; lead?: string; phase?: string; isDeleted?: number; baselineLocked?: unknown; baselineSetAt?: string; scheduleSetAt?: string };

export const HOME = { label: 'Projects', href: '/projects' };
export const CLOSED = ['Completed', 'Cancelled', 'Closed'];
export const PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];

/* ── Dates and money ─────────────────────────────────────────────────── */

const DAY = 86400000;
/** Today in the UAE, as YYYY-MM-DD. */
export const todayIso = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
export const iso = (value: unknown) => String(value || '').slice(0, 10);
export const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
/** Monday of the week that holds `date`. */
export const mondayOf = (date: string) => addDays(date, -((new Date(date).getUTCDay() + 6) % 7));
export const dayText = (value: unknown, year = true) => {
  const date = iso(value);
  return Number.isNaN(Date.parse(date)) ? '—' : new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
};
export const stampText = (value: unknown) => {
  const time = Date.parse(String(value || ''));
  return Number.isNaN(time) ? '—' : new Date(time).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' });
};
export const monthName = () => new Date().toLocaleDateString('en-GB', { month: 'short', timeZone: 'Asia/Dubai' });
export const money = (n: number) => 'AED ' + Math.round(n).toLocaleString('en-US');
/** AED 7.25M / AED 61K / AED 900, as on the design's cards. */
export const short = (n: number) => {
  const size = Math.abs(n);
  if (size >= 1e6) return `AED ${(n / 1e6).toFixed(2).replace(/\.?0+$/, '')}M`;
  return size >= 1e4 ? `AED ${Math.round(n / 1e3)}K` : money(n);
};
export const average = (list: number[]) => list.length ? list.reduce((sum, n) => sum + n, 0) / list.length : 0;
export const sum = <T,>(list: T[], of: (row: T) => number) => list.reduce((total, row) => total + (of(row) || 0), 0);
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/* ── Saving ──────────────────────────────────────────────────────────── */

/** A UUID that also works on plain http, where crypto.randomUUID does not exist. */
export function operationId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export type Saved = SaveResult & { data?: Rec };

/** One change through a governed route, with its own operation id. A refusal comes back as `error`. */
export async function post(path: string, body: Rec, message?: string): Promise<Saved> {
  try {
    const data = await apiJson<Rec>(path, { method: 'POST', body: JSON.stringify({ operationId: operationId(), ...body }) });
    return { message, data };
  } catch (cause) {
    return { error: cause instanceof Error ? cause.message : 'This could not be saved. Please try again.' };
  }
}

/** One change through /api/projects/<route>. */
export const act = (route: string, body: Rec, message?: string) => post('/api/projects/' + route, body, message);

/* ── Loading ─────────────────────────────────────────────────────────── */

interface RecordFile { id: string; recordId: string; projectId: string; name: string; size: number; uploadedBy: string; uploadedAt: string }
interface RecordComment { recordId: string; who: string; text: string; date: string }
interface RecordEvent { recordId: string; action: string; actor: string; details: string; date: string }
interface Notes { files: RecordFile[]; comments: RecordComment[]; history: RecordEvent[]; names: Record<string, string> }
const NO_NOTES: Notes = { files: [], comments: [], history: [], names: {} };

export const isProjectsStaff = (user: Parameters<typeof hasOrganizationAccess>[0]) =>
  hasOrganizationAccess(user) || inDepartment(user, 'Projects', 'Project Management');

export interface ProjectsPage<D> {
  data: D;
  projects: Prj[];
  loading: boolean;
  error: string;
  reload: () => Promise<void>;
  /** Saves, then reloads the page data when it was accepted. */
  save: (route: string, body: Rec, message?: string) => Promise<Saved>;
  /** Name shown for a project; the code is added when two share a name. */
  projectLabel: (id: unknown) => string;
  /** Projects that still take new records, for the forms. */
  openLabels: string[];
  projectId: (label: unknown) => string;
  /** Full name for a stored username or name. */
  person: (who: unknown) => string;
  people: string[];
  isMe: (who: unknown) => boolean;
  staff: boolean;
  manager: boolean;
  /** Department manager or the project's own manager. */
  runs: (projectId: unknown) => boolean;
  /** The drawer's Documents, History and Comments for one register. */
  /** Files on any record of a project, newest first. */
  projectFiles: (projectId: string) => { id: string; name: string; uploadedAt: string }[];
  extras: <T>(idOf: (row: T) => string, projectOf: (row: T) => string) => {
    documents: (row: T) => { name: string; meta: string; href: string }[];
    history: (row: T) => { title: string; meta: string }[];
    comments: (row: T) => { who: string; when: string; text: string }[];
    onComment: (row: T, text: string) => Promise<Saved>;
    onAttach: (row: T, files: string) => Promise<Saved>;
  };
}

export const sentence = (action: string) => { const text = action.replace(/[-_]/g, ' '); return text.charAt(0).toUpperCase() + text.slice(1); };

/** Loads the projects, people and notes every page needs, plus the page's own data. `load` and `ownList` must not change between renders. */
export function useProjects<D>(load: () => Promise<D>, empty: D, ownList?: (data: D) => Prj[]): ProjectsPage<D> {
  const { currentUser, employees } = useERP();
  const staff = isProjectsStaff(currentUser);
  const [state, setState] = useState<{ data: D; projects: Prj[]; notes: Notes }>({ data: empty, projects: [], notes: NO_NOTES });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const turn = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const [data, projects, notes] = await Promise.all([
        load(),
        // Other departments may only read the projects they own, unless the page brings its own list.
        ownList ? [] : staff ? apiJson<Prj[]>('/api/data?table=projects') : apiJson<{ ownedProjects: Prj[] }>('/api/projects/workspace?mine=1').then(r => r.ownedProjects),
        staff ? apiJson<Notes>('/api/projects/records') : NO_NOTES,
      ]);
      if (mine !== turn.current) return;
      setState({ data, notes, projects: (ownList?.(data) ?? projects).filter(p => !p.isDeleted && !isItProject(p)) });
      setError('');
    } catch (cause) {
      if (mine === turn.current) setError(cause instanceof Error ? cause.message : 'Could not load this page.');
    } finally { if (mine === turn.current) setLoading(false); }
  }, [load, staff, ownList]);
  useEffect(() => { void reload(); }, [reload]);

  return useMemo(() => {
    const { projects, notes } = state;
    const names = new Map<string, number>();
    projects.forEach(p => names.set(p.name, (names.get(p.name) || 0) + 1));
    const labels = new Map(projects.map(p => [p.id, (names.get(p.name) || 0) > 1 ? `${p.name} (${p.code || p.projectNumber || p.id})` : p.name]));
    const ids = new Map([...labels].map(([id, label]) => [label, id]));
    const me = [currentUser?.username, currentUser?.name].map(normalizeAccess).filter(Boolean);
    const isMe = (who: unknown) => me.includes(normalizeAccess(who));
    const manager = hasOrganizationAccess(currentUser) || (staff && normalizeAccess(currentUser?.role) === 'manager');
    const save = async (route: string, body: Rec, message?: string) => {
      const result = await act(route, body, message);
      if (!result.error) await reload();
      return result;
    };
    return {
      data: state.data, projects, loading, error, reload, save, staff, manager, isMe,
      projectLabel: (id: unknown) => labels.get(String(id || '')) || '—',
      openLabels: projects.filter(p => !CLOSED.includes(p.status)).map(p => labels.get(p.id)!).sort((a, b) => a.localeCompare(b)),
      projectId: (label: unknown) => ids.get(String(label || '')) || '',
      person: (who: unknown) => notes.names[String(who || '')] || String(who || '') || '—',
      people: [...new Set((employees || []).filter(e => normalizeAccess(e.status || 'active') === 'active').map(e => e.name).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
      runs: (id: unknown) => manager || projects.some(p => p.id === id && isMe(p.pm)),
      projectFiles: (id: string) => notes.files.filter(f => f.projectId === id),
      extras: <T,>(idOf: (row: T) => string, projectOf: (row: T) => string) => ({
        documents: (row: T) => notes.files.filter(f => f.recordId === idOf(row)).map(f => ({
          name: f.name, meta: `${f.uploadedBy} · ${dayText(f.uploadedAt)} · ${f.size >= 1048576 ? (f.size / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(f.size / 1024)) + ' KB'}`,
          href: '/api/projects/records?file=' + encodeURIComponent(f.id),
        })),
        history: (row: T) => notes.history.filter(h => h.recordId === idOf(row)).map(h => ({ title: [sentence(h.action), h.details].filter(Boolean).join(' · '), meta: `${h.actor} · ${stampText(h.date)}` })),
        comments: (row: T) => notes.comments.filter(c => c.recordId === idOf(row)).map(c => ({ who: c.who, when: stampText(c.date), text: c.text })),
        onComment: (row: T, text: string) => save('records', { action: 'comment', recordId: idOf(row), projectId: projectOf(row), text }, 'Comment posted'),
        onAttach: (row: T, files: string) => save('records', { action: 'attach', recordId: idOf(row), projectId: projectOf(row), files }, 'Document added'),
      }),
    };
  }, [state, loading, error, reload, currentUser, employees, staff]);
}

/* ── Panels ──────────────────────────────────────────────────────────── */

export function Panel({ title, sub, icon, empty, children }: { title: string; sub: string; icon: IconName; empty?: string | false; children?: ReactNode }) {
  return (
    <article className="pn">
      <header className="ph"><span className="pic"><Icon name={icon} size={19} /></span><div><h3>{title}</h3><p>{sub}</p></div></header>
      {empty ? <p className="muted">{empty}</p> : children}
    </article>
  );
}

/** Bars with their own text at the end; `share` is 0 to 1. */
export function Bars({ items }: { items: { key?: string; label: string; share: number; text: string; tone?: Tone }[] }) {
  return <>{items.map(item => (
    <div className="hbar" key={item.key || item.label} style={{ gridTemplateColumns: 'minmax(120px,34%) minmax(0,1fr) minmax(44px,auto)' }}>
      <span>{item.label}</span>
      <div><i className={item.tone || 'ok'} style={{ width: `${Math.max(item.share > 0 ? 3 : 0, Math.min(100, Math.round(item.share * 100)))}%` }} /></div>
      <b>{item.text}</b>
    </div>
  ))}</>;
}

/** Label and value lines (the design's `dlg rdl` list). */
export function Facts({ items }: { items: [string, ReactNode][] }) {
  return <dl className="dlg rdl">{items.map(([label, value]) => <div key={label} style={{ display: 'contents' }}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

/** Date, coloured dot and text (the design's milestone and activity lists). */
export function Steps({ items }: { items: { key: string; date: string; text: string; tone: Tone }[] }) {
  const colour: Record<Tone, string> = { ok: 'var(--moss)', at: 'var(--sun)', cr: 'var(--crit)', in: 'var(--ocean)', nu: 'var(--line)' };
  return <>{items.map(item => (
    <div className="hbar" key={item.key} style={{ gridTemplateColumns: '96px 14px 1fr' }}>
      <b style={{ textAlign: 'left' }}>{item.date}</b>
      <i aria-hidden="true" style={{ width: 10, height: 10, borderRadius: '50%', background: colour[item.tone], display: 'block', marginTop: 4 }} />
      <span>{item.text}</span>
    </div>
  ))}</>;
}

/* ── Other views of the same rows ────────────────────────────────────── */

export interface CardFace { id: string; title: string; ref?: string; lines: [string, string][]; status: string; tone: Tone; progress?: number; image?: string }
type ViewProps<T> = { rows: T[]; open: (row: T) => void };
const NONE = <div className="empty"><b>No records match</b><p>Change the search or the filters.</p></div>;
const press = (run: () => void) => ({ role: 'button', tabIndex: 0, onClick: run,
  onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); run(); } } });

export function CardsView<T>({ rows, open, face }: ViewProps<T> & { face: (row: T) => CardFace }) {
  if (!rows.length) return NONE;
  return (
    <div className="pv-cards">
      {rows.map(row => {
        const card = face(row);
        return (
          <article className="pn pv-card" key={card.id} {...press(() => open(row))}>
            {card.image ? <img className="pv-img" src={card.image} alt="" loading="lazy" /> : null}
            <div className="pv-top"><div><b>{card.title}</b>{card.ref ? <small>{card.ref}</small> : null}</div><span className={`pill ${card.tone}`}>{card.status}</span></div>
            {card.progress !== undefined ? <div className="pv-bar"><div><i style={{ width: `${card.progress}%` }} /></div><b>{card.progress}%</b></div> : null}
            <dl>{card.lines.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          </article>
        );
      })}
    </div>
  );
}

export function BoardView<T>({ rows, open, stages, stageOf, face }: ViewProps<T> & { stages: string[]; stageOf: (row: T) => string; face: (row: T) => CardFace }) {
  return (
    <div className="kb" style={{ gridTemplateColumns: `repeat(${stages.length}, minmax(200px, 1fr))` }}>
      {stages.map(stage => {
        const list = rows.filter(row => stageOf(row) === stage);
        return (
          <div className="kcol" key={stage}>
            <div className="kh"><b>{stage}</b><span>{list.length}</span></div>
            {list.map(row => {
              const card = face(row);
              return (
                <div className="kc" key={card.id} {...press(() => open(row))}>
                  <b>{card.title}</b>
                  {card.lines.map(([label, value]) => <small key={label}>{label}: {value}</small>)}
                  {card.progress !== undefined ? <div className="pv-bar"><div><i style={{ width: `${card.progress}%` }} /></div><b>{card.progress}%</b></div> : null}
                </div>
              );
            })}
            {!list.length ? <small className="muted">Nothing here</small> : null}
          </div>
        );
      })}
    </div>
  );
}

export function MonthView({ items, onMonth }: { items: { id: string; date: string; title: string; tone: Tone; open?: () => void }[]; /** Told the shown month ("2026-12"), for pages that work out each month when it is opened. */ onMonth?: (month: string) => void }) {
  const [month, show] = useState(() => todayIso().slice(0, 7));
  const setMonth = (next: string) => { show(next); onMonth?.(next); };
  const first = month + '-01';
  const start = addDays(first, -new Date(first).getUTCDay());
  const next = addDays(addDays(first, 31), 1).slice(0, 7) + '-01';
  const cells = Math.ceil(daysBetween(start, next) / 7) * 7;
  const today = todayIso();
  return (
    <div>
      <div className="calh">
        <button type="button" className="btn btn-secondary btn-xs" aria-label="Previous month" onClick={() => setMonth(addDays(first, -1).slice(0, 7))}><Icon name="left" size={15} /></button>
        <b>{new Date(first).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</b>
        <button type="button" className="btn btn-secondary btn-xs" aria-label="Next month" onClick={() => setMonth(next.slice(0, 7))}><Icon name="right" size={15} /></button>
        <span className="sp" />
        <button type="button" className="btn btn-secondary btn-xs" onClick={() => setMonth(today.slice(0, 7))}>Today</button>
      </div>
      <div className="cg">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => <div key={day} className="cdh">{day}</div>)}
        {Array.from({ length: cells }, (_, i) => {
          const date = addDays(start, i);
          return (
            <div key={date} className={`cday${date.startsWith(month) ? '' : ' mute'}${date === today ? ' today' : ''}`}>
              <span>{Number(date.slice(8))}</span>
              {items.filter(item => item.date === date).map(item => item.open
                ? <button type="button" key={item.id} className={`pv-ev ${item.tone}`} title={item.title} onClick={item.open}>{item.title}</button>
                : <span key={item.id} className={`pv-ev ${item.tone}`} title={item.title}>{item.title}</span>)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface TimelineRow { id: string; label: string; sub?: string; start?: string; end?: string; tone: Tone; progress?: number; marks?: { date: string; tone: Tone; title: string }[]; open?: () => void }

/** Bars and markers on one time axis (the design's Timeline and Gantt views). */
export function TimelineView({ rows, legend }: { rows: TimelineRow[]; legend?: string }) {
  const today = todayIso();
  const dates = rows.flatMap(row => [row.start, row.end, ...(row.marks || []).map(mark => mark.date)]).filter((d): d is string => !!d && !Number.isNaN(Date.parse(d)));
  if (!dates.length) return <div className="empty"><b>No dates to draw</b><p>Add start and end dates to see the timeline.</p></div>;
  const all = [...dates, today].sort();
  const from = all[0].slice(0, 7) + '-01';
  const to = addDays(addDays(all[all.length - 1].slice(0, 7) + '-01', 32).slice(0, 7) + '-01', 0);
  const span = Math.max(1, daysBetween(from, to));
  const at = (date: string) => Math.max(0, Math.min(100, daysBetween(from, date) / span * 100));
  const months: string[] = [];
  for (let m = from; m < to; m = addDays(m, 32).slice(0, 7) + '-01') months.push(m);
  const step = Math.ceil(months.length / 14);
  return (
    <div className="pv-tl">
      <div className="pv-tl-in">
        <div className="pv-row pv-axis">
          <span />
          <div>{months.filter((_, i) => i % step === 0).map(m => <small key={m} style={{ left: `${at(m)}%` }}>{new Date(m).toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' })}</small>)}</div>
        </div>
        {rows.map(row => (
          <div className="pv-row" key={row.id}>
            {row.open
              ? <button type="button" className="pv-lab" onClick={row.open}><b>{row.label}</b>{row.sub ? <small>{row.sub}</small> : null}</button>
              : <span className="pv-lab"><b>{row.label}</b>{row.sub ? <small>{row.sub}</small> : null}</span>}
            <div>
              <em style={{ left: `${at(today)}%` }} title="Today" />
              {row.start && row.end ? (
                <i className={row.tone} style={{ left: `${at(row.start)}%`, width: `${Math.max(0.6, at(row.end) - at(row.start))}%` }} title={`${row.label}: ${dayText(row.start)} to ${dayText(row.end)}`}>
                  {row.progress !== undefined ? <u style={{ width: `${row.progress}%` }} /> : null}
                </i>
              ) : null}
              {(row.marks || []).filter(mark => mark.date).map((mark, i) => <s key={i} className={mark.tone} style={{ left: `${at(mark.date)}%` }} title={mark.title} />)}
            </div>
          </div>
        ))}
      </div>
      {legend ? <p className="fnote">{legend}</p> : null}
    </div>
  );
}

/** A grid of tinted cells with a number in each (the design's Heatmap view). */
export function HeatView({ columns, rows }: { columns: string[]; rows: { id: string; label: string; cells: { text: string; tone: Tone | ''; title: string; open?: () => void }[] }[] }) {
  if (!rows.length) return NONE;
  return (
    <div className="pv-tl"><table className="pv-heat">
      <thead><tr><th />{columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
      <tbody>{rows.map(row => (
        <tr key={row.id}><th scope="row">{row.label}</th>
          {row.cells.map((cell, i) => (
            <td key={i}>{cell.open
              ? <button type="button" className={`pv-cell ${cell.tone}`} title={cell.title} onClick={cell.open}>{cell.text}</button>
              : <span className={`pv-cell ${cell.tone}`} title={cell.title}>{cell.text}</span>}</td>
          ))}
        </tr>
      ))}</tbody>
    </table></div>
  );
}

/* ── Earned value and approvals ──────────────────────────────────────── */

export type Values = Record<string, string>;

export const historyOf = (p: Prj): { action?: string; stageName?: string; actor?: string; date?: string; reason?: string; comment?: string }[] => {
  const raw: unknown = p.workflowHistory;
  try { const list = typeof raw === 'string' ? JSON.parse(raw) : raw; return Array.isArray(list) ? list : []; } catch { return []; }
};

/** One step of a project's approval chain; the server checks who may do it. */
export const reviewBody = (p: Prj, action: string, extra: Rec = {}): Rec => ({
  projectId: p.id, action, expectedStage: p.workflowStage || 'draft', expectedStatus: p.status || '', expectedHistoryLength: historyOf(p).length, ...extra,
});

export const goto = (path: string) => navigateTo(path);
export const toneOfRatio = (ratio: number): Tone => ratio >= 0.95 ? 'ok' : ratio >= 0.85 ? 'at' : 'cr';

/* ── Closing a project (asked on Portfolio, Reports and Workspace) ───── */

export const CLOSE_NOTE = 'Every task and milestone must be done. The final approver then closes the project.';
export const CLOSE_FIELDS: FormField[] = [
  { name: 'comment', label: 'Outcome and handover', kind: 'textarea', required: true, wide: true },
  { name: 'finalDeliverables', label: 'Final deliverables', kind: 'textarea', required: true, wide: true },
  { name: 'acceptanceEvidence', label: 'Who accepted the work, and when', kind: 'textarea', required: true, wide: true },
  { name: 'lessonsLearned', label: 'Lessons learned', kind: 'textarea', required: true, wide: true },
  { name: 'sponsorSignOff', label: 'Sponsor sign-off (name and date)', required: true, wide: true },
];
export const closeBody = (p: Prj, v: Values) => {
  const { comment, project: _project, ...evidence } = v;
  return reviewBody(p, 'Submit Closure', { comment, evidence });
};
export const mayClose = (p: Prj) => p.workflowStage === 'in-progress' && p.status !== 'On Hold';
