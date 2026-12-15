'use client';

import { useEffect, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import { useFinanceWorkflow } from '@/lib/use-finance-workflow';
import { nextFacRequestNo } from '@/lib/request-number';
import { SUPPLIERS, ORG_DEPARTMENTS_FINANCE as STATIC_DEPARTMENTS } from '@/data/finance';
import { useAdminDeptNames } from '@/hooks/useAdminDepts';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel, readLines, type LineItem } from '@/components/proto-v2/PageV2';
import Icon from '@/components/proto-v2/icons';
import type { FormField, PageConfig, RowAction, Tone } from '@/components/proto-v2/types';

/*
 * Finance · Procurement & LPO — the approved design (03-Finance--procurement.html)
 * running the ERP's own purchase requisition workflow, step for step the same
 * as the earlier Procurement screen (still at ?legacy):
 *
 *   Requisition (draft) → quotations (3, or a single-source reason) →
 *   Manager picks the supplier and approves → Finance generates the LPO →
 *   goods received → invoice → Finance verifies → payment recorded.
 *
 * Records are the same server records (/api/finance/workflow?kind=procurement).
 */

interface Quotation {
  id: string;
  vendor: string;
  price: number;
  deliveryDays: number;
  warranty: string;
  attachmentName: string;
  attachmentData: string;
  selected: boolean;
}

interface PR {
  id: string;
  dept: string;
  requester: string;
  requesterName: string;
  date: string;
  items: LineItem[];
  totalEstimated: number;
  requiredDate: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  justification: string;
  status: string;
  quotations: Quotation[];
  singleSourceJustification: string;
  singleSourceApproved: boolean;
  mgrApproval: string;
  mgrApprovedBy: string;
  mgrComment: string;
  selectedVendor: string;
  finApproval: string;
  finApprovedBy: string;
  finComment: string;
  lpoNumber: string;
  lpoDate: string;
  lpoTotal: number;
  lpoAttachment?: string;
  lpoAttachmentName?: string;
  lpoUploadedBy?: string;
  lpoUploadedDate?: string;
  lpoSentTo?: string;
  lpoSentAt?: string;
  deliveryNote: string;
  grnRef: string;
  goodsStatus: string;
  invoiceNumber: string;
  invoiceDate: string;
  invoiceAmount: number;
  invoiceVat: number;
  invoiceFile: string;
  invoiceVerified: boolean;
  paymentVoucher: string;
  paymentDate: string;
  paymentMethod: string;
  paymentRef: string;
  bankAccountId?: string;
  paidAmount: number;
  closedDate: string;
  attachments: { name: string; size?: number; type?: string; data?: string }[];
  history?: { action: string; userName: string; date: string; details?: string }[];
  comments?: { userName: string; date: string; text: string }[];
}

/* The design's stage names, from the status the record really has. */
const STAGE: Record<string, string> = {
  Draft: 'Draft',
  'Quotations Pending': 'Quotations',
  'Manager Approval': 'Manager approval',
  'Finance Review': 'Finance review',
  'LPO Generated': 'Sent to supplier',
  'Goods Received': 'Received (GRN)',
  'Invoice Submitted': 'Invoiced',
  'Invoice Verified': 'Invoiced',
  Paid: 'Paid',
  Closed: 'Paid',
  Completed: 'Paid',
  Rejected: 'Rejected',
};
const stageOf = (r: PR) => STAGE[r.status] ?? r.status;

