'use client';

import { useEffect, useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { apiJson } from '@/lib/api-client';
import { groupOf, isGone, num } from '@/lib/asset-rules';

/* Finance · Fixed Assets — approved design (03-Finance--fixed-assets.html). Real asset data. */

interface Asset {
  id: string; assetTag?: string; name: string; category?: string; location?: string;
  cost?: number; bookValue?: number; accumulatedDepreciation?: number; status?: string;
  lastCountDate?: string; lastCount?: string; purchaseDate?: string;
}

const money = (n: number) => `AED ${Number(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function stageOf(a: Asset): string {
  const s = (a.status || '').toLowerCase();
  if (s.includes('dispos')) return 'Disposal';
  if (s.includes('missing')) return 'Missing';
  if (s.includes('count')) return 'Due for count';
  if (s.includes('use') || s.includes('active')) return 'In use';
  return a.status || 'In use';
}

const STATUS_TONE: Record<string, Tone> = { 'In use': 'ok', 'Due for count': 'at', Missing: 'cr', Disposal: 'nu' };

export default function FinanceFixedAssetsV2() {
  const [rows, setRows] = useState<Asset[]>([]);
  const [error, setError] = useState('');
  /* What the Assets team holds, read only, so Finance can compare it with its own books. */
  const [held, setHeld] = useState<Record<string, unknown>[]>([]);

  useEffect(() => {
    let alive = true;
    apiJson<Asset[]>('/api/fixed-assets')
      .then(list => { if (alive) { setRows(Array.isArray(list) ? list : []); setError(''); } })
      .catch(e => { if (alive) setError((e as Error).message); });
    apiJson<{ assets: Record<string, unknown>[] }>('/api/assets/pages')
      .then(data => { if (alive) setHeld(data.assets.filter(a => !isGone(a))); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  type Row = Asset & { _stage: string };
  const data = useMemo<Row[]>(() => rows.map(a => ({ ...a, _stage: stageOf(a) })), [rows]);

  const config = useMemo<PageConfig<Row>>(() => ({
    title: 'Fixed Assets',
    purpose: 'Finance · asset register, depreciation and counts',
    crumb: 'Fixed Assets',
    home: { label: 'Finance', href: '/finance' },
    icon: 'box',
    idOf: r => r.id,
    detailTitle: r => r.name || r.id,
    statusOf: r => r._stage,
    statusTone: STATUS_TONE,
    searchText: r => [r.assetTag, r.name, r.category, r.location, r.status].join(' '),
    emptyText: 'No fixed assets yet',
    columns: [
      { key: 'asset', label: 'Asset', kind: 'ref', value: r => r.assetTag || r.id },
      { key: 'name', label: 'Name', value: r => r.name || '—' },
      { key: 'category', label: 'Category', value: r => r.category || '—' },
      { key: 'location', label: 'Location', value: r => r.location || '—' },
      { key: 'cost', label: 'Cost', kind: 'money', value: r => money(Number(r.cost || 0)) },
      { key: 'book', label: 'Book value', kind: 'money', value: r => money(Number(r.bookValue ?? ((r.cost || 0) - (r.accumulatedDepreciation || 0)))) },
      { key: 'lastCount', label: 'Last count', kind: 'date', value: r => r.lastCountDate || r.lastCount || '—' },
      { key: 'status', label: 'Status', kind: 'status', value: r => r._stage },
    ],
    kpis: list => {
      const book = list.reduce((s, r) => s + Number(r.bookValue ?? ((r.cost || 0) - (r.accumulatedDepreciation || 0))), 0);
      const missing = list.filter(r => r._stage === 'Missing');
      const dispose = list.filter(r => r._stage === 'Disposal');
      const counted = list.filter(r => r.lastCountDate || r.lastCount);
      return [
        { label: 'Assets', value: String(list.length), note: 'Registered assets', tone: 'ok', icon: 'box' },
        { label: 'Book value', value: money(book), note: 'Net book value', tone: 'ok', icon: 'coins' },
        { label: 'Counted this year', value: String(counted.length), note: 'With count date', tone: 'ok', icon: 'check' },
        { label: 'Missing', value: String(missing.length), note: missing.length ? 'Needs investigation' : 'None missing', tone: missing.length ? 'cr' : 'ok', icon: 'alert', tab: 'Missing' },
        { label: 'To dispose', value: String(dispose.length), note: dispose.length ? 'Awaiting disposal' : 'None', tone: dispose.length ? 'at' : 'nu', icon: 'trash', tab: 'Disposal' },
        { label: 'Depreciation Dec', value: '—', note: 'Not tracked', tone: 'nu', icon: 'chart' },
      ];
    },
    tabs: [
      { label: 'In use', match: r => r._stage === 'In use' },
      { label: 'Due for count', match: r => r._stage === 'Due for count' },
      { label: 'Missing', match: r => r._stage === 'Missing' },
      { label: 'Disposal', match: r => r._stage === 'Disposal' || r._stage === 'Disposed' },
    ],
    chips: ['Status', 'Category', 'Location'],
    flow: ['In use', 'Disposal', 'Disposed'],
    extraButtons: [
      { label: 'Run depreciation', icon: 'refresh', run: () => {} },
      { label: 'Print QR tags', icon: 'qr', run: () => {} },
      { label: 'Add asset', icon: 'plus', run: () => {} },
    ],
    details: (r: any) => [
      ['Asset', r.assetTag || r.id], ['Name', r.name || '—'], ['Category', r.category || '—'], ['Location', r.location || '—'],
      ['Cost', money(Number(r.cost || 0))], ['Book value', money(Number(r.bookValue ?? ((r.cost || 0) - (r.accumulatedDepreciation || 0))))],
      ['Last count', r.lastCountDate || r.lastCount || '—'], ['Status', r._stage],
    ],
    listTitle: 'Asset register',
    comments: () => [],
    panels: (list: any[]) => {
      const byCat = new Map<string, number>();
      for (const a of list) byCat.set(a.category || 'Other', (byCat.get(a.category || 'Other') || 0) + Number(a.bookValue ?? ((a.cost || 0) - (a.accumulatedDepreciation || 0))));
      const cost = new Map<string, number>();
      for (const a of held) cost.set(groupOf(a), (cost.get(groupOf(a)) || 0) + num(a.purchaseCost));
      const total = [...cost.values()].reduce((s, n) => s + n, 0);
      return <><BarsPanel title="Book value by category" sub="Net book value" icon="chart" items={[...byCat.entries()].map(([label, value]) => ({ label, value: Math.max(0, Math.round(value)), tone: 'ok' as const }))} />
        <BarsPanel title="Held by the Assets team" sub={`Purchase cost in AED thousand, read only · ${held.length.toLocaleString('en-US')} assets · AED ${Math.round(total).toLocaleString('en-US')}`} icon="box"
          items={[...cost.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, value]) => ({ label, value: Math.round(value / 1000), tone: 'ok' as const }))} /></>;
    },
    listSub: 'Click a row to open it',
    createLabel: 'Add asset',
    onCreate: () => {},
    form: {
      title: 'New asset',
      submit: 'Save',
      sections: [{ legend: 'Asset details', fields: [
        { name: 'asset', label: 'Asset', kind: 'text' as const },
        { name: 'name', label: 'Name', kind: 'text' as const },
        { name: 'category', label: 'Category', kind: 'text' as const },
        { name: 'location', label: 'Location', kind: 'text' as const },
        { name: 'cost', label: 'Cost', kind: 'money' as const },
        { name: 'bookValue', label: 'Book value', kind: 'money' as const },
        { name: 'lastCount', label: 'Last count', kind: 'date' as const },
      ]}],
      onSubmit: () => {},
    },
  }), [held]);

  return (
    <ProtoV2 label="Fixed Assets">
      {error ? <p style={{ color: '#8E2A1F', fontSize: 12, margin: '0 0 8px' }}>{error}</p> : null}
      <PageV2 config={config} rows={data} />
    </ProtoV2>
  );
}
