/*
 * Event planning — milestones, readiness tracking, agenda and operational
 * schedule for a selected event. Milestones persist to `event_milestones`.
 */
'use client';
import React, { useEffect, useMemo, useState } from 'react';
import {
  useEvents, EvBadge, RecordForm, Modal, Toolbar, Kpi, EmptyRow, Panel,
  thStyle, tdStyle, uid, today, nowStr, daysUntil, sum,
} from './shared';
import type { EventMilestone } from './shared';

const MS_STATUSES = ['Pending', 'In Progress', 'Completed', 'Blocked', 'Cancelled'];
const DEFAULT_MS: { title: string; offset: number }[] = [
  { title: 'Proposal approved', offset: -45 },
  { title: 'Venue confirmed', offset: -35 },
  { title: 'Vendors contracted', offset: -25 },
  { title: 'Permits & insurance approved', offset: -18 },
  { title: 'Registration closed', offset: -7 },
  { title: 'Run sheet finalised', offset: -3 },
  { title: 'Event execution', offset: 0 },
  { title: 'Post-event report', offset: 7 },
];

const offsetDate = (base: string, days: number): string => {
  const d = base ? new Date(base) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

export default function PlanningView() {
  const ctx = useEvents();
  const ev = ctx.datasets.events;
  const ms = ctx.datasets.milestones;
  const tasks = ctx.datasets.tasks;

  const [eventId, setEventId] = useState('');
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [agenda, setAgenda] = useState('');
  const [schedule, setSchedule] = useState('');

  const selected = ev.rows.find(e => e.id === eventId) || null;

  useEffect(() => {
    if (!eventId && ctx.eventOptions.length > 0) setEventId(ctx.eventOptions[0].id);
  }, [ctx.eventOptions, eventId]);

  useEffect(() => {
    setAgenda(selected?.agenda || '');
    setSchedule(selected?.operationalSchedule || '');
  }, [selected?.id, selected?.agenda, selected?.operationalSchedule]);

  const rows = useMemo(() => ms.rows
    .filter(m => m.eventId === eventId)
    .sort((a, b) => String(a.dueDate || '').localeCompare(String(b.dueDate || ''))),
  [ms.rows, eventId]);

  const done = rows.filter(m => m.status === 'Completed').length;
  const overdue = rows.filter(m => m.status !== 'Completed' && m.dueDate && m.dueDate < today()).length;
  const readiness = rows.length > 0 ? Math.round((done / rows.length) * 100) : 0;

  const save = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editing || {};
    const row: EventMilestone = {
      id: isNew ? `MS-${uid()}` : String(data.id),
      eventId,
      title: String(data.title || ''),
      dueDate: String(data.dueDate || ''),
      status: String(data.status || 'Pending'),
      owner: String(data.owner || ''),
      notes: String(data.notes || ''),
    };
    if (isNew) ms.setRows(prev => [...prev, row]);
    else ms.setRows(prev => prev.map(x => x.id === row.id ? row : x));
    ms.pushRow(row);
    ctx.audit(isNew ? 'Milestone added' : 'Milestone updated', 'event_milestones', row.id, `${selected?.title || ''} · ${row.title}`);
    ctx.toast(isNew ? 'Milestone added.' : 'Milestone updated.');
    setEditing(null);
  };

  const advance = (m: EventMilestone, status: string) => {
    const row = { ...m, status };
    ms.setRows(prev => prev.map(x => x.id === m.id ? row : x));
    ms.pushRow(row);
    ctx.audit(`Milestone ${status.toLowerCase()}`, 'event_milestones', m.id, m.title);
    if (status === 'Completed') ctx.notify('Planning', 'Milestone completed', `${m.title} completed for ${selected?.title || 'the event'}.`, m.eventId, 'events');
    ctx.toast(`Milestone marked ${status.toLowerCase()}.`);
  };

  const remove = (m: EventMilestone) => {
    if (!ctx.isEventsAdmin) { ctx.toast('Only event administrators can delete milestones.'); return; }
    if (!window.confirm(`Delete milestone "${m.title}"?`)) return;
    ms.setRows(prev => prev.filter(x => x.id !== m.id));
    ctx.audit('Milestone deleted', 'event_milestones', m.id, m.title);
    ctx.toast('Milestone deleted.');
  };

  const generate = () => {
    if (!selected) return;
    if (rows.length > 0 && !window.confirm('Milestones already exist. Add the standard set anyway?')) return;
    DEFAULT_MS.forEach((m, i) => {
      const row: EventMilestone = {
        id: `MS-${uid()}-${i}`, eventId: selected.id, title: m.title,
        dueDate: offsetDate(selected.startDate, m.offset), status: 'Pending',
        owner: selected.eventManager || ctx.currentUser?.name || '', notes: '',
      };
      ms.setRows(prev => [...prev, row]);
      ms.pushRow(row);
    });
    ctx.audit('Standard milestones generated', 'event_milestones', selected.id, selected.title);
    ctx.toast('Standard milestone set added.');
  };

  const savePlan = () => {
    if (!selected) return;
    const patch = { agenda, operationalSchedule: schedule, updatedDate: nowStr(), updatedBy: ctx.currentUser?.name || '' };
    ev.setRows(prev => prev.map(x => x.id === selected.id ? { ...x, ...patch } : x));
    ev.pushRow({ ...selected, ...patch });
    ctx.audit('Agenda & operational schedule updated', 'events', selected.id, selected.title);
    ctx.toast('Planning details saved.');
  };

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Event Planning</div>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Milestones, agenda and operational schedule per event.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }}
            onClick={() => ctx.exportCsv('event-milestones', rows, m => ({
              Event: selected?.title || '', Milestone: m.title, Due: m.dueDate, Status: m.status, Owner: m.owner, Notes: m.notes,
            }))}>Export CSV</button>
          {selected && ctx.isEventsAdmin && <button className="btn-primary" style={{ fontSize: 12, padding: '8px 16px' }} onClick={generate}>Generate standard set</button>}
        </div>
      </div>

      <Toolbar>
        <select className="form-select" style={{ maxWidth: 340 }} value={eventId} onChange={e => setEventId(e.target.value)}>
          <option value="">Select an event…</option>
          {ctx.eventOptions.map(e => <option key={e.id} value={e.id}>{e.title} ({e.status})</option>)}
        </select>
        {selected && <span style={{ fontSize: 11, color: 'var(--text-sub)' }}>{selected.startDate} · {selected.venue || 'Venue TBC'} · {selected.eventManager || 'Unassigned'}</span>}
      </Toolbar>

      {!selected && <div className="empty-state" style={{ fontSize: 12 }}>Create an event first, then plan its milestones here.</div>}

      {selected && (
        <>
          <div className="stat-grid-4" style={{ marginBottom: 12 }}>
            <Kpi label="Milestones" value={rows.length} />
            <Kpi label="Completed" value={done} />
            <Kpi label="Overdue" value={overdue} warn={overdue > 0} />
            <Kpi label="Readiness" value={`${readiness}%`} warn={readiness < 50 && rows.length > 0} />
            <Kpi label="Days to event" value={daysUntil(selected.startDate) ?? '—'} />
            <Kpi label="Tasks open" value={tasks.rows.filter(t => t.eventId === selected.id && !['Completed', 'Cancelled'].includes(t.status)).length} onClick={() => ctx.goto('tasks')} />
          </div>

          <div className="table-wrap" style={{ marginBottom: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px 0' }}>
              <strong style={{ fontSize: 12 }}>Planning milestones</strong>
              {ctx.isEventsAdmin && <button className="btn-sm" style={{ background: 'var(--ocean-lt)', color: 'var(--ocean-blue)' }} onClick={() => setEditing({ owner: selected.eventManager || '' })}>+ Add milestone</button>}
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>
                  <th style={thStyle}>Milestone</th><th style={thStyle}>Due date</th><th style={thStyle}>Owner</th>
                  <th style={thStyle}>Status</th><th style={thStyle}>Notes</th><th style={thStyle}>Actions</th>
                </tr></thead>
                <tbody>
                  {rows.length === 0 && <EmptyRow colSpan={6} msg="No milestones yet — generate the standard planning set." />}
                  {rows.map(m => {
                    const late = m.status !== 'Completed' && m.dueDate && m.dueDate < today();
                    return (
                      <tr key={m.id} style={{ background: late ? 'rgba(184,48,48,0.05)' : undefined }}>
                        <td style={tdStyle}><strong>{m.title}</strong></td>
                        <td style={tdStyle}>{m.dueDate || '—'}{late ? <span style={{ color: '#A32A22', fontSize: 9.5 }}> · overdue</span> : null}</td>
                        <td style={tdStyle}>{m.owner || '—'}</td>
                        <td style={tdStyle}><EvBadge s={m.status} /></td>
                        <td style={tdStyle}>{m.notes || '—'}</td>
                        <td style={tdStyle}>
                          <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                            {m.status !== 'Completed' && <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)', fontSize: 10 }} onClick={() => advance(m, 'Completed')}>Complete</button>}
                            {m.status !== 'In Progress' && m.status !== 'Completed' && <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 10 }} onClick={() => advance(m, 'In Progress')}>Start</button>}
                            {ctx.isEventsAdmin && <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 10 }} onClick={() => setEditing(m as unknown as Record<string, unknown>)}>Edit</button>}
                            {ctx.isEventsAdmin && <button className="btn-sm" style={{ background: 'var(--crit-bg)', color: 'var(--crit)', fontSize: 10 }} onClick={() => remove(m)}>Delete</button>}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Panel title="Agenda" action={<button className="btn-sm" style={{ background: 'var(--input-bg)' }} onClick={savePlan}>Save</button>}>
              <textarea className="form-input" style={{ width: '100%', minHeight: 150 }} value={agenda} onChange={e => setAgenda(e.target.value)} placeholder="Session-by-session agenda…" />
            </Panel>
            <Panel title="Operational schedule" action={<button className="btn-sm" style={{ background: 'var(--input-bg)' }} onClick={savePlan}>Save</button>}>
              <textarea className="form-input" style={{ width: '100%', minHeight: 150 }} value={schedule} onChange={e => setSchedule(e.target.value)} placeholder="Staffing, setup windows, supplier access, rehearsals…" />
            </Panel>
          </div>

          <div style={{ marginTop: 10 }}>
            <Panel title="Event planning summary">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(180px,1fr))', gap: 8, fontSize: 11 }}>
                <div><strong>Setup</strong><br />{selected.setupPeriod || '—'}</div>
                <div><strong>Dismantling</strong><br />{selected.dismantlingPeriod || '—'}</div>
                <div><strong>Format</strong><br />{selected.format || '—'}</div>
                <div><strong>Capacity</strong><br />{selected.expectedCapacity || 0} expected / {selected.maxCapacity || 0} max</div>
                <div><strong>Budget</strong><br />{selected.budget ? `AED ${Number(selected.budget).toLocaleString()}` : '—'}</div>
                <div><strong>Coordinator(s)</strong><br />{(selected.coordinators || []).join(', ') || '—'}</div>
                <div><strong>Equipment</strong><br />{(selected.equipment || []).join(', ') || '—'}</div>
                <div><strong>Permits</strong><br />{(selected.requiredPermits || []).join(', ') || '—'}</div>
              </div>
            </Panel>
          </div>
        </>
      )}

      {editing && (
        <RecordForm title={editing.id ? 'Edit milestone' : 'Add milestone'}
          fields={[
            { key: 'title', label: 'Milestone', type: 'text', required: true, span: 2 },
            { key: 'dueDate', label: 'Due date', type: 'date' },
            { key: 'status', label: 'Status', type: 'select', options: MS_STATUSES },
            { key: 'owner', label: 'Owner', type: 'text' },
            { key: 'notes', label: 'Notes', type: 'textarea' },
          ]}
          initial={editing} onSubmit={save} onClose={() => setEditing(null)}
          submitLabel={editing.id ? 'Save milestone' : 'Add milestone'} width={520} />
      )}
    </div>
  );
}