const STAGE_TONE: Record<string, Tone> = {
  Draft: 'nu', Quotations: 'nu', 'Manager approval': 'at', 'Finance review': 'at',
  'Sent to supplier': 'in', 'Received (GRN)': 'in', Invoiced: 'ok', Paid: 'ok', Rejected: 'cr',
};

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Date().toISOString().slice(0, 10);
const money = (n: number) => 'AED ' + Math.round(n || 0).toLocaleString('en-US');
const fc = (n: number) => (Number.isFinite(n) ? 'AED ' + n.toLocaleString('en-AE') : '—');
const day = (v?: string) => (v ? Date.parse(v.replace(' ', 'T')) || 0 : 0);
const days = (from?: string, to?: string) => {
  const a = day(from), b = day(to);
  return a && b && b > a ? Math.round((b - a) / 864e5) : null;
};
const files = (v: string | undefined) => {
  try { return JSON.parse(v || '[]') as { name: string; size?: number; type?: string; data?: string }[]; } catch { return []; }
};
const need = (v: string | undefined, msg: string) => {
  if (!String(v ?? '').trim()) throw new Error(msg);
  return String(v).trim();
};
const itemsTotal = (items: LineItem[]) => items.reduce((s, i) => s + (Number(i.qty) || 0) * (Number(i.unitPrice) || 0), 0);
const quoteLabel = (q: Quotation) => `${q.vendor} · ${fc(q.price)}${q.deliveryDays ? ` · ${q.deliveryDays} days` : ''}`;

/** PR estimate ↔ LPO ↔ invoice, as the earlier Invoices screen showed it. */
const match = (r: PR) => {
  const lpo = Number(r.lpoTotal || 0);
  const inv = Number(r.invoiceAmount || 0) + Number(r.invoiceVat || 0);
  if (!lpo || !inv) return '—';
  const diff = inv - lpo;
  if (Math.abs(diff) < 0.01) return 'Matched';
  return diff > 0 ? `Invoice +${money(diff)}` : `Invoice ${money(diff)}`;
};

const reasonField = (label: string): FormField => ({ name: 'reason', label, kind: 'textarea', required: true, wide: true });

interface BankAccount { id: string; name: string; glAccountId: string; isActive: number }

