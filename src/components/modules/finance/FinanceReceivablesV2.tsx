'use client';

import { useEffect, useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { apiJson } from '@/lib/api-client';

/* Finance · Receivables — approved design (03-Finance--receivables.html). Real AR data. */

interface Customer { id: string; name: string; }
interface Invoice {
  id: string; invoiceNo?: string; customerId: string; customerName?: string;
  date: string; dueDate?: string; total?: number; totalAmount?: number; balance?: number; amountPaid?: number;
  status: string; description?: string; notes?: string; currency?: string;
  remindersSent?: number; lines?: { description?: string }[];
}

const money = (n: number) => `AED ${Number(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function stageOf(inv: Invoice): string {
  const s = (inv.status || '').toLowerCase();
  const total = Number(inv.total ?? inv.totalAmount ?? 0);
  const paid = Number(inv.amountPaid ?? 0);
  const balance = Number(inv.balance ?? (total - paid));
  if (s.includes('draft')) return 'Draft';
  if (s.includes('part')) return 'Part paid';
  if (s.includes('overdue')) return 'Overdue';
  if (s.includes('paid') && balance <= 0) return 'Paid';
  // compute overdue
  if (inv.dueDate && balance > 0) {
    const due = Date.parse(inv.dueDate);
    if (Number.isFinite(due) && due < Date.now()) return 'Overdue';
  }
  if (s.includes('sent') || s.includes('posted') || s.includes('issued')) return 'Sent';
  if (balance <= 0 && total > 0) return 'Paid';
  if (paid > 0) return 'Part paid';
  return inv.status || 'Sent';
}

const STATUS_TONE: Record<string, Tone> = {
  Draft: 'nu', Sent: 'in', 'Part paid': 'at', Overdue: 'cr', Paid: 'ok',
};

export default function FinanceReceivablesV2() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [cust, inv] = await Promise.all([
          apiJson<Customer[]>('/api/ar/customers').catch(() => [] as Customer[]),
          apiJson<Invoice[]>('/api/ar/invoices').catch(() => [] as Invoice[]),
        ]);
        if (!alive) return;
        setCustomers(Array.isArray(cust) ? cust : []);
        setInvoices(Array.isArray(inv) ? inv : []);
        setError('');
      } catch (e) { if (alive) setError((e as Error).message); }
    };
    load();
    window.addEventListener('focus', load);
    return () => { alive = false; window.removeEventListener('focus', load); };
  }, []);

  const custName = (id: string) => customers.find(c => c.id === id)?.name || id || '—';
  const rows = useMemo(() => invoices.map(inv => ({
    ...inv,
    total: Number(inv.total ?? inv.totalAmount ?? 0),
    balance: Number(inv.balance ?? (Number(inv.total ?? inv.totalAmount ?? 0) - Number(inv.amountPaid ?? 0))),
    _customer: inv.customerName || custName(inv.customerId),
    _stage: stageOf(inv),
  })), [invoices, customers]);

  type Row = (typeof rows)[number];

  const config = useMemo<PageConfig<Row>>(() => ({
    title: 'Receivables',
    purpose: 'Finance · customer invoices and collections',
    crumb: 'Receivables',
    home: { label: 'Finance', href: '/finance' },
    icon: 'receipt',
    idOf: r => r.id,
    detailTitle: r => r.invoiceNo || r.id,
    statusOf: r => r._stage,
    statusTone: STATUS_TONE,
    searchText: r => [r.invoiceNo, r._customer, r.description, r.notes, r.status].join(' '),
    emptyText: 'No customer invoices yet',
    columns: [
      { key: 'invoice', label: 'Invoice', kind: 'ref', value: r => r.invoiceNo || r.id },
      { key: 'customer', label: 'Customer', value: r => r._customer },
      { key: 'for', label: 'For', value: r => r.description || r.lines?.[0]?.description || '—' },
      { key: 'amount', label: 'Amount', kind: 'money', value: r => money(Number(r.total || 0)) },
      { key: 'balance', label: 'Balance', kind: 'money', value: r => money(Number(r.balance ?? ((r.total || 0) - (r.amountPaid || 0)))) },
      { key: 'due', label: 'Due', kind: 'date', value: r => r.dueDate || '—' },
      { key: 'reminders', label: 'Reminders', value: r => String(r.remindersSent ?? 0) },
      { key: 'status', label: 'Status', kind: 'status', value: r => r._stage },
    ],
    kpis: list => {
      const open = list.filter(r => Number(r.balance ?? ((r.total || 0) - (r.amountPaid || 0))) > 0);
      const overdue = open.filter(r => r._stage === 'Overdue');
      const receivedMonth = list.filter(r => (r._stage === 'Paid' || (r.amountPaid || 0) > 0));
      const reminders = list.reduce((s, r) => s + (Number(r.remindersSent || 0) > 0 ? 1 : 0), 0);
      const owed = open.reduce((s, r) => s + Number(r.balance ?? ((r.total || 0) - (r.amountPaid || 0))), 0);
      return [
        { label: 'Customers owe us', value: money(owed), note: `${open.length} open invoices`, tone: 'ok', icon: 'coins' },
        { label: 'Overdue', value: String(overdue.length), note: overdue.length ? 'Needs follow up' : 'None overdue', tone: overdue.length ? 'cr' : 'ok', icon: 'alert', tab: 'Overdue' },
        { label: 'Days to get paid', value: '—', note: 'Not tracked', tone: 'nu', icon: 'clock' },
        { label: 'Received this month', value: String(receivedMonth.length), note: 'Invoices with payment', tone: 'ok', icon: 'check' },
        { label: 'Reminders sent', value: String(reminders), note: 'Invoices reminded', tone: 'nu', icon: 'bell' },
        { label: 'E-invoices sent', value: '—', note: 'Not tracked', tone: 'nu', icon: 'send' },
      ];
    },
    tabs: [
      { label: 'Draft', match: r => r._stage === 'Draft' },
      { label: 'Sent', match: r => r._stage === 'Sent' },
      { label: 'Part paid', match: r => r._stage === 'Part paid' },
      { label: 'Overdue', match: r => r._stage === 'Overdue' },
      { label: 'Paid', match: r => r._stage === 'Paid' },
    ],
    chips: ['Status', 'Customer', 'Due'],
    flow: ['Draft', 'Sent', 'Part paid', 'Paid'],
    extraButtons: [
      { label: 'Record receipt', icon: 'plus', run: () => {} },
      { label: 'Send statements', icon: 'send', run: () => {} },
      { label: 'New invoice', icon: 'plus', run: () => {} },
    ],
    details: (r: any) => [
      ['Invoice', r.invoiceNo || r.id],
      ['Customer', r._customer],
      ['For', r.description || r.lines?.[0]?.description || '—'],
      ['Amount', money(Number(r.total || 0))],
      ['Balance', money(Number(r.balance ?? ((r.total || 0) - (r.amountPaid || 0))))],
      ['Due', r.dueDate || '—'],
      ['Reminders', String(r.remindersSent ?? 0)],
      ['Status', r._stage],
    ],
    more: r => (r.lines || []).slice(0, 10).map((l, i) => [`Line ${i + 1}`, l.description || '—']),
    listTitle: 'Customer invoices',
    comments: () => [],
    panels: (list: any[]) => {
      const open = list.filter(r => Number(r.balance ?? ((r.total || 0) - (r.amountPaid || 0))) > 0);
      const buckets: [string, number][] = [['Current', 0], ['1–30\u200Bdays', 0], ['31–60\u200Bdays', 0], ['61–90\u200Bdays', 0], ['90+\u200Bdays', 0]];
      const now = Date.now();
      for (const r of open) {
        const due = r.dueDate ? Date.parse(r.dueDate) : NaN;
        const days = Number.isFinite(due) ? Math.floor((now - due) / 86400000) : 0;
        const bal = Number(r.balance ?? ((r.total || 0) - (r.amountPaid || 0)));
        const idx = days <= 0 ? 0 : days <= 30 ? 1 : days <= 60 ? 2 : days <= 90 ? 3 : 4;
        buckets[idx][1] += bal;
      }
      return (
        <>
          <BarsPanel title="Who owes us — aging" sub="Outstanding by age" icon="chart" items={buckets.map(([label, value]) => ({ label, value: Math.max(0, Math.round(value)), tone: (label === 'Current' ? 'ok' : 'at') as any }))} />
          <BarsPanel title="Automatic reminders" sub="Reminder status" icon="bell" items={[{ label: 'Reminders sent', value: list.filter(r => Number(r.remindersSent || 0) > 0).length, tone: 'ok' as const }]} />
        </>
      );
    },
    listSub: 'Click a row to open it',
    createLabel: 'New invoice',
    onCreate: () => {},
    form: {
      title: 'New customer invoice',
      submit: 'Save draft',
      sections: [{ legend: 'Invoice details', fields: [
        { name: 'customer', label: 'Customer', kind: 'text' as const },
        { name: 'items', label: 'Items', kind: 'textarea' as const },
        { name: 'amountBeforeVat', label: 'Amount before VAT (AED)', kind: 'money' as const },
        { name: 'dueDate', label: 'Due date', kind: 'date' as const },
        { name: 'attach', label: 'Attach', kind: 'file' as const },
      ]}],
      onSubmit: () => {},
    },
  }), [custName]);

  return (
    <ProtoV2 label="Receivables">
      {error ? <p style={{ color: '#8E2A1F', fontSize: 12, margin: '0 0 8px' }}>{error}</p> : null}
      <PageV2 config={config} rows={rows} />
    </ProtoV2>
  );
}
