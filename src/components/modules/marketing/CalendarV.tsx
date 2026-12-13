/*
 * Content Calendar — marketing-dedicated calendar (separate from the Events
 * module). Month grid reuses the shared CalendarView; agenda list and filters
 * cover campaign dates, social posts, and request deadlines.
 */
import React, { useMemo, useState } from 'react';
import CalendarView, { CalEvent, CalEventType } from '@/components/ui/CalendarView';
import { Ctx, selStyle, Empty, StatusChip, Panel, inRange } from './shared';
import { fmtDate, today, isOverdue, MktRequestRec } from '@/data/marketing-entities';

const EVENT_TYPES: CalEventType[] = [
  { type: 'Campaign Start', color: '#15803D', icon: '🚀' },
  { type: 'Campaign End', color: '#B91C1C', icon: '🏁' },
  { type: 'Social Post', color: '#1D4ED8', icon: '📌' },
  { type: 'Request Deadline', color: '#B45309', icon: '⏰' },
];

export default function CalendarV({ m }: { m: Ctx }) {
  const [typeF, setTypeF] = useState('all');
  const [platformF, setPlatformF] = useState('all');
  const [ownerF, setOwnerF] = useState('all');
  const [statusF, setStatusF] = useState('all');

  const reqs = m.requests as MktRequestRec[];

  /* extraEvents reflect the underlying records; CalendarView events are user notes */
  const extraEvents = useMemo(() => {
    const evts: { title: string; date: string; type: string; description?: string }[] = [];
    if (typeF === 'all' || typeF === 'campaign') {
      m.campaigns.filter(c => !c.archived).forEach(c => {
        if (ownerF !== 'all' && c.owner !== ownerF) return;
        if (statusF !== 'all' && c.status !== statusF) return;
        if (c.startDate) evts.push({ title: `▶ ${c.id} ${c.name}`, date: c.startDate, type: 'Campaign Start', description: `Owner: ${c.owner || '—'}` });
        if (c.endDate) evts.push({ title: `🏁 ${c.id} ${c.name} ends`, date: c.endDate, type: 'Campaign End', description: `Status: ${c.status}` });
      });
    }
    if (typeF === 'all' || typeF === 'social') {
      m.posts.forEach(p => {
        if (platformF !== 'all' && p.platform !== platformF) return;
        if (ownerF !== 'all' && p.owner !== ownerF) return;
        if (statusF !== 'all' && p.status !== statusF) return;
        if (p.scheduledDate) evts.push({ title: `📌 ${p.id} ${p.title}`, date: p.scheduledDate, type: 'Social Post', description: `${p.platform}${p.scheduledTime ? ' · ' + p.scheduledTime : ''} · ${p.status}` });
      });
    }
    if (typeF === 'all' || typeF === 'request') {
      reqs.forEach(r => {
        if (ownerF !== 'all' && r.assignedTo !== ownerF) return;
        if (statusF !== 'all' && r.status !== statusF) return;
        if (r.requiredDate) evts.push({ title: `⏰ ${r.id} ${r.title} due`, date: r.requiredDate, type: 'Request Deadline', description: `${r.type} · ${r.status}` });
      });
    }
    return evts;
  }, [m.campaigns, m.posts, reqs, typeF, platformF, ownerF, statusF]);

  /* Agenda: next 30 days */
  const agenda = useMemo(() => extraEvents
    .filter(e => e.date >= today() && e.date <= new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10))
    .sort((a, b) => a.date.localeCompare(b.date)), [extraEvents]);

  const owners = Array.from(new Set([
    ...m.campaigns.map(c => c.owner), ...m.posts.map(p => p.owner), ...reqs.map(r => r.assignedTo),
  ].filter(Boolean))) as string[];

  const overdueAgenda = extraEvents.filter(e => isOverdue(e.date));

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--fac-text)', margin: 0 }}>Content Calendar</h2>
          <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', marginTop: 2 }}>Home / Marketing / Content Calendar · separate from the Events module · timezone {m.settings.timezone}</div>
        </div>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        <select value={typeF} onChange={e => setTypeF(e.target.value)} style={selStyle}>
          <option value="all">All Types</option>
          <option value="campaign">Campaigns</option>
          <option value="social">Social Posts</option>
          <option value="request">Request Deadlines</option>
        </select>
        <select value={platformF} onChange={e => setPlatformF(e.target.value)} style={selStyle} disabled={typeF === 'campaign' || typeF === 'request'}>
          <option value="all">All Platforms</option>
          {Array.from(new Set(m.posts.map(p => p.platform))).map(p => <option key={p}>{p}</option>)}
        </select>
        <select value={ownerF} onChange={e => setOwnerF(e.target.value)} style={selStyle}>
          <option value="all">All Owners</option>
          {owners.map(o => <option key={o}>{o}</option>)}
        </select>
        <select value={statusF} onChange={e => setStatusF(e.target.value)} style={selStyle}>
          <option value="all">All Statuses</option>
          {['Draft', 'Pending Approval', 'Approved', 'Active', 'Paused', 'Scheduled', 'Published', 'Completed', 'Cancelled'].map(s => <option key={s}>{s}</option>)}
        </select>
      </div>

      <div style={{ background: '#fff', borderRadius: 10, border: '1px solid #E7EBF0', boxShadow: '0 1px 2px rgba(16,42,67,0.04)', padding: 10, marginBottom: 12 }}>
        <CalendarView
          moduleName="Marketing"
          eventTypes={EVENT_TYPES}
          lsKey="mkt_cal_events"
          extraEvents={extraEvents}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
        <Panel title="Agenda — next 30 days" extra={overdueAgenda.length > 0 ? <span style={{ fontSize: 12, color: 'var(--fac-danger)', fontWeight: 700 }}>{overdueAgenda.length} overdue in the past</span> : undefined}>
          {agenda.length ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 300, overflow: 'auto' }}>
              {agenda.map((e, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, alignItems: 'center' }}>
                  <span style={{ color: '#334155', fontWeight: 600 }}>{e.title}</span>
                  <StatusChip status={isOverdue(e.date) ? 'Overdue' : e.type} />
                  <span style={{ color: 'var(--fac-text-mute)', fontSize: 12, whiteSpace: 'nowrap' }}>{fmtDate(e.date)}</span>
                </div>
              ))}
            </div>
          ) : <Empty text="No marketing milestones in the next 30 days" />}
        </Panel>
        <Panel title="Overdue / Conflict Watch">
          {overdueAgenda.length ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 300, overflow: 'auto' }}>
              {overdueAgenda.slice(0, 12).map((e, i) => (
                <div key={i} style={{ fontSize: 12, padding: '6px 8px', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 6, color: 'var(--fac-danger)', display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ fontWeight: 600 }}>{e.title}</span>
                  <span style={{ fontSize: 12 }}>{fmtDate(e.date)}</span>
                </div>
              ))}
            </div>
          ) : <Empty text="Nothing overdue" />}
        </Panel>
      </div>
    </div>
  );
}
