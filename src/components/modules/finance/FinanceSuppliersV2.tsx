'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';

/*
 * Finance · Suppliers — the approved design (03-Finance--suppliers.html),
 * running the old Payables supplier register.
 *
 * The old screen let Finance add a supplier and correct it later (the email is
 * where an LPO is sent, and the name must match the vendor on a request before
 * its invoice can be approved). Both are back here, with every field the
 * supplier record stores. The design's bank-change and documents stages had
 * nothing behind them, so they are left out rather than shown empty.
 */

interface Supplier {
  id: string; code: string; name: string; email: string; phone: string;
  trn: string; address?: string; iban?: string; bankName?: string; paymentTerms: string;
  currency?: string; status: string; createdAt?: string;
  category?: string; documents?: string; eInvoiceId?: string; comments?: string;
}
interface Invoice { id: string; supplierId: string; totalAmount: number; date?: string }

const STAGE_TONE: Record<string, Tone> = { Active: 'ok', Blocked: 'cr', Inactive: 'nu' };
const STAGES = ['Active', 'Blocked', 'Inactive'];
const stageOf = (s: Supplier) => STAGES.includes(s.status) ? s.status : 'Active';
const TERMS = ['Net 30', 'Net 15', 'Net 45', 'Net 60', 'Due on receipt'];
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const FIELDS = ['name', 'code', 'email', 'phone', 'address', 'trn', 'bankName', 'iban', 'paymentTerms', 'category', 'documents', 'eInvoiceId'] as const;
const money = (n: number) => 'AED ' + Math.round(n).toLocaleString('en-US');
const year = new Date().getFullYear();

