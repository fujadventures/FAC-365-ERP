'use client';

import { Fragment, useMemo, useState, type ReactNode } from 'react';
import type { CentreData, CentreDept, CentreLine, CentreState } from '@/lib/dept-dash/centre';
import { keepNames } from '@/i18n/sentence-case';
import { missing } from '@/lib/dept-dash/centre-graphs';
import type { L } from '@/lib/dept-dash/core';
import { Add, Budgets, DeptGraph, Donut, GanttBars, Heat, IncidentMonths, InOut, KpiGraph, PartList, VisitorsByDay } from './CentreGraphs';
import { PanelCard } from './DeptDashboard';
import { daysText, Icon, RowText, type IconName } from './DeptParts';

/**
 * The General Manager's Home (approved in pictures, 28 Dec 2026): what cannot
 * wait, the decisions, every department as a card with the graph that fits its
 * work, what happened today, and the figures of the whole centre.
 */
export interface Waiting { key: string; title: string; meta: string; action: string; run: () => void }
export interface QuickAction { label: string; icon: IconName; run: () => void }
const PILL: Record<CentreState, string> = { act: 'h-redp', watch: 'h-amb', quiet: 'h-gryp', ok: 'h-ok' };
const MARK: Record<CentreState, string> = { act: 'var(--crit)', watch: '#B7791F', quiet: '#A9A597', ok: 'var(--ok)' };
const ON_DARK: Record<CentreState, string> = { act: '#E08A78', watch: '#E9BE6A', quiet: '#A9A597', ok: '#9CC79F' };
/** A short word on a card; the official name is its title and stands in the opened card. */
const SHORT: Record<string, [string, string, IconName]> = {
  destination: ['Destinations', 'الوجهات', 'map'], events: ['Events', 'الفعاليات', 'cal'], exploration: ['Exploration', 'الاستكشاف', 'compass'], marketing: ['Marketing', 'التسويق', 'flag'], assets: ['Assets', 'الأصول', 'box'],
  finance: ['Finance', 'المالية', 'cash'], hr: ['People', 'الموظفون', 'users'], training: ['Training', 'التدريب', 'book'], services: ['Permits', 'التصاريح', 'ticket'], projects: ['Projects', 'المشاريع', 'layers'],
  it: ['IT', 'التقنية', 'gear'], administration: ['Admin', 'الإدارية', 'mail'], strategy: ['Strategy', 'الاستراتيجية', 'target'],
};
const loud = (d: CentreDept) => d.state === 'act' || d.state === 'watch';

/** Columns of twelve for `n` cards, `per` in a row, without one card left alone. */
function widths(n: number, per: number): number[] {
  const rest = n % per;
  if (!n) return [];
  if (rest === 1 && n > per) return [...widths(n - per - 1, per), ...(per === 4 ? [4, 4, 4, 6, 6] : per === 3 ? [6, 6, 6, 6] : [4, 4, 4])];
  return Array.from({ length: n }, (_, i) => 12 / (i < n - rest ? per : rest));
}
/** Cards that need a hand are wide, two or three in a row; the calm ones are small. */
export function layout(depts: CentreDept[]): number[] {
  const act = depts.filter(d => d.state === 'act').length, all = depts.filter(loud).length, two = Math.min(all, act + (act % 2));
  // One left over joins the row above it, three in a row.
  const top = all - two === 1 && two > 1 ? [...widths(two - 2, 2), 4, 4, 4] : [...widths(two, 2), ...widths(all - two, 3)];
  return [...top, ...widths(depts.length - all, 4)];
}

