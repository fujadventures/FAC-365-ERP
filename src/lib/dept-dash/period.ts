/**
 * The period a department dashboard speaks for: one month, one quarter or one
 * year, and the periods before it. Pure, no fetching.
 *
 * Two kinds of figures can be compared:
 *  - flow: what happened in the period (tickets resolved, permits issued).
 *    A running period is compared with the same number of days of the one before.
 *  - level: how many were open at the end of the period. It is worked out from
 *    opening and closing dates, and only when every closed record has one.
 *  - kept: any other figure, from the daily figures the ERP keeps (daily.ts).
 *    Never earlier than the first day it kept them.
 * Without any of these a card is known for today only, and says so.
 */
import { L, isDate, money, type ColItem, type DeptCtx, type DeptData, type DeptKpi, type Row } from './core';

export type Grain = 'month' | 'quarter' | 'year';
export interface Span { key: string; from: string; to: string; label: L; name: L }
export interface Period extends Span { grain: Grain; running: boolean; spans: Span[] }

const MON_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MON_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d));
const SHOWN: Record<Grain, number> = { month: 6, quarter: 4, year: 3 };

export const grainOf = (key: string): Grain => (key.length === 4 ? 'year' : key[5] === 'Q' ? 'quarter' : 'month');
const indexOf = (key: string) => { const y = Number(key.slice(0, 4)); const g = grainOf(key); return g === 'year' ? y : g === 'quarter' ? y * 4 + Number(key[6]) - 1 : y * 12 + Number(key.slice(5)) - 1; };
function spanAt(grain: Grain, index: number): Span {
  if (grain === 'year') return { key: String(index), from: `${index}-01-01`, to: `${index}-12-31`, label: L(String(index), String(index)), name: L(String(index), String(index)) };
  const per = grain === 'quarter' ? 4 : 12, y = Math.floor(index / per), n = index % per, size = 12 / per;
  const from = iso(utc(y, n * size, 1)), to = iso(utc(y, (n + 1) * size, 0));
  if (grain === 'quarter') return { key: `${y}-Q${n + 1}`, from, to, label: L(`Q${n + 1}`, `الربع ${n + 1}`), name: L(`Q${n + 1} ${y}`, `الربع ${n + 1} · ${y}`) };
  return { key: `${y}-${String(n + 1).padStart(2, '0')}`, from, to, label: L(MON_EN[n], MON_AR[n]), name: L(`${MON_EN[n]} ${y}`, `${MON_AR[n]} ${y}`) };
}
export const periodKey = (grain: Grain, today: string) => (grain === 'year' ? today.slice(0, 4) : grain === 'quarter' ? `${today.slice(0, 4)}-Q${Math.ceil(Number(today.slice(5, 7)) / 3)}` : today.slice(0, 7));
/** Periods a person may choose, newest first. */
export const choices = (grain: Grain, today: string): Span[] => { const last = indexOf(periodKey(grain, today)); return Array.from({ length: { month: 12, quarter: 8, year: 3 }[grain] }, (_, i) => spanAt(grain, last - i)); };

/** The chosen period; null when the key is not one, or is in the future. */
export function periodOf(key: string, today: string): Period | null {
  if (!/^20\d{2}(-(0[1-9]|1[0-2])|-Q[1-4])?$/.test(key)) return null;
  const grain = grainOf(key), at = indexOf(key), self = spanAt(grain, at);
  if (self.from > today) return null;
  const n = SHOWN[grain];
  return { ...self, grain, running: self.to >= today, spans: Array.from({ length: n }, (_, i) => spanAt(grain, at - (n - 1 - i))) };
}
/** The period of this request; without a choice, the running month. */
export const periodFor = (ctx: Pick<DeptCtx, 'today' | 'period'>): Period => ctx.period || periodOf(ctx.today.slice(0, 7), ctx.today)!;
export const within = (date: string, s: { from: string; to: string }) => date >= s.from && date <= s.to;

