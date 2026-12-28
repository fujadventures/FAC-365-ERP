'use client';

import { useState, type ReactNode } from 'react';
import type { CentreCharts, DayLine, Gantt, Graph, KpiGraphs, Missing, Part, Tone } from '@/lib/dept-dash/centre-graphs';
import type { L } from '@/lib/dept-dash/core';

/*
 * The graphs of the General Manager's Home. Time runs from left to right in
 * both languages, so each plot is set left to right and only its words change.
 * Arcs are drawn from points and never turned with `transform`: the page takes
 * transforms away for readers who asked for less motion.
 */
const OCEAN = '#005172', SAND = '#C9C0A3', PALE = '#B9CFD9', FAINT = '#EEEBE3', AMBER = '#B7791F', CRIT = 'var(--crit)';
/** The order of colours for parts of a whole; checked for colour-blind readers. */
export const PARTS = ['#0B6F9C', '#C4642A', '#D9A93A', '#5B7F3A'];
const HEAT = ['#EAF1F4', '#C5DAE3', '#94B9C9', '#5E94AD', '#2A7294', '#005172'];
const TONE: Record<Tone, string> = { red: CRIT, amb: AMBER, main: OCEAN, soft: SAND };
const nf = (n: number) => Math.round(n).toLocaleString('en-US');
export const shortMoney = (n: number) => { const a = Math.abs(n); return `${n < 0 ? '-' : ''}${a >= 1e6 ? `${(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `${Math.round(a / 1e3)}K` : nf(a)}`; };
type Go = (to: string) => void;
type Pt = [number, number];

export function Legend({ rows }: { rows: { color: string; text: string }[] }) {
  return <div className="h-leg">{rows.map(r => <span key={r.text}><i style={{ background: r.color }} />{r.text}</span>)}</div>;
}
export function Add({ x, ar, go }: { x: Missing; ar: boolean; go: Go }) {
  return <div className="g-add"><span>{ar ? x.add.ar : x.add.en}</span><button type="button" className="h-link" aria-label={`${ar ? 'افتح' : 'Open'}: ${ar ? x.add.ar : x.add.en}`} onClick={e => { e.stopPropagation(); go(x.go); }}>{ar ? 'افتح' : 'Open'}</button></div>;
}

const curve = (p: Pt[], straight?: boolean) => p.map((q, i) => { if (!i) return `M${q[0]} ${q[1]}`; const o = p[i - 1], m = (o[0] + q[0]) / 2; return straight ? `L${q[0]} ${q[1]}` : `C${m} ${o[1]} ${m} ${q[1]} ${q[0]} ${q[1]}`; }).join('');
/** Unbroken runs of a line; a day nobody counted leaves a gap. */
function runs(values: (number | null)[], at: (i: number, v: number) => Pt): Pt[][] {
  const out: Pt[][] = [[]];
  values.forEach((v, i) => { if (v === null) { if (out.at(-1)!.length) out.push([]); } else out.at(-1)!.push(at(i, v)); });
  return out.filter(run => run.length);
}
interface LineProps { values: (number | null)[]; second?: (number | null)[] | null; height: number; label: string; tips?: string[]; min?: number; max?: number; color?: string; straight?: boolean; axis?: number[] }
/** A filled line, with a second one behind it. Pointing at it names the value under the pointer. */
export function Area({ values, second, height, label, tips, min = 0, max, color = OCEAN, straight, axis }: LineProps) {
  const [on, setOn] = useState<number | null>(null);
  const all = [...values, ...(second || [])].filter((v): v is number => v !== null), top = max ?? Math.max(min + 1, ...all) * 1.08, count = Math.max(values.length, second?.length || 0, 2);
  const x = (i: number) => (i / (count - 1)) * 100, y = (v: number) => 100 - ((v - min) / (top - min || 1)) * 100;
  const main = runs(values, (i, v) => [x(i), y(v)]), back = runs(second || [], (i, v) => [x(i), y(v)]);
  const last = values.reduce<number>((found, v, i) => (v === null ? found : i), -1), dot = on !== null && values[on] !== null && values[on] !== undefined ? on : last;
  return <div className={`g-area${axis ? ' g-axis' : ''}`} dir="ltr" style={{ height }} role="img" aria-label={label}>
    {axis?.map(v => <span key={v} className="g-grid" style={{ bottom: `${100 - y(v)}%` }}><em>{nf(v)}</em></span>)}
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {back.map((run, i) => <path key={i} d={curve(run, straight)} fill="none" stroke={SAND} strokeWidth="2" vectorEffect="non-scaling-stroke" />)}
      {main.map((run, i) => <g key={i}><path d={`${curve(run, straight)}L${run.at(-1)![0]} 100L${run[0][0]} 100Z`} fill={color} opacity=".12" /><path d={curve(run, straight)} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></g>)}
    </svg>
    {/* One day alone between two days without a count is a point, not a line. */}
    {main.filter(run => run.length === 1).map(run => <i key={run[0][0]} className="g-dot" style={{ left: `${run[0][0]}%`, top: `${run[0][1]}%`, background: color }} />)}
    {dot >= 0 && <i className="g-dot" style={{ left: `${x(dot)}%`, top: `${y(values[dot]!)}%`, background: color }} />}
    {tips && dot >= 0 && <span className="g-tip" style={{ top: `calc(${y(values[dot]!)}% - 34px)`, ...(x(dot) > 50 ? { right: `max(0px, calc(${100 - x(dot)}% - 16px))` } : { left: `max(0px, calc(${x(dot)}% - 16px))` }) }}>{tips[dot]}</span>}
    {tips && <div className="g-hits" onPointerLeave={() => setOn(null)}>{values.map((_, i) => <i key={i} onPointerEnter={() => setOn(i)} onPointerDown={() => setOn(i)} />)}</div>}
  </div>;
}

/** Part of a ring from `from` to `to` (0 to 1), clockwise from the top. */
const arc = (from: number, to: number) => {
  const at = (f: number) => { const a = f * 2 * Math.PI; return `${(50 + 41 * Math.sin(a)).toFixed(2)} ${(50 - 41 * Math.cos(a)).toFixed(2)}`; };
  return `M${at(from)}A41 41 0 ${to - from > 0.5 ? 1 : 0} 1 ${at(Math.min(to, from + 0.9999))}`;
};
export function Donut({ parts, size, mid, sub }: { parts: { label: string; value: number }[]; size: number; mid: string; sub?: string }) {
  const total = parts.reduce((sum, p) => sum + p.value, 0) || 1, gap = parts.length > 1 ? 0.006 : 0;
  let from = 0;
  return <div className="g-ring" style={{ width: size, height: size }} role="img" aria-label={parts.map(p => `${p.label} ${nf(p.value)}`).join(', ')}>
    <svg viewBox="0 0 100 100">{parts.map((p, i) => { const a = from; from += p.value / total; return <path key={p.label + i} d={arc(a + gap, Math.max(a + gap + 0.002, from - gap))} fill="none" stroke={PARTS[i] || PALE} strokeWidth="15"><title>{`${p.label}: ${nf(p.value)}`}</title></path>; })}</svg>
    <span><b style={{ fontSize: size > 110 ? 24 : 17 }}>{mid}</b>{sub && <em>{sub}</em>}</span>
  </div>;
}
function Ring({ pct, color }: { pct: number; color: string }) {
  return <div className="g-ring" style={{ width: 58, height: 58 }} role="img" aria-label={`${pct}%`}><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="41" fill="none" stroke={FAINT} strokeWidth="14" />{pct > 0 && <path d={arc(0, Math.min(1, pct / 100))} fill="none" stroke={color} strokeWidth="14" />}</svg><span><b style={{ fontSize: 14 }}>{pct}%</b></span></div>;
}
function Gauge({ pct, tick, width, color, label }: { pct: number; tick: number; width: number; color: string; label: string }) {
  const at = (share: number, r: number) => { const a = (Math.min(100, Math.max(0, share)) / 100) * Math.PI; return `${(50 - r * Math.cos(a)).toFixed(2)} ${(52 - r * Math.sin(a)).toFixed(2)}`; };
  const line = (to: number, stroke: string) => <path d={`M${at(0, 42)}A42 42 0 0 1 ${at(to, 42)}`} fill="none" stroke={stroke} strokeWidth="11" strokeLinecap="round" />;
  return <svg className="g-gauge" viewBox="0 0 100 60" width={width} role="img" aria-label={label}><title>{label}</title>{line(100, FAINT)}{pct > 0 && line(pct, color)}<path d={`M${at(tick, 34)}L${at(tick, 50)}`} stroke="#27251F" strokeWidth="2.5" /><text x="50" y="51" textAnchor="middle" fontSize="17" fontWeight="800" fill="#27251F">{pct}%</text></svg>;
}
const Squares = ({ all, on, bad, per, size, label }: { all: number; on: number; bad: number; per: number; size: number; label: string }) => (
  <div className="g-sq" role="img" aria-label={label} title={label} style={{ gridTemplateColumns: `repeat(${per},minmax(0,${size}px))` }}>{Array.from({ length: all }, (_, i) => <i key={i} style={{ background: i < on ? OCEAN : i < all - bad ? PALE : CRIT }} />)}</div>
);
const Split = ({ parts, height = 16 }: { parts: { label: string; value: number; color: string }[]; height?: number }) => (
  <div className="g-split" role="img" aria-label={parts.map(p => `${p.label} ${p.value}`).join(', ')}>{parts.filter(p => p.value > 0).map(p => <i key={p.label} title={`${p.label}: ${p.value}`} style={{ flex: p.value, height, background: p.color }} />)}</div>
);
const Columns = ({ values, labels, on, height }: { values: number[]; labels: string[]; on?: number; height: number }) => {
  const max = Math.max(1, ...values);
  return <div className="g-cols" dir="ltr" style={{ height }} role="img" aria-label={values.map((v, i) => `${labels[i]} ${nf(v)}`).join(', ')}>{values.map((v, i) => <i key={i} title={`${labels[i]}: ${nf(v)}`} style={{ height: `${Math.max(v ? 8 : 4, (v / max) * 100)}%`, background: !v ? '#E6E2D8' : i === on ? 'var(--moss)' : '#D9D2BC' }} />)}</div>;
};

function Ends({ words, big }: { words: ReactNode[]; big?: boolean }) { return <div className={`g-ends${big ? ' g-axis' : ''}`} dir="ltr">{words.map((w, i) => <span key={i}>{w}</span>)}</div>; }

export function GanttBars({ g, ar, big, go }: { g: Gantt; ar: boolean; big?: boolean; go?: Go }) {
  const t = (en: string, a: string) => (ar ? a : en);
  const row = (r: Gantt['rows'][number]) => <span className="g-bar" title={`${r.name}: ${r.done}%${r.late ? ` · ${t('behind time', 'متأخر عن الوقت')}` : ''}`}>
    <i style={{ left: `${r.left}%`, width: `${r.width}%`, background: '#C5DAE3' }} /><i style={{ left: `${r.left}%`, width: `${(r.width * r.done) / 100}%`, background: r.late ? AMBER : OCEAN }} /></span>;
  return <div className={`g-gantt${big ? ' g-big' : ''}`} dir="ltr">
    <div className="g-lines"><div className="g-today"><i style={{ left: `${g.today}%` }} /></div>
      {g.rows.map(r => <div key={r.key}>{big && (go ? <button type="button" className="h-link" onClick={() => go(r.go)}>{r.name}</button> : <span>{r.name}</span>)}{row(r)}{big && <b>{r.done}%</b>}</div>)}</div>
    {big && <div className="g-ends"><span>{ar ? g.ends[0].ar : g.ends[0].en}</span><span>{ar ? g.ends[1].ar : g.ends[1].en}</span></div>}
    {!big && <span className="h-sr">{g.rows.map(r => `${r.name} ${r.done}%`).join(', ')}</span>}
  </div>;
}

function Day({ g, ar, height, tip }: { g: DayLine; ar: boolean; height: number; tip?: boolean }) {
  const [a, b] = g.names.map(x => (ar ? x.ar : x.en)), now = g.now.at(-1)!;
  return <div className="g-col"><Area values={g.now} second={g.before} height={height} straight label={`${a}: ${nf(now)}${g.before ? `, ${b}: ${nf(g.before.at(-1)!)}` : ''}`} tips={tip ? g.now.map((v, i) => `${i === g.now.length - 1 ? (ar ? 'الآن' : 'Now') : `${String(Number(g.from.slice(0, 2)) + i).padStart(2, '0')}:00`} · ${nf(v)}`) : undefined} />
    {tip && <Ends words={[g.from, g.to]} />}<Legend rows={[{ color: OCEAN, text: a }, ...(g.before ? [{ color: SAND, text: b }] : [])]} /></div>;
}

/** The graph of one department: small in its card, larger when the card is open. */
export function DeptGraph({ g, ar, go, big }: { g: Graph; ar: boolean; go: Go; big?: boolean }) {
  const tl = (x: L) => (ar ? x.ar : x.en);
  switch (g.kind) {
    case 'none': return <Add x={g} ar={ar} go={go} />;
    case 'day': return <Day g={g} ar={ar} height={big ? 120 : 58} tip={big} />;
    case 'steps': {
      const color = { done: OCEAN, late: CRIT, todo: '#fff' }, word = { done: ar ? 'مكتمل' : 'done', late: ar ? 'ناقص' : 'missing', todo: ar ? 'لاحقًا' : 'to do' };
      const done = g.steps.filter(s => s.state === 'done').length, late = g.steps.filter(s => s.state === 'late');
      return <div className="g-col"><div className="g-steps" role="img" aria-label={g.steps.map(s => `${tl(s.name)}: ${word[s.state]}`).join(', ')}>
        {g.steps.map((s, i) => <span key={i} title={`${tl(s.name)}: ${word[s.state]}`}>{i > 0 && <em style={{ background: s.state === 'done' ? OCEAN : '#DDD8CB' }} />}<i style={{ background: color[s.state], ...(s.state === 'todo' ? { border: `2px solid ${SAND}` } : {}) }} /></span>)}</div>
        <span className="h-mute"><bdi>{tl(g.title)}</bdi>: {ar ? `${done} من ${g.steps.length} مكتملة` : `${done} of ${g.steps.length} done`}{late.length > 0 && <b className="h-red"> · <bdi>{late.slice(0, 2).map(s => tl(s.name)).join(ar ? '، ' : ', ')}</bdi></b>}</span></div>;
    }
    case 'trips': return <div className="g-trips">{g.rows.map(r => { const color = r.late ? AMBER : OCEAN; return <div key={r.key}><p><b>{r.name}</b><span>{tl(r.note)}</span></p><div dir="ltr" className="g-trip" role="img" aria-label={`${r.name}: ${tl(r.note)}`}><i style={{ width: `${r.at}%`, background: color }} /><em style={{ left: 0, background: color }} /><em style={{ right: 0, background: SAND }} /><b style={{ left: `calc(${r.at}% - ${(r.at / 100) * 14}px)`, background: color, boxShadow: `0 0 0 1px ${color}` }} /></div></div>; })}</div>;
    case 'funnel': return <div className="g-funnel">{g.rows.map((r, i) => <div key={r.label.en}><span><i style={{ width: `${Math.max(r.value ? 4 : 0, (r.value / g.rows[0].value) * 100)}%`, height: big ? 26 : 14, background: [OCEAN, '#3F7F9B', '#86AFC1', PALE][i] }} /></span><span><b>{nf(r.value)}</b> {tl(r.label)}</span></div>)}</div>;
    case 'gauge': return <div className="g-side"><Gauge pct={g.pct} tick={g.tick} width={big ? 150 : 96} color={TONE[g.tone]} label={tl(g.note)} /><span className="h-mute">{tl(g.note)}</span></div>;
    case 'ring': return <div className="g-side"><Ring pct={g.pct} color={TONE[g.tone]} /><span className="h-mute">{tl(g.note)}</span></div>;
    case 'people': return <div className="g-col"><div className="g-ppl" role="img" aria-label={tl(g.note)}>{Array.from({ length: g.all }, (_, i) => <svg key={i} viewBox="0 0 12 20" height={big ? 30 : 20} fill={i < g.on ? OCEAN : SAND}><circle cx="6" cy="4" r="3.4" /><path d="M1 19v-6a5 5 0 0 1 10 0v6z" /></svg>)}</div><span className="h-mute">{tl(g.note)}</span></div>;
    case 'squares': return <div className="g-col"><Squares all={g.all} on={g.on} bad={g.bad} per={g.all > 16 ? 10 : 8} size={big ? 22 : g.all > 16 ? 13 : 17} label={tl(g.note)} /><span className="h-mute">{tl(g.note)}</span></div>;
    case 'dots': { const max = Math.max(...g.rows.map(r => r.value)); return <div className="g-col"><div className="g-lol">{g.rows.map(r => <div key={r.label.en}><span title={tl(r.label)}>{tl(r.label)}</span><span><i style={{ width: `${(r.value / max) * 100}%` }} /><em /><b>{r.value}</b></span></div>)}</div>{big && <span className="h-mute">{tl(g.note)}</span>}</div>; }
    case 'gantt': return <GanttBars g={g} ar={ar} big={big} go={big ? go : undefined} />;
    case 'trend': { const low = Math.min(...g.values); return <div className="g-col"><Area values={g.values} height={big ? 120 : 42} min={low > 4 ? low * 0.6 : 0} label={`${tl(g.note)}: ${g.values.join(', ')}`} tips={big ? g.values.map((v, i) => `${tl(g.days[i])} · ${v}`) : undefined} />{big && <Ends words={g.ends.map(tl)} />}<span className="h-mute">{tl(g.note)}</span></div>; }
    case 'split': { const parts = g.parts.map((p, i) => ({ label: tl(p.label), value: p.value, color: PARTS[i] })); return <div className="g-col"><Split parts={parts} height={big ? 24 : 16} /><Legend rows={parts.map(p => ({ color: p.color, text: `${p.label} ${p.value}` }))} /></div>; }
  }
}

/** The small graph under a figure. Nothing is drawn when the records do not allow it. */
export function KpiGraph({ id, k, ar }: { id: string; k: KpiGraphs; ar: boolean }) {
  const t = (en: string, a: string) => (ar ? a : en), week = t('last 7 days', 'آخر 7 أيام');
  if (id === 'visitors' && k.visitors) return <Area values={k.visitors} height={30} label={`${week}: ${k.visitors.join(', ')}`} />;
  if (id === 'sites' && k.sites) { const { all, open } = k.sites; return all <= 12 ? <Squares all={all} on={open} bad={all - open} per={Math.min(8, all)} size={15} label={t(`${open} of ${all} open`, `${open} من ${all} مفتوحة`)} /> : <Split height={12} parts={[{ label: t('Open', 'مفتوح'), value: open, color: OCEAN }, { label: t('Closed', 'مغلق'), value: all - open, color: CRIT }]} />; }
  if (id === 'duty' && k.duty) return <Split height={12} parts={[{ label: t('On duty', 'في الخدمة'), value: k.duty.on, color: 'var(--ok)' }, { label: t('Not on duty now', 'ليس في الخدمة الآن'), value: k.duty.planned - k.duty.on, color: '#CFE0CF' }]} />;
  if (id === 'incidents' && k.incidents) return <Columns values={k.incidents} labels={k.incidents.map((_, i) => (i === 6 ? t('Today', 'اليوم') : t(`${6 - i} days ago`, `قبل ${6 - i} أيام`)))} on={6} height={30} />;
  if (id === 'events' && k.events) return <div className="g-week" dir="ltr" role="img" aria-label={t('Events by day, next 7 days', 'الفعاليات حسب اليوم، الأيام السبعة القادمة') + `: ${k.events.map(e => e.count).join(', ')}`}>{k.events.map((e, i) => { const size = e.count ? Math.min(20, 9 + e.count * 4) : 7; return <i key={i} title={`${i ? t(`In ${i} days`, `بعد ${i} أيام`) : t('Today', 'اليوم')}: ${e.count}`} style={{ width: size, height: size, background: e.bad ? CRIT : e.count ? AMBER : '#DDD8CB' }} />; })}</div>;
  if (id === 'budget' && k.budget) return <div className="g-mid"><Gauge pct={k.budget.pct} tick={k.budget.tick} width={78} color={k.budget.pct > 100 ? CRIT : OCEAN} label={t(`${k.budget.pct}% used. The line is the part of the year that has passed, ${k.budget.tick}%.`, `استُخدم ${k.budget.pct}%. الخط هو ما مضى من السنة، ${k.budget.tick}%.`)} /></div>;
  if (id === 'cash' && k.cash) { const low = Math.min(...k.cash), high = Math.max(...k.cash), room = (high - low || Math.abs(high) || 1) * 0.3; return <Area values={k.cash} height={30} min={low - room} max={high + room} color="#C4642A" label={`${t('last 7 weeks', 'آخر 7 أسابيع')}: ${k.cash.map(shortMoney).join(', ')}`} />; }
  return null;
}

/** Three round lines from zero for a plot whose highest value is `max`. */
const scale = (max: number) => { const raw = Math.max(2, max) / 2, unit = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(m => m * unit).find(s => s >= raw * 0.8)!; return [0, step, step * 2].map(Math.round); };
export function VisitorsByDay({ x, ar, view }: { x: Exclude<CentreCharts['visitors'], Missing>; ar: boolean; view: 'line' | 'bars' | 'hour' }) {
  const t = (en: string, a: string) => (ar ? a : en), tl = (w: L) => (ar ? w.ar : w.en);
  const now = x.days.map(d => d.value), before = x.days.some(d => d.before !== null) ? x.days.map(d => d.before) : null;
  if (view === 'hour') return x.hours.length ? <div className="g-col"><Bars rows={x.hours} height={170} /><Ends words={[x.hours[0].label, x.hours.at(-1)!.label]} /><span className="h-mute">{t('Visitors who came in today, by the hour of the entry', 'من دخل اليوم حسب ساعة الإدخال')}</span></div>
    : <p className="h-mute g-none">{t('No visitors were entered today yet. Each entry is shown at its hour.', 'لم يُدخل زوار اليوم بعد. يظهر كل إدخال عند ساعته.')}</p>;
  const ends = <Ends big={view === 'line'} words={[tl(x.days[0].label), tl(x.days[7].label), tl(x.days[14].label)]} />;
  const top = Math.max(1, ...now.map(v => v || 0), ...(before || []).map(v => v || 0)), axis = scale(top);
  return <div className="g-col">{view === 'line'
    ? <Area values={now} second={before} height={170} axis={axis} max={Math.max(top, axis[2]) * 1.22} label={x.days.filter(d => d.value !== null).map(d => `${tl(d.label)} ${d.value}`).join(', ')} tips={x.days.map(d => `${tl(d.label)} · ${nf(d.value || 0)}`)} />
    : <Bars rows={x.days.map(d => ({ label: tl(d.label), value: d.value || 0 }))} height={170} />}{ends}
    {view === 'line' && <Legend rows={[{ color: OCEAN, text: t('This year', 'هذه السنة') }, ...(before ? [{ color: SAND, text: t('Last year, same weekday', 'السنة الماضية، نفس اليوم') }] : [])]} />}
    {now.some(v => v === null) && <span className="h-mute">{t(`${now.filter(v => v === null).length} of 15 days have no count.`, `${now.filter(v => v === null).length} من 15 يومًا دون عدد.`)}</span>}
  </div>;
}
function Bars({ rows, height }: { rows: { label: string; value: number }[]; height: number }) {
  const max = Math.max(1, ...rows.map(r => r.value));
  return <div className="h-cols g-tall" dir="ltr" style={{ height }} role="img" aria-label={rows.map(r => `${r.label} ${nf(r.value)}`).join(', ')}>{rows.map((r, i) => <div className="h-col" key={r.label} title={`${r.label}: ${nf(r.value)}`}><span style={{ height: `${Math.max(2, (r.value / max) * 100)}%`, background: !r.value ? '#E6E2D8' : i === rows.length - 1 ? 'var(--moss)' : SAND }}>{r.value > 0 && (r.value === max || i === rows.length - 1) && <em>{nf(r.value)}</em>}</span></div>)}</div>;
}
export function PartList({ parts, ar }: { parts: Part[]; ar: boolean }) {
  return <div className="g-parts">{parts.map((p, i) => <div key={p.label.en + i}><i style={{ background: PARTS[i] || PALE }} /><span>{ar ? p.label.ar : p.label.en}</span><b>{nf(p.value)}</b></div>)}</div>;
}
export function Heat({ x, ar }: { x: Exclude<CentreCharts['heat'], Missing>; ar: boolean }) {
  const step = (v: number) => (v ? Math.min(5, Math.ceil(v * 6) - 1) : -1);
  return <div className="g-col g-fill"><div className="g-heat" dir="ltr">{x.rows.map(r => <div key={r.label.en}><span>{ar ? r.label.ar : r.label.en}</span>{r.cells.map((v, i) => <i key={i} role="img" aria-label={`${ar ? r.label.ar : r.label.en} ${x.hours[i]}: ${Math.round(v * 100)}%`} title={`${ar ? r.label.ar : r.label.en} ${x.hours[i]}: ${Math.round(v * 100)}%`} style={{ background: step(v) < 0 ? '#F7F6F2' : HEAT[step(v)] }} />)}</div>)}
    <div><span />{x.hours.map(h => <em key={h}>{h}</em>)}</div></div>
    <div className="h-leg g-scale"><span>{ar ? 'قليل' : 'Few'}</span>{HEAT.map(c => <i key={c} style={{ background: c }} />)}<span>{ar ? 'كثير' : 'Many'}</span></div></div>;
}
export function InOut({ rows, ar }: { rows: Exclude<CentreCharts['cash'], Missing>; ar: boolean }) {
  const max = Math.max(1, ...rows.flatMap(r => [r.in, r.out])), [a, b] = ar ? ['داخل', 'خارج'] : ['In', 'Out'];
  return <div className="g-col g-fill"><div className="g-inout" dir="ltr">{rows.map(r => { const name = ar ? r.label.ar : r.label.en; return <div key={r.label.en} role="img" aria-label={`${name}: ${a} ${shortMoney(r.in)}, ${b} ${shortMoney(r.out)}`} title={`${name} · ${a} ${shortMoney(r.in)} · ${b} ${shortMoney(r.out)}`}><b>{r.in ? shortMoney(r.in) : ''}</b><span><i style={{ height: `${(r.in / max) * 100}%`, background: PARTS[0] }} /></span><span><i style={{ height: `${(r.out / max) * 100}%`, background: PARTS[1] }} /></span><b>{r.out ? shortMoney(r.out) : ''}</b><em>{name}</em></div>; })}</div><Legend rows={[{ color: PARTS[0], text: a }, { color: PARTS[1], text: b }]} /></div>;
}
export function Budgets({ x, ar, go }: { x: Exclude<CentreCharts['budgets'], Missing>; ar: boolean; go: Go }) {
  return <div className="g-bullets">{x.rows.map(r => <div key={r.id}><button type="button" className="h-link" title={ar ? r.label.ar : r.label.en} onClick={() => go(r.go)}>{ar ? r.label.ar : r.label.en}</button><span title={`${r.pct}%`}><i style={{ width: `${Math.min(100, Math.max(0, r.pct))}%`, background: TONE[r.tone] }} /><em style={{ insetInlineStart: `${x.passed}%` }} /></span><b className={r.tone === 'red' ? 'h-red' : ''}>{r.pct}%</b></div>)}</div>;
}
export function IncidentMonths({ rows, ar }: { rows: Exclude<CentreCharts['incidents'], Missing>; ar: boolean }) {
  const max = Math.max(1, ...rows.map(r => r.high + r.other)), t = (en: string, a: string) => (ar ? a : en), sum = (key: 'high' | 'other') => rows.reduce((n, r) => n + r[key], 0);
  return <div className="g-col g-fill"><div className="g-stack" dir="ltr">{rows.map(r => { const all = r.high + r.other, name = ar ? r.label.ar : r.label.en; return <div key={r.label.en} role="img" aria-label={`${name}: ${all}`} title={`${name} · ${t('serious', 'خطيرة')} ${r.high} · ${t('other', 'أخرى')} ${r.other}`}><span>{all > 0 && <b>{all}</b>}{r.high > 0 && <i style={{ height: `${(r.high / max) * 82}%`, background: CRIT }} />}{r.other > 0 && <i style={{ height: `${(r.other / max) * 82}%`, background: SAND }} />}</span><em>{name}</em></div>; })}</div>
    <Legend rows={[{ color: CRIT, text: `${t('Serious', 'خطيرة')} ${sum('high')}` }, { color: SAND, text: `${t('Other', 'أخرى')} ${sum('other')}` }]} /></div>;
}
