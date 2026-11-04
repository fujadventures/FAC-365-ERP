'use client';

/**
 * Payables Center — suppliers, supplier invoices, payments, allocation, aging.
 * Backed by /api/ap/* (server DB). GL journals post on approve/allocate.
 */
import { useState, useEffect, useCallback } from 'react';
import { apiJson } from '@/lib/api-client';

const fc = (n: number) => 'AED ' + (Number(n) || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);

type Tab = 'invoices' | 'suppliers' | 'payments' | 'aging';

interface Supplier { id: string; code: string; name: string; email: string; phone: string; trn: string; paymentTerms: string; status: string }
interface InvLine { description: string; quantity: number; unitPrice: number; vatRate: number; accountId?: string }
interface Invoice { id: string; invoiceNo: string; supplierId: string; date: string; dueDate: string; subtotal: number; vatAmount: number; totalAmount: number; paidAmount: number; status: string; lines?: InvLine[] }
interface Payment { id: string; paymentNo: string; supplierId: string; date: string; amount: number; allocatedAmount: number; paymentMethod: string; status: string }

const badge = (s: string) => {
  const m: Record<string, string> = {
    Draft: 'badge-gray', Submitted: 'badge-blue', Approved: 'badge-green', Partial: 'badge-gold',
    Paid: 'badge-green', Overdue: 'badge-red', Cancelled: 'badge-gray', Active: 'badge-green',
    Unallocated: 'badge-gray', 'Partially Allocated': 'badge-gold', Allocated: 'badge-green',
  };
  return <span className={`badge ${m[s] || 'badge-gray'}`}>{s}</span>;
};

