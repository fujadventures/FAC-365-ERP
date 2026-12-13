/*
 * Event register / portfolio — full event lifecycle, proposal approval,
 * soft delete, CSV export. All records persist to `events` via /api/data;
 * approval decisions go through the server-enforced /api/events endpoint.
 */
'use client';
import { EventOverviewFinanceCards } from '../EventFinance';
import { EVENT_MILESTONE_TEMPLATE, eventMilestoneDate } from '@/lib/event-workflow';
import { apiFetch } from '@/lib/api-client';
import React, { useMemo, useState } from 'react';
import {
  useEvents, EvBadge, RecordForm, Modal, Toolbar, Kpi, EmptyRow, Panel, useDecision, eventStageName,
  thStyle, tdStyle, formatMoney, nextRef, uid, today, nowStr, sum, daysUntil,
  EVENT_TYPES, EVENT_CATEGORIES, EVENT_PRIORITIES, EVENT_CONFIDENTIALITY,
  EVENT_STATUSES, EVENT_APPROVAL_STATUSES, eventStatusColor,
} from './shared';
import type { EventRecord } from './shared';

const FIELDS = [
  { key: 'title', label: 'Event title', type: 'text' as const, required: true, span: 2 as const },
  { key: 'titleAr', label: 'Event title (Arabic)', type: 'text' as const, span: 2 as const },
  { key: 'type', label: 'Event type', type: 'select' as const, options: EVENT_TYPES, required: true },
  { key: 'category', label: 'Category', type: 'select' as const, options: EVENT_CATEGORIES },
  { key: 'startDate', label: 'Start date', type: 'date' as const, required: true },
  { key: 'endDate', label: 'End date', type: 'date' as const },
  { key: 'startTime', label: 'Start time', type: 'time' as const },
  { key: 'endTime', label: 'End time', type: 'time' as const },
  { key: 'venue', label: 'Venue', type: 'text' as const },
  { key: 'format', label: 'Format', type: 'select' as const, options: ['Physical', 'Virtual', 'Hybrid'] },
  { key: 'expectedCapacity', label: 'Expected attendees', type: 'number' as const },
  { key: 'maxCapacity', label: 'Max capacity', type: 'number' as const },
  { key: 'budget', label: 'Planned budget (AED)', type: 'money' as const },
  { key: 'budgetOwner', label: 'Budget owner', type: 'text' as const },
  { key: 'eventManager', label: 'Event manager', type: 'text' as const },
  { key: 'coordinators', label: 'Coordinator usernames (comma separated)', type: 'list' as const },
  { key: 'dept', label: 'Department', type: 'text' as const },
  { key: 'organizer', label: 'Organizer', type: 'text' as const },
  { key: 'priority', label: 'Priority', type: 'select' as const, options: EVENT_PRIORITIES },
  { key: 'confidentiality', label: 'Confidentiality', type: 'select' as const, options: EVENT_CONFIDENTIALITY },
  { key: 'timezone', label: 'Timezone', type: 'text' as const, placeholder: 'Asia/Dubai' },
  { key: 'costCenter', label: 'Cost center', type: 'text' as const },
  { key: 'fundingSource', label: 'Funding source', type: 'text' as const },
  { key: 'expectedRevenue', label: 'Expected revenue', type: 'money' as const },
  { key: 'sponsorshipIncome', label: 'Sponsorship income', type: 'money' as const },
  { key: 'setupPeriod', label: 'Setup period', type: 'text' as const },
  { key: 'dismantlingPeriod', label: 'Dismantling period', type: 'text' as const },
  { key: 'description', label: 'Description', type: 'textarea' as const },
  { key: 'objectives', label: 'Objectives', type: 'textarea' as const },
  { key: 'agenda', label: 'Agenda outline', type: 'textarea' as const },
  { key: 'staffRequirements', label: 'Staff requirements', type: 'textarea' as const },
  { key: 'equipment', label: 'Equipment (comma separated)', type: 'list' as const, span: 2 as const },
  { key: 'requiredPermits', label: 'Required permits (comma separated)', type: 'list' as const, span: 2 as const },
  { key: 'riskAssessment', label: 'Risk assessment summary', type: 'textarea' as const },
  { key: 'safetyPlan', label: 'Safety plan summary', type: 'textarea' as const },
];

