/*
 * Event expenses — expense capture, approval (server-enforced segregation of
 * duties) and payment recording. Approving an expense updates the matching
 * event budget line's actual spend. No payment gateway is simulated: this is a
 * reconciliation ledger (invoice reference + recorded payment).
 */
'use client';
import React, { useMemo, useState } from 'react';
import {
  useEvents, EvBadge, RecordForm, Modal, Toolbar, Kpi, EmptyRow, Panel, useDecision,
  thStyle, tdStyle, formatMoney, nextRef, uid, today, nowStr,
  BUDGET_CATEGORIES,
} from './shared';
import type { EventExpense } from './shared';

const PAY_STATUSES = ['Pending', 'Partially Paid', 'Paid'];

export default function ExpensesView() {
  const ctx = useEvents();
  const ds = ctx.datasets.expenses;
  const budgets = ctx.datasets.budgets;
  const vendors = ctx.datasets.vendors;
  const decide = useDecision();

  const [eventFilter, setEventFilter] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [payFor, setPayFor] = useState<EventExpense | null>(null);
  const [payAmount, setPayAmount] = useState('0');
  const [invoice, setInvoice] = useState('');

  const eventTitle = (id: string) => ctx.eventOptions.find(e => e.id === id)?.title || id;

  const rows = useMemo(() => ds.rows
    .filter(e => !eventFilter || e.eventId === eventFilter)
    .filter(e => !statusFilter || e.paymentStatus === statusFilter)
    .filter(e => {
      if (!search) return true;
      const q = search.toLowerCase();
      return [e.description, e.expenseNo, e.vendorName, e.invoiceRef, e.category].some(x => String(x || '').toLowerCase().includes(q));
    })
    .sort((a, b) => String(b.createdDate || '').localeCompare(String(a.createdDate || ''))),
  [ds.rows, eventFilter, statusFilter, search]);

  const total = rows.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const paid = rows.reduce((s, e) => s + (Number(e.paidAmount) || 0), 0);
  const pendingApproval = rows.filter(e => !e.approvedBy);
  const pendingPayment = rows.filter(e => e.paymentStatus !== 'Paid');
  const overduePayment = pendingPayment.filter(e => e.createdDate && e.createdDate.slice(0, 10) < today());

  const save = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editing || {};
    const eventId = String(data.eventId || base.eventId || '');
    const vendorId = String(data.vendorId || '');
    const rec: EventExpense = {
      ...(base as unknown as EventExpense),
      ...(data as unknown as EventExpense),
      id: isNew ? uid() : String(data.id),
      expenseNo: String(base.expenseNo || nextRef(ds.rows as unknown as Record<string, unknown>[], 'expenseNo', 'EXP-')),
      eventId, eventTitle: eventTitle(eventId),
      vendorId,
      vendorName: vendorId ? (vendors.rows.find(v => v.id === vendorId)?.name || String(data.vendorName || '')) : String(data.vendorName || ''),
      amount: Number(data.amount) || 0,
      paidAmount: Number(base.paidAmount) || 0,
      paymentStatus: String(base.paymentStatus || 'Pending'),
      approvedBy: String(base.approvedBy || ''),
      approvedDate: String(base.approvedDate || ''),
      attachments: Array.isArray(base.attachments) ? base.attachments : [],
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
      updatedDate: nowStr(),
    };
    if (isNew) ds.setRows(prev => [rec, ...prev]); else ds.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    ds.pushRow(rec);
    ctx.audit(isNew ? 'Expense recorded' : 'Expense updated', 'event_expenses', rec.id, `${rec.expenseNo} · ${rec.description}`);
    if (isNew) ctx.notify('Expenses', 'Expense recorded', `${formatMoney(rec.amount)} recorded for ${rec.eventTitle}.`, rec.id, 'event_expenses');
    ctx.toast(isNew ? 'Expense recorded.' : 'Expense updated.');
    setEditing(null);
  };

  const decideExpense = (e: EventExpense, action: 'Approved' | 'Rejected') => {
    const ok = decide({
      table: 'event_expenses', id: e.id, patch: { approvedDate: today() },
      entity: 'Expense', entityId: e.id, eventId: e.eventId, eventTitle: e.eventTitle,
      decision: action, previousStatus: e.approvedBy ? 'Approved' : 'Pending', newStatus: action,
      submittedBy: e.createdBy,
      apply: () => {
        const patch = action === 'Approved'
          ? { approvedBy: ctx.currentUser?.name || '', approvedDate: today(), updatedDate: nowStr() }
          : { approvedBy: '', approvedDate: '', updatedDate: nowStr() };
        ds.setRows(prev => prev.map(x => x.id === e.id ? { ...x, ...patch } : x));
        if (action === 'Approved') {
          // Post to the matching budget line's actual spend.
          const line = budgets.rows.find(b => b.eventId === e.eventId && b.category === e.category);
          if (line) {
            const newActual = (Number(line.actual) || 0) + (Number(e.amount) || 0);
            budgets.setRows(prev => prev.map(x => x.id === line.id ? { ...x, actual: newActual } : x));
            budgets.pushRow({ ...line, actual: newActual });
          }
        }
        ctx.audit(`Expense ${action.toLowerCase()}`, 'event_expenses', e.id, e.expenseNo);
      },
    });
    if (ok) ctx.toast(`Expense ${action.toLowerCase()}.`);
  };

  const recordPayment = () => {
    if (!payFor) return;
    const amount = Number(payAmount);
    if (!Number.isFinite(amount) || amount <= 0) { ctx.toast('Enter a valid payment amount.'); return; }
    if (!invoice.trim()) { ctx.toast('An invoice / receipt reference is required to record a payment.'); return; }
    const newPaid = Math.min(Number(payFor.amount) || 0, (Number(payFor.paidAmount) || 0) + amount);
    const status = newPaid >= (Number(payFor.amount) || 0) ? 'Paid' : 'Partially Paid';
    const rec = {
      ...payFor, paidAmount: newPaid, paymentStatus: status, paymentDate: today(),
      invoiceRef: invoice.trim(), updatedDate: nowStr(),
    };
    ds.setRows(prev => prev.map(x => x.id === payFor.id ? rec : x));
    ds.pushRow(rec);
    ctx.audit('Payment recorded', 'event_expenses', payFor.id, `${formatMoney(amount)} · invoice ${invoice.trim()}`);
    ctx.notify('Expenses', 'Payment recorded', `${formatMoney(amount)} paid for ${payFor.expenseNo}.`, payFor.id, 'event_expenses');
    ctx.toast(`Payment recorded — status ${status}.`);
    setPayFor(null); setPayAmount('0'); setInvoice('');
  };

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Event Expenses</div>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Expense ledger with approval and payment reconciliation. Approved expenses post to the event budget.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }}
            onClick={() => ctx.exportCsv('event-expenses', rows, e => ({
              Ref: e.expenseNo, Event: e.eventTitle, Category: e.category, Description: e.description,
              Amount: e.amount, Paid: e.paidAmount, PaymentStatus: e.paymentStatus, Invoice: e.invoiceRef,
              ApprovedBy: e.approvedBy, Date: e.paymentDate,
            }))}>Export CSV</button>
          <button className="btn-primary" style={{ fontSize: 12, padding: '8px 16px' }} onClick={() => setEditing({ eventId: eventFilter || ctx.eventOptions[0]?.id || '', category: BUDGET_CATEGORIES[0], paymentStatus: 'Pending' })}>+ Record Expense</button>
        </div>
      </div>

      <div className="stat-grid-4" style={{ marginBottom: 12 }}>
        <Kpi label="Expenses" value={rows.length} />
        <Kpi label="Total recorded" value={formatMoney(total)} />
        <Kpi label="Paid" value={formatMoney(paid)} />
        <Kpi label="Outstanding" value={formatMoney(Math.max(0, total - paid))} warn={total - paid > 0} />
        <Kpi label="Awaiting approval" value={pendingApproval.length} warn={pendingApproval.length > 0} onClick={() => ctx.goto('approvals')} />
        <Kpi label="Awaiting payment" value={pendingPayment.length} warn={overduePayment.length > 0} />
      </div>

      <Toolbar>
        <select className="form-select" style={{ maxWidth: 280 }} value={eventFilter} onChange={e => setEventFilter(e.target.value)}>
          <option value="">All events</option>
          {ctx.eventOptions.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
        </select>
        <select className="form-select" style={{ maxWidth: 160 }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">All payment statuses</option>
          {PAY_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <input className="form-input" style={{ maxWidth: 210 }} placeholder="Search expenses / invoice…" value={search} onChange={e => setSearch(e.target.value)} />
      </Toolbar>

      <div className="table-wrap">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={thStyle}>Ref</th><th style={thStyle}>Expense</th><th style={thStyle}>Event</th>
              <th style={thStyle}>Amount</th><th style={thStyle}>Paid</th><th style={thStyle}>Payment</th>
              <th style={thStyle}>Approval</th><th style={thStyle}>Invoice</th><th style={thStyle}>Actions</th>
            </tr></thead>
            <tbody>
              {rows.length === 0 && <EmptyRow colSpan={9} msg="No expenses recorded yet." />}
              {rows.map(e => {
                const over = e.paymentStatus !== 'Paid' && e.createdDate && e.createdDate.slice(0, 10) < today();
                return (
                  <tr key={e.id} style={{ background: over ? 'rgba(184,48,48,0.04)' : undefined }}>
                    <td style={tdStyle}><strong>{e.expenseNo}</strong><div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{e.createdDate?.slice(0, 10)}</div></td>
                    <td style={tdStyle}><div style={{ fontWeight: 600 }}>{e.description}</div><div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{e.category} · {e.vendorName || '—'}</div></td>
                    <td style={tdStyle}>{e.eventTitle || eventTitle(e.eventId)}</td>
                    <td style={tdStyle}>{formatMoney(Number(e.amount) || 0)}</td>
                    <td style={tdStyle}>{formatMoney(Number(e.paidAmount) || 0)}</td>
                    <td style={tdStyle}><EvBadge s={e.paymentStatus} /></td>
                    <td style={tdStyle}>{e.approvedBy ? <EvBadge s="Approved" /> : <EvBadge s="Pending" />}</td>
                    <td style={tdStyle}>{e.invoiceRef || '—'}</td>
                    <td style={tdStyle}>
                      <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                        {!e.approvedBy && ctx.canApprove && <>
                          <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)', fontSize: 10 }} onClick={() => decideExpense(e, 'Approved')}>Approve</button>
                          <button className="btn-sm" style={{ background: 'var(--crit-bg)', color: 'var(--crit)', fontSize: 10 }} onClick={() => decideExpense(e, 'Rejected')}>Reject</button>
                        </>}
                        {e.approvedBy && e.paymentStatus !== 'Paid' && <button className="btn-sm" style={{ background: 'var(--ocean-lt)', color: 'var(--ocean-blue)', fontSize: 10 }} onClick={() => { setPayFor(e); setPayAmount(String(Math.max(0, (Number(e.amount) || 0) - (Number(e.paidAmount) || 0)))); setInvoice(e.invoiceRef || ''); }}>Record payment</button>}
                        {!e.approvedBy && <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 10 }} onClick={() => setEditing(e as unknown as Record<string, unknown>)}>Edit</button>}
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
        <Panel title="Expense controls">
          <div style={{ fontSize: 10.5, color: 'var(--text-sub)' }}>
            Approval is blocked for the expense creator (segregation of duties). Payment is only recorded against an invoice/receipt reference —
            the ERP does not simulate payment gateways. Approved amounts roll into the matching budget line's actual spend.
          </div>
        </Panel>
      </div>

      {editing && (
        <RecordForm title={editing.id ? 'Edit expense' : 'Record expense'} fields={[
          { key: 'eventId', label: 'Event', type: 'select', required: true, span: 2, optionPairs: ctx.eventOptions.map(e => ({ value: e.id, label: e.title })) },
          { key: 'description', label: 'Description', type: 'text', required: true, span: 2 },
          { key: 'category', label: 'Category', type: 'select', options: BUDGET_CATEGORIES },
          { key: 'amount', label: 'Amount (AED)', type: 'money', required: true },
          { key: 'vendorId', label: 'Vendor', type: 'select', optionPairs: vendors.rows.map(v => ({ value: v.id, label: v.name })) },
          { key: 'invoiceRef', label: 'Invoice reference', type: 'text' },
          { key: 'paymentStatus', label: 'Payment status', type: 'select', options: PAY_STATUSES },
        ]} initial={editing} onSubmit={save} onClose={() => setEditing(null)} submitLabel={editing.id ? 'Save expense' : 'Record expense'} width={680} />
      )}

      {payFor && (
        <Modal title={`Record payment — ${payFor.expenseNo}`} onClose={() => setPayFor(null)} width={430}
          footer={<><button className="btn-cancel" onClick={() => setPayFor(null)}>Cancel</button><button className="btn-submit" onClick={recordPayment}>Record payment</button></>}>
          <div style={{ fontSize: 11, color: 'var(--text-sub)', marginBottom: 8 }}>
            Amount: {formatMoney(Number(payFor.amount) || 0)} · Already paid: {formatMoney(Number(payFor.paidAmount) || 0)} · Vendor: {payFor.vendorName || '—'}
          </div>
          <label className="form-label">Payment amount (AED)</label>
          <input className="form-input" type="number" step="0.01" value={payAmount} onChange={e => setPayAmount(e.target.value)} style={{ width: '100%', marginBottom: 10 }} />
          <label className="form-label">Invoice / receipt reference *</label>
          <input className="form-input" value={invoice} onChange={e => setInvoice(e.target.value)} style={{ width: '100%' }} placeholder="Required for reconciliation" />
        </Modal>
      )}
    </div>
  );
}
