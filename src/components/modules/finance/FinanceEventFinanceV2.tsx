'use client';

import { useEffect, useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { apiJson } from '@/lib/api-client';

/* Finance · Event Finance — approved design (03-Finance--event-finance.html). Real event finance data. */

interface EventRow {
  id: string; eventNo?: string; title: string; coordinator?: string; date?: string; status?: string;
  totals?: { budget?: number; spent?: number; income?: number; committed?: number; balance?: number };
  approvalStatus?: string; approvalStage?: string; operationalStatus?: string;
  allocationStatus?: string; closed?: boolean;
  settlement?: { closed?: boolean; blockers?: string[] };
}

const money = (n: number) => `AED ${Number(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function stageOf(e: EventRow): string {
  if (e.closed) return 'Closed';
  // The route sends a settlement for every event; it only starts once the event is over.
  if (/complete/i.test(`${e.operationalStatus || ''} ${e.status || ''}`)) return 'Settlement';
  if (e.allocationStatus === 'Approved') return 'Spending';
  if (e.allocationStatus === 'Pending') return 'Budget release';
  if (e.approvalStage === 'Finance Review' || e.approvalStatus === 'Pending') return 'Budget review';
  return e.status || 'Budget review';
}

const STATUS_TONE: Record<string, Tone> = {
  'Budget review': 'at', 'Budget release': 'in', Spending: 'ok', Settlement: 'at', Closed: 'nu',
};

export default function FinanceEventFinanceV2({ onOpenLegacy }: { onOpenLegacy?: (id: string) => void }) {
  const [rows, setRows] = useState<EventRow[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    const load = () => {
      apiJson<any>('/api/finance/event-finance')
        .then(raw => {
          if (!alive) return;
          const list = Array.isArray(raw) ? raw : Array.isArray(raw?.events) ? raw.events : [];
          setRows(list);
          setError('');
        })
        .catch(e => { if (alive) setError((e as Error).message); });
    };
    load();
    window.addEventListener('focus', load);
    return () => { alive = false; window.removeEventListener('focus', load); };
  }, []);

  type Row = EventRow & { _stage: string };
  const data = useMemo<Row[]>(() => rows.map(e => ({ ...e, _stage: stageOf(e) })), [rows]);

  const config = useMemo<PageConfig<Row>>(() => ({
    title: 'Event Finance',
    purpose: 'Finance · event budgets, spending and settlement',
    crumb: 'Event Finance',
    home: { label: 'Finance', href: '/finance' },
    icon: 'cal',
    idOf: r => r.id, detailRef: r => r.eventNo || r.id,
    detailTitle: r => r.title || r.id,
    statusOf: r => r._stage,
    statusTone: STATUS_TONE,
    searchText: r => [r.id, r.eventNo, r.title, r.coordinator, r.date, r._stage].join(' '),
    emptyText: 'No event finance records yet',
    columns: [
      { key: 'event', label: 'Event', kind: 'ref', value: r => r.eventNo || r.id },
      { key: 'name', label: 'Name', value: r => r.title || '—' },
      { key: 'date', label: 'Date', kind: 'date', value: r => r.date || '—' },
      { key: 'budget', label: 'Budget', kind: 'money', value: r => money(Number(r.totals?.budget || 0)) },
      { key: 'spent', label: 'Spent', kind: 'money', value: r => money(Number(r.totals?.spent || 0)) },
      { key: 'income', label: 'Income', kind: 'money', value: r => money(Number(r.totals?.income || 0)) },
      { key: 'waiting', label: 'Waiting on', value: r => r._stage === 'Closed' ? '—' : (r.approvalStage || r._stage) },
      { key: 'status', label: 'Status', kind: 'status', value: r => r._stage },
    ],
    kpis: list => {
      const released = list.filter(r => r.allocationStatus === 'Approved');
      const late = list.filter(r => r._stage === 'Settlement' && (r.settlement?.blockers?.length || 0) > 0);
      const income = list.reduce((s, r) => s + Number(r.totals?.income || 0), 0);
      const budget = list.reduce((s, r) => s + Number(r.totals?.budget || 0), 0);
      const spent = list.reduce((s, r) => s + Number(r.totals?.spent || 0), 0);
      const margin = budget > 0 ? Math.round(((budget - spent) / budget) * 100) : 0;
      return [
        { label: 'Events this quarter', value: String(list.length), note: 'Tracked events', tone: 'ok', icon: 'cal' },
        { label: 'Budget released', value: String(released.length), note: released.length ? money(released.reduce((s, r) => s + Number(r.totals?.budget || 0), 0)) : 'None released', tone: 'ok', icon: 'check' },
        { label: 'Settlements late', value: String(late.length), note: late.length ? 'Needs attention' : 'None late', tone: late.length ? 'cr' : 'ok', icon: 'alert' },
        { label: 'Receipts missing', value: '—', note: 'Not tracked', tone: 'nu', icon: 'file' },
        { label: 'Event income', value: money(income), note: 'Recorded income', tone: 'ok', icon: 'coins' },
        { label: 'Average margin', value: `${margin}%`, note: 'Budget vs spent', tone: margin >= 0 ? 'ok' : 'cr', icon: 'chart' },
      ];
    },
    tabs: [
      { label: 'Budget review', match: r => r._stage === 'Budget review' },
      { label: 'Budget release', match: r => r._stage === 'Budget release' },
      { label: 'Spending', match: r => r._stage === 'Spending' },
      { label: 'Settlement', match: r => r._stage === 'Settlement' },
      { label: 'Closed', match: r => r._stage === 'Closed' },
    ],
    chips: ['Department', 'Date'],
    flow: ['Budget review', 'Budget release', 'Spending', 'Settlement', 'Closed'],
    actions: onOpenLegacy ? [{ label: 'Open full workspace', tone: 'primary', run: r => onOpenLegacy(r.id) }] : [],
    details: (r: any) => [
      ['Event', r.id], ['Name', r.title || '—'], ['Date', r.date || '—'],
      ['Budget', money(Number(r.totals?.budget || 0))], ['Spent', money(Number(r.totals?.spent || 0))],
      ['Income', money(Number(r.totals?.income || 0))], ['Waiting on', r._stage === 'Closed' ? '—' : (r.approvalStage || r._stage)],
      ['Status', r._stage],
    ],
    listTitle: 'Events',
    comments: () => [],
    listSub: 'Click a row to open it',
    notes: [{ text: 'Budget release, spending and settlement follow the event approval chain. Finance reviews each stage before the next action opens.', tone: 'at' as const }],
  }), [onOpenLegacy]);

  return (
    <ProtoV2 label="Event Finance">
      {error ? <p style={{ color: '#8E2A1F', fontSize: 12, margin: '0 0 8px' }}>{error}</p> : null}
      <PageV2 config={config} rows={data} />
    </ProtoV2>
  );
}
