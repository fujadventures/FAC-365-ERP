'use client';

import { CalendarCheck, CalendarClock, Gauge, PauseCircle, PlayCircle, Timer } from 'lucide-react';
import AssetListPage, { type ListConfig } from './AssetListPage';
import type { Kpi } from './AssetShell';
import { daysUntil, fmtDate, num, str, type AssetRow } from './types';

const plans = (data: Record<string, unknown>): AssetRow[] => {
  const items = Array.isArray(data.items) ? (data.items as AssetRow[]) : [];
  const links = Array.isArray(data.links) ? (data.links as AssetRow[]) : [];
  return items.map(plan => ({
    ...plan,
    assets: links.filter(link => str(link.planId) === str(plan.id)).map(link => str(link.assetId)),
  }));
};

const due = (row: AssetRow, days: number) => {
  const left = daysUntil(str(row.nextDue));
  return !Number.isNaN(left) && left >= 0 && left <= days;
};

const trigger = (row: AssetRow) =>
  str(row.triggerType) === 'days' ? 'Calendar' : str(row.triggerType) === 'uses' ? 'Uses' : str(row.triggerType) === 'km' ? 'Kilometres' : 'Engine hours';

const config: ListConfig = {
  icon: <CalendarCheck size={26} />,
  title: 'Maintenance Plans',
  sub: 'Assets · planned care by date, engine hours, km or number of uses — work orders are made automatically',
  endpoint: '/api/assets/maintenance',
  rows: plans,
  searchLabel: 'Search maintenance plans',
  searchKeys: row => `${str(row.name)} ${str(row.assignedTo)} ${str(row.status)} ${(row.assets as string[] | undefined)?.join(' ') ?? ''}`,
  note: 'When a plan comes due it raises a work order automatically. Paused plans are skipped by that run.',
  filters: [
    { label: 'Status', get: row => str(row.status) },
    { label: 'Trigger', get: row => trigger(row) },
  ],
  tabs: [
    { id: 'due', label: 'Due this week', test: row => due(row, 7) },
    { id: 'overdue', label: 'Overdue', test: row => { const left = daysUntil(str(row.nextDue)); return !Number.isNaN(left) && left < 0; } },
    { id: 'running', label: 'Running', test: row => str(row.status) !== 'Paused' },
    { id: 'paused', label: 'Paused', test: row => str(row.status) === 'Paused' },
  ],
  kpis: (rows): Kpi[] => [
    { label: 'Due in 7 days', value: rows.filter(row => due(row, 7)).length, foot: 'Calendar triggers', icon: <CalendarClock size={16} />, tone: 'at' },
    { label: 'Overdue', value: rows.filter(row => { const left = daysUntil(str(row.nextDue)); return !Number.isNaN(left) && left < 0; }).length, foot: 'Past the next due date', icon: <Timer size={16} />, tone: 'cr' },
    { label: 'Running plans', value: rows.filter(row => str(row.status) !== 'Paused').length, foot: 'Eligible for the due run', icon: <PlayCircle size={16} /> },
    { label: 'Paused', value: rows.filter(row => str(row.status) === 'Paused').length, foot: 'Skipped until resumed', icon: <PauseCircle size={16} /> },
    { label: 'Assets covered', value: [...new Set(rows.flatMap(row => (row.assets as string[] | undefined) ?? []))].length, foot: 'Linked to a plan', icon: <Gauge size={16} /> },
    { label: 'Next due', value: (() => { const upcoming = rows.map(row => str(row.nextDue)).filter(Boolean).sort(); return upcoming[0] ? fmtDate(upcoming[0]) : '—'; })(), foot: 'Soonest calendar trigger', icon: <CalendarCheck size={16} /> },
  ],
  columns: [
    { label: 'Plan', render: row => <><b>{str(row.name)}</b><div className="muted" style={{ fontSize: 12 }}>{str(row.id)}</div></> },
    { label: 'Trigger', render: row => trigger(row) },
    { label: 'Every', render: row => `${num(row.interval).toLocaleString('en-GB')} ${str(row.triggerType) === 'days' ? 'days' : str(row.triggerType) || 'days'}` },
    { label: 'Assets', render: row => String((row.assets as string[] | undefined)?.length ?? 0) },
    { label: 'Assigned', render: row => str(row.assignedTo) || 'Unassigned' },
    { label: 'Last done', render: row => fmtDate(str(row.lastDone)) },
    { label: 'Next due', render: row => fmtDate(str(row.nextDue)) },
    { label: 'Status', render: row => <span className={`pill ${str(row.status) === 'Paused' ? 'nu' : due(row, 7) ? 'at' : 'ok'}`}>{str(row.status) || 'On track'}</span> },
  ],
  detailTitle: row => str(row.name) || str(row.id),
  detailTag: row => str(row.id),
  detailMeta: row => `${trigger(row)} · every ${num(row.interval)} ${str(row.triggerType) || 'days'}`,
  detail: row => [
    { label: 'Status', value: str(row.status) || 'On track' },
    { label: 'Assigned to', value: str(row.assignedTo) || 'Unassigned' },
    { label: 'Applies to', value: str(row.appliesTo) || '—' },
    { label: 'Interval', value: `${num(row.interval)} ${str(row.triggerType) || 'days'}` },
    { label: 'Warn before', value: num(row.warnBefore) ? `${num(row.warnBefore)}` : '—' },
    { label: 'Last done', value: fmtDate(str(row.lastDone)) },
    { label: 'Next due', value: fmtDate(str(row.nextDue)) },
    { label: 'Assets linked', value: String((row.assets as string[] | undefined)?.length ?? 0) },
  ],
};

export default function MaintenancePage() {
  return <AssetListPage config={config} />;
}