/** Permitted forward lifecycle moves. */
const NEXT: Record<string, string[]> = {
  'Draft': ['Proposal in Preparation', 'Submitted for Approval', 'Cancelled'],
  'Proposal in Preparation': ['Submitted for Approval', 'Draft', 'Cancelled'],
  'Submitted for Approval': ['Planning', 'Cancelled'],
  'Planning': ['Registration Open', 'Ready for Execution', 'Postponed', 'Cancelled'],
  'Registration Open': ['Ready for Execution', 'In Progress', 'Postponed', 'Cancelled'],
  'Ready for Execution': ['In Progress', 'Postponed', 'Cancelled'],
  'In Progress': ['Completed', 'Cancelled'],
  'Completed': ['Post-Event Review', 'Closed'],
  'Post-Event Review': ['Closed'],
  'Postponed': ['Planning', 'Cancelled'],
  'Closed': [],
  'Cancelled': ['Draft'],
};

/**
 * Where the event stands and every decision it has had. The chain is the
 * company's own: the event team submits, Marketing reviews, Finance prepares
 * the budget, the General Manager releases the money.
 */
const CHAIN = ['Submitted by the event team', 'Marketing review', 'Finance budget', 'General Manager release'];

function ApprovalTrail({ event, approvals }: {
  event: EventRecord;
  approvals: { id: string; approver: string; approverRole: string; decision: string; comments: string; timestamp: string }[];
}) {
  const stage = String(event.approvalStage || '');
  const reached = event.approvalStatus === 'Approved' ? 3
    : stage === 'Finance Review' ? 2
      : event.approvalStatus === 'Pending Review' ? 1
        : 0;
  return <Panel title="Approval workflow" action={`${approvals.length} decision(s)`}>
    <div style={{ fontSize: 12, color: 'var(--muted)', margin: '0 0 6px' }}>
      Current stage: <strong>{eventStageName(event)}</strong>
    </div>
    <ol style={{ display: 'flex', flexWrap: 'wrap', gap: 6, listStyle: 'none', margin: '0 0 8px', padding: 0 }}>
      {CHAIN.map((label, position) => <li key={label} style={{
        fontSize: 12, padding: '3px 8px', borderRadius: 10,
        background: position < reached ? 'rgba(0,81,114,0.10)' : position === reached ? 'var(--accent-lt)' : 'var(--input-bg)',
        color: position === reached ? 'var(--desert-sunset)' : 'var(--text-sub)',
        fontWeight: position === reached ? 700 : 400,
      }}>{label}</li>)}
    </ol>
    {!approvals.length && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>
      {event.approvalStatus === 'Not Submitted'
        ? 'Not submitted yet - submit the event to start the chain.'
        : `Awaiting the ${stage || 'Marketing'} decision.`}
    </div>}
    {approvals.map(row => <div key={row.id} style={{ borderBottom: '1px solid var(--border)', padding: '5px 0', fontSize: 12 }}>
      <EvBadge s={row.decision} /> <strong>{row.approver}</strong>
      {row.approverRole ? ` (${row.approverRole})` : ''} · {row.timestamp}
      {row.comments && <div style={{ color: 'var(--text-sub)' }}>“{row.comments}”</div>}
    </div>)}
  </Panel>;
}