export function useProcurementWorkflow() {
  const { currentUser } = useERP();
  const departments = useAdminDeptNames(STATIC_DEPARTMENTS);
  const { rows, setRows, error, refresh } = useFinanceWorkflow<PR>('procurement', 'procurement_v1');

  /* The same roles the earlier screen used. */
  const isFinance = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance';
  const isManager = currentUser?.role === 'Super Admin' || currentUser?.role === 'Manager';
  const me = currentUser?.username || '';
  const myName = currentUser?.name || '';
  const isRequester = (r: PR) => r.requester === me;

  const [banks, setBanks] = useState<BankAccount[]>([]);
  useEffect(() => {
    if (isFinance) apiJson<BankAccount[]>('/api/bank/accounts').then(setBanks).catch(() => {});
  }, [isFinance]);
  const payBanks = banks.filter(b => b.glAccountId && Number(b.isActive) === 1);

  const update = (r: PR, patch: Partial<PR>, action: string, details = '') =>
    setRows(list => list.map(x => x.id === r.id
      ? { ...x, ...patch, history: [{ action, userName: myName || me || 'System', date: now(), details }, ...(x.history || [])] }
      : x));

  /* ── The requisition form: new, or edit a draft ── */
  const saveRequisition = (values: Record<string, string>, row: PR | undefined) => {
    if (!currentUser) throw new Error('Sign in again to send a requisition.');
    const items = readLines(values.items).map(i => ({ ...i, name: String(i.name || '').trim(), qty: Number(i.qty) || 0, unitPrice: Number(i.unitPrice) || 0 }));
    if (!values.dept) throw new Error('Choose the department.');
    if (!values.requiredDate) throw new Error('Choose the required date.');
    if (!(values.justification || '').trim()) throw new Error('Write the business justification.');
    if (!items.length || items.some(i => !i.name || i.qty <= 0 || i.unitPrice < 0)) throw new Error('Every item needs a name, a quantity and a unit price.');
    const base = {
      dept: values.dept,
      items,
      totalEstimated: itemsTotal(items),
      requiredDate: values.requiredDate,
      priority: (values.priority || 'Medium') as PR['priority'],
      justification: values.justification.trim(),
      attachments: files(values.attachments),
    };
    if (row) {
      update(row, base, 'Requisition edited');
      return 'Requisition updated';
    }
    const pr: PR = {
      ...base,
      id: nextFacRequestNo(rows),
      requester: currentUser.username,
      requesterName: currentUser.name,
      date: now(),
      status: 'Draft',
      quotations: [], singleSourceJustification: '', singleSourceApproved: false,
      mgrApproval: 'Pending', mgrApprovedBy: '', mgrComment: '', selectedVendor: '',
      finApproval: 'Pending', finApprovedBy: '', finComment: '',
      lpoNumber: '', lpoDate: '', lpoTotal: 0, deliveryNote: '', grnRef: '', goodsStatus: '',
      invoiceNumber: '', invoiceDate: '', invoiceAmount: 0, invoiceVat: 0, invoiceFile: '', invoiceVerified: false,
      paymentVoucher: '', paymentDate: '', paymentMethod: '', paymentRef: '', paidAmount: 0, closedDate: '',
      history: [{ action: 'Requisition created', userName: currentUser.name, date: now() }],
    };
    setRows(list => [pr, ...list]);
    return 'Requisition saved as a draft. Submit it for quotations when ready.';
  };

  /* Quotation dialog: three blocks, or fewer with a single-source reason. */
  const quoteFields = (r: PR): FormField[] => {
    const q = (i: number) => r.quotations?.[i];
    return [0, 1, 2].flatMap(i => [
      { name: `v${i}`, label: `Quotation ${i + 1} · vendor`, kind: 'select', options: SUPPLIERS, value: q(i)?.vendor || undefined },
      { name: `p${i}`, label: 'Price (AED)', kind: 'money', value: q(i)?.price ? String(q(i)!.price) : undefined },
      { name: `d${i}`, label: 'Delivery (days)', kind: 'number', value: q(i)?.deliveryDays ? String(q(i)!.deliveryDays) : undefined },
      { name: `w${i}`, label: 'Warranty', kind: 'text', value: q(i)?.warranty || undefined },
      { name: `f${i}`, label: `Quotation ${i + 1} PDF`, kind: 'file', wide: true, maxFiles: 1 },
    ] as FormField[]).concat([{
      name: 'single', label: 'Single source justification (if fewer than 3 quotations)', kind: 'textarea', wide: true,
      value: r.singleSourceJustification || undefined,
    }]);
  };
  const saveQuotes = (r: PR, v: Record<string, string>) => {
    const quotations: Quotation[] = [0, 1, 2].map(i => {
      const old = r.quotations?.[i];
      const file = files(v[`f${i}`])[0];
      return {
        id: old?.id || `Q-${Date.now()}-${i}`,
        vendor: v[`v${i}`] || '',
        price: Number(v[`p${i}`]) || 0,
        deliveryDays: Number(v[`d${i}`]) || 0,
        warranty: v[`w${i}`] || '',
        attachmentName: file?.name || old?.attachmentName || '',
        attachmentData: file?.data || old?.attachmentData || '',
        selected: old?.selected || false,
      };
    });
    const filled = quotations.filter(q => q.vendor).length;
    const single = (v.single || '').trim();
    if (!(filled >= 3 || (filled >= 1 && single))) throw new Error('Add 3 quotations, or at least one with a single-source justification.');
    update(r, { quotations, singleSourceJustification: single, status: 'Manager Approval', mgrApproval: 'Pending' },
      'Quotations submitted', `${filled} quotation${filled > 1 ? 's' : ''}${filled < 3 ? ' with a single-source reason' : ''}`);
    return 'Sent to the manager for approval';
  };

  /* ── Every action of the earlier screen, at the same status and for the same people ── */
  const actions: RowAction<PR>[] = [
    // Requester
    {
      label: 'Submit for quotations', tone: 'primary', show: r => isRequester(r) && r.status === 'Draft',
      run: r => { update(r, { status: 'Quotations Pending' }, 'Submitted for quotations'); return 'Submitted. Add the quotations next.'; },
    },
    {
      label: 'Add quotations', tone: 'primary', show: r => isRequester(r) && r.status === 'Quotations Pending',
      title: 'Upload quotations', submit: 'Send for manager approval',
      intro: 'Upload at least 3 supplier quotations. With fewer, explain why only one supplier is available.',
      fields: quoteFields,
      run: saveQuotes,
    },
    // Manager
    {
      label: 'Approve', tone: 'primary', show: r => isManager && r.status === 'Manager Approval' && r.mgrApproval === 'Pending',
      title: 'Approve requisition', submit: 'Approve',
      intro: 'Choose the preferred quotation. It becomes the supplier on the LPO.',
      fields: r => [{
        name: 'quote', label: 'Preferred quotation', kind: 'select', required: true, wide: true,
        options: (r.quotations || []).filter(q => q.vendor).map(quoteLabel),
        value: r.quotations?.find(q => q.selected) ? quoteLabel(r.quotations.find(q => q.selected)!) : undefined,
      }],
      run: (r, v) => {
        const pick = (r.quotations || []).find(q => q.vendor && quoteLabel(q) === v.quote);
        if (!pick) throw new Error(`Select a preferred quotation for ${r.id} before approving.`);
        update(r, {
          status: 'Finance Review', mgrApproval: 'Approved', mgrApprovedBy: myName, mgrComment: '',
          selectedVendor: pick.vendor, quotations: r.quotations.map(q => ({ ...q, selected: q.id === pick.id })),
        }, 'Manager approved', `Supplier: ${pick.vendor}`);
        return 'Approved and sent to Finance';
      },
    },
    {
      label: 'Reject', tone: 'danger', show: r => isManager && r.status === 'Manager Approval' && r.mgrApproval === 'Pending',
      title: 'Reject requisition', fields: [reasonField('Why is it being rejected?')],
      run: (r, v) => { const c = need(v.reason, 'Write the reason.'); update(r, { status: 'Rejected', mgrApproval: 'Rejected', mgrComment: c }, 'Manager rejected', c); return 'Requisition rejected'; },
    },
    // Finance review
    {
      label: 'Generate LPO', tone: 'primary', show: r => isFinance && r.status === 'Finance Review' && r.finApproval === 'Pending',
      title: 'Generate LPO', submit: 'Generate LPO',
      intro: 'Delivery terms FOB · payment terms net 30. The total adds 5% VAT to the items. The LPO number is issued when it saves.',
      fields: r => {
        const sub = itemsTotal(r.items || []);
        return [
          { name: 'supplier', label: 'Supplier', kind: 'text', value: r.selectedVendor || r.quotations?.find(q => q.selected)?.vendor || '—', hint: 'Chosen by the manager' },
          { name: 'total', label: 'Grand total', kind: 'text', value: fc(sub * 1.05), hint: `Subtotal ${fc(sub)} + VAT ${fc(sub * 0.05)}` },
        ];
      },
      run: (r, v) => {
        const total = itemsTotal(r.items || []) * 1.05;
        /* The server issues the official LPO number on save (FAC-LPO-…). */
        update(r, { status: 'LPO Generated', lpoNumber: `LPO-${Date.now()}`, lpoDate: today(), lpoTotal: total, finApproval: 'Approved', finApprovedBy: myName }, 'LPO generated', fc(total));
        return 'LPO generated. The LPO number is issued when it saves.';
      },
    },
    {
      label: 'Request revision', show: r => isFinance && r.status === 'Finance Review' && r.finApproval === 'Pending',
      title: 'Request revision', submit: 'Send back', fields: [reasonField('What is needed before Finance can proceed?')],
      run: (r, v) => {
        const c = need(v.reason, 'Write what is needed.');
        update(r, { status: 'Manager Approval', mgrApproval: 'Pending', finComment: c }, 'Sent back for revision', c);
        return 'Sent back to the manager';
      },
    },
    {
      label: 'Reject', tone: 'danger', show: r => isFinance && r.status === 'Finance Review' && r.finApproval === 'Pending',
      title: 'Reject requisition', fields: [reasonField('Why is it being rejected?')],
      run: (r, v) => { const c = need(v.reason, 'Write the reason.'); update(r, { status: 'Rejected', finApproval: 'Rejected', finComment: c }, 'Finance rejected', c); return 'Requisition rejected'; },
    },
    // Finance: goods, invoice, payment
    {
      label: 'Confirm goods received', tone: 'primary', show: r => isFinance && r.status === 'LPO Generated',
      fields: [{ name: 'grn', label: 'Delivery note / GRN reference', kind: 'text', required: true, wide: true }],
      run: (r, v) => { const dn = need(v.grn, 'Enter the delivery note or GRN reference.'); update(r, { status: 'Goods Received', deliveryNote: dn, grnRef: dn, goodsStatus: 'Received' }, 'Goods received', `GRN ${dn}`); return 'Goods received'; },
    },
    {
      label: 'Submit invoice', tone: 'primary', show: r => isFinance && r.status === 'Goods Received',
      fields: r => [
        { name: 'number', label: 'Invoice number', kind: 'text', required: true },
        { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true, value: r.lpoTotal ? String(Math.round(r.lpoTotal * 100) / 100) : undefined },
        { name: 'vat', label: 'VAT (AED)', kind: 'money' },
      ],
      run: (r, v) => {
        const no = need(v.number, 'Enter the invoice number.');
        update(r, { status: 'Invoice Submitted', invoiceNumber: no, invoiceDate: today(), invoiceAmount: Number(v.amount) || 0, invoiceVat: Number(v.vat) || 0 }, 'Invoice submitted', no);
        return 'Invoice submitted';
      },
    },
    {
      label: 'Verify & approve payment', tone: 'primary', show: r => isFinance && r.status === 'Invoice Submitted',
      run: r => { update(r, { status: 'Invoice Verified', invoiceVerified: true }, 'Invoice verified', match(r)); return 'Invoice verified, ready for payment'; },
    },
    {
      label: 'Reject invoice', tone: 'danger', show: r => isFinance && r.status === 'Invoice Submitted',
      fields: [reasonField('Why is the invoice being rejected?')],
      run: (r, v) => { const c = need(v.reason, 'Write the reason.'); update(r, { status: 'Goods Received', finComment: c }, 'Invoice rejected', c); return 'Invoice rejected'; },
    },
    {
      label: 'Record payment', tone: 'primary', show: r => isFinance && r.status === 'Invoice Verified',
      title: 'Record supplier payment', submit: 'Record payment',
      intro: 'Records an externally made payment and allocates it to the linked supplier bill. This does not send money through a bank.',
      fields: [
        { name: 'date', label: 'Payment date', kind: 'date', required: true, value: today() },
        { name: 'method', label: 'Method', kind: 'select', required: true, options: ['Bank Transfer', 'Cheque', 'Cash'], value: 'Bank Transfer' },
        { name: 'bank', label: 'Paying bank account', kind: 'select', options: payBanks.map(b => b.name), hint: 'Not needed for cash' },
        { name: 'voucher', label: 'Payment voucher', kind: 'text', required: true },
        { name: 'ref', label: 'Transaction reference', kind: 'text', required: true },
      ],
      run: (r, v) => {
        const method = v.method || 'Bank Transfer';
        const bank = payBanks.find(b => b.name === v.bank);
        if (method !== 'Cash' && !bank) throw new Error('Choose the paying bank account.');
        update(r, {
          status: 'Paid', paymentDate: v.date || today(), paymentMethod: method, bankAccountId: bank?.id || '',
          paymentVoucher: need(v.voucher, 'Enter the payment voucher.'), paymentRef: need(v.ref, 'Enter the transaction reference.'),
          paidAmount: (r.invoiceAmount || 0) + (r.invoiceVat || 0), closedDate: today(),
        }, 'Payment recorded', `${method} · ${v.ref}`);
        return 'Payment recorded';
      },
    },
  ];
  const isMyStep = (r: PR) => actions.some(a => a.show?.(r) ?? false);
  return { rows, setRows, error, refresh, actions, isMyStep, isRequester, saveRequisition, departments, currentUser, me, myName };
}

