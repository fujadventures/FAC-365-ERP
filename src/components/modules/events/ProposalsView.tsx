/*
 * Event proposals — the pre-approval proposal pipeline. Proposals are event
 * records in the Draft / Proposal in Preparation / Submitted stages; approved
 * proposals move into Planning. Approvals enforce segregation of duties.
 */
'use client';
import React, { useMemo, useState } from 'react';
import {
  useEvents, EvBadge, RecordForm, Modal, Toolbar, Kpi, EmptyRow, useDecision,
  thStyle, tdStyle, formatMoney, nextRef, uid, nowStr, daysUntil,
  EVENT_TYPES, EVENT_CATEGORIES, EVENT_PRIORITIES,
} from './shared';
import type { EventRecord } from './shared';

const PROPOSAL_STATUSES = ['Draft', 'Proposal in Preparation', 'Submitted for Approval'];
const STAGES = ['Submitted for Approval', 'Proposal in Preparation', 'Draft'] as const;

const FIELDS = [
  { key: 'title', label: 'Proposal title', type: 'text' as const, required: true, span: 2 as const },
  { key: 'type', label: 'Event type', type: 'select' as const, options: EVENT_TYPES, required: true },
  { key: 'category', label: 'Category', type: 'select' as const, options: EVENT_CATEGORIES },
  { key: 'startDate', label: 'Proposed date', type: 'date' as const, required: true },
  { key: 'endDate', label: 'End date', type: 'date' as const },
  { key: 'venue', label: 'Proposed venue', type: 'text' as const },
  { key: 'expectedCapacity', label: 'Expected attendees', type: 'number' as const },
  { key: 'budget', label: 'Estimated budget (AED)', type: 'money' as const },
  { key: 'expectedRevenue', label: 'Expected revenue', type: 'money' as const },
  { key: 'dept', label: 'Requesting department', type: 'text' as const },
  { key: 'eventManager', label: 'Proposal owner', type: 'text' as const },
  { key: 'priority', label: 'Priority', type: 'select' as const, options: EVENT_PRIORITIES },
  { key: 'description', label: 'Proposal summary', type: 'textarea' as const },
  { key: 'objectives', label: 'Objectives', type: 'textarea' as const },
];

