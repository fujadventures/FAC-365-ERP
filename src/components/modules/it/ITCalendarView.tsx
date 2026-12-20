/*
 * IT operational calendar. Manual team events persist through the shared
 * CalendarView (localStorage key `it_calendar`, as before — existing entries
 * preserved), and record-linked deadlines from the IT tables are overlaid as
 * extraEvents with their source reference in the description.
 */
'use client';
import CalendarView, { CalEventType } from '@/components/ui/CalendarView';
import { navigateTo } from '@/lib/erp-routes';
import { useIt } from './shared';
import type { ITLicence, ITEvent, ITChangeRequest } from './shared';

const EVENT_TYPES: CalEventType[] = [
  { type: 'Maintenance', color: '#A85622', icon: '' },
  { type: 'Change Window', color: '#0A3E56', icon: '' },
  { type: 'Ticket Due', color: '#C4332A', icon: '' },
  { type: 'Licence Renewal', color: '#A85622', icon: '' },
  { type: 'Backup', color: '#005172', icon: '' },
  { type: 'Release', color: '#126B93', icon: '' },
  { type: 'Deadline', color: '#282313', icon: '' },
  { type: 'Meeting', color: '#282313', icon: '' },
  { type: 'Security Review', color: '#A32A22', icon: '' },
  { type: 'Training', color: '#2779A2', icon: '' },
];

export default function ITCalendarView(): React.ReactElement {
  const it = useIt();
  const tickets = it.datasets.tickets.rows;
  const licences = it.datasets.licences.rows as ITLicence[];
  const changes = it.datasets.changes.rows as ITChangeRequest[];
  const events = it.datasets.events.rows as ITEvent[];

  /* Record-linked entries — each carries its source record reference. */
  const extra: { title: string; date: string; type: string; description?: string; href?: string }[] = [
    ...tickets
      .filter(t => t.dueDate && !['Resolved', 'Closed', 'Cancelled'].includes(t.status))
      .map(t => ({ title: `${t.id} due (${t.priority})`, date: (t.dueDate || '').slice(0, 10), type: 'Ticket Due', href: '/it/tickets?record=' + encodeURIComponent(t.id), description: `${t.title} — ticket ${t.id}` })),
    ...licences
      .filter(l => l.renewalDate)
      .map(l => ({ title: `${l.name} renewal`, date: (l.renewalDate || '').slice(0, 10), type: 'Licence Renewal', description: `${l.qtyPurchased} seats · contract ${l.contractRef || '—'} · licence record` })),
    ...changes
      .filter(c => c.plannedStart && ['Scheduled', 'Implementation', 'Validation'].includes(c.status))
      .map(c => ({ title: `${c.changeNo} window`, date: (c.plannedStart || '').slice(0, 10), type: 'Change Window', href: '/it/changes?record=' + encodeURIComponent(c.id), description: `${c.title} · ${c.plannedStart} → ${c.plannedEnd} · change ${c.changeNo}` })),
    ...events
      .filter(e => e.date)
      .map(e => ({ title: e.title, date: (e.date || '').slice(0, 10), type: e.type || 'Deadline', description: e.description || `record ${e.sourceRef || e.id}` })),
  ];

  const upcoming = extra
    .filter(e => e.date && e.date >= new Date().toISOString().slice(0, 10))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 10);

  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 14, alignItems: 'start' }}>
        <div>
          <CalendarView
            moduleName="IT"
            lsKey="it_calendar"
            eventTypes={EVENT_TYPES}
            extraEvents={extra}
          />
        </div>
        <div>
          <div className="card" style={{ padding: 12, marginBottom: 12 }}>
            <strong style={{ fontSize: 12 }}>Record-Linked Agenda (next 10)</strong>
            <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {upcoming.length === 0 && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No upcoming record deadlines.</div>}
              {upcoming.map((e, i) => (
                <div key={`${e.title}-${i}`} style={{ borderBottom: '1px solid var(--border)', paddingBottom: 6, cursor: 'pointer' }}
                  onClick={() => {
                    if (e.href) navigateTo(e.href);
                    else if (e.type === 'Licence Renewal') it.goto('assets');
                    else it.goto('calendar');
                  }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                    <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 190 }}>{e.title}</strong>
                    <span style={{ fontSize: 12, color: 'var(--text-sub)', flexShrink: 0 }}>{e.date}</span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{e.description}</div>
                </div>
              ))}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 8 }}>
              Entries link to their underlying ticket / change / licence records and update automatically when those records change.
            </div>
          </div>
          <div className="card" style={{ padding: 12 }}>
            <strong style={{ fontSize: 12 }}>Event Legend</strong>
            <div style={{ marginTop: 6, fontSize: 12, color: 'var(--text-sub)', display: 'flex', flexDirection: 'column', gap: 3 }}>
              {EVENT_TYPES.map(t => (
                <div key={t.type} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, background: t.color, display: 'inline-block' }} />
                  {t.type}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 8 }}>
        Add manual team activities through the calendar above (persisted per team). Record deadlines shown in the agenda cannot be edited here — open the linked record instead.
      </div>
    </div>
  );
}
