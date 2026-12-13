'use client';

import { BadgeCheck, CalendarX2, FileWarning, RefreshCw, ShieldCheck, Wallet } from 'lucide-react';
import AssetListPage, { type ListConfig } from './AssetListPage';
import type { Kpi } from './AssetShell';
import { daysUntil, fmtDate, money, num, str, type AssetRow } from './types';

const active = (row: AssetRow) => /active/i.test(str(row.status));
const expiring = (row: AssetRow) => {
  const left = daysUntil(str(row.endDate));
  return !Number.isNaN(left) && left >= 0 && left <= 60;
};
const expired = (row: AssetRow) => /expired/i.test(str(row.status)) || (!Number.isNaN(daysUntil(str(row.endDate))) && daysUntil(str(row.endDate)) < 0);

const config: ListConfig = {
  icon: <ShieldCheck size={26} />,
  title: 'Warranties & Contracts',
  sub: 'Assets · warranties, service contracts and the providers behind them — never pay for a repair that is covered',
  endpoint: '/api/assets/warranties?type=warranties',
  rows: data => (Array.isArray(data.items) ? (data.items as AssetRow[]) : []),
  searchLabel: 'Search warranties',
  searchKeys: row => `${str(row.assetName)} ${str(row.assetTag)} ${str(row.provider)} ${str(row.contractRef)} ${str(row.status)}`,
  note: 'Repair approval checks this cover first. A covered repair is claimed instead of paid, and the claim records what it saved.',
  filters: [
    { label: 'Status', get: row => str(row.status) },
    { label: 'Type', get: row => str(row.warrantyType) },
    { label: 'Provider', get: row => str(row.provider) },
  ],
  tabs: [
    { id: 'active', label: 'Active', test: active },
    { id: 'ending', label: 'Ending in 60 days', test: expiring },
    { id: 'expired', label: 'Expired', test: expired },
    { id: 'auto', label: 'Auto-renew', test: row => row.autoRenew === 1 || row.autoRenew === true },
  ],
  kpis: (rows): Kpi[] => [
    { label: 'Under warranty', value: rows.filter(active).length, foot: 'Cover in force', icon: <ShieldCheck size={16} /> },
    { label: 'Ending in 60 days', value: rows.filter(expiring).length, foot: 'Renew or extend', icon: <CalendarX2 size={16} />, tone: 'at' },
    { label: 'Expired', value: rows.filter(expired).length, foot: 'No cover left', icon: <FileWarning size={16} />, tone: 'cr' },
    { label: 'Cover value', value: money(rows.reduce((sum, row) => sum + num(row.cost), 0)), foot: 'Recorded contract cost', icon: <Wallet size={16} /> },
    { label: 'Auto-renew', value: rows.filter(row => row.autoRenew === 1 || row.autoRenew === true).length, foot: 'Renew without a reminder', icon: <RefreshCw size={16} /> },
    { label: 'Providers', value: [...new Set(rows.map(row => str(row.provider)).filter(Boolean))].length, foot: 'Distinct suppliers', icon: <BadgeCheck size={16} /> },
  ],
  columns: [
    { label: 'Asset', render: row => <><b>{str(row.assetName) || str(row.assetId)}</b><div className="muted" style={{ fontSize: 12 }}>{str(row.assetTag)}</div></> },
    { label: 'Provider', render: row => str(row.provider) || '—' },
    { label: 'Type', render: row => str(row.warrantyType) || '—' },
    { label: 'Contract', render: row => str(row.contractRef) || '—' },
    { label: 'Start', render: row => fmtDate(str(row.startDate)) },
    { label: 'End', render: row => fmtDate(str(row.endDate)) },
    { label: 'Cost', render: row => num(row.cost) ? money(num(row.cost)) : '—' },
    { label: 'Status', render: row => <span className={`pill ${expired(row) ? 'cr' : expiring(row) ? 'at' : active(row) ? 'ok' : 'nu'}`}>{str(row.status) || '—'}</span> },
  ],
  detailTitle: row => str(row.assetName) || str(row.assetId) || str(row.id),
  detailTag: row => str(row.contractRef) || str(row.id),
  detailMeta: row => `${str(row.provider) || 'No provider'} · ${str(row.warrantyType) || 'Warranty'}`,
  detail: row => [
    { label: 'Status', value: str(row.status) || '—' },
    { label: 'Start', value: fmtDate(str(row.startDate)) },
    { label: 'End', value: fmtDate(str(row.endDate)) },
    { label: 'Cost', value: num(row.cost) ? money(num(row.cost)) : '—' },
    { label: 'Reminder', value: num(row.renewalReminderDays) ? `${num(row.renewalReminderDays)} days before` : '—' },
    { label: 'Auto-renew', value: row.autoRenew === 1 || row.autoRenew === true ? 'Yes' : 'No' },
    { label: 'Coverage', value: str(row.coverageDetails) || '—' },
    { label: 'Terms', value: str(row.terms) || '—' },
  ],
};

export default function WarrantiesPage() {
  return <AssetListPage config={config} />;
}
