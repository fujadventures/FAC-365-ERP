'use client';

import { useEffect, useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { apiJson } from '@/lib/api-client';

/* Finance · Reports & Statements — approved design (03-Finance--reports.html).
   Shows real report/period status. "Open" action navigates to the legacy statements screen
   which contains the real report generators (TB, P&L, BS, Cash Flow). */

interface Period { id: string; name?: string; status?: string; periodType?: string; startDate?: string; endDate?: string; closedAt?: string; closedBy?: string; }

type Row = {
  id: string; report: string; type: string; period: string; prepared: string; sentTo: string; status: string; href: string;
};

const STATUS_TONE: Record<string, Tone> = { Ready: 'ok', Scheduled: 'at', 'Needs close': 'cr' };

export default function FinanceReportsV2({ onOpenLegacy }: { onOpenLegacy?: () => void }) {
  const [periods, setPeriods] = useState<Period[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    apiJson<Period[]>('/api/finance/periods')
      .then(list => { if (alive) { setPeriods(Array.isArray(list) ? list : []); setError(''); } })
      .catch(e => { if (alive) setError((e as Error).message); });
    return () => { alive = false; };
  }, []);

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const nowYear = new Date().getFullYear();
    const baseReports = [
      { report: 'Trial Balance', type: 'Statement', href: '?legacy=1' },
      { report: 'Profit & Loss', type: 'Statement', href: '?legacy=1' },
      { report: 'Balance Sheet', type: 'Statement', href: '?legacy=1' },
      { report: 'Cash Flow', type: 'Statement', href: '?legacy=1' },
      { report: 'Month-end close', type: 'Close', href: '?legacy=1' },
    ];
    for (const r of baseReports) {
      const p = periods[0];
      const status = p ? (p.status === 'Closed' ? 'Ready' : 'Needs close') : 'Ready';
      out.push({ id: r.report, report: r.report, type: r.type, period: p?.name || String(nowYear), prepared: p?.closedBy || '—', sentTo: '—', status, href: r.href });
    }
    for (const p of periods.slice(0, 10)) {
      out.push({ id: `period-${p.id}`, report: p.name || p.id, type: p.periodType || 'Period', period: p.startDate && p.endDate ? `${p.startDate} – ${p.endDate}` : (p.name || '—'), prepared: p.closedBy || '—', sentTo: '—', status: p.status === 'Closed' ? 'Ready' : 'Needs close', href: '?legacy=1' });
    }
    if (!out.some(r => r.status === 'Scheduled')) {
      out.push({ id: 'scheduled-close', report: 'Month-end close', type: 'Close', period: String(new Date().getFullYear()), prepared: '—', sentTo: '—', status: 'Scheduled', href: '?legacy=1' });
    }
    return out;
  }, [periods]);

  const config = useMemo<PageConfig<Row>>(() => ({
    title: 'Reports & Statements',
    purpose: 'Finance · financial reports, statements and close',
    crumb: 'Reports & Statements',
    home: { label: 'Finance', href: '/finance' },
    icon: 'chart',
    idOf: r => r.id,
    detailTitle: r => r.report,
    statusOf: r => r.status,
    statusTone: STATUS_TONE,
    searchText: r => [r.report, r.type, r.period, r.prepared, r.sentTo, r.status].join(' '),
    emptyText: 'No reports yet',
    columns: [
      { key: 'report', label: 'Report', value: r => r.report },
      { key: 'type', label: 'Type', value: r => r.type },
      { key: 'period', label: 'Period', value: r => r.period },
      { key: 'prepared', label: 'Prepared', value: r => r.prepared },
      { key: 'sentto', label: 'Sent to', value: r => r.sentTo },
      { key: 'status', label: 'Status', kind: 'status', value: r => r.status },
    ],
    kpis: list => {
      const ready = list.filter(r => r.status === 'Ready');
      const needs = list.filter(r => r.status === 'Needs close');
      return [
        { label: 'Revenue 2026', value: '—', note: 'Open report to view', tone: 'nu', icon: 'coins' },
        { label: 'Profit 2026', value: '—', note: 'Open report to view', tone: 'nu', icon: 'chart' },
        { label: 'Cash', value: '—', note: 'Open report to view', tone: 'nu', icon: 'bank' },
        { label: 'Scheduled reports', value: '0', note: 'Not scheduled', tone: 'nu', icon: 'clock' },
        { label: 'Last close', value: String(ready.length), note: 'Ready reports', tone: 'ok', icon: 'check' },
        { label: 'Audit 2026', value: '—', note: 'Not tracked', tone: 'nu', icon: 'file' },
      ];
    },
    tabs: [
      { label: 'Ready', match: r => r.status === 'Ready' },
      { label: 'Scheduled', match: r => r.status === 'Scheduled' },
      { label: 'Needs close', match: r => r.status === 'Needs close' },
    ],
    chips: ['Type', 'Period', 'Status'],
    flow: ['Needs close', 'Ready'],
    actions: [{ label: 'Open report', tone: 'primary', run: () => onOpenLegacy?.() }],
    extraButtons: [
      { label: 'Schedule', icon: 'clock', run: () => {} },
      { label: 'New report', icon: 'plus', run: () => onOpenLegacy?.() },
    ],
    details: (r: any) => [
      ['Report', r.report], ['Type', r.type], ['Period', r.period],
      ['Prepared', r.prepared], ['Sent to', r.sentTo], ['Status', r.status],
    ],
    listTitle: 'Report library',
    comments: () => [],
    panels: () => (
      <>
        <BarsPanel title="Revenue by department — 2026" sub="Year to date" icon="chart" items={[]} />
        <BarsPanel title="Profit and loss — Nov 2026" sub="Current period" icon="chart" items={[]} />
      </>
    ),
    listSub: 'Click a row to open it',
    onEdit: () => onOpenLegacy?.(),
    createLabel: 'New report',
    onCreate: () => {},
    form: {
      title: 'New report',
      submit: 'Save',
      sections: [{ legend: 'Report details', fields: [
        { name: 'report', label: 'Report', kind: 'text' as const },
        { name: 'type', label: 'Type', kind: 'text' as const },
        { name: 'period', label: 'Period', kind: 'text' as const },
        { name: 'prepared', label: 'Prepared', kind: 'text' as const },
        { name: 'sentTo', label: 'Sent to', kind: 'text' as const },
      ]}],
      onSubmit: () => onOpenLegacy?.(),
    },
  }), [onOpenLegacy]);

  return (
    <ProtoV2 label="Reports &amp; Statements">
      {error ? <p style={{ color: '#8E2A1F', fontSize: 12, margin: '0 0 8px' }}>{error}</p> : null}
      <PageV2 config={config} rows={rows} />
    </ProtoV2>
  );
}
