'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { openOutOfOffice } from '@/lib/approval-ui';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import { billKey, billKeyOf } from '@/lib/finance-purchase-posting';
import { INVOICE_VAT_CODES } from '@/lib/vat-codes';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import Icon from '@/components/proto-v2/icons';
import type { PageConfig, Tone } from '@/components/proto-v2/types';

/*
 * Finance · Payables — the approved design (03-Finance--payables.html).
 *
 * Real supplier invoices and payments from /api/ap/*. The 3-way match needs the
 * LPO and goods-received links, which the invoice record does not carry yet, so
 * that column and its tile say so instead of showing the design's sample.
 */

interface Supplier { id: string; name: string }
interface Invoice {
  id: string; invoiceNo: string; supplierInvoiceNo?: string; supplierId: string;
  date: string; dueDate: string; subtotal: number; vatAmount: number; totalAmount: number;
  paidAmount: number; status: string; reference?: string; files?: { id: string; name: string }[];
}
interface Arrived { id: string; itemName: string; department: string; amount: number }
const arrivedName = (a: Arrived) => `${a.id} · ${a.itemName} · up to AED ${a.amount.toLocaleString('en', { maximumFractionDigits: 2 })} before VAT`;

const STAGE: Record<string, string> = {
  Draft: 'To check', Submitted: 'To approve', Approved: 'Ready to pay',
  Partial: 'In payment run', Paid: 'Paid', Overdue: 'Ready to pay', Cancelled: 'On hold',
};
const TONE: Record<string, Tone> = {
  'To check': 'nu', 'To approve': 'at', 'Ready to pay': 'in', 'In payment run': 'in', Paid: 'ok', 'On hold': 'cr',
};
const stageOf = (inv: Invoice) => STAGE[inv.status] ?? 'To check';
const money = (n: number) => 'AED ' + Math.round(n).toLocaleString('en-US');
const day = (v?: string) => (v ? Date.parse(v.slice(0, 10)) || 0 : 0);

