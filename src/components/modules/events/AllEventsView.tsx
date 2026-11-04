/*
 * Event register / portfolio — full event lifecycle, proposal approval,
 * soft delete, CSV export. All records persist to `events` via /api/data;
 * approval decisions go through the server-enforced /api/events endpoint.
 */
'use client';
import React, { useMemo, useState } from 'react';
import {
  useEvents, EvBadge, RecordForm, Modal, Toolbar, Kpi, EmptyRow, Panel, useDecision,
  thStyle, tdStyle, formatMoney, nextRef, uid, today, nowStr, sum, daysUntil,
  EVENT_TYPES, EVENT_CATEGORIES, EVENT_PRIORITIES, EVENT_CONFIDENTIALITY,
  EVENT_STATUSES, EVENT_APPROVAL_STATUSES, eventStatusColor,
} from './shared';
import type { EventRecord } from './shared';

const FIELDS = [
  { key: 'title', label: 'Event title', type: 'text' as const, required: true, span: 2 as const },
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

const DEFAULT_MILESTONES: { title: string; offset: number }[] = [
  { title: 'Proposal approved', offset: -45 },
  { title: 'Venue confirmed', offset: -35 },
  { title: 'Vendors contracted', offset: -25 },
  { title: 'Permits & insurance approved', offset: -18 },
  { title: 'Registration closed', offset: -7 },
  { title: 'Run sheet finalised', offset: -3 },
  { title: 'Event execution', offset: 0 },
  { title: 'Post-event report', offset: 7 },
];

function offsetDate(base: string, days: number): string {
  const d = base ? new Date(base) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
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
  const [detailId, setDetailId] = useState('');
  const [decisionFor, setDecisionFor] = useState<{ ev: EventRecord; action: 'Approved' | 'Rejected' | 'Returned for Revision' } | null>(null);
  const [comment, setComment] = useState('');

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
      coordinators: Array.isArray(base.coordinators) ? base.coordinators : [],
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
    if (isNew) ctx.notify('Events', 'New event created', `${rec.title} was created as a draft.`, rec.id, 'events');
    ctx.toast(isNew ? 'Event created.' : 'Event updated.');
    setEditing(null);
  };

  const transition = (rec: EventRecord, next: string) => {
    if (next === 'Planning' && rec.approvalStatus !== 'Approved' && rec.status === 'Submitted for Approval') {
      ctx.toast('Approval is required before planning can start.');
      return;
    }
    const patch: Partial<EventRecord> = { status: next, updatedDate: nowStr(), updatedBy: ctx.currentUser?.name || '' };
    if (next === 'Submitted for Approval') {
      patch.approvalStatus = 'Pending Review';
      const pending = {
        id: `EAP-${uid()}`, approvalNo: '', eventId: rec.id, eventTitle: rec.title,
        approver: '', approverRole: '', decision: 'Pending', comments: '',
        timestamp: nowStr(), previousStatus: rec.approvalStatus || 'Not Submitted',
        newStatus: 'Pending Review', createdBy: ctx.currentUser?.username || '', createdDate: nowStr(),
      };
      ctx.datasets.approvals.setRows(prev => [pending, ...prev]);
      ctx.datasets.approvals.pushRow(pending);
      ctx.notify('Approvals', 'Event submitted for approval', `${rec.title} awaits approval.`, rec.id, 'events', 'High');
    }
    ev.setRows(prev => prev.map(x => x.id === rec.id ? { ...x, ...patch } : x));
    ev.pushRow({ ...rec, ...patch });
    ctx.audit(`Event status → ${next}`, 'events', rec.id, rec.title);
    if (next === 'Planning') {
      // Generate the standard planning milestones (only if none exist yet).
      const existing = milestones.rows.filter(m => m.eventId === rec.id);
      if (existing.length === 0) {
        DEFAULT_MILESTONES.forEach((m, i) => {
          const row = {
            id: `MS-${uid()}-${i}`, eventId: rec.id, title: m.title,
            dueDate: offsetDate(rec.startDate, m.offset), status: 'Pending',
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
    if (!ctx.canApprove) { ctx.toast('Your role cannot approve events.'); return; }
    const prevStatus = rec.approvalStatus || 'Pending Review';
    let nextApproval = 'Approved';
    let nextStatus = rec.status;
    if (action === 'Rejected') { nextApproval = 'Rejected'; nextStatus = 'Draft'; }
    if (action === 'Returned for Revision') { nextApproval = 'Returned for Revision'; nextStatus = 'Proposal in Preparation'; }
    if (action === 'Approved') nextStatus = rec.status === 'Submitted for Approval' ? 'Planning' : rec.status;

    const ok = decide({
      table: 'events', id: rec.id,
      patch: { approvalStatus: nextApproval, status: nextStatus },
      entity: 'Event', entityId: rec.id, eventId: rec.id, eventTitle: rec.title,
      decision: action, previousStatus: prevStatus, newStatus: nextApproval,
      comments: comment, submittedBy: rec.createdBy,
      apply: () => {
        const patch = { approvalStatus: nextApproval, status: nextStatus, updatedDate: nowStr() };
        ev.setRows(prev => prev.map(x => x.id === rec.id ? { ...x, ...patch } : x));
        if (action === 'Approved' && nextStatus === 'Planning') {
          const existing = milestones.rows.filter(m => m.eventId === rec.id);
          if (existing.length === 0) {
            DEFAULT_MILESTONES.forEach((m, i) => {
              const row = {
                id: `MS-${uid()}-${i}`, eventId: rec.id, title: m.title,
                dueDate: offsetDate(rec.startDate, m.offset), status: 'Pending',
                owner: rec.eventManager || ctx.currentUser?.name || '', notes: '',
              };
              milestones.setRows(prev => [...prev, row]);
              milestones.pushRow(row);
            });
          }
        }
        ctx.audit(`Event ${action.toLowerCase()}`, 'events', rec.id, comment);
      },
    });
    if (ok) { setDecisionFor(null); setComment(''); }
  };

  const pendingApprovalCount = ev.rows.filter(e => e.approvalStatus === 'Pending Review' && !e.softDeleted).length;
  const active = ev.rows.filter(e => !e.softDeleted && !['Closed', 'Cancelled', 'Completed'].includes(e.status));
  const totalBudget = sum(active as unknown as Record<string, unknown>[], 'budget');
  const next30 = active.filter(e => { const d = daysUntil(e.startDate); return d !== null && d >= 0 && d <= 30; });

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Event Portfolio</div>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Full event lifecycle — create, approve, plan, execute and close. {pendingApprovalCount > 0 ? `${pendingApprovalCount} awaiting approval.` : 'No events awaiting approval.'}</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }}
            onClick={() => ctx.exportCsv('events', rows, r => ({
              Reference: r.eventNo, Title: r.title, Type: r.type, Status: r.status,
              Approval: r.approvalStatus, Start: r.startDate, End: r.endDate, Venue: r.venue,
              Manager: r.eventManager, Budget: r.budget, Dept: r.dept,
            }))}>Export CSV</button>
          {ctx.isEventsAdmin && <button className="btn-primary" style={{ fontSize: 12, padding: '8px 16px' }} onClick={() => setEditing({})}>+ New Event</button>}
        </div>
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
        <label style={{ fontSize: 11, display: 'flex', gap: 5, alignItems: 'center' }}>
          <input type="checkbox" checked={includeDeleted} onChange={e => setIncludeDeleted(e.target.checked)} /> Include deleted
        </label>
        <span style={{ fontSize: 11, color: 'var(--text-sub)', marginLeft: 'auto' }}>{rows.length} record(s)</span>
      </Toolbar>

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
                    <div style={{ fontWeight: 600 }}>{e.title}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{e.category}{e.dept ? ` · ${e.dept}` : ''}</div>
                  </td>
                  <td style={tdStyle}>{e.type}</td>
                  <td style={tdStyle}>{e.startDate || '—'}{e.endDate && e.endDate !== e.startDate ? <><br /><span style={{ fontSize: 10, color: 'var(--text-sub)' }}>to {e.endDate}</span></> : null}</td>
                  <td style={tdStyle}>{e.venue || '—'}</td>
                  <td style={tdStyle}><span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><span style={{ width: 6, height: 6, borderRadius: '50%', background: eventStatusColor(e.status) }} /><EvBadge s={e.status} /></span></td>
                  <td style={tdStyle}><EvBadge s={e.approvalStatus || 'Not Submitted'} /></td>
                  <td style={tdStyle}>{formatMoney(Number(e.budget) || 0)}</td>
                  <td style={tdStyle}>{e.eventManager || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {detail && (
        <Modal title={`${detail.eventNo} · ${detail.title}`} onClose={() => setDetailId('')} width={860}
          footer={<>
            {ctx.isEventsAdmin && <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }} onClick={() => { setEditing(detail as unknown as Record<string, unknown>); setDetailId(''); }}>Edit</button>}
            {ctx.isEventsAdmin && !detail.softDeleted && <button className="btn-danger" onClick={() => softDelete(detail)}>Soft delete</button>}
            {ctx.isEventsAdmin && detail.softDeleted && <button className="btn-sm" style={{ background: 'var(--input-bg)' }} onClick={() => restore(detail)}>Restore</button>}
            <button className="btn-cancel" onClick={() => setDetailId('')}>Close</button>
          </>}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
            <EvBadge s={detail.status} /><EvBadge s={detail.approvalStatus || 'Not Submitted'} /><EvBadge s={detail.priority || 'Medium'} />
            {detail.softDeleted ? <span className="badge badge-red">Deleted</span> : null}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(190px,1fr))', gap: 8, fontSize: 11, marginBottom: 12 }}>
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
              <div style={{ fontSize: 11, lineHeight: 1.7 }}>
                <div>Tasks: {tasks.rows.filter(t => t.eventId === detail.id).length} ({tasks.rows.filter(t => t.eventId === detail.id && t.status === 'Completed').length} completed)</div>
                <div>Milestones: {milestones.rows.filter(m => m.eventId === detail.id).length}</div>
                <div>Budget lines: {budgets.rows.filter(b => b.eventId === detail.id).length}</div>
                <div>Equipment: {(detail.equipment || []).join(', ') || '—'}</div>
                <div>Permits: {(detail.requiredPermits || []).join(', ') || '—'}</div>
              </div>
            </Panel>
          </div>

          <div style={{ marginTop: 10, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(ctx.isEventsAdmin || detail.createdBy === ctx.currentUser?.name) && (NEXT[detail.status] || []).map(n => (
              <button key={n} className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }} onClick={() => transition(detail, n)}>→ {n}</button>
            ))}
            {detail.status === 'Submitted for Approval' && detail.approvalStatus === 'Pending Review' && ctx.canApprove && (
              <>
                <button className="btn-submit" style={{ fontSize: 11 }} onClick={() => setDecisionFor({ ev: detail, action: 'Approved' })}>Approve</button>
                <button className="btn-danger" style={{ fontSize: 11 }} onClick={() => setDecisionFor({ ev: detail, action: 'Rejected' })}>Reject</button>
                <button className="btn-sm" style={{ background: 'var(--accent-lt)', color: 'var(--desert-sunset)' }} onClick={() => setDecisionFor({ ev: detail, action: 'Returned for Revision' })}>Return for revision</button>
              </>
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
          <p style={{ fontSize: 11, color: 'var(--text-sub)', marginTop: 0 }}>
            Segregation of duties is enforced server-side — you cannot decide on a record you created or own.
          </p>
          <label className="form-label">Comments</label>
          <textarea className="form-input" style={{ minHeight: 70, width: '100%' }} value={comment} onChange={e => setComment(e.target.value)} placeholder="Decision rationale (recorded in the immutable approval trail)" />
        </Modal>
      )}
    </div>
  );
}
