/**
 * Department dashboards: shared shape and helpers. Pure, no fetching.
 *
 * Each department has a builder that reads its own tables through `read` and
 * returns DeptData. Nothing is estimated: a missing or empty table gives an
 * empty list or `null`, and the page shows "None yet" / "—" instead of a
 * figure that looks measured.
 */

import type { ItPlanGlance } from '@/lib/it-plan-server';
import type { StrategyRows } from '@/lib/strategy-server';

export type Row = Record<string, unknown>;
/** Reads a table's rows, limited to the listed columns that exist. Missing table → []. */
export type Reader = (table: string, fields: string[]) => Row[];

export interface L { en: string; ar: string }
export const L = (en: string, ar: string): L => ({ en, ar });

/** The cards of one department on one day, as numbers. */
export interface DayFigures { date: string; fiscalYear: number; figures: Record<string, number> }

export interface DeptCtx {
  /** YYYY-MM-DD, Asia/Dubai. */
  today: string;
  /** The exact moment (ISO), for work that is due at an hour. Without it, the start of `today` in Dubai. */
  now?: string;
  fiscalYear: number;
  user: { username: string; name: string; dept: string; role: string };
  /** The month, quarter or year on screen. Without it, the running month. */
  period?: import('./period').Period;
  /** Figures the ERP kept at the end of earlier days, oldest first. */
  history?: DayFigures[];
  /** Organisation-wide account (Super Admin / organisation manager). */
  centre: boolean;
  /** The Strategy registers, read once by the route for the Strategy dashboard. */
  plan?: StrategyRows & { changes: Row[] };
  /** Finance's own committed figure of each budget line, and the purchase orders no line knows about, by department. */
  money?: { committed: Map<string, number>; outside: Map<string, { open: number; paid: number }> };
  /** Cash in the ledger, for the Finance dashboard. */
  cash?: import('@/lib/finance-cash').CashPosition;
  /** Released budget and spending of each event, as Event Finance shows them, in AED. */
  eventMoney?: Map<string, { budget: number; spent: number }>;
  /** The IT operational plan and its automatic results, read once by the route for the IT dashboard. */
  itPlan?: ItPlanGlance;
}

export interface DeptKpi {
  key: string;
  label: L;
  /** null = no data recorded yet (shown as "—"). */
  value: number | string | null;
  /** Small prefix, e.g. "AED". */
  unit?: string;
  meta: L;
  color: string;
  tone?: 'red' | 'grn';
  /** The page behind the card. */
  go?: string;
  /** The same figure in the periods before, oldest first. Only when the records can tell. */
  trend?: { label: L; value: number }[];
  /** Change since the period before. `good` is null when it is neither good nor bad news. */
  delta?: { dir: 'up' | 'down' | 'same'; text: string; good: boolean | null; vs: L };
  /** Part of a whole, or spent of approved, in percent. */
  bar?: { pct: number; over: boolean };
  /** The figure as a number, for the ERP to keep each day. Not set when the records can tell the past, or when it only means something on the day itself. */
  raw?: number;
  /** The figure is today's although an older period is on screen. */
  now?: boolean;
}

export interface DeptDecision {
  /** Days an approval waits for this reader. */
  waits?: number;
  key: string;
  title: L;
  meta: string;
  date: string;
  late: boolean;
  /** Module id or path the Review button opens; with ?open= it opens the record. */
  go: string;
  /** The owning module's own approve, return and reject. Only when a yes or a reason is enough. */
  decide?: import('@/lib/approval-inbox').Decision;
  action: L;
  tone: 'red' | 'amb' | 'gry';
}

export interface BarRow { label: L; value: number; display: string; note?: L; tone?: 'red' | 'amb' | 'grn' }
export interface ColItem { label: L; a: number; b?: number }
export interface ListItem { key: string; /** Text in both languages only when the page writes it; names from records stay as saved. */ title: string | L; meta: string | L; pill?: L; tone?: 'red' | 'amb' | 'grn' | 'gry' | 'blu'; /** The record behind the row, when it is not `key` on the page of the panel. */ go?: string }

interface PanelBase { key: string; title: L; sub: L; empty: L; note?: L; go?: string }
export type DeptPanel =
  | (PanelBase & { kind: 'bars'; /** The value of a full bar. Without it the longest bar is full. */ max?: number; rows: BarRow[]; extra?: { title: L; rows: BarRow[] } })
  | (PanelBase & { kind: 'cols'; cols: ColItem[]; legend: [L] | [L, L] })
  | (PanelBase & { kind: 'list'; items: ListItem[] })
  | (PanelBase & { kind: 'table'; head: L[]; rows: string[][] });

/** `days` is below zero for work that is late. `go` opens the record. */
export interface DeptDeadline { date: string; days: number; title: string; source: L; go?: string }
export interface Dated { date: string; title: string; source: L; go?: string; /** Somebody still has to do it, so it stays in sight after its date. */ due?: boolean }

