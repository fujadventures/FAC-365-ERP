'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import type { BudgetHistoryEntry, FinanceBudget } from '@/types';
import BillLines, { billLinesProblem, readBillLines } from './BillLines';

/*
 * Finance · Payables — the approved design (03-Finance--payables.html),
 * running the old Payables workflow (PayablesCenter.tsx, still at ?legacy).
 *
 * Bills: new supplier bill with lines, tax classification and expense account,
 * optionally linked to a received purchase so its budget is charged; Submit;
 * Approve (posts the ledger journal); Cancel (reverses a posted bill).
 * Payments: record a supplier payment, a second Finance manager approves it,
 * then it is allocated to the supplier's bills. Payments sit in their own tab
 * of the same list. Every rule stays on the server; the page only calls it.
 */

interface Supplier { id: string; code: string; name: string; status: string }
interface BillLineRow { description: string; quantity: number; unitPrice: number; vatRate: number; taxCode?: string }
interface Invoice {
  id: string; invoiceNo: string; supplierInvoiceNo?: string; supplierId: string; reference?: string;
  date: string; dueDate: string; subtotal: number; vatAmount: number; totalAmount: number;
  paidAmount: number; status: string; notes?: string; comments?: string; lines?: BillLineRow[];
}
interface Payment {
  id: string; paymentNo: string; supplierId: string; date: string; amount: number; allocatedAmount: number;
  paymentMethod: string; reference?: string; bankAccountId?: string; status: string; approvedBy?: string; approvedAt?: string;
}
interface BankAccount { id: string; name: string; glAccountId: string; isActive: number }
interface Account { id: string; code: string; name: string; type: string; isActive: number }
interface Commitment { id: string; itemName: string; department: string; amount: number }

type Bill = { kind: 'bill' } & Invoice;
type Pay = { kind: 'payment' } & Payment;
type Row = Bill | Pay;

const BILL_STAGE: Record<string, string> = {
  Draft: 'To check', Submitted: 'To approve', Approved: 'Ready to pay', Overdue: 'Ready to pay',
  Partial: 'Part paid', Paid: 'Paid', Cancelled: 'Cancelled',
};
const TONE: Record<string, Tone> = {
  'To check': 'nu', 'To approve': 'at', 'Ready to pay': 'in', 'Part paid': 'in', Paid: 'ok', Cancelled: 'nu',
  'Payment to approve': 'at', 'Payment to allocate': 'in', 'Payment allocated': 'ok',
};
const stageOf = (r: Row) => {
  if (r.kind === 'bill') return BILL_STAGE[r.status] ?? 'To check';
  if (!r.approvedBy) return 'Payment to approve';
  return Number(r.amount) - Number(r.allocatedAmount) > 0.005 ? 'Payment to allocate' : 'Payment allocated';
};
const money = (n: number) => 'AED ' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (v?: string) => (v ? Date.parse(v.slice(0, 10)) || 0 : 0);
const today = () => new Date().toISOString().slice(0, 10);
const plusDays = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const balance = (i: Invoice) => Math.round(((Number(i.totalAmount) || 0) - (Number(i.paidAmount) || 0)) * 100) / 100;
const payable = (i: Invoice) => ['Approved', 'Partial', 'Overdue'].includes(i.status) && balance(i) > 0;
const isDraftNo = (no: string) => no.startsWith('DRAFT-');
const METHODS = ['Bank Transfer', 'Cash', 'Cheque'];

