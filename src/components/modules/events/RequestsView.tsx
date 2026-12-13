/*
 * Event requests — intake requests raised by departments. Requests are
 * reviewed, approved (with segregation of duties) and converted into an event
 * in the portfolio. Persisted to `event_requests`.
 */
'use client';
import { EventOverviewFinanceCards } from '../EventFinance';
import { apiJson } from '@/lib/api-client';
import React, { useMemo, useState } from 'react';
import {
  useEvents, EvBadge, RecordForm, Modal, Toolbar, Kpi, EmptyRow, useDecision,
  thStyle, tdStyle, formatMoney, nextRef, uid, nowStr, daysUntil,
  EVENT_TYPES, EVENT_CATEGORIES, EVENT_PRIORITIES, REQUEST_STATUSES,
} from './shared';
import type { EventRequest, EventRecord } from './shared';

const FIELDS = [
  { key: 'title', label: 'Request title', type: 'text' as const, required: true, span: 2 as const },
  { key: 'type', label: 'Event type', type: 'select' as const, options: EVENT_TYPES, required: true },
  { key: 'category', label: 'Category', type: 'select' as const, options: EVENT_CATEGORIES },
  { key: 'requestedBy', label: 'Requested by', type: 'text' as const, required: true },
  { key: 'requesterEmail', label: 'Requester email', type: 'email' as const },
  { key: 'dept', label: 'Department', type: 'text' as const },
  { key: 'preferredDate', label: 'Preferred date', type: 'date' as const },
  { key: 'expectedAttendees', label: 'Expected attendees', type: 'number' as const },
  { key: 'estimatedBudget', label: 'Estimated budget (AED)', type: 'money' as const },
  { key: 'priority', label: 'Priority', type: 'select' as const, options: EVENT_PRIORITIES },
  { key: 'description', label: 'Description & requirements', type: 'textarea' as const },
];

