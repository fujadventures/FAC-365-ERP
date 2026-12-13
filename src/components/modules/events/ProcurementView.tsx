/*
 * Event procurement — purchase requests raised against event budgets, approved
 * with segregation of duties, then converted into a purchase order reference.
 * The PO reference is the integration point with Finance (no duplicate LPO is
 * created inside the Events module). Persisted to `event_purchase_requests`.
 */
'use client';
import React, { useMemo, useState } from 'react';
import {
  useEvents, EvBadge, RecordForm, Toolbar, Kpi, EmptyRow, Panel, useDecision,
  thStyle, tdStyle, formatMoney, nextRef, uid, today, nowStr,
  BUDGET_CATEGORIES,
} from './shared';
import type { EventPurchaseRequest } from './shared';

const PR_STATUSES = ['Draft', 'Submitted', 'Approved', 'Rejected', 'PO Created'];

export default function ProcurementView() {
  const ctx = useEvents();
  const ds = ctx.datasets.purchaseRequests;
  const budgets = ctx.datasets.budgets;
  const decide = useDecision();

  const [eventFilter, setEventFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);

  const eventTitle = (id: string) => ctx.eventOptions.find(e => e.id === id)?.title || id;

  const rows = useMemo(() => ds.rows
    .filter(p => !eventFilter || p.eventId === eventFilter)
    .filter(p => !statusFilter || p.status === statusFilter)
    .filter(p => {
      if (!search) return true;
      const q = search.toLowerCase();
      return [p.prNo, p.description, p.requestedBy, p.poRef, p.category].some(x => String(x || '').toLowerCase().includes(q));
    })
    .sort((a, b) => String(b.createdDate || '').localeCompare(String(a.createdDate || ''))),
  [ds.rows, eventFilter, statusFilter, search]);

  const pending = rows.filter(p => p.status === 'Submitted');
  const approved = rows.filter(p => ['Approved', 'PO Created'].includes(p.status));
  const poValue = approved.reduce((s, p) => s + (Number(p.estimatedCost) || 0), 0);
  const pendingValue = pending.reduce((s, p) => s + (Number(p.estimatedCost) || 0), 0);

  /** Available budget for the selected event + category (approved budget lines). */
  const availableFor = (eventId: string, category: string): number => {
    const lines = budgets.rows.filter(b => b.eventId === eventId && b.category === category);
    return lines.reduce((s, b) => {
      const plan = Number(b.revised) || Number(b.planned) || 0;
      return s + Math.max(0, plan - (Number(b.committed) || 0));
    }, 0);
  };

  const save = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editing || {};
    const eventId = String(data.eventId || base.eventId || '');
    const category = String(data.category || BUDGET_CATEGORIES[0]);
    const rec: EventPurchaseRequest = {
      ...(base as unknown as EventPurchaseRequest),
      ...(data as unknown as EventPurchaseRequest),
      id: isNew ? uid() : String(data.id),
      prNo: String(base.prNo || nextRef(ds.rows as unknown as Record<string, unknown>[], 'prNo', 'PR-')),
      eventId, eventTitle: eventTitle(eventId),
      category,
      estimatedCost: Number(data.estimatedCost) || 0,
      budgetAvailable: availableFor(eventId, category),
      status: String(base.status || 'Draft'),
      requestedBy: String(data.requestedBy || base.requestedBy || ctx.currentUser?.name || ''),
      requestedDate: String(base.requestedDate || today()),
      approvedBy: String(base.approvedBy || ''),
      approvedDate: String(base.approvedDate || ''),
      poRef: String(base.poRef || ''),
      notes: String(data.notes || base.notes || ''),
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
      updatedDate: nowStr(),
    };
    if (isNew) ds.setRows(prev => [rec, ...prev]); else ds.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    ds.pushRow(rec);
    ctx.audit(isNew ? 'Purchase request created' : 'Purchase request updated', 'event_purchase_requests', rec.id, `${rec.prNo} · ${rec.description}`);
    ctx.toast(isNew ? 'Purchase request created.' : 'Purchase request updated.');
    setEditing(null);
  };

  const submit = (p: EventPurchaseRequest) => {
    const available = availableFor(p.eventId, p.category);
    if (available > 0 && (Number(p.estimatedCost) || 0) > available) {
      ctx.toast(`Blocked: estimated cost exceeds available budget (${formatMoney(available)}).`);
      return;
    }
    const patch = { status: 'Submitted', budgetAvailable: available, requestedDate: today(), updatedDate: nowStr() };
    ds.setRows(prev => prev.map(x => x.id === p.id ? { ...x, ...patch } : x));
    ds.pushRow({ ...p, ...patch });
    ctx.audit('Purchase request submitted', 'event_purchase_requests', p.id, p.prNo);
    ctx.notify('Procurement', 'Purchase request submitted', `${p.prNo} (${formatMoney(Number(p.estimatedCost) || 0)}) awaits approval.`, p.id, 'event_purchase_requests', 'High');
    ctx.toast('Purchase request submitted.');
  };

  const decidePr = (p: EventPurchaseRequest, action: 'Approved' | 'Rejected') => {
    const ok = decide({
      table: 'event_purchase_requests', id: p.id,
      patch: { status: action, approvedDate: today() },
      entity: 'Purchase request', entityId: p.id, eventId: p.eventId, eventTitle: p.eventTitle,
      decision: action, previousStatus: p.status, newStatus: action,
      submittedBy: p.requestedBy || p.createdBy,
      apply: () => {
        const patch = { status: action, approvedBy: ctx.currentUser?.name || '', approvedDate: today(), updatedDate: nowStr() };
        ds.setRows(prev => prev.map(x => x.id === p.id ? { ...x, ...patch } : x));
        ctx.audit(`Purchase request ${action.toLowerCase()}`, 'event_purchase_requests', p.id, p.prNo);
      },
    });
    if (ok) ctx.toast(`Purchase request ${action.toLowerCase()}.`);
  };

  const createPo = (p: EventPurchaseRequest) => {
    if (!ctx.isEventsAdmin) { ctx.toast('Only event administrators can raise purchase orders.'); return; }
    if (p.status !== 'Approved') { ctx.toast('Only approved requests can be converted into a PO.'); return; }
    const poRef = `PO-${nextRef(ds.rows.map(r => ({ poRef: r.poRef })) as unknown as Record<string, unknown>[], 'poRef', 'PO-')}`;
    const patch = { status: 'PO Created', poRef, updatedDate: nowStr() };
    ds.setRows(prev => prev.map(x => x.id === p.id ? { ...x, ...patch } : x));
    ds.pushRow({ ...p, ...patch });
    ctx.audit('Purchase order reference created', 'event_purchase_requests', p.id, `${p.prNo} → ${poRef}`);
    ctx.notify('Procurement', 'Purchase order created', `${poRef} raised for ${p.eventTitle}.`, p.id, 'event_purchase_requests');
    ctx.toast(`Purchase order ${poRef} referenced.`);
  };

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Event Procurement</div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Purchase requests, budget checks and PO references. Finance remains the system of record for LPOs.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }}
            onClick={() => ctx.exportCsv('event-purchase-requests', rows, p => ({
              Ref: p.prNo, Event: p.eventTitle, Description: p.description, Category: p.category,
              EstimatedCost: p.estimatedCost, BudgetAvailable: p.budgetAvailable, Status: p.status,
              RequestedBy: p.requestedBy, PO: p.poRef, ApprovedBy: p.approvedBy,
            }))}>Export CSV</button>
          <button className="btn-primary" style={{ fontSize: 12, padding: '8px 16px' }}
            onClick={() => setEditing({ eventId: eventFilter || ctx.eventOptions[0]?.id || '', category: BUDGET_CATEGORIES[0], status: 'Draft', requestedBy: ctx.currentUser?.name || '' })}>+ New Request</button>
        </div>
      </div>

      <div className="stat-grid-4" style={{ marginBottom: 12 }}>
        <Kpi label="Purchase requests" value={ds.rows.length} />
        <Kpi label="Pending approval" value={pending.length} warn={pending.length > 0} onClick={() => ctx.goto('approvals')} />
        <Kpi label="Pending value" value={formatMoney(pendingValue)} warn={pendingValue > 0} />
        <Kpi label="Approved / PO" value={approved.length} />
        <Kpi label="Committed PO value" value={formatMoney(poValue)} />
        <Kpi label="PO references" value={ds.rows.filter(p => p.poRef).length} />
      </div>

      <Toolbar>
        <select className="form-select" style={{ maxWidth: 280 }} value={eventFilter} onChange={e => setEventFilter(e.target.value)}>
          <option value="">All events</option>
          {ctx.eventOptions.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
        </select>
        <select className="form-select" style={{ maxWidth: 160 }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">All statuses</option>
          {PR_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <input className="form-input" style={{ maxWidth: 210 }} placeholder="Search requests / PO…" value={search} onChange={e => setSearch(e.target.value)} />
      </Toolbar>

      <div className="table-wrap">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={thStyle}>Ref</th><th style={thStyle}>Request</th><th style={thStyle}>Event</th>
              <th style={thStyle}>Estimated</th><th style={thStyle}>Budget available</th><th style={thStyle}>Requested by</th>
              <th style={thStyle}>PO</th><th style={thStyle}>Status</th><th style={thStyle}>Actions</th>
            </tr></thead>
            <tbody>
              {rows.length === 0 && <EmptyRow colSpan={9} msg="No purchase requests yet." />}
              {rows.map(p => {
                const overBudget = p.budgetAvailable > 0 && (Number(p.estimatedCost) || 0) > (Number(p.budgetAvailable) || 0);
                return (
                  <tr key={p.id}>
                    <td style={tdStyle}><strong>{p.prNo}</strong></td>
                    <td style={tdStyle}><div style={{ fontWeight: 600 }}>{p.description}</div><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{p.category}</div></td>
                    <td style={tdStyle}>{p.eventTitle || eventTitle(p.eventId)}</td>
                    <td style={tdStyle}>{formatMoney(Number(p.estimatedCost) || 0)}</td>
                    <td style={tdStyle}>{formatMoney(Number(p.budgetAvailable) || 0)}{overBudget ? <span style={{ color: 'var(--fac-danger)', fontSize: 12 }}> · over budget</span> : null}</td>
                    <td style={tdStyle}>{p.requestedBy || '—'}<div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{p.requestedDate}</div></td>
                    <td style={tdStyle}>{p.poRef || '—'}</td>
                    <td style={tdStyle}><EvBadge s={p.status} /></td>
                    <td style={tdStyle}>
                      <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                        {(p.status === 'Draft' || p.status === 'Rejected') && <button className="btn-sm" style={{ background: 'var(--ocean-lt)', color: 'var(--ocean-blue)', fontSize: 12 }} onClick={() => submit(p)}>Submit</button>}
                        {p.status === 'Submitted' && ctx.canApprove && <>
                          <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)', fontSize: 12 }} onClick={() => decidePr(p, 'Approved')}>Approve</button>
                          <button className="btn-sm" style={{ background: 'var(--crit-bg)', color: 'var(--crit)', fontSize: 12 }} onClick={() => decidePr(p, 'Rejected')}>Reject</button>
                        </>}
                        {p.status === 'Approved' && ctx.isEventsAdmin && <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 12 }} onClick={() => createPo(p)}>Create PO</button>}
                        {p.status !== 'PO Created' && <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 12 }} onClick={() => setEditing(p as unknown as Record<string, unknown>)}>Edit</button>}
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
        <Panel title="Procurement controls">
          <div style={{ fontSize: 12, color: 'var(--text-sub)', lineHeight: 1.7 }}>
            Requests are checked against the approved budget line for the same event/category before submission.
            Approval is server-enforced and blocked for the requester (segregation of duties).
            Raising a PO only records the Finance PO reference — the Events module never creates a second LPO.
          </div>
        </Panel>
      </div>

      {editing && (
        <RecordForm title={editing.id ? 'Edit purchase request' : 'New purchase request'} fields={[
          { key: 'eventId', label: 'Event', type: 'select', required: true, span: 2, optionPairs: ctx.eventOptions.map(e => ({ value: e.id, label: e.title })) },
          { key: 'description', label: 'Description', type: 'text', required: true, span: 2 },
          { key: 'category', label: 'Budget category', type: 'select', options: BUDGET_CATEGORIES },
          { key: 'estimatedCost', label: 'Estimated cost (AED)', type: 'money', required: true },
          { key: 'requestedBy', label: 'Requested by', type: 'text' },
          { key: 'notes', label: 'Justification / notes', type: 'textarea' },
        ]} initial={editing} onSubmit={save} onClose={() => setEditing(null)} submitLabel={editing.id ? 'Save request' : 'Create request'} width={680} />
      )}
    </div>
  );
}