/** Columns of the chart: count (or sum) of rows in each period shown. */
export function monthly(rows: Row[], ctx: Pick<DeptCtx, 'today' | 'period'>, dateOf: (r: Row) => string, b?: { rows: Row[]; dateOf: (r: Row) => string }, val: (r: Row) => number = () => 1): ColItem[] {
  return periodFor(ctx).spans.map(s => ({
    label: s.label,
    a: rows.filter(r => within(dateOf(r), s)).reduce((sum, r) => sum + val(r), 0),
    ...(b ? { b: b.rows.filter(r => within(b.dateOf(r), s)).length } : {}),
  }));
}

// ---------- cards ----------
const dateName = (d: string, year = false): L => { const [y, m, n] = d.split('-').map(Number); return L(`${n} ${MON_EN[m - 1]}${year ? ` ${y}` : ''}`, `${n} ${MON_AR[m - 1]}${year ? ` ${y}` : ''}`); };
const signed = (n: number) => (n < 0 ? `−${money(-n)}` : money(n));
/** A kept number written the way its card writes it. */
const written = (kpi: DeptKpi, n: number) => (kpi.unit ? signed(n) : typeof kpi.value === 'string' ? `${n > 0 && n < 10 ? n.toFixed(1) : Math.round(n)}%` : Math.round(n * 100) / 100);
export interface KpiMore {
  /** The page behind the card. */
  go?: string;
  /** Is a higher number good news? Left out when it is neither. */
  better?: 'up' | 'down';
  flow?: { rows: Row[]; date: (r: Row) => string; val?: (r: Row) => number };
  level?: { rows: Row[]; from: (r: Row) => string; open: (r: Row) => boolean; to: (r: Row) => string };
  /** The figure as a number, when the card shows it as text (money, percent). */
  raw?: number | null;
  /** The figure starts again each fiscal year, so it is compared inside one year only. */
  yearly?: boolean;
  /** Means something on the day itself only (present today): never kept or compared. */
  dayOnly?: boolean;
  /** The card's name for a period other than the running month. */
  label?: L;
  /** Part of a whole, or spent of approved. `limit`: going over it is bad. */
  of?: { part: number; whole: number; limit?: boolean };
}

