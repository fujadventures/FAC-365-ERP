/*
 * IT service requests — employee-facing catalogue, request workflow
 * (Submitted → Under Review → Pending Approval → Approved/Rejected → Assigned →
 * In Progress → Fulfilled → Closed) and fulfilment: approved requests generate
 * exactly ONE tracked ticket (dedupe via fulfilmentRef).
 */
'use client';
import React, { useMemo, useState } from 'react';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import {
  useIt, ITBadge as B, IT_REQUEST_CATALOGUE, usePaged, thStyle, tdStyle, uid, today, nowStr, nextRef,
} from './shared';
import type { ITRequest } from './shared';
import { requestActions } from '@/lib/it-workflow';
import { saveNewItRecord, useItRecordId } from './shared';
import { useItAssets } from './AssetsView';
import { KnowledgePanel } from './TicketsView';

export default function RequestsView(): React.ReactElement {
  const it = useIt();
  const ds = it.datasets.requests;
  const rows = ds.rows as ITRequest[];
  const isEmployee = !it.isItAdmin;
  const recordId = useItRecordId();
  const [tab, setTab] = useState<'catalogue' | 'my'>(() => recordId || (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('tab') === 'queue') ? 'my' : 'catalogue');
  const [busy, setBusy] = useState(false);
  const [assignee, setAssignee] = useState('');
  const [manageCatalogue, setManageCatalogue] = useState(false);
  const [selectedCatalogue, setSelectedCatalogue] = useState<string | null>(null);
  const [selId, setSelId] = useState<string | null>(recordId || null);

  const scoped = useMemo(() => isEmployee
    ? rows.filter(r => r.requester === (it.currentUser?.name || '') || r.createdBy === it.currentUser?.username)
    : rows,
  [rows, isEmployee, it.currentUser?.name, it.currentUser?.username]);

  const stats = useMemo(() => ({
    newReq: rows.filter(r => r.status === 'Submitted').length,
    pendingApproval: rows.filter(r => r.status === 'Pending Approval').length,
    fulfilment: rows.filter(r => ['Approved', 'Assigned'].includes(r.status)).length,
    inProgress: rows.filter(r => r.status === 'In Progress').length,
    done: rows.filter(r => ['Fulfilled', 'Closed'].includes(r.status)).length,
    overdue: rows.filter(r => !['Closed', 'Fulfilled', 'Cancelled', 'Rejected'].includes(r.status) && r.requiredDate && new Date(r.requiredDate).getTime() < Date.now()).length,
  }), [rows]);

  const sel = rows.find(r => r.id === selId) || null;

  const actions = sel && it.currentUser ? requestActions(it.currentUser, { ...sel }) : [];
  const linkedTicket = sel?.fulfilmentRef ? it.datasets.tickets.rows.find(ticket => ticket.id === sel.fulfilmentRef) : null;
  const advance = async (request: ITRequest, action: string) => {
    setBusy(true);
    const patch = await it.workflow({ kind: 'request', id: request.id, expected: request.status, action, assignee });
    if (patch) ds.setRows(rows => rows.map(row => row.id === request.id ? { ...row, ...patch } : row));
    setBusy(false);
  };
  const catalogueItems = new Map(IT_REQUEST_CATALOGUE.map(name => [name, '']));
  it.datasets.catalogue.rows.forEach(item => {
    if (item.active) catalogueItems.set(item.name, item.description || '');
    else catalogueItems.delete(item.name);
  });

  return (
    <div>
      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(118px, 1fr))', gap: 10, marginBottom: 12 }}>
        <div className="kpi-card" style={{ textAlign: 'center' }}><div className="kpi-value" style={{ fontSize: 18 }}>{stats.newReq}</div><div className="kpi-label">New</div></div>
        <div className="kpi-card" style={{ textAlign: 'center' }}><div className="kpi-value" style={{ fontSize: 18 }}>{stats.pendingApproval}</div><div className="kpi-label">Pending Approval</div></div>
        <div className="kpi-card" style={{ textAlign: 'center' }}><div className="kpi-value" style={{ fontSize: 18 }}>{stats.fulfilment}</div><div className="kpi-label">Awaiting Fulfilment</div></div>
        <div className="kpi-card" style={{ textAlign: 'center' }}><div className="kpi-value" style={{ fontSize: 18 }}>{stats.inProgress}</div><div className="kpi-label">In Progress</div></div>
        <div className="kpi-card" style={{ textAlign: 'center' }}><div className="kpi-value" style={{ fontSize: 18 }}>{stats.done}</div><div className="kpi-label">Completed</div></div>
        <div className="kpi-card" style={{ textAlign: 'center' }}><div className="kpi-value" style={{ fontSize: 18, color: stats.overdue ? '#A32A22' : undefined }}>{stats.overdue}</div><div className="kpi-label">Overdue</div></div>
      </div>

      <div style={{ display: 'flex', gap: 4, marginBottom: 12 }}>
        <button className={`btn-sm ${tab === 'catalogue' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('catalogue')}>Service Catalogue</button>
        <button className={`btn-sm ${tab === 'my' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('my')}>{isEmployee ? 'My Requests' : 'Request Queue'} ({scoped.length})</button>
      </div>

      {tab === 'catalogue' && (
        <div>
          {it.isItAdmin && <button type="button" className="btn-sm" onClick={() => setManageCatalogue(!manageCatalogue)}>{manageCatalogue ? 'Back to request catalogue' : 'Manage catalogue items'}</button>}
          {manageCatalogue && it.isItAdmin ? <KnowledgePanel catalogueOnly /> : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 10 }}>
            {[...catalogueItems].map(([cat, description]) => (
              <div key={cat} className="card" style={{ padding: 12, cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                onClick={() => { setSelectedCatalogue(cat); }}>
                <div style={{ fontWeight: 700, fontSize: 12 }}>{cat}</div>
                <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{description}</div>
              </div>
            ))}
          </div>}
          {selectedCatalogue && (
            <RequestForm
              catalogueItem={selectedCatalogue}
              onClose={() => setSelectedCatalogue(null)}
              onSubmit={async (payload) => {
                try { await saveNewItRecord('it_requests', payload); }
                catch (error) { it.toast(error instanceof Error ? error.message : 'Could not submit the request.'); return; }
                ds.setRows(p => [payload, ...p]);
                it.audit('IT request submitted', 'it_requests', payload.requestNo, payload.type);
                it.notify('IT Request Updates', 'Request submitted', `${payload.requestNo} — ${payload.type}`, payload.requestNo, 'requests');
                it.toast(`Request ${payload.requestNo} submitted — track it under your requests.`);
                setSelectedCatalogue(null);
              }}
            />
          )}
        </div>
      )}

      {tab === 'my' && (
        <div>
          <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }} data-testid="it-requests-table">
            <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
              <th style={thStyle}>Request</th><th style={thStyle}>Type</th><th style={thStyle}>Requester</th>
              <th style={{ ...thStyle, textAlign: 'center' }}>Required</th><th style={{ ...thStyle, textAlign: 'center' }}>Approvals</th>
              <th style={{ ...thStyle, textAlign: 'center' }}>Status</th><th style={{ ...thStyle, textAlign: 'center' }}>Fulfilment</th>
            </tr></thead>
            <tbody>{scoped.map(r => (
              <tr key={r.id} style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer' }} onClick={() => setSelId(r.id)}>
                <td style={{ ...tdStyle, fontWeight: 600 }}><span className="badge" style={{ background: '#13262D', color: '#fff', fontSize: 12, marginRight: 6 }}>{r.requestNo}</span>{r.type}</td>
                <td style={tdStyle}>{r.dept}</td>
                <td style={tdStyle}>{r.requester}</td>
                <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12, color: r.requiredDate && new Date(r.requiredDate).getTime() < Date.now() && !['Fulfilled', 'Closed'].includes(r.status) ? '#A32A22' : undefined }}>
                  {r.requiredDate || '—'}
                </td>
                <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12 }}>
                  {r.managerApproval ? <span style={{ color: '#2E6B4F' }}>Mgr ✓</span> : <span style={{ color: 'var(--text-sub)' }}>Mgr —</span>}
                  {' '}{r.itApproval ? <span style={{ color: '#2E6B4F' }}>IT ✓</span> : <span style={{ color: 'var(--text-sub)' }}>IT —</span>}
                </td>
                <td style={{ ...tdStyle, textAlign: 'center' }}><B s={r.status} /></td>
                <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12 }}>{r.fulfilmentRef || <span style={{ color: 'var(--text-sub)' }}>—</span>}</td>
              </tr>
            ))}</tbody>
          </table></div>
          {scoped.length === 0 && <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-sub)', fontSize: 12 }}>No requests yet — pick a service from the catalogue to raise one.</div>}
        </div>
      )}

      {/* Request detail / workflow */}
      {sel && (
        <div className="modal-overlay" onClick={() => setSelId(null)}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 580, padding: 16, maxHeight: '84vh', overflow: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <strong>{sel.requestNo} — {sel.type}</strong>
              <button style={{ background: 'none', border: 'none', cursor: 'pointer' }} onClick={() => setSelId(null)}>✕</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 14px', fontSize: 12, marginBottom: 10 }}>
              <span style={{ color: 'var(--text-sub)' }}>Requester:</span><span>{sel.requester} ({sel.dept})</span>
              <span style={{ color: 'var(--text-sub)' }}>Item required:</span><span>{sel.requiredItem || '—'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Justification:</span><span>{sel.justification || '—'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Required date:</span><span>{sel.requiredDate || '—'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Estimated cost:</span><span>{sel.estimatedCost ? `AED ${sel.estimatedCost}` : '—'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Related app / asset:</span><span>{sel.relatedApp || '—'} / {sel.relatedAsset ? <a href={'/it/assets?record=' + encodeURIComponent(sel.relatedAsset)}>{sel.relatedAsset}</a> : '—'}</span>
              {sel.fulfilmentRef && <><span style={{ color: 'var(--text-sub)' }}>Fulfilment:</span><span>{sel.fulfilmentType} {sel.fulfilmentRef}</span></>}
            </div>

            {/* Approvals */}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
              <ApprovalChip label="Manager" value={sel.managerApproval} />
              <ApprovalChip label="IT" value={sel.itApproval} />
            </div>
            {sel.fulfilmentRef && <p><a href={'/it/tickets?record=' + encodeURIComponent(sel.fulfilmentRef)}>Open linked ticket {sel.fulfilmentRef}</a>{linkedTicket && <> · {linkedTicket.status}</>}</p>}
            {actions.includes('Create fulfilment ticket') && (
              <label>Technician <select className="form-select" value={assignee} onChange={event => setAssignee(event.target.value)}>
                <option value="">Choose technician</option>
                {it.technicians.map(name => <option key={name}>{name}</option>)}
              </select></label>
            )}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
              {actions.filter(action => action === 'Cancel request' ? linkedTicket?.status === 'Cancelled' : action !== 'Confirm fulfilment' || linkedTicket?.status !== 'Cancelled').map(action => (
                <button key={action} className="btn-sm" disabled={busy ||
                  (action === 'Create fulfilment ticket' && !assignee) ||
                  (action === 'Confirm fulfilment' && (!linkedTicket || !['Resolved', 'Closed'].includes(linkedTicket.status)))}
                  onClick={() => void advance(sel, action)}>{action}</button>
              ))}
            </div>
            {isEmployee && (sel.status === 'Fulfilled' || sel.status === 'Closed') === false && (
              <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>
                Awaiting IT processing. Recent status history is preserved in the audit trail.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ApprovalChip({ label, value }: { label: string; value: { by: string; date: string } | null }) {
  return (
    <div style={{ padding: '6px 10px', borderRadius: 10, fontSize: 12, border: `1px solid ${value ? '#BBF7D0' : 'var(--border)'}`, background: value ? '#F0FDF4' : 'var(--input-bg)' }}>
      <strong>{label}:</strong> {value ? `approved by ${value.by} · ${value.date}` : 'not granted'}
    </div>
  );
}

/* 2050-style guard removed below */
/* requestNo dedupes via the queue's max-scan in the host-provided catalogue order */
function RequestForm({ catalogueItem, onClose, onSubmit }: {
  catalogueItem: string;
  onClose: () => void;
  onSubmit: (r: ITRequest) => Promise<void>;
}) {
  const it = useIt();
  const [f, setF] = useState({
    justification: '', requiredItem: '', estimatedCost: 0, requiredDate: '',
    relatedApp: '', relatedAsset: '', files: [] as Attachment[],
  });
  const assets = useItAssets().rows;
  const [submitting, setSubmitting] = useState(false);
  const valid = f.justification.trim();

  const submit = async () => {
    if (submitting) return;
    setSubmitting(true);
    const requestNo = nextRef((it.datasets.requests.rows as unknown as Record<string, unknown>[]), 'requestNo', 'REQ-');
    const row: ITRequest = {
      id: `ITRQ-${uid()}`, requestNo,
      requester: it.currentUser?.name || '', dept: it.currentUser?.dept || 'Other',
      type: catalogueItem, justification: f.justification, requiredDate: f.requiredDate,
      relatedApp: f.relatedApp, relatedAsset: f.relatedAsset, requiredItem: f.requiredItem,
      estimatedCost: Number(f.estimatedCost) || 0, status: 'Submitted', managerApproval: null,
      itApproval: null, files: f.files, fulfilmentRef: '', fulfilmentType: '',
      dueDate: f.requiredDate, notes: '',
      createdBy: it.currentUser?.username || '', createdDate: today(), updatedDate: nowStr(),
    };
    try { await onSubmit(row); } finally { setSubmitting(false); }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 520 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">Request: {catalogueItem}</div><button className="form-close" onClick={onClose}>✕</button></div>
        <div className="form-body">
          <div className="form-group"><label className="form-label">Business justification *</label>
            <textarea className="form-input" rows={3} value={f.justification} onChange={e => setF({ ...f, justification: e.target.value })} /></div>
          <div className="form-group"><label className="form-label">Specific item / access required</label>
            <input className="form-input" value={f.requiredItem} onChange={e => setF({ ...f, requiredItem: e.target.value })} placeholder="e.g. 16GB RAM upgrade / VPN role 'analyst' / Office licence" /></div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Required by</label>
              <input className="form-input" type="date" value={f.requiredDate} onChange={e => setF({ ...f, requiredDate: e.target.value })} /></div>
            <div className="form-group"><label className="form-label">Estimated cost (AED)</label>
              <input className="form-input" type="number" min={0} value={f.estimatedCost} onChange={e => setF({ ...f, estimatedCost: Number(e.target.value) })} /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Related application</label>
              <input className="form-input" value={f.relatedApp} onChange={e => setF({ ...f, relatedApp: e.target.value })} /></div>
            <div className="form-group"><label className="form-label">Related asset ref</label>
              <input className="form-input" value={f.relatedAsset} onChange={e => setF({ ...f, relatedAsset: e.target.value })} list="it-request-assets" />
              <datalist id="it-request-assets">{assets.map(asset => <option key={asset.id} value={asset.id}>{asset.name} {asset.assetTag || ''}</option>)}</datalist></div>
          </div>
          <div className="form-group"><label className="form-label">Attachments</label>
            <FileUpload files={f.files} setFiles={fn => setF(s => ({ ...s, files: typeof fn === 'function' ? fn(s.files) : fn }))} color="#13262D" /></div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 4 }}>
            Workflow: Submitted → Under Review → Pending Approval → Approved/Rejected → Assigned → In Progress → Fulfilled → Closed. Approved fulfilment generates exactly one tracked ticket.
          </div>
          <div className="form-actions">
            <button className="btn-cancel" onClick={onClose}>Cancel</button>
            <button className="btn-submit" disabled={!valid || submitting} onClick={submit}>Submit Request</button>
          </div>
        </div>
      </div>
    </div>
  );
}

