'use client';
import { useMemo } from 'react';
import type { ReactNode } from 'react';
import type { AttendanceRecord, Employee, LeaveRequest } from '@/types';
import {
  buildDayIndex, policyFromSettings, DEFAULT_POLICY,
  type AttendancePolicy, type DayDetail, type EffectiveStatus, type DayIndex,
} from '@/lib/attendance';

/* ───────────── policy loading from erp_settings (attend* keys) ───────────── */

export function useAttendancePolicy(
  settingsMap: Record<string, string> | null,
): AttendancePolicy {
  return useMemo(
    () => policyFromSettings(settingsMap || {}),
    [settingsMap],
  );
}

/* ───────────── day index for a window ───────────── */

export function useAttIndex(
  rows: AttendanceRecord[],
  employees: Employee[],
  leaves: LeaveRequest[],
  policy: AttendancePolicy,
  from: string,
  to: string,
  today: string,
): DayIndex {
  return useMemo(
    () => buildDayIndex(rows, employees, leaves, policy, { today, scanRange: { from, to } }),
    [rows, employees, leaves, policy, from, to, today],
  );
}

/* ───────────── status badge (colour + always visible text) ───────────── */

const STATUS_STYLE: Record<EffectiveStatus, { cls: string }> = {
  'Present': { cls: 'badge badge-green' },
  'Late': { cls: 'badge badge-gold' },
  'Half Day': { cls: 'badge badge-blue' },
  'Absent': { cls: 'badge badge-red' },
  'Pending Check-out': { cls: 'badge badge-burnt' },
  'On Leave': { cls: 'badge badge-gray' },
  'Public Holiday': { cls: 'badge badge-teal' },
  'Weekly Off': { cls: 'badge badge-gray' },
  'No Record Yet': { cls: 'badge badge-gray' },
};

export function AttBadge({ status, text }: { status: string; text?: string }) {
  const key = (status in STATUS_STYLE ? status : 'No Record Yet') as EffectiveStatus;
  // Display-status strings like "On Leave · Annual Leave", "Weekly Off · Worked"
  // or "Public Holiday · Worked" keep the extra part, styled by its base kind.
  const label = text ?? status;
  const base = status.startsWith('Public Holiday') ? 'Public Holiday'
    : status.startsWith('Weekly Off') ? 'Weekly Off'
    : status.startsWith('On Leave') ? 'On Leave'
    : key;
  return <span className={STATUS_STYLE[base as EffectiveStatus].cls}>{label}</span>;
}

/* ───────────── KPI card ───────────── */

const TONES: Record<string, string> = {
  ocean: '#005172', teal: '#2E6B4F', gold: '#A85622', red: '#A32A22',
  indigo: '#0A3E56', sand: '#C2A96B', slate: '#4D5F64', plum: '#7C3AED',
};

export function KpiCard({ label, value, sub, tone = 'ocean', wide }: {
  label: string; value: ReactNode; sub?: string; tone?: keyof typeof TONES | string; wide?: boolean;
}) {
  return (
    <div className="card-sm" data-inner-kpi style={{ borderTop: `3px solid ${TONES[tone] || tone}`, textAlign: 'center', padding: '10px 6px' }}>
      <div data-metric-value style={{ fontSize: wide ? 18 : 22, fontWeight: 700, color: TONES[tone] || tone, lineHeight: 1.1 }}>
        {value}
      </div>
      <div data-metric-label style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 2 }}>{label}</div>
      {sub ? <div style={{ fontSize: 9, color: 'var(--text-sub)', marginTop: 1 }}>{sub}</div> : null}
    </div>
  );
}

/* ───────────── tiny SVG charts (repo convention: hand-rolled, no libs) ───────────── */

export interface SeriesSpec { name: string; color: string; values: number[] }