/** Adds the page, the comparison, the small trend and the bar to each card. A figure that cannot be compared honestly gets none. */
export function enrich(ctx: DeptCtx, kpis: DeptKpi[], more: Record<string, KpiMore>): DeptKpi[] {
  const p = periodFor(ctx);
  const usual = p.running && p.grain === 'month';
  return kpis.map(kpi => {
    const m = more[kpi.key];
    if (!m) return p.running ? kpi : { ...kpi, now: true };
    const out: DeptKpi = { ...kpi, go: m.go };
    if (m.of && m.of.whole > 0) out.bar = { pct: Math.max(0, (m.of.part / m.of.whole) * 100), over: !!m.of.limit && m.of.part > m.of.whole };
    const prev = p.spans[p.spans.length - 2];
    const compare = (trend: number[], now: number, before: number, vs: L) => {
      const diff = Math.round((now - before) * 100) / 100;
      out.trend = p.spans.map((s, i) => ({ label: s.label, value: trend[i] }));
      out.delta = { dir: diff > 0 ? 'up' : diff < 0 ? 'down' : 'same', text: money(Math.abs(diff)), good: !diff || !m.better ? null : (diff > 0) === (m.better === 'up'), vs };
    };
    if (m.flow) {
      const { rows, date, val = () => 1 } = m.flow;
      const sum = (from: string, to: string) => rows.filter(r => within(date(r), { from, to })).reduce((s, r) => s + val(r), 0);
      const now = sum(p.from, p.to);
      out.value = kpi.unit ? money(now) : now;
      if (!usual && m.label) { out.label = m.label; out.meta = p.name; }
      if (rows.some(r => isDate(date(r)) && date(r) < p.from)) {
        // A running period is compared with the same days of the one before, not with all of it.
        const days = Math.round((Date.parse(ctx.today) - Date.parse(p.from)) / 864e5);
        const cut = iso(new Date(Date.parse(prev.from) + days * 864e5));
        const partial = p.running && cut < prev.to;
        compare(p.spans.map(s => sum(s.from, s.to)), now, sum(prev.from, partial ? cut : prev.to), partial ? L(`vs same days of ${prev.label.en}`, `مقارنة بالأيام نفسها من ${prev.label.ar}`) : L(`vs ${prev.label.en}`, `مقارنة بـ${prev.label.ar}`));
      }
      return out;
    }
    if (m.level) {
      const { rows, from, open, to } = m.level;
      const known = rows.every(r => isDate(from(r)) && (open(r) || isDate(to(r))));
      if (known && rows.some(r => from(r) < p.from)) {
        const at = (d: string) => rows.filter(r => from(r) <= d && (open(r) || to(r) > d)).length;
        const trend = p.spans.map((s, i) => (i === p.spans.length - 1 && p.running ? Number(kpi.value) : at(s.to)));
        const now = trend[trend.length - 1];
        if (!p.running) { out.value = now; out.meta = L(`Open at the end of ${p.name.en}`, `المفتوحة في نهاية ${p.name.ar}`); out.tone = undefined; }
        compare(trend, now, at(prev.to), L(`vs end of ${prev.label.en}`, `مقارنة بنهاية ${prev.label.ar}`));
        return out;
      }
    }
    const raw = m.dayOnly ? null : m.raw !== undefined ? m.raw : typeof kpi.value === 'number' ? kpi.value : null;
    if (raw !== null && Number.isFinite(raw)) out.raw = raw;
    const past = m.dayOnly ? [] : (ctx.history || []).filter(h => h.date < ctx.today && typeof h.figures[kpi.key] === 'number');
    /* The last day kept inside each period. */
    const last = p.spans.map((s, i) => (i === p.spans.length - 1 && p.running
      ? (out.raw === undefined ? undefined : { date: ctx.today, fiscalYear: ctx.fiscalYear, value: out.raw })
      : past.filter(h => within(h.date, s)).map(h => ({ date: h.date, fiscalYear: h.fiscalYear, value: h.figures[kpi.key] })).pop()));
    const here = last[last.length - 1];
    if (!here) { if (!p.running) out.now = true; return out; }
    if (!p.running) { out.value = written(kpi, here.value); out.meta = L(`On ${dateName(here.date, true).en}`, `في ${dateName(here.date, true).ar}`); out.tone = undefined; out.bar = undefined; }
    const before = last[last.length - 2];
    if (before && (!m.yearly || before.fiscalYear === here.fiscalYear)) {
      const whole = before.date === prev.to;
      compare([], here.value, before.value, whole ? L(`vs end of ${prev.label.en}`, `مقارنة بنهاية ${prev.label.ar}`) : L(`vs ${dateName(before.date).en}`, `مقارنة بـ${dateName(before.date).ar}`));
      out.trend = p.spans.flatMap((s, i) => (last[i] && (!m.yearly || last[i]!.fiscalYear === here.fiscalYear) ? [{ label: s.label, value: last[i]!.value }] : []));
      if (out.trend.some(x => x.value < 0)) out.trend = undefined;
    }
    return out;
  });
}

/** Chart titles name the period on screen instead of "last 6 months". */
export function periodWords(data: DeptData, p: Period): DeptData {
  if (p.running && p.grain === 'month') return data;
  const n = p.spans.length;
  const unit = { month: ['months', 'أشهر'], quarter: ['quarters', 'أرباع'], year: ['years', 'سنوات'] }[p.grain];
  const one = { month: ['month', 'الشهر'], quarter: ['quarter', 'الربع'], year: ['year', 'السنة'] }[p.grain];
  const en = (s: string) => s.replace(/last 6 months/gi, hit => (p.running ? `${hit.slice(0, 4)} ${n} ${unit[0]}` : `${n} ${unit[0]} to ${p.name.en}`)).replace(/\b(by|per|each) month\b/gi, `$1 ${one[0]}`);
  const ar = (s: string) => s.replace(/آخر 6 أشهر/g, p.running ? `آخر ${n} ${unit[1]}` : `${n} ${unit[1]} حتى ${p.name.ar}`).replace(/حسب الشهر/g, `حسب ${one[1]}`).replace(/شهريًا/g, `حسب ${one[1]}`);
  const both = (x: L) => L(en(x.en), ar(x.ar));
  return { ...data, panels: data.panels.map(panel => (panel.kind === 'cols' ? { ...panel, title: both(panel.title), sub: both(panel.sub), empty: both(panel.empty) } : panel)) };
}
