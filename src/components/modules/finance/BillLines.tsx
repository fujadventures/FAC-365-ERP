'use client';

import { INVOICE_VAT_CODES } from '@/lib/vat-codes';

/*
 * The supplier bill's lines, as the old Payables form had them: a description,
 * the expense account, the UAE tax classification (which sets the VAT rate),
 * the recoverable share, the tax-invoice evidence, quantity and unit price.
 * Stored in the form as JSON; the page sends it to /api/ap/invoices as-is.
 */

export interface BillLine {
  description: string;
  accountId: string;
  taxCode: string;
  vatRate: number;
  recoverablePercent: number;
  evidenceReference: string;
  quantity: number;
  unitPrice: number;
}

export const newBillLine = (): BillLine => ({
  description: '', accountId: '', taxCode: 'STANDARD', vatRate: 5, recoverablePercent: 100, evidenceReference: '', quantity: 1, unitPrice: 0,
});

export const readBillLines = (v: string | undefined): BillLine[] => {
  try { const a = JSON.parse(v || '[]'); return Array.isArray(a) && a.length ? a : [newBillLine()]; } catch { return [newBillLine()]; }
};

const r2 = (n: number) => Math.round(n * 100) / 100;
export const billTotal = (lines: BillLine[]) => r2(lines.reduce((s, l) => {
  const net = r2((Number(l.quantity) || 0) * (Number(l.unitPrice) || 0));
  return s + net + r2(net * (Number(l.vatRate) || 0) / 100);
}, 0));

/** The old form's rule, word for word. */
export const billLinesProblem = (lines: BillLine[]) =>
  !lines.length || lines.some(l => !l.description.trim() || !(Number(l.quantity) > 0) || !(Number(l.unitPrice) > 0) || ![0, 5].includes(Number(l.vatRate)))
    ? 'Each line needs a description, positive quantity and price, and a UAE VAT classification of 0% or 5%.'
    : '';

export default function BillLines({ id, value, set, accounts }: {
  id: string;
  value: string | undefined;
  set: (v: string) => void;
  accounts: { id: string; code: string; name: string }[];
}) {
  const lines = readBillLines(value);
  const put = (next: BillLine[]) => set(JSON.stringify(next));
  const edit = (i: number, patch: Partial<BillLine>) => put(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const row = (cols: string) => ({ display: 'grid', gridTemplateColumns: cols, gap: 8, alignItems: 'end' }) as const;
  const small = { fontSize: 12, opacity: 0.75, display: 'block', marginBottom: 4 } as const;
  return (
    <div className="lines" id={`${id}-lines`}>
      {lines.map((l, i) => (
        <div key={i} style={{ padding: '10px 0', borderTop: i ? '1px solid rgba(0,0,0,.08)' : undefined }}>
          <div style={row('2fr 1.4fr 1.2fr')}>
            <label><span style={small}>Description</span>
              <input aria-label={`Description ${i + 1}`} value={l.description} onChange={e => edit(i, { description: e.target.value })} /></label>
            <label><span style={small}>Expense account</span>
              <select aria-label={`Expense account ${i + 1}`} value={l.accountId} onChange={e => edit(i, { accountId: e.target.value })}>
                <option value="">Default expense account</option>
                {accounts.map(a => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
              </select></label>
            <label><span style={small}>Tax classification</span>
              <select aria-label={`Tax classification ${i + 1}`} value={l.taxCode} onChange={e => edit(i, { taxCode: e.target.value, vatRate: e.target.value === 'STANDARD' ? 5 : 0 })}>
                {INVOICE_VAT_CODES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select></label>
          </div>
          <div style={{ ...row('80px 120px 110px 1fr 32px'), marginTop: 8 }}>
            <label><span style={small}>Qty</span>
              <input aria-label={`Quantity ${i + 1}`} type="number" min={0} step="any" value={l.quantity || ''} onChange={e => edit(i, { quantity: Number(e.target.value) || 0 })} /></label>
            <label><span style={small}>Unit price</span>
              <input aria-label={`Unit price ${i + 1}`} type="number" min={0} step="0.01" value={l.unitPrice || ''} onChange={e => edit(i, { unitPrice: Number(e.target.value) || 0 })} /></label>
            <label><span style={small}>Recoverable VAT %</span>
              <input aria-label={`Recoverable VAT percent ${i + 1}`} type="number" min={0} max={100} value={l.recoverablePercent} onChange={e => edit(i, { recoverablePercent: Number(e.target.value) })} /></label>
            <label><span style={small}>Tax invoice evidence reference</span>
              <input aria-label={`Tax invoice evidence reference ${i + 1}`} value={l.evidenceReference} onChange={e => edit(i, { evidenceReference: e.target.value })} /></label>
            {lines.length > 1
              ? <button type="button" className="btn btn-secondary btn-xs" aria-label={`Remove line ${i + 1}`} onClick={() => put(lines.filter((_, j) => j !== i))}>×</button>
              : <span />}
          </div>
        </div>
      ))}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
        <button type="button" className="btn btn-secondary btn-xs" onClick={() => put([...lines, newBillLine()])}>Add line</button>
        <b>Total incl. VAT AED {billTotal(lines).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b>
      </div>
    </div>
  );
}
