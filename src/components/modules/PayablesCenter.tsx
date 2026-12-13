'use client';
import {INVOICE_VAT_CODES,EMIRATES} from '@/lib/vat-codes';


/**
 * Payables Center — suppliers, supplier invoices, payments, allocation, aging.
 * Backed by /api/ap/* (server DB). GL journals post on approve/allocate.
 */
import { financeReport, useFinanceReport } from '@/components/reports/FinanceReportDownloads';
import type { BudgetHistoryEntry, FinanceBudget } from '@/types';
import { useState, useEffect, useCallback } from 'react';
import { apiJson } from '@/lib/api-client';
import { ModuleSubNav } from '@/components/ui/ModuleSubNav';
import PageActionBar, { ActionSearch } from '@/components/ui/PageActionBar';
import { filterByQuery } from '@/lib/search-filter';
import { round2 } from '@/lib/accounting';

const fc = (n: number) => 'AED ' + (Number(n) || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);

type Tab = 'invoices' | 'suppliers' | 'payments' | 'aging';

interface Supplier { id: string; code: string; name: string; email: string; phone: string; trn: string; paymentTerms: string; status: string }
interface InvLine { description: string; quantity: number; unitPrice: number; vatRate: number; taxCode?: string; emirate?: string; recoverablePercent?: number; evidenceReference?: string; taxDate?: string; accountId?: string }
interface Invoice { id: string; invoiceNo: string; supplierInvoiceNo?: string; supplierId: string; date: string; dueDate: string; subtotal: number; vatAmount: number; totalAmount: number; paidAmount: number; status: string; lines?: InvLine[] }
interface Payment { id: string; paymentNo: string; supplierId: string; date: string; amount: number; allocatedAmount: number; paymentMethod: string; status: string; approvedBy?: string; approvedAt?: string }
interface CurrentActor { username?: string; role?: string; dept?: string }
interface BankAccount { id: string; name: string; glAccountId: string; isActive: number }
interface ExpenseAccount { id: string; code: string; name: string; type: string; isActive: number }

const badge = (s: string) => {
  const m: Record<string, string> = {
    Draft: 'badge-gray', Submitted: 'badge-blue', Approved: 'badge-green', Partial: 'badge-gold',
    Paid: 'badge-green', Overdue: 'badge-red', Cancelled: 'badge-gray', Active: 'badge-green',
    Unallocated: 'badge-gray', 'Partially Allocated': 'badge-gold', Allocated: 'badge-green',
  };
  return <span className={`badge ${m[s] || 'badge-gray'}`}>{s}</span>;
};

