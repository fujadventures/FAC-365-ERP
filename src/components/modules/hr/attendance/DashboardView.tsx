'use client';
import { useMemo } from 'react';
import type { AttendanceRecord, Employee, LeaveRequest } from '@/types';
import {
  summarizeRange, employeeSummaries, hours, todayISO, addDaysISO, weekStartISO,
  type AttendancePolicy,
} from '@/lib/attendance';
import { AttBadge, EmptyState, GroupedBars, KpiCard, useAttIndex, ViewHeader } from './widgets';

/** Top dashboard: every figure derives from the same day-index as the views. */
export default function DashboardView({ rows, employees, leaves, policy, today, hideSummary = false }: {
  rows: AttendanceRecord[];
  employees: Employee[];
  leaves: LeaveRequest[];
  policy: AttendancePolicy;
  today: string;
  hideSummary?: boolean;
}) {
  const dayIndex = useAttIndex(rows, employees, leaves, policy, today, today, today);
  const trendFrom = addDaysISO(weekStartISO(today), 0);
  const weekIndex = useAttIndex(rows, employees, leaves, policy, trendFrom, addDaysISO(trendFrom, 6), today);

  const s = useMemo(() => summarizeRange(dayIndex, policy, today, today), [dayIndex, policy, today]);
  const active = employees.filter(e => String(e.status || 'Active') !== 'Inactive');
  const emps = useMemo(() => employeeSummaries(dayIndex, today, today), [dayIndex, today]);

  const trendWeek = useMemo(() => {
    const labels: string[] = [];
    const present: number[] = []; const late: number[] = []; const abs: number[] = [];
    for (let i = 0; i < 7; i++) {
      const d = addDaysISO(trendFrom, i);
      const ds = summarizeRange(weekIndex, policy, d, d);
      labels.push(d.slice(5));
      present.push(ds.presentEmployeeDays + ds.pendingEmployeeDays);
      late.push(ds.lateEmployeeDays);
      abs.push(ds.absentEmployeeDays);
    }
    return { labels, present, late, abs };
  }, [weekIndex, policy, trendFrom]);

  const alerts = emps.filter(e => e.pendingCheckouts > 0);
  const dayRows = (dayIndex.byDate.get(today) || []).filter(d => d.status !== 'Public Holiday' && d.status !== 'Weekly Off');

  return (
    <>
      <ViewHeader title="Attendance Dashboard" subtitle={`Real-time figures from recorded punches · ${today} · timezone ${policy.workStart}–${policy.workEnd}`}>
        <span className="badge badge-teal">live data</span>
      </ViewHeader>

      {!dayRows.length && !active.length ? <EmptyState title="No attendance data yet" hint="Records appear automatically when the device syncs." /> : null}

      {!hideSummary && (<div className="att-summary-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(128px, 1fr))', gap: 10, marginBottom: 14 }}>
        <KpiCard label="Total Active Employees" value={active.length} sub="all departments" tone="ocean" />
        <KpiCard label="Expected Employees Today" value={s.expectedEmployeeDays} sub={dayRows.length ? 'scheduled to work today' : 'no workday today'} tone="slate" />
        <KpiCard label="Present" value={s.presentEmployeeDays} sub="complete valid punch pair" tone="teal" />
        <KpiCard label="Late" value={s.lateEmployeeDays} sub="after grace period" tone="gold" />
        <KpiCard label="Absent" value={s.absentEmployeeDays} sub={s.absentEmployeeDays === 0 && dayRows.length ? 'day not finished — none marked yet' : 'after day end'} tone="red" />
        <KpiCard label="Half Day" value={s.halfDayEmployeeDays} tone="indigo" />
        <KpiCard label="On Leave" value={s.leaveEmployeeDays} tone="plum" />
        <KpiCard label="Pending Check-out" value={s.pendingEmployeeDays} sub="single punch so far" tone="sand" />
        <KpiCard label="Total Working Hours" value={`${hours(s.workMinutes)} h`} sub="today, valid punches only" wide tone="ocean" />
        <KpiCard label="Approved Overtime" value={`${hours(s.overtimeMinutes)} h`} sub="beyond standard hours" wide tone="teal" />
      </div>)}

      <div className="att-analysis-grid" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 14, alignItems: 'start' }}>
        <div className="card" style={{ padding: 12 }}>
          <div className="card-title">This week trend (Mon–Sun employee-days)</div>
          <GroupedBars
            labels={trendWeek.labels}
            series={[
              { name: 'Present + pending', color: '#2E6B4F', values: trendWeek.present },
              { name: 'Late', color: '#A85622', values: trendWeek.late },
              { name: 'Absent', color: '#A32A22', values: trendWeek.abs },
            ]}
          />
        </div>
        <div className="card" style={{ padding: 12, maxHeight: 300, overflow: 'auto' }}>
          <div className="card-title">Today at a glance ({dayRows.length} marked)</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {dayRows.slice(0, 40).map(d => (
              <div key={d.empId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, padding: '3px 4px', borderRadius: 6, background: 'var(--row-hover)' }}>
                <span style={{ fontWeight: 600 }}>{d.name}</span>
                <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span style={{ color: 'var(--text-sub)', fontSize: 12 }}>{d.checkIn || '—'} → {d.checkOut || '—'}</span>
                  <AttBadge status={d.displayStatus} />
                </span>
              </div>
            ))}
            {!dayRows.length && <EmptyState title={dayRows.length === 0 && active.length ? 'No punches recorded for today yet' : 'Nothing to show'} />}
            {alerts.length > 0 && (
              <div style={{ fontSize: 12, color: 'var(--fac-accent)', marginTop: 4 }}>
                ⚠ {alerts.length} employee(s) with a missing check-out punch this week.
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
