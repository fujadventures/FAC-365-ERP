'use client';
import React, { useMemo, useState } from 'react';
import {
  useDestination, useDecision, DecisionDialog, RecordForm, Panel, EvBadge, Kpi, Toolbar,
  EmptyRow, Pager, usePaged, formatMoney, toNum, today, uid, nextRef,
  COST_CATEGORIES, PAYMENT_STATUSES, INVOICE_STATUSES, statusColor,
} from './shared';
import type { DestinationCost, DestinationInvoice, FieldDef, WorkOrder } from './shared';

type Tab = 'costs' | 'invoices' | 'reconcile';

/**
 * Finance & charges.
 *
 * Money is only ever posted through one of two existing records:
 *  - destination_costs (maintenance closure / approved expense)
 *  - destination_invoices (vendor invoice against a work order / PO)
 * Payments update those rows; they never create a second ledger entry. The
 * reconciliation tab derives allocation / commitment / actual / invoiced /
 * paid from live records and writes the derived budget position back.
 */
export default function FinanceView() {
  const ctx = useDestination();
  const d = ctx.datasets;
  const decide = useDecision();
  const [tab, setTab] = useState<Tab>('costs');
  const [q, setQ] = useState('');
  const [destFilter, setDestFilter] = useState('');
  const [status, setStatus] = useState('');
  const [costForm, setCostForm] = useState<{ mode: 'new' | 'edit'; row?: DestinationCost } | null>(null);
  const [invoiceForm, setInvoiceForm] = useState<{ mode: 'new' | 'edit'; row?: DestinationInvoice } | null>(null);
  const [decision, setDecision] = useState<{ row: DestinationCost | DestinationInvoice; kind: 'cost' | 'invoice' } | null>(null);
  const [payment, setPayment] = useState<{ row: DestinationCost | DestinationInvoice; kind: 'cost' | 'invoice' } | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string>('');
  const { page, size, skip, setPage } = usePaged(12);
  const { page: iPage, size: iSize, skip: iSkip, setPage: setIPage } = usePaged(12);

  const dests = useMemo(() => d.destinations.rows.filter(x => !Number(x.softDeleted || 0)), [d.destinations.rows]);
  const costs = useMemo(() => d.costs.rows.filter(c =>
    (!q || `${c.costNo} ${c.description} ${c.destName} ${c.vendorName} ${c.invoiceRef}`.toLowerCase().includes(q.toLowerCase())) &&
    (!destFilter || c.destId === destFilter) && (!status || c.paymentStatus === status)
  ).sort((a, b) => String(b.createdDate).localeCompare(String(a.createdDate))), [d.costs.rows, q, destFilter, status]);
  const invoices = useMemo(() => d.invoices.rows.filter(i =>
    (!q || `${i.invoiceNo} ${i.vendor} ${i.destName} ${i.description}`.toLowerCase().includes(q.toLowerCase())) &&
    (!destFilter || i.destId === destFilter) && (!status || i.status === status)
  ).sort((a, b) => String(b.date).localeCompare(String(a.date))), [d.invoices.rows, q, destFilter, status]);

  const workOrderPairs = useMemo(() => d.workOrders.rows.filter(w => !Number(w.softDeleted || 0)).map(w => ({
    value: w.id, label: `${w.workOrderNo} — ${w.destName} (${formatMoney(toNum(w.actualCost || w.approvedCost || w.estimatedCost))})`,
  })), [d.workOrders.rows]);

  const approvedCosts = costs.filter(c => !!c.approvedBy);
  const pendingCosts = costs.filter(c => !c.approvedBy);
  const totalActual = approvedCosts.reduce((s, c) => s + toNum(c.amount), 0);
  const totalPaid = approvedCosts.reduce((s, c) => s + toNum(c.paidAmount), 0);
  const totalInvoiced = invoices.filter(i => !['Rejected', 'Disputed'].includes(i.status)).reduce((s, i) => s + toNum(i.amount), 0);
  const totalInvoicePaid = invoices.reduce((s, i) => s + toNum(i.paidAmount), 0);
  const outstanding = Math.max(0, totalInvoiced - totalInvoicePaid);

  /* ── Cost form ── */
  const costFields: FieldDef[] = [
    { key: 'destId', label: 'Destination', type: 'select', optionPairs: ctx.destinationOptions, required: true },
    { key: 'workOrderId', label: 'Work order', type: 'select', optionPairs: workOrderPairs },
    { key: 'category', label: 'Cost category', type: 'select', options: COST_CATEGORIES, required: true },
    { key: 'description', label: 'Description', type: 'textarea', required: true },
    { key: 'amount', label: 'Amount', type: 'money', required: true },
    { key: 'vendorName', label: 'Vendor / supplier', type: 'select', optionPairs: ctx.vendorOptions },
    { key: 'poRef', label: 'Purchase order reference' },
    { key: 'invoiceRef', label: 'Invoice reference' },
    { key: 'paymentStatus', label: 'Payment status', type: 'select', options: PAYMENT_STATUSES },
  ];

  const saveCost = (data: Record<string, unknown>) => {
    const existing = costForm?.mode === 'edit' ? costForm.row : undefined;
    const dest = dests.find(x => x.id === data.destId);
    const wo = d.workOrders.rows.find(w => w.id === data.workOrderId);
    /* Duplicate posting guard: one closure cost per work order. */
    if (!existing && wo && d.costs.rows.some(c => c.workOrderId === wo.id)) {
      ctx.toast(`A cost already exists for ${wo.workOrderNo}. Edit that record instead of posting again.`);
      return;
    }
    const row: DestinationCost = {
      ...(existing || {} as DestinationCost),
      id: existing?.id || `DC-${uid()}`, costNo: existing?.costNo || nextRef(d.costs.rows, 'costNo', 'COST-'),
      destId: String(data.destId || ''), destName: dest?.name || '', workOrderId: String(data.workOrderId || ''),
      workOrderNo: wo?.workOrderNo || '', category: String(data.category || ''),
      description: String(data.description || ''), amount: toNum(data.amount),
      vendorId: '', vendorName: String(data.vendorName || ''), invoiceRef: String(data.invoiceRef || ''),
      poRef: String(data.poRef || ''), paymentStatus: String(data.paymentStatus || 'Pending'),
      paidAmount: existing?.paidAmount || 0, paymentDate: existing?.paymentDate || '',
      approvedBy: existing?.approvedBy || '', approvedDate: existing?.approvedDate || '',
      createdBy: existing?.createdBy || ctx.currentUser?.username || '',
      createdDate: existing?.createdDate || today(), updatedDate: today(),
    };
    d.costs.setRows(prev => existing ? prev.map(x => x.id === row.id ? row : x) : [row, ...prev]);
    d.costs.pushRow(row);
    ctx.audit(existing ? 'Cost record updated' : 'Cost record created', 'destination_costs', row.id, `${row.costNo} · ${formatMoney(row.amount)} · ${row.category}`);
    ctx.notify('Finance', `Cost ${row.costNo} awaiting approval`, `${row.destName}: ${formatMoney(row.amount)} · ${row.category}`, row.id, 'destination_costs');
    ctx.toast(existing ? 'Cost updated.' : 'Cost recorded pending financial approval.');
    setCostForm(null);
  };

  /* ── Invoice form with duplicate detection ── */
  const findDuplicateInvoice = (invoiceNo: string, vendor: string, workOrderId: string, ignoreId?: string) =>
    d.invoices.rows.find(i => i.id !== ignoreId && (
      (invoiceNo.trim() && String(i.invoiceNo).trim().toLowerCase() === invoiceNo.trim().toLowerCase() && (i.vendor || '').toLowerCase() === (vendor || '').toLowerCase()) ||
      (invoiceNo.trim() && String(i.invoiceNo).trim().toLowerCase() === invoiceNo.trim().toLowerCase() && workOrderId && i.workOrderId === workOrderId)
    ));

  const invoiceFields: FieldDef[] = [
    { key: 'destId', label: 'Destination', type: 'select', optionPairs: ctx.destinationOptions, required: true },
    { key: 'invoiceNo', label: 'Invoice number', required: true },
    { key: 'vendor', label: 'Vendor / supplier', type: 'select', optionPairs: ctx.vendorOptions, required: true },
    { key: 'amount', label: 'Invoice amount', type: 'money', required: true },
    { key: 'date', label: 'Invoice date', type: 'date', required: true },
    { key: 'category', label: 'Category', type: 'select', options: COST_CATEGORIES },
    { key: 'workOrderId', label: 'Linked work order', type: 'select', optionPairs: workOrderPairs },
    { key: 'poRef', label: 'Purchase order reference' },
    { key: 'status', label: 'Status', type: 'select', options: INVOICE_STATUSES },
    { key: 'description', label: 'Description', type: 'textarea' },
  ];

  const saveInvoice = (data: Record<string, unknown>) => {
    const existing = invoiceForm?.mode === 'edit' ? invoiceForm.row : undefined;
    const dest = dests.find(x => x.id === data.destId);
    const invoiceNo = String(data.invoiceNo || '').trim();
    const dup = findDuplicateInvoice(invoiceNo, String(data.vendor || ''), String(data.workOrderId || ''), existing?.id);
    if (dup) {
      setDuplicateWarning(`Duplicate invoice blocked: ${dup.invoiceNo} for ${dup.vendor} already exists (${formatMoney(toNum(dup.amount))}, ${dup.status}).`);
      return;
    }
    const wo = d.workOrders.rows.find(w => w.id === data.workOrderId);
    const row: DestinationInvoice = {
      ...(existing || {} as DestinationInvoice),
      id: existing?.id || `DINV-${uid()}`, invoiceNo,
      destId: String(data.destId || ''), destName: dest?.name || '', vendor: String(data.vendor || ''),
      amount: toNum(data.amount), date: String(data.date || today()), category: String(data.category || ''),
      description: String(data.description || ''), status: String(data.status || 'Pending'),
      workOrderId: String(data.workOrderId || ''), poRef: String(data.poRef || wo?.poRef || ''),
      paidAmount: existing?.paidAmount || 0, paymentDate: existing?.paymentDate || '',
      createdBy: existing?.createdBy || ctx.currentUser?.username || '',
      createdDate: existing?.createdDate || today(), updatedDate: today(),
    };
    /* Amount variance check against the work order cost (advisory, logged). */
    if (wo) {
      const expected = toNum(wo.actualCost || wo.approvedCost || wo.estimatedCost);
      if (expected > 0 && Math.abs(row.amount - expected) / expected > 0.1) {
        ctx.notify('Finance', `Invoice variance on ${wo.workOrderNo}`, `${row.invoiceNo}: ${formatMoney(row.amount)} invoiced vs ${formatMoney(expected)} expected — review before approval.`, row.id, 'destination_invoices', 'High');
      }
    }
    d.invoices.setRows(prev => existing ? prev.map(x => x.id === row.id ? row : x) : [row, ...prev]);
    d.invoices.pushRow(row);
    ctx.audit(existing ? 'Invoice updated' : 'Invoice recorded', 'destination_invoices', row.id, `${row.invoiceNo} · ${formatMoney(row.amount)} · ${row.vendor}`);
    setDuplicateWarning('');
    ctx.toast(existing ? 'Invoice updated.' : 'Invoice recorded for validation.');
    setInvoiceForm(null);
  };

  const validateInvoice = (i: DestinationInvoice) => {
    const dup = findDuplicateInvoice(i.invoiceNo, i.vendor, i.workOrderId, i.id);
    if (dup) { ctx.toast(`Duplicate invoice detected: ${dup.invoiceNo} (${dup.vendor}).`); return; }
    if (toNum(i.amount) <= 0) { ctx.toast('Invoice amount must be greater than zero.'); return; }
    d.invoices.mutateField(i.id, { status: 'Validated', updatedDate: today() } as Partial<DestinationInvoice>);
    ctx.audit('Invoice validated (no duplicate found)', 'destination_invoices', i.id, `${i.invoiceNo} · ${formatMoney(toNum(i.amount))}`);
    ctx.toast('Invoice validated — ready for financial approval.');
  };

  /* ── Decisions ── */
  const applyDecision = (kind: 'Approved' | 'Rejected' | 'Returned for Revision', comments: string) => {
    if (!decision) return;
    if (!ctx.canFinance) { ctx.toast('Financial approval requires a finance role.'); return; }
    const isCost = decision.kind === 'cost';
    const row = decision.row;
    const table = isCost ? 'destination_costs' : 'destination_invoices';
    const next = kind === 'Approved' ? (isCost ? 'Approved' : 'Approved') : 'Rejected';
    const ok = decide({
      table, id: row.id, entity: isCost ? 'cost record' : 'invoice', entityId: isCost ? (row as DestinationCost).costNo : (row as DestinationInvoice).invoiceNo,
      destId: row.destId, destName: row.destName, decision: kind,
      previousStatus: isCost ? ((row as DestinationCost).approvedBy ? 'Approved' : 'Pending') : (row as DestinationInvoice).status,
      newStatus: next, comments, submittedBy: (row as DestinationCost).createdBy,
      patch: isCost
        ? { approvedBy: ctx.currentUser?.name || '', approvedDate: today() }
        : { status: kind === 'Approved' ? 'Approved' : 'Rejected' },
      apply: () => {
        if (isCost) {
          d.costs.mutateField(row.id, { approvedBy: ctx.currentUser?.name || '', approvedDate: today(), updatedDate: today() } as Partial<DestinationCost>);
        } else {
          d.invoices.mutateField(row.id, { status: kind === 'Approved' ? 'Approved' : 'Rejected', updatedDate: today() } as Partial<DestinationInvoice>);
        }
        if (kind === 'Approved') {
          ctx.notify('Finance', `${isCost ? 'Cost' : 'Invoice'} approved`, `${row.destName}: ${formatMoney(toNum((row as DestinationCost).amount ?? (row as DestinationInvoice).amount))} approved by ${ctx.currentUser?.name || ''}.`, row.id, table);
        }
        reconcile();
      },
    });
    if (ok) setDecision(null);
  };

  /* ── Payment recording (updates the same ledger row) ── */
  const paymentFields: FieldDef[] = [
    { key: 'paidAmount', label: 'Amount paid', type: 'money', required: true },
    { key: 'paymentDate', label: 'Payment date', type: 'date', required: true },
    { key: 'note', label: 'Payment reference / note', type: 'textarea' },
  ];

  const savePayment = (data: Record<string, unknown>) => {
    if (!payment) return;
    if (!ctx.canFinance) { ctx.toast('Recording payments requires a finance role.'); return; }
    const amount = toNum(data.paidAmount);
    if (amount <= 0) { ctx.toast('Payment amount must be greater than zero.'); return; }
    if (payment.kind === 'cost') {
      const row = payment.row as DestinationCost;
      const paid = Math.min(toNum(row.amount), toNum(row.paidAmount) + amount);
      const status = paid >= toNum(row.amount) ? 'Paid' : 'Partially Paid';
      d.costs.mutateField(row.id, { paidAmount: paid, paymentStatus: status, paymentDate: String(data.paymentDate || today()), updatedDate: today() } as Partial<DestinationCost>);
      ctx.audit('Cost payment recorded', 'destination_costs', row.id, `${row.costNo} · ${formatMoney(amount)} · ${String(data.note || '')}`);
      /* Keep a linked invoice in step without creating a second posting. */
      const linked = d.invoices.rows.find(i => i.workOrderId && i.workOrderId === row.workOrderId && i.invoiceNo === row.invoiceRef);
      if (linked) {
        const invPaid = Math.min(toNum(linked.amount), toNum(linked.paidAmount) + amount);
        d.invoices.mutateField(linked.id, { paidAmount: invPaid, status: invPaid >= toNum(linked.amount) ? 'Paid' : 'Partially Paid', paymentDate: String(data.paymentDate || today()) } as Partial<DestinationInvoice>);
      }
    } else {
      const row = payment.row as DestinationInvoice;
      const paid = Math.min(toNum(row.amount), toNum(row.paidAmount) + amount);
      const invStatus = paid >= toNum(row.amount) ? 'Paid' : 'Partially Paid';
      d.invoices.mutateField(row.id, { paidAmount: paid, status: invStatus, paymentDate: String(data.paymentDate || today()), updatedDate: today() } as Partial<DestinationInvoice>);
      ctx.audit('Invoice payment recorded', 'destination_invoices', row.id, `${row.invoiceNo} · ${formatMoney(amount)} · ${String(data.note || '')}`);
      const linked = d.costs.rows.find(c => c.workOrderId && c.workOrderId === row.workOrderId && (!c.invoiceRef || c.invoiceRef === row.invoiceNo));
      if (linked) {
        const costPaid = Math.min(toNum(linked.amount), toNum(linked.paidAmount) + amount);
        d.costs.mutateField(linked.id, { paidAmount: costPaid, paymentStatus: costPaid >= toNum(linked.amount) ? 'Paid' : 'Partially Paid', paymentDate: String(data.paymentDate || today()) } as Partial<DestinationCost>);
      }
    }
    ctx.notify('Finance', 'Payment recorded', `${formatMoney(amount)} recorded against ${payment.kind === 'cost' ? (payment.row as DestinationCost).costNo : (payment.row as DestinationInvoice).invoiceNo}.`, payment.row.id, payment.kind === 'cost' ? 'destination_costs' : 'destination_invoices');
    ctx.toast('Payment recorded on the existing ledger row.');
    setPayment(null);
    reconcile();
  };

  /**
   * Derive allocation / commitment / actual / paid from live records and write
   * the position back to the budget lines. No new financial rows are created.
   */
  const reconcile = () => {
    const relevant = d.budgets.rows.filter(b => b.status !== 'Rejected');
    if (!relevant.length) { ctx.toast('No budget lines to reconcile against.'); return; }
    const perBudget = new Map<string, { committed: number; actual: number; paid: number }>();
    relevant.forEach(b => perBudget.set(b.id, { committed: 0, actual: 0, paid: 0 }));
    const pickBudget = (destId: string, category: string) =>
      relevant.find(b => b.destId === destId && b.category === category)
      || relevant.find(b => b.destId === destId)
      || null;
    approvedCosts.forEach(c => {
      const b = pickBudget(c.destId, c.category);
      if (!b) return;
      const agg = perBudget.get(b.id)!;
      agg.actual += toNum(c.amount);
      agg.paid += toNum(c.paidAmount);
      if (c.paymentStatus !== 'Paid') agg.committed += Math.max(0, toNum(c.amount) - toNum(c.paidAmount));
    });
    let changed = 0;
    relevant.forEach(b => {
      const agg = perBudget.get(b.id)!;
      const outstanding = Math.max(0, agg.actual - agg.paid);
      if (Math.abs(toNum(b.actual) - agg.actual) > 0.005 || Math.abs(toNum(b.paid) - agg.paid) > 0.005 ||
        Math.abs(toNum(b.committed) - agg.committed) > 0.005 || Math.abs(toNum(b.outstanding) - outstanding) > 0.005) {
        d.budgets.mutateField(b.id, { actual: agg.actual, paid: agg.paid, committed: agg.committed, outstanding, updatedDate: today() } as never);
        changed += 1;
      }
    });
    ctx.audit('Finance reconciliation run', 'destination_budgets', 'multiple', `${changed} budget line(s) re-derived from ${approvedCosts.length} approved cost record(s) and ${invoices.length} invoice(s). No duplicate postings created.`);
    ctx.toast(`Reconciliation complete — ${changed} budget line(s) updated from live cost and invoice records.`);
  };

  /* ── Work-order cost breakdown ── */
  const woBreakdown = useMemo(() => d.workOrders.rows.filter(w => !Number(w.softDeleted || 0)).map(w => {
    const c = d.costs.rows.filter(x => x.workOrderId === w.id);
    const i = d.invoices.rows.filter(x => x.workOrderId === w.id);
    const actual = c.reduce((s, x) => s + toNum(x.amount), 0);
    const paid = c.reduce((s, x) => s + toNum(x.paidAmount), 0);
    const invoiced = i.reduce((s, x) => s + toNum(x.amount), 0);
    return { wo: w as WorkOrder, costRows: c.length, actual, paid, invoiced, variance: actual - toNum(w.estimatedCost) };
  }).filter(x => x.costRows || x.invoiced || toNum(x.wo.actualCost) > 0), [d.workOrders.rows, d.costs.rows, d.invoices.rows]);

  const costPaged = costs.slice(skip, skip + size);
  const invoicePaged = invoices.slice(iSkip, iSkip + iSize);

  const duplicateAlerts = useMemo(() => {
    const seen = new Map<string, string[]>();
    d.invoices.rows.forEach(i => {
      const key = String(i.invoiceNo || '').trim().toLowerCase();
      if (!key) return;
      seen.set(key, [...(seen.get(key) || []), i.id]);
    });
    return Array.from(seen.entries()).filter(([, ids]) => ids.length > 1);
  }, [d.invoices.rows]);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20 }}>Finance & Charges</h2>
          <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>
            Allocation → commitment → actual → invoice → payment. Reconciles with the shared Finance records without duplicate postings.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" onClick={() => ctx.exportCsv('destination-costs', costs, c => ({ Cost: c.costNo, Destination: c.destName, Category: c.category, Amount: toNum(c.amount), Paid: toNum(c.paidAmount), PaymentStatus: c.paymentStatus, ApprovedBy: c.approvedBy }))}>Export costs</button>
          {tab === 'costs' && <button className="btn-submit" onClick={() => setCostForm({ mode: 'new' })}>+ New Cost</button>}
          {tab === 'invoices' && <button className="btn-submit" onClick={() => setInvoiceForm({ mode: 'new' })}>+ New Invoice</button>}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(125px,1fr))', gap: 8, marginTop: 10, marginBottom: 10 }}>
        <Kpi label="Actual (approved)" value={formatMoney(totalActual)} />
        <Kpi label="Paid" value={formatMoney(totalPaid)} />
        <Kpi label="Committed / unpaid" value={formatMoney(Math.max(0, totalActual - totalPaid))} />
        <Kpi label="Invoiced" value={formatMoney(totalInvoiced)} />
        <Kpi label="Invoice payments" value={formatMoney(totalInvoicePaid)} />
        <Kpi label="Outstanding" value={formatMoney(outstanding)} warn={outstanding > 0} />
        <Kpi label="Costs awaiting approval" value={pendingCosts.length} warn={pendingCosts.length > 0} onClick={() => setTab('costs')} />
        <Kpi label="Invoices to validate" value={invoices.filter(i => ['Pending', 'Validated'].includes(i.status)).length} warn onClick={() => setTab('invoices')} />
      </div>

      <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
        {([['costs', 'Costs & Charges'], ['invoices', 'Invoices'], ['reconcile', 'Reconciliation & WO breakdown']] as [Tab, string][]).map(([id, label]) => (
          <button key={id} className="btn-sm" style={{ background: tab === id ? 'var(--primary, #126B93)' : undefined, color: tab === id ? '#fff' : undefined }} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      {(tab === 'costs' || tab === 'invoices') && (
        <div className="card" style={{ padding: 10 }}>
          <Toolbar>
            <input className="form-input" placeholder="Search records…" value={q} onChange={e => { setQ(e.target.value); setPage(0); setIPage(0); }} style={{ minWidth: 220 }} />
            <select className="form-select" value={destFilter} onChange={e => { setDestFilter(e.target.value); setPage(0); setIPage(0); }}>
              <option value="">All destinations</option>
              {dests.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
            <select className="form-select" value={status} onChange={e => { setStatus(e.target.value); setPage(0); setIPage(0); }}>
              <option value="">All statuses</option>
              {(tab === 'costs' ? PAYMENT_STATUSES : INVOICE_STATUSES).map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </Toolbar>

          {tab === 'costs' && (
            <>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead><tr>{['Cost', 'Destination', 'WO / PO', 'Category', 'Amount', 'Paid', 'Approval', 'Payment status', 'Actions'].map(h => <th key={h} style={{ padding: 6, fontSize: 12, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
                  <tbody>
                    {costPaged.map(c => (
                      <tr key={c.id} style={{ borderTop: '1px solid var(--border-color, var(--fac-line))' }}>
                        <td style={{ padding: 6, fontSize: 12, fontWeight: 600 }}>{c.costNo}<div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{c.description?.slice(0, 42)}</div></td>
                        <td style={{ padding: 6, fontSize: 12 }}>{c.destName}</td>
                        <td style={{ padding: 6, fontSize: 12 }}>{c.workOrderNo || '—'}<div style={{ color: 'var(--text-sub)' }}>{c.poRef || c.invoiceRef || ''}</div></td>
                        <td style={{ padding: 6, fontSize: 12 }}>{c.category}</td>
                        <td style={{ padding: 6, fontSize: 12 }}>{formatMoney(toNum(c.amount))}</td>
                        <td style={{ padding: 6, fontSize: 12 }}>{formatMoney(toNum(c.paidAmount))}</td>
                        <td style={{ padding: 6, fontSize: 12 }}>{c.approvedBy ? <span style={{ color: '#1F6E43' }}>Approved · {c.approvedDate}</span> : <span style={{ color: '#A85622' }}>Pending</span>}</td>
                        <td style={{ padding: 6 }}><EvBadge s={c.paymentStatus} /></td>
                        <td style={{ padding: 6, whiteSpace: 'nowrap' }}>
                          {!c.approvedBy && <button className="btn-sm" onClick={() => setDecision({ row: c, kind: 'cost' })}>Approve</button>}{' '}
                          {c.approvedBy && c.paymentStatus !== 'Paid' && <button className="btn-sm" onClick={() => setPayment({ row: c, kind: 'cost' })}>Pay</button>}{' '}
                          <button className="btn-sm" onClick={() => setCostForm({ mode: 'edit', row: c })}>Edit</button>
                        </td>
                      </tr>
                    ))}
                    {!costPaged.length && <EmptyRow colSpan={9} msg="No cost records. Costs are created on work-order closure or added here." />}
                  </tbody>
                </table>
              </div>
              <Pager page={page} size={size} total={costs.length} setPage={setPage} />
            </>
          )}

          {tab === 'invoices' && (
            <>
              {duplicateWarning && <div className="badge badge-red" style={{ display: 'block', padding: 8, marginBottom: 8 }}>{duplicateWarning}</div>}
              {!!duplicateAlerts.length && (
                <div className="badge badge-gold" style={{ display: 'block', padding: 8, marginBottom: 8 }}>
                  {duplicateAlerts.length} duplicate invoice number(s) found in existing records — review before approving payments.
                </div>
              )}
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead><tr>{['Invoice', 'Destination', 'Vendor', 'WO / PO', 'Amount', 'Paid', 'Status', 'Actions'].map(h => <th key={h} style={{ padding: 6, fontSize: 12, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
                  <tbody>
                    {invoicePaged.map(i => {
                      const dup = findDuplicateInvoice(i.invoiceNo, i.vendor, i.workOrderId, i.id);
                      return (
                        <tr key={i.id} style={{ borderTop: '1px solid var(--border-color, var(--fac-line))' }}>
                          <td style={{ padding: 6, fontSize: 12, fontWeight: 600 }}>{i.invoiceNo}
                            {dup && <div className="badge badge-red" style={{ fontSize: 12, marginTop: 2 }}>duplicate</div>}
                            <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{i.date}</div>
                          </td>
                          <td style={{ padding: 6, fontSize: 12 }}>{i.destName}</td>
                          <td style={{ padding: 6, fontSize: 12 }}>{i.vendor}</td>
                          <td style={{ padding: 6, fontSize: 12 }}>{d.workOrders.rows.find(w => w.id === i.workOrderId)?.workOrderNo || '—'}<div style={{ color: 'var(--text-sub)' }}>{i.poRef}</div></td>
                          <td style={{ padding: 6, fontSize: 12 }}>{formatMoney(toNum(i.amount))}</td>
                          <td style={{ padding: 6, fontSize: 12 }}>{formatMoney(toNum(i.paidAmount))}</td>
                          <td style={{ padding: 6 }}><EvBadge s={i.status} /></td>
                          <td style={{ padding: 6, whiteSpace: 'nowrap' }}>
                            {['Pending'].includes(i.status) && <button className="btn-sm" onClick={() => validateInvoice(i)}>Validate</button>}{' '}
                            {['Validated', 'Pending'].includes(i.status) && <button className="btn-sm" onClick={() => setDecision({ row: i, kind: 'invoice' })}>Approve</button>}{' '}
                            {['Approved', 'Partially Paid', 'Paid'].includes(i.status) && i.status !== 'Paid' && <button className="btn-sm" onClick={() => setPayment({ row: i, kind: 'invoice' })}>Pay</button>}{' '}
                            <button className="btn-sm" onClick={() => setInvoiceForm({ mode: 'edit', row: i })}>Edit</button>
                          </td>
                        </tr>
                      );
                    })}
                    {!invoicePaged.length && <EmptyRow colSpan={8} msg="No invoices recorded." />}
                  </tbody>
                </table>
              </div>
              <Pager page={iPage} size={iSize} total={invoices.length} setPage={setIPage} />
            </>
          )}
        </div>
      )}

      {tab === 'reconcile' && (
        <div>
          <Panel title="Reconciliation control"
            action={<button className="btn-submit" onClick={reconcile}>Re-derive budget position</button>}>
            <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>
              Allocation comes from the approved/revised budget line. Commitment, actual and paid are derived from approved
              cost records; invoiced amounts come from validated invoices. Running reconciliation updates the budget line
              position only — it never creates another financial posting.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 8, marginTop: 10 }}>
              <Kpi label="Budget allocation" value={formatMoney(d.budgets.rows.filter(b => b.status !== 'Rejected').reduce((s, b) => s + toNum(b.revised || b.planned), 0))} />
              <Kpi label="Committed" value={formatMoney(d.budgets.rows.reduce((s, b) => s + toNum(b.committed), 0))} />
              <Kpi label="Actual" value={formatMoney(d.budgets.rows.reduce((s, b) => s + toNum(b.actual), 0))} />
              <Kpi label="Paid" value={formatMoney(d.budgets.rows.reduce((s, b) => s + toNum(b.paid), 0))} />
              <Kpi label="Outstanding" value={formatMoney(d.budgets.rows.reduce((s, b) => s + toNum(b.outstanding), 0))} />
            </div>
          </Panel>

          <div style={{ height: 10 }} />
          <Panel title={`Work-order cost breakdown (${woBreakdown.length})`}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>{['Work order', 'Destination', 'Estimate', 'Actual cost ledger', 'Variance', 'Invoiced', 'Paid', 'Outstanding'].map(h => <th key={h} style={{ padding: 6, fontSize: 12, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
                <tbody>
                  {woBreakdown.map(x => (
                    <tr key={x.wo.id} style={{ borderTop: '1px solid var(--border-color, var(--fac-line))' }}>
                      <td style={{ padding: 6, fontSize: 12 }}>{x.wo.workOrderNo}<div style={{ fontSize: 12 }}><EvBadge s={x.wo.status} /></div></td>
                      <td style={{ padding: 6, fontSize: 12 }}>{x.wo.destName}</td>
                      <td style={{ padding: 6, fontSize: 12 }}>{formatMoney(toNum(x.wo.estimatedCost))}</td>
                      <td style={{ padding: 6, fontSize: 12 }}>{formatMoney(x.actual)}</td>
                      <td style={{ padding: 6, fontSize: 12, color: x.variance > 0 ? '#A32A22' : '#1F6E43' }}>{formatMoney(x.variance)}</td>
                      <td style={{ padding: 6, fontSize: 12 }}>{formatMoney(x.invoiced)}</td>
                      <td style={{ padding: 6, fontSize: 12 }}>{formatMoney(x.paid)}</td>
                      <td style={{ padding: 6, fontSize: 12 }}>{formatMoney(Math.max(0, x.invoiced - x.paid))}</td>
                    </tr>
                  ))}
                  {!woBreakdown.length && <EmptyRow colSpan={8} msg="No work orders with financial activity yet." />}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}

      {costForm && <RecordForm title={costForm.mode === 'edit' ? `Edit ${costForm.row?.costNo}` : 'New cost / charge'} fields={costFields}
        initial={costForm.mode === 'edit' && costForm.row ? { ...costForm.row } : { destId: destFilter, paymentStatus: 'Pending' }}
        onSubmit={saveCost} onClose={() => setCostForm(null)} width={720} />}

      {invoiceForm && <RecordForm title={invoiceForm.mode === 'edit' ? `Edit ${invoiceForm.row?.invoiceNo}` : 'New invoice'} fields={invoiceFields}
        initial={invoiceForm.mode === 'edit' && invoiceForm.row ? { ...invoiceForm.row } : { destId: destFilter, date: today(), status: 'Pending' }}
        onSubmit={saveInvoice} onClose={() => { setInvoiceForm(null); setDuplicateWarning(''); }} width={720} />}

      {decision && (
        <DecisionDialog title={`Financial approval — ${decision.kind === 'cost' ? (decision.row as DestinationCost).costNo : (decision.row as DestinationInvoice).invoiceNo}`}
          previous={decision.kind === 'cost' ? ((decision.row as DestinationCost).approvedBy ? 'Approved' : 'Pending') : (decision.row as DestinationInvoice).status}
          next="Approved"
          description={<>Destination {decision.row.destName} · amount {formatMoney(toNum((decision.row as DestinationCost).amount ?? (decision.row as DestinationInvoice).amount))}
            <br />{decision.kind === 'cost' ? `${(decision.row as DestinationCost).category} · ${(decision.row as DestinationCost).vendorName || 'Internal'}` : `${(decision.row as DestinationInvoice).vendor} · invoice ${(decision.row as DestinationInvoice).invoiceNo}`}</>}
          warn={!ctx.canFinance ? 'Financial approval requires a finance role.' : undefined}
          onClose={() => setDecision(null)} onDecision={applyDecision} />
      )}

      {payment && (
        <RecordForm title={`Record payment — ${payment.kind === 'cost' ? (payment.row as DestinationCost).costNo : (payment.row as DestinationInvoice).invoiceNo}`}
          fields={paymentFields} initial={{ paidAmount: Math.max(0, toNum((payment.row as DestinationCost).amount ?? (payment.row as DestinationInvoice).amount) - toNum((payment.row as DestinationCost).paidAmount ?? (payment.row as DestinationInvoice).paidAmount)), paymentDate: today() }}
          onSubmit={savePayment} onClose={() => setPayment(null)} submitLabel="Record payment" />
      )}
    </div>
  );
}
