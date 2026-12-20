'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';

/*
 * Finance · Suppliers — the approved design (03-Finance--suppliers.html).
 *
 * Real suppliers from /api/ap/suppliers, their spend from the AP invoices, and
 * the bank details the supplier record actually holds. Category, documents and
 * the e-invoicing ID are not stored on a supplier yet, so those cells say so
 * instead of showing the design's samples.
 */

interface Supplier {
  id: string; code: string; name: string; email: string; phone: string;
  trn: string; iban?: string; bankName?: string; paymentTerms: string;
  currency?: string; status: string; createdAt?: string;
  category?: string; documents?: string; eInvoiceId?: string; comments?: string;
}
interface Invoice { id: string; supplierId: string; totalAmount: number; date?: string }

const STAGE_TONE: Record<string, Tone> = {
  Active: 'ok', Onboarding: 'nu', 'Bank change check': 'at', 'Documents due': 'at', Blocked: 'cr',
};
const STAGES = ['Active', 'Onboarding', 'Bank change check', 'Documents due', 'Blocked'];
const stageOf = (s: Supplier) => STAGES.includes(s.status) ? s.status : 'Active';
const money = (n: number) => n ? 'AED ' + Math.round(n).toLocaleString('en-US') : '—';
const year = new Date().getFullYear();

export default function FinanceSuppliersV2() {
  const { currentUser } = useERP();
  const [rows, setRows] = useState<Supplier[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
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

  const setStatus = async (supplier: Supplier, status: string) => {
    if (saving) return;
    setSaving(true);
    try {
      await apiJson('/api/ap/suppliers', { method: 'PATCH', body: JSON.stringify({ id: supplier.id, status }) });
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally { setSaving(false); }
  };

  const config = useMemo<PageConfig<Supplier>>(() => ({
    onRefresh: load,
    title: 'Suppliers',
    purpose: 'Finance · every supplier with licence, TRN, bank details and e-invoicing ID. A bank change holds payments until it is checked by phone and approved',
    crumb: 'Suppliers',
    home: { label: 'Finance', href: '/finance' },
    icon: 'truck',
    idOf: s => s.id,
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
      { key: 'name', label: 'Supplier' },
      { key: 'trn', label: 'TRN', kind: 'ref', value: s => s.trn || '—' },
      { key: 'category', label: 'Category', value: s => s.category || '—' },
      { key: 'documents', label: 'Documents', value: s => s.documents || '—' },
      { key: 'bank', label: 'Bank details', value: s => s.bankName ? `${s.bankName}${s.iban ? ' · ••' + s.iban.slice(-4) : ''}` : '—' },
      { key: 'einv', label: 'E-invoice ID', value: s => s.eInvoiceId || '—' },
      { key: 'spend', label: `Spend ${year}`, kind: 'money', value: s => money(spend.get(s.id) || 0) },
      { key: 'status', label: 'Status', kind: 'status', value: stageOf, tone: s => STAGE_TONE[stageOf(s)] ?? 'nu' },
    ],
    kpis: list => {
      const active = list.filter(s => stageOf(s) === 'Active');
      const bankCheck = list.filter(s => stageOf(s) === 'Bank change check');
      const blocked = list.filter(s => stageOf(s) === 'Blocked');
      return [
        { label: 'Active suppliers', value: String(active.length), note: 'From the supplier register', tone: 'ok', icon: 'truck', tab: 'Active' },
        { label: 'Bank changes to check', value: String(bankCheck.length), note: bankCheck.length ? 'Payments held' : 'None waiting', tone: bankCheck.length ? 'cr' : 'ok', icon: 'lock' },
        { label: 'Documents due · 30\u200Bdays', value: '—', note: 'Not stored per supplier yet', tone: 'at', icon: 'file' },
        { label: 'On e-invoicing (Peppol)', value: '—', note: 'Not stored per supplier yet', tone: 'at', icon: 'send' },
        { label: 'Blocked', value: String(blocked.length), note: blocked.length ? 'Blocked suppliers' : 'None blocked', tone: blocked.length ? 'cr' : 'ok', icon: 'alert', tab: 'Blocked' },
        { label: 'Possible duplicates', value: String(duplicates), note: 'Same TRN', tone: duplicates ? 'at' : 'ok', icon: 'search' },
      ];
    },
    tabs: STAGES.map(label => ({ label, match: (s: Supplier) => stageOf(s) === label })),
    chips: ['Category'],
    note: 'Bank details are never changed from an email alone: payments to that supplier stop, someone calls the number already on file, and a second person approves. Then payments start again.',
    flow: ['Onboarding', 'Documents checked', 'Bank verified', 'Active'],
    actions: [
      {
        label: 'Approve bank change', tone: 'primary',
        show: s => canAct && stageOf(s) === 'Bank change check',
        run: s => { void setStatus(s, 'Active'); },
      },
      {
        label: 'Block', tone: 'danger',
        show: s => canAct && stageOf(s) !== 'Blocked',
        run: s => { void setStatus(s, 'Blocked'); },
      },
      {
        label: 'Unblock',
        show: s => canAct && stageOf(s) === 'Blocked',
        run: s => { void setStatus(s, 'Active'); },
      },
    ],
    extraButtons: [
      { label: 'Supplier portal invite', icon: 'mail', disabledReason: 'The supplier portal is not built yet. Plan only.' },
      { label: 'Duplicate check', icon: 'search', disabledReason: 'Duplicates are counted by TRN in the Possible duplicates tile.' },
    ],
    more: s => [
      ['Code', s.code || '—'],
      ['Email', s.email || '—'],
      ['Phone', s.phone || '—'],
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
        const list = (() => { try { return JSON.parse(s.comments || '[]') as unknown[]; } catch { return []; } })();
        const next = [...list, {
          userName: currentUser?.name || currentUser?.username || 'System',
          date: new Date().toISOString().slice(0, 16).replace('T', ' '),
          text,
        }];
        try {
          await apiJson('/api/ap/suppliers', { method: 'PATCH', body: JSON.stringify({ id: s.id, comments: JSON.stringify(next) }) });
          await load();
        } catch (e) { setError((e as Error).message); }
      })();
    },
    form: {
      title: 'Add supplier',
      sections: [{
        legend: 'Supplier',
        fields: [
          { name: 'name', label: 'Supplier', kind: 'text', required: true },
          { name: 'trn', label: 'TRN', kind: 'text' },
          { name: 'category', label: 'Category', kind: 'text' },
          { name: 'documents', label: 'Documents', kind: 'text' },
          { name: 'bankName', label: 'Bank details', kind: 'text' },
          { name: 'eInvoiceId', label: 'E-invoice ID', kind: 'text' },
          { name: 'spend', label: `Spend ${year}`, kind: 'money' },
        ],
      }],
      submit: 'Add supplier',
      onSubmit: values => {
        void (async () => {
          try {
            await apiJson('/api/ap/suppliers', { method: 'POST', body: JSON.stringify(values) });
            await load();
          } catch (e) { setError((e as Error).message); }
        })();
      },
    },
  }), [canAct, currentUser, duplicates, rows, saving, spend, load]);

  return (
    <ProtoV2 label="Finance suppliers">
      <PageV2 config={config} rows={rows} error={error || undefined} />
    </ProtoV2>
  );
}
