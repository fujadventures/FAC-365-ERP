/*
 * Marketing Expenses — expense lifecycle:
 * Draft → Pending Approval → Approved/Rejected/Returned → Sent to Finance →
 * Partially Paid / Paid. Paid status requires an explicit manual finance
 * confirmation with a reference. Duplicate invoice numbers are blocked and
 * budget availability is validated against the linked budget line.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';
import {
  Ctx, selStyle, inputStyle, Empty, ReasonPrompt, StatusChip, nextId, Kpi, MiniBar, Panel,
  useUnsavedGuard, AttachmentList, FileField,
} from './shared';
import { td } from './CampaignsView';
import {
  MktExpenseRec, ExpenseStatus, EXPENSE_CATEGORIES, fmtMoney, fmtDate, today,
  nowStr, exportCsv,
} from '@/data/marketing-entities';
import type { Attachment } from '@/components/ui/FileUpload';

const EMPTY: MktExpenseRec = {
  id: '', date: today(), campaignId: '', campaignName: '', category: EXPENSE_CATEGORIES[0],
  vendor: '', poRef: '', invoiceNo: '', description: '', amount: 0, taxPct: 5, total: 0,
  currency: 'AED', attachments: [], status: 'Draft', paymentStatus: 'Not Submitted',
  submittedBy: '', approver: '', decisionReason: '', budgetId: '', history: [],
  createdAt: '', notes: '',
};

export default function ExpensesView({ m }: { m: Ctx }) {
  const [search, setSearch] = useState('');
  const [statusF, setStatusF] = useState('all');
  const [categoryF, setCategoryF] = useState('all');
  const [campaignF, setCampaignF] = useState('all');
  const [fromF, setFromF] = useState('');
  const [toF, setToF] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<MktExpenseRec>(EMPTY);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [reasonModal, setReasonModal] = useState<{ open: boolean; decision: 'Rejected' | 'Returned' }>({ open: false, decision: 'Rejected' });
  const [payModal, setPayModal] = useState<{ open: boolean; status: 'Paid' | 'Partially Paid'; ref: string }>({ open: false, status: 'Paid', ref: '' });

  useEffect(() => {
    if (m.intent.nonce === 0 || m.intent.view !== 'expenses') return;
    if (m.intent.filters.status) setStatusF(m.intent.filters.status);
    if (m.intent.action === 'create') openCreate();
  }, [m.intent.nonce]);

  const openCreate = () => {
    setForm({ ...EMPTY, id: nextId(m.expenses.map(e => e.id), 'ME'), date: today(), submittedBy: m.me, currency: m.settings.currency || 'AED', taxPct: 5 });
    setFiles([]);
    setFormOpen(true);
  };

  const dirty = formOpen && (form.description !== '' || form.amount > 0);
  const guard = useUnsavedGuard(dirty, () => setFormOpen(false));

  const total = useMemo(() => Math.round(((form.amount || 0) * (1 + (form.taxPct || 0) / 100)) * 100) / 100, [form.amount, form.taxPct]);

  /* Duplicate invoice check (non-empty invoice numbers only) */
  const dupInvoice = useMemo(() => {
    if (!form.invoiceNo.trim()) return null;
    const hit = m.expenses.find(e => e.invoiceNo && e.invoiceNo.toLowerCase() === form.invoiceNo.trim().toLowerCase() && e.id !== form.id);
    return hit ? hit : null;
  }, [form.invoiceNo, m.expenses]);

  /* Available budget on the linked budget line */
  const budgetHealth = useMemo(() => {
    if (!form.budgetId && !form.campaignId) return null;
    const b = m.budgets.find(x => x.id === form.budgetId) || m.budgets.find(x => form.campaignId && (x.campaignId === form.campaignId || x.campaignName === m.campaigns.find(c => c.id === form.campaignId)?.name));
    if (!b || !b.approved) return null;
    const linked = m.expenses.filter(e => e.budgetId === b.id && e.status !== 'Cancelled' && e.status !== 'Rejected' && e.id !== form.id);
    const committed = linked.filter(e => e.status === 'Pending Approval' || e.status === 'Approved').reduce((s, e) => s + e.total, 0);
    const disbursed = linked.filter(e => ['Sent to Finance', 'Partially Paid', 'Paid'].includes(e.status)).reduce((s, e) => s + e.total, 0);
    const available = b.approved - committed - disbursed;
    return { b, available, over: total > available };
  }, [form.budgetId, form.campaignId, m.budgets, m.expenses, total, form.id]);

  const save = (submit: boolean) => {
    if (!form.description.trim()) { alert('Description is required.'); return; }
    if (!form.amount || form.amount <= 0) { alert('Amount must be greater than zero.'); return; }
    if (dupInvoice) { alert(`Duplicate invoice number: invoice ${form.invoiceNo} already exists on expense ${dupInvoice.id}. Correct the invoice number before submitting.`); return; }
    if (budgetHealth?.over && submit) {
      const ok = confirm(`Warning: total ${fmtMoney(total, m.settings.currency)} exceeds available budget ${fmtMoney(budgetHealth.available, m.settings.currency)} on budget ${budgetHealth.b.id}.\n\nSubmit anyway? The expense will be flagged for review.`);
      if (!ok) return;
    }
    const status: ExpenseStatus = submit ? 'Pending Approval' : (form.status === 'Draft' || !form.id ? 'Draft' : form.status);
    const rec: MktExpenseRec = {
      ...form,
      campaignName: m.campaigns.find(c => c.id === form.campaignId)?.name || '',
      total,
      paymentStatus: paymentStatusFor(status, form),
      submittedBy: form.submittedBy || m.me,
      attachments: files,
      createdAt: form.createdAt || today(),
      history: [...(form.history || []), { time: nowStr(), user: m.userName, action: form.id && m.expenses.some(e => e.id === form.id) ? 'Expense updated' : (submit ? 'Expense submitted for approval' : 'Expense draft saved'), details: undefined }],
    };
    const exists = m.expenses.some(e => e.id === rec.id);
    m.setExpenses(prev => exists ? prev.map(e => e.id === rec.id ? rec : e) : [...prev, rec]);
    m.addActivity('Expense', rec.id, exists ? 'Expense updated' : (submit ? 'Expense submitted for approval' : 'Expense draft saved'), rec.description);
    if (submit) {
      m.notify(rec.submittedBy, `Expense ${rec.id} submitted — awaiting approval`, rec.id);
      m.toast('Expense submitted for approval');
    } else {
      m.toast('Expense saved');
    }
    setFormOpen(false);
  };

  const paymentStatusFor = (status: ExpenseStatus, f: MktExpenseRec): string => {
    if (['Sent to Finance', 'Partially Paid', 'Paid'].includes(status)) return f.paymentStatus;
    if (status === 'Rejected' || status === 'Cancelled') return 'Not Submitted';
    if (status === 'Pending Approval') return 'Pending Approval';
    return f.id && f.paymentStatus !== 'Not Submitted' ? f.paymentStatus : status === 'Approved' ? 'Sent to Finance' : 'Not Submitted';
  };

  const transition = (e: MktExpenseRec, to: ExpenseStatus, opts?: { reason?: string }) => {
    if (['Approved'].includes(to) && (!m.canApprove || e.submittedBy === m.me)) {
      alert(!m.canApprove ? 'You do not have permission to approve expenses.' : 'Separation of duties: you cannot approve your own expense.'); return;
    }
    const updated: MktExpenseRec = {
      ...e,
      status: to,
      decisionReason: opts?.reason || '',
      paymentStatus: to === 'Approved' ? 'Sent to Finance' : to === 'Rejected' ? 'Rejected' : to === 'Cancelled' ? 'Cancelled' : e.paymentStatus,
      history: [...(e.history || []), { time: nowStr(), user: m.userName, action: `Status: ${e.status} → ${to}`, details: opts?.reason }],
    };
    m.setExpenses(prev => prev.map(x => x.id === e.id ? updated : x));
    m.addActivity('Expense', e.id, `Expense status changed to ${to}`, e.description);
    if (to === 'Approved') {
      m.notify(e.submittedBy, `Expense ${e.id} approved by ${m.userName} — ready to send to Finance`, e.id);
    }
    if (to === 'Rejected' && opts?.reason) {
      m.notify(e.submittedBy, `Expense ${e.id} rejected by ${m.userName}: ${opts.reason}`, e.id);
    }
    if ((to as string) === 'Returned' && opts?.reason) {
      m.notify(e.submittedBy, `Expense ${e.id} returned for revision by ${m.userName}: ${opts.reason}`, e.id);
    }
    m.toast(`Expense ${to.toLowerCase()}`);
  };

  const sendToFinance = (e: MktExpenseRec) => {
    const updated: MktExpenseRec = { ...e, status: 'Sent to Finance', paymentStatus: 'Sent to Finance', history: [...(e.history || []), { time: nowStr(), user: m.userName, action: 'Status: Approved → Sent to Finance', details: 'Forwarded to Finance for payment processing' }] };
    m.setExpenses(prev => prev.map(x => x.id === e.id ? updated : x));
    m.addActivity('Expense', e.id, 'Expense sent to Finance', e.description);
    m.toast('Expense sent to Finance');
  };

  const confirmPayment = (status: 'Paid' | 'Partially Paid', ref: string) => {
    const e = m.expenses.find(x => x.id === detailId);
    if (!e) return;
    if (!ref.trim()) { alert('A finance reference (payment number / receipt) is required to record payment.'); return; }
    const updated: MktExpenseRec = {
      ...e, status, paymentStatus: status,
      history: [...(e.history || []), { time: nowStr(), user: m.userName, action: `Payment recorded: ${status}`, details: `Finance reference: ${ref} — manual finance confirmation` }],
    };
    m.setExpenses(prev => prev.map(x => x.id === e.id ? updated : x));
    m.addActivity('Expense', e.id, `Payment confirmed: ${status}`, `${e.description} · ref ${ref}`);
    m.notify(e.submittedBy, `Expense ${e.id} payment status: ${status} (ref ${ref})`, e.id);
    m.toast(`Payment recorded as ${status} (manual confirmation)`);
    setPayModal(p => ({ ...p, open: false }));
  };

  const listing = useMemo(() => {
    let rows = m.expenses;
    if (search.trim()) { const q = search.toLowerCase(); rows = rows.filter(e => e.description.toLowerCase().includes(q) || e.id.toLowerCase().includes(q) || e.vendor.toLowerCase().includes(q) || e.invoiceNo.toLowerCase().includes(q)); }
    if (statusF !== 'all') rows = rows.filter(e => e.status === statusF);
    if (categoryF !== 'all') rows = rows.filter(e => e.category === categoryF);
    if (campaignF !== 'all') rows = rows.filter(e => e.campaignId === campaignF);
    if (fromF) rows = rows.filter(e => e.date >= fromF);
    if (toF) rows = rows.filter(e => e.date <= toF);
    return [...rows].sort((a, b) => (b.date || b.createdAt || '').localeCompare(a.date || a.createdAt || ''));
  }, [m.expenses, search, statusF, categoryF, campaignF, fromF, toF]);

  const stat = (s: ExpenseStatus) => m.expenses.filter(e => e.status === s).length;
  const sumTotal = (s: ExpenseStatus[]) => m.expenses.filter(e => s.includes(e.status)).reduce((a, e) => a + e.total, 0);
  const detail = m.expenses.find(e => e.id === detailId) || null;

  const catRows = EXPENSE_CATEGORIES.map(c => ({ label: c, value: Math.round(m.expenses.filter(e => e.category === c && !['Rejected', 'Cancelled', 'Draft'].includes(e.status)).reduce((s, e) => s + e.total, 0)) })).filter(r => r.value > 0);

  const CSV_COLS = [
    { key: 'id', label: 'Expense ID' }, { key: 'date', label: 'Date' }, { key: 'description', label: 'Description' },
    { key: 'campaignName', label: 'Campaign' }, { key: 'category', label: 'Category' }, { key: 'vendor', label: 'Vendor' },
    { key: 'invoiceNo', label: 'Invoice No' }, { key: 'amount', label: 'Amount' }, { key: 'taxPct', label: 'Tax %' },
    { key: 'total', label: 'Total' }, { key: 'status', label: 'Approval Status' }, { key: 'paymentStatus', label: 'Payment Status' },
  ];

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--fac-text)', margin: 0 }}>Marketing Expenses</h2>
          <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', marginTop: 2 }}>Home / Marketing / Expenses · paid status is only set through manual finance confirmation</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn-outline btn-sm" onClick={() => { exportCsv('marketing-expenses', CSV_COLS, listing as unknown as Record<string, unknown>[]); m.toast('Expenses exported'); }}>Export CSV</button>
          <button className="btn-primary btn-sm" onClick={openCreate}>+ Submit Expense</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 10, marginBottom: 12 }}>
        <Kpi label="Total Recorded" value={fmtMoney(sumTotal(['Pending Approval', 'Approved', 'Sent to Finance', 'Partially Paid', 'Paid']), m.settings.currency)} sub="Excludes drafts/rejected" />
        <Kpi label="Pending Approval" value={stat('Pending Approval')} color="#B45309" onClick={() => setStatusF('Pending Approval')} />
        <Kpi label="Approved (not paid)" value={fmtMoney(sumTotal(['Approved']), m.settings.currency)} color="#1D4ED8" onClick={() => setStatusF('Approved')} />
        <Kpi label="Sent to Finance" value={stat('Sent to Finance')} color="#1D4ED8" onClick={() => setStatusF('Sent to Finance')} />
        <Kpi label="Actually Disbursed" value={fmtMoney(sumTotal(['Partially Paid', 'Paid']), m.settings.currency)} color="#15803D" sub="Partially paid + paid" />
      </div>

      {catRows.length > 0 && (
        <Panel title="Spending by Category (recorded expenses)" style={{ marginBottom: 12, maxWidth: 420 }}>
          <MiniBar rows={catRows} format={v => fmtMoney(v, m.settings.currency)} color="#B91C1C" onClick={c => setCategoryF(c)} />
        </Panel>
      )}

      {/* Toolbar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        <input placeholder="ðŸ” Search description, invoice, vendor…" value={search} onChange={e => setSearch(e.target.value)} style={{ ...inputStyle, minWidth: 220 }} />
        <select value={statusF} onChange={e => setStatusF(e.target.value)} style={selStyle}><option value="all">All Statuses</option>{['Draft', 'Pending Approval', 'Approved', 'Rejected', 'Sent to Finance', 'Partially Paid', 'Paid', 'Cancelled'].map(s => <option key={s}>{s}</option>)}</select>
        <select value={categoryF} onChange={e => setCategoryF(e.target.value)} style={selStyle}><option value="all">All Categories</option>{EXPENSE_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select>
        <select value={campaignF} onChange={e => setCampaignF(e.target.value)} style={selStyle}><option value="all">All Campaigns</option>{m.campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <input type="date" value={fromF} onChange={e => setFromF(e.target.value)} style={selStyle} title="From date" />
        <input type="date" value={toF} onChange={e => setToF(e.target.value)} style={selStyle} title="To date" />
      </div>

      {/* Table */}
      <div style={{ background: '#fff', borderRadius: 10, border: '1px solid #E7EBF0', boxShadow: '0 1px 2px rgba(16,42,67,0.04)', overflow: 'auto', maxHeight: 'calc(100vh - 400px)', marginBottom: 14 }}>
        {listing.length ? (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead><tr>{['Expense ID', 'Date', 'Description', 'Campaign', 'Category', 'Vendor', 'Invoice â„–', 'Amount', 'Tax %', 'Total', 'Approval', 'Payment', 'Actions'].map(h => (
              <th key={h} style={{ padding: '8px 10px', fontSize: 12, textTransform: 'uppercase', color: 'var(--fac-text-sub)', borderBottom: '1px solid var(--fac-line)', textAlign: /Amount|Total|Tax/.test(h) ? 'right' : 'left', whiteSpace: 'nowrap', position: 'sticky' as const, top: 0, background: 'var(--fac-surface-2)' }}>{h}</th>
            ))}</tr></thead>
            <tbody>
              {listing.map(e => (
                <tr key={e.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                  <td style={td()}><span style={{ fontFamily: 'monospace', color: 'var(--fac-text-sub)' }}>{e.id}</span></td>
                  <td style={td()}>{fmtDate(e.date)}</td>
                  <td style={td()}>
                    <span onClick={() => setDetailId(e.id)} style={{ fontWeight: 600, cursor: 'pointer', textDecoration: 'underline', textDecorationColor: '#CBD5E1' }}>{e.description}</span>
                    {e.decisionReason && e.status === 'Rejected' ? <div style={{ fontSize: 12, color: 'var(--fac-danger)' }}>{e.decisionReason}</div> : null}
                  </td>
                  <td style={td()}>{e.campaignName || '—'}</td>
                  <td style={td()}>{e.category}</td>
                  <td style={td()}>{e.vendor || '—'}</td>
                  <td style={td()}>{e.invoiceNo || '—'}</td>
                  <td style={td(true)}>{fmtMoney(e.amount, m.settings.currency)}</td>
                  <td style={td(true)}>{e.taxPct}%</td>
                  <td style={td(true)}><b>{fmtMoney(e.total, m.settings.currency)}</b></td>
                  <td style={td()}><Badge status={e.status} /></td>
                  <td style={td()}><StatusChip status={e.paymentStatus} /></td>
                  <td style={td()}>
                    <button className="btn-ghost btn-xs" onClick={() => setDetailId(e.id)}>View</button>
                    {['Draft', 'Rejected'].includes(e.status) && (
                      <button className="btn-ghost btn-xs" onClick={() => { setForm({ ...e }); setFiles(e.attachments || []); setFormOpen(true); }}>Edit</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty text={m.expenses.length ? 'No expenses match the filters' : 'No marketing expenses recorded yet — submit the first expense'} />}
      </div>

      {/* Submit / edit modal */}
      {formOpen && (
        <Modal open onClose={guard.ask} title={`Submit Expense — ${form.id}`} size="lg" footer={
          <>
            <button className="btn-outline btn-sm" onClick={guard.ask}>Cancel</button>
            <button className="btn-secondary btn-sm" onClick={() => save(false)}>Save Draft</button>
            <button className="btn-primary btn-sm" onClick={() => save(true)}>Submit for Approval</button>
          </>
        }>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: '62vh', overflow: 'auto', paddingRight: 4 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Expense ID</label>
                <input value={form.id} readOnly style={{ ...inputStyle, width: '100%', background: 'var(--fac-surface-2)', color: 'var(--fac-text-sub)' }} /></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Expense Date *</label>
                <input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} style={{ ...inputStyle, width: '100%' }} /></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Campaign</label>
                <select value={form.campaignId} onChange={e => setForm(f => ({ ...f, campaignId: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>
                  <option value="">— none —</option>
                  {m.campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Expense Category *</label>
                <select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>{EXPENSE_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Vendor</label>
                <input value={form.vendor} onChange={e => setForm(f => ({ ...f, vendor: e.target.value }))} list="mkt-vendor-list" style={{ ...inputStyle, width: '100%' }} />
                <datalist id="mkt-vendor-list">{m.vendors.map(v => <option key={v.id} value={v.name} />)}</datalist></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Purchase Order Reference</label>
                <input value={form.poRef} onChange={e => setForm(f => ({ ...f, poRef: e.target.value }))} style={{ ...inputStyle, width: '100%' }} /></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Invoice Number</label>
                <input value={form.invoiceNo} onChange={e => setForm(f => ({ ...f, invoiceNo: e.target.value }))} style={{ ...inputStyle, width: '100%' }} />
                {dupInvoice && <div style={{ fontSize: 12, color: 'var(--fac-danger)', marginTop: 2 }}>âš  Duplicate: invoice already recorded on expense {dupInvoice.id}</div>}</div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Budget Line</label>
                <select value={form.budgetId} onChange={e => setForm(f => ({ ...f, budgetId: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>
                  <option value="">— none —</option>
                  {m.budgets.filter(b => b.status === 'Approved').map(b => <option key={b.id} value={b.id}>{b.id} · {b.category} (avail. check on save)</option>)}
                </select>
                {budgetHealth && (
                  <div style={{ fontSize: 12, marginTop: 2, color: budgetHealth.over ? '#B91C1C' : '#15803D' }}>
                    {budgetHealth.over ? `âš  Over budget by ${fmtMoney(total - budgetHealth.available, m.settings.currency)} (available ${fmtMoney(budgetHealth.available, m.settings.currency)})` : `✓ Within budget ${budgetHealth.b.id} (available ${fmtMoney(budgetHealth.available, m.settings.currency)})`}
                  </div>
                )}</div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Description *</label>
                <input value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} style={{ ...inputStyle, width: '100%' }} /></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Amount (AED) *</label>
                <input type="number" min={0} step="0.01" value={form.amount || ''} onChange={e => setForm(f => ({ ...f, amount: Number(e.target.value) || 0 }))} style={{ ...inputStyle, width: '100%' }} /></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Tax %</label>
                <input type="number" min={0} max={100} value={form.taxPct} onChange={e => setForm(f => ({ ...f, taxPct: Number(e.target.value) || 0 }))} style={{ ...inputStyle, width: '100%' }} /></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Total (auto)</label>
                <input value={fmtMoney(total, m.settings.currency)} readOnly style={{ ...inputStyle, width: '100%', background: 'var(--fac-surface-2)', color: 'var(--fac-text)', fontWeight: 700 }} /></div>
            </div>
            <FileField files={files} setFiles={setFiles} />
            <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Notes</label>
              <textarea rows={2} value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} style={{ ...inputStyle, width: '100%', resize: 'vertical' }} /></div>
          </div>
        </Modal>
      )}

      {/* Detail */}
      {detail && (
        <Modal open onClose={() => setDetailId(null)} title={`Expense ${detail.id} — ${detail.description}`} size="md" footer={
          <>
            {detail.status === 'Draft' && <button className="btn-primary btn-sm" onClick={() => transition(detail, 'Pending Approval')}>Submit for Approval</button>}
            {detail.status === 'Pending Approval' && m.canApprove && (
              <>
                <button className="btn-primary btn-sm" disabled={detail.submittedBy === m.me} title={detail.submittedBy === m.me ? 'Separation of duties' : undefined} style={detail.submittedBy === m.me ? { opacity: 0.5 } : undefined} onClick={() => transition(detail, 'Approved')}>Approve</button>
                <button className="btn-outline btn-sm" onClick={() => setReasonModal({ open: true, decision: 'Returned' })}>Return for Revision</button>
                <button className="btn-danger btn-sm" onClick={() => setReasonModal({ open: true, decision: 'Rejected' })}>Reject</button>
              </>
            )}
            {detail.status === 'Approved' && (
              <button className="btn-primary btn-sm" onClick={() => sendToFinance(detail)}>Send to Finance</button>
            )}
            {detail.status === 'Sent to Finance' && m.canApprove && (
              <>
                <button className="btn-primary btn-sm" onClick={() => setPayModal({ open: true, status: 'Paid', ref: '' })}>Confirm Paid (finance)</button>
                <button className="btn-secondary btn-sm" onClick={() => setPayModal({ open: true, status: 'Partially Paid', ref: '' })}>Confirm Partially Paid</button>
              </>
            )}
            {detail.status === 'Partially Paid' && m.canApprove && (
              <button className="btn-primary btn-sm" onClick={() => setPayModal({ open: true, status: 'Paid', ref: '' })}>Confirm Fully Paid</button>
            )}
            {['Draft', 'Pending Approval'].includes(detail.status) && (
              <button className="btn-danger btn-sm" onClick={() => transition(detail, 'Cancelled')}>Cancel</button>
            )}
            <button className="btn-ghost btn-sm" onClick={() => { setForm({ ...detail }); setFiles(detail.attachments || []); setFormOpen(true); setDetailId(null); }}>Edit Draft</button>
          </>
        }>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', background: 'var(--fac-surface-2)', border: '1px solid #EDF1F7', borderRadius: 10, padding: '8px 12px', marginBottom: 12 }}>
            <Badge status={detail.status} />
            <StatusChip status={detail.paymentStatus} />
            <span style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>Submitted by <b>{detail.submittedBy || '—'}</b></span>
            <span style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>Total <b>{fmtMoney(detail.total, m.settings.currency)}</b></span>
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, marginBottom: 12 }}>
            <tbody>
              {[
                ['Date', fmtDate(detail.date)],
                ['Campaign', detail.campaignName || '—'],
                ['Category', detail.category],
                ['Vendor', detail.vendor || '—'],
                ['PO Reference', detail.poRef || '—'],
                ['Invoice â„–', detail.invoiceNo || '—'],
                ['Amount', fmtMoney(detail.amount, m.settings.currency)],
                ['Tax', `${detail.taxPct}% (${fmtMoney(Math.round((detail.total - detail.amount) * 100) / 100, m.settings.currency)})`],
                ['Total', fmtMoney(detail.total, m.settings.currency)],
                ['Budget Line', detail.budgetId || '—'],
              ].map(([k, v]) => (
                <tr key={k} style={{ borderBottom: '1px solid #F1F5F9' }}><td style={td()}><b>{k}</b></td><td style={td()}>{v}</td></tr>
              ))}
            </tbody>
          </table>
          {detail.decisionReason && <div style={{ fontSize: 12, color: 'var(--fac-danger)', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 6, padding: '6px 10px', marginBottom: 10 }}>Decision note: {detail.decisionReason}</div>}
          <div style={{ marginBottom: 10 }}><b style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>Attachments:</b> <AttachmentList files={detail.attachments || []} /></div>
          {detail.notes && <div style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginBottom: 10 }}>Notes: {detail.notes}</div>}
          <b style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>Approval & payment history:</b>
          {(detail.history || []).length ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 200, overflow: 'auto', marginTop: 6 }}>
              {[...(detail.history || [])].reverse().map((h, i) => (
                <div key={i} style={{ fontSize: 12, background: 'var(--fac-surface-2)', borderRadius: 6, padding: '5px 8px', color: 'var(--fac-text-sub)' }}>
                  <b>{h.user}</b> · {h.action}{h.details ? <> — <span style={{ color: 'var(--fac-text-sub)' }}>{h.details}</span></> : null} <span style={{ color: 'var(--fac-text-mute)' }}>· {h.time}</span>
                </div>
              ))}
            </div>
          ) : <Empty text="No history recorded yet" />}
        </Modal>
      )}

      {/* Finance confirmation */}
      <Modal open={payModal.open} onClose={() => setPayModal(p => ({ ...p, open: false }))} title={`Finance Confirmation — ${payModal.status}`} size="sm" footer={
        <>
          <button className="btn-outline btn-sm" onClick={() => setPayModal(p => ({ ...p, open: false }))}>Cancel</button>
          <button className="btn-primary btn-sm" onClick={() => confirmPayment(payModal.status, payModal.ref)}>Record {payModal.status}</button>
        </>
      }>
        <p style={{ fontSize: 12, color: '#92400E', background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 10, padding: '8px 10px' }}>
          This records payment manually after confirmation from the Finance system. The status becomes <b>{payModal.status}</b> only through this explicit confirmation.
        </p>
        <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', textTransform: 'uppercase', display: 'block', marginBottom: 4 }}>Finance Reference (payment â„– / receipt) *</label>
        <input value={payModal.ref} onChange={e => setPayModal(p => ({ ...p, ref: e.target.value }))} style={{ ...inputStyle, width: '100%' }} />
      </Modal>

      <ReasonPrompt
        open={reasonModal.open}
        title={reasonModal.decision === 'Rejected' ? 'Reject Expense' : 'Return Expense for Revision'}
        onClose={() => setReasonModal(r => ({ ...r, open: false }))}
        onConfirm={reason => {
          const e = m.expenses.find(x => x.id === detailId);
          if (e) transition(e, reasonModal.decision === 'Rejected' ? 'Rejected' : 'Draft', { reason });
          setReasonModal(r => ({ ...r, open: false }));
          setDetailId(null);
        }}
      />
      {guard.modal}
    </div>
  );
}