export default function CentreToday({ data, ar, waiting, said, onAll, quick, go, calendar }: { data: CentreData; ar: boolean; /** null while the approvals load. */ waiting: Waiting[] | null; said?: ReactNode; onAll?: () => void; quick: QuickAction[]; go: (to: string) => void; calendar?: () => void }) {
  const t = (en: string, a: string) => (ar ? a : en);
  const tl = (x: L) => (ar ? x.ar : x.en);
  useMemo(() => keepNames(data.names), [data.names]); // names of places and projects keep their capitals
  const [state, setState] = useState<CentreState | 'all'>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [allDecisions, setAllDecisions] = useState(false);
  const [review, setReview] = useState(false);
  const [view, setView] = useState<'line' | 'bars' | 'hour'>('line');
  const count = (s: CentreState) => data.depts.filter(d => d.state === s).length;
  const tabs: [CentreState | 'all', string, number][] = [['all', t('All', 'الكل'), data.depts.length], ['act', t('Act now', 'تصرّف الآن'), count('act')], ['watch', t('Watch', 'متابعة'), count('watch')], ['ok', t('On track', 'على المسار'), count('ok')], ['quiet', t('No new data', 'لا بيانات جديدة'), count('quiet')]];
  // After a refresh the chosen group may be empty; then all are shown.
  const chosen = state === 'all' || !count(state) ? 'all' : state;
  const cards = data.depts.filter(d => chosen === 'all' || d.state === chosen), wide = layout(cards);
  // The opened card stands under the whole row of its own card.
  let filled = 0;
  const rowEnd = wide.map(w => { filled += w; return filled % 12 === 0; }), at = cards.findIndex(d => d.id === open), under = at < 0 ? -1 : rowEnd.indexOf(true, at);
  const toggle = (id: string) => setOpen(x => (x === id ? null : id));
  const { charts, urgent } = data, needs = waiting?.length || 0;
  const start = () => { if (waiting?.length === 1) waiting[0].run(); else document.getElementById('g-decide')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); setAllDecisions(true); };
  const said2 = [count('act') && t(`${count('act')} act now`, `${count('act')} تصرّف الآن`), count('watch') && t(`${count('watch')} watch`, `${count('watch')} متابعة`), count('quiet') && t(`${count('quiet')} without new data`, `${count('quiet')} دون بيانات جديدة`)].filter(Boolean).join(ar ? '، ' : ', ');
  const chart = (title: string, sub: string, to: string | (() => void) | undefined, body: ReactNode, label = t('Open', 'افتح')) => (
    <article className="h-card"><header className="h-ch"><div><h2>{title}</h2><p>{sub}</p></div>{to && <button type="button" className="h-link" aria-label={`${label}: ${title}`} onClick={() => (typeof to === 'string' ? go(to) : to())}>{label}</button>}</header>{body}</article>
  );

  return (<>
    {urgent.length > 0 && <div className="g-alert"><div className="h-alert" role="status">
      <span className="h-aic"><Icon name="alert" /></span>
      <p><b>{t(`${urgent.length} ${urgent.length === 1 ? 'matter needs' : 'matters need'} attention`, `أمور تحتاج الانتباه: ${urgent.length}`)}</b> · {urgent.slice(0, 3).map(u => tl(u.title)).join(' · ')}{urgent.length > 3 && t(` · ${urgent.length - 3} more`, ` · و${urgent.length - 3} غيرها`)}</p>
      <button type="button" className="h-rv" aria-expanded={urgent.length > 1 ? review : undefined} onClick={() => (urgent.length === 1 && urgent[0].go ? go(urgent[0].go) : setReview(x => !x))}>{review ? t('Close', 'إغلاق') : t('Review', 'مراجعة')}</button>
    </div>
      {review && <ul className="h-dl">{urgent.map(u => <li key={u.key}><span className={`h-dot h-d-${u.tone}`} aria-hidden="true" /><div><b>{tl(u.title)}</b><em>{tl(u.meta)}</em></div>{u.go && <button type="button" className="h-wb" aria-label={`${t('Open', 'افتح')}: ${tl(u.title)}`} onClick={() => go(u.go!)}>{t('Open', 'افتح')}</button>}</li>)}</ul>}
    </div>}

    <section className="h-work">
      <div className="h-hero">
        <div className="h-box"><span className="h-bl">{t('Waiting for your decision', 'بانتظار قرارك')}</span><b className="h-bn">{waiting ? needs : '…'}</b>{needs > 0 && <button type="button" className="h-hb" onClick={start}>{t('Start reviewing', 'ابدأ المراجعة')}</button>}</div>
        <div className="h-box"><span className="h-bl">{t('Departments on track', 'وحدات على المسار')}</span><b className="h-bn">{count('ok')} <small>{t(`of ${data.depts.length}`, `من ${data.depts.length}`)}</small></b>
          <span className="g-seg" aria-hidden="true">{data.depts.map(d => <i key={d.id} title={tl(d.name)} style={{ background: ON_DARK[d.state] }} />)}</span><span className="g-s">{said2}</span></div>
        <div className="h-box h-wide"><span className="h-bl">{t('The centre now', 'المركز الآن')}</span><div className="h-wchips">{data.chips.map(c => <span key={c.key}><b>{c.value ?? '—'}</b>{tl(c.label)}</span>)}</div><span className="g-s">{tl(data.headline)}</span></div>
      </div>
      <article className="h-card" id="g-decide">
        <header className="h-nh"><h2>{t('Needs your decision', 'يحتاج قرارك')}</h2>{waiting && <span className="h-pill h-amb">{t(`${needs} open`, `${needs} مفتوح`)}</span>}{onAll && <button type="button" className="h-link" onClick={onAll}>{t('All approvals', 'كل الاعتمادات')}</button>}</header>
        {needs === 0 ? <p className="h-mute">{waiting ? t('Nothing waits for your decision.', 'لا شيء ينتظر قرارك.') : t('Loading…', 'جارٍ التحميل…')}</p>
          : <ul className="h-dl">{waiting!.slice(0, allDecisions ? undefined : 4).map(item => <li key={item.key}><span className="h-dot h-d-amb" aria-hidden="true" /><div><b>{item.title}</b><em>{item.meta}</em></div><button type="button" className="h-wb" aria-label={`${item.action}: ${item.title}`} onClick={item.run}>{item.action}</button></li>)}</ul>}
        {needs > 4 && <button type="button" className="h-link g-start" aria-expanded={allDecisions} onClick={() => setAllDecisions(x => !x)}>{allDecisions ? t('Show fewer', 'عرض أقل') : t(`Show all ${needs}`, `عرض الكل (${needs})`)}</button>}
        {said}
      </article>
      <article className="h-card"><h2 className="h-h2">{t('Quick actions', 'إجراءات سريعة')}</h2><div className="h-qa">{quick.map(q => <button type="button" key={q.label} onClick={q.run}><span><Icon name={q.icon} size={17} /></span>{q.label}</button>)}</div></article>
    </section>

    <div className="h-head g-bar1"><h2 className="h-sec">{t('Department status', 'حالة الوحدات')} <small>{t('Click a department to see everything about it', 'اضغط على وحدة لترى كل شيء عنها')}</small></h2>
      <div className="h-seg" role="group" aria-label={t('Show departments', 'اعرض الوحدات')}>{tabs.filter(([key, , total]) => key === 'all' || total > 0).map(([key, label, total]) => <button type="button" key={key} aria-pressed={chosen === key} onClick={() => setState(key)}>{label} {total}</button>)}</div></div>
    <section className="g-main">
      <div className="g-cards">{cards.map((d, i) => <Fragment key={d.id}>
        <Card d={d} span={wide[i]} on={open === d.id} ar={ar} go={go} now={data.at} toggle={() => toggle(d.id)} />
        {i === under && <Opened d={cards[at]} data={data} ar={ar} go={go} close={() => setOpen(null)} />}
      </Fragment>)}</div>
      <Feed data={data} ar={ar} go={go} />
    </section>

    <h2 className="h-sec">{t('Centre figures', 'أرقام المركز')} <small>{t('Every figure from department records', 'كل رقم من سجلات الوحدات')}</small></h2>
    <section className="h-kpis g-kpis">{data.figures.filter(f => f.key !== 'missions').map(f => (
      <button type="button" key={f.key} className="h-kpi h-kgo" onClick={() => go(f.go)}>
        <span className="h-kl"><i style={{ background: f.color }} />{tl(f.label)}</span>
        <b className="h-kv">{f.value === null ? '—' : <>{f.unit && <small>{f.unit} </small>}{ar ? f.value.replace(' of ', ' من ') : f.value}</>}</b>
        <span className="h-km">{tl(f.meta)}</span>
        {f.change && <span className={`g-ch ${f.change.good === null ? '' : f.change.good ? 'h-grn' : 'h-red'}`}>{tl(f.change.text)}</span>}
        <span className="g-mini"><KpiGraph id={f.key} k={data.kpis} ar={ar} /></span>
      </button>
    ))}</section>

    <section className="h-r3 g-two">
      <article className="h-card"><header className="h-ch"><div><h2>{t('Visitors by day', 'الزوار حسب اليوم')}</h2><p>{t('All sites. Choose the graph you like', 'كل المواقع. اختر الرسم الذي تفضله')}</p></div>
        {!missing(charts.visitors) && <div className="h-seg g-pick" role="group" aria-label={t('Kind of graph', 'نوع الرسم')}>{([['line', t('Line', 'خط')], ['bars', t('Bars', 'أعمدة')], ['hour', t('By hour', 'حسب الساعة')]] as const).map(([key, label]) => <button type="button" key={key} aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}</div>}</header>
        {missing(charts.visitors) ? <Add x={charts.visitors} ar={ar} go={go} /> : <VisitorsByDay x={charts.visitors} ar={ar} view={view} />}</article>
      {chart(t('Visitors by site', 'الزوار حسب الموقع'), t('Today', 'اليوم'), '/destination/sites', missing(charts.bySite) ? <Add x={charts.bySite} ar={ar} go={go} />
        : <div className="g-share"><Donut size={140} parts={charts.bySite.map(p => ({ label: tl(p.label), value: p.value }))} mid={charts.bySite.reduce((sum, p) => sum + p.value, 0).toLocaleString('en-US')} sub={t('visitors', 'زائر')} /><PartList parts={charts.bySite} ar={ar} /></div>)}
    </section>
    <section className="h-r3 g-r3">
      {chart(t('When visitors come', 'متى يأتي الزوار'), t('Last 4 weeks, by day and hour', 'آخر 4 أسابيع حسب اليوم والساعة'), '/destination/sites', missing(charts.heat) ? <Add x={charts.heat} ar={ar} go={go} /> : <Heat x={charts.heat} ar={ar} />)}
      {chart(t('Money in and out', 'الأموال الداخلة والخارجة'), t('AED, last 6 months', 'درهم، آخر 6 أشهر'), '/finance', missing(charts.cash) ? <Add x={charts.cash} ar={ar} go={go} /> : <InOut rows={charts.cash} ar={ar} />)}
      {chart(t('Budget and plan', 'الميزانية والخطة'), missing(charts.budgets) ? t('Approved budgets of this year', 'الميزانيات المعتمدة لهذه السنة') : t(`The line is the part of the year that has passed, ${charts.budgets.passed}%`, `الخط هو ما مضى من السنة، ${charts.budgets.passed}%`), '/finance/budget', missing(charts.budgets) ? <Add x={charts.budgets} ar={ar} go={go} /> : <Budgets x={charts.budgets} ar={ar} go={go} />)}
    </section>
    <section className="h-r3 g-r3">
      {chart(t('Projects over time', 'المشاريع عبر الزمن'), t('The black line is today', 'الخط الأسود هو اليوم'), '/projects/gantt', missing(charts.projects) ? <Add x={charts.projects} ar={ar} go={go} /> : <GanttBars g={charts.projects} ar={ar} go={go} big />)}
      {chart(t('Incidents by month', 'الحوادث حسب الشهر'), t('All sites and missions', 'كل المواقع والمهام'), '/destination/incidents', missing(charts.incidents) ? <Add x={charts.incidents} ar={ar} go={go} /> : <IncidentMonths rows={charts.incidents} ar={ar} />)}
      {chart(t('Upcoming deadlines', 'المواعيد القادمة'), t('All departments, next 30 days', 'كل الوحدات، خلال 30 يومًا'), calendar, data.deadlines.length === 0 ? <p className="h-mute">{t('No date in the next 30 days.', 'لا مواعيد خلال 30 يومًا.')}</p>
        : <ul className="h-dls">{data.deadlines.map(d => <li key={d.key}><span className="h-dd"><b>{Number(d.date.slice(8))}</b>{month(d.date, ar)}</span><RowText title={tl(d.title)} meta={d.title.en === d.source.en ? '' : tl(d.source)} open={d.go ? () => go(d.go!) : undefined} /><span className={`h-pill ${d.red ? 'h-redp' : d.days <= 3 ? 'h-amb' : 'h-gry'}`}>{daysText(d.days, ar)}</span></li>)}</ul>, t('Calendar', 'التقويم'))}
    </section>
  </>);
}