export function GroupedBars({ labels, series, height = 150, max }: {
  labels: string[];
  series: SeriesSpec[];
  height?: number;
  max?: number;
}) {
  const W = Math.max(320, labels.length * 60 + 24);
  const top = Math.max(1, max ?? Math.max(1, ...series.flatMap(s => s.values)));
  const gridLines = 4;
  const chartH = height - 22;
  return (
    <div style={{ overflowX: 'auto' }}>
      <svg viewBox={`0 0 ${W} ${height}`} width="100%" style={{ minWidth: W, maxHeight: height }} role="img" aria-label="attendance chart">
        {series.map((s, si) => {
          const groupW = (W - 24) / Math.max(1, labels.length);
          const barW = Math.max(4, groupW / (series.length + 1.6));
          return s.values.map((v, i) => {
            const h = (v / top) * (chartH - 6);
            const x = 12 + (i * groupW) + (groupW / 2) - (barW * series.length) / 2 + (si * barW);
            return (
              <rect key={`${s.name}-${i}`} x={x} y={chartH - h} width={barW} height={h}
                fill={s.color} rx={2} />
            );
          });
        })}
        {Array.from({ length: gridLines + 1 }, (_, i) => {
          const y = (i / gridLines) * (chartH - 6);
          return <line key={i} x1={8} x2={W - 8} y1={y} y2={y} stroke="var(--border)" strokeWidth={0.5} />;
        })}
        {labels.map((l, i) => (
          <text key={l} x={12 + i * ((W - 24) / Math.max(1, labels.length)) + (W - 24) / Math.max(1, labels.length) / 2}
            y={height - 6} textAnchor="middle" fontSize={9} fill="var(--text-sub)">{l}</text>
        ))}
      </svg>
      <div style={{ display: 'flex', gap: 12, justifyContent: 'center', fontSize: 10, color: 'var(--text-sub)', marginTop: 2 }}>
        {series.map(s => (
          <span key={s.name} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: s.color, display: 'inline-block' }} />{s.name}
          </span>
        ))}
      </div>
    </div>
  );
}

export function StackedLine({ labels, series, height = 160 }: { labels: string[]; series: SeriesSpec[]; height?: number }) {
  const W = Math.max(320, labels.length * 46 + 30);
  const top = Math.max(1, ...series.flatMap(s => s.values));
  const chartH = height - 22;
  const points = (vals: number[]): string => vals
    .map((v, i) => {
      const x = 14 + (i * (W - 28)) / Math.max(1, labels.length - 1 || 1);
      const y = chartH - (v / top) * (chartH - 8);
      return `${x},${y}`;
    })
    .join(' ');
  return (
    <div style={{ overflowX: 'auto' }}>
      <svg viewBox={`0 0 ${W} ${height}`} width="100%" style={{ minWidth: W, maxHeight: height }} role="img" aria-label="trend chart">
        {Array.from({ length: 4 }, (_, i) => {
          const y = (i / 3) * (chartH - 8);
          return <line key={i} x1={10} x2={W - 10} y1={y} y2={y} stroke="var(--border)" strokeWidth={0.5} />;
        })}
        {series.map(s => (
          <g key={s.name}>
            <polyline points={points(s.values)} fill="none" stroke={s.color} strokeWidth={1.8} />
            {s.values.map((v, i) => {
              const x = 14 + (i * (W - 28)) / Math.max(1, labels.length - 1 || 1);
              const y = chartH - (v / top) * (chartH - 8);
              return <circle key={i} cx={x} cy={y} r={2.4} fill={s.color}>
                <title>{`${labels[i]}: ${s.name} — ${v}`}</title>
              </circle>;
            })}
          </g>
        ))}
        {labels.map((l, i) => (
          <text key={l + i} x={14 + (i * (W - 28)) / Math.max(1, labels.length - 1 || 1)}
            y={height - 6} textAnchor="middle" fontSize={9} fill="var(--text-sub)">{l}</text>
        ))}
      </svg>
      <div style={{ display: 'flex', gap: 12, justifyContent: 'center', fontSize: 10, color: 'var(--text-sub)' }}>
        {series.map(s => (
          <span key={s.name} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 10, height: 3, borderRadius: 2, background: s.color, display: 'inline-block' }} />{s.name}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ───────────── empty / error states ───────────── */

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="placeholder" style={{ padding: '18px 10px' }}>
      <div className="ph-title">{title}</div>
      {hint ? <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 4 }}>{hint}</div> : null}
    </div>
  );
}

export function ViewHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
      <div>
        <div className="section-label" style={{ margin: 0 }}>{title}</div>
        {subtitle ? <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 2 }}>{subtitle}</div> : null}
      </div>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>{children}</div>
    </div>
  );
}

/* ───────────── export helpers (xlsx / pdf share one row shape) ───────────── */

export async function exportXlsx(rows: Record<string, string | number>[], name: string): Promise<void> {
  const XLSX = await import('xlsx');
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Attendance');
  XLSX.writeFile(wb, `${name}.xlsx`);
}

export async function exportPdf(columns: { header: string; key: string }[], rows: Record<string, string | number>[], title: string, subtitle: string, name: string): Promise<void> {
  const { exportToPdf } = await import('@/lib/pdf-export');
  exportToPdf({ title, subtitle, columns, rows, filename: `${name}.pdf` });
}

export const reportName = (seed: string, from: string, to: string): string =>
  `attendance-${seed}-${from}${to && to !== from ? `_to_${to}` : ''}`;
