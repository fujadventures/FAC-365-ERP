'use client';
import React, { useMemo, useState } from 'react';
import {
  useDestination, Panel, EvBadge, Kpi, Toolbar, Modal, formatMoney, toNum, today,
  CALENDAR_TYPES, DOCUMENT_CATEGORIES, daysUntil, statusColor, uid,
} from './shared';
import type { View } from './shared';

type Mode = 'month' | 'week' | 'agenda';

interface CalEvent {
  id: string;
  date: string;
  time?: string;
  title: string;
  type: string;
  status: string;
  destId: string;
  destName: string;
  ref: string;
  owner?: string;
  view: View;
  detail?: string;
}

const iso = (d: Date): string => d.toISOString().slice(0, 10);
const parse = (s: string): Date => { const d = new Date(`${s}T00:00:00`); return Number.isNaN(d.getTime()) ? new Date() : d; };
const addDays = (s: string, n: number): string => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const startOfWeek = (s: string): string => { const d = parse(s); const day = d.getDay(); return addDays(s, -day); };
const monthLabel = (d: Date): string => d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

export default function CalendarView() {
  const ctx = useDestination();
  const d = ctx.datasets;
  const [mode, setMode] = useState<Mode>('month');
  const [anchor, setAnchor] = useState<string>(today());
  const [destFilter, setDestFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<CalEvent | null>(null);

  const dests = useMemo(() => d.destinations.rows.filter(x => !Number(x.softDeleted || 0)), [d.destinations.rows]);

  const events = useMemo<CalEvent[]>(() => {
    const out: CalEvent[] = [];
    const destName = (id: string, fallback?: string) => dests.find(x => x.id === id)?.name || fallback || '';

    d.schedules.rows.forEach(s => {
      if (!s.nextDue || s.status !== 'Active') return;
      out.push({
        id: `cal-sch-${s.id}`, date: s.nextDue, title: `Preventive: ${String(s.checklist || '').slice(0, 60)}`,
        type: 'Preventive Maintenance', status: s.overdue ? 'Overdue' : 'Scheduled',
        destId: s.destId, destName: destName(s.destId, s.destName), ref: s.scheduleNo,
        owner: s.responsibleTeam, view: 'maintenance', detail: `Frequency ${s.frequency} · estimate ${formatMoney(toNum(s.estimatedCost))}`,
      });
    });
    d.workOrders.rows.filter(w => !Number(w.softDeleted || 0)).forEach(w => {
      if (w.scheduledStart) out.push({
        id: `cal-wo-${w.id}`, date: w.scheduledStart, title: `Work order ${w.workOrderNo}`,
        type: 'Maintenance Schedule', status: w.status, destId: w.destId,
        destName: destName(w.destId, w.destName), ref: w.workOrderNo, owner: w.assignedTo, view: 'maintenance',
        detail: String(w.scopeOfWork || '').slice(0, 140),
      });
      if (w.scheduledEnd && w.scheduledEnd !== w.scheduledStart) out.push({
        id: `cal-wo-end-${w.id}`, date: w.scheduledEnd, title: `Target completion ${w.workOrderNo}`,
        type: 'Maintenance Schedule', status: w.status, destId: w.destId,
        destName: destName(w.destId, w.destName), ref: w.workOrderNo, owner: w.assignedTo, view: 'maintenance',
      });
    });
    d.inspections.rows.forEach(i => {
      if (i.inspectionDate) out.push({
        id: `cal-ins-${i.id}`, date: i.inspectionDate, title: `Inspection: ${i.inspectionType}`,
        type: 'Inspection', status: i.result || i.status, destId: i.destId,
        destName: destName(i.destId, i.destName), ref: i.inspectionNo, owner: i.inspector, view: 'inspections',
      });
      if (i.nextInspectionDate) out.push({
        id: `cal-ins-next-${i.id}`, date: i.nextInspectionDate, title: `Next inspection due (${i.inspectionNo})`,
        type: 'Inspection', status: 'Scheduled', destId: i.destId,
        destName: destName(i.destId, i.destName), ref: i.inspectionNo, owner: i.inspector, view: 'inspections',
      });
    });
    d.rangerAssignments.rows.forEach(a => {
      if (!a.scheduledDate) return;
      out.push({
        id: `cal-asg-${a.id}`, date: a.scheduledDate, time: a.startTime, title: `${a.type}: ${a.rangerName}`,
        type: 'Ranger Assignment', status: a.status, destId: a.destId,
        destName: destName(a.destId, a.destName), ref: a.assignmentNo, owner: a.rangerName, view: 'rangers',
      });
    });
    d.contractorAssignments.rows.forEach(a => {
      if (a.startDate) out.push({
        id: `cal-con-start-${a.id}`, date: a.startDate, title: `Contractor: ${a.contractorName}`,
        type: 'Contractor Visit', status: a.status, destId: a.destId,
        destName: destName(a.destId, a.destName), ref: a.assignmentNo, owner: a.contractorName, view: 'contractors',
        detail: `${a.serviceCategory} · agreed ${formatMoney(toNum(a.agreedRate))}`,
      });
      if (a.endDate && a.endDate !== a.startDate) out.push({
        id: `cal-con-end-${a.id}`, date: a.endDate, title: `Contractor completion: ${a.contractorName}`,
        type: 'Contractor Visit', status: a.status, destId: a.destId,
        destName: destName(a.destId, a.destName), ref: a.assignmentNo, owner: a.contractorName, view: 'contractors',
      });
    });
    d.milestones.rows.forEach(m => {
      if (!m.dueDate) return;
      const mod = d.modifications.rows.find(x => x.id === m.modId);
      out.push({
        id: `cal-mil-${m.id}`, date: m.dueDate, title: `Milestone: ${m.title}`,
        type: 'Modification Milestone', status: m.status, destId: mod?.destId || '',
        destName: destName(mod?.destId || '', mod?.destName), ref: m.modNo, owner: m.owner, view: 'modifications',
      });
    });
    d.modifications.rows.filter(m => !Number(m.softDeleted || 0)).forEach(m => {
      if (m.projectSchedule) out.push({
        id: `cal-mod-${m.id}`, date: m.projectSchedule, title: `Project target: ${m.modNo}`,
        type: 'Modification Milestone', status: m.status, destId: m.destId, destName: destName(m.destId, m.destName),
        ref: m.modNo, owner: m.projectManager, view: 'modifications',
      });
      if (m.completionDate) out.push({
        id: `cal-mod-done-${m.id}`, date: m.completionDate, title: `Project completion ${m.modNo}`,
        type: 'Modification Milestone', status: m.status, destId: m.destId, destName: destName(m.destId, m.destName),
        ref: m.modNo, owner: m.projectManager, view: 'modifications',
      });
    });
    d.documents.rows.forEach(doc => {
      if (!doc.expiryDate) return;
      out.push({
        id: `cal-doc-${doc.id}`, date: doc.expiryDate,
        title: `${doc.category || 'Document'} expiry: ${doc.name}`,
        type: doc.category === 'Permit' ? 'Permit Expiry' : 'Equipment Service', status: 'Expiring',
        destId: doc.destId, destName: destName(doc.destId, doc.destName), ref: doc.documentNo,
        view: 'documents',
      });
    });
    d.fines.rows.forEach(f => {
      if (!f.paymentDate) return;
      out.push({
        id: `cal-fine-${f.id}`, date: f.paymentDate, title: `Fine payment ${f.fineNo}`,
        type: 'Budget Deadline', status: f.paymentStatus, destId: f.destId,
        destName: destName(f.destId, f.destName), ref: f.fineNo, view: 'fines',
      });
    });
    d.budgets.rows.filter(b => b.status === 'Submitted').forEach(b => {
      out.push({
        id: `cal-bud-${b.id}`, date: today(), title: `Budget approval pending ${b.budgetNo}`,
        type: 'Budget Deadline', status: b.status, destId: b.destId,
        destName: destName(b.destId, b.destName), ref: b.budgetNo, view: 'budget',
      });
    });
    return out
      .filter(e => (!destFilter || e.destId === destFilter) && (!typeFilter || e.type === typeFilter))
      .sort((a, b) => a.date.localeCompare(b.date) || String(a.time || '').localeCompare(String(b.time || '')));
  }, [d, dests, destFilter, typeFilter]);

  /* Conflict detection: same ranger / contractor / destination over-booked on a day. */
  const conflicts = useMemo(() => {
    const issues: { key: string; message: string }[] = [];
    const byOwner = new Map<string, CalEvent[]>();
    events.filter(e => e.type === 'Ranger Assignment' || e.type === 'Contractor Visit').forEach(e => {
      if (!e.owner) return;
      const k = `${e.owner}|${e.date}`;
      byOwner.set(k, [...(byOwner.get(k) || []), e]);
    });
    byOwner.forEach(list => {
      if (list.length > 1) {
        issues.push({ key: list[0].id, message: `${list[0].owner} has ${list.length} commitments on ${list[0].date} (${list.map(x => x.ref).join(', ')}).` });
      }
    });
    const byDest = new Map<string, CalEvent[]>();
    events.forEach(e => { if (e.destId) byDest.set(`${e.destId}|${e.date}`, [...(byDest.get(`${e.destId}|${e.date}`) || []), e]); });
    byDest.forEach(list => {
      if (list.length >= 5) issues.push({ key: list[0].destId + list[0].date, message: `${list[0].destName} has ${list.length} activities on ${list[0].date} — check operational capacity.` });
    });
    d.workOrders.rows.forEach(w => {
      if (w.scheduledStart && w.scheduledEnd && w.scheduledEnd < w.scheduledStart) {
        issues.push({ key: w.id, message: `${w.workOrderNo}: completion target ${w.scheduledEnd} is before the scheduled start ${w.scheduledStart}.` });
      }
    });
    return issues;
  }, [events, d.workOrders.rows]);

  const days = useMemo(() => {
    if (mode === 'month') {
      const first = parse(anchor);
      const start = new Date(first.getFullYear(), first.getMonth(), 1);
      const gridStart = addDays(iso(start), -start.getDay());
      return Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
    }
    if (mode === 'week') {
      const start = startOfWeek(anchor);
      return Array.from({ length: 7 }, (_, i) => addDays(start, i));
    }
    return [];
  }, [mode, anchor]);

  const selectedEvents = useMemo(() => selected ? events.filter(e => e.date === selected) : [], [events, selected]);
  const agenda = useMemo(() => events.filter(e => e.date >= addDays(today(), -7)).slice(0, 120), [events]);

  const shift = (delta: number) => {
    const cur = parse(anchor);
    if (mode === 'month') { cur.setMonth(cur.getMonth() + delta); setAnchor(iso(cur)); }
    else if (mode === 'week') setAnchor(addDays(anchor, delta * 7));
    else setAnchor(addDays(anchor, delta * 14));
  };

  const badgeFor = (t: string): string => {
    const m: Record<string, string> = {
      'Preventive Maintenance': 'badge-blue', 'Maintenance Schedule': 'badge-blue', Inspection: 'badge-gold',
      'Ranger Assignment': 'badge-green', 'Contractor Visit': 'badge-gold', 'Modification Milestone': 'badge-blue',
      'Permit Expiry': 'badge-red', 'Budget Deadline': 'badge-gold', 'Equipment Service': 'badge-gray',
      'Facility Closure': 'badge-red', 'Corrective Action': 'badge-gold', Other: 'badge-gray',
    };
    return m[t] || 'badge-gray';
  };

  const dueSoon = events.filter(e => e.date >= today() && e.date <= addDays(today(), 7));

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Destination Calendar</h2>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Consolidated schedule of maintenance, inspections, rangers, contractor visits, milestones and document expiry.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" onClick={() => ctx.exportCsv('destination-calendar', events, e => ({ Date: e.date, Time: e.time || '', Type: e.type, Title: e.title, Destination: e.destName, Reference: e.ref, Status: e.status, Owner: e.owner || '' }))}>Export CSV</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 8, marginTop: 10, marginBottom: 10 }}>
        <Kpi label="Activities" value={events.length} />
        <Kpi label="Next 7 days" value={dueSoon.length} />
        <Kpi label="Conflicts" value={conflicts.length} warn={conflicts.length > 0} />
        <Kpi label="Preventive due" value={events.filter(e => e.type === 'Preventive Maintenance' && e.date <= today()).length} warn />
        <Kpi label="Document expiries" value={events.filter(e => e.type === 'Permit Expiry' || e.type === 'Equipment Service').length} />
      </div>

      <div className="card" style={{ padding: 10 }}>
        <Toolbar>
          <button className="btn-sm" onClick={() => shift(-1)}>◀</button>
          <button className="btn-sm" onClick={() => setAnchor(today())}>Today</button>
          <button className="btn-sm" onClick={() => shift(1)}>▶</button>
          <strong style={{ minWidth: 150, textAlign: 'center', fontSize: 12 }}>
            {mode === 'month' ? monthLabel(parse(anchor)) : mode === 'week' ? `Week of ${startOfWeek(anchor)}` : 'Agenda'}
          </strong>
          {(['month', 'week', 'agenda'] as Mode[]).map(m => (
            <button key={m} className="btn-sm" style={{ background: mode === m ? 'var(--primary, #006B97)' : undefined, color: mode === m ? '#fff' : undefined }} onClick={() => setMode(m)}>{m[0].toUpperCase() + m.slice(1)}</button>
          ))}
          <select className="form-select" value={destFilter} onChange={e => setDestFilter(e.target.value)}>
            <option value="">All destinations</option>
            {dests.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <select className="form-select" value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
            <option value="">All activity types</option>
            {CALENDAR_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </Toolbar>

        {mode === 'month' && (
          <div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 4, marginBottom: 4 }}>
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(x => <div key={x} style={{ fontSize: 10, fontWeight: 600, textAlign: 'center', color: 'var(--text-sub)' }}>{x}</div>)}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 4 }}>
              {days.map(day => {
                const dayEvents = events.filter(e => e.date === day);
                const inMonth = parse(day).getMonth() === parse(anchor).getMonth();
                return (
                  <div key={day} onClick={() => setSelected(day)} style={{
                    minHeight: 78, padding: 4, borderRadius: 6, cursor: 'pointer',
                    border: `1px solid ${day === today() ? '#006B97' : 'var(--border-color, #e2e8f0)'}`,
                    background: inMonth ? 'var(--card-bg, #fff)' : 'var(--input-bg, #f8fafc)',
                    opacity: inMonth ? 1 : 0.55,
                  }}>
                    <div style={{ fontSize: 10, fontWeight: day === today() ? 700 : 500 }}>{parse(day).getDate()}</div>
                    {dayEvents.slice(0, 3).map(e => (
                      <div key={e.id} title={e.title} style={{
                        fontSize: 8.5, marginTop: 2, padding: '1px 3px', borderRadius: 3,
                        background: statusColor(e.status) + '22', color: statusColor(e.status),
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      }}>{e.title}</div>
                    ))}
                    {dayEvents.length > 3 && <div style={{ fontSize: 8, color: 'var(--text-sub)' }}>+{dayEvents.length - 3} more</div>}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {mode === 'week' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 6 }}>
            {days.map(day => (
              <div key={day} style={{ border: '1px solid var(--border-color, #e2e8f0)', borderRadius: 6, padding: 6, minHeight: 180 }}>
                <div style={{ fontSize: 10.5, fontWeight: 600, marginBottom: 4 }}>{parse(day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</div>
                {events.filter(e => e.date === day).map(e => (
                  <div key={e.id} onClick={() => setDetail(e)} style={{ cursor: 'pointer', fontSize: 9.5, marginBottom: 4, padding: 3, borderRadius: 4, background: 'var(--input-bg, #f8fafc)' }}>
                    <div style={{ fontWeight: 600 }}>{e.time || ''} {e.title.slice(0, 44)}</div>
                    <div style={{ color: 'var(--text-sub)' }}>{e.destName}</div>
                  </div>
                ))}
                {!events.some(e => e.date === day) && <div style={{ fontSize: 9, color: 'var(--text-sub)' }}>No activities</div>}
              </div>
            ))}
          </div>
        )}

        {mode === 'agenda' && (
          <div>
            {agenda.map(e => (
              <div key={e.id} onClick={() => setDetail(e)} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '6px 0', borderBottom: '1px solid var(--border-color, #e2e8f0)', cursor: 'pointer', fontSize: 11 }}>
                <span style={{ width: 82, color: 'var(--text-sub)' }}>{e.date}</span>
                <span className={`badge ${badgeFor(e.type)}`} style={{ fontSize: 8.5, minWidth: 96, textAlign: 'center' }}>{e.type}</span>
                <span style={{ flex: 1 }}>{e.title}</span>
                <span style={{ color: 'var(--text-sub)', fontSize: 10 }}>{e.destName}</span>
                <EvBadge s={e.status} />
              </div>
            ))}
            {!agenda.length && <div style={{ fontSize: 10.5, color: 'var(--text-sub)' }}>No upcoming activities.</div>}
          </div>
        )}
      </div>

      {!!conflicts.length && (
        <div className="card" style={{ padding: 10, marginTop: 10, borderLeft: '4px solid #A32A22' }}>
          <strong style={{ fontSize: 12 }}>Scheduling conflicts & warnings ({conflicts.length})</strong>
          {conflicts.slice(0, 12).map(c => <div key={c.key} style={{ fontSize: 10.5, color: 'var(--text-sub)', padding: '3px 0' }}>• {c.message}</div>)}
          {conflicts.length > 12 && <div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>…and {conflicts.length - 12} more.</div>}
        </div>
      )}

      <div style={{ height: 10 }} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 10 }}>
        <Panel title="Next 7 days">
          {dueSoon.slice(0, 8).map(e => (
            <div key={e.id} style={{ display: 'flex', gap: 6, fontSize: 10.5, padding: '3px 0' }}>
              <span style={{ width: 70, color: 'var(--text-sub)' }}>{e.date}</span>
              <span style={{ flex: 1 }}>{e.title.slice(0, 52)}</span>
              <EvBadge s={e.type} color={badgeFor(e.type)} />
            </div>
          ))}
          {!dueSoon.length && <div style={{ fontSize: 10.5, color: 'var(--text-sub)' }}>Nothing scheduled in the next 7 days.</div>}
        </Panel>
        <Panel title="Document & permit expiry">
          {events.filter(e => e.type === 'Permit Expiry' || e.type === 'Equipment Service').slice(0, 8).map(e => {
            const days = daysUntil(e.date);
            return (
              <div key={e.id} style={{ display: 'flex', gap: 6, fontSize: 10.5, padding: '3px 0' }}>
                <span style={{ flex: 1 }}>{e.title.slice(0, 56)}</span>
                <span style={{ color: days !== null && days <= 30 ? '#A32A22' : 'var(--text-sub)' }}>{e.date}</span>
              </div>
            );
          })}
          {!events.some(e => e.type === 'Permit Expiry' || e.type === 'Equipment Service') && <div style={{ fontSize: 10.5, color: 'var(--text-sub)' }}>No expiring permits or documents.</div>}
        </Panel>
      </div>

      {selected && (
        <Modal title={`Activities on ${selected}`} onClose={() => setSelected(null)} width={640}
          footer={<button className="btn-cancel" onClick={() => setSelected(null)}>Close</button>}>
          {selectedEvents.map(e => (
            <div key={e.id} style={{ padding: '6px 0', borderBottom: '1px solid var(--border-color, #e2e8f0)' }}>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <span className={`badge ${badgeFor(e.type)}`} style={{ fontSize: 8.5 }}>{e.type}</span>
                <strong style={{ fontSize: 11 }}>{e.title}</strong>
                <span style={{ marginLeft: 'auto' }}><EvBadge s={e.status} /></span>
              </div>
              <div style={{ fontSize: 10.5, color: 'var(--text-sub)' }}>{e.destName} · {e.ref}{e.owner ? ` · ${e.owner}` : ''}</div>
              <button className="btn-sm" style={{ marginTop: 4 }} onClick={() => { setSelected(null); ctx.goto(e.view); }}>Open module</button>
            </div>
          ))}
          {!selectedEvents.length && <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>No activities on this day.</div>}
        </Modal>
      )}

      {detail && (
        <Modal title={detail.title} onClose={() => setDetail(null)} width={560}
          footer={<><button className="btn-cancel" onClick={() => setDetail(null)}>Close</button><button className="btn-submit" onClick={() => { const v = detail.view; setDetail(null); ctx.goto(v); }}>Open module</button></>}>
          <div style={{ fontSize: 11 }}><strong>{detail.type}</strong> · {detail.date}{detail.time ? ` ${detail.time}` : ''}</div>
          <div style={{ fontSize: 11 }}>{detail.destName} · {detail.ref}</div>
          {detail.owner && <div style={{ fontSize: 11 }}>Owner / assigned: {detail.owner}</div>}
          {detail.detail && <div style={{ fontSize: 11, color: 'var(--text-sub)', marginTop: 6 }}>{detail.detail}</div>}
          <div style={{ marginTop: 8 }}><EvBadge s={detail.status} /></div>
        </Modal>
      )}
    </div>
  );
}
