'use client';

import { Banknote, CheckCircle2, Clock3, FileX2, Recycle, Trash2 } from 'lucide-react';
import AssetListPage, { type ListConfig } from './AssetListPage';
import type { Kpi } from './AssetShell';
import { fmtDate, money, num, str, type AssetRow } from './types';

const year = () => new Date().toISOString().slice(0, 4);

const config: ListConfig = {
  icon: <Trash2 size={26} />,
  title: 'Disposal',
  sub: 'Assets · retire assets that are worn out, lost or no longer needed — approved by the Assets manager with photo proof',
  endpoint: '/api/assets/disposal',
  rows: data => (Array.isArray(data.items) ? (data.items as AssetRow[]) : []),
  searchLabel: 'Search disposals',
  searchKeys: row => `${str(row.id)} ${str(row.assetId)} ${str(row.reason)} ${str(row.method)} ${str(row.status)}`,
  note: 'Supervisor first, then the Assets manager. Nothing leaves the register until both have decided and the disposal is recorded.',
  filters: [
    { label: 'Status', get: row => str(row.status) },
    { label: 'Method', get: row => str(row.method) },
  ],
  tabs: [
    { id: 'waiting', label: 'Waiting', test: row => str(row.status) === 'Requested' },
    { id: 'approved', label: 'Approved', test: row => str(row.status) === 'Approved' },
    { id: 'disposed', label: 'Disposed', test: row => str(row.status) === 'Disposed' },
    { id: 'rejected', label: 'Rejected', test: row => str(row.status) === 'Rejected' },
  ],
  kpis: (rows): Kpi[] => [
    { label: 'Waiting', value: rows.filter(row => str(row.status) === 'Requested').length, foot: 'Supervisor or manager', icon: <Clock3 size={16} />, tone: 'at' },
    { label: 'Approved', value: rows.filter(row => str(row.status) === 'Approved').length, foot: 'Ready to record', icon: <CheckCircle2 size={16} /> },
    { label: 'Disposed this year', value: rows.filter(row => str(row.status) === 'Disposed' && str(row.disposedAt).slice(0, 4) === year()).length, foot: 'Out of the register', icon: <Recycle size={16} /> },
    { label: 'Recovered', value: money(rows.reduce((sum, row) => sum + num(row.saleValue), 0)), foot: 'Sale value on record', icon: <Banknote size={16} /> },
    { label: 'Rejected', value: rows.filter(row => str(row.status) === 'Rejected').length, foot: 'Stayed in service', icon: <FileX2 size={16} />, tone: 'cr' },
    { label: 'Requests', value: rows.length, foot: 'Every disposal filed', icon: <Trash2 size={16} /> },
  ],
  columns: [
    { label: 'Disposal', render: row => <><b>{str(row.id)}</b><div className="muted" style={{ fontSize: 12 }}>{str(row.reason) || 'No reason recorded'}</div></> },
    { label: 'Asset', render: row => str(row.assetId) || '—' },
    { label: 'Method', render: row => str(row.method) || '—' },
    { label: 'Sale value', render: row => num(row.saleValue) ? money(num(row.saleValue)) : '—' },
    { label: 'Requested by', render: row => str(row.requestedBy) || '—' },
    { label: 'Stage', render: row => str(row.stage) === 'supervisor' ? 'Supervisor' : str(row.stage) === 'assets-manager' ? 'Assets manager' : str(row.stage) || '—' },
    { label: 'Status', render: row => <span className={`pill ${/disposed|approved/i.test(str(row.status)) ? 'ok' : /rejected/i.test(str(row.status)) ? 'cr' : 'at'}`}>{str(row.status) || '—'}</span> },
  ],
  detailTitle: row => `Disposal · ${str(row.assetId) || str(row.id)}`,
  detailTag: row => str(row.id),
  detailMeta: row => `${str(row.method) || 'No method'} · ${str(row.status) || 'Requested'}`,
  detail: row => [
    { label: 'Status', value: str(row.status) || '—' },
    { label: 'Stage', value: str(row.stage) || '—' },
    { label: 'Reason', value: str(row.reason) || '—' },
    { label: 'Method', value: str(row.method) || '—' },
    { label: 'Sale value', value: num(row.saleValue) ? money(num(row.saleValue)) : '—' },
    { label: 'Requested by', value: str(row.requestedBy) || '—' },
    { label: 'Approved by', value: str(row.approvedBy) || '—' },
    { label: 'Approved at', value: fmtDate(str(row.approvedAt)) },
    { label: 'Disposed at', value: fmtDate(str(row.disposedAt)) },
    { label: 'Explanation', value: str(row.explanation) || '—' },
  ],
};

export default function DisposalPage() {
  return <AssetListPage config={config} />;
}
