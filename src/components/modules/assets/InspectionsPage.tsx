'use client';

import { AlertTriangle, CheckCircle2, ClipboardCheck, ClipboardX, ShieldAlert, Timer } from 'lucide-react';
import AssetListPage, { type ListConfig } from './AssetListPage';
import type { Kpi } from './AssetShell';
import { daysUntil, fmtDate, num, str, type AssetRow } from './types';

const today = () => new Date().toISOString().slice(0, 10);
const month = () => today().slice(0, 7);
const failed = (row: AssetRow) => /fail/i.test(str(row.status));
const passed = (row: AssetRow) => /pass/i.test(str(row.status));

const config: ListConfig = {
  icon: <ClipboardCheck size={26} />,
  title: 'Inspections',
  sub: 'Assets · checklist on the phone, a photo for every item; a fail quarantines the asset and opens a work order',
  endpoint: '/api/assets/inspections',
  rows: data => (Array.isArray(data.items) ? (data.items as AssetRow[]) : []),
  searchLabel: 'Search inspections',
  searchKeys: row => `${str(row.assetName)} ${str(row.assetId)} ${str(row.inspector)} ${str(row.status)} ${str(row.findings)}`,
  note: 'A failed inspection opens a work order. Life-safety gear is quarantined at the same time and cannot be issued until it passes again.',
  filters: [
    { label: 'Status', get: row => str(row.status) },
    { label: 'Condition', get: row => str(row.condition) },
  ],
  tabs: [
    { id: 'due', label: 'Due this week', test: row => { const left = daysUntil(str(row.nextInspection)); return !Number.isNaN(left) && left >= 0 && left <= 7; } },
    { id: 'failed', label: 'Failed', test: failed },
    { id: 'overdue', label: 'Overdue', test: row => /overdue|missed/i.test(str(row.status)) },
    { id: 'passed', label: 'Passed', test: passed },
  ],
  kpis: (rows): Kpi[] => {
    const scored = rows.filter(row => num(row.score) > 0);
    return [
      { label: 'Due this week', value: rows.filter(row => { const left = daysUntil(str(row.nextInspection)); return !Number.isNaN(left) && left >= 0 && left <= 7; }).length, foot: 'Next inspection falls in 7 days', icon: <Timer size={16} />, tone: 'at' },
      { label: 'Failed', value: rows.filter(failed).length, foot: 'Opened a work order', icon: <ClipboardX size={16} />, tone: 'cr' },
      { label: 'Failed this month', value: rows.filter(row => failed(row) && str(row.date).slice(0, 7) === month()).length, foot: 'Current month', icon: <AlertTriangle size={16} />, tone: 'cr' },
      { label: 'Missed', value: rows.filter(row => /missed/i.test(str(row.status)) || row.missed === 1 || row.missed === true).length, foot: 'Quarantines life-safety gear', icon: <ShieldAlert size={16} />, tone: 'at' },
      { label: 'Passed', value: rows.filter(passed).length, foot: 'Cleared for use', icon: <CheckCircle2 size={16} /> },
      { label: 'Average score', value: scored.length ? `${Math.round(scored.reduce((sum, row) => sum + num(row.score), 0) / scored.length)}%` : '—', foot: 'Checklist score', icon: <ClipboardCheck size={16} /> },
    ];
  },
  columns: [
    { label: 'Inspection', render: row => <><b>{str(row.id)}</b><div className="muted" style={{ fontSize: 12 }}>{str(row.findings) || 'No findings recorded'}</div></> },
    { label: 'Asset', render: row => <>{str(row.assetName) || str(row.assetId) || '—'}<div className="muted" style={{ fontSize: 12 }}>{str(row.assetId)}</div></> },
    { label: 'Inspector', render: row => str(row.inspector) || '—' },
    { label: 'Date', render: row => fmtDate(str(row.date)) },
    { label: 'Condition', render: row => str(row.condition) || '—' },
    { label: 'Score', render: row => num(row.score) ? `${num(row.score)}%` : '—' },
    { label: 'Next', render: row => fmtDate(str(row.nextInspection)) },
    { label: 'Status', render: row => <span className={`pill ${failed(row) ? 'cr' : passed(row) ? 'ok' : 'at'}`}>{str(row.status) || '—'}</span> },
  ],
  detailTitle: row => str(row.assetName) || str(row.assetId) || str(row.id),
  detailTag: row => str(row.id),
  detailMeta: row => `${str(row.inspector) || 'No inspector'} · ${fmtDate(str(row.date))}`,
  detail: row => [
    { label: 'Status', value: str(row.status) || '—' },
    { label: 'Condition', value: str(row.condition) || '—' },
    { label: 'Score', value: num(row.score) ? `${num(row.score)}%` : '—' },
    { label: 'Next inspection', value: fmtDate(str(row.nextInspection)) },
    { label: 'Action taken', value: str(row.action) || '—' },
    { label: 'Findings', value: str(row.findings) || '—' },
  ],
};

export default function InspectionsPage() {
  return <AssetListPage config={config} />;
}
