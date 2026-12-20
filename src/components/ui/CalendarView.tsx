'use client';
import { financeReport, useFinanceReport, ReportDownloads } from '@/components/reports/FinanceReportDownloads';
import { DataTable } from '@/components/ui/DataTable';
import { useState, useEffect, type SetStateAction } from 'react';

export interface CalEvent {
  id: string;
  date: string;
  title: string;
  type: string;
  description?: string;
}

export interface CalEventType {
  type: string;
  color: string;
  icon?: string;
}

interface CalendarViewProps {
  agendaTable?: boolean;
  events?: CalEvent[];
  onEventsChange?: (events: CalEvent[]) => void | Promise<void>;
  moduleName: string;
  eventTypes: CalEventType[];
  lsKey: string;
  initialEvents?: CalEvent[];
  onDateClick?: (date: string) => void;
  ignoreStoredEvent?: (event: CalEvent) => boolean;
  extraEvents?: { title: string; date: string; type: string; description?: string; }[];
}

const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];

const uid = () => Math.random().toString(36).slice(2,8).toUpperCase();

export default function CalendarView({ moduleName, eventTypes, lsKey, agendaTable = false, initialEvents = [], onDateClick, extraEvents = [], ignoreStoredEvent, events: controlledEvents, onEventsChange }: CalendarViewProps) {
  const [localEvents, setLocalEvents] = useState<CalEvent[]>(() => {
    if (typeof window === 'undefined') return initialEvents;
    try { const s = localStorage.getItem(lsKey); const saved = s ? JSON.parse(s) as CalEvent[] : initialEvents; return ignoreStoredEvent ? saved.filter(event => !ignoreStoredEvent(event)) : saved; } catch { return initialEvents; }
  });
  const events=controlledEvents ?? localEvents;
  const [savingEvent, setSavingEvent] = useState(false);
  const [eventError, setEventError] = useState('');
  const setEvents = async (action: SetStateAction<CalEvent[]>) => {
    const next = typeof action === 'function' ? action(events) : action;
    setEventError('');
    setSavingEvent(true);
    try {
      if (onEventsChange) await onEventsChange(next);
      else setLocalEvents(next);
      return true;
    } catch (cause) {
      setEventError(cause instanceof Error ? cause.message : 'Could not save the event.');
      return false;
    } finally { setSavingEvent(false); }
  };
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: '', date: new Date().toISOString().slice(0, 10), type: eventTypes[0]?.type || '', description: '' });

  useEffect(() => { if(controlledEvents)return; try { localStorage.setItem(lsKey, JSON.stringify(events)); } catch {} }, [events, lsKey, controlledEvents]);

  const today = () => new Date().toISOString().slice(0, 10);

  const getType = (t: string) => eventTypes.find(et => et.type === t) || { type: t, color: '#888', icon: '📅' };

  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const firstDay = new Date(calYear, calMonth, 1).getDay();
  const eventMap = new Map<string, CalEvent[]>();
  events.forEach(e => {
    if (!eventMap.has(e.date)) eventMap.set(e.date, []);
    eventMap.get(e.date)!.push(e);
  });
  extraEvents.forEach((e, i) => {
    if (!eventMap.has(e.date)) eventMap.set(e.date, []);
    eventMap.get(e.date)!.push({ ...e, id: `extra-${i}` });
  });
  const todayStr = today();
  const currentEvents = (selectedDate ? events.filter(e => e.date === selectedDate) : events.filter(e => e.date.startsWith(`${calYear}-${String(calMonth + 1).padStart(2, '0')}`)))
    .concat(extraEvents.map((e, i) => ({ ...e, id: `extra-${i}` })).filter(e => selectedDate ? e.date === selectedDate : e.date.startsWith(`${calYear}-${String(calMonth + 1).padStart(2, '0')}`)));

  useFinanceReport(() => financeReport(moduleName + ' Calendar', currentEvents, [
    ['Date', 'date'], ['Event', 'title'], ['Type', 'type'], ['Description', 'description'],
  ]));

  return (
    <>
      {eventError && !showForm && <p role="alert">{eventError}</p>}
      <div className="page-action-bar">
        <div className="section-label page-action-title">{moduleName} Calendar</div>
        <div className="page-action-group">
          <button className="btn-sm btn-ghost" onClick={() => { setSelectedDate(null); if (calMonth === 0) { setCalMonth(11); setCalYear(y => y - 1); } else setCalMonth(m => m - 1); }} aria-label="Previous month"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>
          <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-main)', minWidth: 150, textAlign: 'center', display: 'inline-block' }}>{monthNames[calMonth]} {calYear}</span>
          <button className="btn-sm btn-ghost" onClick={() => { setSelectedDate(null); if (calMonth === 11) { setCalMonth(0); setCalYear(y => y + 1); } else setCalMonth(m => m + 1); }} aria-label="Next month"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>
          <button className="btn-sm btn-outline" onClick={() => { const d = new Date(); setCalMonth(d.getMonth()); setCalYear(d.getFullYear()); setSelectedDate(null); }}>Today</button>
          <button className="btn-primary btn-sm" onClick={() => { setForm({ title: '', date: todayStr, type: eventTypes[0]?.type || '', description: '' }); setShowForm(true); }}>+ Add Event</button>
          <ReportDownloads />
        </div>
      </div>

      <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
        <div style={{ flex: '0 0 320px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2, marginBottom: 4 }}>
            {['Su','Mo','Tu','We','Th','Fr','Sa'].map(d => (
              <div key={d} style={{ textAlign: 'center', fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', padding: '4px 0', textTransform: 'uppercase' }}>{d}</div>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 1 }}>
            {Array.from({ length: firstDay }).map((_, i) => <div key={`e${i}`} />)}
            {Array.from({ length: daysInMonth }).map((_, i) => {
              const day = i + 1;
              const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
              const isToday = dateStr === todayStr;
              const isSel = dateStr === selectedDate;
              const dayEvents = eventMap.get(dateStr) || [];
              return (
                <div key={day} onClick={() => { const d = isSel ? null : dateStr; setSelectedDate(d); if (d && onDateClick) onDateClick(d); }} style={{
                  textAlign: 'center', padding: '5px 0', cursor: 'pointer', borderRadius: 6,
                  fontSize: 12, fontWeight: isToday ? 800 : 500,
                  background: isSel ? '#005172' : isToday ? '#F1EDD8' : 'transparent',
                  color: isSel ? '#fff' : 'var(--text-main)',
                  transition: 'all .1s',
                }}>
                  <div>{day}</div>
                  {dayEvents.length > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'center', gap: 1, marginTop: 1 }}>
                      {dayEvents.slice(0, 3).map(e => {
                        const t = getType(e.type);
                        return <div key={e.id} style={{ width: 5, height: 5, borderRadius: '50%', background: t.color, display: 'inline-block' }} />;
                      })}
                      {dayEvents.length > 3 && <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>+</span>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
            {eventTypes.map(et => (
              <div key={et.type} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--text-sub)' }}>
                <div style={{ width: 8, height: 8, borderRadius: '50%', background: et.color }} />
                <span>{et.icon && <>{et.icon} </>}{et.type}</span>
              </div>
            ))}
          </div>
        </div>

        {agendaTable ? <div style={{ flex: '1 1 420px', minWidth: 0 }}>
          <DataTable
            title={selectedDate ? 'Agenda · ' + selectedDate : 'Monthly Agenda'}
            rows={currentEvents}
            columns={[
              { key: 'date', label: 'Date' },
              { key: 'title', label: 'Event' },
              { key: 'type', label: 'Type' },
              { key: 'description', label: 'Description' },
              { key: 'actions', label: 'Actions', sortable: false, render: (_, row) => !row.id.startsWith('extra-') && (
                <button className="btn-sm" onClick={() => { if (confirm('Delete this event?')) void setEvents(items => items.filter(item => item.id !== row.id)); }}>Delete</button>
              ) },
            ]}
            initialSort={{ key: 'date', dir: 'asc' }}
            emptyMessage={selectedDate ? 'No events on this date.' : 'No events this month.'}
            defaultDense
            exportSection="Services Portal"
          />
        </div> : <div style={{ flex: 1, minWidth: 280 }}>
          <div className="card" style={{ maxHeight: 500, overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'sticky', top: 0, background: 'var(--card)', zIndex: 1, paddingBottom: 8 }}>
              <div className="card-title" style={{ margin: 0 }}>
                {selectedDate ? selectedDate : `${monthNames[calMonth]} ${calYear}`}
                <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--text-sub)', marginLeft: 6 }}>({currentEvents.length})</span>
              </div>
            </div>
            {currentEvents.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 24, fontSize: 12, color: 'var(--muted)' }}>
                {selectedDate ? 'No events on this date' : 'No events this month'}
              </div>
            ) : currentEvents.map(e => {
              const t = getType(e.type);
              return (
                <div key={e.id} style={{
                  padding: 10, borderRadius: 10, marginBottom: 8,
                  background: 'var(--row-hover)', border: '1px solid var(--border)',
                  borderLeft: `3px solid ${t.color}`,
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
                    <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-main)' }}>{e.title}</span>
                    <span style={{ fontSize: 12, color: 'var(--text-sub)', whiteSpace: 'nowrap' }}>{e.date}</span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-sub)', display: 'flex', alignItems: 'center', gap: 4 }}>
                    {t.icon && <span>{t.icon}</span>}
                    <span>{e.type}</span>
                  </div>
                  {e.description && <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 4 }}>{e.description}</div>}
                  <div style={{ marginTop: 6, display: 'flex', gap: 4 }}>
                    {!e.id.startsWith('extra-') && <button className="btn-sm" style={{ background: 'var(--fac-danger)', color: '#fff', fontSize: 12, padding: '2px 8px' }} onClick={() => { if (confirm('Delete this event?')) void setEvents(prev => prev.filter(x => x.id !== e.id)); }}>🗑 Delete</button>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>}
      </div>

      {showForm && (
        <div className="modal-overlay" onClick={() => setShowForm(false)}>
          <div className={moduleName === 'Finance' ? 'modal finance-entry-form' : 'modal'} onClick={e => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 14 }}>📅 New Event</div>
            <input className="form-input" style={{ width: '100%', marginBottom: 8 }} value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} placeholder="Event Title" />
            <div className="form-row" style={{ marginBottom: 8 }}>
              <input className="form-input" type="date" value={form.date} onChange={e => setForm(p => ({ ...p, date: e.target.value }))} />
              <select className="form-select" value={form.type} onChange={e => setForm(p => ({ ...p, type: e.target.value }))}>
                {eventTypes.map(et => <option key={et.type} value={et.type}>{et.icon ? `${et.icon} ${et.type}` : et.type}</option>)}
              </select>
            </div>
            <textarea className="form-input" style={{ width: '100%', marginBottom: 12, minHeight: 60 }} value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} placeholder="Description (optional)" />
            <div className="form-actions">
              <button className="btn-cancel" onClick={() => setShowForm(false)}>Cancel</button>
              {eventError && <p role="alert">{eventError}</p>}
              <button className="btn-submit" disabled={savingEvent} onClick={async () => { if (!form.title.trim()) return; if (await setEvents(prev => [{ id: uid(), ...form }, ...prev])) setShowForm(false); }}>Add Event</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