const month = (date: string, ar: boolean) => new Date(`${date.slice(0, 10)}T12:00:00Z`).toLocaleDateString(ar ? 'ar-u-nu-latn' : 'en-GB', { month: 'short', timeZone: 'UTC' });
/** How long ago somebody of the department saved something. */
function ago(at: string | null, last: string | null, now: string, ar: boolean) {
  if (!at || !last) return ar ? 'لا إدخال في السجل بعد' : 'No entry in the log yet';
  const min = Math.max(0, Math.round((Date.parse(now) - Date.parse(at)) / 60000)), hours = Math.round(min / 60);
  if (min < 60) return ar ? `آخر إدخال قبل ${min} دقيقة` : `Updated ${min} min ago`;
  if (hours < 24) return ar ? `آخر إدخال قبل ${hours} ساعة` : `Updated ${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  return ar ? `آخر إدخال ${Number(last.slice(8))} ${month(last, ar)}` : `Last entry ${Number(last.slice(8))} ${month(last, ar)}`;
}

function Card({ d, span, on, ar, go, now, toggle }: { d: CentreDept; span: number; on: boolean; ar: boolean; go: (to: string) => void; now: string; toggle: () => void }) {
  const t = (en: string, a: string) => (ar ? a : en), tl = (x: L) => (ar ? x.ar : x.en);
  const [en, arabic, icon] = SHORT[d.id] || [d.name.en, d.name.ar, 'chart'], big = loud(d), today = d.now[0], next = d.next[0];
  // A pointer may click anywhere on the card; the keyboard has the button in its head.
  return <article className={`h-card g-card g-w${span} g-${d.state}${on ? ' g-on' : ''}`} style={{ ['--c' as string]: MARK[d.state] }} data-dept-card={d.id} onClick={toggle}>
    <header><span className="g-i"><Icon name={icon} size={17} /></span><button type="button" title={tl(d.name)} aria-expanded={on} aria-label={`${t(en, arabic)}, ${tl(d.pill)}`} onClick={e => { e.stopPropagation(); toggle(); }}>{t(en, arabic)}</button>
      {!big ? <i className="g-okdot" style={{ background: MARK[d.state] }} title={tl(d.pill)} /> : <span className={`h-pill ${PILL[d.state]}`}>{tl(d.pill)}</span>}</header>
    {d.state !== 'ok' && <p className="g-say">{tl(d.line)}</p>}
    {d.figures.length > 0 && <div className="g-figs">{d.figures.slice(0, big ? 3 : 2).map(f => <span key={f.label.en}><b>{ar ? f.value.replace(' of ', ' من ') : f.value}</b>{tl(f.label)}</span>)}</div>}
    {big && (today || next) && <dl className="g-nn">{today && <><dt>{t('Now', 'الآن')}</dt><dd>{tl(today.title)}</dd></>}{next && <><dt>{t('Next', 'التالي')}</dt><dd><bdi>{tl(next.title)}</bdi>{t(', ', '، ')}<bdi>{tl(next.meta).split(' · ').at(-1)}</bdi></dd></>}</dl>}
    <div className="g-graph"><DeptGraph g={d.graph} ar={ar} go={go} /></div>
    <footer>{big ? <><span className="h-mute">{ago(d.lastAt, d.last, now, ar)}</span><span className="h-wb" aria-hidden="true">{on ? t('Close', 'إغلاق') : t('Details', 'التفاصيل')}</span></>
      : <span className="h-mute">{next ? <>{t('Next', 'التالي')}: <bdi>{tl(next.title)}</bdi>{t(', ', '، ')}<bdi>{tl(next.meta).split(' · ').at(-1)}</bdi></> : d.lastAt ? ago(d.lastAt, d.last, now, ar) : ''}</span>}</footer>
  </article>;
}

function Opened({ d, data, ar, go, close }: { d: CentreDept; data: CentreData; ar: boolean; go: (to: string) => void; close: () => void }) {
  const t = (en: string, a: string) => (ar ? a : en), tl = (x: L) => (ar ? x.ar : x.en);
  const box = (title: string, rows: CentreLine[], empty: string, red = false, total = rows.length) => (
    <div className={`g-bx${red && rows.length ? ' g-red' : ''}`}><h4>{title}{total > rows.length ? ` (${total})` : ''}</h4>{rows.length ? rows.map(row => <p key={row.key}>{row.go ? <button type="button" className="h-link" onClick={() => go(row.go!)}>{tl(row.title)}</button> : <b>{tl(row.title)}</b>}<em>{tl(row.meta)}</em></p>) : <p className="h-mute">{empty}</p>}</div>
  );
  const problems = [...data.urgent.filter(u => d.now.some(x => x.key === u.key) || (d.id === 'events' && u.key.startsWith('permit'))), ...d.late], red = new Set(problems.map(x => x.key));
  const title = d.graph.kind === 'day' ? t('Visitors today', 'الزوار اليوم') : d.graph.kind === 'none' ? t('What is missing', 'ما ينقص') : t('At a glance', 'بلمحة');
  return <section className="h-card g-open" aria-label={tl(d.name)} style={{ ['--c' as string]: MARK[d.state] }}>
    <header className={`g-${d.state}`}><span className="g-i"><Icon name={SHORT[d.id]?.[2] || 'chart'} size={21} /></span><div><h3>{tl(d.name)}</h3><p>{tl(d.line)}</p><em>{ago(d.lastAt, d.last, data.at, ar)}</em></div>
      <span className="g-acts"><button type="button" className="h-rv" onClick={() => go(d.go)}>{t('Open the department', 'افتح الوحدة')}</button><button type="button" className="h-btn" onClick={close}>{t('Close', 'إغلاق')}</button></span></header>
    <div className="g-three">
      <div><h4>{title}</h4><DeptGraph g={d.graph} ar={ar} go={go} big /></div>
      {d.id === 'destination' && !missing(data.charts.bySite) && <div><h4>{t('Visitors by site', 'الزوار حسب الموقع')}</h4><div className="g-share"><Donut size={112} parts={data.charts.bySite.map(p => ({ label: tl(p.label), value: p.value }))} mid={data.charts.bySite.reduce((sum, p) => sum + p.value, 0).toLocaleString('en-US')} /><PartList parts={data.charts.bySite} ar={ar} /></div></div>}
      {d.panels.map(p => <PanelCard key={p.key} p={p} ar={ar} go={go} opener={to => (to ? () => go(to) : undefined)} />)}
    </div>
    <div className="g-boxes">
      {box(t('Now', 'الآن'), d.now.filter(x => !red.has(x.key)), t('Nothing else dated today.', 'لا شيء آخر بتاريخ اليوم.'))}
      {box(t('Problem', 'مشكلة'), problems, t('No problem is recorded.', 'لا مشكلة مسجلة.'), true, problems.length - d.late.length + d.lateCount)}
      {box(t('Next', 'التالي'), d.next, t('No date in the next 30 days.', 'لا مواعيد خلال 30 يومًا.'))}
      {box(t('Waits for a decision', 'بانتظار قرار'), d.waits, t('Nothing waits.', 'لا شيء بالانتظار.'), false, d.waitCount)}
    </div>
  </section>;
}

function Feed({ data, ar, go }: { data: CentreData; ar: boolean; go: (to: string) => void }) {
  const t = (en: string, a: string) => (ar ? a : en);
  return <section className="h-card g-feed" aria-label={t('Happening now', 'يحدث الآن')}>
    <header className="h-nh"><h2>{t('Happening now', 'يحدث الآن')}</h2><span className="g-live" title={t('The page refreshes by itself every 5 minutes', 'تتحدّث الصفحة تلقائيًا كل 5 دقائق')}><i />{t('Live', 'مباشر')}</span></header>
    {data.feed.length === 0 ? <p className="h-mute">{t('Nothing was saved in the ERP today yet. New entries of every department show here.', 'لم يُحفظ شيء في النظام اليوم بعد. تظهر هنا إدخالات كل الوحدات.')}</p>
      : <div className="g-scroll" tabIndex={0} role="group" aria-label={t(`${data.feed.length} entries today, newest first`, `${data.feed.length} إدخالات اليوم، الأحدث أولًا`)}><ul>{data.feed.map((f, i) => <li key={f.key} className={i ? undefined : 'g-new'}><span className="g-i"><Icon name={SHORT[f.dept]?.[2] || 'chart'} size={16} /></span><RowText title={ar ? f.title.ar : f.title.en} meta={`${t(SHORT[f.dept][0], SHORT[f.dept][1])}, ${f.at}`} open={() => go(f.go)} /></li>)}</ul></div>}
  </section>;
}
