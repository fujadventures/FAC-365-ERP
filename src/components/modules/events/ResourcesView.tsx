/*
 * Equipment & resources plus allocations. Allocation requests validate
 * availability, approvals enforce segregation of duties, and issue/return
 * movements keep the available quantity in sync. Persisted to
 * `event_resources` / `event_resource_allocations`.
 */
'use client';
import React, { useMemo, useState } from 'react';
import {
  useEvents, EvBadge, RecordForm, Toolbar, Kpi, EmptyRow, useDecision,
  thStyle, tdStyle, nextRef, uid, today, nowStr, daysUntil,
  RESOURCE_CATEGORIES, RESOURCE_STATUSES, RESOURCE_TYPES,
} from './shared';
import type { EventResource, ResourceAllocation } from './shared';

type Tab = 'resources' | 'allocations';

export default function ResourcesView() {
  const ctx = useEvents();
  const resources = ctx.datasets.resources;
  const allocations = ctx.datasets.allocations;
  const decide = useDecision();

  const [tab, setTab] = useState<Tab>(ctx.selectedEventId ? 'allocations' : 'resources');
  const [search, setSearch] = useState('');
  const [eventFilter, setEventFilter] = useState('');
  const [editingResource, setEditingResource] = useState<Record<string, unknown> | null>(null);
  const [editingAlloc, setEditingAlloc] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState('');

  const eventTitle = (id: string) => ctx.eventOptions.find(e => e.id === id)?.title || id;
  const resourceName = (id: string) => resources.rows.find(r => r.id === id)?.name || id;

  const rows = useMemo(() => resources.rows
    .filter(r => {
      if (!search) return true;
      const q = search.toLowerCase();
      return [r.name, r.resourceNo, r.category, r.location, r.assetRef].some(x => String(x || '').toLowerCase().includes(q));
    })
    .sort((a, b) => String(a.name).localeCompare(String(b.name))),
  [resources.rows, search]);

  const allocRows = useMemo(() => allocations.rows
    .filter(a => !eventFilter || a.eventId === eventFilter)
    .sort((a, b) => String(a.startDate || '').localeCompare(String(b.startDate || ''))),
  [allocations.rows, eventFilter]);

  const inUse = resources.rows.filter(r => r.status === 'In Use');
  const maintenance = resources.rows.filter(r => r.status === 'Maintenance');
  const overdueReturns = allocRows.filter(a => a.status === 'Issued' && a.endDate && a.endDate < today());
  const activeAllocs = allocRows.filter(a => !['Returned', 'Cancelled', 'Rejected'].includes(a.status));

  const saveResource = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editingResource || {};
    const qty = Number(data.quantity) || 0;
    const rec: EventResource = {
      ...(base as unknown as EventResource),
      ...(data as unknown as EventResource),
      id: isNew ? uid() : String(data.id),
      resourceNo: String(base.resourceNo || nextRef(resources.rows as unknown as Record<string, unknown>[], 'resourceNo', 'RES-')),
      quantity: qty,
      availableQuantity: data.availableQuantity !== undefined ? Number(data.availableQuantity) : (isNew ? qty : Number(base.availableQuantity) || 0),
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
      updatedDate: nowStr(),
    };
    if (isNew) resources.setRows(prev => [rec, ...prev]); else resources.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    resources.pushRow(rec);
    ctx.audit(isNew ? 'Resource created' : 'Resource updated', 'event_resources', rec.id, rec.name);
    ctx.toast(isNew ? 'Resource added.' : 'Resource updated.');
    setEditingResource(null);
  };

  const saveAlloc = (data: Record<string, unknown>) => {
    const resourceId = String(data.resourceId || '');
    const qty = Number(data.quantity) || 0;
    const res = resources.rows.find(r => r.id === resourceId);
    if (!resourceId || qty <= 0) { setErr('Resource and a positive quantity are required.'); return; }
    if (!res) { setErr('Resource not found.'); return; }
    const already = allocations.rows
      .filter(a => a.resourceId === resourceId && !['Returned', 'Cancelled', 'Rejected'].includes(a.status) && a.id !== String(data.id || ''))
      .reduce((s, a) => s + (Number(a.quantity) || 0), 0);
    if (already + qty > (Number(res.availableQuantity) || 0)) {
      setErr(`Insufficient availability: ${res.name} has ${res.availableQuantity || 0} available, ${already} already allocated.`);
      return;
    }
    setErr('');
    const isNew = !data.id;
    const base = editingAlloc || {};
    const eventId = String(data.eventId || '');
    const rec: ResourceAllocation = {
      ...(base as unknown as ResourceAllocation),
      ...(data as unknown as ResourceAllocation),
      id: isNew ? uid() : String(data.id),
      allocationNo: String(base.allocationNo || nextRef(allocations.rows as unknown as Record<string, unknown>[], 'allocationNo', 'ALC-')),
      eventId, eventTitle: eventTitle(eventId),
      resourceId, resourceName: resourceName(resourceId),
      quantity: qty,
      status: String(base.status || 'Requested'),
      approvedBy: String(base.approvedBy || ''),
      issuedBy: String(base.issuedBy || ''),
      issuedDate: String(base.issuedDate || ''),
      returnedBy: String(base.returnedBy || ''),
      returnedDate: String(base.returnedDate || ''),
      conditionOnReturn: String(base.conditionOnReturn || ''),
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
      updatedDate: nowStr(),
    };
    if (isNew) allocations.setRows(prev => [rec, ...prev]); else allocations.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    allocations.pushRow(rec);
    ctx.audit(isNew ? 'Resource allocation requested' : 'Resource allocation updated', 'event_resource_allocations', rec.id, `${rec.resourceName} × ${qty}`);
    ctx.notify('Resources', 'Resource allocation requested', `${qty} × ${rec.resourceName} for ${rec.eventTitle}.`, rec.id, 'event_resource_allocations');
    ctx.toast(isNew ? 'Allocation requested.' : 'Allocation updated.');
    setEditingAlloc(null);
  };

  const decideAlloc = (a: ResourceAllocation, action: 'Approved' | 'Rejected' | 'Returned for Revision') => {
    let status = 'Approved';
    if (action === 'Rejected') status = 'Rejected';
    if (action === 'Returned for Revision') status = 'Requested';
    const ok = decide({
      table: 'event_resource_allocations', id: a.id, patch: { status },
      entity: 'Resource allocation', entityId: a.id, eventId: a.eventId, eventTitle: a.eventTitle,
      decision: action, previousStatus: a.status, newStatus: status, submittedBy: a.createdBy,
      apply: () => {
        allocations.setRows(prev => prev.map(x => x.id === a.id ? { ...x, status, approvedBy: ctx.currentUser?.name || '' } : x));
        ctx.audit(`Resource allocation ${action.toLowerCase()}`, 'event_resource_allocations', a.id, a.resourceName);
      },
    });
    if (ok) ctx.toast(`Allocation ${action.toLowerCase()}.`);
  };

  const issue = (a: ResourceAllocation) => {
    if (!ctx.isEventsAdmin) { ctx.toast('Only event administrators can issue equipment.'); return; }
    const res = resources.rows.find(r => r.id === a.resourceId);
    if (!res) { ctx.toast('Resource not found.'); return; }
    if ((Number(res.availableQuantity) || 0) < (Number(a.quantity) || 0)) { ctx.toast('Not enough available quantity to issue.'); return; }
    const patch = { status: 'Issued', issuedBy: ctx.currentUser?.name || '', issuedDate: nowStr(), updatedDate: nowStr() };
    allocations.setRows(prev => prev.map(x => x.id === a.id ? { ...x, ...patch } : x));
    allocations.pushRow({ ...a, ...patch });
    const newQty = (Number(res.availableQuantity) || 0) - (Number(a.quantity) || 0);
    const resPatch = { availableQuantity: newQty, status: newQty <= 0 ? 'In Use' : res.status, updatedDate: nowStr() };
    resources.setRows(prev => prev.map(x => x.id === res.id ? { ...x, ...resPatch } : x));
    resources.pushRow({ ...res, ...resPatch });
    ctx.audit('Equipment issued', 'event_resource_allocations', a.id, `${a.resourceName} × ${a.quantity}`);
    ctx.notify('Resources', 'Equipment issued', `${a.resourceName} × ${a.quantity} issued for ${a.eventTitle}.`, a.id, 'event_resource_allocations');
    ctx.toast('Equipment issued.');
  };

  const doReturn = (a: ResourceAllocation) => {
    const condition = window.prompt('Condition on return (e.g. good, damaged):', 'Good');
    if (condition === null) return;
    const res = resources.rows.find(r => r.id === a.resourceId);
    if (!res) { ctx.toast('Resource not found.'); return; }
    const patch = {
      status: 'Returned', returnedBy: ctx.currentUser?.name || '', returnedDate: nowStr(),
      conditionOnReturn: condition, updatedDate: nowStr(),
    };
    allocations.setRows(prev => prev.map(x => x.id === a.id ? { ...x, ...patch } : x));
    allocations.pushRow({ ...a, ...patch });
    const newQty = (Number(res.availableQuantity) || 0) + (Number(a.quantity) || 0);
    const resPatch = { availableQuantity: newQty, status: condition.toLowerCase() !== 'good' ? 'Maintenance' : 'Available', updatedDate: nowStr() };
    resources.setRows(prev => prev.map(x => x.id === res.id ? { ...x, ...resPatch } : x));
    resources.pushRow({ ...res, ...resPatch });
    ctx.audit('Equipment returned', 'event_resource_allocations', a.id, `${a.resourceName} · condition: ${condition}`);
    ctx.toast('Equipment returned.');
  };

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Resources & Equipment</div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Equipment register, availability checks and issue/return movements.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }}
            onClick={() => ctx.exportCsv(tab === 'resources' ? 'event-resources' : 'resource-allocations',
              (tab === 'resources' ? rows : allocRows) as unknown as Record<string, unknown>[], (r: Record<string, unknown>): Record<string, string | number> => {
                if (tab === 'resources') { const x = r as unknown as EventResource; return { Ref: x.resourceNo, Name: x.name, Category: x.category, Type: x.type, Qty: x.quantity, Available: x.availableQuantity, Status: x.status, Location: x.location }; }
                const a = r as unknown as ResourceAllocation;
                return { Ref: a.allocationNo, Event: a.eventTitle, Resource: a.resourceName, Qty: a.quantity, From: a.startDate, To: a.endDate, Status: a.status };
              })}>Export CSV</button>
          <button className="btn-primary" style={{ fontSize: 12, padding: '8px 16px' }}
            onClick={() => tab === 'resources' ? setEditingResource({ status: 'Available', type: 'Owned', category: RESOURCE_CATEGORIES[0], quantity: 1, availableQuantity: 1 })
              : setEditingAlloc({ resourceId: resources.rows[0]?.id || '', eventId: ctx.eventOptions[0]?.id || '', status: 'Requested', startDate: today(), quantity: 1 })}>
            {tab === 'resources' ? '+ New Resource' : '+ New Allocation'}
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
        {([['resources', 'Resource register'], ['allocations', 'Allocations']] as [Tab, string][]).map(([id, label]) => (
          <button key={id} className={`tab-btn ${tab === id ? 'active' : ''}`} style={{ padding: '6px 14px', fontSize: 12 }} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      <div className="stat-grid-4" style={{ marginBottom: 12 }}>
        <Kpi label="Resources" value={resources.rows.length} />
        <Kpi label="Available" value={resources.rows.filter(r => r.status === 'Available').length} />
        <Kpi label="In use" value={inUse.length} />
        <Kpi label="In maintenance" value={maintenance.length} warn={maintenance.length > 0} />
        <Kpi label="Active allocations" value={activeAllocs.length} />
        <Kpi label="Overdue returns" value={overdueReturns.length} warn={overdueReturns.length > 0} />
      </div>

      {err && <div className="badge badge-red" style={{ display: 'block', padding: 8, marginBottom: 8 }}>{err}</div>}

      {tab === 'resources' && (
        <>
          <Toolbar>
            <input className="form-input" style={{ maxWidth: 250 }} placeholder="Search resources…" value={search} onChange={e => setSearch(e.target.value)} />
            <span style={{ fontSize: 12, color: 'var(--text-sub)', marginLeft: 'auto' }}>{rows.length} resource(s)</span>
          </Toolbar>
          <div className="table-wrap">
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>
                  <th style={thStyle}>Ref</th><th style={thStyle}>Resource</th><th style={thStyle}>Category</th>
                  <th style={thStyle}>Type</th><th style={thStyle}>Qty</th><th style={thStyle}>Available</th>
                  <th style={thStyle}>Location</th><th style={thStyle}>Condition</th><th style={thStyle}>Status</th><th style={thStyle}>Actions</th>
                </tr></thead>
                <tbody>
                  {rows.length === 0 && <EmptyRow colSpan={10} msg="No resources yet." />}
                  {rows.map(r => (
                    <tr key={r.id}>
                      <td style={tdStyle}><strong>{r.resourceNo}</strong></td>
                      <td style={tdStyle}>{r.name}{r.assetRef ? <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Asset: {r.assetRef}</div> : null}</td>
                      <td style={tdStyle}>{r.category}</td>
                      <td style={tdStyle}>{r.type}</td>
                      <td style={tdStyle}>{r.quantity || 0}</td>
                      <td style={tdStyle}><strong style={{ color: (Number(r.availableQuantity) || 0) === 0 ? '#A32A22' : '#1F6E43' }}>{r.availableQuantity || 0}</strong></td>
                      <td style={tdStyle}>{r.location || '—'}</td>
                      <td style={tdStyle}>{r.condition || '—'}</td>
                      <td style={tdStyle}><EvBadge s={r.status} /></td>
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                          <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 12 }} onClick={() => setEditingResource(r as unknown as Record<string, unknown>)}>Edit</button>
                          <button className="btn-sm" style={{ background: 'var(--ocean-lt)', color: 'var(--ocean-blue)', fontSize: 12 }} onClick={() => { setTab('allocations'); setEditingAlloc({ resourceId: r.id, eventId: ctx.eventOptions[0]?.id || '', status: 'Requested', startDate: today(), quantity: 1 }); }}>Allocate</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'allocations' && (
        <>
          <Toolbar>
            <select className="form-select" style={{ maxWidth: 280 }} value={eventFilter} onChange={e => setEventFilter(e.target.value)}>
              <option value="">All events</option>
              {ctx.eventOptions.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
            </select>
            <span style={{ fontSize: 12, color: 'var(--text-sub)', marginLeft: 'auto' }}>{allocRows.length} allocation(s)</span>
          </Toolbar>
          <div className="table-wrap">
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>
                  <th style={thStyle}>Ref</th><th style={thStyle}>Resource</th><th style={thStyle}>Event</th>
                  <th style={thStyle}>Qty</th><th style={thStyle}>Period</th><th style={thStyle}>Status</th>
                  <th style={thStyle}>Condition on return</th><th style={thStyle}>Actions</th>
                </tr></thead>
                <tbody>
                  {allocRows.length === 0 && <EmptyRow colSpan={8} msg="No allocations yet." />}
                  {allocRows.map(a => {
                    const late = a.status === 'Issued' && a.endDate && a.endDate < today();
                    return (
                      <tr key={a.id} style={{ background: late ? 'rgba(184,48,48,0.05)' : undefined }}>
                        <td style={tdStyle}><strong>{a.allocationNo}</strong></td>
                        <td style={tdStyle}>{a.resourceName || resourceName(a.resourceId)}</td>
                        <td style={tdStyle}>{a.eventTitle || eventTitle(a.eventId)}</td>
                        <td style={tdStyle}>{a.quantity}</td>
                        <td style={tdStyle}>{a.startDate} → {a.endDate || '—'}{late ? <div style={{ color: 'var(--fac-danger)', fontSize: 12 }}>overdue return</div> : null}</td>
                        <td style={tdStyle}><EvBadge s={a.status} /></td>
                        <td style={tdStyle}>{a.conditionOnReturn || '—'}</td>
                        <td style={tdStyle}>
                          <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                            {a.status === 'Requested' && ctx.canApprove && <>
                              <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)', fontSize: 12 }} onClick={() => decideAlloc(a, 'Approved')}>Approve</button>
                              <button className="btn-sm" style={{ background: 'var(--crit-bg)', color: 'var(--crit)', fontSize: 12 }} onClick={() => decideAlloc(a, 'Rejected')}>Reject</button>
                            </>}
                            {a.status === 'Approved' && ctx.isEventsAdmin && <button className="btn-sm" style={{ background: 'var(--ocean-lt)', color: 'var(--ocean-blue)', fontSize: 12 }} onClick={() => issue(a)}>Issue</button>}
                            {a.status === 'Issued' && <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)', fontSize: 12 }} onClick={() => doReturn(a)}>Return</button>}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {editingResource && (
        <RecordForm title={editingResource.id ? 'Edit resource' : 'New resource'} fields={[
          { key: 'name', label: 'Resource name', type: 'text', required: true, span: 2 },
          { key: 'category', label: 'Category', type: 'select', options: RESOURCE_CATEGORIES },
          { key: 'type', label: 'Type', type: 'select', options: RESOURCE_TYPES },
          { key: 'status', label: 'Status', type: 'select', options: RESOURCE_STATUSES },
          { key: 'condition', label: 'Condition', type: 'text' },
          { key: 'quantity', label: 'Total quantity', type: 'number', required: true },
          { key: 'availableQuantity', label: 'Available quantity', type: 'number' },
          { key: 'location', label: 'Storage location', type: 'text' },
          { key: 'assetRef', label: 'Linked asset reference', type: 'text', span: 2, placeholder: 'Reference to the fixed-asset register (no duplicate asset record)' },
          { key: 'notes', label: 'Notes', type: 'textarea' },
        ]} initial={editingResource} onSubmit={saveResource} onClose={() => setEditingResource(null)} submitLabel={editingResource.id ? 'Save resource' : 'Add resource'} width={680} />
      )}

      {editingAlloc && (
        <RecordForm title={editingAlloc.id ? 'Edit allocation' : 'New resource allocation'} fields={[
          { key: 'resourceId', label: 'Resource', type: 'select', required: true, span: 2, optionPairs: resources.rows.map(r => ({ value: r.id, label: `${r.name} — ${r.availableQuantity || 0} available` })) },
          { key: 'eventId', label: 'Event', type: 'select', required: true, span: 2, optionPairs: ctx.eventOptions.map(e => ({ value: e.id, label: e.title })) },
          { key: 'quantity', label: 'Quantity', type: 'number', required: true },
          { key: 'startDate', label: 'From date', type: 'date' },
          { key: 'endDate', label: 'To date', type: 'date' },
          { key: 'notes', label: 'Notes', type: 'textarea' },
        ]} initial={editingAlloc} onSubmit={saveAlloc} onClose={() => { setEditingAlloc(null); setErr(''); }} submitLabel={editingAlloc.id ? 'Save allocation' : 'Request allocation'} width={640} />
      )}
    </div>
  );
}
