'use client';

import { BadgeCheck, ClipboardCheck, Hourglass, Inbox, ShieldCheck, Wallet } from 'lucide-react';
import AssetListPage, { type ListConfig } from './AssetListPage';
import type { Kpi } from './AssetShell';
import { money, num, str, type AssetRow } from './types';

const typeLabel = (row: AssetRow) => str(row.type) === 'work-order' ? 'Work order' : str(row.type) === 'claim' ? 'Warranty claim' : str(row.type) === 'disposal' ? 'Disposal' : str(row.type);

const config: ListConfig = {
  icon: <Inbox size={26} />,
  title: 'My Approvals',
  sub: 'Assets · everything in Assets waiting for your decision — life-safety first',
  endpoint: '/api/assets/approvals',
  rows: data => (Array.isArray(data.items) ? (data.items as AssetRow[]) : []),
  searchLabel: 'Search approvals',
  searchKeys: row => `${str(row.title)} ${str(row.id)} ${typeLabel(row)} ${str(row.requestedBy)} ${str(row.stage)}`,
  note: 'Approvals stay inside Assets: supervisor first, then the Assets manager. Life-safety items are decided first.',
  filters: [
    { label: 'Type', get: row => typeLabel(row) },
    { label: 'Stage', get: row => str(row.stage) || '—' },
  ],
  tabs: [
    { id: 'disposal', label: 'Disposals', test: row => str(row.type) === 'disposal' },
    { id: 'wo', label: 'Work orders', test: row => str(row.type) === 'work-order' },
    { id: 'claims', label: 'Claims', test: row => str(row.type) === 'claim' },
  ],
  kpis: (rows): Kpi[] => [
    { label: 'Waiting', value: rows.length, foot: 'Decisions pending', icon: <Hourglass size={16} />, tone: rows.length ? 'at' : 'ok' },
    { label: 'Disposals', value: rows.filter(row => str(row.type) === 'disposal').length, foot: 'Register removals', icon: <ClipboardCheck size={16} /> },
    { label: 'Work orders', value: rows.filter(row => str(row.type) === 'work-order').length, foot: 'Faults to approve', icon: <BadgeCheck size={16} /> },
    { label: 'Warranty claims', value: rows.filter(row => str(row.type) === 'claim').length, foot: 'Cover to claim', icon: <ShieldCheck size={16} /> },
    { label: 'Value at stake', value: money(rows.reduce((sum, row) => sum + num(row.value), 0)), foot: 'Sum of the waiting items', icon: <Wallet size={16} /> },
    { label: 'Managers', value: [...new Set(rows.map(row => str(row.stage)).filter(Boolean))].length, foot: 'Stages in the chain', icon: <Inbox size={16} /> },
  ],
  columns: [
    { label: 'Item', render: row => <><b>{str(row.title) || str(row.id)}</b><div className="muted" style={{ fontSize: 12 }}>{str(row.id)}</div></> },
    { label: 'Type', render: row => typeLabel(row) },
    { label: 'Requested by', render: row => str(row.requestedBy) || '—' },
    { label: 'Stage', render: row => str(row.stage) === 'supervisor' ? 'Supervisor' : str(row.stage) === 'assets-manager' ? 'Assets manager' : str(row.stage) || '—' },
    { label: 'Value', render: row => num(row.value) ? money(num(row.value)) : '—' },
    { label: 'Status', render: row => <span className="pill at">Waiting</span> },
  ],
  detailTitle: row => str(row.title) || str(row.id),
  detailTag: row => str(row.id),
  detailMeta: row => `${typeLabel(row)} · ${str(row.stage) || 'supervisor'}`,
  detail: row => [
    { label: 'Type', value: typeLabel(row) },
    { label: 'Stage', value: str(row.stage) === 'supervisor' ? 'Supervisor' : str(row.stage) === 'assets-manager' ? 'Assets manager' : str(row.stage) || '—' },
    { label: 'Requested by', value: str(row.requestedBy) || '—' },
    { label: 'Value', value: num(row.value) ? money(num(row.value)) : '—' },
    { label: 'Record', value: str(row.id) },
  ],
};

export default function ApprovalsPage() {
  return <AssetListPage config={config} />;
}
