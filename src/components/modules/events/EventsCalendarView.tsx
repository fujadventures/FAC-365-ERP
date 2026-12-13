/*
 * Event calendar — month grid built from persisted events (no localStorage).
 * Multi-day events span their start/end dates; clicking a day lists its
 * events with status and quick navigation.
 */
'use client';
import React, { useMemo, useState } from 'react';
import { useEvents, Panel, EvBadge, Toolbar, formatMoney, daysUntil, eventStatusColor } from './shared';
import type { EventRecord } from './shared';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function ymd(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export default function EventsCalendarView() {
  const ctx = useEvents();
  const ev = ctx.datasets.events;
  const todayStr = new Date().toISOString().slice(0, 10);

  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const [selected, setSelected] = useState(todayStr);
  const [type, setType] = useState('');
  const [showCancelled, setShowCancelled] = useState(false);

  const events = useMemo(() => ev.rows.filter(e => !e.softDeleted
    && (showCancelled || e.status !== 'Cancelled')
    && (!type || e.type === type)), [ev.rows, type, showCancelled]);

  const onDay = (day: string): EventRecord[] => events.filter(e => {
    const start = e.startDate || '';
    const end = e.endDate || start;
    if (!start) return false;
    return day >= start && day <= end;
  });

  const cells = useMemo(() => {
    const first = new Date(cursor.y, cursor.m, 1);
    const startPad = first.getDay();
    const daysInMonth = new Date(cursor.y, cursor.m + 1, 0).getDate();
    const out: { day: string; inMonth: boolean; n: number }[] = [];
    for (let i = 0; i < startPad; i++) {
      const d = new Date(cursor.y, cursor.m, i - startPad + 1);
      out.push({ day: d.toISOString().slice(0, 10), inMonth: false, n: 0 });
    }
    for (let d = 1; d <= daysInMonth; d++) out.push({ day: ymd(cursor.y, cursor.m, d), inMonth: true, n: 0 });
    while (out.length % 7 !== 0) {
      const last = new Date(out[out.length - 1].day);
      last.setDate(last.getDate() + 1);
      out.push({ day: last.toISOString().slice(0, 10), inMonth: false, n: 0 });
    }
    return out.map(c => ({ ...c, n: onDay(c.day).length }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursor, events]);

  const move = (delta: number) => {
    setCursor(c => {
      const d = new Date(c.y, c.m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  };

  const selectedEvents = onDay(selected);
  const monthEvents = events.filter(e => {
    const start = e.startDate || '';
    const end = e.endDate || start;
    const from = ymd(cursor.y, cursor.m, 1);
    const to = ymd(cursor.y, cursor.m, new Date(cursor.y, cursor.m + 1, 0).getDate());
    return start && end && start <= to && end >= from;
  });
  const monthValue = monthEvents.reduce((s, e) => s + (Number(e.budget) || 0), 0);
  const types = Array.from(new Set(ev.rows.filter(e => !e.softDeleted).map(e => e.type).filter(Boolean))).sort();

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Event Calendar</div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{monthEvents.length} event(s) in {MONTHS[cursor.m]} {cursor.y} · {formatMoney(monthValue)} planned</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)' }} onClick={() => move(-1)}>◀</button>
          <button className="btn-sm" style={{ background: 'var(--input-bg)' }} onClick={() => { const d = new Date(); setCursor({ y: d.getFullYear(), m: d.getMonth() }); setSelected(todayStr); }}>Today</button>
          <button className="btn-sm" style={{ background: 'var(--input-bg)' }} onClick={() => move(1)}>▶</button>
          {ctx.isEventsAdmin && <button className="btn-primary" style={{ fontSize: 12, padding: '8px 16px' }} onClick={() => ctx.goto('all')}>+ New Event</button>}
        </div>
      </div>

      <Toolbar>
        <strong style={{ fontSize: 14 }}>{MONTHS[cursor.m]} {cursor.y}</strong>
        <select className="form-select" style={{ maxWidth: 170 }} value={type} onChange={e => setType(e.target.value)}>
          <option value="">All event types</option>
          {types.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        <label style={{ fontSize: 12, display: 'flex', gap: 5, alignItems: 'center' }}>
          <input type="checkbox" checked={showCancelled} onChange={e => setShowCancelled(e.target.checked)} /> Show cancelled
        </label>
      </Toolbar>

      <div className="split-panel" style={{ ['--rail']: '300px' } as React.CSSProperties}>
        <div className="card" style={{ padding: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 4, marginBottom: 4 }}>
            {DOW.map(d => <div key={d} style={{ textAlign: 'center', fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', padding: 3 }}>{d}</div>)}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 4 }}>
            {cells.map(c => {
              const isToday = c.day === todayStr;
              const isSel = c.day === selected;
              const dayEvents = onDay(c.day);
              return (
                <button key={c.day} onClick={() => setSelected(c.day)} style={{
                  minHeight: 66, textAlign: 'left', padding: 5, borderRadius: 10, cursor: 'pointer',
                  border: isSel ? '2px solid var(--ocean-blue)' : '1px solid var(--border)',
                  background: isToday ? 'var(--accent-lt)' : c.inMonth ? 'var(--card)' : 'var(--card-2)',
                  opacity: c.inMonth ? 1 : 0.55, fontFamily: 'inherit',
                }}>
                  <div style={{ fontSize: 12, fontWeight: isToday ? 800 : 600, color: isToday ? 'var(--desert-sunset)' : 'var(--text-main)' }}>{Number(c.day.slice(8))}</div>
                  {dayEvents.slice(0, 2).map(e => (
                    <div key={e.id} style={{ fontSize: 12, marginTop: 2, padding: '1px 3px', borderRadius: 3, background: eventStatusColor(e.status), color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.title}</div>
                  ))}
                  {dayEvents.length > 2 && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>+{dayEvents.length - 2} more</div>}
                </button>
              );
            })}
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 8, fontSize: 12 }}>
            {['Planning', 'Registration Open', 'In Progress', 'Completed', 'Cancelled'].map(s => (
              <span key={s} style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: eventStatusColor(s) }} />{s}
              </span>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Panel title={`${new Date(selected + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}`} action={`${selectedEvents.length} event(s)`}>
            {selectedEvents.length === 0 ? <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No events on this day.</div> : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {selectedEvents.map(e => (
                  <div key={e.id} style={{ borderBottom: '1px solid var(--border)', paddingBottom: 5, cursor: 'pointer' }} onClick={() => ctx.openEvent ? ctx.openEvent(e.id) : ctx.goto('all')}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
                      <strong style={{ fontSize: 12 }}>{e.title}</strong>
                      <EvBadge s={e.status} />
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{e.eventNo} · {e.venue || 'Venue TBC'}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{e.startTime || '—'}–{e.endTime || '—'} · {e.eventManager || 'Unassigned'}</div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
          <Panel title="Next 10 events" action={`${events.filter(e => { const d = daysUntil(e.startDate); return d !== null && d >= 0; }).length} upcoming`}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {events
                .filter(e => { const d = daysUntil(e.startDate); return d !== null && d >= 0; })
                .sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)))
                .slice(0, 10)
                .map(e => (
                  <div key={e.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 5, fontSize: 12, cursor: 'pointer' }} onClick={() => { setSelected(e.startDate); setCursor({ y: Number(e.startDate.slice(0, 4)), m: Number(e.startDate.slice(5, 7)) - 1 }); }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.startDate} · {e.title}</span>
                    <span style={{ color: 'var(--text-sub)' }}>{daysUntil(e.startDate)}d</span>
                  </div>
                ))}
              {events.filter(e => { const d = daysUntil(e.startDate); return d !== null && d >= 0; }).length === 0 && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No upcoming events.</div>}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
