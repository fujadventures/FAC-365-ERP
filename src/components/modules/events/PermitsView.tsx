/*
 * Permits & licences — permit applications, authority approvals, expiry and
 * renewal tracking per event. Persisted to `event_permits`.
 */
'use client';
import React, { useMemo, useState } from 'react';
import {
  useEvents, EvBadge, RecordForm, Toolbar, Kpi, EmptyRow, Panel,
  thStyle, tdStyle, nextRef, uid, today, nowStr, daysUntil,
  PERMIT_STATUSES,
} from './shared';
import type { EventPermit } from './shared';

const PERMIT_TYPES = [
  'Event Permit', 'Venue Licence', 'Public Gathering', 'Fire Safety Certificate',
  'Temporary Structure', 'Road Closure', 'Noise Permit', 'Alcohol Licence',
  'Food Handling', 'Security Clearance', 'Insurance Certificate', 'Other',
];
const SUBMISSION_STATUSES = ['Not Submitted', 'Submitted', 'Under Review', 'Resubmission Required'];

export default function PermitsView() {
  const ctx = useEvents();
  const ds = ctx.datasets.permits;

  const [eventFilter, setEventFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);

  const eventTitle = (id: string) => ctx.eventOptions.find(e => e.id === id)?.title || id;

  const rows = useMemo(() => ds.rows
    .filter(p => !eventFilter || p.eventId === eventFilter)
    .filter(p => !statusFilter || p.approvalStatus === statusFilter)
    .filter(p => {
      if (!search) return true;
      const q = search.toLowerCase();
      return [p.permitNo, p.permitType, p.issuingAuthority, p.applicationRef, p.responsibleEmployee].some(x => String(x || '').toLowerCase().includes(q));
    })
    .sort((a, b) => String(a.expiryDate || '9999').localeCompare(String(b.expiryDate || '9999'))),
  [ds.rows, eventFilter, statusFilter, search]);

  const approved = ds.rows.filter(p => p.approvalStatus === 'Approved');
  const pending = ds.rows.filter(p => ['Not Applied', 'Applied'].includes(p.approvalStatus));
  const expired = ds.rows.filter(p => p.approvalStatus === 'Expired' || (p.expiryDate && p.expiryDate < today() && p.approvalStatus === 'Approved'));
  const expiring = ds.rows.filter(p => {
    const d = daysUntil(p.expiryDate);
    return d !== null && d >= 0 && d <= 30 && p.approvalStatus === 'Approved';
  });
  const missing = ds.rows.filter(p => p.approvalStatus !== 'Approved' && p.approvalStatus !== 'Rejected');

  const save = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editing || {};
    const eventId = String(data.eventId || base.eventId || '');
    const rec: EventPermit = {
      ...(base as unknown as EventPermit),
      ...(data as unknown as EventPermit),
      id: isNew ? uid() : String(data.id),
      permitNo: String(base.permitNo || nextRef(ds.rows as unknown as Record<string, unknown>[], 'permitNo', 'PMT-')),
      eventId, eventTitle: eventTitle(eventId),
      submissionStatus: String(data.submissionStatus || base.submissionStatus || 'Not Submitted'),
      approvalStatus: String(data.approvalStatus || base.approvalStatus || 'Not Applied'),
      documents: Array.isArray(base.documents) ? base.documents : [],
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
      updatedDate: nowStr(),
    };
    if (isNew) ds.setRows(prev => [rec, ...prev]); else ds.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    ds.pushRow(rec);
    ctx.audit(isNew ? 'Permit record created' : 'Permit record updated', 'event_permits', rec.id, `${rec.permitNo} · ${rec.permitType}`);
    ctx.toast(isNew ? 'Permit record created.' : 'Permit record updated.');
    setEditing(null);
  };

  const setStatus = (p: EventPermit, patch: Partial<EventPermit>, action: string) => {
    const row = { ...p, ...patch, updatedDate: nowStr() };
    ds.setRows(prev => prev.map(x => x.id === p.id ? row : x));
    ds.pushRow(row);
    ctx.audit(action, 'event_permits', p.id, p.permitNo);
    if (patch.approvalStatus === 'Approved') ctx.notify('Permits', 'Permit approved', `${p.permitNo} (${p.permitType}) approved.`, p.id, 'event_permits');
    ctx.toast(`${action}.`);
  };

  const apply = (p: EventPermit) => {
    if (!p.applicationRef) { ctx.toast('Add an application reference before submitting.'); return; }
    setStatus(p, { submissionStatus: 'Submitted', approvalStatus: 'Applied', applicationDate: today() }, 'Permit application submitted');
  };

  const renew = (p: EventPermit) => {
    const next = window.prompt('New expiry date (YYYY-MM-DD):', p.expiryDate || '');
    if (!next) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(next)) { ctx.toast('Enter a valid date in YYYY-MM-DD format.'); return; }
    setStatus(p, { approvalStatus: 'Renewed', expiryDate: next, renewalDate: today(), submissionStatus: 'Submitted' }, `Permit renewed to ${next}`);
  };

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Permits & Licences</div>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Authority applications, approvals, expiry monitoring and renewals.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }}
            onClick={() => ctx.exportCsv('event-permits', rows, p => ({
              Ref: p.permitNo, Event: p.eventTitle, Type: p.permitType, Authority: p.issuingAuthority,
              ApplicationRef: p.applicationRef, Applied: p.applicationDate, Expiry: p.expiryDate,
              Submission: p.submissionStatus, Approval: p.approvalStatus, Owner: p.responsibleEmployee,
            }))}>Export CSV</button>
          <button className="btn-primary" style={{ fontSize: 12, padding: '8px 16px' }}
            onClick={() => setEditing({ eventId: eventFilter || ctx.eventOptions[0]?.id || '', permitType: PERMIT_TYPES[0], approvalStatus: 'Not Applied', submissionStatus: 'Not Submitted', responsibleEmployee: ctx.currentUser?.name || '' })}>+ New Permit</button>
        </div>
      </div>

      <div className="stat-grid-4" style={{ marginBottom: 12 }}>
        <Kpi label="Permits" value={ds.rows.length} />
        <Kpi label="Approved" value={approved.length} />
        <Kpi label="Pending" value={pending.length} warn={pending.length > 0} />
        <Kpi label="Expiring in 30 days" value={expiring.length} warn={expiring.length > 0} />
        <Kpi label="Expired" value={expired.length} warn={expired.length > 0} />
        <Kpi label="Rejected" value={ds.rows.filter(p => p.approvalStatus === 'Rejected').length} />
      </div>

      {(expired.length > 0 || expiring.length > 0) && (
        <div className="badge badge-red" style={{ display: 'block', padding: 8, marginBottom: 8 }}>
          {expiring.length > 0 && `${expiring.length} permit(s) expiring within 30 days. `}
          {expired.length > 0 && `${expired.length} permit(s) expired or past expiry.`}
        </div>
      )}

      <Toolbar>
        <select className="form-select" style={{ maxWidth: 280 }} value={eventFilter} onChange={e => setEventFilter(e.target.value)}>
          <option value="">All events</option>
          {ctx.eventOptions.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
        </select>
        <select className="form-select" style={{ maxWidth: 170 }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">All approval statuses</option>
          {PERMIT_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <input className="form-input" style={{ maxWidth: 220 }} placeholder="Search permits…" value={search} onChange={e => setSearch(e.target.value)} />
      </Toolbar>

      <div className="table-wrap">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={thStyle}>Ref</th><th style={thStyle}>Permit</th><th style={thStyle}>Event</th>
              <th style={thStyle}>Authority</th><th style={thStyle}>Applied</th><th style={thStyle}>Expiry</th>
              <th style={thStyle}>Submission</th><th style={thStyle}>Approval</th><th style={thStyle}>Actions</th>
            </tr></thead>
            <tbody>
              {rows.length === 0 && <EmptyRow colSpan={9} msg="No permits recorded yet." />}
              {rows.map(p => {
                const d = daysUntil(p.expiryDate);
                const isExpired = p.expiryDate && p.expiryDate < today();
                return (
                  <tr key={p.id} style={{ background: isExpired ? 'rgba(184,48,48,0.05)' : undefined }}>
                    <td style={tdStyle}><strong>{p.permitNo}</strong></td>
                    <td style={tdStyle}><div style={{ fontWeight: 600 }}>{p.permitType}</div><div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{p.applicationRef || '—'}</div></td>
                    <td style={tdStyle}>{p.eventTitle || eventTitle(p.eventId)}</td>
                    <td style={tdStyle}>{p.issuingAuthority || '—'}</td>
                    <td style={tdStyle}>{p.applicationDate || '—'}</td>
                    <td style={tdStyle}>{p.expiryDate || '—'}{p.expiryDate && <div style={{ fontSize: 9.5, color: isExpired ? '#A32A22' : d !== null && d <= 30 ? '#B45309' : 'var(--text-sub)' }}>{d === null ? '' : d < 0 ? `${Math.abs(d)}d ago` : `${d}d left`}</div>}</td>
                    <td style={tdStyle}><EvBadge s={p.submissionStatus} /></td>
                    <td style={tdStyle}><EvBadge s={p.approvalStatus} /></td>
                    <td style={tdStyle}>
                      <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                        {(p.approvalStatus === 'Not Applied' || p.approvalStatus === 'Rejected') && <button className="btn-sm" style={{ background: 'var(--ocean-lt)', color: 'var(--ocean-blue)', fontSize: 10 }} onClick={() => apply(p)}>Apply</button>}
                        {p.approvalStatus === 'Applied' && ctx.isEventsAdmin && <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)', fontSize: 10 }} onClick={() => setStatus(p, { approvalStatus: 'Approved', submissionStatus: 'Submitted' }, 'Permit approved')}>Approve</button>}
                        {p.approvalStatus === 'Applied' && ctx.isEventsAdmin && <button className="btn-sm" style={{ background: 'var(--crit-bg)', color: 'var(--crit)', fontSize: 10 }} onClick={() => setStatus(p, { approvalStatus: 'Rejected', submissionStatus: 'Resubmission Required' }, 'Permit rejected')}>Reject</button>}
                        {['Approved', 'Expired', 'Renewed'].includes(p.approvalStatus) && <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 10 }} onClick={() => renew(p)}>Renew</button>}
                        <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 10 }} onClick={() => setEditing(p as unknown as Record<string, unknown>)}>Edit</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div style={{ marginTop: 10 }}>
        <Panel title="Permit compliance">
          <div style={{ fontSize: 10.5, color: 'var(--text-sub)' }}>
            {missing.length === 0 ? 'All permits have an approved authority status.' : `${missing.length} permit(s) are not yet approved. Events cannot move to “Ready for Execution” while required permits are outstanding.`}
            {' '}Expiry warnings are shown 30 days ahead; renewals retain the same reference and history.
          </div>
        </Panel>
      </div>

      {editing && (
        <RecordForm title={editing.id ? 'Edit permit' : 'New permit'} fields={[
          { key: 'eventId', label: 'Event', type: 'select', required: true, span: 2, optionPairs: ctx.eventOptions.map(e => ({ value: e.id, label: e.title })) },
          { key: 'permitType', label: 'Permit type', type: 'select', options: PERMIT_TYPES },
          { key: 'issuingAuthority', label: 'Issuing authority', type: 'text' },
          { key: 'applicationRef', label: 'Application reference', type: 'text' },
          { key: 'applicationDate', label: 'Application date', type: 'date' },
          { key: 'expiryDate', label: 'Expiry date', type: 'date' },
          { key: 'renewalDate', label: 'Renewal date', type: 'date' },
          { key: 'submissionStatus', label: 'Submission status', type: 'select', options: SUBMISSION_STATUSES },
          { key: 'approvalStatus', label: 'Approval status', type: 'select', options: PERMIT_STATUSES },
          { key: 'responsibleEmployee', label: 'Responsible employee', type: 'select', options: ctx.staff, span: 2 },
          { key: 'conditions', label: 'Conditions', type: 'textarea' },
          { key: 'documents', label: 'Document references (comma separated)', type: 'list' },
        ]} initial={{ ...editing }} onSubmit={save} onClose={() => setEditing(null)} submitLabel={editing.id ? 'Save permit' : 'Create permit'} width={700} />
      )}
    </div>
  );
}
