'use client';
import { PageSummary, type SummaryItem, count, sum, n0, isPast, inMonth, aedShort } from '@/components/ui/PageSummary';
import {INVOICE_VAT_CODES,EMIRATES} from '@/lib/vat-codes';

/**
 * Receivables Center — customers, invoices, receipts, credit notes, aging, dunning.
 * Backed by /api/ar/* (server DB). GL journals post automatically on send/pay.
 */
import { financeReport, useFinanceReport } from '@/components/reports/FinanceReportDownloads';
import { useState, useEffect, useCallback } from 'react';
import { apiJson } from '@/lib/api-client';
import { ModuleSubNav } from '@/components/ui/ModuleSubNav';
import PageActionBar, { ActionSearch } from '@/components/ui/PageActionBar';
import { filterByQuery } from '@/lib/search-filter';

const fc = (n: number) => 'AED ' + (Number(n) || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);

type Tab = 'invoices' | 'customers' | 'receipts' | 'aging' | 'dunning';

interface Customer { id: string; code: string; name: string; email: string; phone: string; trn: string; creditLimit: number; paymentTerms: string; status: string }
interface Invoice { id: string; invoiceNo: string; customerId: string; date: string; dueDate: string; subtotal: number; vatAmount: number; totalAmount: number; status: string; lines?: { description: string; quantity: number; unitPrice: number; vatRate: number; taxCode?: string; emirate?: string; recoverablePercent?: number; evidenceReference?: string; taxDate?: string }[] }
interface Receipt { id: string; receiptNo: string; customerId: string; date: string; amount: number; allocatedAmount: number; paymentMethod: string; status: string }

const badge = (s: string) => {
  const m: Record<string, string> = {
    Draft: 'badge-gray', Sent: 'badge-blue', Partial: 'badge-gold', Paid: 'badge-green',
    Overdue: 'badge-red', Cancelled: 'badge-gray', Active: 'badge-green',
    Unallocated: 'badge-gray', 'Partially Allocated': 'badge-gold', Allocated: 'badge-green',
  };
  return <span className={`badge ${m[s] || 'badge-gray'}`}>{s}</span>;
};

