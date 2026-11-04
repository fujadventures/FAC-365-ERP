'use client';

import { useState, useEffect } from 'react';
import { computeVATReturn, makeVATTransaction, computeVATAmount, round2, DEFAULT_VAT_RATE } from '@/lib/vat';
import type { VATTransaction } from '@/types';
import ModuleHeader from '@/components/ui/ModuleHeader';

async function api(path: string, init?: RequestInit) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) }, ...init });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
}

export default function VATCompliance() {
  const [tab, setTab] = useState<'tx' | 'return'>('tx');
  const [transactions, setTransactions] = useState<VATTransaction[]>([]);
  const [periodFrom, setPeriodFrom] = useState(new Date().toISOString().slice(0, 7) + '-01');
  const [periodTo, setPeriodTo] = useState(new Date().toISOString().slice(0, 10));
  const [newTx, setNewTx] = useState<Partial<VATTransaction> & { vatRate: number }>({ type: 'Sale', vatRate: DEFAULT_VAT_RATE });
  const [vatReturn, setVatReturn] = useState<any>(null);
  const [msg, setMsg] = useState('');

  useEffect(() => { load(); }, []);

  async function load() {
    try {
      const txs = await api('/api/vat?action=list&table=vat_transactions');
      setTransactions(txs || []);
    } catch { setMsg('Failed to load VAT transactions'); }
  }

  async function saveTx() {
    try {
      const tx = makeVATTransaction({
        id: `VAT-${Date.now()}`,
        date: newTx.date || new Date().toISOString().slice(0, 10),
        type: newTx.type as 'Sale' | 'Purchase',
        reference: newTx.reference || '',
        customerSupplier: newTx.customerSupplier || '',
        taxableAmount: Number(newTx.taxableAmount) || 0,
        vatRate: newTx.vatRate as 0 | 5,
      });
      await api('/api/vat', { method: 'POST', body: JSON.stringify({ action: 'create-transaction', table: 'vat_transactions', data: tx }) });
      setMsg('Transaction saved');
      setNewTx({ type: 'Sale', vatRate: DEFAULT_VAT_RATE });
      load();
    } catch { setMsg('Failed to save transaction'); }
  }

  async function computeReturn() {
    try {
      const data = await api(`/api/vat?action=compute-return&from=${periodFrom}&to=${periodTo}`);
      setVatReturn(data);
    } catch { setMsg('Failed to compute VAT return'); }
  }

  return (
    <div className="p-4">
      <ModuleHeader moduleId="vat" />
      <div className="flex gap-2 mb-4">
        <button onClick={() => setTab('tx')} className={`px-4 py-2 rounded border ${tab === 'tx' ? 'bg-blue-600 text-white' : 'bg-gray-100'}`}>Transactions</button>
        <button onClick={() => setTab('return')} className={`px-4 py-2 rounded border ${tab === 'return' ? 'bg-blue-600 text-white' : 'bg-gray-100'}`}>VAT Return</button>
      </div>
      {msg && <div className="mb-3 text-sm text-green-700">{msg}</div>}

      {tab === 'tx' && (
        <>
          <h3 className="font-semibold mb-2">VAT Transactions</h3>
          <div className="grid grid-cols-4 gap-2 mb-4">
            <select className="border p-2 rounded" value={newTx.type} onChange={e => setNewTx({ ...newTx, type: e.target.value as 'Sale' | 'Purchase' })}>
              <option value="Sale">Sale</option>
              <option value="Purchase">Purchase</option>
            </select>
            <input className="border p-2 rounded" type="date" value={newTx.date || ''} onChange={e => setNewTx({ ...newTx, date: e.target.value })} />
            <input className="border p-2 rounded" placeholder="Reference" value={newTx.reference || ''} onChange={e => setNewTx({ ...newTx, reference: e.target.value })} />
            <input className="border p-2 rounded" placeholder="Customer / Supplier" value={newTx.customerSupplier || ''} onChange={e => setNewTx({ ...newTx, customerSupplier: e.target.value })} />
            <input className="border p-2 rounded" type="number" placeholder="Taxable amount" value={newTx.taxableAmount || ''} onChange={e => setNewTx({ ...newTx, taxableAmount: Number(e.target.value) })} />
            <select className="border p-2 rounded" value={newTx.vatRate} onChange={e => setNewTx({ ...newTx, vatRate: Number(e.target.value) as 0 | 5 })}>
              <option value={5}>5% Standard</option>
              <option value={0}>0% Zero-rated</option>
            </select>
            <button className="bg-green-600 text-white px-4 py-2 rounded" onClick={saveTx}>Add</button>
          </div>
          <table className="w-full border-collapse border border-gray-300">
            <thead><tr className="bg-gray-200"><th className="border p-2">Date</th><th className="border p-2">Type</th><th className="border p-2">Reference</th><th className="border p-2">Party</th><th className="border p-2">Taxable</th><th className="border p-2">VAT</th><th className="border p-2">Total</th></tr></thead>
            <tbody>
              {transactions.map(t => (
                <tr key={t.id}><td className="border p-2">{t.date}</td><td className="border p-2">{t.type}</td><td className="border p-2">{t.reference}</td><td className="border p-2">{t.customerSupplier}</td><td className="border p-2">{t.taxableAmount.toLocaleString()}</td><td className="border p-2">{t.vatAmount.toLocaleString()}</td><td className="border p-2">{t.totalAmount.toLocaleString()}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {tab === 'return' && (
        <>
          <h3 className="font-semibold mb-2">VAT Return</h3>
          <div className="gap-2 mb-4">
            <input className="border p-2 rounded" type="date" value={periodFrom} onChange={e => setPeriodFrom(e.target.value)} />
            <input className="border p-2 rounded" type="date" value={periodTo} onChange={e => setPeriodTo(e.target.value)} />
            <button className="bg-blue-600 text-white px-4 py-2 rounded" onClick={computeReturn}>Compute Return</button>
          </div>
          {vatReturn && (
            <>
            <table className="w-full border-collapse border border-gray-300">
              <tbody>
                <tr><td className="border p-2 font-semibold">Standard-rated sales</td><td className="border p-2">{vatReturn.standardRatedSales.toLocaleString()}</td></tr>
                <tr><td className="border p-2 font-semibold">Zero-rated sales</td><td className="border p-2">{vatReturn.zeroRatedSales.toLocaleString()}</td></tr>
                <tr><td className="border p-2 font-semibold">Total sales</td><td className="border p-2">{vatReturn.totalSales.toLocaleString()}</td></tr>
                <tr><td className="border p-2 font-semibold">Standard-rated purchases</td><td className="border p-2">{vatReturn.standardRatedPurchases.toLocaleString()}</td></tr>
                <tr><td className="border p-2 font-semibold">Total purchases</td><td className="border p-2">{vatReturn.totalPurchases.toLocaleString()}</td></tr>
                <tr className="bg-gray-100"><td className="border p-2 font-semibold">Output VAT</td><td className="border p-2">{vatReturn.outputVAT.toLocaleString()}</td></tr>
                <tr className="bg-gray-100"><td className="border p-2 font-semibold">Input VAT</td><td className="border p-2">{vatReturn.inputVAT.toLocaleString()}</td></tr>
                <tr className="bg-green-50"><td className="border p-2 font-semibold">Net VAT payable</td><td className="border p-2 font-bold">{vatReturn.netVAT.toLocaleString()}</td></tr>
              </tbody>
            </table>
            <p className="mt-2 text-sm text-gray-600">{vatReturn.summary}</p>
            </>
          )}
        </>
      )}
    </div>
  );
}
