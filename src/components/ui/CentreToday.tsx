'use client';

import { Fragment, useState, type ReactNode } from 'react';
import type { CentreData, CentreDept, CentreLine, CentreState } from '@/lib/dept-dash/centre';
import type { L } from '@/lib/dept-dash/core';
import { ICONS } from './DeptParts';

/**
 * The top of the General Manager's Home (approved in pictures, 28 Dec 2026):
 * the centre in one sentence, eight figures, what needs a decision, who is out,
 * the next seven days, and every department in one line that opens in place.
 */
export interface Waiting { key: string; title: string; meta: string; action: string; run: () => void }
const PILL: Record<CentreState, string> = { act: 'h-redp', watch: 'h-amb', quiet: 'h-gryp', ok: 'h-ok' };
const FEW = 4;

function Lines({ rows, ar, go, empty }: { rows: CentreLine[]; ar: boolean; go: (to: string) => void; empty: string }) {
  if (!rows.length) return <p className="h-mute">{empty}</p>;
  return <ul className="h-dl">{rows.map(row => <LineRow key={row.key} row={row} ar={ar} go={go} />)}</ul>;
}
function LineRow({ row, ar, go }: { row: CentreLine; ar: boolean; go: (to: string) => void }) {
  const tl = (x: L) => (ar ? x.ar : x.en);
  return <li><span className={`h-dot h-d-${row.tone}`} aria-hidden="true" /><div><b>{tl(row.title)}</b><em>{tl(row.meta)}</em></div>
    {row.go && <button type="button" className="h-wb" aria-label={`${ar ? 'افتح' : 'Open'}: ${tl(row.title)}`} onClick={() => go(row.go!)}>{ar ? 'افتح' : 'Open'}</button>}</li>;
}