export default function ProposalsView() {
  const ctx = useEvents();
  const ev = ctx.datasets.events;
  const approvals = ctx.datasets.approvals;
  const decide = useDecision();

  const [stage, setStage] = useState<string>('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [detail, setDetail] = useState<EventRecord | null>(null);
  const [decisionFor, setDecisionFor] = useState<{ ev: EventRecord; action: 'Approved' | 'Rejected' | 'Returned for Revision' } | null>(null);
  const [comment, setComment] = useState('');

  const proposals = useMemo(() => ev.rows
    .filter(e => !e.softDeleted && PROPOSAL_STATUSES.includes(e.status))
    .filter(e => !stage || e.status === stage)
    .filter(e => {
      if (!search) return true;
      const q = search.toLowerCase();
      return [e.title, e.eventNo, e.dept, e.eventManager].some(v => String(v || '').toLowerCase().includes(q));
    })
    .sort((a, b) => String(b.createdDate || '').localeCompare(String(a.createdDate || ''))),
  [ev.rows, stage, search]);

  const save = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editing || {};
    const rec: EventRecord = {
      ...(base as unknown as EventRecord),
      ...(data as unknown as EventRecord),
      id: isNew ? uid() : String(data.id),
      eventNo: String(base.eventNo || nextRef(ev.rows as unknown as Record<string, unknown>[], 'eventNo', 'EVT-')),
      code: String(base.code || ''),
      status: 'Proposal in Preparation',
      approvalStatus: 'Not Submitted',
      startTime: '', endTime: '',
      coordinators: [], responsibleTeams: [], dependencies: [], vendors: [],
      equipment: [], supportingDocuments: [], requiredApprovals: [],
      milestones: Array.isArray(base.milestones) ? base.milestones : [],
      multiDay: false, softDeleted: 0,
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
      updatedDate: nowStr(), updatedBy: ctx.currentUser?.name || '',
    };
    if (isNew) ev.setRows(prev => [rec, ...prev]); else ev.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    ev.pushRow(rec);
    ctx.audit(isNew ? 'Proposal created' : 'Proposal updated', 'events', rec.id, rec.title);
    ctx.toast(isNew ? 'Proposal created.' : 'Proposal updated.');
    setEditing(null);
  };

  const submit = (rec: EventRecord) => {
    const patch = { status: 'Submitted for Approval', approvalStatus: 'Pending Review', updatedDate: nowStr() };
    ev.setRows(prev => prev.map(x => x.id === rec.id ? { ...x, ...patch } : x));
    ev.pushRow({ ...rec, ...patch });
    const pending = {
      id: `EAP-${uid()}`, approvalNo: '', eventId: rec.id, eventTitle: rec.title,
      approver: '', approverRole: '', decision: 'Pending', comments: '',
      timestamp: nowStr(), previousStatus: rec.approvalStatus || 'Not Submitted',
      newStatus: 'Pending Review', createdBy: ctx.currentUser?.username || '', createdDate: nowStr(),
    };
    approvals.setRows(prev => [pending, ...prev]); approvals.pushRow(pending);
    ctx.audit('Proposal submitted for approval', 'events', rec.id, rec.title);
    ctx.notify('Approvals', 'Proposal submitted', `${rec.title} is awaiting approval.`, rec.id, 'events', 'High');
    ctx.toast('Proposal submitted for approval.');
  };

  const decideProposal = (rec: EventRecord, action: 'Approved' | 'Rejected' | 'Returned for Revision') => {
    let nextStatus = 'Planning';
    let nextApproval = action;
    if (action === 'Rejected') { nextStatus = 'Draft'; }
    if (action === 'Returned for Revision') { nextStatus = 'Proposal in Preparation'; }
    const ok = decide({
      table: 'events', id: rec.id,
      patch: { status: nextStatus, approvalStatus: nextApproval },
      entity: 'Proposal', entityId: rec.id, eventId: rec.id, eventTitle: rec.title,
      decision: action, previousStatus: rec.approvalStatus || 'Pending Review', newStatus: nextApproval,
      comments: comment, submittedBy: rec.createdBy,
      apply: () => {
        const patch = { status: nextStatus, approvalStatus: nextApproval, updatedDate: nowStr() };
        ev.setRows(prev => prev.map(x => x.id === rec.id ? { ...x, ...patch } : x));
        ctx.audit(`Proposal ${action.toLowerCase()}`, 'events', rec.id, comment);
      },
    });
    if (ok) { setDecisionFor(null); setComment(''); setDetail(null); }
  };

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Event Proposals</div>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Proposal pipeline — draft, submit for approval and transition into planning.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }} onClick={() => ctx.exportCsv('event-proposals', proposals, r => ({
            Reference: r.eventNo, Title: r.title, Type: r.type, Stage: r.status, Approval: r.approvalStatus,
            Date: r.startDate, Budget: r.budget, Owner: r.eventManager, Dept: r.dept,
          }))}>Export CSV</button>
          {ctx.isEventsAdmin && <button className="btn-primary" style={{ fontSize: 12, padding: '8px 16px' }} onClick={() => setEditing({})}>+ New Proposal</button>}
        </div>
      </div>

      <div className="stat-grid-4" style={{ marginBottom: 12 }}>
        <Kpi label="Total proposals" value={proposals.length} onClick={() => setStage('')} />
        {STAGES.map(st => <Kpi key={st} label={st} value={proposals.filter(p => p.status === st).length} onClick={() => setStage(st)} warn={st === 'Submitted for Approval' && proposals.some(p => p.status === st)} />)}
      </div>

      <Toolbar>
        <input className="form-input" style={{ maxWidth: 240 }} placeholder="Search proposals…" value={search} onChange={e => setSearch(e.target.value)} />
        <select className="form-select" style={{ maxWidth: 200 }} value={stage} onChange={e => setStage(e.target.value)}>
          <option value="">All proposal stages</option>
          {STAGES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <span style={{ fontSize: 11, color: 'var(--text-sub)', marginLeft: 'auto' }}>{proposals.length} proposal(s)</span>
      </Toolbar>

      <div className="table-wrap">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={thStyle}>Reference</th><th style={thStyle}>Proposal</th><th style={thStyle}>Type</th>
              <th style={thStyle}>Proposed date</th><th style={thStyle}>Budget</th><th style={thStyle}>Status</th>
              <th style={thStyle}>Approval</th><th style={thStyle}>Owner</th><th style={thStyle}>Actions</th>
            </tr></thead>
            <tbody>
              {proposals.length === 0 && <EmptyRow colSpan={9} msg="No proposals in the pipeline." />}
              {proposals.map(p => {
                const d = daysUntil(p.startDate);
                return (
                  <tr key={p.id}>
                    <td style={tdStyle}><strong>{p.eventNo}</strong></td>
                    <td style={tdStyle}>
                      <div style={{ fontWeight: 600, cursor: 'pointer' }} onClick={() => setDetail(p)}>{p.title}</div>
                      <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{p.category} · {p.dept || '—'}</div>
                    </td>
                    <td style={tdStyle}>{p.type}</td>
                    <td style={tdStyle}>{p.startDate || '—'}{d !== null && <div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{d < 0 ? `${Math.abs(d)} days ago` : `in ${d} days`}</div>}</td>
                    <td style={tdStyle}>{formatMoney(Number(p.budget) || 0)}</td>
                    <td style={tdStyle}><EvBadge s={p.status} /></td>
                    <td style={tdStyle}><EvBadge s={p.approvalStatus || 'Not Submitted'} /></td>
                    <td style={tdStyle}>{p.eventManager || '—'}</td>
                    <td style={tdStyle}>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 10 }} onClick={() => setDetail(p)}>View</button>
                        {(ctx.isEventsAdmin || p.createdBy === ctx.currentUser?.name) && p.status !== 'Submitted for Approval' && (
                          <>
                            <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 10 }} onClick={() => setEditing(p as unknown as Record<string, unknown>)}>Edit</button>
                            <button className="btn-sm" style={{ background: 'var(--ocean-lt)', color: 'var(--ocean-blue)', fontSize: 10 }} onClick={() => submit(p)}>Submit</button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {detail && (
        <Modal title={`${detail.eventNo} · ${detail.title}`} onClose={() => setDetail(null)} width={720}
          footer={<>
            {detail.status === 'Submitted for Approval' && detail.approvalStatus === 'Pending Review' && ctx.canApprove && (
              <>
                <button className="btn-submit" style={{ fontSize: 11 }} onClick={() => setDecisionFor({ ev: detail, action: 'Approved' })}>Approve</button>
                <button className="btn-danger" style={{ fontSize: 11 }} onClick={() => setDecisionFor({ ev: detail, action: 'Rejected' })}>Reject</button>
                <button className="btn-sm" style={{ background: 'var(--accent-lt)', color: 'var(--desert-sunset)' }} onClick={() => setDecisionFor({ ev: detail, action: 'Returned for Revision' })}>Return</button>
              </>
            )}
            <button className="btn-cancel" onClick={() => setDetail(null)}>Close</button>
          </>}>
          <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}><EvBadge s={detail.status} /><EvBadge s={detail.approvalStatus} /><EvBadge s={detail.priority} /></div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 11 }}>
            <div><strong>Type</strong><br />{detail.type} / {detail.category}</div>
            <div><strong>Proposed date</strong><br />{detail.startDate} → {detail.endDate || detail.startDate}</div>
            <div><strong>Venue</strong><br />{detail.venue || '—'}</div>
            <div><strong>Expected attendees</strong><br />{detail.expectedCapacity || 0}</div>
            <div><strong>Estimated budget</strong><br />{formatMoney(Number(detail.budget) || 0)}</div>
            <div><strong>Expected revenue</strong><br />{formatMoney(Number(detail.expectedRevenue) || 0)}</div>
            <div style={{ gridColumn: '1 / -1' }}><strong>Summary</strong><br />{detail.description || '—'}</div>
            <div style={{ gridColumn: '1 / -1' }}><strong>Objectives</strong><br />{detail.objectives || '—'}</div>
          </div>
          <div style={{ marginTop: 10, fontSize: 10.5 }}>
            <strong>Approval trail for this proposal</strong>
            {approvals.rows.filter(a => a.eventId === detail.id).length === 0 ? <div style={{ color: 'var(--text-sub)' }}>No decisions recorded.</div> : (
              <table style={{ width: '100%', marginTop: 4 }}>
                <thead><tr><th style={thStyle}>When</th><th style={thStyle}>Approver</th><th style={thStyle}>Decision</th><th style={thStyle}>Comments</th></tr></thead>
                <tbody>{approvals.rows.filter(a => a.eventId === detail.id).map(a => (
                  <tr key={a.id}><td style={tdStyle}>{a.timestamp}</td><td style={tdStyle}>{a.approver || '—'}</td><td style={tdStyle}><EvBadge s={a.decision} /></td><td style={tdStyle}>{a.comments || '—'}</td></tr>
                ))}</tbody>
              </table>
            )}
          </div>
        </Modal>
      )}

      {editing && (
        <RecordForm title={editing.id ? 'Edit proposal' : 'New event proposal'} fields={FIELDS}
          initial={editing} onSubmit={save} onClose={() => setEditing(null)}
          submitLabel={editing.id ? 'Save changes' : 'Create proposal'} width={760} />
      )}

      {decisionFor && (
        <Modal title={`${decisionFor.action} — ${decisionFor.ev.title}`} onClose={() => { setDecisionFor(null); setComment(''); }} width={440}
          footer={<>
            <button className="btn-cancel" onClick={() => { setDecisionFor(null); setComment(''); }}>Cancel</button>
            <button className={decisionFor.action === 'Rejected' ? 'btn-danger' : 'btn-submit'} onClick={() => decideProposal(decisionFor.ev, decisionFor.action)}>Confirm {decisionFor.action}</button>
          </>}>
          <p style={{ fontSize: 11, color: 'var(--text-sub)', marginTop: 0 }}>Segregation of duties is enforced: a proposal cannot be approved by its creator.</p>
          <label className="form-label">Comments</label>
          <textarea className="form-input" style={{ minHeight: 70, width: '100%' }} value={comment} onChange={e => setComment(e.target.value)} />
        </Modal>
      )}
    </div>
  );
}