export default function AllEventsView() {
  const ctx = useEvents();
  const ev = ctx.datasets.events;
  const milestones = ctx.datasets.milestones;
  const tasks = ctx.datasets.tasks;
  const budgets = ctx.datasets.budgets;
  const decide = useDecision();

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [layout, setLayout] = useState<'list' | 'pipeline'>('list');
  const [detailId, setDetailId] = useState('');
  const [decisionFor, setDecisionFor] = useState<{ ev: EventRecord; action: 'Approved' | 'Rejected' | 'Returned for Revision' } | null>(null);
  const [comment, setComment] = useState('');

  /* Submitting is a server decision: it fixes which stage the event is at and
     addresses the alert to a real Marketing Manager account. The list only
     changes once the server has accepted it. */
  const submitForApproval = (rec: EventRecord) => {
    apiFetch('/api/events?action=submit', { method: 'POST', body: JSON.stringify({ id: rec.id }) })
      .then(async response => {
        if (!response.ok) {
          const refused = await response.json().catch(() => ({ error: 'Could not submit this event.' }));
          ctx.toast(String(refused.error || 'Could not submit this event.'));
          return;
        }
        const accepted: Partial<EventRecord> = {
          status: 'Submitted for Approval', approvalStatus: 'Pending Review', approvalStage: 'Marketing Review',
          updatedDate: nowStr(), updatedBy: ctx.currentUser?.name || '',
        };
        ev.setRows(prev => prev.map(x => x.id === rec.id ? { ...x, ...accepted } : x));
        ev.pushRow({ ...rec, ...accepted });
        ctx.audit('Event status → Submitted for Approval', 'events', rec.id, rec.title);
        ctx.toast('Submitted - the Marketing Manager has the decision.');
      })
      .catch(() => ctx.toast('Could not reach the server. Nothing was submitted.'));
  };

  const rows = useMemo(() => ev.rows
    .filter(e => includeDeleted || Number(e.softDeleted || 0) === 0)
    .filter(e => !status || e.status === status)
    .filter(e => !type || e.type === type)
    .filter(e => {
      if (!search) return true;
      const q = search.toLowerCase();
      return [e.title, e.eventNo, e.venue, e.eventManager, e.dept, e.owner, e.type, e.category]
        .some(v => String(v || '').toLowerCase().includes(q));
    })
    .sort((a, b) => String(b.startDate || '').localeCompare(String(a.startDate || ''))),
  [ev.rows, search, status, type, includeDeleted]);

  const detail = ev.rows.find(e => e.id === detailId) || null;

  const save = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const now = nowStr();
    const base = editing || {};
    const rec: EventRecord = {
      ...(base as unknown as EventRecord),
      ...(data as unknown as EventRecord),
      id: isNew ? uid() : String(data.id),
      eventNo: String(base.eventNo || (isNew ? nextRef(ev.rows as unknown as Record<string, unknown>[], 'eventNo', 'EVT-') : '')),
      code: String(base.code || (isNew ? nextRef(ev.rows as unknown as Record<string, unknown>[], 'id', 'EV-') : '')),
      status: String(base.status || 'Draft'),
      approvalStatus: String(base.approvalStatus || 'Not Submitted'),
      milestones: Array.isArray(base.milestones) ? base.milestones : [],
      coordinators: Array.isArray(data.coordinators) ? data.coordinators : (Array.isArray(base.coordinators) ? base.coordinators : []),
      responsibleTeams: Array.isArray(base.responsibleTeams) ? base.responsibleTeams : [],
      dependencies: Array.isArray(base.dependencies) ? base.dependencies : [],
      vendors: Array.isArray(base.vendors) ? base.vendors : [],
      supportingDocuments: Array.isArray(base.supportingDocuments) ? base.supportingDocuments : [],
      requiredApprovals: Array.isArray(base.requiredApprovals) ? base.requiredApprovals : [],
      multiDay: Boolean(data.multiDay),
      softDeleted: Number(base.softDeleted || 0),
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || now),
      updatedBy: ctx.currentUser?.name || '',
      updatedDate: now,
      operationalSchedule: String(data.operationalSchedule || base.operationalSchedule || ''),
    };
    if (isNew) ev.setRows(prev => [rec, ...prev]);
    else ev.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    ev.pushRow(rec);
    ctx.audit(isNew ? 'Event created' : 'Event updated', 'events', rec.id, rec.title);
    if (isNew) ctx.notify('Events', 'New event created',
      `${rec.title} was submitted for Marketing approval.`,
      rec.id, 'events', 'Normal', rec.eventManager || ctx.currentUser?.name);
    ctx.toast(isNew ? 'Event created.' : 'Event updated.');
    setEditing(null);
    /* Creating an event starts the chain rather than leaving a draft to be
       found later. If it should stay a draft, open it and withdraw the
       submission - that returns it to Draft and tells Marketing. */
    if (isNew) submitForApproval(rec);
  };

  /* Taking the submission back is the server's call: it checks who raised it
     and whether Marketing has already decided. */
  const withdraw = (rec: EventRecord) => {
    apiFetch('/api/events?action=withdraw', { method: 'POST', body: JSON.stringify({ id: rec.id }) })
      .then(async response => {
        const result = await response.json().catch(() => ({}) as { error?: string });
        if (!response.ok) { ctx.toast(String(result.error || 'Could not withdraw this event.')); return; }
        const patch: Partial<EventRecord> = { status: 'Draft', approvalStatus: 'Not Submitted', approvalStage: '', updatedDate: nowStr() };
        ev.setRows(prev => prev.map(x => x.id === rec.id ? { ...x, ...patch } : x));
        ev.pushRow({ ...rec, ...patch });
        ctx.audit('Event submission withdrawn', 'events', rec.id, rec.title);
        ctx.toast('Submission withdrawn - the event is a draft again.');
      })
      .catch(() => ctx.toast('Could not reach the server. Nothing was withdrawn.'));
  };

  /* A repeat event is a fresh draft carrying the plan, never the history. */
  const duplicate = (rec: EventRecord) => {
    setEditing({
      ...rec, id: '', eventNo: '', code: '', title: `${rec.title} (copy)`,
      status: 'Draft', approvalStatus: 'Not Submitted', approvalStage: '',
      softDeleted: 0, createdBy: ctx.currentUser?.name || '', createdDate: today(),
      updatedDate: '', approvedBy: '', approvedDate: '',
    } as unknown as Record<string, unknown>);
    setDetailId('');
  };

  const transition = (rec: EventRecord, next: string) => {
    if (next === 'Planning' && rec.approvalStatus !== 'Approved' && rec.status === 'Submitted for Approval') {
      ctx.toast('Approval is required before planning can start.');
      return;
    }
    const patch: Partial<EventRecord> = { status: next, updatedDate: nowStr(), updatedBy: ctx.currentUser?.name || '' };
    if (next === 'Submitted for Approval') {
      /* Submitting is a server decision: it fixes which stage the event is at
         and addresses the alert to a real Marketing Manager account. The list
         only changes once the server has accepted it. */
      apiFetch('/api/events?action=submit', { method: 'POST', body: JSON.stringify({ id: rec.id }) })
        .then(async response => {
          if (!response.ok) {
            const refused = await response.json().catch(() => ({ error: 'Could not submit this event.' }));
            ctx.toast(String(refused.error || 'Could not submit this event.'));
            return;
          }
          const accepted: Partial<EventRecord> = {
            status: 'Submitted for Approval', approvalStatus: 'Pending Review', approvalStage: 'Marketing Review',
            updatedDate: nowStr(), updatedBy: ctx.currentUser?.name || '',
          };
          ev.setRows(prev => prev.map(x => x.id === rec.id ? { ...x, ...accepted } : x));
          ev.pushRow({ ...rec, ...accepted });
          ctx.audit('Event status → Submitted for Approval', 'events', rec.id, rec.title);
          ctx.toast('Submitted for Marketing approval.');
        })
        .catch(() => ctx.toast('Could not reach the server. Nothing was submitted.'));
      return;
    }
    ev.setRows(prev => prev.map(x => x.id === rec.id ? { ...x, ...patch } : x));
    ev.pushRow({ ...rec, ...patch });
    ctx.audit(`Event status → ${next}`, 'events', rec.id, rec.title);
    if (next === 'Planning') {
      // Generate the standard planning milestones (only if none exist yet).
      const existing = milestones.rows.filter(m => m.eventId === rec.id);
      if (existing.length === 0) {
        EVENT_MILESTONE_TEMPLATE.forEach((m, i) => {
          const row = {
            id: `MS-${uid()}-${i}`, eventId: rec.id, title: m.title,
            dueDate: eventMilestoneDate(rec.startDate, m.offset), status: 'Pending',
            owner: rec.eventManager || ctx.currentUser?.name || '', notes: '',
          };
          milestones.setRows(prev => [...prev, row]);
          milestones.pushRow(row);
        });
      }
      ctx.notify('Planning', 'Planning started', `Standard milestones created for ${rec.title}.`, rec.id, 'events');
    }
    if (next === 'Completed') ctx.notify('Events', 'Event completed', `${rec.title} has been marked completed.`, rec.id, 'events');
    ctx.toast(`Status updated to ${next}.`);
  };

  const softDelete = (rec: EventRecord) => {
    if (!ctx.isEventsAdmin) { ctx.toast('Only event administrators can delete events.'); return; }
    if (!window.confirm(`Soft-delete "${rec.title}"? The record is retained in the audit trail.`)) return;
    const patch = { softDeleted: 1, status: 'Cancelled', updatedDate: nowStr(), updatedBy: ctx.currentUser?.name || '' };
    ev.setRows(prev => prev.map(x => x.id === rec.id ? { ...x, ...patch } : x));
    ev.pushRow({ ...rec, ...patch });
    ctx.audit('Event soft-deleted', 'events', rec.id, rec.title);
    ctx.notify('Events', 'Event deleted', `${rec.title} was soft-deleted (data retained).`, rec.id, 'events', 'High');
    if (detailId === rec.id) setDetailId('');
    ctx.toast('Event soft-deleted — records retained.');
  };

  const restore = (rec: EventRecord) => {
    if (!ctx.isEventsAdmin) return;
    const patch = { softDeleted: 0, status: 'Draft', updatedDate: nowStr() };
    ev.setRows(prev => prev.map(x => x.id === rec.id ? { ...x, ...patch } : x));
    ev.pushRow({ ...rec, ...patch });
    ctx.audit('Event restored', 'events', rec.id, rec.title);
    ctx.toast('Event restored.');
  };

  const applyDecision = (rec: EventRecord, action: 'Approved' | 'Rejected' | 'Returned for Revision') => {
    if (!ctx.canDecideEvent(rec.createdBy || rec.eventManager)) {
      ctx.toast('The Marketing Manager decides on an event.'); return;
    }
    const prevStatus = rec.approvalStatus || 'Pending Review';
    const ok = decide({
      table: 'events', id: rec.id,
      entity: 'Event', entityId: rec.id, eventId: rec.id, eventTitle: rec.title,
      decision: action, previousStatus: prevStatus, newStatus: action,
      comments: comment, submittedBy: rec.createdBy,
    });
    if (ok) { setDecisionFor(null); setComment(''); }
  };

  const pendingApprovalCount = ev.rows.filter(e => e.approvalStatus === 'Pending Review' && !e.softDeleted).length;
  const active = ev.rows.filter(e => !e.softDeleted && !['Closed', 'Cancelled', 'Completed'].includes(e.status));
  const totalBudget = sum(active as unknown as Record<string, unknown>[], 'budget');
  const stages = Array.from(new Set([...EVENT_STATUSES, ...rows.map(event => event.status || 'Unassigned')]));
  const next30 = active.filter(e => { const d = daysUntil(e.startDate); return d !== null && d >= 0 && d <= 30; });

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>{ctx.selectedEventId ? 'Event Overview' : 'Event Portfolio'}</div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Full event lifecycle — create, approve, plan, execute and close. {pendingApprovalCount > 0 ? `${pendingApprovalCount} awaiting approval.` : 'No events awaiting approval.'}</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }}
            onClick={() => ctx.exportCsv('events', rows, r => ({
              Reference: r.eventNo, Title: r.title, Type: r.type, Status: r.status,
              Approval: r.approvalStatus, Start: r.startDate, End: r.endDate, Venue: r.venue,
              Manager: r.eventManager, Budget: r.budget, Dept: r.dept,
            }))}>Export CSV</button>
          {ctx.isEventsAdmin && !ctx.selectedEventId && <button className="btn-primary" style={{ fontSize: 12, padding: '8px 16px' }} onClick={() => setEditing({})}>+ New Event</button>}
        </div>
      </div>

      {!ctx.selectedEventId && <>
      <div role="group" aria-label="Event portfolio layout" style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <button type="button" className="btn-sm btn-outline" aria-pressed={layout === 'list'} onClick={() => setLayout('list')}>List</button>
        <button type="button" className="btn-sm btn-outline" aria-pressed={layout === 'pipeline'} onClick={() => setLayout('pipeline')}>Pipeline</button>
      </div>
      <div className="stat-grid-4" style={{ marginBottom: 12 }}>
        <Kpi label="Total events" value={ev.rows.filter(e => !e.softDeleted).length} onClick={() => setStatus('')} />
        <Kpi label="Active / upcoming" value={active.length} />
        <Kpi label="Awaiting approval" value={pendingApprovalCount} warn={pendingApprovalCount > 0} onClick={() => ctx.goto('approvals')} />
        <Kpi label="Starting in 30 days" value={next30.length} />
        <Kpi label="Active budget" value={formatMoney(totalBudget)} />
      </div>

      <Toolbar>
        <input className="form-input" style={{ maxWidth: 230 }} placeholder="Search title, reference, venue…" value={search} onChange={e => setSearch(e.target.value)} />
        <select className="form-select" style={{ maxWidth: 170 }} value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {EVENT_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="form-select" style={{ maxWidth: 160 }} value={type} onChange={e => setType(e.target.value)}>
          <option value="">All types</option>
          {EVENT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        <label style={{ fontSize: 12, display: 'flex', gap: 5, alignItems: 'center' }}>
          <input type="checkbox" checked={includeDeleted} onChange={e => setIncludeDeleted(e.target.checked)} /> Include deleted
        </label>
        <span style={{ fontSize: 12, color: 'var(--text-sub)', marginLeft: 'auto' }}>{rows.length} record(s)</span>
      </Toolbar>

      </>}

      {layout === 'pipeline' && !ctx.selectedEventId ? (
        rows.length === 0 ? <p role="status">No events match the current filters.</p> : (
          <div aria-label="Event pipeline" style={{ display: 'flex', overflowX: 'auto', gap: 12, paddingBottom: 8 }}>
            {stages.map(stage => {
              const stageEvents = rows.filter(event => (event.status || 'Unassigned') === stage);
              if (!stageEvents.length) return null;
              return <section key={stage} aria-label={stage} style={{ flex: '0 0 235px', padding: 10, border: '1px solid var(--border)', borderRadius: 10 }}>
                <h3>{stage} ({stageEvents.length})</h3>
                {stageEvents.map(event => (
                  <button type="button" key={event.id} className="btn-sm btn-outline"
                    style={{ display: 'block', width: '100%', height: 'auto', textAlign: 'left', marginBottom: 8, padding: 8 }}
                    onClick={() => event.softDeleted || !ctx.openEvent ? setDetailId(event.id) : ctx.openEvent(event.id)}>
                    <strong>{event.title}</strong><br />
                    <span>{event.startDate || 'Date TBC'} · {event.venue || 'Venue TBC'}</span><br />
                    <span>{event.eventManager || 'Unassigned'}</span>
                  </button>
                ))}
              </section>;
            })}
          </div>
        )
      ) : (
      <div className="table-wrap">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={thStyle}>Reference</th><th style={thStyle}>Event</th><th style={thStyle}>Type</th>
              <th style={thStyle}>Dates</th><th style={thStyle}>Venue</th><th style={thStyle}>Status</th>
              <th style={thStyle}>Approval</th><th style={thStyle}>Budget</th><th style={thStyle}>Manager</th>
            </tr></thead>
            <tbody>
              {rows.length === 0 && <EmptyRow colSpan={9} msg="No events yet. Create the first event to get started." />}
              {rows.map(e => (
                <tr key={e.id} style={{ cursor: 'pointer', opacity: e.softDeleted ? 0.55 : 1 }} onClick={() => setDetailId(e.id)}>
                  <td style={tdStyle}><strong>{e.eventNo || e.id}</strong></td>
                  <td style={tdStyle}>
                    {ctx.openEvent && !ctx.selectedEventId && !e.softDeleted
                      ? <button type="button" className="btn-sm btn-outline" onClick={event => {
                          event.stopPropagation();
                          ctx.openEvent?.(e.id);
                        }}>{e.title}</button>
                      : <div style={{ fontWeight: 600 }}>{e.title}</div>}
                    <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{e.category}{e.dept ? ` · ${e.dept}` : ''}</div>
                  </td>
                  <td style={tdStyle}>{e.type}</td>
                  <td style={tdStyle}>{e.startDate || '—'}{e.endDate && e.endDate !== e.startDate ? <><br /><span style={{ fontSize: 12, color: 'var(--text-sub)' }}>to {e.endDate}</span></> : null}</td>
                  <td style={tdStyle}>{e.venue || '—'}</td>
                  <td style={tdStyle}><span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><span style={{ width: 6, height: 6, borderRadius: '50%', background: eventStatusColor(e.status) }} /><EvBadge s={e.status} /></span></td>
                  <td style={tdStyle}>
                    <EvBadge s={e.approvalStatus || 'Not Submitted'} />
                    {/* Marketing has said yes; the money is still being prepared. */}
                    {e.approvalStatus === 'Pending Review' && e.approvalStage && e.approvalStage !== 'Marketing Review'
                      ? <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{e.approvalStage}</div> : null}
                  </td>
                  <td style={tdStyle}>{formatMoney(Number(e.budget) || 0)}</td>
                  <td style={tdStyle}>{e.eventManager || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      )}

      {detail && (
        <Modal title={`${detail.eventNo} · ${detail.title}`} onClose={() => setDetailId('')} width={860}
          footer={<>
            {ctx.openEvent && !ctx.selectedEventId && !detail.softDeleted && <button type="button" className="btn-primary" onClick={() => ctx.openEvent?.(detail.id)}>Open event workspace</button>}
            {ctx.isEventsAdmin && <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }} onClick={() => { setEditing(detail as unknown as Record<string, unknown>); setDetailId(''); }}>Edit</button>}
            {ctx.isEventsAdmin && !detail.softDeleted && <button className="btn-danger" onClick={() => softDelete(detail)}>Soft delete</button>}
            {ctx.isEventsAdmin && detail.softDeleted && <button className="btn-sm" style={{ background: 'var(--input-bg)' }} onClick={() => restore(detail)}>Restore</button>}
            {(ctx.isEventsAdmin || detail.createdBy === ctx.currentUser?.name) && !detail.softDeleted && (
              <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }}
                onClick={() => duplicate(detail)}>Duplicate as draft</button>
            )}
            {detail.status === 'Submitted for Approval' && detail.approvalStatus === 'Pending Review'
              && detail.approvalStage !== 'Finance Review' && (ctx.isEventsAdmin || detail.createdBy === ctx.currentUser?.name) && (
              <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }}
                onClick={() => withdraw(detail)}>Withdraw submission</button>
            )}
            <button className="btn-cancel" onClick={() => setDetailId('')}>Close</button>
          </>}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
            <EvBadge s={detail.status} /><EvBadge s={detail.approvalStatus || 'Not Submitted'} /><EvBadge s={detail.priority || 'Medium'} />
            {detail.softDeleted ? <span className="badge badge-red">Deleted</span> : null}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(190px,1fr))', gap: 8, fontSize: 12, marginBottom: 12 }}>
            <div style={{ gridColumn: '1 / -1' }}>{!detail.softDeleted && <EventOverviewFinanceCards eventId={detail.id} />}</div>
            <div><strong>Type</strong><br />{detail.type} / {detail.category}</div>
            <div><strong>Dates</strong><br />{detail.startDate} {detail.startTime} → {detail.endDate} {detail.endTime}</div>
            <div><strong>Venue</strong><br />{detail.venue || '—'} ({detail.format || 'Physical'})</div>
            <div><strong>Capacity</strong><br />{detail.expectedCapacity || 0} expected / {detail.maxCapacity || 0} max</div>
            <div><strong>Budget</strong><br />{formatMoney(Number(detail.budget) || 0)} · {detail.budgetOwner || '—'}</div>
            <div><strong>Manager</strong><br />{detail.eventManager || '—'}</div>
            <div><strong>Organizer</strong><br />{detail.organizer || '—'}</div>
            <div><strong>Department</strong><br />{detail.dept || '—'}</div>
            <div><strong>Created</strong><br />{detail.createdDate} · {detail.createdBy}</div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Panel title="Description & objectives">{detail.description || '—'}<br /><br /><strong>Objectives:</strong> {detail.objectives || '—'}</Panel>
            <Panel title="Operational summary">
              <div style={{ fontSize: 12, lineHeight: 1.7 }}>
                <div>Tasks: {tasks.rows.filter(t => t.eventId === detail.id).length} ({tasks.rows.filter(t => t.eventId === detail.id && t.status === 'Completed').length} completed)</div>
                <div>Milestones: {milestones.rows.filter(m => m.eventId === detail.id).length}</div>
                <div>Budget lines: {budgets.rows.filter(b => b.eventId === detail.id).length}</div>
                <div>Equipment: {(detail.equipment || []).join(', ') || '—'}</div>
                <div>Permits: {(detail.requiredPermits || []).join(', ') || '—'}</div>
              </div>
            </Panel>
          </div>

          <ApprovalTrail event={detail} approvals={ctx.datasets.approvals.rows
            .filter(row => row.eventId === detail.id)
            .sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)))} />

          <div style={{ marginTop: 10, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {/* While Marketing still has to decide, the lifecycle cannot move
                forward - the server refuses it, so it is not offered here. */}
            {(ctx.isEventsAdmin || detail.createdBy === ctx.currentUser?.name) && (NEXT[detail.status] || [])
              .filter(next => !(detail.approvalStatus === 'Pending Review' && next === 'Planning'))
              .map(n => (
                <button key={n} className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }} onClick={() => transition(detail, n)}>→ {n}</button>
              ))}
            {detail.status === 'Submitted for Approval' && detail.approvalStatus === 'Pending Review' && (
              ctx.canDecideEvent(detail.createdBy || detail.eventManager) ? (
                <>
                  <button className="btn-submit" style={{ fontSize: 12 }} onClick={() => setDecisionFor({ ev: detail, action: 'Approved' })}>Approve</button>
                  <button className="btn-danger" style={{ fontSize: 12 }} onClick={() => setDecisionFor({ ev: detail, action: 'Rejected' })}>Reject</button>
                  <button className="btn-sm" style={{ background: 'var(--accent-lt)', color: 'var(--desert-sunset)' }} onClick={() => setDecisionFor({ ev: detail, action: 'Returned for Revision' })}>Return for revision</button>
                </>
              ) : <span style={{ fontSize: 12, color: 'var(--text-sub)', alignSelf: 'center' }}>
                {ctx.canApproveEvent ? 'You submitted this event - the Marketing Manager decides on it.'
                  : 'Awaiting the Marketing Manager’s decision.'}
              </span>
            )}
          </div>
        </Modal>
      )}

      {editing && (
        <RecordForm
          title={editing.id ? `Edit ${String(editing.eventNo || editing.title)}` : 'Create event'}
          fields={FIELDS}
          initial={{
            ...editing,
            /* The creator is the Event Manager by default, so coordinator
               rights (LPO / cash advance) follow the event automatically. */
            eventManager: String(editing.eventManager || ctx.currentUser?.name || ''),
            owner: String(editing.owner || ctx.currentUser?.name || ''),
            dept: String(editing.dept || ctx.currentUser?.dept || ''),
            equipment: Array.isArray(editing.equipment) ? (editing.equipment as string[]).join(', ') : String(editing.equipment || ''),
            requiredPermits: Array.isArray(editing.requiredPermits) ? (editing.requiredPermits as string[]).join(', ') : String(editing.requiredPermits || ''),
          }}
          onSubmit={save}
          onClose={() => setEditing(null)}
          submitLabel={editing.id ? 'Save changes' : 'Create event'}
          width={820}
        />
      )}

      {decisionFor && (
        <Modal title={`${decisionFor.action} — ${decisionFor.ev.title}`} onClose={() => { setDecisionFor(null); setComment(''); }} width={460}
          footer={<>
            <button className="btn-cancel" onClick={() => { setDecisionFor(null); setComment(''); }}>Cancel</button>
            <button className={decisionFor.action === 'Rejected' ? 'btn-danger' : 'btn-submit'} onClick={() => applyDecision(decisionFor.ev, decisionFor.action)}>Confirm {decisionFor.action}</button>
          </>}>
          <p style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 0 }}>
            Segregation of duties is enforced server-side — you cannot decide on a record you created or own.
          </p>
          <label className="form-label">Comments</label>
          <textarea className="form-input" style={{ minHeight: 70, width: '100%' }} value={comment} onChange={e => setComment(e.target.value)} placeholder="Decision rationale (recorded in the immutable approval trail)" />
        </Modal>
      )}
    </div>
  );
}