export default function FinancePayablesV2() {
  const { currentUser } = useERP();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [arrived, setArrived] = useState<Arrived[]>([]);
  const [error, setError] = useState('');
  const canAct = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance';

  const load = useCallback(async () => {
    try {
      const [bills, list, ready] = await Promise.all([
        apiJson<Invoice[]>('/api/ap/invoices'),
        apiJson<Supplier[]>('/api/ap/suppliers').catch(() => []),
        canAct ? apiJson<Arrived[]>('/api/finance/purchase-requests').catch(() => []) : [],
      ]);
      setInvoices(Array.isArray(bills) ? bills : []);
      setSuppliers(Array.isArray(list) ? list : []);
      setArrived(Array.isArray(ready) ? ready : []);
      setError('');
    } catch (e) { setError((e as Error).message); }
  }, [canAct]);
  useEffect(() => { void load(); }, [load]);

  const names = useMemo(() => new Map(suppliers.map(s => [s.id, s.name])), [suppliers]);

  const changeStatus = async (inv: Invoice, action: 'submit' | 'approve' | 'cancel') => {
    try {
      await apiJson(`/api/ap/invoices/${inv.id}`, { method: 'POST', body: JSON.stringify({ action }) });
      await load();
    } catch (e) { setError((e as Error).message); }
  };

  const config = useMemo<PageConfig<Invoice>>(() => ({
    onRefresh: load,
    title: 'Payables',
    purpose: 'Finance · scan supplier invoices, match them to the LPO, and pay many suppliers in one weekly run',
    crumb: 'Payables',
    home: { label: 'Finance', href: '/finance' },
    icon: 'bank',
    idOf: i => i.id,
    detailTitle: i => names.get(i.supplierId) || i.invoiceNo,
    statusOf: i => i.status,
    stageOf,
    statusTone: TONE,
    searchText: i => [i.invoiceNo, i.supplierInvoiceNo, names.get(i.supplierId), i.status].join(' '),
    emptyText: 'No supplier invoices yet',
    listTitle: 'Supplier invoices',
    listSub: 'Click an invoice to see the 3-way match, TRN check and history',
    createLabel: 'Scan invoice',
    onCreate: () => {},
    columns: [
      { key: 'supplier', label: 'Supplier', value: i => names.get(i.supplierId) || '—' },
      { key: 'invoice', label: 'Invoice', kind: 'ref', value: i => i.invoiceNo },
      { key: 'lpo', label: 'LPO', kind: 'ref', value: () => '—' },
      { key: 'due', label: 'Due', kind: 'date', value: i => i.dueDate || '—' },
      { key: 'amount', label: 'Amount', kind: 'money', value: i => money(Number(i.totalAmount) || 0) },
      { key: 'vat', label: 'VAT', kind: 'money', value: i => money(Number(i.vatAmount) || 0) },
      { key: 'match', label: 'Match', value: () => '—' },
      {
        key: 'waiting', label: 'Waiting',
        value: i => {
          const due = day(i.dueDate);
          if (!due) return '—';
          const d = Math.round((Date.now() - due) / 864e5);
          return d > 0 ? `Overdue ${d} d` : `${-d} d to due`;
        },
      },
      { key: 'status', label: 'Status', kind: 'status', value: stageOf, tone: i => TONE[stageOf(i)] ?? 'nu' },
    ],
    kpis: list => {
      const unpaid = list.filter(i => !['Paid', 'Cancelled'].includes(i.status));
      const week = unpaid.filter(i => { const d = day(i.dueDate); return d && d >= Date.now() && d - Date.now() <= 7 * 864e5; });
      const overdue = unpaid.filter(i => { const d = day(i.dueDate); return d && d < Date.now(); });
      const toApprove = list.filter(i => i.status === 'Submitted');
      return [
        {
          label: 'Due this week', value: money(week.reduce((s, i) => s + (Number(i.totalAmount) || 0), 0)),
          note: `${week.length} invoices`, tone: 'at', icon: 'clock',
        },
        { label: 'Overdue', value: String(overdue.length), note: 'Past the due date', tone: overdue.length ? 'cr' : 'ok', icon: 'alert' },
        { label: 'Match problems', value: '—', note: 'LPO match not stored on the invoice', tone: 'cr', icon: 'scale' },
        { label: 'Waiting on me', value: String(toApprove.length), note: 'To approve', tone: 'at', icon: 'checks', tab: 'To approve' },
        { label: 'Scanned today', value: '—', note: 'Invoice scanning is not built yet', tone: 'ok', icon: 'sparkle' },
        { label: 'Next payment run', value: '—', note: 'Payment runs are not scheduled yet', tone: 'ok', icon: 'bank' },
      ];
    },
    tabs: ['To check', 'To approve', 'Ready to pay', 'In payment run', 'Paid']
      .map(label => ({ label, match: (i: Invoice) => stageOf(i) === label })),
    chips: ['Supplier', 'Match', 'Due'],
    note: 'An invoice is matched to the LPO and the goods received before it can go into a payment run.',
    panels: list => {
      const buckets = [
        { label: 'Not due yet', value: 0, tone: 'ok' as Tone },
        { label: '1–30\u200Bdays', value: 0, tone: 'ok' as Tone },
        { label: '31–60\u200Bdays', value: 0, tone: 'cr' as Tone },
        { label: 'Over 60\u200Bdays', value: 0, tone: 'cr' as Tone },
      ];
      for (const i of list) {
        if (['Paid', 'Cancelled'].includes(i.status)) continue;
        const due = day(i.dueDate);
        if (!due) continue;
        const late = Math.round((Date.now() - due) / 864e5);
        const amount = Math.round((Number(i.totalAmount) || 0) / 1000);
        if (late <= 0) buckets[0].value += amount;
        else if (late <= 30) buckets[1].value += amount;
        else if (late <= 60) buckets[2].value += amount;
        else buckets[3].value += amount;
      }
      return (
        <>
          <BarsPanel title="What we owe · aging" sub="AED thousands" icon="chart" items={buckets} />
          <article className="pn">
            <header className="ph">
              <span className="pic"><Icon name="scale" size={19} /></span>
              <div><h3>3-way match · this month</h3><p>LPO = goods received = invoice</p></div>
            </header>
            <p className="muted" style={{ fontSize: 12, color: '#5D5C56' }}>
              The invoice record does not carry the LPO and goods-received references yet, so the match is not shown here. Nothing is assumed.
            </p>
          </article>
        </>
      );
    },
    flow: ['To check', 'To approve', 'Ready to pay', 'In payment run', 'Paid'],
    actions: [
      {
        label: 'Approve', tone: 'primary',
        show: i => canAct && i.status === 'Draft',
        run: i => { void changeStatus(i, 'submit'); },
      },
      {
        label: 'Approve', tone: 'primary',
        show: i => canAct && i.status === 'Submitted',
        run: i => { void changeStatus(i, 'approve'); },
      },
      {
        label: 'Put on hold',
        show: i => canAct && !['Paid', 'Cancelled'].includes(i.status),
        run: i => { void changeStatus(i, 'cancel'); },
      },
      {
        label: 'Reject', tone: 'danger',
        show: i => canAct && !['Paid', 'Cancelled'].includes(i.status),
        run: i => { void changeStatus(i, 'cancel'); },
      },
    ],
    documents: i => (i.files || []).map(file => ({ name: file.name, meta: 'Supplier invoice', href: `/api/finance/purchase-requests?file=${encodeURIComponent(file.id)}&show` })),
    comments: i => {
      try {
        const list = JSON.parse((i as Invoice & { comments?: string }).comments || '[]') as { userName: string; date: string; text: string }[];
        return Array.isArray(list) ? list.map(c => ({ who: c.userName, when: c.date, text: c.text })) : [];
      } catch { return []; }
    },
    onComment: (i, text) => {
      void (async () => {
        const raw = (i as Invoice & { comments?: string }).comments || '[]';
        const list = (() => { try { return JSON.parse(raw) as unknown[]; } catch { return []; } })();
        try {
          await apiJson(`/api/ap/invoices/${i.id}`, {
            method: 'PATCH',
            body: JSON.stringify({
              comments: JSON.stringify([...list, {
                userName: currentUser?.name || currentUser?.username || 'System',
                date: new Date().toISOString().slice(0, 16).replace('T', ' '),
                text,
              }]),
            }),
          });
          await load();
        } catch (e) { setError((e as Error).message); }
      })();
    },
    extraButtons: [
      { label: 'Prepare payment run', icon: 'bank', disabledReason: 'A payment run needs the due invoices selected; not connected yet.' },
      { label: 'Out of office', icon: 'cal', run: () => openOutOfOffice() },
    ],
    more: i => [
      ['Supplier', names.get(i.supplierId) || '—'],
      ['Supplier invoice no.', i.supplierInvoiceNo || '—'],
      ['Purchase', billKey(billKeyOf(i.reference)).purchaseId || '—'],
      ['Invoice date', i.date || '—'],
      ['Due date', i.dueDate || '—'],
      ['Subtotal', money(Number(i.subtotal) || 0)],
      ['VAT', money(Number(i.vatAmount) || 0)],
      ['Paid', money(Number(i.paidAmount) || 0)],
      ['Status', i.status],
    ],
    form: {
      title: 'Scan invoice',
      sections: [{
        legend: 'Invoice',
        fields: [
          { name: 'file', label: 'Invoice file (PDF or photo, every page)', kind: 'file', wide: true, required: true },
          { name: 'supplier', label: 'Supplier', kind: 'select', options: suppliers.map(s => s.name), required: true },
          { name: 'lpo', label: 'Purchase that arrived (if any)', kind: 'select', options: arrived.map(arrivedName) },
          { name: 'supplierInvoiceNo', label: 'Supplier invoice number', kind: 'text', required: true },
          { name: 'invoiceDate', label: 'Invoice date', kind: 'date', required: true },
          { name: 'dueDate', label: 'Due date', kind: 'date', required: true },
          { name: 'amount', label: 'Amount incl. VAT (AED)', kind: 'money', required: true },
          { name: 'vat', label: 'VAT on the bill', kind: 'select', options: INVOICE_VAT_CODES.map(code => code.label), required: true },
          { name: 'notes', label: 'Notes', kind: 'textarea', wide: true },
        ],
      }],
      submit: 'Save and check',
      onSubmit: async values => {
        const supplier = suppliers.find(s => s.name === values.supplier);
        const gross = Number(values.amount), code = INVOICE_VAT_CODES.find(c => c.label === values.vat), vatRate = code?.value === 'STANDARD' ? 5 : 0;
        if (!supplier || !code || !(gross > 0)) return { error: 'Choose the supplier and the VAT, and enter the amount of the bill.' };
        const purchase = arrived.find(a => arrivedName(a) === values.lpo);
        try {
          await apiJson('/api/ap/invoices', {
            method: 'POST',
            body: JSON.stringify({
              supplierId: supplier.id, purchaseRequestId: purchase?.id || '', supplierInvoiceNo: values.supplierInvoiceNo || '',
              date: values.invoiceDate || '', dueDate: values.dueDate || '', notes: values.notes || '', files: values.file || '[]',
              lines: [{ description: purchase?.itemName || values.notes?.trim() || `Supplier invoice ${values.supplierInvoiceNo}`, quantity: 1,
                unitPrice: Math.round(gross / (1 + vatRate / 100) * 100) / 100, vatRate, taxCode: code.value, recoverablePercent: 100 }],
            }),
          });
          await load();
          return { message: 'Saved as a draft' };
        } catch (e) { return { error: (e as Error).message }; }
      },
    },
  }), [arrived, canAct, currentUser, names, suppliers, load]);

  return (
    <ProtoV2 label="Finance payables">
      <PageV2 config={config} rows={invoices} error={error || undefined} />
    </ProtoV2>
  );
}
