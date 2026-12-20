'use client';

import { useMemo, useState, type CSSProperties } from 'react';
import { downloadReportTable } from '@/lib/report-export';
import { refreshData } from '@/lib/data-refresh';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import Icon from '@/components/proto-v2/icons';
import type { AdminMeeting, AdvancedLetter } from '@/types';

/*
 * Administration · Admin Calendar in the approved prototype layout
 * (design-mockups/prototype-v2/15-Administration--calendar-new.html).
 * The month grid and the "Coming up" list are built from the real meetings
 * and the reply due dates of the real incoming letters. No new store.
 */

interface Item {
  id: string;
  title: string;
  date: string;
  time: string;
  owner: string;
  type: 'Meeting' | 'Reply due' | string;
  tone: 'in' | 'at' | 'nu';
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const iso = (d: Date) => d.toISOString().slice(0, 10);

export default function AdminCalendarV2({
  meetings, letters, onNewMeeting, onOpenMeeting,
}: {
  meetings: AdminMeeting[];
  letters: AdvancedLetter[];
  onNewMeeting: () => void;
  onOpenMeeting: (id: string) => void;
}) {
  const today = new Date();
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));

  const stored = useMemo<Item[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem('admin_calendar');
      const saved: { id: string; date: string; title: string; type: string; description?: string }[] = raw ? JSON.parse(raw) : [];
      return saved
        .filter(e => e && e.date && !/^(?:ADM-MTG-|M-)/.test(e.id))
        .map(e => ({ id: `s:${e.id}`, title: e.title, date: e.date, time: '—', owner: e.description || 'Added by hand', type: (e.type || 'Event') as Item['type'], tone: 'nu' as const }));
    } catch { return []; }
  }, []);

  const items = useMemo<Item[]>(() => {
    const list: Item[] = [...stored];
    for (const m of meetings) {
      if (!m.date || m.status === 'Cancelled') continue;
      list.push({
        id: `m:${m.id}`,
        title: m.title,
        date: m.date,
        time: m.time ? m.time.slice(0, 5) : '—',
        owner: m.organizer || '—',
        type: 'Meeting',
        tone: 'in',
      });
    }
    for (const l of letters) {
      if (l.direction !== 'Incoming' || !l.dueDate) continue;
      if (['Sent', 'Completed', 'Archived'].includes(l.status)) continue;
      list.push({
        id: `l:${l.id}`,
        title: `Reply due · ${l.subject}`,
        date: l.dueDate,
        time: '—',
        owner: l.assignTo || '—',
        type: 'Reply due',
        tone: 'at',
      });
    }
    return list.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  }, [letters, meetings, stored]);

  const monthKey = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
  const monthItems = items.filter(i => i.date.startsWith(monthKey));
  const firstDay = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
  const cells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

  const todayIso = iso(today);
  const comingUp = items.filter(i => i.date >= todayIso).slice(0, 10);
  const replyDue = items.filter(i => i.type === 'Reply due' && i.date >= todayIso);
  const next7 = items.filter(i => i.date >= todayIso && i.date <= iso(new Date(Date.now() + 7 * 86_400_000)));

  const kpis = [
    { label: 'Today', value: String(items.filter(i => i.date === todayIso).length), note: 'Meetings and deadlines', tone: 'ok', icon: 'cal' as const },
    { label: 'This week', value: String(next7.length), note: 'Next 7 days', tone: 'ok', icon: 'list' as const },
    { label: 'Replies due', value: String(replyDue.length), note: 'Open incoming letters', tone: 'at', icon: 'mail' as const },
    { label: 'Decisions due', value: String(items.filter(i => i.date === todayIso && i.type !== 'Reply due').length), note: 'Today', tone: 'at', icon: 'check' as const },
    { label: 'Expiring', value: String(next7.length), note: 'Next 7 days', tone: next7.length ? 'at' : 'ok', icon: 'clock' as const },
    { label: 'In Outlook', value: String(monthItems.length), note: MONTHS[cursor.getMonth()], tone: 'in', icon: 'cal' as const },
  ];

  const [busy, setBusy] = useState(false);
  /** The month on screen as a report: every meeting, reply deadline and decision date in it. */
  const exportMonth = (format: 'xlsx' | 'pdf') => {
    const list = items.filter(i => i.date.startsWith(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`)).sort((a, b) => a.date.localeCompare(b.date));
    return downloadReportTable({
      title: `Admin calendar — ${MONTHS[cursor.getMonth()]} ${cursor.getFullYear()}`,
      subtitle: 'Administration · meetings, reply deadlines and decision dates',
      headers: ['Date', 'Time', 'Type', 'Title', 'Owner'],
      rows: list.map(i => [i.date, i.time, i.type, i.title, i.owner]),
      meta: [{ label: 'Month', value: `${MONTHS[cursor.getMonth()]} ${cursor.getFullYear()}` }, { label: 'Items', value: String(list.length) }],
      orientation: 'portrait',
    }, format, 'Administration');
  };

  const move = (delta: number) => setCursor(c => new Date(c.getFullYear(), c.getMonth() + delta, 1));

  return (
    <ProtoV2 label="Admin calendar">
      <section className="head">
        <div className="ht">
          <span className="hic"><Icon name="cal" size={26} sw={1.7} /></span>
          <div>
            <h1>Admin Calendar</h1>
            <p>Administration · meetings, reply deadlines and decision dates together, so nothing is missed</p>
          </div>
        </div>
        <div className="hf">
          <label className="sel"><small>Month shown</small><span><Icon name="cal" />{MONTHS[cursor.getMonth()]}</span></label>
          <label className="sel"><small>Year</small><span><Icon name="layers" />{cursor.getFullYear()}</span></label>
          <button className="btn btn-secondary" onClick={() => setCursor(new Date(today.getFullYear(), today.getMonth(), 1))}><Icon name="cal" />Today</button>
          <button className="btn btn-secondary" disabled={busy} onClick={async () => { setBusy(true); try { await refreshData(); } finally { setBusy(false); } }}><Icon name="refresh" />{busy ? 'Refreshing…' : 'Refresh'}</button>
          <div className="btn-group">
            <button className="btn btn-excel" onClick={() => void exportMonth('xlsx')}><Icon name="file" size={18} />Excel</button>
            <button className="btn btn-pdf" onClick={() => void exportMonth('pdf')}><Icon name="file" size={18} />PDF</button>
          </div>
        </div>
      </section>

      <div className="crumb2">
        <Icon name="home" size={14} />
        <a href="/administration">Administration</a>
        <Icon name="right" size={13} />
        <b>Admin Calendar</b>
      </div>

      <section className="row k6row" style={{ '--n': kpis.length } as CSSProperties} aria-label="Key indicators">
        {kpis.map(k => (
          <div key={k.label} className="pn k6">
            <div className="k6t">
              <span className={`li ${k.tone}`}><Icon name={k.icon} /></span>
              <i className={`k6d ${k.tone}`} />
            </div>
            <div className="k6l">{k.label}</div>
            <div className="k6v">{k.value}</div>
            <div className="yoy">{k.note}</div>
          </div>
        ))}
      </section>

      <p className="rnote in"><Icon name="info" /><span>Reply dates come from the incoming letters and meeting dates from the meetings. Nothing is typed twice.</span></p>

      <article className="pn tp">
        <header className="ph">
          <span className="pic"><Icon name="cal" size={19} /></span>
          <div><h3>{MONTHS[cursor.getMonth()]} {cursor.getFullYear()}</h3><p>Click an item to open it</p></div>
        </header>
        <div className="calw">
          <div className="calm">
            <div className="calh">
              <button className="btn btn-secondary btn-xs" aria-label="Previous month" onClick={() => move(-1)}><Icon name="left" size={15} /></button>
              <b>{MONTHS[cursor.getMonth()]} {cursor.getFullYear()}</b>
              <button className="btn btn-secondary btn-xs" aria-label="Next month" onClick={() => move(1)}><Icon name="right" size={15} /></button>
              <span className="sp" />
              <span className="seg2"><span className="on">Month</span></span>
            </div>
            <div className="cg">
              {WEEK.map(day => <div key={day} className="cdh">{day}</div>)}
              {Array.from({ length: cells }, (_, i) => {
                const dayNum = i - startOffset + 1;
                const inMonth = dayNum >= 1 && dayNum <= daysInMonth;
                const date = inMonth ? `${monthKey}-${String(dayNum).padStart(2, '0')}` : '';
                const dayItems = inMonth ? items.filter(x => x.date === date) : [];
                return (
                  <div key={i} className={`cday${inMonth ? '' : ' mute'}${date === todayIso ? ' today' : ''}`}>
                    {inMonth ? <span>{dayNum}</span> : null}
                    {dayItems.slice(0, 3).map(x => (
                      <button key={x.id} type="button" className={`ce ${x.tone}`} title={`${x.title} · ${x.time}`} onClick={() => { if (x.id.startsWith('m:')) onOpenMeeting(x.id.slice(2)); }}>
                        {x.title}
                      </button>
                    ))}
                    {dayItems.length > 3 ? <small className="muted">+{dayItems.length - 3} more</small> : null}
                  </div>
                );
              })}
            </div>
          </div>
          <aside className="calu">
            <h4>Coming up</h4>
            <ul className="dlx">
              {comingUp.length === 0 ? <li><div className="tx"><b>Nothing planned</b><small>Meetings and reply dates appear here</small></div></li> : comingUp.map(x => (
                <li key={x.id} tabIndex={0} onClick={() => { if (x.id.startsWith('m:')) onOpenMeeting(x.id.slice(2)); }}>
                  <span className="dd"><small>{MONTHS[Number(x.date.slice(5, 7)) - 1]?.slice(0, 3).toUpperCase()}</small><b>{Number(x.date.slice(8, 10))}</b></span>
                  <div className="tx"><b>{x.title}</b><small>{x.type}</small></div>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      </article>
    </ProtoV2>
  );
}