export default function PayablesCenter() {
  const [tab, setTab] = useState<Tab>('invoices');
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [aging, setAging] = useState<{ aging: Record<string, unknown>[]; summary: Record<string, { count: number; amount: number }>; totals: { totalInvoices: number; totalBalance: number; totalOverdue: number } } | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const [supForm, setSupForm] = useState<{ name: string; email: string; phone: string; trn: string; paymentTerms: string } | null>(null);
  const [invForm, setInvForm] = useState<{ supplierId: string; dueDate: string; lines: InvLine[] } | null>(null);
  const [payForm, setPayForm] = useState<{ supplierId: string; amount: number; paymentMethod: string; reference: string } | null>(null);
  const [allocForm, setAllocForm] = useState<{ paymentId: string; invoiceId: string; amount: number } | null>(null);

  const supName = useCallback((id: string) => suppliers.find(s => s.id === id)?.name || id, [suppliers]);

  const load = useCallback(async () => {
    try {
      const [s, i, p] = await Promise.all([
        apiJson<Supplier[]>('/api/ap/suppliers'),
        apiJson<Invoice[]>('/api/ap/invoices'),
        apiJson<Payment[]>('/api/ap/payments'),
      ]);
      setSuppliers(s || []); setInvoices(i || []); setPayments(p || []);
    } catch { setMsg('Failed to load payables data'); }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function loadAging() {
    try { setAging(await apiJson('/api/ap/aging')); } catch { setMsg('Failed to load aging'); }
  }

  async function saveSupplier() {
    if (!supForm?.name) return setMsg('Supplier name is required');
    setBusy(true);
    try {
      await apiJson('/api/ap/suppliers', { method: 'POST', body: JSON.stringify(supForm) });
      setMsg('Supplier created'); setSupForm(null); load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function saveInvoice() {
    if (!invForm?.supplierId || !invForm.lines.length) return setMsg('Supplier and at least one line are required');
    setBusy(true);
    try {
      await apiJson('/api/ap/invoices', { method: 'POST', body: JSON.stringify(invForm) });
      setMsg('Invoice created'); setInvForm(null); load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function savePayment() {
    if (!payForm?.supplierId || !payForm.amount) return setMsg('Supplier and amount are required');
    setBusy(true);
    try {
      await apiJson('/api/ap/payments', { method: 'POST', body: JSON.stringify(payForm) });
      setMsg('Payment created'); setPayForm(null); load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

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
      await apiJson(`/api/ap/invoices/${id}`, { method: 'POST', body: JSON.stringify({ action }) });
      setMsg(`Invoice ${action} OK`); load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'invoices', label: `Invoices (${invoices.length})` },
    { id: 'suppliers', label: `Suppliers (${suppliers.length})` },
    { id: 'payments', label: `Payments (${payments.length})` },
    { id: 'aging', label: 'Aging' },
  ];

  return (
    <div>
      <div className="card-header">
        <div className="card-title">Accounts Payable</div>
        <div style={{ display: 'flex', gap: 8 }}>
          {tab === 'invoices' && <button className="btn-primary-alt" onClick={() => setInvForm({ supplierId: suppliers[0]?.id || '', dueDate: today(), lines: [{ description: '', quantity: 1, unitPrice: 0, vatRate: 5 }] })}>+ New Invoice</button>}
          {tab === 'suppliers' && <button className="btn-primary-alt" onClick={() => setSupForm({ name: '', email: '', phone: '', trn: '', paymentTerms: 'Net 30' })}>+ New Supplier</button>}
          {tab === 'payments' && <button className="btn-primary-alt" onClick={() => setPayForm({ supplierId: suppliers[0]?.id || '', amount: 0, paymentMethod: 'Bank Transfer', reference: '' })}>+ New Payment</button>}
          {tab === 'payments' && <button className="btn-secondary" onClick={() => setAllocForm({ paymentId: payments[0]?.id || '', invoiceId: invoices[0]?.id || '', amount: 0 })}>Allocate</button>}
        </div>
      </div>

      {msg && <div style={{ padding: '8px 12px', marginBottom: 12, background: 'var(--row-hover)', borderRadius: 8, fontSize: 13 }}>{msg}</div>}

      <nav style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
        {tabs.map(t => (
          <button key={t.id} className={`btn-sm ${tab === t.id ? 'btn-primary-alt' : 'btn-ghost'}`} onClick={() => { setTab(t.id); if (t.id === 'aging') loadAging(); }}>{t.label}</button>
        ))}
      </nav>

      {tab === 'invoices' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Invoice #</th><th>Supplier</th><th>Date</th><th>Due</th><th>Total</th><th>Paid</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {invoices.map(inv => (
                <tr key={inv.id}>
                  <td>{inv.invoiceNo}</td><td>{supName(inv.supplierId)}</td><td>{inv.date}</td><td>{inv.dueDate}</td>
                  <td>{fc(inv.totalAmount)}</td><td>{fc(inv.paidAmount)}</td><td>{badge(inv.status)}</td>
                  <td style={{ display: 'flex', gap: 4 }}>
                    {inv.status === 'Draft' && <button className="btn-xs btn-ghost" disabled={busy} onClick={() => invAction(inv.id, 'submit')}>Submit</button>}
                    {inv.status === 'Submitted' && <button className="btn-xs btn-ghost" disabled={busy} onClick={() => invAction(inv.id, 'approve')}>Approve</button>}
                    {!['Paid', 'Cancelled'].includes(inv.status) && <button className="btn-xs btn-ghost" disabled={busy} onClick={() => invAction(inv.id, 'cancel')}>Cancel</button>}
                  </td>
                </tr>
              ))}
              {!invoices.length && <tr><td colSpan={8} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No supplier invoices yet</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'suppliers' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Code</th><th>Name</th><th>Email</th><th>TRN</th><th>Terms</th><th>Status</th></tr></thead>
            <tbody>
              {suppliers.map(s => (
                <tr key={s.id}><td>{s.code}</td><td>{s.name}</td><td>{s.email}</td><td>{s.trn}</td><td>{s.paymentTerms}</td><td>{badge(s.status)}</td></tr>
              ))}
              {!suppliers.length && <tr><td colSpan={6} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No suppliers yet</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'payments' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Payment #</th><th>Supplier</th><th>Date</th><th>Amount</th><th>Allocated</th><th>Method</th><th>Status</th></tr></thead>
            <tbody>
              {payments.map(p => (
                <tr key={p.id}><td>{p.paymentNo}</td><td>{supName(p.supplierId)}</td><td>{p.date}</td><td>{fc(p.amount)}</td><td>{fc(p.allocatedAmount)}</td><td>{p.paymentMethod}</td><td>{badge(p.status)}</td></tr>
              ))}
              {!payments.length && <tr><td colSpan={7} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No payments yet</td></tr>}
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
              <thead><tr><th>Invoice #</th><th>Supplier</th><th>Due</th><th>Balance</th><th>Days Overdue</th><th>Bucket</th></tr></thead>
              <tbody>
                {aging.aging.map((a, i) => (
                  <tr key={i}><td>{String(a.invoiceNo)}</td><td>{String(a.supplierName)}</td><td>{String(a.dueDate)}</td><td>{fc(Number(a.balance))}</td><td>{String(a.daysOverdue)}</td><td>{String(a.bucket)}</td></tr>
                ))}
                {!aging.aging.length && <tr><td colSpan={6} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>Nothing outstanding</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* ── Modals ─────────────────────────────────────────────────────────── */}
      {supForm && (
        <div className="modal-overlay" onClick={() => setSupForm(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="card-title" style={{ marginBottom: 14 }}>New Supplier</div>
            <div className="form-group"><label className="form-label">Name *</label><input className="form-input" value={supForm.name} onChange={e => setSupForm({ ...supForm, name: e.target.value })} /></div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Email</label><input className="form-input" value={supForm.email} onChange={e => setSupForm({ ...supForm, email: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Phone</label><input className="form-input" value={supForm.phone} onChange={e => setSupForm({ ...supForm, phone: e.target.value })} /></div>
            </div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">TRN</label><input className="form-input" value={supForm.trn} onChange={e => setSupForm({ ...supForm, trn: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Payment Terms</label><input className="form-input" value={supForm.paymentTerms} onChange={e => setSupForm({ ...supForm, paymentTerms: e.target.value })} /></div>
            </div>
            <div className="form-actions"><button className="btn-cancel" onClick={() => setSupForm(null)}>Cancel</button><button className="btn-submit" disabled={busy} onClick={saveSupplier}>Save</button></div>
          </div>
        </div>
      )}

      {invForm && (
        <div className="modal-overlay" onClick={() => setInvForm(null)}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 720 }}>
            <div className="card-title" style={{ marginBottom: 14 }}>New Supplier Invoice</div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Supplier *</label>
                <select className="form-select" value={invForm.supplierId} onChange={e => setInvForm({ ...invForm, supplierId: e.target.value })}>
                  {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className="form-group"><label className="form-label">Due Date</label><input type="date" className="form-input" value={invForm.dueDate} onChange={e => setInvForm({ ...invForm, dueDate: e.target.value })} /></div>
            </div>
            {invForm.lines.map((l, i) => (
              <div key={i} className="form-row" style={{ alignItems: 'end' }}>
                <div className="form-group"><label className="form-label">Description</label>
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

      {payForm && (
        <div className="modal-overlay" onClick={() => setPayForm(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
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
            <div className="form-actions"><button className="btn-cancel" onClick={() => setPayForm(null)}>Cancel</button><button className="btn-submit" disabled={busy} onClick={savePayment}>Save</button></div>
          </div>
        </div>
      )}

      {allocForm && (
        <div className="modal-overlay" onClick={() => setAllocForm(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="card-title" style={{ marginBottom: 14 }}>Allocate Payment</div>
            <div className="form-group"><label className="form-label">Payment *</label>
              <select className="form-select" value={allocForm.paymentId} onChange={e => setAllocForm({ ...allocForm, paymentId: e.target.value })}>
                {payments.filter(p => p.amount > p.allocatedAmount).map(p => <option key={p.id} value={p.id}>{p.paymentNo} — unallocated {fc(p.amount - p.allocatedAmount)}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Invoice *</label>
              <select className="form-select" value={allocForm.invoiceId} onChange={e => setAllocForm({ ...allocForm, invoiceId: e.target.value })}>
                {invoices.filter(i => ['Submitted', 'Approved', 'Partial', 'Overdue'].includes(i.status)).map(i => <option key={i.id} value={i.id}>{i.invoiceNo} — {fc(i.totalAmount)}</option>)}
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
