'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import SalesInvoiceLines, { readSalesLines, salesLinesProblem } from './SalesInvoiceLines';

/*
 * Finance · Receivables — the approved design, running the old Receivables
 * workflow (ReceivablesCenter.tsx, still at ?legacy).
 *
 * Invoices: new customer invoice with lines and UAE tax classification, saved
 * as a draft; Send (posts the ledger journal and gives the number); Receive a
 * payment against it; Cancel (reverses a posted invoice); Send a reminder when
 * it is overdue (the old Dunning screen). Receipts: record a customer receipt
 * and allocate it to the customer's invoices. Customers: add a customer.
 * Credit notes (audit FIN-17): raise one against an invoice as a numbered
 * draft; a second Finance manager posts it, which reduces the invoice balance,
 * reverses the revenue and output VAT, and records the VAT return rows.
 * Aging is the panel and the Overdue tab.
 * Every rule stays on the server; the page only calls it.
 */

interface Customer { id: string; code: string; name: string; email: string; phone: string; trn: string; creditLimit: number; paymentTerms: string; status: string }
interface InvoiceLine { description: string; quantity: number; unitPrice: number; vatRate: number; taxCode?: string; emirate?: string }
interface Invoice { id: string; invoiceNo: string; customerId: string; date: string; dueDate: string; subtotal: number; vatAmount: number; totalAmount: number; status: string; reference?: string; lines?: InvoiceLine[] }
interface Receipt { id: string; receiptNo: string; customerId: string; date: string; amount: number; allocatedAmount: number; paymentMethod: string; bankAccountId?: string; reference?: string; status: string }
interface CreditNote { id: string; creditNo: string; customerId: string; invoiceId: string; date: string; amount: number; reason: string; status: string; createdBy?: string }
interface AgingRow { invoiceId: string; paidAmount: number; balance: number; daysOverdue: number; bucket: string }
interface DunningRow { invoiceId: string; suggestedLevel: number; levelLabel: string; lettersSent: number }
interface BankAccount { id: string; name: string; glAccountId: string; isActive: number }

type Inv = { kind: 'invoice' } & Invoice;
type Rct = { kind: 'receipt' } & Receipt;
type Cus = { kind: 'customer' } & Customer;
type Cn = { kind: 'credit' } & CreditNote;
interface EInvoiceLog { id: string; sourceId: string; kind: string; number: string; status: string; problems: string[]; preparedBy: string; createdAt: string }
interface EInvoiceFile { fileName: string; xml: string; status: string; problems: string[] }

/** Saves the prepared e-invoice XML to the person's computer. */
function downloadXml(file: EInvoiceFile) {
  const url = URL.createObjectURL(new Blob([file.xml], { type: 'application/xml' }));
  const a = document.createElement('a');
  a.href = url; a.download = file.fileName; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
type Row = Inv | Rct | Cus | Cn;

const METHODS = ['Bank Transfer', 'Cash', 'Cheque', 'Card'];
const LEVELS = ['First Reminder', 'Second Reminder', 'Final Notice', 'Collections'];
const BUCKETS = ['Current', '1-30', '31-60', '61-90', '90+'];
const TONE: Record<string, Tone> = {
  Draft: 'nu', Sent: 'in', Overdue: 'cr', 'Part paid': 'at', Paid: 'ok', Cancelled: 'nu',
  'Receipt to allocate': 'at', 'Receipt part allocated': 'at', 'Receipt allocated': 'ok',
  'Active customer': 'ok', 'Inactive customer': 'nu', 'Credit note draft': 'at', 'Credit note posted': 'ok', 'Credit note cancelled': 'nu',
};
const money = (n: number) => 'AED ' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const r2 = (n: number) => Math.round(n * 100) / 100;
const today = () => new Date().toISOString().slice(0, 10);
const plusDays = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const isDraftNo = (no: string) => !no || no.startsWith('DRAFT-');
const OPEN = ['Sent', 'Partial', 'Overdue'];
const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), b => b.toString(16).padStart(2, '0')).join('');