export default function PayablesCenter({ onBudgetPosted, currentUser }: {
  onBudgetPosted?: (budget: FinanceBudget, commitment: BudgetHistoryEntry) => void;
  currentUser?: CurrentActor;
} = {}) {
  const [tab, setTab] = useState<Tab>(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('tab') === 'aging' ? 'aging' : 'invoices');
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [expenseAccounts, setExpenseAccounts] = useState<ExpenseAccount[]>([]);
  const [aging, setAging] = useState<{ aging: Record<string, unknown>[]; summary: Record<string, { count: number; amount: number }>; totals: { totalInvoices: number; totalBalance: number; totalOverdue: number } } | null>(null);
  const invoiceFilter = typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('invoice');
  const agingRows = aging?.aging.filter(row => !invoiceFilter || row.invoiceId === invoiceFilter) ?? [];
  const [msg, setMsg] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);

  /* One form for both creating and correcting a vendor. The email here is the
     address a purchase order is sent to, so being unable to fix it meant an
     order could never go out without deleting the supplier. */
  const [supForm, setSupForm] = useState<{ id?: string; name: string; email: string; phone: string; trn: string; paymentTerms: string } | null>(null);
  const [commitmentChoices, setCommitmentChoices] = useState<{ id: string; itemName: string; department: string; amount: number }[]>([]);
  const [commitmentStatus, setCommitmentStatus] = useState('');
  const [invForm, setInvForm] = useState<{ supplierId: string; date: string; dueDate: string; purchaseRequestId: string; reference: string; lines: InvLine[] } | null>(null);
  const [payForm, setPayForm] = useState<{ supplierId: string; date: string; amount: number; paymentMethod: string; reference: string; bankAccountId: string } | null>(null);
  const [allocForm, setAllocForm] = useState<{ allocationId: string; paymentId: string; invoiceId: string; amount: number } | null>(null);

  const openInvoiceForm = () => {
    setInvForm({ supplierId: suppliers[0]?.id || '', date: today(), dueDate: today(), purchaseRequestId: '', reference: '',
      lines: [{ description: '', quantity: 1, unitPrice: 0, vatRate: 5, taxCode: 'STANDARD', recoverablePercent: 100 }] });
    setCommitmentStatus('Loading purchase commitments…');
    setCommitmentChoices([]);
    void apiJson<{ id: string; itemName: string; department: string; amount: number }[]>('/api/finance/purchase-requests')
      .then(choices => {
        setCommitmentChoices(choices);
        setCommitmentStatus(choices.length ? '' : 'No received purchases with open commitments.');
      })
      .catch(() => setCommitmentStatus('Purchase commitments could not be loaded.'));
  };

  const supName = useCallback((id: string) => suppliers.find(s => s.id === id)?.name || id, [suppliers]);

  const load = useCallback(async () => {
    try {
      const [s, i, p, banks, chart] = await Promise.all([
        apiJson<Supplier[]>('/api/ap/suppliers'),
        apiJson<Invoice[]>('/api/ap/invoices'),
        apiJson<Payment[]>('/api/ap/payments'),
        apiJson<BankAccount[]>('/api/bank/accounts'),
        apiJson<ExpenseAccount[]>('/api/accounting?table=chart_of_accounts'),
      ]);
      setSuppliers(s || []); setInvoices(i || []); setPayments(p || []);
      setBankAccounts(banks.filter(bank => bank.glAccountId && Number(bank.isActive) === 1));
      setExpenseAccounts(chart.filter(account => account.type === 'Expense' && Number(account.isActive) !== 0));
    } catch { setMsg('Failed to load payables data'); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const loadAging = useCallback(async () => {
    try { setAging(await apiJson('/api/ap/aging')); } catch { setMsg('Failed to load aging'); }
  }, []);
  useEffect(() => { if (tab === 'aging') void loadAging(); }, [tab, loadAging]);

  async function saveSupplier() {
    if (!supForm?.name) return setMsg('Supplier name is required');
    setBusy(true);
    try {
      await apiJson(supForm.id ? '/api/ap/suppliers' : '/api/ap/suppliers', {
        method: supForm.id ? 'PATCH' : 'POST', body: JSON.stringify(supForm),
      });
      setMsg(supForm.id ? 'Supplier updated' : 'Supplier created'); setSupForm(null); load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function saveInvoice() {
    if (!invForm?.supplierId || !invForm.lines.length || invForm.lines.some(l => !l.description.trim() || !Number.isFinite(l.quantity) || l.quantity <= 0 || !Number.isFinite(l.unitPrice) || l.unitPrice <= 0 || !Number.isFinite(l.vatRate) || ![0, 5].includes(l.vatRate))) return setMsg('Select a supplier. Each line needs a description, positive quantity and price, and a UAE VAT classification of 0% or 5%.');
    setBusy(true);
    try {
      await apiJson('/api/ap/invoices', { method: 'POST', body: JSON.stringify({
        ...invForm, reference: '', supplierInvoiceNo: invForm.reference,
      }) });
      setMsg('Invoice created'); setInvForm(null); load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function savePayment() {
    if (!payForm?.supplierId || !payForm.date || payForm.amount <= 0) return setMsg('Supplier, date, and a positive amount are required');
    if (payForm.paymentMethod !== 'Cash' && !payForm.bankAccountId) return setMsg('Select the bank account used for the payment.');
    setBusy(true);
    try {
      await apiJson('/api/ap/payments', { method: 'POST', body: JSON.stringify(payForm) });
      setMsg('Payment created — a second Finance manager must approve it before allocation'); setPayForm(null); load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function approvePayment(id: string) {
    setBusy(true);
    try {
      await apiJson(`/api/ap/payments/${id}/approve`, { method: 'POST', body: '{}' });
      setMsg('Payment approved — it can now be allocated to invoices'); load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  const canApprovePayments = !!currentUser && (['Super Admin', 'admin'].includes(String(currentUser.role)) ||
    (String(currentUser.role) === 'Manager' && currentUser.dept === 'Finance'));

  async function saveAllocation() {
    if (!allocForm?.paymentId || !allocForm.invoiceId || !allocForm.amount) return setMsg('All fields are required');
    setBusy(true);
    try {
      const res = await apiJson<{ invoiceStatus: string }>('/api/ap/payments/allocate', { method: 'POST', body: JSON.stringify(allocForm) });
      setMsg(`Allocated — invoice is now ${res.invoiceStatus}`); setAllocForm(null); load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function invAction(id: string, action: string) {
    setBusy(true);
    try {
      const result = await apiJson<{ budget?: FinanceBudget; commitment?: BudgetHistoryEntry }>(
        `/api/ap/invoices/${id}`, { method: 'POST', body: JSON.stringify({ action }) });
      if (result.budget && result.commitment) onBudgetPosted?.(result.budget, result.commitment);
      setMsg(`Invoice ${action} OK`); load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'invoices', label: `Invoices (${invoices.length})` },
    { id: 'suppliers', label: `Suppliers (${suppliers.length})` },
    { id: 'payments', label: `Payments (${payments.length})` },
    { id: 'aging', label: 'Aging' },
  ];

  /* One search box on the action line filters the register and its export. */
  const shownInvoices = filterByQuery(invoices, query);
  const shownSuppliers = filterByQuery(suppliers, query);
  const shownPayments = filterByQuery(payments, query);

  useFinanceReport(() => {
    if (tab === 'suppliers') return financeReport('Suppliers', shownSuppliers, [
      ['Code', 'code'], ['Supplier', 'name'], ['TRN', 'trn'], ['Terms', 'paymentTerms'], ['Status', 'status'],
    ]);
    if (tab === 'payments') return financeReport('Supplier Payments', shownPayments, [
      ['Payment', 'paymentNo'], ['Supplier', row => supName(row.supplierId)], ['Date', 'date'],
      ['Amount', 'amount'], ['Allocated', 'allocatedAmount'], ['Method', 'paymentMethod'],
      ['Approved by', row => row.approvedBy || 'Awaiting approval'], ['Status', 'status'],
    ]);
    if (tab === 'aging') return aging ? financeReport('Payables Aging', agingRows, [
      ['Invoice', 'invoiceNo'], ['Supplier', 'supplierName'], ['Due', 'dueDate'], ['Balance', 'balance'],
      ['Days Overdue', 'daysOverdue'], ['Bucket', 'bucket'],
    ]) : null;
    return financeReport('Supplier Invoices', shownInvoices, [
      ['FAC Purchase Invoice No.', 'invoiceNo'], ['Supplier Invoice No.', 'supplierInvoiceNo'], ['Supplier', row => supName(row.supplierId)], ['Date', 'date'], ['Due', 'dueDate'],
      ['Subtotal', 'subtotal'], ['VAT', 'vatAmount'], ['Total', 'totalAmount'], ['Paid', 'paidAmount'], ['Status', 'status'],
    ]);
  });

  return (
    <div>
      <PageActionBar title="Accounts Payable">
        <ActionSearch value={query} onChange={setQuery} placeholder="Search invoices, suppliers, payments…" />
        {tab === 'invoices' && <button className="btn-primary-alt" onClick={openInvoiceForm}>+ New Supplier Bill</button>}
        {tab === 'suppliers' && <button className="btn-primary-alt" onClick={() => setSupForm({ name: '', email: '', phone: '', trn: '', paymentTerms: 'Net 30' })}>+ New Supplier</button>}
        {tab === 'payments' && <button className="btn-primary-alt" onClick={() => setPayForm({ supplierId: suppliers[0]?.id || '', date: today(), amount: 0, paymentMethod: 'Cash', reference: '', bankAccountId: '' })}>+ Record Supplier Payment</button>}
        {tab === 'payments' && <button className="btn-secondary" onClick={() => {
          const allocationId = Array.from(crypto.getRandomValues(new Uint8Array(18)), byte => byte.toString(16).padStart(2, '0')).join('');
          setAllocForm({ allocationId, paymentId: '', invoiceId: '', amount: 0 });
        }}>Allocate</button>}
      </PageActionBar>

      {msg && <div style={{ padding: '8px 12px', marginBottom: 12, background: 'var(--row-hover)', borderRadius: 10, fontSize: 13 }}>{msg}</div>}

      <ModuleSubNav label="Payables screens" tabs={tabs} active={tab}
        onSelect={id => { setTab(id as Tab); }} />

      {tab === 'invoices' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Invoice #</th><th>Supplier</th><th>Date</th><th>Due</th><th>Total</th><th>Paid</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {shownInvoices.map(inv => (
                <tr key={inv.id}>
                  <td>{inv.invoiceNo.startsWith('DRAFT-') ? 'Draft' : inv.invoiceNo}{inv.supplierInvoiceNo && <div>Supplier: {inv.supplierInvoiceNo}</div>}</td><td>{supName(inv.supplierId)}</td><td>{inv.date}</td><td>{inv.dueDate}</td>
                  <td>{fc(inv.totalAmount)}</td><td>{fc(inv.paidAmount)}</td><td>{badge(inv.status)}</td>
                  <td style={{ display: 'flex', gap: 4 }}>
                    {inv.status === 'Draft' && <button className="btn-xs btn-ghost" disabled={busy} onClick={() => invAction(inv.id, 'submit')}>Submit</button>}
                    {inv.status === 'Submitted' && <button className="btn-xs btn-ghost" disabled={busy} onClick={() => invAction(inv.id, 'approve')}>Approve</button>}
                    {!['Paid', 'Partial', 'Cancelled'].includes(inv.status) && <button className="btn-xs btn-ghost" disabled={busy} onClick={() => {
                      if (!['Approved', 'Overdue'].includes(inv.status) || confirm('Cancel this bill and reverse its ledger posting?')) void invAction(inv.id, 'cancel');
                    }}>Cancel</button>}
                  </td>
                </tr>
              ))}
              {!shownInvoices.length && <tr><td colSpan={8} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No supplier invoices yet</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'suppliers' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Code</th><th>Name</th><th>Email</th><th>TRN</th><th>Terms</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {shownSuppliers.map(s => (
                <tr key={s.id}><td>{s.code}</td><td>{s.name}</td><td>{s.email || <span style={{ color: 'var(--text-muted)' }}>not recorded</span>}</td><td>{s.trn}</td><td>{s.paymentTerms}</td><td>{badge(s.status)}</td>
                  <td><button className="btn-secondary" onClick={() => setSupForm({
                    id: s.id, name: s.name, email: s.email || '', phone: s.phone || '', trn: s.trn || '', paymentTerms: s.paymentTerms || 'Net 30',
                  })}>Edit</button></td></tr>
              ))}
              {!shownSuppliers.length && <tr><td colSpan={7} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No suppliers yet</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'payments' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Payment #</th><th>Supplier</th><th>Date</th><th>Amount</th><th>Allocated</th><th>Method</th><th>Approved by</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {shownPayments.map(p => (
                <tr key={p.id}>
                  <td>{p.paymentNo}</td><td>{supName(p.supplierId)}</td><td>{p.date}</td><td>{fc(p.amount)}</td><td>{fc(p.allocatedAmount)}</td><td>{p.paymentMethod}</td>
                  <td>{p.approvedBy || <span style={{ color: 'var(--text-muted)' }}>Awaiting approval</span>}</td>
                  <td>{badge(p.status)}</td>
                  <td style={{ display: 'flex', gap: 4 }}>
                    {canApprovePayments && !p.approvedBy && <button className="btn-xs btn-ghost" disabled={busy} onClick={() => approvePayment(p.id)}>Approve</button>}
                  </td>
                </tr>
              ))}
              {!shownPayments.length && <tr><td colSpan={9} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No payments yet</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'aging' && aging && (
        <>
          {invoiceFilter && <p>Showing one invoice. <a href="?tab=aging">Show all invoices</a></p>}
          {!invoiceFilter && <div className="stat-grid-4" style={{ marginBottom: 14 }}>
            {Object.entries(aging.summary).map(([bucket, v]) => (
              <div key={bucket} className="stat-tile"><div className="stat-lbl">{bucket}</div><div className="stat-val">{fc(v.amount)}</div><div className="stat-trend">{v.count} invoices</div></div>
            ))}
          </div>}
          <div className="table-wrap">
            <table>
              <thead><tr><th>Invoice #</th><th>Supplier</th><th>Due</th><th>Balance</th><th>Days Overdue</th><th>Bucket</th></tr></thead>
              <tbody>
                {agingRows.map((a, i) => (
                  <tr key={i}><td>{String(a.invoiceNo)}</td><td>{String(a.supplierName)}</td><td>{String(a.dueDate)}</td><td>{fc(Number(a.balance))}</td><td>{String(a.daysOverdue)}</td><td>{String(a.bucket)}</td></tr>
                ))}
                {!agingRows.length && <tr><td colSpan={6} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>Nothing outstanding</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* ── Modals ─────────────────────────────────────────────────────────── */}
      {supForm && (
        <div className="modal-overlay" onClick={() => setSupForm(null)}>
          <div className="modal finance-entry-form" onClick={e => e.stopPropagation()}>
            <div className="card-title" style={{ marginBottom: 14 }}>{supForm.id ? 'Edit Supplier' : 'New Supplier'}</div>
            <div className="form-group"><label className="form-label">Name *</label><input className="form-input" value={supForm.name} onChange={e => setSupForm({ ...supForm, name: e.target.value })} /></div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Email</label><input className="form-input" value={supForm.email} onChange={e => setSupForm({ ...supForm, email: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Phone</label><input className="form-input" value={supForm.phone} onChange={e => setSupForm({ ...supForm, phone: e.target.value })} /></div>
            </div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">TRN</label><input className="form-input" value={supForm.trn} onChange={e => setSupForm({ ...supForm, trn: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Payment Terms</label><input className="form-input" value={supForm.paymentTerms} onChange={e => setSupForm({ ...supForm, paymentTerms: e.target.value })} /></div>
            </div>
            {msg && <p className="finance-form-message" role="status">{msg}</p>}<div className="form-actions"><button className="btn-cancel" onClick={() => setSupForm(null)}>Cancel</button><button className="btn-submit" disabled={busy} onClick={saveSupplier}>Save</button></div>
          </div>
        </div>
      )}

      {invForm && (
        <div className="modal-overlay" onClick={() => setInvForm(null)}>
          <div className="modal finance-entry-form" onClick={e => e.stopPropagation()} style={{ maxWidth: 720 }}>
            <div className="card-title" style={{ marginBottom: 14 }}>New Supplier Invoice</div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Supplier *</label>
                <select className="form-select" value={invForm.supplierId} onChange={e => setInvForm({ ...invForm, supplierId: e.target.value })}>
                  {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className="form-group"><label className="form-label" htmlFor="supplier-bill-date">Bill Date</label><input id="supplier-bill-date" type="date" className="form-input" value={invForm.date} onChange={e => setInvForm({ ...invForm, date: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Due Date</label><input type="date" className="form-input" value={invForm.dueDate} onChange={e => setInvForm({ ...invForm, dueDate: e.target.value })} /></div>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="ap-purchase-request">Finance purchase request ID (optional)</label>
              <select id="ap-purchase-request" className="form-select" value={invForm.purchaseRequestId}
                onChange={e => setInvForm({ ...invForm, purchaseRequestId: e.target.value })}>
                <option value="">No linked purchase</option>
                {commitmentChoices.map(choice => <option key={choice.id} value={choice.id}>
                  {choice.id} · {choice.itemName} · {choice.department} · {fc(choice.amount)}
                </option>)}
              </select>
              {commitmentStatus && <small role="status" style={{ display: 'block' }}>{commitmentStatus}</small>}
              <small>Approving a linked invoice records the expense against its reserved budget.</small>
            </div>
            {<div className="form-group"><label className="form-label" htmlFor="supplier-bill-reference">Supplier Invoice No.</label>
              <input id="supplier-bill-reference" className="form-input" value={invForm.reference} onChange={e => setInvForm({ ...invForm, reference: e.target.value })} />
            </div>}
            {invForm.lines.map((l, i) => (
              <div key={i} className="form-row" style={{ alignItems: 'end' }}>
                <div className="form-group"><label className="form-label">Description</label>
                  <input className="form-input" value={l.description} onChange={e => { const lines = [...invForm.lines]; lines[i] = { ...l, description: e.target.value }; setInvForm({ ...invForm, lines }); }} /></div>
                <div className="form-group"><label className="form-label" htmlFor={`bill-expense-${i}`}>Expense account</label>
                  <select id={`bill-expense-${i}`} className="form-select" value={l.accountId || ''} onChange={e => {
                    const lines = [...invForm.lines]; lines[i] = { ...l, accountId: e.target.value }; setInvForm({ ...invForm, lines });
                  }}>
                    <option value="">Default expense account</option>
                    {expenseAccounts.map(a => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
                  </select>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <select className="form-select" aria-label="Tax classification" style={{width:160}} value={l.taxCode||(l.vatRate===0?'ZERO':'STANDARD')} onChange={e=>{const lines=[...invForm.lines];lines[i]={...l,taxCode:e.target.value,vatRate:e.target.value==='STANDARD'?5:0};setInvForm({...invForm,lines});}}>{INVOICE_VAT_CODES.map(c=><option key={c.value} value={c.value}>{c.label}</option>)}</select>
                  <input type="number" className="form-input" aria-label="Recoverable VAT percent" title="Recoverable VAT %" min="0" max="100" style={{width:90}} value={l.recoverablePercent??100} onChange={e=>{const lines=[...invForm.lines];lines[i]={...l,recoverablePercent:Number(e.target.value)};setInvForm({...invForm,lines});}} />
                  <input className="form-input" aria-label="Tax invoice evidence reference" placeholder="Tax invoice evidence reference" value={l.evidenceReference||''} onChange={e=>{const lines=[...invForm.lines];lines[i]={...l,evidenceReference:e.target.value};setInvForm({...invForm,lines});}} />
                  <input type="number" className="form-input" style={{ width: 70 }} title="Qty" value={l.quantity} onChange={e => { const lines = [...invForm.lines]; lines[i] = { ...l, quantity: Number(e.target.value) }; setInvForm({ ...invForm, lines }); }} />
                  <input type="number" className="form-input" style={{ width: 100 }} title="Unit price" value={l.unitPrice} onChange={e => { const lines = [...invForm.lines]; lines[i] = { ...l, unitPrice: Number(e.target.value) }; setInvForm({ ...invForm, lines }); }} />
                  <input type="number" className="form-input" style={{ width: 75 }} aria-label="VAT rate (%)" readOnly title="Set by the tax classification" min="0" max="100" step="0.01" value={l.vatRate} onChange={e => { const lines = [...invForm.lines]; lines[i] = { ...l, vatRate: Number(e.target.value), taxCode: Number(e.target.value)===0?'ZERO':'STANDARD' }; setInvForm({ ...invForm, lines }); }} />
                  <button className="btn-icon" onClick={() => setInvForm({ ...invForm, lines: invForm.lines.filter((_, j) => j !== i) })}>✕</button>
                </div>
              </div>
            ))}
            <button className="btn-sm btn-ghost" style={{ marginTop: 8 }} onClick={() => setInvForm({ ...invForm, lines: [...invForm.lines, { description: '', quantity: 1, unitPrice: 0, vatRate: 5, taxCode: 'STANDARD', recoverablePercent: 100 }] })}>+ Line</button>
            <div style={{ marginTop: 12, fontWeight: 700 }}>Total: {fc(round2(invForm.lines.reduce((s, l) => {
              const net = round2(l.quantity * l.unitPrice);
              return s + net + round2(net * l.vatRate / 100);
            }, 0)))}</div>
            {msg && <p className="finance-form-message" role="status">{msg}</p>}<div className="form-actions"><button className="btn-cancel" onClick={() => setInvForm(null)}>Cancel</button><button className="btn-submit" disabled={busy} onClick={saveInvoice}>Save Bill Draft</button></div>
          </div>
        </div>
      )}

      {payForm && (
        <div className="modal-overlay" onClick={() => setPayForm(null)}>
          <div className="modal finance-entry-form" onClick={e => e.stopPropagation()}>
            <div className="card-title" style={{ marginBottom: 14 }}>New Payment</div>
            <div className="form-group"><label className="form-label">Supplier *</label>
              <select className="form-select" value={payForm.supplierId} onChange={e => setPayForm({ ...payForm, supplierId: e.target.value })}>
                {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Amount *</label><input type="number" className="form-input" value={payForm.amount} onChange={e => setPayForm({ ...payForm, amount: Number(e.target.value) })} /></div>
              <div className="form-group"><label className="form-label">Method</label>
                <select className="form-select" value={payForm.paymentMethod} onChange={e => setPayForm({ ...payForm, paymentMethod: e.target.value })}>
                  <option>Bank Transfer</option><option>Cash</option><option>Cheque</option>
                </select>
              </div>
            </div>
            <div className="form-group"><label className="form-label">Reference</label><input className="form-input" value={payForm.reference} onChange={e => setPayForm({ ...payForm, reference: e.target.value })} /></div>
            <div className="form-group"><label className="form-label" htmlFor="supplier-payment-date">Payment date</label><input id="supplier-payment-date" type="date" className="form-input" value={payForm.date} onChange={e => setPayForm({ ...payForm, date: e.target.value })} /></div>
            <div className="form-group"><label className="form-label" htmlFor="supplier-payment-bank">Cash or bank account</label>
              <select id="supplier-payment-bank" className="form-select" value={payForm.bankAccountId} onChange={e => setPayForm({ ...payForm, bankAccountId: e.target.value })}>
                <option value="">Default cash account</option>
                {bankAccounts.map(bank => <option key={bank.id} value={bank.id}>{bank.name}</option>)}
              </select>
            </div>
            {msg && <p className="finance-form-message" role="status">{msg}</p>}<div className="form-actions"><button className="btn-cancel" onClick={() => setPayForm(null)}>Cancel</button><button className="btn-submit" disabled={busy} onClick={savePayment}>Save</button></div>
          </div>
        </div>
      )}

      {allocForm && (
        <div className="modal-overlay" onClick={() => setAllocForm(null)}>
          <div className="modal finance-entry-form" onClick={e => e.stopPropagation()}>
            <div className="card-title" style={{ marginBottom: 14 }}>Allocate Payment</div>
            <div className="form-group"><label className="form-label">Payment *</label>
              <select className="form-select" value={allocForm.paymentId} onChange={e => setAllocForm({ ...allocForm, paymentId: e.target.value, invoiceId: '' })}>
                <option value="">Select payment</option>
                {payments.filter(p => p.amount > p.allocatedAmount).map(p => <option key={p.id} value={p.id}>{p.paymentNo} — unallocated {fc(p.amount - p.allocatedAmount)}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Invoice *</label>
              <select className="form-select" value={allocForm.invoiceId} onChange={e => setAllocForm({ ...allocForm, invoiceId: e.target.value })}>
                <option value="">Select invoice</option>
                {invoices.filter(i => i.supplierId === payments.find(p => p.id === allocForm.paymentId)?.supplierId &&
                  ['Approved', 'Partial', 'Overdue'].includes(i.status) && i.totalAmount > i.paidAmount)
                  .map(i => <option key={i.id} value={i.id}>{i.invoiceNo} — outstanding {fc(i.totalAmount - i.paidAmount)}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Amount *</label><input type="number" className="form-input" value={allocForm.amount} onChange={e => setAllocForm({ ...allocForm, amount: Number(e.target.value) })} /></div>
            {msg && <p className="finance-form-message" role="status">{msg}</p>}<div className="form-actions"><button className="btn-cancel" onClick={() => setAllocForm(null)}>Cancel</button><button className="btn-submit" disabled={busy} onClick={saveAllocation}>Allocate</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
