'use client';
import { useMemo, useState } from 'react';
import type { AttendanceRecord, Employee, LeaveRequest } from '@/types';
import {
  addDaysISO, summarizeRange, employeeSummaries, hours, todayISO, weekStartISO,
  DAYS, type AttendancePolicy, type RangeSummary,
} from '@/lib/attendance';
import { exportPdf, exportXlsx, EmptyState, GroupedBars, KpiCard, reportName, useAttIndex, ViewHeader } from './widgets';

const col = { padding: '6px 10px', textAlign: 'left' as const, fontSize: 12, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap' as const };
const cell = { padding: '6px 10px', fontSize: 12, fontVariantNumeric: 'tabular-nums' as const };

/** Weekly report: Mon–Sun window with per-day totals, trend and per-employee summary. */
export default function WeeklyView({ rows, employees, leaves, policy, weekOf, onWeekOfChange, deptNames, canCorrect }: {
  rows: AttendanceRecord[];
  employees: Employee[];
  leaves: LeaveRequest[];
  policy: AttendancePolicy;
  weekOf: string;                 // any date inside the target Mon–Sun week
  onWeekOfChange: (d: string) => void;
  deptNames: string[];
  canCorrect: boolean;
}) {
  const today = todayISO();
  const start = weekStartISO(weekOf);
  const end = addDaysISO(start, 6);
  const index = useAttIndex(rows, employees, leaves, policy, start, end, today);
  const [dept, setDept] = useState('');
  const [q, setQ] = useState('');

  const byDay = useMemo(() => {
    const days: { date: string; dow: string; s: RangeSummary }[] = [];
    for (let i = 0; i < 7; i++) {
      const d = addDaysISO(start, i);
      days.push({ date: d, dow: DAYS[(new Date(d + 'T00:00:00')).getDay()], s: summarizeRange(index, policy, d, d) });
    }
    return days;
  }, [index, policy, start]);

  const whole = useMemo(() => summarizeRange(index, policy, start, end), [index, policy, start, end]);
  const emps = useMemo(() => {
    const list = employeeSummaries(index, start, end);
    let out = list;
    if (dept) out = out.filter(e => e.dept === dept);
    if (q) out = out.filter(e => `${e.name} ${e.empId}`.toLowerCase().includes(q.toLowerCase()));
    return out;
  }, [index, start, end, dept, q]);
  const lateAlerts = emps.filter(e => e.lateDays > 0);
  const missingAlerts = emps.filter(e => e.pendingCheckouts > 0);

  const exportRows = (): Record<string, string | number>[] => {
    const daily: Record<string, string | number>[] = byDay.map(d => ({
      Date: d.date, Day: d.dow,
      Present: d.s.presentEmployeeDays, Late: d.s.lateEmployeeDays,
      Absent: d.s.absentEmployeeDays, 'Half Day': d.s.halfDayEmployeeDays,
      'On Leave': d.s.leaveEmployeeDays, 'Pending Check-out': d.s.pendingEmployeeDays,
      'Worked Hours': hours(d.s.workMinutes), 'Overtime Hours': hours(d.s.overtimeMinutes),
    }));
    const summary = listSummaryRows();
    return [...daily, {}, ...summary]; // blank row separates blocks
  };
  const listSummaryRows = (): Record<string, string | number>[] =>
    emps.map(e => ({
      'Employee ID': e.empId, Employee: e.name, Department: e.dept,
      'Expected Days': e.expectedDays, Present: e.presentDays, Late: e.lateDays,
      Absent: e.absentDays, 'Half Days': e.halfDays, Leave: e.leaveDays,
      'Worked Hours': e.totalHours, 'Overtime Hours': e.overtimeHours, 'Attendance %': e.attendancePct,
    }));

  return (
    <>
      <ViewHeader title="Weekly Attendance" subtitle={`${start} → ${end} · employee-days, not unique employees`}>
        <button className="btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} onClick={() => onWeekOfChange(addDaysISO(start, -7))}>← Prev</button>
        <input type="date" className="form-input" style={{ width: 150, fontSize: 12, padding: '4px 8px' }} value={weekOf} onChange={e => onWeekOfChange(e.target.value)} />
        <button className="btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} onClick={() => onWeekOfChange(addDaysISO(start, 7))}>Next →</button>
        <select className="form-input" style={{ width: 150, fontSize: 12, padding: '4px 8px' }} value={dept} onChange={e => setDept(e.target.value)}>
          <option value="">All departments</option>
          {deptNames.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
        <input className="form-input" placeholder="Search employee…" style={{ width: 160, fontSize: 12, padding: '4px 8px' }} value={q} onChange={e => setQ(e.target.value)} />
        <button className="btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} disabled={!emps.length} onClick={() => exportXlsx(exportRows(), reportName('weekly', start, end))}>⭳ Excel</button>
        <button className="btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} disabled={!emps.length}
          onClick={() => { void exportPdf(
            [['Employee ID', 'Employee ID'], ['Employee', 'Employee'], ['Department', 'Department'], ['Expected Days', 'Expected Days'], ['Present', 'Present'], ['Late', 'Late'], ['Absent', 'Absent'], ['Half Days', 'Half Days'], ['Leave', 'Leave'], ['Worked Hours', 'Worked Hours'], ['Overtime Hours', 'Overtime Hours'], ['Attendance %', 'Attendance %']]
              .map(([h, k]) => ({ header: h, key: k })),
            listSummaryRows(), 'Weekly Attendance', `${start} → ${end} · ${emps.length} employees`, reportName('weekly', start, end)); }}>
          ⭳ PDF
        </button>
      </ViewHeader>

      <div className="att-summary-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(128px, 1fr))', gap: 10, marginBottom: 14 }}>
        <KpiCard label="Present Employee-Days" value={whole.presentEmployeeDays} tone="teal" />
        <KpiCard label="Late Employee-Days" value={whole.lateEmployeeDays} tone="gold" />
        <KpiCard label="Absent Employee-Days" value={whole.absentEmployeeDays} tone="red" />
        <KpiCard label="Half-Day Records" value={whole.halfDayEmployeeDays} tone="indigo" />
        <KpiCard label="Approved Leave Days" value={whole.leaveEmployeeDays} tone="plum" />
        <KpiCard label="Pending Check-outs" value={whole.pendingEmployeeDays} tone="sand" />
        <KpiCard label="Working Hours" value={`${hours(whole.workMinutes)} h`} wide tone="ocean" />
        <KpiCard label="Approved Overtime" value={`${hours(whole.overtimeMinutes)} h`} wide tone="teal" />
      </div>

      <div className="att-analysis-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
        <div className="card" style={{ padding: 12 }}>
          <div className="card-title">Daily totals — employee-days</div>
          <div className="table-wrap" style={{ boxShadow: 'none' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ borderBottom: '2px solid var(--border)' }}>{['Day', 'Date', 'Present', 'Late', 'Absent', 'Half', 'Leave', 'Pending', 'Hours'].map(h => <th key={h} style={col}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {byDay.map(d => (
                  <tr key={d.date} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ ...cell, fontWeight: 600 }}>{d.dow}</td>
                    <td style={{ ...cell, color: 'var(--text-sub)' }}>{d.date.slice(5)}</td>
                    <td style={cell}>{d.s.presentEmployeeDays}</td>
                    <td style={cell}>{d.s.lateEmployeeDays}</td>
                    <td style={cell}>{d.s.absentEmployeeDays}</td>
                    <td style={cell}>{d.s.halfDayEmployeeDays}</td>
                    <td style={cell}>{d.s.leaveEmployeeDays}</td>
                    <td style={cell}>{d.s.pendingEmployeeDays}</td>
                    <td style={cell}>{hours(d.s.workMinutes)}</td>
                  </tr>
                ))}
                <tr style={{ borderTop: '2px solid var(--border)', fontWeight: 700 }}>
                  <td style={cell}>Week</td>
                  <td style={cell} />
                  <td style={cell}>{whole.presentEmployeeDays}</td>
                  <td style={cell}>{whole.lateEmployeeDays}</td>
                  <td style={cell}>{whole.absentEmployeeDays}</td>
                  <td style={cell}>{whole.halfDayEmployeeDays}</td>
                  <td style={cell}>{whole.leaveEmployeeDays}</td>
                  <td style={cell}>{whole.pendingEmployeeDays}</td>
                  <td style={cell}>{hours(whole.workMinutes)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <div className="card" style={{ padding: 12 }}>
          <div className="card-title">Weekly trend (employee-days)</div>
          <GroupedBars
            labels={byDay.map(d => d.dow)}
            series={[
              { name: 'Present', color: '#1F6E43', values: byDay.map(d => d.s.presentEmployeeDays) },
              { name: 'Late', color: '#A85622', values: byDay.map(d => d.s.lateEmployeeDays) },
              { name: 'Absent', color: '#A32A22', values: byDay.map(d => d.s.absentEmployeeDays) },
            ]}
          />
        </div>
      </div>

      {(lateAlerts.length || missingAlerts.length) > 0 && (
        <div style={{ background: 'rgba(168,86,34,0.08)', border: '1px solid rgba(168,86,34,0.4)', borderRadius: 10, padding: '8px 12px', fontSize: 12, color: 'var(--fac-accent)', marginBottom: 10 }}>
          ⚠ This week: {lateAlerts.length} employee(s) with late arrivals ({lateAlerts.reduce((s, e) => s + e.lateDays, 0)} occurrence(s)) · {missingAlerts.length} with missing check-out punches.
        </div>
      )}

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
        {!emps.length && <EmptyState title={`No attendance records for the week of ${start}`} hint="Punches sync every 15 minutes — try the previous week." />}
      </div>
      {canCorrect && (
        <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 6 }}>
          Corrections from the Daily or Calendar views recalculate this summary automatically.
        </div>
      )}
    </>
  );
}