export default function RequestsView() {
  const ctx = useEvents();
  const ds = ctx.datasets.requests;
  const events = ctx.datasets.events;
  const decide = useDecision();

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [detail, setDetail] = useState<EventRequest | null>(null);
  const [decisionFor, setDecisionFor] = useState<{ req: EventRequest; action: 'Approved' | 'Rejected' } | null>(null);
  const [comment, setComment] = useState('');

  const rows = useMemo(() => ds.rows
    .filter(r => !status || r.status === status)
    .filter(r => {
      if (!search) return true;
      const q = search.toLowerCase();
      return [r.title, r.requestNo, r.requestedBy, r.dept].some(v => String(v || '').toLowerCase().includes(q));
    })
    .sort((a, b) => String(b.createdDate || '').localeCompare(String(a.createdDate || ''))),
  [ds.rows, search, status]);

  const save = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editing || {};
    const rec: EventRequest = {
      ...(base as unknown as EventRequest),
      ...(data as unknown as EventRequest),
      id: isNew ? uid() : String(data.id),
      requestNo: String(base.requestNo || nextRef(ds.rows as unknown as Record<string, unknown>[], 'requestNo', 'REQ-')),
      status: String(base.status || 'Submitted'),
      decision: String(base.decision || ''),
      reviewedBy: String(base.reviewedBy || ''),
      reviewedDate: String(base.reviewedDate || ''),
      comments: String(base.comments || ''),
      convertedEventId: String(base.convertedEventId || ''),
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
      updatedDate: nowStr(),
    };
    if (isNew) ds.setRows(prev => [rec, ...prev]); else ds.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    ds.pushRow(rec);
    ctx.audit(isNew ? 'Event request created' : 'Event request updated', 'event_requests', rec.id, rec.title);
    if (isNew) ctx.notify('Requests', 'New event request', `${rec.title} was submitted by ${rec.requestedBy || 'a department'}.`, rec.id, 'event_requests');
    ctx.toast(isNew ? 'Request submitted.' : 'Request updated.');
    setEditing(null);
  };

  const setUnderReview = (r: EventRequest) => {
    const patch = { status: 'Under Review', updatedDate: nowStr() };
    ds.setRows(prev => prev.map(x => x.id === r.id ? { ...x, ...patch } : x));
    ds.pushRow({ ...r, ...patch });
    ctx.audit('Request under review', 'event_requests', r.id, r.title);
    ctx.toast('Request marked under review.');
  };

  const applyDecision = (r: EventRequest, action: 'Approved' | 'Rejected') => {
    const ok = decide({
      table: 'event_requests', id: r.id,
      patch: { status: action, decision: action, reviewedBy: ctx.currentUser?.name || '', reviewedDate: nowStr(), comments: comment },
      entity: 'Event request', entityId: r.id, eventTitle: r.title,
      decision: action, previousStatus: r.status, newStatus: action,
      comments: comment, submittedBy: r.createdBy,
      apply: () => {
        const patch = { status: action, decision: action, reviewedBy: ctx.currentUser?.name || '', reviewedDate: nowStr(), comments: comment, updatedDate: nowStr() };
        ds.setRows(prev => prev.map(x => x.id === r.id ? { ...x, ...patch } : x));
        ctx.audit(`Event request ${action.toLowerCase()}`, 'event_requests', r.id, comment);
      },
    });
    if (ok) { setDecisionFor(null); setComment(''); }
  };

  const [converting, setConverting] = useState(false);
  const convert = async (r: EventRequest) => {
    if (converting) return;
    if (!ctx.isEventsAdmin) { ctx.toast('Only event administrators can convert requests.'); return; }
    if (r.status !== 'Approved') { ctx.toast('Only approved requests can be converted into events.'); return; }
    if (r.convertedEventId) { ctx.toast('This request has already been converted.'); return; }
    const title = r.title;
    const now = nowStr();
    const rec: EventRecord = {
      id: uid(),
      eventNo: nextRef(events.rows as unknown as Record<string, unknown>[], 'eventNo', 'EVT-'),
      title, code: '', type: r.type || 'Other', category: r.category || 'Other',
      description: r.description || '', objectives: '',
      organizer: r.dept || '', owner: r.requestedBy || '', dept: r.dept || '',
      priority: r.priority || 'Medium', confidentiality: 'Internal', tags: '', template: '',
      status: 'Draft', approvalStatus: 'Not Submitted',
      startDate: r.preferredDate || '', startTime: '', endDate: r.preferredDate || '', endTime: '',
      timezone: 'Asia/Dubai', venue: '', venueBooking: '', indoorOutdoor: 'Indoor', format: 'Physical',
      expectedCapacity: Number(r.expectedAttendees) || 0, maxCapacity: Number(r.expectedAttendees) || 0,
      setupPeriod: '', dismantlingPeriod: '', backupVenue: '',
      eventManager: ctx.currentUser?.name || '', coordinators: [], responsibleTeams: [],
      milestones: [], agenda: '', operationalSchedule: '', dependencies: [],
      budget: Number(r.estimatedBudget) || 0, budgetCategory: '', costCenter: '', fundingSource: '',
      sponsorshipIncome: 0, expectedRevenue: 0, budgetOwner: r.requestedBy || '',
      staffRequirements: '', equipment: [], furniture: '', avEquipment: '', transport: '',
      catering: '', accommodation: '', security: '', medicalSupport: '', vendors: [],
      requiredPermits: [], safetyPlan: '', riskAssessment: '', insuranceRequirements: '',
      accessibilityRequirements: '', securityRequirements: '', requiredApprovals: [],
      supportingDocuments: [], recurrence: '', multiDay: false,
      createdBy: ctx.currentUser?.name || '', createdDate: now, updatedDate: now,
      updatedBy: ctx.currentUser?.name || '', softDeleted: 0,
    };
    setConverting(true);
    try {
      await apiJson('/api/events?action=convert-request', {
        method: 'POST', body: JSON.stringify({ id: r.id, event: rec }),
      });
    } catch (error) {
      ctx.toast(error instanceof Error ? error.message : 'Could not convert this event request.');
      return;
    } finally { setConverting(false); }
    events.setRows(prev => [rec, ...prev]);
    const patch = { status: 'Converted', convertedEventId: rec.id, updatedDate: now };
    ds.setRows(prev => prev.map(x => x.id === r.id ? { ...x, ...patch } : x));
    ctx.audit('Request converted to event', 'event_requests', r.id, `${r.title} → ${rec.eventNo}`);
    ctx.notify('Requests', 'Request converted', `${r.title} was converted into event ${rec.eventNo}.`, rec.id, 'events');
    ctx.toast(`Converted to event ${rec.eventNo}.`);
    setDetail(null);
  };

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Event Requests</div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Department intake requests. Approved requests convert into the event portfolio.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }} onClick={() => ctx.exportCsv('event-requests', rows, r => ({
            Reference: r.requestNo, Title: r.title, Requester: r.requestedBy, Department: r.dept,
            PreferredDate: r.preferredDate, Attendees: r.expectedAttendees, Budget: r.estimatedBudget,
            Priority: r.priority, Status: r.status, Decision: r.decision,
          }))}>Export CSV</button>
          <button className="btn-primary" style={{ fontSize: 12, padding: '8px 16px' }} onClick={() => setEditing({ requestedBy: ctx.currentUser?.name || '', dept: ctx.currentUser?.dept || '' })}>+ New Request</button>
        </div>
      </div>

      <div className="stat-grid-4" style={{ marginBottom: 12 }}>
        <Kpi label="Total requests" value={ds.rows.length} onClick={() => setStatus('')} />
        {(['Submitted', 'Under Review', 'Approved', 'Converted'] as const).map(st => (
          <Kpi key={st} label={st} value={ds.rows.filter(r => r.status === st).length} onClick={() => setStatus(st)} warn={st === 'Submitted' && ds.rows.some(r => r.status === st)} />
        ))}
      </div>

      <Toolbar>
        <input className="form-input" style={{ maxWidth: 240 }} placeholder="Search requests…" value={search} onChange={e => setSearch(e.target.value)} />
        <select className="form-select" style={{ maxWidth: 180 }} value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {REQUEST_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <span style={{ fontSize: 12, color: 'var(--text-sub)', marginLeft: 'auto' }}>{rows.length} request(s)</span>
      </Toolbar>

      <div className="table-wrap">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={thStyle}>Reference</th><th style={thStyle}>Request</th><th style={thStyle}>Requester</th>
              <th style={thStyle}>Preferred date</th><th style={thStyle}>Est. budget</th><th style={thStyle}>Priority</th>
              <th style={thStyle}>Status</th><th style={thStyle}>Actions</th>
            </tr></thead>
            <tbody>
              {rows.length === 0 && <EmptyRow colSpan={8} msg="No event requests yet." />}
              {rows.map(r => (
                <tr key={r.id}>
                  <td style={tdStyle}><strong>{r.requestNo}</strong></td>
                  <td style={tdStyle}><div style={{ fontWeight: 600, cursor: 'pointer' }} onClick={() => setDetail(r)}>{r.title}</div><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{r.type} · {r.dept}</div></td>
                  <td style={tdStyle}>{r.requestedBy}</td>
                  <td style={tdStyle}>{r.preferredDate || '—'}</td>
                  <td style={tdStyle}>{formatMoney(Number(r.estimatedBudget) || 0)}</td>
                  <td style={tdStyle}><EvBadge s={r.priority || 'Medium'} /></td>
                  <td style={tdStyle}><EvBadge s={r.status} /></td>
                  <td style={tdStyle}>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 12 }} onClick={() => setDetail(r)}>View</button>
                      {(ctx.currentUser?.name === r.requestedBy || ctx.isEventsAdmin) && !['Approved', 'Converted', 'Rejected'].includes(String(r.status)) && (
                        <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 12 }} onClick={() => setEditing(r as unknown as Record<string, unknown>)}>Edit</button>
                      )}
                      {ctx.isEventsAdmin && r.status === 'Submitted' && <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 12 }} onClick={() => setUnderReview(r)}>Review</button>}
                      {ctx.isEventsAdmin && ['Submitted', 'Under Review'].includes(r.status) && <>
                        <button className="btn-sm" style={{ background: 'var(--ocean-lt)', color: 'var(--ocean-blue)', fontSize: 12 }} onClick={() => setDecisionFor({ req: r, action: 'Approved' })}>Approve</button>
                        <button className="btn-sm" style={{ background: 'var(--crit-bg)', color: 'var(--crit)', fontSize: 12 }} onClick={() => setDecisionFor({ req: r, action: 'Rejected' })}>Reject</button>
                      </>}
                      {ctx.isEventsAdmin && r.status === 'Approved' && !r.convertedEventId && (
                        <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)', fontSize: 12 }} onClick={() => convert(r)}>Convert</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {detail && (
        <Modal title={`${detail.requestNo} · ${detail.title}`} onClose={() => setDetail(null)} width={600}
          footer={<>
            {ctx.isEventsAdmin && detail.status === 'Approved' && !detail.convertedEventId && <button className="btn-submit" disabled={converting} onClick={() => void convert(detail)}>Convert to event</button>}
            <button className="btn-cancel" onClick={() => setDetail(null)}>Close</button>
          </>}>
          <EventOverviewFinanceCards requestId={detail.id} />
          <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}><EvBadge s={detail.status} /><EvBadge s={detail.priority || 'Medium'} /></div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12 }}>
            <div><strong>Requester</strong><br />{detail.requestedBy} ({detail.dept || '—'})</div>
            <div><strong>Email</strong><br />{detail.requesterEmail || '—'}</div>
            <div><strong>Preferred date</strong><br />{detail.preferredDate || '—'}{detail.preferredDate ? ` (${daysUntil(detail.preferredDate)} days)` : ''}</div>
            <div><strong>Expected attendees</strong><br />{detail.expectedAttendees || 0}</div>
            <div><strong>Estimated budget</strong><br />{formatMoney(Number(detail.estimatedBudget) || 0)}</div>
            <div><strong>Event type</strong><br />{detail.type} / {detail.category}</div>
            <div style={{ gridColumn: '1 / -1' }}><strong>Description</strong><br />{detail.description || '—'}</div>
            {detail.decision && <div style={{ gridColumn: '1 / -1' }}><strong>Decision</strong><br />{detail.decision} by {detail.reviewedBy || '—'} on {detail.reviewedDate || '—'}<br />{detail.comments || ''}</div>}
            {detail.convertedEventId && <div style={{ gridColumn: '1 / -1' }}><strong>Converted event</strong><br />{detail.convertedEventId}</div>}
          </div>
        </Modal>
      )}

      {editing && (
        <RecordForm title={editing.id ? 'Edit request' : 'New event request'} fields={FIELDS}
          initial={editing} onSubmit={save} onClose={() => setEditing(null)}
          submitLabel={editing.id ? 'Save changes' : 'Submit request'} width={760} />
      )}

      {decisionFor && (
        <Modal title={`${decisionFor.action} — ${decisionFor.req.title}`} onClose={() => { setDecisionFor(null); setComment(''); }} width={440}
          footer={<>
            <button className="btn-cancel" onClick={() => { setDecisionFor(null); setComment(''); }}>Cancel</button>
            <button className={decisionFor.action === 'Rejected' ? 'btn-danger' : 'btn-submit'} onClick={() => applyDecision(decisionFor.req, decisionFor.action)}>Confirm {decisionFor.action}</button>
          </>}>
          <p style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 0 }}>You cannot decide on a request you created or requested.</p>
          <label className="form-label">Comments</label>
          <textarea className="form-input" style={{ minHeight: 70, width: '100%' }} value={comment} onChange={e => setComment(e.target.value)} />
        </Modal>
      )}
    </div>
  );
}
