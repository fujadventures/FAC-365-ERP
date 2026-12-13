/*
 * Event vendors, contracts and quotations. Vendor approval status, contract
 * expiry monitoring and competitive quotation acceptance (segregation of
 * duties enforced on quote decisions).
 */
'use client';
import React, { useMemo, useState } from 'react';
import {
  useEvents, EvBadge, RecordForm, Toolbar, Kpi, EmptyRow, useDecision,
  thStyle, tdStyle, formatMoney, nextRef, uid, today, nowStr, daysUntil,
  EVENT_VENDOR_STATUSES, CONTRACT_STATUSES,
} from './shared';
import type { EventVendor, EventContract, EventQuotation } from './shared';

type Tab = 'vendors' | 'contracts' | 'quotations';
const CATEGORIES = ['Catering', 'AV & Production', 'Venue Services', 'Security', 'Transport', 'Accommodation', 'Printing', 'Entertainment', 'Photography', 'Other'];

export default function VendorsView() {
  const ctx = useEvents();
  const vendors = ctx.datasets.vendors;
  const contracts = ctx.datasets.contracts;
  const quotations = ctx.datasets.quotations;
  const decide = useDecision();

  const [tab, setTab] = useState<Tab>(ctx.selectedEventId ? 'contracts' : 'vendors');
  const [search, setSearch] = useState('');
  const [editingVendor, setEditingVendor] = useState<Record<string, unknown> | null>(null);
  const [editingContract, setEditingContract] = useState<Record<string, unknown> | null>(null);
  const [editingQuote, setEditingQuote] = useState<Record<string, unknown> | null>(null);

  const rows = useMemo(() => vendors.rows
    .filter(v => {
      if (!search) return true;
      const q = search.toLowerCase();
      return [v.name, v.vendorNo, v.serviceCategory, v.contactPerson, v.email].some(x => String(x || '').toLowerCase().includes(q));
    })
    .sort((a, b) => String(a.name).localeCompare(String(b.name))),
  [vendors.rows, search]);

  const eventTitle = (id: string) => ctx.eventOptions.find(e => e.id === id)?.title || id;
  const vendorName = (id: string) => vendors.rows.find(v => v.id === id)?.name || id;
  const expiring = contracts.rows.filter(c => {
    const d = daysUntil(c.endDate);
    return d !== null && d >= 0 && d <= 30 && c.status === 'Active';
  });
  const contractValue = contracts.rows.filter(c => ['Active', 'Renewed'].includes(c.status)).reduce((s, c) => s + (Number(c.value) || 0), 0);
  const pendingQuotes = quotations.rows.filter(q => q.status === 'Pending');

  const saveVendor = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editingVendor || {};
    const rec: EventVendor = {
      ...(base as unknown as EventVendor),
      ...(data as unknown as EventVendor),
      id: isNew ? uid() : String(data.id),
      vendorNo: String(base.vendorNo || nextRef(vendors.rows as unknown as Record<string, unknown>[], 'vendorNo', 'VND-')),
      approvedVendor: data.approvedVendor !== undefined ? (data.approvedVendor ? 1 : 0) : Number(base.approvedVendor || 0),
      performanceRating: Number(data.performanceRating) || 0,
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
      updatedDate: nowStr(),
      contractDocuments: Array.isArray(base.contractDocuments) ? base.contractDocuments : [],
      complianceDocuments: Array.isArray(base.complianceDocuments) ? base.complianceDocuments : [],
    };
    if (isNew) vendors.setRows(prev => [rec, ...prev]); else vendors.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    vendors.pushRow(rec);
    ctx.audit(isNew ? 'Vendor created' : 'Vendor updated', 'event_vendors', rec.id, rec.name);
    ctx.toast(isNew ? 'Vendor added.' : 'Vendor updated.');
    setEditingVendor(null);
  };

  const saveContract = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editingContract || {};
    const vendorId = String(data.vendorId || base.vendorId || '');
    const eventId = String(data.eventId || base.eventId || '');
    const rec: EventContract = {
      ...(base as unknown as EventContract),
      ...(data as unknown as EventContract),
      id: isNew ? uid() : String(data.id),
      contractNo: String(base.contractNo || nextRef(contracts.rows as unknown as Record<string, unknown>[], 'contractNo', 'CTR-')),
      vendorId, vendorName: vendorName(vendorId),
      eventId, eventTitle: eventTitle(eventId),
      status: String(data.status || base.status || 'Draft'),
      documents: Array.isArray(base.documents) ? base.documents : [],
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
      updatedDate: nowStr(),
    };
    if (isNew) contracts.setRows(prev => [rec, ...prev]); else contracts.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    contracts.pushRow(rec);
    ctx.audit(isNew ? 'Contract created' : 'Contract updated', 'event_contracts', rec.id, rec.contractNo);
    ctx.toast(isNew ? 'Contract created.' : 'Contract updated.');
    setEditingContract(null);
  };

  const saveQuote = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editingQuote || {};
    const vendorId = String(data.vendorId || base.vendorId || '');
    const eventId = String(data.eventId || base.eventId || '');
    const rec: EventQuotation = {
      ...(base as unknown as EventQuotation),
      ...(data as unknown as EventQuotation),
      id: isNew ? uid() : String(data.id),
      quotationNo: String(base.quotationNo || nextRef(quotations.rows as unknown as Record<string, unknown>[], 'quotationNo', 'QTN-')),
      vendorId, vendorName: vendorName(vendorId),
      eventId, eventTitle: eventTitle(eventId),
      status: String(base.status || 'Pending'),
      amount: Number(data.amount) || 0,
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
    };
    if (isNew) quotations.setRows(prev => [rec, ...prev]); else quotations.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    quotations.pushRow(rec);
    ctx.audit(isNew ? 'Quotation received' : 'Quotation updated', 'event_quotations', rec.id, rec.quotationNo);
    ctx.toast(isNew ? 'Quotation recorded.' : 'Quotation updated.');
    setEditingQuote(null);
  };

  const decideQuote = (q: EventQuotation, action: 'Approved' | 'Rejected') => {
    const status = action === 'Approved' ? 'Accepted' : 'Rejected';
    const ok = decide({
      table: 'event_quotations', id: q.id, patch: { status },
      entity: 'Quotation', entityId: q.id, eventId: q.eventId, eventTitle: q.eventTitle,
      decision: action, previousStatus: q.status, newStatus: status, submittedBy: q.createdBy,
      apply: () => {
        quotations.setRows(prev => prev.map(x => x.id === q.id ? { ...x, status } : x));
        ctx.audit(`Quotation ${status.toLowerCase()}`, 'event_quotations', q.id, q.quotationNo);
      },
    });
    if (ok) {
      if (action === 'Approved') {
        quotations.setRows(prev => prev.map(x => x.eventId === q.eventId && x.id !== q.id && x.status === 'Pending' ? { ...x, status: 'Rejected' } : x));
        ctx.notify('Vendors', 'Quotation accepted', `${q.quotationNo} accepted for ${q.eventTitle}.`, q.id, 'event_quotations');
      }
      ctx.toast(`Quotation ${status.toLowerCase()}.`);
    }
  };

  const activateContract = (c: EventContract) => {
    if (!ctx.isEventsAdmin) { ctx.toast('Only event administrators can activate contracts.'); return; }
    const status = 'Active';
    contracts.setRows(prev => prev.map(x => x.id === c.id ? { ...x, status } : x));
    contracts.pushRow({ ...c, status });
    ctx.audit('Contract activated', 'event_contracts', c.id, c.contractNo);
    ctx.notify('Vendors', 'Contract activated', `${c.contractNo} with ${c.vendorName} is now active.`, c.id, 'event_contracts');
    ctx.toast('Contract activated.');
  };

  const terminateContract = (c: EventContract) => {
    if (!window.confirm(`Terminate contract ${c.contractNo}?`)) return;
    const status = 'Terminated';
    contracts.setRows(prev => prev.map(x => x.id === c.id ? { ...x, status } : x));
    contracts.pushRow({ ...c, status });
    ctx.audit('Contract terminated', 'event_contracts', c.id, c.contractNo);
    ctx.toast('Contract terminated.');
  };

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Event Vendors & Contracts</div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Approved supplier register, contract lifecycle and quotation comparison.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }}
            onClick={() => ctx.exportCsv(`event-${tab}`, (tab === 'vendors' ? rows : tab === 'contracts' ? contracts.rows : quotations.rows) as unknown as Record<string, unknown>[], (r: Record<string, unknown>): Record<string, string | number> => {
              if (tab === 'vendors') { const v = r as unknown as EventVendor; return { Ref: v.vendorNo, Name: v.name, Category: v.serviceCategory, Status: v.status, Rating: v.performanceRating, InsuranceExpiry: v.insuranceExpiry }; }
              if (tab === 'contracts') { const c = r as unknown as EventContract; return { Ref: c.contractNo, Vendor: c.vendorName, Event: c.eventTitle, Value: c.value, Start: c.startDate, End: c.endDate, Status: c.status }; }
              const q = r as unknown as EventQuotation;
              return { Ref: q.quotationNo, Vendor: q.vendorName, Event: q.eventTitle, Amount: q.amount, ValidUntil: q.validUntil, Status: q.status };
            })}>Export CSV</button>
          <button className="btn-primary" style={{ fontSize: 12, padding: '8px 16px' }}
            onClick={() => tab === 'vendors' ? setEditingVendor({ status: 'Active', serviceCategory: CATEGORIES[0] })
              : tab === 'contracts' ? setEditingContract({ vendorId: vendors.rows[0]?.id || '', eventId: ctx.eventOptions[0]?.id || '', status: 'Draft' })
              : setEditingQuote({ vendorId: vendors.rows[0]?.id || '', eventId: ctx.eventOptions[0]?.id || '', status: 'Pending', validUntil: today() })}>
            {tab === 'vendors' ? '+ New Vendor' : tab === 'contracts' ? '+ New Contract' : '+ New Quotation'}
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
        {([['vendors', 'Vendors'], ['contracts', 'Contracts'], ['quotations', 'Quotations']] as [Tab, string][]).map(([id, label]) => (
          <button key={id} className={`tab-btn ${tab === id ? 'active' : ''}`} style={{ padding: '6px 14px', fontSize: 12 }} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      <div className="stat-grid-4" style={{ marginBottom: 12 }}>
        <Kpi label="Vendors" value={vendors.rows.length} />
        <Kpi label="Active vendors" value={vendors.rows.filter(v => v.status === 'Active').length} />
        <Kpi label="Blacklisted" value={vendors.rows.filter(v => v.status === 'Blacklisted').length} warn={vendors.rows.some(v => v.status === 'Blacklisted')} />
        <Kpi label="Contracts" value={contracts.rows.length} />
        <Kpi label="Contract value" value={formatMoney(contractValue)} />
        <Kpi label="Expiring in 30 days" value={expiring.length} warn={expiring.length > 0} />
        <Kpi label="Pending quotations" value={pendingQuotes.length} warn={pendingQuotes.length > 0} />
      </div>

      {tab === 'vendors' && (
        <>
          <Toolbar>
            <input className="form-input" style={{ maxWidth: 250 }} placeholder="Search vendors…" value={search} onChange={e => setSearch(e.target.value)} />
            <span style={{ fontSize: 12, color: 'var(--text-sub)', marginLeft: 'auto' }}>{rows.length} vendor(s)</span>
          </Toolbar>
          <div className="table-wrap">
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>
                  <th style={thStyle}>Ref</th><th style={thStyle}>Vendor</th><th style={thStyle}>Category</th>
                  <th style={thStyle}>Contact</th><th style={thStyle}>Rating</th><th style={thStyle}>Approved</th>
                  <th style={thStyle}>Insurance expiry</th><th style={thStyle}>Status</th><th style={thStyle}>Actions</th>
                </tr></thead>
                <tbody>
                  {rows.length === 0 && <EmptyRow colSpan={9} msg="No vendors yet." />}
                  {rows.map(v => {
                    const ins = daysUntil(v.insuranceExpiry);
                    return (
                      <tr key={v.id}>
                        <td style={tdStyle}><strong>{v.vendorNo}</strong></td>
                        <td style={tdStyle}><div style={{ fontWeight: 600 }}>{v.name}</div><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{v.email || '—'}</div></td>
                        <td style={tdStyle}>{v.serviceCategory}</td>
                        <td style={tdStyle}>{v.contactPerson || '—'}<div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{v.phone || ''}</div></td>
                        <td style={tdStyle}>{v.performanceRating ? `${v.performanceRating} / 5` : '—'}</td>
                        <td style={tdStyle}>{v.approvedVendor ? <span className="badge badge-green">Yes</span> : <span className="badge badge-gray">No</span>}</td>
                        <td style={tdStyle}>{v.insuranceExpiry || '—'}{ins !== null && ins <= 30 ? <span style={{ color: ins < 0 ? '#A32A22' : '#B45309', fontSize: 12 }}> {ins < 0 ? 'expired' : `${ins}d`}</span> : null}</td>
                        <td style={tdStyle}><EvBadge s={v.status} /></td>
                        <td style={tdStyle}>
                          <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                            <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 12 }} onClick={() => setEditingVendor(v as unknown as Record<string, unknown>)}>Edit</button>
                            {ctx.isEventsAdmin && !v.approvedVendor && v.status !== 'Blacklisted' && <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)', fontSize: 12 }} onClick={() => { const rec = { ...v, approvedVendor: 1 }; vendors.setRows(prev => prev.map(x => x.id === v.id ? rec : x)); vendors.pushRow(rec); ctx.audit('Vendor approved', 'event_vendors', v.id, v.name); ctx.toast('Vendor approved.'); }}>Approve</button>}
                            {ctx.isEventsAdmin && v.status !== 'Blacklisted' && <button className="btn-sm" style={{ background: 'var(--crit-bg)', color: 'var(--crit)', fontSize: 12 }} onClick={() => { if (!window.confirm(`Blacklist ${v.name}?`)) return; const rec = { ...v, status: 'Blacklisted', approvedVendor: 0 }; vendors.setRows(prev => prev.map(x => x.id === v.id ? rec : x)); vendors.pushRow(rec); ctx.audit('Vendor blacklisted', 'event_vendors', v.id, v.name); ctx.toast('Vendor blacklisted.'); }}>Blacklist</button>}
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

      {tab === 'contracts' && (
        <>
          {expiring.length > 0 && <div className="badge badge-gold" style={{ display: 'block', padding: 8, marginBottom: 8 }}>{expiring.length} contract(s) expiring within 30 days.</div>}
          <div className="table-wrap">
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>
                  <th style={thStyle}>Contract #</th><th style={thStyle}>Vendor</th><th style={thStyle}>Event</th>
                  <th style={thStyle}>Value</th><th style={thStyle}>Period</th><th style={thStyle}>Deliverables</th>
                  <th style={thStyle}>Status</th><th style={thStyle}>Actions</th>
                </tr></thead>
                <tbody>
                  {contracts.rows.length === 0 && <EmptyRow colSpan={8} msg="No contracts yet." />}
                  {contracts.rows.map(c => (
                    <tr key={c.id}>
                      <td style={tdStyle}><strong>{c.contractNo}</strong></td>
                      <td style={tdStyle}>{c.vendorName || vendorName(c.vendorId)}</td>
                      <td style={tdStyle}>{c.eventTitle || eventTitle(c.eventId)}</td>
                      <td style={tdStyle}>{formatMoney(Number(c.value) || 0)}</td>
                      <td style={tdStyle}>{c.startDate} → {c.endDate || '—'}{c.renewalDate ? <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>renewal {c.renewalDate}</div> : null}</td>
                      <td style={tdStyle}>{c.deliverables || '—'}</td>
                      <td style={tdStyle}><EvBadge s={c.status} /></td>
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                          <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 12 }} onClick={() => setEditingContract(c as unknown as Record<string, unknown>)}>Edit</button>
                          {ctX(c.status) && ctx.isEventsAdmin && <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)', fontSize: 12 }} onClick={() => activateContract(c)}>Activate</button>}
                          {c.status === 'Active' && <button className="btn-sm" style={{ background: 'var(--crit-bg)', color: 'var(--crit)', fontSize: 12 }} onClick={() => terminateContract(c)}>Terminate</button>}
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

      {tab === 'quotations' && (
        <div className="table-wrap">
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={thStyle}>Quote #</th><th style={thStyle}>Vendor</th><th style={thStyle}>Event</th>
                <th style={thStyle}>Description</th><th style={thStyle}>Amount</th><th style={thStyle}>Valid until</th>
                <th style={thStyle}>Status</th><th style={thStyle}>Actions</th>
              </tr></thead>
              <tbody>
                {quotations.rows.length === 0 && <EmptyRow colSpan={8} msg="No quotations recorded yet." />}
                {quotations.rows.map(q => (
                  <tr key={q.id}>
                    <td style={tdStyle}><strong>{q.quotationNo}</strong></td>
                    <td style={tdStyle}>{q.vendorName || vendorName(q.vendorId)}</td>
                    <td style={tdStyle}>{q.eventTitle || eventTitle(q.eventId)}</td>
                    <td style={tdStyle}>{q.description || '—'}</td>
                    <td style={tdStyle}>{formatMoney(Number(q.amount) || 0)}</td>
                    <td style={tdStyle}>{q.validUntil || '—'}</td>
                    <td style={tdStyle}><EvBadge s={q.status} /></td>
                    <td style={tdStyle}>
                      <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                        {q.status === 'Pending' && ctx.canApprove && <>
                          <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)', fontSize: 12 }} onClick={() => decideQuote(q, 'Approved')}>Accept</button>
                          <button className="btn-sm" style={{ background: 'var(--crit-bg)', color: 'var(--crit)', fontSize: 12 }} onClick={() => decideQuote(q, 'Rejected')}>Reject</button>
                        </>}
                        {q.status === 'Pending' && <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 12 }} onClick={() => setEditingQuote(q as unknown as Record<string, unknown>)}>Edit</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editingVendor && (
        <RecordForm title={editingVendor.id ? 'Edit vendor' : 'New vendor'} fields={[
          { key: 'name', label: 'Vendor name', type: 'text', required: true, span: 2 },
          { key: 'serviceCategory', label: 'Service category', type: 'select', options: CATEGORIES },
          { key: 'status', label: 'Status', type: 'select', options: EVENT_VENDOR_STATUSES },
          { key: 'contactPerson', label: 'Contact person', type: 'text' },
          { key: 'email', label: 'Email', type: 'email' },
          { key: 'phone', label: 'Phone', type: 'text' },
          { key: 'performanceRating', label: 'Performance rating (0–5)', type: 'number' },
          { key: 'insuranceExpiry', label: 'Insurance expiry', type: 'date' },
          { key: 'documentExpiry', label: 'Compliance document expiry', type: 'date' },
          { key: 'serviceHistory', label: 'Service history', type: 'textarea' },
        ]} initial={editingVendor} onSubmit={saveVendor} onClose={() => setEditingVendor(null)} submitLabel={editingVendor.id ? 'Save vendor' : 'Add vendor'} width={680} />
      )}

      {editingContract && (
        <RecordForm title={editingContract.id ? 'Edit contract' : 'New contract'} fields={[
          { key: 'vendorId', label: 'Vendor', type: 'select', required: true, span: 2, optionPairs: vendors.rows.map(v => ({ value: v.id, label: v.name })) },
          { key: 'eventId', label: 'Event', type: 'select', required: true, span: 2, optionPairs: ctx.eventOptions.map(e => ({ value: e.id, label: e.title })) },
          { key: 'deliverables', label: 'Deliverables', type: 'textarea' },
          { key: 'startDate', label: 'Start date', type: 'date' },
          { key: 'endDate', label: 'End date', type: 'date' },
          { key: 'renewalDate', label: 'Renewal date', type: 'date' },
          { key: 'value', label: 'Contract value (AED)', type: 'money' },
          { key: 'status', label: 'Status', type: 'select', options: CONTRACT_STATUSES },
          { key: 'paymentMilestones', label: 'Payment milestones', type: 'textarea' },
        ]} initial={editingContract} onSubmit={saveContract} onClose={() => setEditingContract(null)} submitLabel={editingContract.id ? 'Save contract' : 'Create contract'} width={680} />
      )}

      {editingQuote && (
        <RecordForm title={editingQuote.id ? 'Edit quotation' : 'New quotation'} fields={[
          { key: 'vendorId', label: 'Vendor', type: 'select', required: true, span: 2, optionPairs: vendors.rows.map(v => ({ value: v.id, label: v.name })) },
          { key: 'eventId', label: 'Event', type: 'select', required: true, span: 2, optionPairs: ctx.eventOptions.map(e => ({ value: e.id, label: e.title })) },
          { key: 'description', label: 'Scope / description', type: 'textarea' },
          { key: 'amount', label: 'Quoted amount (AED)', type: 'money', required: true },
          { key: 'validUntil', label: 'Valid until', type: 'date' },
        ]} initial={editingQuote} onSubmit={saveQuote} onClose={() => setEditingQuote(null)} submitLabel={editingQuote.id ? 'Save quotation' : 'Record quotation'} width={620} />
      )}
    </div>
  );
}

function ctX(status: string): boolean {
  return status === 'Draft' || status === 'Expired';
}
