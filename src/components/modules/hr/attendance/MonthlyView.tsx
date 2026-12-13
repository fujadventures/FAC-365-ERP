'use client';
import { useMemo, useState } from 'react';
import type { AttendanceRecord, Employee, LeaveRequest } from '@/types';
import {
  addDaysISO, buildDayIndex, summarizeRange, employeeSummaries, hours, todayISO,
  type AttendancePolicy, type RangeSummary,
} from '@/lib/attendance';
import { exportPdf, exportXlsx, EmptyState, KpiCard, StackedLine, reportName, useAttIndex, ViewHeader } from './widgets';

const col = { padding: '6px 10px', textAlign: 'left' as const, fontSize: 10, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap' as const };
const cell = { padding: '6px 10px', fontSize: 11, fontVariantNumeric: 'tabular-nums' as const };

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const isoMonth = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
const monthBounds = (first: string): { from: string; to: string } => {
  const [y, m] = first.split('-').map(Number);
  const from = first;
  const to = `${y}-${String(m).padStart(2, '0')}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
  return { from, to };
};
const shiftMonth = (first: string, n: number): string => {
  const [y, m] = first.split('-').map(Number);
  return isoMonth(new Date(y, m - 1 + n, 1));
};

/** Monthly report: employee-day KPIs, department comparison, MoM trend. */
export default function MonthlyView({ rows, employees, leaves, policy, month, onMonthChange, deptNames, canCorrect }: {
  rows: AttendanceRecord[];
  employees: Employee[];
  leaves: LeaveRequest[];
  policy: AttendancePolicy;
  month: string;                  // 'YYYY-MM-01' first of the selected month
  onMonthChange: (isoMonthFirst: string) => void;
  deptNames: string[];
  canCorrect: boolean;
}) {
  const today = todayISO();
  const { from, to } = monthBounds(month);
  const index = useAttIndex(rows, employees, leaves, policy, from, to, today);
  const [dept, setDept] = useState('');
  const [q, setQ] = useState('');

  const whole = useMemo(() => summarizeRange(index, policy, from, to), [index, policy, from, to]);
  const emps = useMemo(() => {
    const list = employeeSummaries(index, from, to);
    let out = list;
    if (dept) out = out.filter(e => e.dept === dept);
    if (q) out = out.filter(e => `${e.name} ${e.empId}`.toLowerCase().includes(q.toLowerCase()));
    return out.sort((a, b) => (b.attendancePct || 0) - (a.attendancePct || 0));
  }, [index, from, to, dept, q]);

  const byDept = useMemo(() => {
    const map = new Map<string, { present: number; late: number; absent: number; leave: number; hours: number; pct: number; n: number }>();
    for (const e of employeeSummaries(index, from, to)) {
      const k = e.dept || '—';
      const s = map.get(k) || { present: 0, late: 0, absent: 0, leave: 0, hours: 0, pct: 0, n: 0 };
      s.present += e.presentDays + Math.round(e.halfDays * 0.5 * 10) / 10;
      s.late += e.lateDays;
      s.absent += e.absentDays;
      s.leave += e.leaveDays;
      s.hours += e.totalHours;
      s.pct += e.attendancePct;
      s.n++;
      map.set(k, s);
    }
    return [...map.entries()]
      .map(([name, s]) => ({ name, ...s, pct: s.n ? Math.round((s.pct / s.n) * 10) / 10 : 0, hours: Math.round(s.hours * 10) / 10 }))
      .sort((a, b) => b.pct - a.pct);
  }, [index, from, to]);

  /* Month-over-month trend: three consecutive months centred on / around the selection. */
  const momTrend = useMemo(() => {
    const labels: string[] = [];
    const present: number[] = []; const late: number[] = []; const absent: number[] = []; const leave: number[] = [];
    for (let i = -2; i <= 0; i++) {
      const f = shiftMonth(month, i);
      const b = monthBounds(f);
      const idx = buildDayIndex(rows, employees, leaves, policy, { today, scanRange: { from: b.from, to: b.to } });
      const s = summarizeRange(idx, policy, b.from, b.to);
      labels.push(MONTHS[Number(f.split('-')[1]) - 1].slice(0, 3));
      present.push(s.presentEmployeeDays);
      late.push(s.lateEmployeeDays);
      absent.push(s.absentEmployeeDays);
      leave.push(s.leaveEmployeeDays);
    }
    return { labels, present, late, absent, leave };
  }, [rows, employees, leaves, policy, month, today]);

  const exportRows = (): Record<string, string | number>[] => emps.map(e => ({
    Month: `${MONTHS[Number(month.split('-')[1]) - 1]} ${month.split('-')[0]}`,
    'Employee ID': e.empId, Employee: e.name, Department: e.dept,
    'Expected Days': e.expectedDays, 'Present Days': e.presentDays, 'Late Days': e.lateDays,
    'Absent Days': e.absentDays, 'Half Days': e.halfDays, 'Leave Days': e.leaveDays,
    'Worked Hours': e.totalHours, 'Overtime Hours': e.overtimeHours, 'Attendance %': e.attendancePct,
  }));

  return (
    <>
      <ViewHeader title="Monthly Attendance" subtitle={`${MONTHS[Number(month.split('-')[1]) - 1]} ${month.split('-')[0]} · employee-days — a single employee working 20 days counts as 20 days, not 1`} >
        <button className="btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} onClick={() => onMonthChange(shiftMonth(month, -1))}>← Prev</button>
        <select className="form-input" style={{ width: 120, fontSize: 12, padding: '4px 8px' }} value={Number(month.split('-')[1])} onChange={e => onMonthChange(isoMonth(new Date(Number(month.split('-')[0]), Number(e.target.value) - 1, 1)))}>
          {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <select className="form-input" style={{ width: 74, fontSize: 12, padding: '4px 8px' }} value={Number(month.split('-')[0])} onChange={e => onMonthChange(isoMonth(new Date(Number(e.target.value), Number(month.split('-')[1]) - 1, 1)))}>
          {Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - 4 + i).map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <button className="btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} onClick={() => onMonthChange(shiftMonth(month, 1))}>Next →</button>
        <select className="form-input" style={{ width: 140, fontSize: 12, padding: '4px 8px' }} value={dept} onChange={e => setDept(e.target.value)}>
          <option value="">All departments</option>
          {deptNames.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
        <input className="form-input" placeholder="Search employee…" style={{ width: 160, fontSize: 12, padding: '4px 8px' }} value={q} onChange={e => setQ(e.target.value)} />
        <button className="btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} disabled={!emps.length} onClick={() => exportXlsx(exportRows(), reportName('monthly', from, to))}>⭳ Excel</button>
        <button className="btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} disabled={!emps.length}
          onClick={() => { void exportPdf(
            [['Month', 'Month'], ['Employee ID', 'Employee ID'], ['Employee', 'Employee'], ['Department', 'Department'], ['Expected Days', 'Expected Days'], ['Present Days', 'Present Days'], ['Late Days', 'Late Days'], ['Absent Days', 'Absent Days'], ['Half Days', 'Half Days'], ['Leave Days', 'Leave Days'], ['Worked Hours', 'Worked Hours'], ['Overtime Hours', 'Overtime Hours'], ['Attendance %', 'Attendance %']]
              .map(([h, k]) => ({ header: h, key: k })),
            exportRows(), 'Monthly Attendance', `${MONTHS[Number(month.split('-')[1]) - 1]} ${month.split('-')[0]} · ${emps.length} employees`, reportName('monthly', from, to)); }}>
          ⭳ PDF
        </button>
      </ViewHeader>

      <div className="att-summary-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(128px, 1fr))', gap: 10, marginBottom: 14 }}>
        <KpiCard label="Present Employee-Days" value={whole.presentEmployeeDays} tone="teal" />
        <KpiCard label="Late Employee-Days" value={whole.lateEmployeeDays} tone="gold" />
        <KpiCard label="Absent Employee-Days" value={whole.absentEmployeeDays} tone="red" />
        <KpiCard label="Half-Day Records" value={whole.halfDayEmployeeDays} tone="indigo" />
        <KpiCard label="Approved Leave Days" value={whole.leaveEmployeeDays} tone="plum" />
        <KpiCard label="Total Working Hours" value={`${hours(whole.workMinutes)} h`} wide tone="ocean" />
        <KpiCard label="Overtime Hours" value={`${hours(whole.overtimeMinutes)} h`} wide tone="teal" />
        <KpiCard label="Attendance %" value={`${whole.attendancePct}%`} sub="of expected employee-days" wide tone="sand" />
      </div>

      <div className="att-analysis-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
        <div className="card" style={{ padding: 12 }}>
          <div className="card-title">Month-over-month trend</div>
          <StackedLine labels={momTrend.labels} series={[
            { name: 'Present days', color: '#2E6B4F', values: momTrend.present },
            { name: 'Late days', color: '#A85622', values: momTrend.late },
            { name: 'Absent days', color: '#A32A22', values: momTrend.absent },
            { name: 'Leave days', color: '#0A3E56', values: momTrend.leave },
          ]} />
        </div>
        <div className="card" style={{ padding: 12 }}>
          <div className="card-title">Department comparison (avg attendance %)</div>
          <div className="table-wrap" style={{ boxShadow: 'none', maxHeight: 220, overflow: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead><tr style={{ borderBottom: '2px solid var(--border)' }}>{['Department', 'Present', 'Late', 'Absent', 'Leave', 'Hours', 'Att %'].map(h => <th key={h} style={col}>{h}</th>)}</tr></thead>
              <tbody>
                {byDept.map(d => (
                  <tr key={d.name} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ ...cell, fontWeight: 600 }}>{d.name}</td>
                    <td style={cell}>{d.present}</td>
                    <td style={cell}>{d.late}</td>
                    <td style={cell}>{d.absent}</td>
                    <td style={cell}>{d.leave}</td>
                    <td style={cell}>{d.hours}</td>
                    <td style={cell}>{d.pct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="table-wrap">
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ borderBottom: '2px solid var(--border)' }}>
              {['Employee', 'ID', 'Department', 'Expected', 'Present', 'Late', 'Absent', 'Half', 'Leave', 'Pending CO', 'Hours', 'OT h', 'Att %'].map(h => <th key={h} style={col}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {emps.map(e => (
              <tr key={e.empId} style={{ borderBottom: '1px solid var(--border)' }}>
                <td style={{ ...cell, fontWeight: 600 }}>{e.name}</td>
                <td style={{ ...cell, color: 'var(--text-sub)' }}>{e.empId}</td>
                <td style={cell}>{e.dept || '—'}</td>
                <td style={cell}>{e.expectedDays}</td>
                <td style={cell}>{e.presentDays}</td>
                <td style={cell}>{e.lateDays}</td>
                <td style={cell}>{e.absentDays}</td>
                <td style={cell}>{e.halfDays}</td>
                <td style={cell}>{e.leaveDays}</td>
                <td style={{ ...cell, color: e.pendingCheckouts ? '#A85622' : undefined }}>{e.pendingCheckouts}</td>
                <td style={cell}>{e.totalHours}</td>
                <td style={cell}>{e.overtimeHours}</td>
                <td style={{ ...cell, fontWeight: 600 }}>{e.attendancePct}%</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!emps.length && <EmptyState title={`No attendance records for ${MONTHS[Number(month.split('-')[1]) - 1]} ${month.split('-')[0]}`} hint="Historical years are supported — pick an earlier year above." />}
      </div>
      {canCorrect && (
        <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 6 }}>
          Employee-day counts are derived from the shared attendance engine and update after any audited correction.
        </div>
      )}
    </>
  );
}