export interface DeptData {
  dept: string;
  today: string;
  fiscalYear: number;
  title: L;
  subtitle: L;
  kpis: DeptKpi[];
  alert: L | null;
  decisions: DeptDecision[];
  /** The reader manages this department or the organisation (added by the route). */
  manages?: boolean;
  /** Who does what, cut to what this reader may see (added by the route, never part of a kept report). */
  work?: import('./work').UnitWork;
  /** Approvals of this department the reader decided (added by the route for its managers). */
  decided?: import('./today').Decided;
  /** The reader does the work of this department, so the page opens on their own jobs. */
  member?: boolean;
  panels: DeptPanel[];
  deadlines: DeptDeadline[];
  /** Plain statement shown when the department has no records yet. */
  note: L | null;
  /** The period on screen and the ones that can be chosen (added by the route). */
  period?: { key: string; grain: 'month' | 'quarter' | 'year'; name: L; running: boolean; choices: { key: string; name: L }[] };
  /** Monthly reports the ERP kept, newest first. Only for the people who may read them. */
  saved?: { key: string; name: L; madeOn: string }[];
  /** The department's own budget for the fiscal year (added by the route for every dashboard). */
  budget?: import('./budget').DeptBudget | null;
}

// ---------- helpers ----------
export const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
export const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
export const live = (r: Row) => !num(r.isDeleted) && !num(r.softDeleted) && !num(r.archived) && !str(r.deletedAt);
export const day = (v: unknown) => str(v).slice(0, 10);
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to + 'T12:00:00Z') - Date.parse(from + 'T12:00:00Z')) / 864e5);
export const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
export const CLOSED = /^(done|completed?|closed|cancel+ed|resolved|rejected|approved|disposed|returned|archived|paid)$/i;
export const is = (v: unknown, re: RegExp) => re.test(str(v).trim());

export const money = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : Math.round(n).toLocaleString('en-US'));
export const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : 0);
/** The same share as a number with one decimal. */
export const share = (a: number, b: number) => Math.round(pct(a, b) * 10) / 10;
export const pctLabel = (a: number, b: number) => {
  if (b <= 0) return '—';
  const p = pct(a, b);
  return p > 0 && p < 0.1 ? '<0.1%' : `${p.toFixed(p < 10 && p > 0 ? 1 : 0)}%`;
};

export function countBy<T>(rows: T[], key: (r: T) => string): [string, number][] {
  const m = new Map<string, number>();
  for (const r of rows) { const k = key(r) || '—'; m.set(k, (m.get(k) || 0) + 1); }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}
export function sumBy<T>(rows: T[], key: (r: T) => string, val: (r: T) => number): [string, number][] {
  const m = new Map<string, number>();
  for (const r of rows) { const k = key(r) || '—'; m.set(k, (m.get(k) || 0) + val(r)); }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

/** Bars from [label, n] pairs; labels are data (same in both languages unless mapped). */
export function bars(pairs: [string, number][], fmt: (n: number) => string = String, ar?: (k: string) => string, limit = 6): BarRow[] {
  return pairs.slice(0, limit).map(([k, n]) => ({ label: L(k, ar ? ar(k) : k), value: n, display: fmt(n) }));
}

const MON_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MON_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
/** Last `n` months ending with today's month, as [YYYY-MM, label]. */
export function lastMonths(today: string, n: number): { ym: string; label: L }[] {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)) - 1;
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - (n - 1 - i), 1));
    return { ym: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`, label: L(MON_EN[d.getUTCMonth()], MON_AR[d.getUTCMonth()]) };
  });
}
/** The page with one record open. */
export const openAt = (page: string, id: unknown) => `${page}${page.includes('?') ? '&' : '?'}open=${encodeURIComponent(str(id))}`;

/** Late work first, then what comes in the next `ahead` days. */
export function upcoming(items: Dated[], today: string, ahead = 30): DeptDeadline[] {
  return items
    .filter(x => isDate(x.date))
    .map(({ due, ...x }) => ({ ...x, days: daysBetween(today, x.date), due }))
    .filter(x => (x.days >= 0 || x.due) && x.days <= ahead)
    .map(({ due: _due, ...x }) => x)
    .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}

/** Days a decision may wait before it is late. */
export const LATE_AFTER = 5;
export const ageDays = (date: string, today: string) => (isDate(day(date)) ? Math.max(0, daysBetween(day(date), today)) : 0);

/** Waiting decisions, overdue first then oldest first. */
export function sortDecisions(d: DeptDecision[]): DeptDecision[] {
  return d.sort((a, b) => Number(b.late) - Number(a.late) || a.date.localeCompare(b.date));
}

/** Rows with their `data` JSON opened over the columns. */
export const unpack = (rows: Row[]): Row[] => rows.map((r): Row => { let more: Row = {}; try { more = JSON.parse(str(r.data) || '{}') || {}; } catch { /* the columns still count */ } return { ...r, ...more, id: r.id }; });

export const REVIEW = L('Review', 'مراجعة');
export const APPROVE = L('Approve', 'اعتماد');
export const DECIDE = L('Decide', 'قرّر');
export const OPEN = L('Open', 'افتح');
export const NONE_YET = L('None recorded yet', 'لا سجلات بعد');

/** Request records (requests.data JSON) addressed to a department. */
export function parseRequests(rows: Row[]): Row[] {
  const out: Row[] = [];
  for (const r of rows) {
    try { const d = JSON.parse(str(r.data)); if (d && typeof d === 'object') out.push({ id: r.id, ...d }); } catch { /* skip bad row */ }
  }
  return out;
}
