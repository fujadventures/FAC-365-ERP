'use client';

import { useEffect, useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { apiJson } from '@/lib/api-client';

/* Finance · VAT & Tax — approved design (03-Finance--vat.html). Real VAT data. */

interface Filing { id: string; returnType?: string; type?: string; period?: string; periodLabel?: string; from?: string; to?: string; periodStart?: string; periodEnd?: string; dueDate?: string; amount?: number; netVat?: number; netVAT?: number; status?: string; waitingOn?: string; preparedBy?: string; }
interface VatBootstrap { settings?: { trn?: string }; filings?: Filing[]; returns?: Filing[]; legacyReturns?: Filing[]; }

const money = (n: number) => `AED ${Number(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function stageOf(f: Filing): string {
  const s = (f.status || '').toLowerCase();
  if (s.includes('paid')) return 'Paid';
  if (s.includes('filed') || s.includes('submitted')) return 'Filed';
  if (s.includes('review')) return 'Review';
  if (s.includes('prepar') || s.includes('draft')) return 'Preparing';
  return f.status || 'Preparing';
}

const STATUS_TONE: Record<string, Tone> = { Preparing: 'at', Review: 'in', Filed: 'ok', Paid: 'ok' };

export default function FinanceVatV2() {
  const [data, setData] = useState<VatBootstrap | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    apiJson<VatBootstrap>('/api/vat')
      .then(d => { if (alive) { setData(d); setError(''); } })
      .catch(e => { if (alive) setError((e as Error).message); });
    return () => { alive = false; };
  }, []);

  const rows = useMemo(() => {
    const raw = (data?.returns?.length ? data.returns : (data?.filings?.length ? data.filings : (data?.legacyReturns || []))) as Filing[];
    return raw.map(f => ({
      ...f,
      periodLabel: f.periodLabel || f.period || (f.from && f.to ? `${f.from} – ${f.to}` : (f.periodStart && f.periodEnd ? `${f.periodStart} – ${f.periodEnd}` : undefined)),
      amount: f.amount ?? f.netVat ?? f.netVAT ?? 0,
      _stage: stageOf(f),
    }));
  }, [data]);
  type Row = (typeof rows)[number];

  const config = useMemo<PageConfig<Row>>(() => ({
    title: 'VAT & Tax',
    purpose: 'Finance · VAT returns, corporate tax and e-invoicing',
    crumb: 'VAT & Tax',
    home: { label: 'Finance', href: '/finance' },
    icon: 'percent',
    idOf: r => r.id,
    detailTitle: r => r.returnType || r.type || r.id,
    statusOf: r => r._stage,
    statusTone: STATUS_TONE,
    searchText: r => [r.returnType, r.type, r.period, r.periodLabel, r.status, r.waitingOn].join(' '),
    emptyText: 'No VAT filings yet',
    columns: [
      { key: 'filing', label: 'Filing', kind: 'ref', value: r => r.id },
      { key: 'return', label: 'Return', value: r => r.returnType || r.type || 'VAT Return' },
      { key: 'period', label: 'Period', value: r => r.periodLabel || r.period || (r.from && r.to ? `${r.from} – ${r.to}` : '—') },
      { key: 'due', label: 'Due', kind: 'date', value: r => r.dueDate || '—' },
      { key: 'amount', label: 'Amount', kind: 'money', value: r => money(Number(r.amount ?? r.netVat ?? 0)) },
      { key: 'waiting', label: 'Waiting on', value: r => r.waitingOn || '—' },
      { key: 'status', label: 'Status', kind: 'status', value: r => r._stage },
    ],
    kpis: list => {
      const dueSoon = list.filter(r => r._stage !== 'Paid' && r._stage !== 'Filed');
      const problems = list.filter(r => (r.status || '').toLowerCase().includes('problem') || (r.status || '').toLowerCase().includes('error'));
      const filed = list.filter(r => r._stage === 'Filed' || r._stage === 'Paid');
      return [
        { label: 'VAT due 28\u200BJan', value: String(dueSoon.length), note: dueSoon.length ? 'Returns to file' : 'No returns due', tone: dueSoon.length ? 'at' : 'ok', icon: 'cal' },
        { label: 'Invoices with a problem', value: String(problems.length), note: problems.length ? 'Needs review' : 'None', tone: problems.length ? 'cr' : 'ok', icon: 'alert' },
        { label: 'Recoverable VAT', value: '—', note: 'Not tracked', tone: 'nu', icon: 'coins' },
        { label: 'Corporate Tax 2026', value: '—', note: 'Not tracked', tone: 'nu', icon: 'file' },
        { label: 'E-invoicing ready', value: data?.settings?.trn ? 'Yes' : '—', note: data?.settings?.trn ? `TRN ${data.settings.trn}` : 'No TRN set', tone: data?.settings?.trn ? 'ok' : 'nu', icon: 'check' },
        { label: 'Late filings', value: String(list.filter(r => { if (!r.dueDate || r._stage === 'Paid' || r._stage === 'Filed') return false; const d = Date.parse(r.dueDate); return Number.isFinite(d) && d < Date.now(); }).length), note: 'Past due', tone: 'cr', icon: 'clock' },
      ];
    },
    tabs: [
      { label: 'Preparing', match: r => r._stage === 'Preparing' },
      { label: 'Review', match: r => r._stage === 'Review' },
      { label: 'Filed', match: r => r._stage === 'Filed' },
      { label: 'Paid', match: r => r._stage === 'Paid' },
    ],
    chips: ['Period', 'Status'],
    flow: ['Preparing', 'Review', 'Filed', 'Paid'],
    extraButtons: [
      { label: 'Corporate Tax estimate', icon: 'file', run: () => {} },
      { label: 'Prepare VAT return', icon: 'plus', run: () => {} },
    ],
    details: (r: any) => [
      ['Filing', r.id], ['Return', r.returnType || r.type || 'VAT Return'],
      ['Period', r.periodLabel || r.period || (r.from && r.to ? `${r.from} – ${r.to}` : '—')],
      ['Due', r.dueDate || '—'], ['Amount', money(Number(r.amount ?? r.netVat ?? 0))],
      ['Waiting on', r.waitingOn || '—'], ['Status', r._stage],
    ],
    listTitle: 'Returns and filings',
    comments: () => [],
    panels: () => (
      <>
        <BarsPanel title="Before you file Q4" sub="Filing checklist" icon="check" items={[]} />
        <BarsPanel title="VAT payable by quarter" sub="Net VAT" icon="chart" items={[]} />
      </>
    ),
    listSub: 'Click a row to open it',
    createLabel: 'New filing',
    onCreate: () => {},
    form: {
      title: 'New filing',
      submit: 'Save',
      sections: [{ legend: 'Filing details', fields: [
        { name: 'filing', label: 'Filing', kind: 'text' as const },
        { name: 'return', label: 'Return', kind: 'text' as const },
        { name: 'period', label: 'Period', kind: 'text' as const },
        { name: 'due', label: 'Due', kind: 'date' as const },
        { name: 'amount', label: 'Amount', kind: 'money' as const },
        { name: 'waitingOn', label: 'Waiting on', kind: 'text' as const },
      ]}],
      onSubmit: () => {},
    },
  }), [data]);

  return (
    <ProtoV2 label="VAT &amp; Tax">
      {error ? <p style={{ color: '#8E2A1F', fontSize: 12, margin: '0 0 8px' }}>{error}</p> : null}
      <PageV2 config={config} rows={rows} />
    </ProtoV2>
  );
}