export default function FinancePayablesV2({ onBudgetPosted }: {
  onBudgetPosted?: (budget: FinanceBudget, commitment: BudgetHistoryEntry) => void;
} = {}) {
  const { currentUser } = useERP();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [banks, setBanks] = useState<BankAccount[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [commitments, setCommitments] = useState<Commitment[]>([]);
  const [error, setError] = useState('');
  const canAct = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance';
  const canApprovePayments = ['Super Admin', 'admin'].includes(String(currentUser?.role)) ||
    (currentUser?.role === 'Manager' && currentUser?.dept === 'Finance');

  const load = useCallback(async () => {
    try {
      const [bills, pays, list, bankList, chart, choices] = await Promise.all([
        apiJson<Invoice[]>('/api/ap/invoices'),
        apiJson<Payment[]>('/api/ap/payments').catch(() => []),
        apiJson<Supplier[]>('/api/ap/suppliers').catch(() => []),
        apiJson<BankAccount[]>('/api/bank/accounts').catch(() => []),
        apiJson<Account[]>('/api/accounting?table=chart_of_accounts').catch(() => []),
        apiJson<Commitment[]>('/api/finance/purchase-requests').catch(() => []),
      ]);
      setInvoices(Array.isArray(bills) ? bills : []);
      setPayments(Array.isArray(pays) ? pays : []);
      setSuppliers(Array.isArray(list) ? list : []);
      setBanks((Array.isArray(bankList) ? bankList : []).filter(b => b.glAccountId && Number(b.isActive) === 1));
      setAccounts((Array.isArray(chart) ? chart : []).filter(a => a.type === 'Expense' && Number(a.isActive) !== 0));
      setCommitments(Array.isArray(choices) ? choices : []);
      setError('');
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const rows = useMemo<Row[]>(() => [
    ...invoices.map(i => ({ kind: 'bill' as const, ...i })),
    ...payments.map(p => ({ kind: 'payment' as const, ...p })),
  ], [invoices, payments]);

  const config = useMemo<PageConfig<Row>>(() => {
    const names = new Map(suppliers.map(s => [s.id, s.name]));
    const supplierLabel = (s: Supplier) => `${s.name} (${s.code})`;
    const commitmentLabel = (c: Commitment) => `${c.id} · ${c.itemName} · ${c.department} · ${money(c.amount)}`;

    const billAction = async (inv: Invoice, action: 'submit' | 'approve' | 'cancel') => {
      const result = await apiJson<{ budget?: FinanceBudget; commitment?: BudgetHistoryEntry }>(
        `/api/ap/invoices/${inv.id}`, { method: 'POST', body: JSON.stringify({ action }) });
      if (result?.budget && result.commitment) onBudgetPosted?.(result.budget, result.commitment);
    };

    const addComment = async (inv: Invoice, text: string) => {
      const list = (() => { try { const l = JSON.parse(inv.comments || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } })();
      await apiJson(`/api/ap/invoices/${inv.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          comments: JSON.stringify([...list, {
            userName: currentUser?.name || currentUser?.username || 'System',
            date: new Date().toISOString().slice(0, 16).replace('T', ' '),
            text,
          }]),
        }),
      });
    };

    const paymentFields = (inv: Invoice): FormField[] => [
      { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true, value: String(balance(inv)), hint: `Outstanding on this bill: ${money(balance(inv))}` },
      { name: 'paymentMethod', label: 'Method', kind: 'select', options: METHODS, required: true, value: 'Bank Transfer' },
      { name: 'bank', label: 'Bank account', kind: 'select', options: banks.map(b => b.name), hint: 'Needed unless the method is Cash. Cash uses the default cash account.' },
      { name: 'date', label: 'Payment date', kind: 'date', required: true, value: today() },
      { name: 'reference', label: 'Reference', kind: 'text', wide: true },
    ];

    return {
      title: 'Payables',
      purpose: 'Finance · supplier bills, their approval and posting, and the payments made against them',
      crumb: 'Payables',
      home: { label: 'Finance', href: '/finance' },
      icon: 'bank',
      idOf: r => r.id,
      refOf: r => r.kind === 'bill' ? (isDraftNo(r.invoiceNo) ? 'Draft bill' : r.invoiceNo) : r.paymentNo,
      detailTitle: r => r.kind === 'bill'
        ? `${names.get(r.supplierId) || 'Supplier'} · ${isDraftNo(r.invoiceNo) ? 'Draft bill' : r.invoiceNo}`
        : `${names.get(r.supplierId) || 'Supplier'} · ${r.paymentNo}`,
      statusOf: stageOf,
      stageOf,
      statusTone: TONE,
      searchText: r => (r.kind === 'bill'
        ? [r.invoiceNo, r.supplierInvoiceNo, r.reference, names.get(r.supplierId), r.status]
        : [r.paymentNo, r.reference, r.paymentMethod, names.get(r.supplierId), stageOf(r)]).join(' '),
      emptyText: 'No supplier bills yet',
      listTitle: 'Supplier bills and payments',
      listSub: 'Click a bill or payment to open it',
      createLabel: 'New supplier bill',
      onCreate: () => {},
      columns: [
        { key: 'supplier', label: 'Supplier', value: r => names.get(r.supplierId) || '—' },
        { key: 'ref', label: 'Bill / payment', kind: 'ref', value: r => r.kind === 'bill' ? (isDraftNo(r.invoiceNo) ? 'Draft' : r.invoiceNo) : r.paymentNo },
        { key: 'supref', label: 'Supplier inv. / method', value: r => r.kind === 'bill' ? (r.supplierInvoiceNo || '—') : r.paymentMethod },
        { key: 'date', label: 'Date', kind: 'date', value: r => r.date || '—' },
        { key: 'due', label: 'Due', kind: 'date', value: r => r.kind === 'bill' ? (r.dueDate || '—') : '—' },
        { key: 'amount', label: 'Amount', kind: 'money', value: r => money(r.kind === 'bill' ? r.totalAmount : r.amount) },
        { key: 'paid', label: 'Paid / allocated', kind: 'money', value: r => money(r.kind === 'bill' ? r.paidAmount : r.allocatedAmount) },
        {
          key: 'waiting', label: 'Waiting',
          value: r => {
            if (r.kind !== 'bill' || !payable(r)) return '—';
            const due = day(r.dueDate);
            if (!due) return '—';
            const d = Math.round((Date.now() - due) / 864e5);
            return d > 0 ? `Overdue ${d} d` : `${-d} d to due`;
          },
        },
        { key: 'status', label: 'Status', kind: 'status', value: stageOf, tone: r => TONE[stageOf(r)] ?? 'nu' },
      ],
      kpis: list => {
        const bills = list.filter((r): r is Bill => r.kind === 'bill');
        const open = bills.filter(payable);
        const week = open.filter(i => { const d = day(i.dueDate); return d && d >= Date.now() - 864e5 && d - Date.now() <= 7 * 864e5; });
        const overdue = open.filter(i => { const d = day(i.dueDate); return d && d < Date.now() - 864e5; });
        const toApprove = bills.filter(i => i.status === 'Submitted');
        const payToApprove = list.filter(r => r.kind === 'payment' && !r.approvedBy);
        return [
          { label: 'We owe', value: money(open.reduce((s, i) => s + balance(i), 0)), note: `${open.length} approved bills unpaid`, tone: 'nu', icon: 'bank', tab: 'Ready to pay' },
          { label: 'Due this week', value: money(week.reduce((s, i) => s + balance(i), 0)), note: `${week.length} bills`, tone: 'at', icon: 'clock' },
          { label: 'Overdue', value: String(overdue.length), note: 'Past the due date', tone: overdue.length ? 'cr' : 'ok', icon: 'alert' },
          { label: 'Bills to approve', value: String(toApprove.length), note: 'Approving posts the ledger', tone: toApprove.length ? 'at' : 'ok', icon: 'checks', tab: 'To approve' },
          { label: 'Payments to approve', value: String(payToApprove.length), note: 'Needs a second Finance manager', tone: payToApprove.length ? 'at' : 'ok', icon: 'lock', tab: 'Payments' },
        ];
      },
      tabs: [
        ...['To check', 'To approve', 'Ready to pay', 'Part paid', 'Paid', 'Cancelled'].map(label => ({ label, match: (r: Row) => r.kind === 'bill' && stageOf(r) === label })),
        { label: 'Payments', match: (r: Row) => r.kind === 'payment' },
      ],
      chips: ['Supplier'],
      dateOf: (r: Row) => r.date,
      onRefresh: () => load(),
      note: 'Approving a bill posts it to the ledger, and a bill linked to a purchase is charged to that budget. A payment needs a second Finance manager to approve it, and then it is allocated to the bill.',
      panels: list => {
        const buckets = [
          { label: 'Not due yet', value: 0, tone: 'ok' as Tone },
          { label: '1–30 days', value: 0, tone: 'ok' as Tone },
          { label: '31–60 days', value: 0, tone: 'cr' as Tone },
          { label: 'Over 60 days', value: 0, tone: 'cr' as Tone },
        ];
        for (const r of list) {
          if (r.kind !== 'bill' || !payable(r)) continue;
          const due = day(r.dueDate);
          if (!due) continue;
          const late = Math.round((Date.now() - due) / 864e5);
          const amount = Math.round(balance(r) / 1000);
          if (late <= 0) buckets[0].value += amount;
          else if (late <= 30) buckets[1].value += amount;
          else if (late <= 60) buckets[2].value += amount;
          else buckets[3].value += amount;
        }
        return <BarsPanel title="What we owe · aging" sub="AED thousands, approved bills not yet paid" icon="chart" items={buckets} />;
      },
      flow: ['To check', 'To approve', 'Ready to pay', 'Paid'],
      rowNotes: r => {
        if (r.kind === 'payment' && !r.approvedBy) return [{ text: 'A second Finance manager must approve this payment before it can be allocated to a bill. The person who recorded it cannot approve it.', tone: 'at' as Tone }];
        if (r.kind === 'bill' && r.reference) return [{ text: `Linked to ${r.reference}. Approving charges its reserved budget.`, tone: 'in' as Tone }];
        return [];
      },
      actions: [
        {
          label: 'Submit for approval', tone: 'primary',
          show: r => canAct && r.kind === 'bill' && r.status === 'Draft',
          run: async r => { if (r.kind === 'bill') { await billAction(r, 'submit'); await load(); } return 'Bill submitted for approval'; },
        },
        {
          label: 'Approve and post', tone: 'primary',
          show: r => canAct && r.kind === 'bill' && r.status === 'Submitted',
          title: 'Approve this bill?',
          intro: 'Approving posts the bill to the ledger. A bill linked to a purchase is charged to its reserved budget.',
          fields: [{ name: 'note', label: 'Note (optional)', kind: 'textarea' }],
          submit: 'Approve and post',
          run: async (r, v) => {
            if (r.kind !== 'bill') return;
            await billAction(r, 'approve');
            if (v.note?.trim()) await addComment(r, `Approved: ${v.note.trim()}`).catch(() => undefined);
            await load();
            return 'Bill approved and posted';
          },
        },
        {
          label: 'Record payment', tone: 'primary',
          show: r => canAct && r.kind === 'bill' && payable(r),
          title: 'Record a payment to this supplier',
          intro: 'A second Finance manager approves the payment, and then it is allocated to this bill.',
          fields: r => r.kind === 'bill' ? paymentFields(r) : [],
          submit: 'Record payment',
          run: async (r, v) => {
            if (r.kind !== 'bill') return;
            const amount = Number(v.amount);
            if (!(amount > 0)) throw new Error('Enter a positive amount.');
            const bank = banks.find(b => b.name === v.bank);
            if (v.paymentMethod !== 'Cash' && !bank) throw new Error('Select the bank account used for the payment.');
            await apiJson('/api/ap/payments', {
              method: 'POST',
              body: JSON.stringify({
                supplierId: r.supplierId, date: v.date, amount, paymentMethod: v.paymentMethod,
                reference: v.reference || '', bankAccountId: v.paymentMethod === 'Cash' ? (bank?.id || '') : bank!.id,
              }),
            });
            await load();
            return 'Payment recorded. A second Finance manager approves it before it is allocated.';
          },
        },
        {
          label: 'Cancel bill', tone: 'danger',
          show: r => canAct && r.kind === 'bill' && !['Paid', 'Partial', 'Cancelled'].includes(r.status),
          title: 'Cancel this bill?',
          intro: 'A bill that was already approved has its ledger posting reversed.',
          fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }],
          submit: 'Cancel bill',
          run: async (r, v) => {
            if (r.kind !== 'bill') return;
            await billAction(r, 'cancel');
            await addComment(r, `Cancelled: ${v.reason}`).catch(() => undefined);
            await load();
            return 'Bill cancelled';
          },
        },
        {
          label: 'Approve payment', tone: 'primary',
          show: r => canApprovePayments && r.kind === 'payment' && !r.approvedBy,
          title: 'Approve this payment?',
          intro: 'The person who recorded a payment cannot approve it.',
          fields: [],
          submit: 'Approve payment',
          run: async r => {
            await apiJson(`/api/ap/payments/${r.id}/approve`, { method: 'POST', body: '{}' });
            await load();
            return 'Payment approved. It can now be allocated to a bill.';
          },
        },
        {
          label: 'Allocate to bill', tone: 'primary',
          show: r => canAct && r.kind === 'payment' && !!r.approvedBy && Number(r.amount) - Number(r.allocatedAmount) > 0.005,
          title: 'Allocate this payment to a bill',
          intro: 'The manager who approved the payment cannot allocate it.',
          fields: r => {
            if (r.kind !== 'payment') return [];
            const open = invoices.filter(i => i.supplierId === r.supplierId && payable(i));
            const left = Math.round((Number(r.amount) - Number(r.allocatedAmount)) * 100) / 100;
            return [
              { name: 'invoice', label: 'Bill', kind: 'select', required: true, wide: true, options: open.map(i => `${i.invoiceNo} · outstanding ${money(balance(i))}`), hint: open.length ? undefined : 'This supplier has no approved bills with a balance.' },
              { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true, value: String(left), hint: `Not yet allocated: ${money(left)}` },
            ];
          },
          submit: 'Allocate',
          run: async (r, v) => {
            const inv = invoices.find(i => v.invoice?.startsWith(i.invoiceNo + ' ·'));
            if (!inv) throw new Error('Select the bill to allocate to.');
            const allocationId = Array.from(crypto.getRandomValues(new Uint8Array(18)), b => b.toString(16).padStart(2, '0')).join('');
            const res = await apiJson<{ invoiceStatus: string }>('/api/ap/payments/allocate', {
              method: 'POST', body: JSON.stringify({ allocationId, paymentId: r.id, invoiceId: inv.id, amount: Number(v.amount) }),
            });
            await load();
            return `Allocated. The bill is now ${res?.invoiceStatus || 'updated'}.`;
          },
        },
      ],
      comments: r => {
        if (r.kind !== 'bill') return [];
        try {
          const list = JSON.parse(r.comments || '[]') as { userName: string; date: string; text: string }[];
          return Array.isArray(list) ? list.map(c => ({ who: c.userName, when: c.date, text: c.text })) : [];
        } catch { return []; }
      },
      onComment: (r, text) => {
        if (r.kind !== 'bill') { setError('Comments are kept on bills, not payments.'); return; }
        void addComment(r, text).then(load).catch(e => setError((e as Error).message));
      },
      extraButtons: [
        { label: 'Prepare payment run', icon: 'bank', disabledReason: 'Pay each bill with Record payment for now. Paying many suppliers in one run is not built yet.' },
      ],
      more: r => r.kind === 'bill' ? [
        ['Supplier', names.get(r.supplierId) || '—'],
        ['Bill no.', isDraftNo(r.invoiceNo) ? 'Given on approval' : r.invoiceNo],
        ['Supplier invoice no.', r.supplierInvoiceNo || '—'],
        ['Linked purchase', r.reference || '—'],
        ['Bill date', r.date || '—'],
        ['Due date', r.dueDate || '—'],
        ['Lines', (r.lines || []).map(l => `${l.description} · ${l.quantity} × ${money(l.unitPrice)} · VAT ${l.vatRate}%`).join('; ') || '—'],
        ['Subtotal', money(r.subtotal)],
        ['VAT', money(r.vatAmount)],
        ['Total', money(r.totalAmount)],
        ['Paid', money(r.paidAmount)],
        ['Outstanding', money(balance(r))],
        ['Status', r.status],
      ] : [
        ['Supplier', names.get(r.supplierId) || '—'],
        ['Payment no.', r.paymentNo],
        ['Date', r.date || '—'],
        ['Amount', money(r.amount)],
        ['Allocated', money(r.allocatedAmount)],
        ['Method', r.paymentMethod || '—'],
        ['Bank account', banks.find(b => b.id === r.bankAccountId)?.name || (r.bankAccountId || 'Default cash account')],
        ['Reference', r.reference || '—'],
        ['Approved by', r.approvedBy ? `${r.approvedBy}${r.approvedAt ? ' · ' + r.approvedAt.slice(0, 16).replace('T', ' ') : ''}` : 'Awaiting approval'],
      ],
      form: {
        title: 'New supplier bill',
        sections: [
          {
            legend: 'Bill',
            fields: [
              { name: 'supplier', label: 'Supplier', kind: 'select', required: true, options: suppliers.filter(s => s.status !== 'Inactive').map(supplierLabel), hint: 'Not listed? Add it in Suppliers first.' },
              { name: 'supplierInvoiceNo', label: 'Supplier invoice no.', kind: 'text' },
              { name: 'date', label: 'Bill date', kind: 'date', required: true, value: today() },
              { name: 'dueDate', label: 'Due date', kind: 'date', required: true, value: plusDays(30) },
              {
                name: 'purchase', label: 'Linked purchase (optional)', kind: 'select', wide: true,
                options: commitments.map(commitmentLabel),
                hint: commitments.length ? 'Approving a linked bill records the expense against its reserved budget.' : 'No received purchases with open commitments.',
              },
            ],
          },
          {
            legend: 'Lines',
            fields: [{
              name: 'lines', label: 'Bill lines', kind: 'custom', wide: true, required: true,
              render: (value, set, id) => <BillLines id={id} value={value} set={set} accounts={accounts} />,
            }],
          },
        ],
        submit: 'Save bill draft',
        onSubmit: async values => {
          const supplier = suppliers.find(s => supplierLabel(s) === values.supplier);
          if (!supplier) throw new Error('Select a supplier.');
          const lines = readBillLines(values.lines);
          const problem = billLinesProblem(lines);
          if (problem) throw new Error(problem);
          const purchase = commitments.find(c => commitmentLabel(c) === values.purchase);
          await apiJson('/api/ap/invoices', {
            method: 'POST',
            body: JSON.stringify({
              supplierId: supplier.id, date: values.date, dueDate: values.dueDate,
              purchaseRequestId: purchase?.id || '', reference: '', supplierInvoiceNo: values.supplierInvoiceNo || '',
              lines: lines.map(l => ({ ...l, description: l.description.trim() })),
            }),
          });
          await load();
          return 'Bill saved as a draft. Submit it for approval once it is checked.';
        },
      },
    };
  }, [accounts, banks, canAct, canApprovePayments, commitments, currentUser, invoices, load, onBudgetPosted, suppliers]);

  return (
    <ProtoV2 label="Finance payables">
      <PageV2 config={config} rows={rows} error={error || undefined} />
    </ProtoV2>
  );
}