export default function FinanceReceivablesV2() {
  const { currentUser } = useERP();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [credits, setCredits] = useState<CreditNote[]>([]);
  const [eInvoices, setEInvoices] = useState<EInvoiceLog[]>([]);
  const [aging, setAging] = useState<AgingRow[]>([]);
  const [dunning, setDunning] = useState<DunningRow[]>([]);
  const [banks, setBanks] = useState<BankAccount[]>([]);
  const [error, setError] = useState('');
  const canAct = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance';
  // Mirrors the server: a Finance manager (or administrator) posts credit notes, and never their own.
  const canPostCredit = ['super admin', 'admin'].includes(String(currentUser?.role || '').toLowerCase()) || (String(currentUser?.role || '').toLowerCase() === 'manager' && currentUser?.dept === 'Finance');

  const load = useCallback(async () => {
    try {
      const [c, i, r, cn, ag, dn, bankList, einv] = await Promise.all([
        apiJson<Customer[]>('/api/ar/customers'),
        apiJson<Invoice[]>('/api/ar/invoices'),
        apiJson<Receipt[]>('/api/ar/receipts'),
        apiJson<CreditNote[]>('/api/ar/credit-notes').catch(() => []),
        apiJson<{ aging: AgingRow[] }>('/api/ar/aging').catch(() => ({ aging: [] })),
        apiJson<{ overdue: DunningRow[] }>('/api/ar/dunning').catch(() => ({ overdue: [] })),
        apiJson<BankAccount[]>('/api/bank/accounts').catch(() => []),
        apiJson<{ log: EInvoiceLog[] }>('/api/ar/e-invoice').catch(() => ({ log: [] })),
      ]);
      setEInvoices(Array.isArray(einv?.log) ? einv.log : []);
      setCustomers(Array.isArray(c) ? c : []);
      setInvoices(Array.isArray(i) ? i : []);
      setReceipts(Array.isArray(r) ? r : []);
      setCredits(Array.isArray(cn) ? cn : []);
      setAging(Array.isArray(ag?.aging) ? ag.aging : []);
      setDunning(Array.isArray(dn?.overdue) ? dn.overdue : []);
      setBanks((Array.isArray(bankList) ? bankList : []).filter(b => b.glAccountId && Number(b.isActive) === 1));
      setError('');
    } catch { setError('Failed to load receivables data'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const rows = useMemo<Row[]>(() => [
    ...invoices.map(i => ({ kind: 'invoice' as const, ...i })),
    ...receipts.map(r => ({ kind: 'receipt' as const, ...r })),
    ...credits.map(n => ({ kind: 'credit' as const, ...n })),
    ...customers.map(c => ({ kind: 'customer' as const, ...c })),
  ], [invoices, receipts, credits, customers]);

  const config = useMemo<PageConfig<Row>>(() => {
    const names = new Map(customers.map(c => [c.id, c.name]));
    const agingOf = new Map(aging.map(a => [a.invoiceId, a]));
    const dunningOf = new Map(dunning.map(d => [d.invoiceId, d]));
    const invoiceNo = new Map(invoices.map(i => [i.id, i.invoiceNo]));
    const creditedOn = (i: Invoice) => r2(credits.filter(n => n.invoiceId === i.id && n.status === 'Posted').reduce((s, n) => s + Number(n.amount || 0), 0));
    const received = (i: Invoice) => r2((agingOf.get(i.id)?.paidAmount ?? (i.status === 'Paid' ? Number(i.totalAmount) : 0)) - (agingOf.has(i.id) ? creditedOn(i) : 0));
    const balance = (i: Invoice) => r2(agingOf.get(i.id)?.balance ?? (i.status === 'Paid' ? 0 : Number(i.totalAmount)));
    const lateDays = (i: Invoice) => {
      if (!i.dueDate) return 0;
      return Math.floor((Date.parse(today()) - Date.parse(i.dueDate.slice(0, 10))) / 864e5);
    };
    const isOverdue = (i: Invoice) => OPEN.includes(i.status) && balance(i) > 0.009 && (i.status === 'Overdue' || lateDays(i) > 0);
    const receivable = (i: Invoice) => OPEN.includes(i.status) && balance(i) > 0.009;
    const owing = (c: Customer) => invoices.filter(i => i.customerId === c.id && receivable(i)).reduce((s, i) => s + balance(i), 0);
    const customerLabel = (c: Customer) => `${c.name} (${c.code})`;
    const findCustomer = (label?: string) => customers.find(c => customerLabel(c) === label);
    const findBank = (name?: string) => banks.find(b => b.name === name);

    const stageOf = (r: Row): string => {
      if (r.kind === 'invoice') {
        if (r.status === 'Draft') return 'Draft';
        if (r.status === 'Paid') return 'Paid';
        if (r.status === 'Cancelled') return 'Cancelled';
        if (isOverdue(r)) return 'Overdue';
        return r.status === 'Partial' ? 'Part paid' : 'Sent';
      }
      if (r.kind === 'receipt') {
        const left = Number(r.amount) - Number(r.allocatedAmount);
        if (left <= 0.005) return 'Receipt allocated';
        return Number(r.allocatedAmount) > 0 ? 'Receipt part allocated' : 'Receipt to allocate';
      }
      if (r.kind === 'customer') return r.status === 'Active' || !r.status ? 'Active customer' : 'Inactive customer';
      return r.status === 'Draft' ? 'Credit note draft' : `Credit note ${r.status.toLowerCase()}`;
    };

    const refOf = (r: Row) => {
      if (r.kind === 'invoice') return isDraftNo(r.invoiceNo) ? 'Draft invoice' : r.invoiceNo;
      if (r.kind === 'receipt') return r.receiptNo;
      if (r.kind === 'customer') return r.code;
      return r.creditNo;
    };

    const invoiceAction = async (inv: Invoice, body: Record<string, unknown>) => {
      await apiJson(`/api/ar/invoices/${inv.id}`, { method: 'POST', body: JSON.stringify(body) });
    };

    const bankField = (): FormField => ({
      name: 'bank', label: 'Receiving bank account', kind: 'select', options: banks.map(b => b.name),
      hint: banks.length ? 'Needed unless the method is Cash.' : 'No active bank account is linked to the ledger. Use Cash, or add one in Banking & Cash.',
    });

    const customerFields: FormField[] = [
      { name: 'name', label: 'Name', kind: 'text', required: true, wide: true },
      { name: 'email', label: 'Email', kind: 'text' },
      { name: 'phone', label: 'Phone', kind: 'text' },
      { name: 'trn', label: 'TRN', kind: 'text' },
      { name: 'creditLimit', label: 'Credit limit (AED)', kind: 'money', value: '0' },
      { name: 'paymentTerms', label: 'Payment terms', kind: 'text', value: 'Net 30' },
    ];

    const receiptFields = (askCustomer: boolean): FormField[] => [
      ...(!askCustomer ? [] : [{ name: 'customer', label: 'Customer', kind: 'select' as const, required: true, wide: true, options: customers.map(customerLabel) }]),
      { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true },
      { name: 'paymentMethod', label: 'Method', kind: 'select', options: METHODS, required: true, value: 'Bank Transfer' },
      bankField(),
      { name: 'date', label: 'Receipt date', kind: 'date', required: true, value: today() },
      { name: 'reference', label: 'Reference', kind: 'text' },
    ];

    const saveReceipt = async (customerId: string, v: Record<string, string>) => {
      const amount = Number(v.amount);
      if (!customerId || !Number.isFinite(amount) || amount <= 0) throw new Error('Select a customer and enter a positive receipt amount.');
      const bank = findBank(v.bank);
      if (v.paymentMethod !== 'Cash' && !bank) throw new Error('Select the receiving bank account.');
      await apiJson('/api/ar/receipts', {
        method: 'POST',
        body: JSON.stringify({ customerId, amount, paymentMethod: v.paymentMethod, bankAccountId: bank?.id || '', date: v.date, reference: v.reference || '' }),
      });
      await load();
      return 'Receipt recorded. Allocate it to the customer\'s invoices from the Receipts tab.';
    };

    const params = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search);
    const startInvoice = params?.get('invoice') || '';

    return {
      title: 'Receivables',
      purpose: 'Finance · customer invoices, receipts, reminders and credit notes',
      crumb: 'Receivables',
      home: { label: 'Finance', href: '/finance' },
      icon: 'receipt',
      idOf: r => r.id,
      refOf,
      detailTitle: r => r.kind === 'customer' ? r.name : `${names.get(r.customerId) || 'Customer'} · ${refOf(r)}`,
      statusOf: stageOf,
      stageOf,
      statusTone: TONE,
      searchText: r => [r.id, refOf(r), r.kind === 'customer' ? `${r.name} ${r.email} ${r.trn}` : names.get(r.customerId), stageOf(r),
        r.kind === 'credit' ? r.reason : '', r.kind === 'receipt' ? `${r.paymentMethod} ${r.reference || ''}` : ''].join(' '),
      emptyText: 'No customer invoices yet',
      listTitle: 'Customer invoices',
      listSub: 'Click an invoice, receipt, credit note or customer to open it',
      allMatch: r => r.kind === 'invoice',
      start: startInvoice
        ? { tab: 'All', query: startInvoice }
        : params?.get('tab') === 'aging' ? { tab: 'Overdue' } : undefined,
      createLabel: 'New customer invoice',
      onCreate: canAct ? () => {} : undefined,
      columns: [
        { key: 'customer', label: 'Customer', value: r => r.kind === 'customer' ? r.name : names.get(r.customerId) || '—' },
        { key: 'ref', label: 'Ref', kind: 'ref', value: r => r.kind === 'invoice' && isDraftNo(r.invoiceNo) ? 'Draft' : refOf(r) },
        { key: 'date', label: 'Date', kind: 'date', value: r => r.kind === 'customer' ? '—' : r.date || '—' },
        { key: 'due', label: 'Due / terms', value: r => r.kind === 'invoice' ? (r.dueDate || '—') : r.kind === 'customer' ? (r.paymentTerms || '—') : '—' },
        {
          key: 'amount', label: 'Amount', kind: 'money',
          value: r => money(r.kind === 'invoice' ? r.totalAmount : r.kind === 'customer' ? owing(r) : r.amount),
        },
        {
          key: 'received', label: 'Received / allocated', kind: 'money',
          value: r => r.kind === 'invoice' ? money(received(r)) : r.kind === 'receipt' ? money(r.allocatedAmount) : '—',
        },
        {
          key: 'waiting', label: 'Waiting',
          value: r => {
            if (r.kind !== 'invoice' || !receivable(r)) return '—';
            const d = lateDays(r);
            return d > 0 ? `Overdue ${d} d` : `${-d} d to due`;
          },
        },
        { key: 'status', label: 'Status', kind: 'status', value: stageOf, tone: r => TONE[stageOf(r)] ?? 'nu' },
      ],
      kpis: list => {
        const inv = list.filter((r): r is Inv => r.kind === 'invoice');
        const open = inv.filter(receivable);
        const late = inv.filter(isOverdue);
        const drafts = inv.filter(i => i.status === 'Draft');
        const unallocated = list.filter((r): r is Rct => r.kind === 'receipt' && Number(r.amount) - Number(r.allocatedAmount) > 0.005);
        const custs = list.filter(r => r.kind === 'customer');
        return [
          { label: 'Owed to us', value: money(open.reduce((s, i) => s + balance(i), 0)), note: `${open.length} invoices not fully paid`, tone: 'nu', icon: 'coins', tab: 'All' },
          { label: 'Overdue', value: money(late.reduce((s, i) => s + balance(i), 0)), note: `${late.length} invoices past due`, tone: late.length ? 'cr' : 'ok', icon: 'alert', tab: 'Overdue' },
          { label: 'Drafts to send', value: String(drafts.length), note: 'Sending posts the ledger', tone: drafts.length ? 'at' : 'ok', icon: 'send', tab: 'Draft' },
          { label: 'Receipts to allocate', value: money(unallocated.reduce((s, r) => s + Number(r.amount) - Number(r.allocatedAmount), 0)), note: `${unallocated.length} receipts`, tone: unallocated.length ? 'at' : 'ok', icon: 'wallet', tab: 'Receipts' },
          { label: 'Customers', value: String(custs.length), note: 'With their balance', tone: 'nu', icon: 'users', tab: 'Customers' },
        ];
      },
      tabs: [
        ...['Draft', 'Sent', 'Overdue', 'Part paid', 'Paid', 'Cancelled'].map(label => ({ label, match: (r: Row) => r.kind === 'invoice' && stageOf(r) === label })),
        { label: 'Receipts', match: (r: Row) => r.kind === 'receipt' },
        { label: 'Credit notes', match: (r: Row) => r.kind === 'credit' },
        { label: 'Customers', match: (r: Row) => r.kind === 'customer' },
      ],
      chips: ['Customer'],
      dateOf: r => (r.kind === 'customer' ? undefined : r.date),
      onRefresh: () => load(),
      note: 'Sending an invoice posts it to the ledger with its output VAT. A receipt is allocated to the customer\'s invoices, and an overdue invoice can be sent a reminder letter.',
      panels: () => {
        const sums = new Map(BUCKETS.map(b => [b, 0]));
        for (const a of aging) if (a.balance > 0.009) sums.set(a.bucket, (sums.get(a.bucket) || 0) + a.balance);
        const items = BUCKETS.map(b => ({ label: b === 'Current' ? 'Not due yet' : `${b} days`, value: Math.round((sums.get(b) || 0) / 1000), tone: (b === 'Current' || b === '1-30' ? 'ok' : 'cr') as Tone }));
        const top = customers.map(c => ({ label: c.name, value: Math.round(owing(c) / 1000), tone: 'in' as Tone }))
          .filter(i => i.value > 0).sort((a, b) => b.value - a.value).slice(0, 5);
        return (
          <>
            <BarsPanel title="What customers owe · aging" sub="AED thousands, invoices not fully paid" icon="chart" items={items} />
            <BarsPanel title="Customers owing the most" sub="AED thousands" icon="users" items={top.length ? top : [{ label: 'No customer owes anything', value: 0 }]} />
          </>
        );
      },
      flowFor: r => r.kind === 'invoice' ? ['Draft', 'Sent', 'Part paid', 'Paid'] : undefined,
      rowNotes: r => {
        if (r.kind === 'credit' && r.status === 'Draft') return [{ text: r.createdBy === currentUser?.username ? 'Draft. Another Finance manager posts it, which lowers the invoice balance and reverses its VAT.' : 'Draft. Posting it lowers the invoice balance, reverses the revenue and output VAT, and adds it to the VAT return.', tone: 'at' as Tone }];
        if (r.kind === 'credit' && r.status === 'Posted') return [{ text: 'Posted. The invoice balance, the ledger and the VAT return include this credit.', tone: 'ok' as Tone }];
        if (r.kind === 'invoice' && isOverdue(r)) {
          const d = dunningOf.get(r.id);
          return [{ text: `Overdue ${lateDays(r)} days.${d ? ` Suggested reminder: ${d.levelLabel}. Letters sent so far: ${d.lettersSent}.` : ''}`, tone: 'cr' as Tone }];
        }
        if (r.kind === 'receipt' && stageOf(r) !== 'Receipt allocated') return [{ text: 'Allocate this receipt to the customer\'s invoices so their balance goes down.', tone: 'at' as Tone }];
        return [];
      },
      actions: [
        {
          label: 'Send invoice', tone: 'primary',
          show: r => canAct && r.kind === 'invoice' && r.status === 'Draft',
          title: 'Send this invoice?',
          intro: 'Sending posts the invoice to the ledger with its output VAT and gives it its invoice number.',
          fields: [],
          run: async r => { if (r.kind === 'invoice') { await invoiceAction(r, { action: 'send' }); await load(); } return 'Invoice sent and posted'; },
        },
        {
          label: 'Receive payment', tone: 'primary',
          show: r => canAct && r.kind === 'invoice' && receivable(r),
          title: 'Receive a payment for this invoice',
          intro: 'Records a customer receipt and allocates it to this invoice.',
          fields: r => r.kind === 'invoice' ? [
            { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true, value: String(balance(r)), hint: `Outstanding on this invoice: ${money(balance(r))}` },
            { name: 'paymentMethod', label: 'Method', kind: 'select', options: METHODS, required: true, value: 'Bank Transfer' },
            bankField(),
            { name: 'reference', label: 'Reference', kind: 'text', wide: true },
          ] : [],
          submit: 'Record receipt',
          run: async (r, v) => {
            if (r.kind !== 'invoice') return;
            const amount = Number(v.amount);
            if (!(amount > 0)) throw new Error('Enter a positive amount.');
            if (amount > balance(r) + 0.005) throw new Error(`The amount is more than the ${money(balance(r))} still owed on this invoice.`);
            const bank = findBank(v.bank);
            if (v.paymentMethod !== 'Cash' && !bank) throw new Error('Select the receiving bank account.');
            await invoiceAction(r, { action: 'pay', amount, paymentMethod: v.paymentMethod, bankAccountId: bank?.id || '', reference: v.reference || '' });
            await load();
            return 'Payment received and allocated to the invoice';
          },
        },
        {
          label: 'Send reminder', tone: 'secondary',
          show: r => canAct && r.kind === 'invoice' && isOverdue(r),
          title: 'Record a reminder letter',
          intro: 'Records a numbered reminder letter for this invoice and marks it overdue. The letter is not emailed from here.',
          fields: r => [
            { name: 'level', label: 'Level', kind: 'select', required: true, options: LEVELS, value: LEVELS[(dunningOf.get(r.id)?.suggestedLevel || 1) - 1] || LEVELS[0] },
            { name: 'notes', label: 'Notes', kind: 'textarea', wide: true },
          ],
          submit: 'Record reminder',
          run: async (r, v) => {
            await apiJson('/api/ar/dunning', { method: 'POST', body: JSON.stringify({ invoiceId: r.id, level: LEVELS.indexOf(v.level) + 1, notes: v.notes || '' }) });
            await load();
            return 'Reminder letter recorded';
          },
        },
        {
          label: 'Raise credit note', tone: 'secondary',
          show: r => canAct && r.kind === 'invoice' && OPEN.includes(r.status) && balance(r) > 0.005,
          title: 'Raise a credit note against this invoice',
          intro: 'The credit note is saved as a numbered draft. A second Finance manager posts it to lower the invoice balance and reverse its VAT.',
          fields: r => r.kind === 'invoice' ? [
            { name: 'amount', label: 'Amount incl. VAT (AED)', kind: 'money', required: true, hint: `Still open on this invoice: ${money(balance(r))}` },
            { name: 'date', label: 'Date', kind: 'date', required: true, value: today() },
            { name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true },
          ] : [],
          submit: 'Save credit note',
          run: async (r, v) => {
            if (r.kind !== 'invoice') return;
            const amount = Number(v.amount);
            if (!(amount > 0)) throw new Error('Enter a positive amount.');
            if (amount > balance(r) + 0.005) throw new Error(`A credit note cannot be more than the ${money(balance(r))} still open on this invoice.`);
            if (!v.reason?.trim()) throw new Error('Give the reason for the credit note.');
            await apiJson('/api/ar/credit-notes', { method: 'POST', body: JSON.stringify({ customerId: r.customerId, invoiceId: r.id, amount, date: v.date, reason: v.reason.trim() }) });
            await load();
            return 'Credit note saved as a draft';
          },
        },
        {
          label: 'Prepare e-invoice', tone: 'secondary',
          show: r => canAct && ((r.kind === 'invoice' && [...OPEN, 'Paid'].includes(r.status)) || (r.kind === 'credit' && r.status === 'Posted')),
          title: 'Prepare the UAE e-invoice',
          intro: 'Builds the file in the UAE e-invoice format (PINT AE) and downloads it. Nothing is sent: sending needs an accredited service provider, and none is connected yet.',
          fields: r => {
            const last = eInvoices.find(e => e.sourceId === r.id);
            return last ? [{ name: 'last', label: 'Last prepared', kind: 'text', wide: true, value: `${last.createdAt.slice(0, 16).replace('T', ' ')} · ${last.status} · ${last.preparedBy}` }] : [];
          },
          submit: 'Prepare and download',
          keepOpen: true,
          run: async r => {
            const file = await apiJson<EInvoiceFile>('/api/ar/e-invoice', { method: 'POST', body: JSON.stringify(r.kind === 'credit' ? { creditNoteId: r.id } : { invoiceId: r.id }) });
            downloadXml(file);
            await load();
            return file.problems.length
              ? `Downloaded ${file.fileName}. Before a provider can send it: ${file.problems.join(' ')}`
              : `Downloaded ${file.fileName}. It is ready for your accredited provider; nothing was sent.`;
          },
        },
        {
          label: 'Post credit note', tone: 'primary',
          show: r => canPostCredit && r.kind === 'credit' && r.status === 'Draft' && r.createdBy !== currentUser?.username,
          title: 'Post this credit note?',
          intro: 'Posting lowers the invoice balance, reverses the revenue and output VAT in the ledger, and adds negative rows to the VAT return. It cannot be undone from here.',
          fields: [],
          submit: 'Post credit note',
          run: async r => {
            if (r.kind !== 'credit') return;
            await apiJson('/api/ar/credit-notes', { method: 'POST', body: JSON.stringify({ action: 'post', id: r.id }) });
            await load();
            return 'Credit note posted';
          },
        },
        {
          label: 'Cancel draft', tone: 'danger',
          show: r => canAct && r.kind === 'credit' && r.status === 'Draft' && (canPostCredit || r.createdBy === currentUser?.username),
          title: 'Cancel this draft credit note?',
          intro: 'The draft stays on file as cancelled and changes nothing on the invoice.',
          fields: [],
          submit: 'Cancel draft',
          run: async r => {
            if (r.kind !== 'credit') return;
            await apiJson('/api/ar/credit-notes', { method: 'POST', body: JSON.stringify({ action: 'cancel', id: r.id }) });
            await load();
            return 'Draft credit note cancelled';
          },
        },
        {
          label: 'Cancel invoice', tone: 'danger',
          show: r => canAct && r.kind === 'invoice' && !['Paid', 'Cancelled'].includes(r.status),
          title: 'Cancel this invoice?',
          intro: 'A sent invoice has its ledger posting reversed. An invoice with payments allocated to it cannot be cancelled.',
          fields: [{ name: 'confirm', label: 'Confirm', kind: 'select', required: true, options: ['Yes, cancel this invoice'] }],
          submit: 'Cancel invoice',
          run: async r => { if (r.kind === 'invoice') { await invoiceAction(r, { action: 'cancel' }); await load(); } return 'Invoice cancelled'; },
        },
        {
          label: 'Allocate to invoice', tone: 'primary',
          show: r => canAct && r.kind === 'receipt' && Number(r.amount) - Number(r.allocatedAmount) > 0.005,
          title: 'Allocate this receipt to an invoice',
          fields: r => {
            if (r.kind !== 'receipt') return [];
            const open = invoices.filter(i => i.customerId === r.customerId && receivable(i));
            const left = r2(Number(r.amount) - Number(r.allocatedAmount));
            return [
              { name: 'invoice', label: 'Invoice', kind: 'select', required: true, wide: true, options: open.map(i => `${i.invoiceNo} · outstanding ${money(balance(i))}`), hint: open.length ? undefined : 'This customer has no sent invoices with a balance.' },
              { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true, value: String(left), hint: `Not yet allocated: ${money(left)}` },
            ];
          },
          submit: 'Allocate',
          run: async (r, v) => {
            const inv = invoices.find(i => v.invoice?.startsWith(i.invoiceNo + ' ·'));
            if (!inv) throw new Error('Select the invoice to allocate to.');
            const amount = Number(v.amount);
            if (!(amount > 0)) throw new Error('Enter a positive amount.');
            const res = await apiJson<{ invoiceStatus: string }>('/api/ar/receipts/allocate', {
              method: 'POST', body: JSON.stringify({ allocationId: randomId(), receiptId: r.id, invoiceId: inv.id, amount }),
            });
            await load();
            return `Allocated. The invoice is now ${res?.invoiceStatus || 'updated'}.`;
          },
        },
        {
          label: 'Record receipt', tone: 'primary',
          show: r => canAct && r.kind === 'customer',
          title: 'Record a receipt from this customer',
          fields: () => receiptFields(false),
          submit: 'Record receipt',
          run: async (r, v) => saveReceipt(r.id, v),
        },
      ],
      toolActions: [
        {
          label: 'Record receipt', icon: 'wallet', show: canAct,
          title: 'Record a customer receipt',
          fields: () => receiptFields(true),
          submit: 'Record receipt',
          run: async v => saveReceipt(findCustomer(v.customer)?.id || '', v),
        },
        {
          label: 'New customer', icon: 'users', show: canAct,
          title: 'New customer',
          fields: customerFields,
          submit: 'Save customer',
          run: async v => {
            if (!v.name?.trim()) throw new Error('Customer name is required');
            if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) throw new Error('Enter a valid email address, or leave it empty.');
            if (customers.some(c => c.name.trim().toLowerCase() === v.name.trim().toLowerCase())) throw new Error('A customer with this name already exists.');
            await apiJson('/api/ar/customers', {
              method: 'POST',
              body: JSON.stringify({ name: v.name.trim(), email: (v.email || '').trim(), phone: v.phone || '', trn: v.trn || '', creditLimit: Number(v.creditLimit) || 0, paymentTerms: v.paymentTerms || 'Net 30' }),
            });
            await load();
            return 'Customer created';
          },
        },
      ],
      more: r => {
        if (r.kind === 'invoice') return [
          ['Customer', names.get(r.customerId) || '—'],
          ['Invoice no.', isDraftNo(r.invoiceNo) ? 'Given when sent' : r.invoiceNo],
          ['Invoice date', r.date || '—'],
          ['Due date', r.dueDate || '—'],
          ['Lines', (r.lines || []).map(l => `${l.description} · ${l.quantity} × ${money(l.unitPrice)} · VAT ${l.vatRate}%${l.emirate ? ' · ' + l.emirate : ''}`).join('; ') || '—'],
          ['Subtotal', money(r.subtotal)],
          ['VAT', money(r.vatAmount)],
          ['Total', money(r.totalAmount)],
          ['Received', money(received(r))],
          ['Credited', money(creditedOn(r))],
          ['Outstanding', money(balance(r))],
          ['Credit notes', credits.filter(n => n.invoiceId === r.id).map(n => `${n.creditNo} · ${money(n.amount)} · ${n.status}`).join('; ') || '—'],
          ['E-invoice', eInvoices.find(e => e.sourceId === r.id)?.status || 'Not prepared'],
          ['Status', r.status],
        ];
        if (r.kind === 'receipt') return [
          ['Customer', names.get(r.customerId) || '—'],
          ['Receipt no.', r.receiptNo],
          ['Date', r.date || '—'],
          ['Amount', money(r.amount)],
          ['Allocated', money(r.allocatedAmount)],
          ['Method', r.paymentMethod || '—'],
          ['Bank account', banks.find(b => b.id === r.bankAccountId)?.name || (r.bankAccountId || 'Default cash account')],
          ['Reference', r.reference || '—'],
        ];
        if (r.kind === 'customer') return [
          ['Code', r.code],
          ['Email', r.email || '—'],
          ['Phone', r.phone || '—'],
          ['TRN', r.trn || '—'],
          ['Credit limit', money(r.creditLimit)],
          ['Payment terms', r.paymentTerms || '—'],
          ['Owes us', money(owing(r))],
          ['Status', r.status || 'Active'],
        ];
        return [
          ['Customer', names.get(r.customerId) || '—'],
          ['Credit note no.', r.creditNo],
          ['Invoice', invoiceNo.get(r.invoiceId) || '—'],
          ['Date', r.date || '—'],
          ['Amount', money(r.amount)],
          ['Reason', r.reason || '—'],
          ['Raised by', r.createdBy || '—'],
          ['E-invoice', eInvoices.find(e => e.sourceId === r.id)?.status || 'Not prepared'],
          ['Status', r.status],
        ];
      },
      form: {
        title: 'New customer invoice',
        sections: [
          {
            legend: 'Invoice',
            fields: [
              { name: 'customer', label: 'Customer', kind: 'select', required: true, wide: true, options: customers.filter(c => c.status !== 'Inactive').map(customerLabel), hint: customers.length ? 'Not listed? Use New customer first.' : 'Add a customer first with New customer.' },
              { name: 'date', label: 'Invoice date', kind: 'date', required: true, value: today() },
              { name: 'dueDate', label: 'Due date', kind: 'date', required: true, value: plusDays(30) },
            ],
          },
          {
            legend: 'Lines',
            fields: [{
              name: 'lines', label: 'Invoice lines', kind: 'custom', wide: true, required: true,
              render: (value, set, id) => <SalesInvoiceLines id={id} value={value} set={set} />,
            }],
          },
        ],
        submit: 'Save invoice draft',
        onSubmit: async values => {
          const customer = findCustomer(values.customer);
          const lines = readSalesLines(values.lines);
          const problem = salesLinesProblem(lines);
          if (!customer || problem) throw new Error(problem || 'Select a customer.');
          await apiJson('/api/ar/invoices', {
            method: 'POST',
            body: JSON.stringify({ customerId: customer.id, date: values.date, dueDate: values.dueDate, lines: lines.map(l => ({ ...l, description: l.description.trim() })) }),
          });
          await load();
          return 'Invoice saved as a draft. Send it when it is checked.';
        },
      },
    };
  }, [aging, banks, canAct, canPostCredit, credits, currentUser?.username, customers, dunning, eInvoices, invoices, load]);

  return (
    <ProtoV2 label="Finance receivables">
      <PageV2 config={config} rows={rows} error={error || undefined} />
    </ProtoV2>
  );
}