export default function FinanceSuppliersV2() {
  const { currentUser } = useERP();
  const [rows, setRows] = useState<Supplier[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [error, setError] = useState('');
  const canAct = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance' || currentUser?.dept === 'Procurement';

  const load = useCallback(async () => {
    try {
      const [list, bills] = await Promise.all([
        apiJson<Supplier[]>('/api/ap/suppliers'),
        apiJson<Invoice[]>('/api/ap/invoices').catch(() => []),
      ]);
      setRows(Array.isArray(list) ? list : []);
      setInvoices(Array.isArray(bills) ? bills : []);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const spend = useMemo(() => {
    const map = new Map<string, number>();
    for (const inv of invoices) {
      if (!String(inv.date || '').startsWith(String(year))) continue;
      map.set(inv.supplierId, (map.get(inv.supplierId) || 0) + (Number(inv.totalAmount) || 0));
    }
    return map;
  }, [invoices]);

  const duplicates = useMemo(() => {
    const byTrn = new Map<string, number>();
    for (const s of rows) {
      const trn = (s.trn || '').trim();
      if (trn) byTrn.set(trn, (byTrn.get(trn) || 0) + 1);
    }
    return [...byTrn.values()].filter(n => n > 1).reduce((s, n) => s + n, 0);
  }, [rows]);

  const addComment = (s: Supplier, text: string) => {
    const list = (() => { try { const l = JSON.parse(s.comments || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } })();
    return JSON.stringify([...list, {
      userName: currentUser?.name || currentUser?.username || 'System',
      date: new Date().toISOString().slice(0, 16).replace('T', ' '),
      text,
    }]);
  };

  const setStatus = async (supplier: Supplier, status: string, note: string) => {
    await apiJson('/api/ap/suppliers', {
      method: 'PATCH',
      body: JSON.stringify({ id: supplier.id, status, comments: addComment(supplier, note) }),
    });
    await load();
  };

  const saveSupplier = async (values: Record<string, string>, row?: Supplier) => {
    const body: Record<string, string> = {};
    for (const f of FIELDS) body[f] = (values[f] || '').trim();
    if (!body.name) throw new Error('Supplier name is required.');
    if (body.email && !EMAIL.test(body.email)) throw new Error('That supplier email address is not valid.');
    const sameName = rows.filter(r => r.id !== row?.id && r.name.trim().toLowerCase() === body.name.toLowerCase());
    if (sameName.length) throw new Error(`A supplier named ${body.name} is already registered. Invoices are matched to suppliers by name, so two with the same name would block invoice approval.`);
    if (!body.code) delete body.code;
    await apiJson('/api/ap/suppliers', {
      method: row ? 'PATCH' : 'POST',
      body: JSON.stringify(row ? { id: row.id, ...body } : body),
    });
    await load();
    return row ? 'Supplier updated' : 'Supplier created';
  };

  const noEmail = rows.filter(s => stageOf(s) === 'Active' && !(s.email || '').trim()).length;
  const yearSpend = [...spend.values()].reduce((a, b) => a + b, 0);

  const config = useMemo<PageConfig<Supplier>>(() => ({
    title: 'Suppliers',
    purpose: 'Finance · the supplier register. Invoices on requests and requisitions are matched to a supplier here by name, and LPOs go to its email',
    crumb: 'Suppliers',
    home: { label: 'Finance', href: '/finance' },
    icon: 'truck',
    idOf: s => s.code || s.id,
    detailTitle: s => s.name,
    statusOf: s => s.status,
    stageOf,
    statusTone: STAGE_TONE,
    searchText: s => [s.name, s.code, s.trn, s.email, s.bankName, s.status].join(' '),
    emptyText: 'No suppliers yet',
    listTitle: 'Suppliers',
    listSub: 'Click a row to open it',
    createLabel: 'Add supplier',
    onCreate: () => {},
    columns: [
      { key: 'code', label: 'Code', kind: 'ref', value: s => s.code || '—' },
      { key: 'name', label: 'Supplier' },
      { key: 'email', label: 'Email', value: s => s.email || 'not recorded' },
      { key: 'trn', label: 'TRN', kind: 'ref', value: s => s.trn || '—' },
      { key: 'category', label: 'Category', value: s => s.category || '—' },
      { key: 'documents', label: 'Documents', value: s => s.documents || '—' },
      { key: 'bank', label: 'Bank details', value: s => s.bankName ? `${s.bankName}${s.iban ? ', IBAN ending ' + s.iban.slice(-4) : ''}` : '—' },
      { key: 'terms', label: 'Terms', value: s => s.paymentTerms || '—' },
      { key: 'spend', label: `Spend ${year}`, kind: 'money', value: s => money(spend.get(s.id) || 0) },
      { key: 'status', label: 'Status', kind: 'status', value: stageOf, tone: s => STAGE_TONE[stageOf(s)] ?? 'nu' },
    ],
    kpis: list => {
      const active = list.filter(s => stageOf(s) === 'Active');
      const blocked = list.filter(s => stageOf(s) === 'Blocked');
      return [
        { label: 'Active suppliers', value: String(active.length), note: 'From the supplier register', tone: 'ok', icon: 'truck', tab: 'Active' },
        { label: 'No email on file', value: String(noEmail), note: noEmail ? 'An LPO cannot be emailed to them' : 'All active suppliers have one', tone: noEmail ? 'at' : 'ok', icon: 'mail' },
        { label: `Billed in ${year}`, value: money(yearSpend), note: 'Supplier bills in Payables', tone: 'nu', icon: 'file' },
        { label: 'Blocked', value: String(blocked.length), note: blocked.length ? 'Blocked suppliers' : 'None blocked', tone: blocked.length ? 'cr' : 'ok', icon: 'alert', tab: 'Blocked' },
        { label: 'Possible duplicates', value: String(duplicates), note: 'Same TRN', tone: duplicates ? 'at' : 'ok', icon: 'search' },
      ];
    },
    tabs: STAGES.map(label => ({ label, match: (s: Supplier) => stageOf(s) === label })),
    chips: ['Category'],
    onRefresh: () => load(),
    note: 'Register a supplier here, with the same name used on the request or requisition, before Finance approves its invoice. The approval looks the supplier up by name.',
    actions: [
      {
        label: 'Block', tone: 'danger',
        show: s => canAct && stageOf(s) === 'Active',
        title: 'Block this supplier?',
        intro: 'This marks the supplier as blocked in the register and records why. It does not stop a bill being raised in Payables yet.',
        fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }],
        submit: 'Block supplier',
        run: async (s, v) => { await setStatus(s, 'Blocked', `Blocked: ${v.reason}`); return `${s.name} is blocked`; },
      },
      {
        label: 'Unblock',
        show: s => canAct && stageOf(s) === 'Blocked',
        title: 'Unblock this supplier?',
        fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }],
        submit: 'Unblock supplier',
        run: async (s, v) => { await setStatus(s, 'Active', `Unblocked: ${v.reason}`); return `${s.name} is active again`; },
      },
    ],
    editForm: {
      label: 'Edit supplier',
      show: () => canAct,
      values: s => ({
        name: s.name || '', code: s.code || '', email: s.email || '', phone: s.phone || '', address: s.address || '',
        trn: s.trn || '', bankName: s.bankName || '', iban: s.iban || '', paymentTerms: s.paymentTerms || 'Net 30',
        category: s.category || '', documents: s.documents || '', eInvoiceId: s.eInvoiceId || '',
      }),
    },
    extraButtons: [
      { label: 'Supplier portal invite', icon: 'mail', disabledReason: 'The supplier portal is not built yet. Plan only.' },
    ],
    more: s => [
      ['Code', s.code || '—'],
      ['Email', s.email || '—'],
      ['Phone', s.phone || '—'],
      ['Address', s.address || '—'],
      ['TRN', s.trn || '—'],
      ['Category', s.category || '—'],
      ['Documents', s.documents || '—'],
      ['Bank', s.bankName || '—'],
      ['IBAN', s.iban || '—'],
      ['E-invoice ID', s.eInvoiceId || '—'],
      ['Payment terms', s.paymentTerms || '—'],
      ['Currency', s.currency || 'AED'],
      ['Spend this year', money(spend.get(s.id) || 0)],
    ],
    comments: s => {
      try {
        const list = JSON.parse(s.comments || '[]') as { userName: string; date: string; text: string }[];
        return Array.isArray(list) ? list.map(c => ({ who: c.userName, when: c.date, text: c.text })) : [];
      } catch { return []; }
    },
    onComment: (s, text) => {
      void (async () => {
        try {
          await apiJson('/api/ap/suppliers', { method: 'PATCH', body: JSON.stringify({ id: s.id, comments: addComment(s, text) }) });
          await load();
        } catch (e) { setError((e as Error).message); }
      })();
    },
    form: {
      title: 'Add supplier',
      sections: [
        {
          legend: 'Supplier',
          fields: [
            { name: 'name', label: 'Supplier name', kind: 'text', required: true, wide: true, hint: 'Use the exact name that goes on requests and requisitions.' },
            { name: 'code', label: 'Code', kind: 'text', hint: 'Left empty, the next SUP number is given.' },
            { name: 'category', label: 'Category', kind: 'text' },
            { name: 'email', label: 'Email', kind: 'text', hint: 'LPOs are sent here.' },
            { name: 'phone', label: 'Phone', kind: 'text' },
            { name: 'address', label: 'Address', kind: 'textarea', wide: true },
          ],
        },
        {
          legend: 'Tax and payment',
          fields: [
            { name: 'trn', label: 'TRN', kind: 'text' },
            { name: 'paymentTerms', label: 'Payment terms', kind: 'select', options: TERMS, value: 'Net 30' },
            { name: 'bankName', label: 'Bank name', kind: 'text' },
            { name: 'iban', label: 'IBAN', kind: 'text' },
            { name: 'eInvoiceId', label: 'E-invoice ID', kind: 'text' },
            { name: 'documents', label: 'Documents', kind: 'text', hint: 'For example trade licence, VAT certificate.' },
          ],
        },
      ],
      submit: 'Save supplier',
      onSubmit: (values, { row }) => saveSupplier(values, row),
    },
  }), [canAct, currentUser, duplicates, rows, spend, noEmail, yearSpend]);

  return (
    <ProtoV2 label="Finance suppliers">
      <PageV2 config={config} rows={rows} error={error || undefined} />
    </ProtoV2>
  );
}