export default function FinanceProcurementV2() {
  const { rows, setRows, error, refresh, actions, isMyStep, isRequester, saveRequisition, departments, currentUser, me, myName } = useProcurementWorkflow();

  const config: PageConfig<PR> = {
    title: 'Procurement & LPO',
    purpose: 'Finance · requisitions, quotations, LPO, goods received and invoice, checked against each other',
    crumb: 'Procurement & LPO',
    home: { label: 'Finance', href: '/finance' },
    icon: 'cart',
    idOf: r => r.id,
    detailTitle: r => (r.items || []).map(i => i.name).filter(Boolean).join(', ') || r.id,
    statusOf: r => r.status,
    stageOf,
    statusTone: STAGE_TONE,
    searchText: r => [r.id, r.lpoNumber, r.selectedVendor, r.dept, r.requesterName, r.invoiceNumber, (r.items || []).map(i => i.name).join(' '), r.status].join(' '),
    emptyText: 'No purchase requisitions yet',
    listTitle: 'Requisitions and orders',
    listSub: 'Click a row to open it',
    createLabel: 'New requisition',
    onCreate: () => {},
    columns: [
      { key: 'id', label: 'Ref', kind: 'ref', value: r => r.lpoNumber || r.id },
      { key: 'order', label: 'Order', value: r => (r.items || []).map(i => i.name).filter(Boolean).join(', ') || r.id },
      { key: 'supplier', label: 'Supplier', kind: 'person', value: r => r.selectedVendor || '—' },
      { key: 'dept', label: 'Department', value: r => r.dept || '—' },
      { key: 'amount', label: 'Amount', kind: 'money', value: r => money(Number(r.lpoTotal || r.totalEstimated || 0)) },
      { key: 'delivery', label: 'Required by', kind: 'date', value: r => r.requiredDate || '—' },
      { key: 'match', label: '3-way match', value: match },
      { key: 'status', label: 'Status', kind: 'status', value: stageOf, tone: r => STAGE_TONE[stageOf(r)] ?? 'nu' },
    ],
    kpis: list => {
      const open = list.filter(r => ['Manager approval', 'Finance review', 'Sent to supplier', 'Received (GRN)', 'Invoiced'].includes(stageOf(r)));
      const late = list.filter(r => {
        const due = day(r.requiredDate);
        return due && due < Date.now() && ['Quotations', 'Manager approval', 'Finance review', 'Sent to supplier'].includes(stageOf(r));
      });
      const problems = list.filter(r => match(r).startsWith('Invoice'));
      const quotes = list.filter(r => stageOf(r) === 'Quotations' || stageOf(r) === 'Draft');
      const saved = list.reduce((s, r) => {
        const priced = (r.quotations || []).filter(q => q.vendor && q.price > 0);
        const pick = priced.find(q => q.selected);
        return pick && priced.length > 1 ? s + Math.max(...priced.map(q => q.price)) - pick.price : s;
      }, 0);
      const delivered = list.map(r => days(r.lpoDate, r.invoiceDate)).filter((d): d is number => d !== null);
      const average = delivered.length ? Math.round(delivered.reduce((s, d) => s + d, 0) / delivered.length) : null;
      return [
        {
          label: 'Open orders', value: String(open.length),
          note: `${money(open.reduce((s, r) => s + Number(r.lpoTotal || r.totalEstimated || 0), 0))} committed`,
          tone: 'ok', icon: 'cart',
        },
        { label: 'Late', value: String(late.length), note: late[0] ? `${late[0].id} past its required date` : 'Nothing late', tone: late.length ? 'cr' : 'ok', icon: 'truck' },
        { label: 'Match problems', value: String(problems.length), note: problems.length ? 'Invoice differs from the LPO' : 'All match', tone: problems.length ? 'cr' : 'ok', icon: 'scale' },
        { label: 'Waiting for quotes', value: String(quotes.length), note: 'Draft or quotations stage', tone: quotes.length ? 'at' : 'ok', icon: 'clock', tab: 'Quotations' },
        { label: 'Saved by quotes', value: money(saved), note: 'Highest quote minus the one chosen', tone: 'ok', icon: 'coins' },
        { label: 'LPO to invoice', value: average === null ? '—' : `${average} days`, note: average === null ? 'No invoiced orders yet' : 'Average', tone: 'ok', icon: 'truck' },
      ];
    },
    tabs: [
      { label: 'Waiting on me', match: isMyStep },
      { label: 'My requisitions', match: r => isRequester(r) },
      ...['Quotations', 'Manager approval', 'Finance review', 'Sent to supplier', 'Received (GRN)', 'Invoiced', 'Paid', 'Rejected']
        .map(label => ({ label, match: (r: PR) => (label === 'Quotations' ? ['Draft', 'Quotations'].includes(stageOf(r)) : stageOf(r) === label) })),
    ],
    chips: [
      'Supplier',
      'Department',
      { label: 'Delivery', of: (r: PR) => (r.goodsStatus === 'Received' ? 'Goods received' : r.lpoNumber ? 'Waiting for goods' : 'No LPO yet') },
    ],
    dateOf: (r: PR) => r.date,
    onRefresh: () => refresh(),
    panels: list => {
      const bySupplier = new Map<string, number>();
      for (const r of list) {
        if (!r.selectedVendor) continue;
        bySupplier.set(r.selectedVendor, (bySupplier.get(r.selectedVendor) || 0) + Number(r.lpoTotal || r.totalEstimated || 0));
      }
      const items = [...bySupplier.entries()]
        .map(([label, value]) => ({ label, value: Math.round(value / 1000) }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 5);
      return (
        <>
          <article className="pn">
            <header className="ph">
              <span className="pic"><Icon name="scale" size={19} /></span>
              <div><h3>Quotations rule</h3><p>Checked before the manager can approve</p></div>
            </header>
            <dl className="dlg rdl">
              <dt>Every requisition</dt><dd>3 supplier quotations</dd>
              <dt>Fewer than 3</dt><dd>A single-source justification</dd>
              <dt>Manager</dt><dd>Picks the preferred quotation</dd>
              <dt>Finance</dt><dd>Generates the LPO with 5% VAT</dd>
            </dl>
          </article>
          <BarsPanel title={`Spend by supplier · ${new Date().getFullYear()}`} sub="AED thousands" icon="chart" items={items} />
        </>
      );
    },
    flow: ['Quotations', 'Manager approval', 'Finance review', 'Sent to supplier', 'Received (GRN)', 'Invoiced', 'Paid'],
    actions,
    rowNotes: r => [
      ...((r.quotations || []).filter(q => q.vendor).length
        ? [{ text: <><b>Quotations:</b> {(r.quotations || []).filter(q => q.vendor).map(q => `${quoteLabel(q)}${q.warranty ? ` · ${q.warranty}` : ''}${q.selected ? ' (chosen)' : ''}`).join(' | ')}</>, tone: 'in' as Tone }]
        : []),
      ...(r.singleSourceJustification ? [{ text: <><b>Single source:</b> {r.singleSourceJustification}</>, tone: 'at' as Tone }] : []),
      ...(r.mgrComment ? [{ text: <><b>Manager:</b> {r.mgrComment}</>, tone: 'cr' as Tone }] : []),
      ...(r.finComment ? [{ text: <><b>Finance:</b> {r.finComment}</>, tone: 'cr' as Tone }] : []),
    ],
    editForm: {
      label: 'Edit',
      show: r => isRequester(r) && (r.status === 'Draft' || r.status === 'Quotations Pending'),
      values: r => ({
        dept: r.dept, requiredDate: r.requiredDate, priority: r.priority || 'Medium',
        items: JSON.stringify(r.items || []), justification: r.justification,
        attachments: JSON.stringify(r.attachments || []),
      }),
    },
    history: r => (r.history || []).map(h => ({ title: h.action, meta: `${h.userName} · ${h.date}${h.details ? ' · ' + h.details : ''}` })),
    documents: r => [
      ...(r.attachments || []).map(a => ({ name: a.name, meta: 'Supporting document', href: a.data })),
      ...(r.quotations || []).filter(q => q.attachmentData).map(q => ({ name: q.attachmentName || `${q.vendor} quotation`, meta: `Quotation · ${q.vendor}`, href: q.attachmentData })),
      ...(r.lpoAttachment ? [{ name: r.lpoAttachmentName || `${r.lpoNumber}.pdf`, meta: `Signed LPO · uploaded by ${r.lpoUploadedBy || '—'} on ${r.lpoUploadedDate || '—'}`, href: r.lpoAttachment }] : []),
    ],
    comments: r => (r.comments || []).map(c => ({ who: c.userName, when: c.date, text: c.text })),
    onComment: (r, text) => setRows(list => list.map(x => x.id === r.id
      ? { ...x, comments: [...(x.comments || []), { userName: myName || me || 'System', date: now(), text }] }
      : x)),
    more: r => [
      ['Requested by', r.requesterName || '—'],
      ['Department', r.dept || '—'],
      ['Priority', r.priority || '—'],
      ['Items', (r.items || []).map(i => `${i.name} ×${i.qty} @ ${fc(i.unitPrice)}`).join(' · ') || '—'],
      ['Total estimated', fc(r.totalEstimated || 0)],
      ['Required by', r.requiredDate || '—'],
      ['Justification', r.justification || '—'],
      ['Manager approval', `${r.mgrApproval || 'Pending'}${r.mgrApprovedBy ? ` · ${r.mgrApprovedBy}` : ''}`],
      ['Finance approval', `${r.finApproval || 'Pending'}${r.finApprovedBy ? ` · ${r.finApprovedBy}` : ''}`],
      ['Supplier', r.selectedVendor || '—'],
      ['LPO', r.lpoNumber ? `${r.lpoNumber} · ${r.lpoDate} · ${fc(r.lpoTotal)}` : '—'],
      ...(r.lpoSentTo ? [['LPO issued to', `${r.lpoSentTo} on ${r.lpoSentAt}`] as [string, string]] : []),
      ['Goods received', r.grnRef ? `GRN ${r.grnRef}` : '—'],
      ['Invoice', r.invoiceNumber ? `${r.invoiceNumber} · ${fc((r.invoiceAmount || 0) + (r.invoiceVat || 0))}${r.invoiceVerified ? ' · verified' : ''}` : '—'],
      ['Payment', r.paymentRef ? `${r.paymentDate} · ${r.paymentMethod} · voucher ${r.paymentVoucher} · ref ${r.paymentRef} · ${fc(r.paidAmount)}` : '—'],
    ],
    extraButtons: [
      { label: 'Supplier list', icon: 'truck', run: () => { window.location.assign('/finance/suppliers'); } },
      ...(currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance'
        ? [{ label: 'LPO documents', icon: 'file' as const, run: () => { window.location.assign('/finance/lpos'); } }]
        : []),
    ],
    form: {
      title: 'New purchase requisition',
      sections: [{
        legend: 'Requisition',
        fields: [
          { name: 'dept', label: 'Department', kind: 'select', required: true, options: departments, value: currentUser?.dept && departments.includes(currentUser.dept) ? currentUser.dept : undefined },
          { name: 'requiredDate', label: 'Required date', kind: 'date', required: true },
          { name: 'priority', label: 'Priority', kind: 'select', options: ['Low', 'Medium', 'High', 'Urgent'], value: 'Medium' },
          { name: 'items', label: 'Line items', kind: 'lines', required: true, wide: true },
          { name: 'justification', label: 'Business justification', kind: 'textarea', required: true, wide: true, hint: 'Why is this purchase needed?' },
          { name: 'attachments', label: 'Supporting documents', kind: 'file', wide: true },
        ],
      }],
      submit: 'Save requisition',
      onSubmit: (values, ctx) => saveRequisition(values, ctx.row),
    },
  };

  return (
    <ProtoV2 label="Finance procurement">
      <PageV2 config={config} rows={rows} error={error || undefined} />
    </ProtoV2>
  );
}
