'use client';

import { useEffect, useState } from 'react';
import type { CentreData } from '@/lib/dept-dash/centre';
import type { L } from '@/lib/dept-dash/core';
import { dayView, dubaiNow, nextMeeting, startsIn, weekdayOf, weekOf, type Meeting } from '@/lib/dept-dash/meetings';
import { Icon } from './DeptParts';

/** Meetings on the General Manager's Home (approved in pictures, 28 Dec 2026): the next one, the day by the hour, the week, and what is left to do after the others. */
const PAGE = '/administration/meetings';
/** Height of a lane: the bar, a name of two lines, the hours and the place. */
const LANE = 112;
const initials = (name: string) => name.split(/[\s.]+/).filter(Boolean).slice(0, 2).map(word => word[0].toUpperCase()).join('');

export function MeetingsCard({ data, ar, go, calendar }: { data: CentreData; ar: boolean; go: (to: string) => void; calendar?: () => void }) {
  const t = (en: string, a: string) => (ar ? a : en), tl = (x: L) => (ar ? x.ar : x.en);
  const { list, lateActions, noMinutes } = data.meetings;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(id); }, []);
  const [scope, setScope] = useState<'mine' | 'all'>('all');
  const [picked, setPicked] = useState('');
  const today = dubaiNow(now).date;
  const here = list.filter(m => m.date === today), mine = here.filter(m => m.mine).length;
  const shown = scope === 'mine' ? list.filter(m => m.mine) : list;
  const week = weekOf(shown, today), date = week.some(d => d.date === picked) ? picked : today;
  // The General Manager's own next meeting comes before the one of a department.
  const next = nextMeeting(list.filter(m => m.mine), now) || (scope === 'all' ? nextMeeting(list, now) : null);
  const view = dayView(shown, date, now), number = (d: string) => Number(d.slice(8));
  const dayName = date === today ? t('Today', 'اليوم') : `${tl(weekdayOf(date))} ${number(date)}`;
  const hours = (m: Meeting) => (!m.start ? t('No time entered', 'لم يُدخل الوقت') : m.assumed ? t(`From ${m.start}`, `من ${m.start}`) : `${m.start} – ${m.end}`);
  const said = [here.length ? t(`${mine} of yours today, ${here.length - mine} of the departments`, `لك اليوم: ${mine}، وللوحدات: ${here.length - mine}`) : t('No meeting today', 'لا اجتماعات اليوم')];
  const after = [
    lateActions > 0 && { key: 'late', n: lateActions, red: true, text: lateActions === 1 ? t('Action is late', 'إجراء متأخر') : t('Actions are late', 'إجراءات متأخرة') },
    noMinutes > 0 && { key: 'minutes', n: noMinutes, red: false, text: noMinutes === 1 ? t('Meeting without minutes, last 30 days', 'اجتماع بلا محضر، آخر 30 يومًا') : t('Meetings without minutes, last 30 days', 'اجتماعات بلا محضر، آخر 30 يومًا') },
  ].filter(x => !!x);

  return (
    <article className="h-card g-meet">
      <header className="g-mh"><h2>{t('Meetings', 'الاجتماعات')}</h2><p>{said}</p>
        {list.length > 0 && <div className="h-seg" role="group" aria-label={t('Which meetings', 'أي اجتماعات')}>{([['mine', t('Mine', 'اجتماعاتي')], ['all', t('All', 'الكل')]] as const).map(([key, label]) => <button type="button" key={key} aria-pressed={scope === key} onClick={() => setScope(key)}>{label}</button>)}</div>}
        <button type="button" className="h-wb" onClick={() => go(`${PAGE}?add=1`)}>{t('New meeting', 'اجتماع جديد')}</button>
        {calendar && <button type="button" className="h-link" onClick={calendar}>{t('Calendar', 'التقويم')}</button>}</header>
      {(list.length > 0 || after.length > 0) && <div className={`g-mg${next ? '' : ' g-mno'}${list.length ? '' : ' g-mold'}`}>
        {next && <section className="g-mn">
          <div className="g-mk"><span>{next.meeting.mine ? t('Your next meeting', 'اجتماعك التالي') : t('Next meeting', 'الاجتماع التالي')}</span><b>{tl(startsIn(next, now))}</b></div>
          <h3><bdi>{next.meeting.title}</bdi></h3>
          <p><Icon name="clock" size={15} />{next.meeting.date === today ? '' : `${tl(weekdayOf(next.meeting.date))} ${number(next.meeting.date)}${t(', ', '، ')}`}{hours(next.meeting)}</p>
          {next.meeting.place && <p><Icon name="map" size={15} /><bdi>{next.meeting.place}</bdi></p>}
          {next.meeting.people.length > 0 && <p className="g-mp" title={next.meeting.people.join(ar ? '، ' : ', ')}>{next.meeting.people.slice(0, 3).map(name => <i key={name} aria-hidden="true">{initials(name)}</i>)}{next.meeting.people.length > 3 && <i aria-hidden="true" dir="ltr">+{next.meeting.people.length - 3}</i>}<span>{t(`${next.meeting.people.length} ${next.meeting.people.length === 1 ? 'person' : 'people'}`, `المشاركون: ${next.meeting.people.length}`)}</span></p>}
          {next.meeting.agenda && <div className="g-ma"><b>{t('Agenda', 'جدول الأعمال')}</b><span><bdi>{next.meeting.agenda}</bdi></span></div>}
          <button type="button" onClick={() => go(next.meeting.go)}>{t('Open meeting', 'افتح الاجتماع')}</button>
        </section>}
        {list.length > 0 && <section className="g-md">
          <h3>{t(`${dayName}, hour by hour`, `${dayName}، ساعة بساعة`)}</h3>
          {view.placed.length + view.untimed.length === 0 ? <p className="h-mute">{scope === 'mine' ? t('No meeting of yours on this day.', 'لا اجتماعات لك في هذا اليوم.') : t('No meeting on this day.', 'لا اجتماعات في هذا اليوم.')}</p> : <>
            {view.placed.length > 0 && <div className="g-mt" style={{ height: 30 + view.lanes * LANE }}>
              {view.hours.map(h => <span key={h.label} className="g-ml" style={{ insetInlineStart: `${h.at}%` }}>{(view.now === null || Math.abs(view.now - h.at) > 11) && <em>{h.label}</em>}</span>)}
              {view.now !== null && <span className="g-mw" style={{ insetInlineStart: `${Math.min(94, Math.max(6, view.now))}%` }}><b>{t('Now', 'الآن')} {dubaiNow(now).time}</b></span>}
              {view.now !== null && <span className="g-mz" style={{ insetInlineStart: `${view.now}%` }} />}
              {view.placed.map(x => { const top = 30 + x.lane * LANE; return <div key={x.meeting.id} className={x.meeting.mine ? 'g-me' : ''}>
                <i style={{ insetInlineStart: `${x.bar}%`, width: `${x.width}%`, top }} />
                <button type="button" style={{ insetInlineStart: `${x.text}%`, maxWidth: `calc(${x.room}% - 8px)`, top: top + 16 }} title={x.meeting.title} onClick={() => go(x.meeting.go)}><b><bdi>{x.meeting.title}</bdi></b><span>{hours(x.meeting)}</span>{x.meeting.place && <span><bdi>{x.meeting.place}</bdi></span>}</button>
              </div>; })}
            </div>}
            {/* On a phone the same day is a list. */}
            <ul className="g-mu">{[...view.placed.map(x => x.meeting), ...view.untimed].map(m => <li key={m.id} className={`${m.mine ? 'g-me' : ''}${m.start ? '' : ' g-mx'}`}>{m.start && <time>{m.start}</time>}<button type="button" onClick={() => go(m.go)}><b><bdi>{m.title}</bdi></b><span>{!m.start ? hours(m) : m.assumed ? '' : t(`until ${m.end}`, `حتى ${m.end}`)}{m.place && (!m.start || !m.assumed) && t(', ', '، ')}{m.place && <bdi>{m.place}</bdi>}</span></button></li>)}</ul>
            {view.more > 0 && <button type="button" className="h-link g-start" onClick={() => go(PAGE)}>{t(`${view.more} more on the Meetings page`, `${view.more} غيرها في صفحة الاجتماعات`)}</button>}
            <p className="g-mlg"><span><i className="g-m1" />{t('You are invited', 'أنت مدعو')}</span>{scope === 'all' && <span><i />{t('Departments', 'الوحدات')}</span>}</p>
          </>}
        </section>}
        <section>
          {list.length > 0 && <><h3>{t('Next 7 days', 'الأيام السبعة القادمة')}</h3>
            <div className="g-mwk">{week.map(d => { const name = tl(weekdayOf(d.date)), all = d.mine + d.other; return <button type="button" key={d.date} aria-pressed={d.date === date} aria-label={t(`${name} ${number(d.date)}: ${all} ${all === 1 ? 'meeting' : 'meetings'}`, `${name} ${number(d.date)}، الاجتماعات: ${all}`)} onClick={() => setPicked(d.date)}>
              <em>{ar ? name.replace(/^ال/, '') : name.slice(0, 3)}</em><b>{number(d.date)}</b><span>{Array.from({ length: Math.min(5, all) }, (_, i) => <i key={i} className={i < d.mine ? 'g-m1' : ''} />)}</span></button>; })}</div></>}
          {after.length > 0 && <><h3>{t('After the meetings', 'بعد الاجتماعات')}</h3>
            <ul className="g-maf">{after.map(x => <li key={x.key}><b className={x.red ? 'h-red' : ''}>{x.n}</b><span>{x.text}</span><button type="button" className="h-link" aria-label={`${t('Open', 'افتح')}: ${x.n} ${x.text}`} onClick={() => go(PAGE)}>{t('Open', 'افتح')}</button></li>)}</ul></>}
        </section>
      </div>}
    </article>
  );
}