export default function ReceivablesCenter() {
  const [tab, setTab] = useState<Tab>(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('tab') === 'aging' ? 'aging' : 'invoices');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [aging, setAging] = useState<{ aging: Record<string, unknown>[]; summary: Record<string, { count: number; amount: number }>; totals: { totalInvoices: number; totalBalance: number; totalOverdue: number } } | null>(null);
  const invoiceFilter = typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('invoice');
  const agingRows = aging?.aging.filter(row => !invoiceFilter || row.invoiceId === invoiceFilter) ?? [];
  const [dunning, setDunning] = useState<{ overdue: Record<string, unknown>[]; summary: { totalOverdue: number; totalBalance: number } } | null>(null);
  const [msg, setMsg] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [receiptBanks, setReceiptBanks] = useState<{id:string;name:string;glAccountId:string;isActive:number}[]>([]);
  useEffect(() => { apiJson<typeof receiptBanks>('/api/bank/accounts').then(setReceiptBanks).catch(() => {}); }, []);


  // Invoice form
  const [invForm, setInvForm] = useState<{ customerId: string; dueDate: string; lines: { description: string; quantity: number; unitPrice: number; vatRate: number; taxCode?: string; emirate?: string; recoverablePercent?: number; evidenceReference?: string; taxDate?: string }[] } | null>(null);
  const [custForm, setCustForm] = useState<{ name: string; email: string; phone: string; trn: string; creditLimit: number; paymentTerms: string } | null>(null);
  const [rcptForm, setRcptForm] = useState<{ customerId: string; amount: number; paymentMethod: string; bankAccountId: string; date: string } | null>(null);
  const [allocForm, setAllocForm] = useState<{ receiptId: string; invoiceId: string; amount: number; allocationId:string } | null>(null);

  const custName = useCallback((id: string) => customers.find(c => c.id === id)?.name || id, [customers]);

  const load = useCallback(async () => {
    try {
      const [c, i, r] = await Promise.all([
        apiJson<Customer[]>('/api/ar/customers'),
        apiJson<Invoice[]>('/api/ar/invoices'),
        apiJson<Receipt[]>('/api/ar/receipts'),
      ]);
      setCustomers(c || []); setInvoices(i || []); setReceipts(r || []);
    } catch { setMsg('Failed to load receivables data'); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const loadAging = useCallback(async () => {
    try { setAging(await apiJson('/api/ar/aging')); } catch { setMsg('Failed to load aging'); }
  }, []);
  useEffect(() => { if (tab === 'aging') void loadAging(); }, [tab, loadAging]);
  async function loadDunning() {
    try { setDunning(await apiJson('/api/ar/dunning')); } catch { setMsg('Failed to load dunning'); }
  }

  async function saveCustomer() {
    if (!custForm?.name) return setMsg('Customer name is required');
    setBusy(true);
    try {
      await apiJson('/api/ar/customers', { method: 'POST', body: JSON.stringify(custForm) });
      setMsg('Customer created'); setCustForm(null); load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function saveInvoice() {
    if (!invForm?.customerId || !invForm.lines.length || invForm.lines.some(l => !l.description.trim() || !Number.isFinite(l.quantity) || l.quantity <= 0 || !Number.isFinite(l.unitPrice) || l.unitPrice <= 0 || !Number.isFinite(l.vatRate) || ![0, 5].includes(l.vatRate))) return setMsg('Select a customer. Each line needs a description, positive quantity and price, and a UAE VAT classification of 0% or 5%.');
    setBusy(true);
    try {
      await apiJson('/api/ar/invoices', { method: 'POST', body: JSON.stringify(invForm) });
      setMsg('Invoice created'); setInvForm(null); load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function saveReceipt() {
    if (!rcptForm?.customerId || !Number.isFinite(rcptForm.amount) || rcptForm.amount <= 0) return setMsg('Select a customer and enter a positive receipt amount.');
    setBusy(true);
    try {
      await apiJson('/api/ar/receipts', { method: 'POST', body: JSON.stringify(rcptForm) });
      setMsg('Receipt created'); setRcptForm(null); load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function saveAllocation() {
    if (!allocForm?.receiptId || !allocForm.invoiceId || !allocForm.amount) return setMsg('All fields are required');
    setBusy(true);
    try {
      const res = await apiJson<{ invoiceStatus: string }>('/api/ar/receipts/allocate', { method: 'POST', body: JSON.stringify(allocForm) });
      setMsg(`Allocated — invoice is now ${res.invoiceStatus}`); setAllocForm(null); load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function invoiceAction(id: string, action: string) {
    setBusy(true);
    try {
      await apiJson(`/api/ar/invoices/${id}`, { method: 'POST', body: JSON.stringify({ action }) });
      setMsg(`Invoice ${action} OK`); load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function sendDunning(invoiceId: string, level: number) {
    setBusy(true);
    try {
      await apiJson('/api/ar/dunning', { method: 'POST', body: JSON.stringify({ invoiceId, level }) });
      setMsg('Dunning letter sent'); loadDunning();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'invoices', label: `Invoices (${invoices.length})` },
    { id: 'customers', label: `Customers (${customers.length})` },
    { id: 'receipts', label: `Receipts (${receipts.length})` },
    { id: 'aging', label: 'Aging' },
    { id: 'dunning', label: 'Dunning' },
  ];

  /* One search box on the action line filters the register and its export. */
  const shownInvoices = filterByQuery(invoices, query);
  const shownCustomers = filterByQuery(customers, query);
  const shownReceipts = filterByQuery(receipts, query);

  useFinanceReport(() => {
    if (tab === 'customers') return financeReport('Customers', shownCustomers, [
      ['Code', 'code'], ['Customer', 'name'], ['TRN', 'trn'], ['Credit Limit', 'creditLimit'],
      ['Terms', 'paymentTerms'], ['Status', 'status'],
    ]);
    if (tab === 'receipts') return financeReport('Customer Receipts', shownReceipts, [
      ['Receipt', 'receiptNo'], ['Customer', row => custName(row.customerId)], ['Date', 'date'],
      ['Amount', 'amount'], ['Allocated', 'allocatedAmount'], ['Method', 'paymentMethod'], ['Status', 'status'],
    ]);
    if (tab === 'aging') return aging ? financeReport('Receivables Aging', agingRows, [
      ['Invoice', 'invoiceNo'], ['Customer', 'customerName'], ['Due', 'dueDate'], ['Balance', 'balance'],
      ['Days Overdue', 'daysOverdue'], ['Bucket', 'bucket'],
    ]) : null;
    if (tab === 'dunning') return dunning ? financeReport('Overdue Invoices', dunning.overdue, [
      ['Invoice', 'invoiceNo'], ['Customer', 'customerName'], ['Balance', 'balance'],
      ['Days Overdue', 'daysOverdue'], ['Suggested Level', 'levelLabel'],
    ]) : null;
    return financeReport('Customer Invoices', shownInvoices, [
      ['Invoice', 'invoiceNo'], ['Customer', row => custName(row.customerId)], ['Date', 'date'], ['Due', 'dueDate'],
      ['Subtotal', 'subtotal'], ['VAT', 'vatAmount'], ['Total', 'totalAmount'], ['Status', 'status'],
    ]);
  });

  return (
    <div>
      <PageActionBar title="Accounts Receivable">
        <ActionSearch value={query} onChange={setQuery} placeholder="Search invoices, customers, receipts…" />
        {tab === 'invoices' && <button className="btn-primary-alt" onClick={() => setInvForm({ customerId: customers[0]?.id || '', dueDate: today(), lines: [{ description: '', quantity: 1, unitPrice: 0, vatRate: 5, taxCode: 'STANDARD', recoverablePercent: 100 }] })}>+ New Customer Invoice</button>}
        {tab === 'customers' && <button className="btn-primary-alt" onClick={() => setCustForm({ name: '', email: '', phone: '', trn: '', creditLimit: 0, paymentTerms: 'Net 30' })}>+ New Customer</button>}
        {tab === 'receipts' && <button className="btn-primary-alt" onClick={() => setRcptForm({ customerId: customers[0]?.id || '', amount: 0, paymentMethod: 'Cash', bankAccountId: '', date: today() })}>+ Record Customer Receipt</button>}
        {tab === 'receipts' && <button className="btn-outline" onClick={() => setAllocForm({ receiptId: receipts[0]?.id || '', invoiceId: invoices[0]?.id || '', amount: 0, allocationId:crypto.randomUUID() })}>Allocate</button>}
      </PageActionBar>

      {msg && <div style={{ padding: '8px 12px', marginBottom: 12, background: 'var(--row-hover)', borderRadius: 10, fontSize: 14 }}>{msg}</div>}

      <PageSummary label="Receivables summary" items={(() => {
        const closed = (st: string) => /paid|cancel|void|written|draft/i.test(st);
        const open = invoices.filter(i => !closed(i.status));
        const overdue = open.filter(i => isPast(i.dueDate));
        const monthReceipts = receipts.filter(r => inMonth(r.date));
        const unallocated = receipts.filter(r => n0(r.amount) - n0(r.allocatedAmount) > 0.005);
        return [
          { label: 'Open invoices', value: aedShort(sum(open, i => n0(i.totalAmount))), caption: `${open.length} sent, not yet paid · ${count(invoices, i => /draft/i.test(i.status))} drafts`, onClick: () => setTab('invoices') },
          { label: 'Overdue', value: aedShort(sum(overdue, i => n0(i.totalAmount))), caption: `${overdue.length} past the due date`, tone: overdue.length ? 'crit' : 'ok', onClick: () => { setTab('dunning'); loadDunning(); } },
          { label: 'Received this month', value: aedShort(sum(monthReceipts, r => n0(r.amount))), caption: `${monthReceipts.length} receipts`, onClick: () => setTab('receipts') },
          { label: 'Not yet allocated', value: aedShort(sum(unallocated, r => n0(r.amount) - n0(r.allocatedAmount))), caption: `${unallocated.length} receipts to match to invoices`, tone: unallocated.length ? 'warn' : undefined, onClick: () => setTab('receipts') },
          { label: 'Customers', value: customers.length, caption: `${count(customers, c => /active/i.test(c.status))} active`, onClick: () => setTab('customers') },
        ] as SummaryItem[];
      })()} />

      <ModuleSubNav label="Receivables screens" tabs={tabs} active={tab}
        onSelect={id => { setTab(id as Tab); if (id === 'dunning') loadDunning(); }} />

      {tab === 'invoices' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Invoice #</th><th>Customer</th><th>Date</th><th>Due</th><th>Total</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {shownInvoices.map(inv => (
                <tr key={inv.id}>
                  <td>{inv.invoiceNo}</td><td>{custName(inv.customerId)}</td><td>{inv.date}</td><td>{inv.dueDate}</td>
                  <td>{fc(inv.totalAmount)}</td><td>{badge(inv.status)}</td>
                  <td style={{ display: 'flex', gap: 4 }}>
                    {inv.status === 'Draft' && <button className="btn-xs btn-ghost" disabled={busy} onClick={() => invoiceAction(inv.id, 'send')}>Send</button>}
                    {['Sent', 'Partial', 'Overdue'].includes(inv.status) && <button className="btn-xs btn-ghost" disabled={busy} onClick={() => invoiceAction(inv.id, 'pay')}>Mark Paid</button>}
                    {!['Paid', 'Cancelled'].includes(inv.status) && <button className="btn-xs btn-ghost" disabled={busy} onClick={() => invoiceAction(inv.id, 'cancel')}>Cancel</button>}
                  </td>
                </tr>
              ))}
              {!shownInvoices.length && <tr><td colSpan={7} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No invoices yet</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'customers' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Code</th><th>Name</th><th>Email</th><th>TRN</th><th>Credit Limit</th><th>Terms</th><th>Status</th></tr></thead>
            <tbody>
              {shownCustomers.map(c => (
                <tr key={c.id}><td>{c.code}</td><td>{c.name}</td><td>{c.email}</td><td>{c.trn}</td><td>{fc(c.creditLimit)}</td><td>{c.paymentTerms}</td><td>{badge(c.status)}</td></tr>
              ))}
              {!shownCustomers.length && <tr><td colSpan={7} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No customers yet</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'receipts' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Receipt #</th><th>Customer</th><th>Date</th><th>Amount</th><th>Allocated</th><th>Method</th><th>Status</th></tr></thead>
            <tbody>
              {shownReceipts.map(r => (
                <tr key={r.id}><td>{r.receiptNo}</td><td>{custName(r.customerId)}</td><td>{r.date}</td><td>{fc(r.amount)}</td><td>{fc(r.allocatedAmount)}</td><td>{r.paymentMethod}</td><td>{badge(r.status)}</td></tr>
              ))}
              {!shownReceipts.length && <tr><td colSpan={7} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No receipts yet</td></tr>}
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
              <thead><tr><th>Invoice #</th><th>Customer</th><th>Due</th><th>Balance</th><th>Days Overdue</th><th>Bucket</th></tr></thead>
              <tbody>
                {agingRows.map((a, i) => (
                  <tr key={i}><td>{String(a.invoiceNo)}</td><td>{String(a.customerName)}</td><td>{String(a.dueDate)}</td><td>{fc(Number(a.balance))}</td><td>{String(a.daysOverdue)}</td><td>{String(a.bucket)}</td></tr>
                ))}
                {!agingRows.length && <tr><td colSpan={6} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>Nothing overdue 🎉</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'dunning' && dunning && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Invoice #</th><th>Customer</th><th>Balance</th><th>Days Overdue</th><th>Suggested Level</th><th></th></tr></thead>
            <tbody>
              {dunning.overdue.map((o, i) => (
                <tr key={i}>
                  <td>{String(o.invoiceNo)}</td><td>{String(o.customerName)}</td><td>{fc(Number(o.balance))}</td><td>{String(o.daysOverdue)}</td><td>{String(o.levelLabel)}</td>
                  <td><button className="btn-xs btn-ghost" disabled={busy} onClick={() => sendDunning(String(o.invoiceId), Number(o.suggestedLevel))}>Send Reminder</button></td>
                </tr>
              ))}
              {!dunning.overdue.length && <tr><td colSpan={6} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No overdue invoices</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {/* ── Modals ─────────────────────────────────────────────────────────── */}
      {custForm && (
        <div className="modal-overlay" onClick={() => setCustForm(null)}>
          <div className="modal finance-entry-form" onClick={e => e.stopPropagation()}>
            <div className="card-title" style={{ marginBottom: 14 }}>New Customer</div>
            <div className="form-row"><div className="form-group"><label className="form-label">Name *</label><input className="form-input" value={custForm.name} onChange={e => setCustForm({ ...custForm, name: e.target.value })} /></div>
            <div className="form-group"><label className="form-label">Email</label><input className="form-input" value={custForm.email} onChange={e => setCustForm({ ...custForm, email: e.target.value })} /></div></div>
            <div className="form-row"><div className="form-group"><label className="form-label">Phone</label><input className="form-input" value={custForm.phone} onChange={e => setCustForm({ ...custForm, phone: e.target.value })} /></div>
            <div className="form-group"><label className="form-label">TRN</label><input className="form-input" value={custForm.trn} onChange={e => setCustForm({ ...custForm, trn: e.target.value })} /></div></div>
            <div className="form-row"><div className="form-group"><label className="form-label">Credit Limit</label><input type="number" className="form-input" value={custForm.creditLimit} onChange={e => setCustForm({ ...custForm, creditLimit: Number(e.target.value) })} /></div>
            <div className="form-group"><label className="form-label">Payment Terms</label><input className="form-input" value={custForm.paymentTerms} onChange={e => setCustForm({ ...custForm, paymentTerms: e.target.value })} /></div></div>
            {msg && <p className="finance-form-message" role="status">{msg}</p>}<div className="form-actions"><button className="btn-cancel" onClick={() => setCustForm(null)}>Cancel</button><button className="btn-submit" disabled={busy} onClick={saveCustomer}>Save</button></div>
          </div>
        </div>
      )}

      {invForm && (
        <div className="modal-overlay" onClick={() => setInvForm(null)}>
          <div className="modal finance-entry-form" onClick={e => e.stopPropagation()} style={{ maxWidth: 720 }}>
            <div className="card-title" style={{ marginBottom: 14 }}>New Customer Invoice</div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Customer *</label>
                <select className="form-select" value={invForm.customerId} onChange={e => setInvForm({ ...invForm, customerId: e.target.value })}>
                  {shownCustomers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="form-group"><label className="form-label">Due Date</label><input type="date" className="form-input" value={invForm.dueDate} onChange={e => setInvForm({ ...invForm, dueDate: e.target.value })} /></div>
            </div>
            {invForm.lines.map((l, i) => (
              <div key={i} className="form-row" style={{ alignItems: 'end' }}>
                <div className="form-group" style={{ gridColumn: 'span 1' }}><label className="form-label">Description</label>
                  <input className="form-input" value={l.description} onChange={e => { const lines = [...invForm.lines]; lines[i] = { ...l, description: e.target.value }; setInvForm({ ...invForm, lines }); }} /></div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <select className="form-select" aria-label="Tax classification" style={{width:160}} value={l.taxCode||(l.vatRate===0?'ZERO':'STANDARD')} onChange={e=>{const lines=[...invForm.lines];lines[i]={...l,taxCode:e.target.value,vatRate:e.target.value==='STANDARD'?5:0};setInvForm({...invForm,lines});}}>{INVOICE_VAT_CODES.map(c=><option key={c.value} value={c.value}>{c.label}</option>)}</select>
                  <select className="form-select" aria-label="Supply Emirate" style={{width:150}} value={l.emirate||''} onChange={e=>{const lines=[...invForm.lines];lines[i]={...l,emirate:e.target.value};setInvForm({...invForm,lines});}}><option value="">Supply Emirate</option>{EMIRATES.map(e=><option key={e}>{e}</option>)}</select>
                  <input type="number" className="form-input" style={{ width: 70 }} aria-label="Quantity" min="0.01" step="0.01" title="Qty" value={l.quantity} onChange={e => { const lines = [...invForm.lines]; lines[i] = { ...l, quantity: Number(e.target.value) }; setInvForm({ ...invForm, lines }); }} />
                  <input type="number" className="form-input" style={{ width: 100 }} aria-label="Unit price" min="0.01" step="0.01" title="Unit price" value={l.unitPrice} onChange={e => { const lines = [...invForm.lines]; lines[i] = { ...l, unitPrice: Number(e.target.value) }; setInvForm({ ...invForm, lines }); }} />
                  <input type="number" className="form-input" aria-label="VAT rate (%)" readOnly title="Set by the tax classification" min="0" max="100" step="0.01" style={{ width: 80 }} value={l.vatRate} onChange={e => { const lines = [...invForm.lines]; lines[i] = { ...l, vatRate: Number(e.target.value), taxCode: Number(e.target.value)===0?'ZERO':'STANDARD' }; setInvForm({ ...invForm, lines }); }} /><button className="btn-icon" aria-label="Remove invoice line" onClick={() => setInvForm({ ...invForm, lines: invForm.lines.filter((_, j) => j !== i) })}>✕</button>
                </div>
              </div>
            ))}
            <button className="btn-sm btn-ghost" style={{ marginTop: 8 }} onClick={() => setInvForm({ ...invForm, lines: [...invForm.lines, { description: '', quantity: 1, unitPrice: 0, vatRate: 5, taxCode: 'STANDARD', recoverablePercent: 100 }] })}>+ Line</button>
            <div style={{ marginTop: 12, fontWeight: 700 }}>Total: {fc(invForm.lines.reduce((s, l) => s + l.quantity * l.unitPrice * (1 + l.vatRate / 100), 0))}</div>
            {msg && <p className="finance-form-message" role="status">{msg}</p>}<div className="form-actions"><button className="btn-cancel" onClick={() => setInvForm(null)}>Cancel</button><button className="btn-submit" disabled={busy} onClick={saveInvoice}>Save Invoice Draft</button></div>
          </div>
        </div>
      )}

      {rcptForm && (
        <div className="modal-overlay" onClick={() => setRcptForm(null)}>
          <div className="modal finance-entry-form" onClick={e => e.stopPropagation()}>
            <div className="card-title" style={{ marginBottom: 14 }}>Record Customer Receipt</div>
            <div className="form-group"><label className="form-label">Receipt date</label><input type="date" className="form-input" value={rcptForm.date} onChange={e=>setRcptForm({...rcptForm,date:e.target.value})}/></div>
            {rcptForm.paymentMethod !== 'Cash' && <div className="form-group"><label className="form-label">Receiving bank account</label><select className="form-select" value={rcptForm.bankAccountId} onChange={e=>setRcptForm({...rcptForm,bankAccountId:e.target.value})}><option value="">Select bank account</option>{receiptBanks.filter(b=>b.glAccountId&&Number(b.isActive)===1).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></div>}
            <div className="form-group"><label className="form-label">Customer *</label>
              <select className="form-select" value={rcptForm.customerId} onChange={e => setRcptForm({ ...rcptForm, customerId: e.target.value })}>
                {shownCustomers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Amount *</label><input type="number" className="form-input" value={rcptForm.amount} onChange={e => setRcptForm({ ...rcptForm, amount: Number(e.target.value) })} /></div>
              <div className="form-group"><label className="form-label">Method</label>
                <select className="form-select" value={rcptForm.paymentMethod} onChange={e => setRcptForm({ ...rcptForm, paymentMethod: e.target.value })}>
                  <option>Bank Transfer</option><option>Cash</option><option>Cheque</option><option>Card</option>
                </select>
              </div>
            </div>
            {msg && <p className="finance-form-message" role="status">{msg}</p>}<div className="form-actions"><button className="btn-cancel" onClick={() => setRcptForm(null)}>Cancel</button><button className="btn-submit" disabled={busy} onClick={saveReceipt}>Save</button></div>
          </div>
        </div>
      )}

      {allocForm && (
        <div className="modal-overlay" onClick={() => setAllocForm(null)}>
          <div className="modal finance-entry-form" onClick={e => e.stopPropagation()}>
            <div className="card-title" style={{ marginBottom: 14 }}>Allocate Receipt</div>
            <div className="form-group"><label className="form-label">Receipt *</label>
              <select className="form-select" value={allocForm.receiptId} onChange={e => setAllocForm({ ...allocForm, receiptId: e.target.value })}>
                {receipts.filter(r => r.amount > r.allocatedAmount).map(r => <option key={r.id} value={r.id}>{r.receiptNo} — unallocated {fc(r.amount - r.allocatedAmount)}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Invoice *</label>
              <select className="form-select" value={allocForm.invoiceId} onChange={e => setAllocForm({ ...allocForm, invoiceId: e.target.value })}>
                {invoices.filter(i => ['Sent', 'Partial', 'Overdue'].includes(i.status)).map(i => <option key={i.id} value={i.id}>{i.invoiceNo} — {fc(i.totalAmount)}</option>)}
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
