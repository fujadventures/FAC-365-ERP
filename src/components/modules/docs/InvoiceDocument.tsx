'use client';
import { PermitApplication, LETTERHEAD, today } from './types';

export default function InvoiceDocument({ p }: { p: PermitApplication }) {
  const lineTotal = p.revenue || 0;
  const vat = Math.round(lineTotal * 0.05);
  const grandTotal = lineTotal + vat;
  const invNo = p.invoice || `INV-${p.id}`;
  return (
    <div style={{ fontFamily: '"Times New Roman",serif', color: '#222', padding: '20px 40px', background: '#fff', minHeight: 842, position: 'relative' }}>
      <div style={{ fontSize: 48, fontWeight: 900, color: '#005172', margin: '10px 0 20px', letterSpacing: 4 }}>INVOICE</div>
      <div style={{ borderTop: '2px solid #005172', margin: '6px 0' }} />

      <div style={{ display: 'flex', justifyContent: 'space-between', margin: '8px 0 16px' }}>
        <div style={{ fontSize: 11, lineHeight: 1.8 }}>
          <div style={{ fontWeight: 700, color: '#A85622', textTransform: 'uppercase', fontSize: 10, letterSpacing: 1 }}>Bill To:</div>
          {p.company}<br/>{p.contact}<br/>{p.email}<br/>{p.mobile}
        </div>
        <div style={{ fontSize: 11, textAlign: 'right', lineHeight: 2 }}>
          {([
            ['Invoice Date', today()],
            ['Invoice Number', invNo],
            ['Permit Number', p.id],
            ['Amount Paid', `${lineTotal.toLocaleString()} AED`],
          ] as const).map(([l, v]) => (
            <div key={l} style={{ display: 'flex', justifyContent: 'space-between', gap: 20, borderBottom: '1px solid #eee', padding: '2px 0' }}>
              <span style={{ fontWeight: 600, color: '#A85622', minWidth: 110 }}>{l}</span>
              <span style={{ fontWeight: 600 }}>{v}</span>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', borderTop: '3px solid #005172', borderBottom: '3px solid #005172', padding: '8px 0', fontWeight: 700, fontSize: 10, color: '#005172', textTransform: 'uppercase', letterSpacing: 1, marginTop: 16 }}>
        <span style={{ flex: 1 }}>Description</span>
        <span style={{ width: 100, textAlign: 'right' }}>Rate</span>
        <span style={{ width: 120, textAlign: 'right' }}>Amount</span>
      </div>

      <div style={{ display: 'flex', padding: '8px 0', borderBottom: '1px solid #ddd', fontSize: 11 }}>
        <span style={{ flex: 1 }}>{p.category} Permit — {p.activities}</span>
        <span style={{ width: 100, textAlign: 'right' }}>{lineTotal.toLocaleString()}</span>
        <span style={{ width: 120, textAlign: 'right', fontWeight: 600 }}>{lineTotal.toLocaleString()} AED</span>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
        <div style={{ width: 320, fontSize: 11 }}>
          {([
            ['Subtotal', `${lineTotal.toLocaleString()} AED`],
            ['VAT (5%)', `${vat.toLocaleString()} AED`],
          ] as const).map(([l, v]) => (
            <div key={l} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid #eee' }}>
              <span>{l}</span><span>{v}</span>
            </div>
          ))}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 16, fontWeight: 900, color: '#005172', borderTop: '2px solid #005172', paddingTop: 6, marginTop: 4 }}>
            <span>Total</span><span>{grandTotal.toLocaleString()} AED</span>
          </div>
        </div>
      </div>

      <div style={{ position: 'absolute', bottom: 40, left: 40, fontSize: 10, color: '#888', lineHeight: 1.8 }}>
        <div style={{ fontSize: 11, color: '#005172', fontWeight: 700 }}>{LETTERHEAD.orgEn}</div>
        {LETTERHEAD.address}<br/>
        {LETTERHEAD.phone} · {LETTERHEAD.email}<br/>
        fujairahadventures.ae
      </div>
    </div>
  );
}