export default function CentreToday({ data, ar, waiting, said, onAll, go }: { data: CentreData; ar: boolean; /** null while the approvals load. */ waiting: Waiting[] | null; said?: ReactNode; onAll?: () => void; go: (to: string) => void }) {
  const t = (en: string, a: string) => (ar ? a : en);
  const tl = (x: L) => (ar ? x.ar : x.en);
  const [state, setState] = useState<CentreState | 'all'>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState<Record<string, boolean>>({});
  const cut = (key: string, rows: CentreLine[]) => (all[key] ? rows : rows.slice(0, FEW));
  const more = (key: string, total: number) => total > FEW && <button type="button" className="h-link" aria-expanded={!!all[key]} onClick={() => setAll(x => ({ ...x, [key]: !x[key] }))}>{all[key] ? t('Show fewer', 'عرض أقل') : t(`Show all ${total}`, `عرض الكل (${total})`)}</button>;
  const count = (s: CentreState) => data.depts.filter(d => d.state === s).length;
  const tabs: [CentreState | 'all', string, number][] = [['all', t('All', 'الكل'), data.depts.length], ['act', t('Act now', 'تصرّف الآن'), count('act')], ['watch', t('Watch', 'متابعة'), count('watch')], ['ok', t('On track', 'على المسار'), count('ok')], ['quiet', t('No new data', 'لا بيانات جديدة'), count('quiet')]];
  const rows = data.depts.filter(d => state === 'all' || d.state === state);
  const urgent = data.urgent.slice(0, all.now ? undefined : 3);
  const decisions = (waiting || []).slice(0, all.now ? undefined : Math.max(1, FEW - urgent.length));
  const needs = data.urgent.length + (waiting?.length || 0);

  return (<>
    <section className="g-now" aria-label={t('The centre in one sentence', 'المركز في جملة')}>
      <div><p>{tl(data.headline)}</p><small>{tl(data.note)}</small></div>
      {data.main?.go && <button type="button" className="h-hb" onClick={() => go(data.main!.go!)}>{t('Open the first one', 'افتح الأول')}</button>}
    </section>

    <section className="g-k" aria-label={t('Key figures', 'الأرقام الرئيسية')}>
      {data.figures.map(f => (
        <button type="button" key={f.key} className="h-kpi" onClick={() => go(f.go)}>
          <span className="h-kl"><i style={{ background: f.color }} />{tl(f.label)}</span>
          <b className="h-kv">{f.value === null ? '—' : <>{f.unit && <small>{f.unit} </small>}{f.key === 'sites' && ar ? f.value.replace(' of ', ' من ') : f.value}</>}</b>
          {f.change && <span className={`g-d ${f.change.good === null ? '' : f.change.good ? 'g-up' : 'g-dn'}`}>{tl(f.change.text)}</span>}
          <span className="h-km">{tl(f.meta)}</span>
        </button>
      ))}
    </section>

    <section className="h-r3 g-3">
      <article className="h-card">
        <header className="h-nh"><h2>{t('Needs you now', 'يحتاجك الآن')}</h2>{waiting && <span className={`h-pill ${data.urgent.length ? 'h-redp' : 'h-amb'}`}>{t(`${needs} open`, `${needs} مفتوح`)}</span>}{onAll && <button type="button" className="h-link" onClick={onAll}>{t('All approvals', 'كل الاعتمادات')}</button>}</header>
        {needs === 0 ? <p className="h-mute">{waiting ? t('Nothing needs you now.', 'لا شيء يحتاجك الآن.') : t('Loading…', 'جارٍ التحميل…')}</p> : (
          <ul className="h-dl">
            {urgent.map(row => <LineRow key={row.key} row={row} ar={ar} go={go} />)}
            {decisions.map(item => <li key={item.key}><span className="h-dot h-d-amb" aria-hidden="true" /><div><b>{item.title}</b><em>{item.meta}</em></div><button type="button" className="h-wb" aria-label={`${item.action}: ${item.title}`} onClick={item.run}>{item.action}</button></li>)}
          </ul>
        )}
        {needs > urgent.length + decisions.length || all.now ? <button type="button" className="h-link" aria-expanded={!!all.now} onClick={() => setAll(x => ({ ...x, now: !x.now }))}>{all.now ? t('Show fewer', 'عرض أقل') : t(`Show all ${needs}`, `عرض الكل (${needs})`)}</button> : null}
        {said}
      </article>
      <article className="h-card">
        <header className="h-nh"><h2>{t('Out in the field', 'في الميدان')}</h2><span className="h-pill">{t(`${data.field.length} now`, `${data.field.length} الآن`)}</span></header>
        <Lines rows={cut('field', data.field)} ar={ar} go={go} empty={t('No team, event or ranger is out now.', 'لا فريق أو فعالية أو حارس في الميدان الآن.')} />
        {more('field', data.field.length)}
      </article>
      <article className="h-card">
        <header className="h-nh"><h2>{t('Next 7 days', 'الأيام السبعة القادمة')}</h2><span className="h-pill">{t(`${data.week.length} ${data.week.length === 1 ? 'date' : 'dates'}`, `${data.week.length} موعد`)}</span></header>
        <Lines rows={cut('week', data.week)} ar={ar} go={go} empty={t('No date in the next 7 days.', 'لا مواعيد في الأيام السبعة القادمة.')} />
        {more('week', data.week.length)}
      </article>
    </section>

    <h2 className="h-sec">{t('What is happening in each department', 'ما يجري في كل وحدة')} <small>{t('Problems first, from the records in the ERP', 'المشكلات أولًا، من سجلات النظام')}</small></h2>
    <article className="h-card">
      <div className="h-seg g-seg" role="group" aria-label={t('Show departments', 'اعرض الوحدات')}>
        {tabs.filter(([key, , total]) => key === 'all' || total > 0).map(([key, label, total]) => <button type="button" key={key} aria-pressed={state === key} onClick={() => setState(key)}>{label} {total}</button>)}
      </div>
      <table className="h-table g-t" data-table-design="custom" aria-label={t('Departments today', 'الوحدات اليوم')}>
        <thead><tr><th scope="col">{t('Department', 'الوحدة')}</th><th scope="col">{t('What is happening', 'ما يجري')}</th><th scope="col">{t('Figures', 'الأرقام')}</th><th scope="col">{t('State', 'الحالة')}</th><th scope="col"><span className="h-sr">{t('Details', 'التفاصيل')}</span></th></tr></thead>
        <tbody>{rows.map(d => { const on = open === d.id; return (
          <Fragment key={d.id}>
            <tr className={on ? 'g-x' : undefined}>
              <td className="g-name">{tl(d.name)}</td>
              <td className="g-line">{tl(d.line)}</td>
              <td className="g-f">{d.figures.length ? d.figures.map(f => <span key={f.label.en}><b>{ar ? f.value.replace(' of ', ' من ') : f.value}</b> {tl(f.label)}</span>) : '—'}</td>
              <td className="g-s"><span className={`h-pill ${PILL[d.state]}`}>{tl(d.pill)}</span></td>
              <td className="g-b"><button type="button" className="h-wb" aria-expanded={on} aria-label={`${on ? t('Close', 'إغلاق') : t('More', 'المزيد')}: ${tl(d.name)}`} onClick={() => setOpen(on ? null : d.id)}>{on ? t('Close', 'إغلاق') : t('More', 'المزيد')}</button></td>
            </tr>
            {on && <tr className="g-x g-more"><td colSpan={5}><Inside d={d} ar={ar} go={go} /></td></tr>}
          </Fragment>
        ); })}</tbody>
      </table>
    </article>
  </>);
}

