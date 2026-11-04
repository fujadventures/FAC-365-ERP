'use client';

/**
 * Receivables Center — customers, invoices, receipts, credit notes, aging, dunning.
 * Backed by /api/ar/* (server DB). GL journals post automatically on send/pay.
 */
import { useState, useEffect, useCallback } from 'react';
import { apiJson } from '@/lib/api-client';

const fc = (n: number) => 'AED ' + (Number(n) || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);

type Tab = 'invoices' | 'customers' | 'receipts' | 'aging' | 'dunning';

interface Customer { id: string; code: string; name: string; email: string; phone: string; trn: string; creditLimit: number; paymentTerms: string; status: string }
interface Invoice { id: string; invoiceNo: string; customerId: string; date: string; dueDate: string; subtotal: number; vatAmount: number; totalAmount: number; status: string; lines?: { description: string; quantity: number; unitPrice: number; vatRate: number }[] }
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
  const [tab, setTab] = useState<Tab>('invoices');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [aging, setAging] = useState<{ aging: Record<string, unknown>[]; summary: Record<string, { count: number; amount: number }>; totals: { totalInvoices: number; totalBalance: number; totalOverdue: number } } | null>(null);
  const [dunning, setDunning] = useState<{ overdue: Record<string, unknown>[]; summary: { totalOverdue: number; totalBalance: number } } | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  // Invoice form
  const [invForm, setInvForm] = useState<{ customerId: string; dueDate: string; lines: { description: string; quantity: number; unitPrice: number; vatRate: number }[] } | null>(null);
  const [custForm, setCustForm] = useState<{ name: string; email: string; phone: string; trn: string; creditLimit: number; paymentTerms: string } | null>(null);
  const [rcptForm, setRcptForm] = useState<{ customerId: string; amount: number; paymentMethod: string } | null>(null);
  const [allocForm, setAllocForm] = useState<{ receiptId: string; invoiceId: string; amount: number } | null>(null);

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

  async function loadAging() {
    try { setAging(await apiJson('/api/ar/aging')); } catch { setMsg('Failed to load aging'); }
  }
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
    if (!invForm?.customerId || !invForm.lines.length) return setMsg('Customer and at least one line are required');
    setBusy(true);
    try {
      await apiJson('/api/ar/invoices', { method: 'POST', body: JSON.stringify(invForm) });
      setMsg('Invoice created'); setInvForm(null); load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function saveReceipt() {
    if (!rcptForm?.customerId || !rcptForm.amount) return setMsg('Customer and amount are required');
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

  return (
    <div>
      <div className="card-header">
        <div className="card-title">Accounts Receivable</div>
        <div style={{ display: 'flex', gap: 8 }}>
          {tab === 'invoices' && <button className="btn-primary-alt" onClick={() => setInvForm({ customerId: customers[0]?.id || '', dueDate: today(), lines: [{ description: '', quantity: 1, unitPrice: 0, vatRate: 5 }] })}>+ New Invoice</button>}
          {tab === 'customers' && <button className="btn-primary-alt" onClick={() => setCustForm({ name: '', email: '', phone: '', trn: '', creditLimit: 0, paymentTerms: 'Net 30' })}>+ New Customer</button>}
          {tab === 'receipts' && <button className="btn-primary-alt" onClick={() => setRcptForm({ customerId: customers[0]?.id || '', amount: 0, paymentMethod: 'Bank Transfer' })}>+ New Receipt</button>}
          {tab === 'receipts' && <button className="btn-outline" onClick={() => setAllocForm({ receiptId: receipts[0]?.id || '', invoiceId: invoices[0]?.id || '', amount: 0 })}>Allocate</button>}
        </div>
      </div>

      {msg && <div style={{ padding: '8px 12px', marginBottom: 12, background: 'var(--row-hover)', borderRadius: 8, fontSize: 13 }}>{msg}</div>}

      <nav className="module-nav module-tabs">
        {tabs.map(t => (
          <button key={t.id} className={`btn-sm ${tab === t.id ? 'btn-primary-alt' : 'btn-ghost'}`} onClick={() => { setTab(t.id); if (t.id === 'aging') loadAging(); if (t.id === 'dunning') loadDunning(); }}>{t.label}</button>
        ))}
      </nav>

      {tab === 'invoices' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Invoice #</th><th>Customer</th><th>Date</th><th>Due</th><th>Total</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {invoices.map(inv => (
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
              {!invoices.length && <tr><td colSpan={7} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No invoices yet</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'customers' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Code</th><th>Name</th><th>Email</th><th>TRN</th><th>Credit Limit</th><th>Terms</th><th>Status</th></tr></thead>
            <tbody>
              {customers.map(c => (
                <tr key={c.id}><td>{c.code}</td><td>{c.name}</td><td>{c.email}</td><td>{c.trn}</td><td>{fc(c.creditLimit)}</td><td>{c.paymentTerms}</td><td>{badge(c.status)}</td></tr>
              ))}
              {!customers.length && <tr><td colSpan={7} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No customers yet</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'receipts' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Receipt #</th><th>Customer</th><th>Date</th><th>Amount</th><th>Allocated</th><th>Method</th><th>Status</th></tr></thead>
            <tbody>
              {receipts.map(r => (
                <tr key={r.id}><td>{r.receiptNo}</td><td>{custName(r.customerId)}</td><td>{r.date}</td><td>{fc(r.amount)}</td><td>{fc(r.allocatedAmount)}</td><td>{r.paymentMethod}</td><td>{badge(r.status)}</td></tr>
              ))}
              {!receipts.length && <tr><td colSpan={7} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No receipts yet</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'aging' && aging && (
        <>
          <div className="stat-grid-4" style={{ marginBottom: 14 }}>
            {Object.entries(aging.summary).map(([bucket, v]) => (
              <div key={bucket} className="stat-tile"><div className="stat-lbl">{bucket}</div><div className="stat-val">{fc(v.amount)}</div><div className="stat-trend">{v.count} invoices</div></div>
            ))}
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Invoice #</th><th>Customer</th><th>Due</th><th>Balance</th><th>Days Overdue</th><th>Bucket</th></tr></thead>
              <tbody>
                {aging.aging.map((a, i) => (
                  <tr key={i}><td>{String(a.invoiceNo)}</td><td>{String(a.customerName)}</td><td>{String(a.dueDate)}</td><td>{fc(Number(a.balance))}</td><td>{String(a.daysOverdue)}</td><td>{String(a.bucket)}</td></tr>
                ))}
                {!aging.aging.length && <tr><td colSpan={6} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>Nothing overdue 🎉</td></tr>}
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
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="card-title" style={{ marginBottom: 14 }}>New Customer</div>
            <div className="form-row"><div className="form-group"><label className="form-label">Name *</label><input className="form-input" value={custForm.name} onChange={e => setCustForm({ ...custForm, name: e.target.value })} /></div>
            <div className="form-group"><label className="form-label">Email</label><input className="form-input" value={custForm.email} onChange={e => setCustForm({ ...custForm, email: e.target.value })} /></div></div>
            <div className="form-row"><div className="form-group"><label className="form-label">Phone</label><input className="form-input" value={custForm.phone} onChange={e => setCustForm({ ...custForm, phone: e.target.value })} /></div>
            <div className="form-group"><label className="form-label">TRN</label><input className="form-input" value={custForm.trn} onChange={e => setCustForm({ ...custForm, trn: e.target.value })} /></div></div>
            <div className="form-row"><div className="form-group"><label className="form-label">Credit Limit</label><input type="number" className="form-input" value={custForm.creditLimit} onChange={e => setCustForm({ ...custForm, creditLimit: Number(e.target.value) })} /></div>
            <div className="form-group"><label className="form-label">Payment Terms</label><input className="form-input" value={custForm.paymentTerms} onChange={e => setCustForm({ ...custForm, paymentTerms: e.target.value })} /></div></div>
            <div className="form-actions"><button className="btn-cancel" onClick={() => setCustForm(null)}>Cancel</button><button className="btn-submit" disabled={busy} onClick={saveCustomer}>Save</button></div>
          </div>
        </div>
      )}

      {invForm && (
        <div className="modal-overlay" onClick={() => setInvForm(null)}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 720 }}>
            <div className="card-title" style={{ marginBottom: 14 }}>New Invoice</div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Customer *</label>
                <select className="form-select" value={invForm.customerId} onChange={e => setInvForm({ ...invForm, customerId: e.target.value })}>
                  {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="form-group"><label className="form-label">Due Date</label><input type="date" className="form-input" value={invForm.dueDate} onChange={e => setInvForm({ ...invForm, dueDate: e.target.value })} /></div>
            </div>
            {invForm.lines.map((l, i) => (
              <div key={i} className="form-row" style={{ alignItems: 'end' }}>
                <div className="form-group" style={{ gridColumn: 'span 1' }}><label className="form-label">Description</label>
                  <input className="form-input" value={l.description} onChange={e => { const lines = [...invForm.lines]; lines[i] = { ...l, description: e.target.value }; setInvForm({ ...invForm, lines }); }} /></div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input type="number" className="form-input" style={{ width: 70 }} title="Qty" value={l.quantity} onChange={e => { const lines = [...invForm.lines]; lines[i] = { ...l, quantity: Number(e.target.value) }; setInvForm({ ...invForm, lines }); }} />
                  <input type="number" className="form-input" style={{ width: 100 }} title="Unit price" value={l.unitPrice} onChange={e => { const lines = [...invForm.lines]; lines[i] = { ...l, unitPrice: Number(e.target.value) }; setInvForm({ ...invForm, lines }); }} />
                  <button className="btn-icon" onClick={() => setInvForm({ ...invForm, lines: invForm.lines.filter((_, j) => j !== i) })}>✕</button>
                </div>
              </div>
            ))}
            <button className="btn-sm btn-ghost" style={{ marginTop: 8 }} onClick={() => setInvForm({ ...invForm, lines: [...invForm.lines, { description: '', quantity: 1, unitPrice: 0, vatRate: 5 }] })}>+ Line</button>
            <div style={{ marginTop: 12, fontWeight: 700 }}>Total: {fc(invForm.lines.reduce((s, l) => s + l.quantity * l.unitPrice * 1.05, 0))}</div>
            <div className="form-actions"><button className="btn-cancel" onClick={() => setInvForm(null)}>Cancel</button><button className="btn-submit" disabled={busy} onClick={saveInvoice}>Create Invoice</button></div>
          </div>
        </div>
      )}

      {rcptForm && (
        <div className="modal-overlay" onClick={() => setRcptForm(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="card-title" style={{ marginBottom: 14 }}>New Receipt</div>
            <div className="form-group"><label className="form-label">Customer *</label>
              <select className="form-select" value={rcptForm.customerId} onChange={e => setRcptForm({ ...rcptForm, customerId: e.target.value })}>
                {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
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
            <div className="form-actions"><button className="btn-cancel" onClick={() => setRcptForm(null)}>Cancel</button><button className="btn-submit" disabled={busy} onClick={saveReceipt}>Save</button></div>
          </div>
        </div>
      )}

      {allocForm && (
        <div className="modal-overlay" onClick={() => setAllocForm(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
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
            <div className="form-actions"><button className="btn-cancel" onClick={() => setAllocForm(null)}>Cancel</button><button className="btn-submit" disabled={busy} onClick={saveAllocation}>Allocate</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
