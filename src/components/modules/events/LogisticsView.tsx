/*
 * Event logistics — transport, deliveries, setup/dismantling and access
 * scheduling per event. Status board + table persisted to `event_logistics`.
 */
'use client';
import React, { useMemo, useState } from 'react';
import {
  useEvents, EvBadge, RecordForm, Toolbar, Kpi, EmptyRow,
  thStyle, tdStyle, nextRef, uid, today, nowStr, EVENT_PRIORITIES,
} from './shared';
import type { LogisticsEntry } from './shared';

const TYPES = ['Delivery', 'Pickup', 'Transport', 'Setup', 'Dismantling', 'Catering', 'Accommodation', 'Access', 'Other'];
const STATUSES = ['Planned', 'Scheduled', 'In Transit', 'On Site', 'Completed', 'Cancelled'];

export default function LogisticsView() {
  const ctx = useEvents();
  const ds = ctx.datasets.logistics;
  const [search, setSearch] = useState('');
  const [eventFilter, setEventFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);

  const eventTitle = (id: string) => ctx.eventOptions.find(e => e.id === id)?.title || id;

  const rows = useMemo(() => ds.rows
    .filter(l => !eventFilter || l.eventId === eventFilter)
    .filter(l => !statusFilter || l.status === statusFilter)
    .filter(l => {
      if (!search) return true;
      const q = search.toLowerCase();
      return [l.description, l.logisticsNo, l.contactPerson, l.type].some(x => String(x || '').toLowerCase().includes(q));
    })
    .sort((a, b) => `${a.scheduledDate} ${a.scheduledTime}`.localeCompare(`${b.scheduledDate} ${b.scheduledTime}`)),
  [ds.rows, eventFilter, statusFilter, search]);

  const save = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editing || {};
    const eventId = String(data.eventId || '');
    const rec: LogisticsEntry = {
      ...(base as unknown as LogisticsEntry),
      ...(data as unknown as LogisticsEntry),
      id: isNew ? uid() : String(data.id),
      logisticsNo: String(base.logisticsNo || nextRef(ds.rows as unknown as Record<string, unknown>[], 'logisticsNo', 'LOG-')),
      eventId, eventTitle: eventTitle(eventId),
      status: String(base.status || 'Planned'),
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
      updatedDate: nowStr(),
    };
    if (isNew) ds.setRows(prev => [rec, ...prev]); else ds.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    ds.pushRow(rec);
    ctx.audit(isNew ? 'Logistics entry created' : 'Logistics entry updated', 'event_logistics', rec.id, rec.description);
    if (isNew) ctx.notify('Logistics', 'Logistics scheduled', `${rec.type}: ${rec.description} for ${rec.eventTitle}.`, rec.id, 'event_logistics');
    ctx.toast(isNew ? 'Logistics entry created.' : 'Logistics entry updated.');
    setEditing(null);
  };

  const advance = (l: LogisticsEntry, status: string) => {
    const patch = { status, updatedDate: nowStr() };
    ds.setRows(prev => prev.map(x => x.id === l.id ? { ...x, ...patch } : x));
    ds.pushRow({ ...l, ...patch });
    ctx.audit(`Logistics ${status.toLowerCase()}`, 'event_logistics', l.id, l.description);
    if (status === 'Completed') ctx.notify('Logistics', 'Logistics completed', `${l.description} completed for ${l.eventTitle}.`, l.id, 'event_logistics');
    ctx.toast(`Marked ${status.toLowerCase()}.`);
  };

  const remove = (l: LogisticsEntry) => {
    if (!ctx.isEventsAdmin) { ctx.toast('Only event administrators can delete logistics entries.'); return; }
    if (!window.confirm('Delete this logistics entry?')) return;
    ds.setRows(prev => prev.filter(x => x.id !== l.id));
    ctx.audit('Logistics entry deleted', 'event_logistics', l.id, l.description);
    ctx.toast('Entry deleted.');
  };

  const todayEntries = rows.filter(l => l.scheduledDate === today() && !['Completed', 'Cancelled'].includes(l.status));

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Logistics</div>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Deliveries, transport, site access and setup scheduling.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }}
            onClick={() => ctx.exportCsv('event-logistics', rows, l => ({
              Ref: l.logisticsNo, Event: l.eventTitle, Type: l.type, Description: l.description,
              Date: l.scheduledDate, Time: l.scheduledTime, Contact: l.contactPerson, Phone: l.contactPhone, Status: l.status,
            }))}>Export CSV</button>
          <button className="btn-primary" style={{ fontSize: 12, padding: '8px 16px' }} onClick={() => setEditing({ eventId: eventFilter || ctx.eventOptions[0]?.id || '', type: 'Delivery', status: 'Planned', scheduledDate: today() })}>+ New Entry</button>
        </div>
      </div>

      <div className="stat-grid-4" style={{ marginBottom: 12 }}>
        <Kpi label="Entries" value={ds.rows.length} />
        <Kpi label="Scheduled today" value={todayEntries.length} warn={todayEntries.length > 0} />
        {STATUSES.slice(0, 4).map(s => <Kpi key={s} label={s} value={ds.rows.filter(l => l.status === s).length} onClick={() => setStatusFilter(s)} />)}
      </div>

      <Toolbar>
        <select className="form-select" style={{ maxWidth: 280 }} value={eventFilter} onChange={e => setEventFilter(e.target.value)}>
          <option value="">All events</option>
          {ctx.eventOptions.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
        </select>
        <select className="form-select" style={{ maxWidth: 160 }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">All statuses</option>
          {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <input className="form-input" style={{ maxWidth: 210 }} placeholder="Search logistics…" value={search} onChange={e => setSearch(e.target.value)} />
      </Toolbar>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(190px,1fr))', gap: 8, marginBottom: 12 }}>
        {STATUSES.map(s => {
          const list = ds.rows.filter(l => l.status === s && (!eventFilter || l.eventId === eventFilter));
          return (
            <div key={s} className="card" style={{ padding: 8, minHeight: 80 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, fontWeight: 700, marginBottom: 5 }}>
                <span>{s}</span><span className="badge badge-gray">{list.length}</span>
              </div>
              {list.slice(0, 3).map(l => (
                <div key={l.id} style={{ fontSize: 9.5, padding: '3px 4px', marginBottom: 3, background: 'var(--card-2)', borderRadius: 4 }}>
                  <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.type}: {l.description}</div>
                  <div style={{ color: 'var(--text-sub)' }}>{l.scheduledDate} {l.scheduledTime}</div>
                </div>
              ))}
              {list.length === 0 && <div style={{ fontSize: 9, color: 'var(--text-muted)' }}>—</div>}
            </div>
          );
        })}
      </div>

      <div className="table-wrap">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={thStyle}>Ref</th><th style={thStyle}>Type</th><th style={thStyle}>Description</th>
              <th style={thStyle}>Event</th><th style={thStyle}>Scheduled</th><th style={thStyle}>Contact</th>
              <th style={thStyle}>Status</th><th style={thStyle}>Actions</th>
            </tr></thead>
            <tbody>
              {rows.length === 0 && <EmptyRow colSpan={8} msg="No logistics entries yet." />}
              {rows.map(l => (
                <tr key={l.id}>
                  <td style={tdStyle}><strong>{l.logisticsNo}</strong></td>
                  <td style={tdStyle}>{l.type}</td>
                  <td style={tdStyle}>{l.description}</td>
                  <td style={tdStyle}>{l.eventTitle || eventTitle(l.eventId)}</td>
                  <td style={tdStyle}>{l.scheduledDate || '—'} {l.scheduledTime || ''}</td>
                  <td style={tdStyle}>{l.contactPerson || '—'}<div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{l.contactPhone || ''}</div></td>
                  <td style={tdStyle}><EvBadge s={l.status} /></td>
                  <td style={tdStyle}>
                    <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                      {l.status !== 'Completed' && l.status !== 'Cancelled' && (
                        <select className="form-select" style={{ fontSize: 10, padding: '2px 4px', width: 'auto' }} value={l.status} onChange={e => advance(l, e.target.value)}>
                          {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                      )}
                      <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 10 }} onClick={() => setEditing(l as unknown as Record<string, unknown>)}>Edit</button>
                      {ctx.isEventsAdmin && <button className="btn-sm" style={{ background: 'var(--crit-bg)', color: 'var(--crit)', fontSize: 10 }} onClick={() => remove(l)}>Delete</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <RecordForm title={editing.id ? 'Edit logistics entry' : 'New logistics entry'} fields={[
          { key: 'eventId', label: 'Event', type: 'select', required: true, span: 2, optionPairs: ctx.eventOptions.map(e => ({ value: e.id, label: e.title })) },
          { key: 'type', label: 'Type', type: 'select', options: TYPES },
          { key: 'scheduledDate', label: 'Scheduled date', type: 'date' },
          { key: 'scheduledTime', label: 'Scheduled time', type: 'time' },
          { key: 'contactPerson', label: 'Contact person', type: 'text' },
          { key: 'contactPhone', label: 'Contact phone', type: 'text' },
          { key: 'description', label: 'Description', type: 'textarea', required: true },
          { key: 'notes', label: 'Notes', type: 'textarea' },
        ]} initial={editing} onSubmit={save} onClose={() => setEditing(null)} submitLabel={editing.id ? 'Save entry' : 'Create entry'} width={640} />
      )}
    </div>
  );
}
