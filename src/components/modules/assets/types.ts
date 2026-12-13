/* Shared shapes and display rules for the Assets pages.
   The register rows are raw `assets` rows from the server, so the extra Phase 1
   columns (healthScore, useLimit, meterType, …) are read defensively. */

export type AssetRow = Record<string, unknown>;

export const str = (value: unknown): string => (value === null || value === undefined ? '' : String(value));
export const num = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

export const money = (value: number): string => 'AED ' + Math.round(value).toLocaleString('en-GB');

export const shortMoney = (value: number): string => {
  if (value >= 1_000_000) return 'AED ' + (value / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (value >= 10_000) return 'AED ' + Math.round(value / 1000) + 'K';
  return money(value);
};

export const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]!.toUpperCase())
    .join('') || '—';

const CONDITION_HEALTH: Record<string, number> = { Excellent: 95, Good: 82, Fair: 60, 'Needs Repair': 45, Worn: 50, Poor: 30, Damaged: 12 };

export function healthOf(row: AssetRow): number {
  const stored = num(row.healthScore);
  if (stored > 0) return Math.min(100, stored);
  return CONDITION_HEALTH[str(row.condition)] ?? 70;
}

/** The five statuses the approved design uses, mapped from the register's own
    statuses (never renamed in the database). */
export const DESIGN_STATUSES = ['In service', 'Issued', 'Under repair', 'Quarantined', 'In storage'] as const;
export type DesignStatus = (typeof DESIGN_STATUSES)[number];

export function displayStatus(row: AssetRow): DesignStatus | 'Retired' | 'Lost' | 'Disposed' {
  if (str(row.quarantineStatus) === 'quarantined') return 'Quarantined';
  const status = str(row.status);
  switch (status) {
    case 'Active':
    case 'In service': return 'In service';
    case 'Issued':
    case 'On Loan': return 'Issued';
    case 'In Maintenance':
    case 'Under repair': return 'Under repair';
    case 'Quarantined':
    case 'Lost': return status === 'Lost' ? 'Lost' : 'Quarantined';
    case 'Available':
    case 'In storage':
    case 'In stock': return 'In storage';
    case 'Disposed': return 'Disposed';
    case 'Retired': return 'Retired';
    default: return 'In storage';
  }
}

export function statusClass(status: string): string {
  switch (status) {
    case 'In service': return 'ok';
    case 'Issued': return 'in';
    case 'Under repair': return 'at';
    case 'Quarantined':
    case 'Lost': return 'cr';
    default: return 'nu';
  }
}

export function isLifeSafety(row: AssetRow): boolean {
  if (row.isLifeSafety === true || row.isLifeSafety === 1 || str(row.isLifeSafety) === '1') return true;
  return /life[- ]safety|adventure - safety|safety/i.test(str(row.cat));
}

export function isFleet(row: AssetRow): boolean {
  return /boat|vehicle|fleet|car\b|truck|jet ?ski|kayak|generator/i.test(`${str(row.cat)} ${str(row.name)}`);
}

export function useOrMeter(row: AssetRow): string {
  const meter = str(row.meterType);
  const value = num(row.meterValue);
  const uses = num(row.usageCount);
  if (meter === 'uses' || (!meter && uses)) return `${Math.round(value || uses).toLocaleString('en-GB')} uses`;
  if (meter === 'engine_hours' || meter === 'hours') return `${Math.round(value).toLocaleString('en-GB')} engine h`;
  if (meter === 'km') return `${Math.round(value).toLocaleString('en-GB')} km`;
  if (meter && value) return `${Math.round(value).toLocaleString('en-GB')} ${meter.replace(/_/g, ' ')}`;
  if (row.useLimit) return `${uses.toLocaleString('en-GB')} / ${num(row.useLimit).toLocaleString('en-GB')} uses`;
  return '—';
}

export function nextServiceOf(row: AssetRow): string {
  const date = str(row.nextMaint);
  if (!date) return '—';
  const day = date.slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  if (day < today) return `overdue ${day}`;
  return day;
}

/** Acquisition date, used by the reporting period and fiscal year scopes. */
export function acquiredAt(row: AssetRow): string {
  return str(row.purchaseDate).slice(0, 10);
}

export type Period = 'all' | 'month' | 'quarter' | 'year';
export const PERIODS: { value: Period; label: string }[] = [
  { value: 'all', label: 'All time' },
  { value: 'month', label: 'This month' },
  { value: 'quarter', label: 'This quarter' },
  { value: 'year', label: 'This year' },
];

export function periodStart(period: Period, from = new Date()): string {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  if (period === 'month') d.setUTCDate(1);
  if (period === 'quarter') d.setUTCMonth(Math.floor(d.getUTCMonth() / 3) * 3, 1);
  if (period === 'year') d.setUTCMonth(0, 1);
  if (period === 'all') return '0000-01-01';
  return d.toISOString().slice(0, 10);
}

export function inScope(row: AssetRow, period: Period, year: string): boolean {
  const date = acquiredAt(row);
  if (year !== 'all' && date && !date.startsWith(year)) return false;
  if (period === 'all') return true;
  if (!date) return false;
  return date >= periodStart(period);
}

export function purchaseYears(rows: AssetRow[]): string[] {
  const years = new Set<string>();
  for (const row of rows) {
    const year = acquiredAt(row).slice(0, 4);
    if (year) years.add(year);
  }
  return [...years].sort((a, b) => b.localeCompare(a));
}

export function fmtDate(value: string): string {
  if (!value) return '—';
  const date = new Date(value.slice(0, 10) + 'T00:00:00Z');
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function daysUntil(value: string): number {
  const date = Date.parse(value.slice(0, 10) + 'T00:00:00Z');
  if (Number.isNaN(date)) return NaN;
  const today = Date.parse(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
  return Math.round((date - today) / 86_400_000);
}
