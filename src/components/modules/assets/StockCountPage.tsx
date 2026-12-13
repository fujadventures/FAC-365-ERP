'use client';

import { ClipboardList, MapPinOff, PackageSearch, QrCode, ScanLine, Tag } from 'lucide-react';
import AssetListPage, { type ListConfig } from './AssetListPage';
import type { Kpi } from './AssetShell';
import { fmtDate, str, type AssetRow } from './types';

const rows = (data: Record<string, unknown>): AssetRow[] => {
  const counts = Array.isArray(data.counts) ? (data.counts as AssetRow[]) : [];
  const lines = Array.isArray(data.lines) ? (data.lines as AssetRow[]) : [];
  return lines.map(line => {
    const count = counts.find(entry => str(entry.id) === str(line.countId));
    return { ...line, countStatus: str(count?.status), sites: str(count?.sites), startDate: str(count?.startDate) };
  });
};

const config: ListConfig = {
  icon: <ClipboardList size={26} />,
  title: 'Stock Count & Tags',
  sub: 'Assets · scan every asset once a year; find what is missing or in the wrong place, and keep QR tags in good shape',
  endpoint: '/api/assets/stock-count',
  rows,
  searchLabel: 'Search counted lines',
  searchKeys: row => `${str(row.assetId)} ${str(row.foundAt)} ${str(row.status)} ${str(row.countedBy)} ${str(row.notes)}`,
  note: 'A counted line records where the asset was found and the state of its tag. Missing lines stay open until they are found or written off.',
  filters: [
    { label: 'Status', get: row => str(row.status) },
    { label: 'Count', get: row => str(row.countId) },
  ],
  tabs: [
    { id: 'missing', label: 'Missing', test: row => /missing/i.test(str(row.status)) },
    { id: 'wrong', label: 'Wrong place', test: row => /wrong place/i.test(str(row.status)) },
    { id: 'notag', label: 'No tag', test: row => /no tag/i.test(str(row.status)) },
    { id: 'found', label: 'Found', test: row => /found/i.test(str(row.status)) },
  ],
  kpis: (data): Kpi[] => [
    { label: 'Lines counted', value: data.length, foot: 'Recorded count lines', icon: <ClipboardList size={16} /> },
    { label: 'Missing', value: data.filter(row => /missing/i.test(str(row.status))).length, foot: 'Not found where expected', icon: <PackageSearch size={16} />, tone: 'cr' },
    { label: 'Wrong place', value: data.filter(row => /wrong place/i.test(str(row.status))).length, foot: 'Moved without a record', icon: <MapPinOff size={16} />, tone: 'at' },
    { label: 'No tag', value: data.filter(row => /no tag/i.test(str(row.status))).length, foot: 'Needs a QR tag', icon: <Tag size={16} />, tone: 'at' },
    { label: 'Found', value: data.filter(row => /found/i.test(str(row.status))).length, foot: 'Where they belong', icon: <ScanLine size={16} /> },
    { label: 'Counts opened', value: [...new Set(data.map(row => str(row.countId)).filter(Boolean))].length, foot: 'Stock count sessions', icon: <QrCode size={16} /> },
  ],
  columns: [
    { label: 'Asset', render: row => <><b>{str(row.assetId) || '—'}</b><div className="muted" style={{ fontSize: 12 }}>{str(row.notes) || 'No note'}</div></> },
    { label: 'Found at', render: row => str(row.foundAt) || '—' },
    { label: 'Tag state', render: row => str(row.tagCondition) || '—' },
    { label: 'Counted by', render: row => str(row.countedBy) || '—' },
    { label: 'Counted', render: row => fmtDate(str(row.countedAt)) },
    { label: 'Count', render: row => str(row.countId) || '—' },
    { label: 'Status', render: row => <span className={`pill ${/missing/i.test(str(row.status)) ? 'cr' : /wrong|no tag/i.test(str(row.status)) ? 'at' : 'ok'}`}>{str(row.status) || '—'}</span> },
  ],
  detailTitle: row => str(row.assetId) || str(row.id),
  detailTag: row => str(row.id),
  detailMeta: row => `${str(row.countId) || 'No count'} · ${str(row.sites) || 'No site'}`,
  detail: row => [
    { label: 'Status', value: str(row.status) || '—' },
    { label: 'Found at', value: str(row.foundAt) || '—' },
    { label: 'Tag condition', value: str(row.tagCondition) || '—' },
    { label: 'Counted by', value: str(row.countedBy) || '—' },
    { label: 'Counted at', value: fmtDate(str(row.countedAt)) },
    { label: 'Count', value: str(row.countId) || '—' },
    { label: 'Notes', value: str(row.notes) || '—' },
  ],
};

export default function StockCountPage() {
  return <AssetListPage config={config} />;
}