function Inside({ d, ar, go }: { d: CentreDept; ar: boolean; go: (to: string) => void }) {
  const t = (en: string, a: string) => (ar ? a : en);
  const tl = (x: L) => (ar ? x.ar : x.en);
  const part = (title: string, rows: CentreLine[], empty: string, total = rows.length) => (
    <div><h3>{title}{total > rows.length ? ` (${total})` : ''}</h3>
      {rows.length ? <ul>{rows.map(row => <li key={row.key}>{row.go ? <button type="button" className="h-link" onClick={() => go(row.go!)}>{tl(row.title)}</button> : <b>{tl(row.title)}</b>}<em className={row.tone === 'red' ? 'h-red' : undefined}>{tl(row.meta)}</em></li>)}</ul> : <p className="h-mute">{empty}</p>}</div>
  );
  const day = d.last && `${Number(d.last.slice(8))} ${new Date(`${d.last}T12:00:00Z`).toLocaleDateString(ar ? 'ar-u-nu-latn' : 'en-GB', { month: 'short', timeZone: 'UTC' })}`;
  return (<>
    <div className="g-4">
      {part(t('Today', 'اليوم'), d.now, t('Nothing dated today.', 'لا شيء بتاريخ اليوم.'))}
      {part(t('Late', 'متأخر'), d.late, t('Nothing is late.', 'لا شيء متأخر.'), d.lateCount)}
      {part(t('Next', 'التالي'), d.next, t('No date in the next 30 days.', 'لا مواعيد خلال 30 يومًا.'))}
      {part(t('Waits for a decision', 'بانتظار قرار'), d.waits, t('Nothing waits.', 'لا شيء بالانتظار.'), d.waitCount)}
    </div>
    <p className="g-foot"><button type="button" className="h-btn" onClick={() => go(d.go)}><svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS.chart} /></svg>{t('Open the department dashboard', 'افتح لوحة الوحدة')}</button>
      <span className="h-mute">{day ? t(`Last entry by the department: ${day}`, `آخر إدخال من الوحدة: ${day}`) : t('No entry by the department is in the log yet', 'لا إدخال من الوحدة في السجل بعد')}</span></p>
  </>);
}
