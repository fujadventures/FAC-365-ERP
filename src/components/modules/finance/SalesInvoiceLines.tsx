'use client';

import { EMIRATES, INVOICE_VAT_CODES } from '@/lib/vat-codes';

/*
 * The customer invoice's lines, as the old Receivables form had them: a
 * description, the UAE tax classification (which sets the VAT rate), the
 * supply emirate, quantity and unit price. Stored in the form as JSON; the
 * page sends it to /api/ar/invoices as-is.
 */

export interface SalesLine {
  description: string;
  taxCode: string;
  vatRate: number;
  emirate: string;
  recoverablePercent: number;
  quantity: number;
  unitPrice: number;
}

export const newSalesLine = (): SalesLine => ({
  description: '', taxCode: 'STANDARD', vatRate: 5, emirate: '', recoverablePercent: 100, quantity: 1, unitPrice: 0,
});

export const readSalesLines = (v: string | undefined): SalesLine[] => {
  try { const a = JSON.parse(v || '[]'); return Array.isArray(a) && a.length ? a : [newSalesLine()]; } catch { return [newSalesLine()]; }
};

const r2 = (n: number) => Math.round(n * 100) / 100;
export const salesTotal = (lines: SalesLine[]) => r2(lines.reduce((s, l) => {
  const net = r2((Number(l.quantity) || 0) * (Number(l.unitPrice) || 0));
  return s + net + r2(net * (Number(l.vatRate) || 0) / 100);
}, 0));

/** The old form's rule, word for word. */
export const salesLinesProblem = (lines: SalesLine[]) =>
  !lines.length || lines.some(l => !l.description.trim() || !(Number(l.quantity) > 0) || !(Number(l.unitPrice) > 0) || ![0, 5].includes(Number(l.vatRate)))
    ? 'Select a customer. Each line needs a description, positive quantity and price, and a UAE VAT classification of 0% or 5%.'
    : '';

const money = (n: number) => 'AED ' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function SalesInvoiceLines({ id, value, set }: { id: string; value: string | undefined; set: (v: string) => void }) {
  const lines = readSalesLines(value);
  const put = (next: SalesLine[]) => set(JSON.stringify(next));
  const edit = (i: number, patch: Partial<SalesLine>) => put(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const top = { display: 'grid', gridTemplateColumns: '2fr 1.3fr 1.1fr', gap: 8, alignItems: 'center' } as const;
  const bottom = { display: 'grid', gridTemplateColumns: '90px 130px 90px 1fr 32px', gap: 8, alignItems: 'center', marginTop: 6 } as const;
  return (
    <div className="lines" id={id}>
      {lines.map((l, i) => (
        <div key={i} style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
          <div style={top}>
            <input aria-label={`Description ${i + 1}`} placeholder="Description" value={l.description} onChange={e => edit(i, { description: e.target.value })} />
            <select aria-label={`Tax classification ${i + 1}`} value={l.taxCode} onChange={e => edit(i, { taxCode: e.target.value, vatRate: e.target.value === 'STANDARD' ? 5 : 0 })}>
              {INVOICE_VAT_CODES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
            <select aria-label={`Supply emirate ${i + 1}`} value={l.emirate} onChange={e => edit(i, { emirate: e.target.value })}>
              <option value="">Supply emirate</option>
              {EMIRATES.map(e => <option key={e} value={e}>{e}</option>)}
            </select>
          </div>
          <div style={bottom}>
            <input aria-label={`Quantity ${i + 1}`} type="number" min={0.01} step="0.01" placeholder="Qty" value={l.quantity || ''} onChange={e => edit(i, { quantity: Number(e.target.value) || 0 })} />
            <input aria-label={`Unit price ${i + 1}`} type="number" min={0.01} step="0.01" placeholder="Unit price" value={l.unitPrice || ''} onChange={e => edit(i, { unitPrice: Number(e.target.value) || 0 })} />
            <span style={{ fontSize: 12, opacity: 0.75 }} title="Set by the tax classification">VAT {l.vatRate}%</span>
            <span style={{ fontSize: 12, textAlign: 'right' }}>{money(r2((Number(l.quantity) || 0) * (Number(l.unitPrice) || 0) * (1 + (Number(l.vatRate) || 0) / 100)))}</span>
            {lines.length > 1
              ? <button type="button" className="btn btn-secondary btn-xs" aria-label={`Remove line ${i + 1}`} onClick={() => put(lines.filter((_, j) => j !== i))}>×</button>
              : <span />}
          </div>
        </div>
      ))}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
        <button type="button" className="btn btn-secondary btn-xs" onClick={() => put([...lines, newSalesLine()])}>Add line</button>
        <b>Total incl. VAT {money(salesTotal(lines))}</b>
      </div>
    </div>
  );
}
