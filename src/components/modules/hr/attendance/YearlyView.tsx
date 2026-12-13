'use client';
import { useMemo, useState } from 'react';
import type { AttendanceRecord, Employee, LeaveRequest } from '@/types';
import {
  buildDayIndex, summarizeRange, employeeSummaries, employeeHistory, hours, todayISO,
  type AttendancePolicy,
} from '@/lib/attendance';
import { AttBadge, exportPdf, exportXlsx, EmptyState, GroupedBars, StackedLine, KpiCard, reportName, ViewHeader } from './widgets';

const col = { padding: '6px 10px', textAlign: 'left' as const, fontSize: 10, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap' as const };
const cell = { padding: '6px 10px', fontSize: 11, fontVariantNumeric: 'tabular-nums' as const };
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const yearBounds = (y: number): { from: string; to: string } => ({ from: `${y}-01-01`, to: `${y}-12-31` });
const monthBounds = (y: number, m: number): { from: string; to: string } => ({
  from: `${y}-${String(m + 1).padStart(2, '0')}-01`,
  to: `${y}-${String(m + 1).padStart(2, '0')}-${String(new Date(y, m + 1, 0).getDate()).padStart(2, '0')}`,
});
const daysInMonth = (y: number, m: number): number => new Date(y, m + 1, 0).getDate();

/** Annual HR reporting: full-year KPIs, monthly trends, per-employee drill-down. */
export default function YearlyView({ rows, employees, leaves, policy, year, onYearChange, deptNames, canCorrect }: {
  rows: AttendanceRecord[];
  employees: Employee[];
  leaves: LeaveRequest[];
  policy: AttendancePolicy;
  year: number;
  onYearChange: (y: number) => void;
  deptNames: string[];
  canCorrect: boolean;
}) {
  const today = todayISO();
  const { from, to } = yearBounds(year);
  const index = useMemo(
    () => buildDayIndex(rows, employees, leaves, policy, { today, scanRange: { from, to } }),
    [rows, employees, leaves, policy, today, from, to],
  );
  const [dept, setDept] = useState('');
  const [q, setQ] = useState('');
  const [drill, setDrill] = useState<string>('');   // empId for the annual history panel

  const whole = useMemo(() => summarizeRange(index, policy, from, to), [index, policy, from, to]);
  const allEmps = useMemo(() => employeeSummaries(index, from, to), [index, from, to]);
  const activeCount = employees.filter(e => String(e.status || 'Active') !== 'Inactive').length;

  const emps = useMemo(() => {
    let out = allEmps;
    if (dept) out = out.filter(e => e.dept === dept);
    if (q) out = out.filter(e => `${e.name} ${e.empId}`.toLowerCase().includes(q.toLowerCase()));
    return out;
  }, [allEmps, dept, q]);

  /* Monthly series: 12 separate summarize calls over the same index. */
  const byMonth = useMemo(() => {
    const out: { label: string; s: ReturnType<typeof summarizeRange> }[] = [];
    for (let m = 0; m < 12; m++) {
      const b = monthBounds(year, m);
      out.push({ label: MONTH_LABELS[m], s: summarizeRange(index, policy, b.from, b.to) });
    }
    return out;
  }, [index, policy, year]);

  const byDept = useMemo(() => {
    const map = new Map<string, { n: number; pct: number; present: number; absent: number; hours: number; ot: number }>();
    for (const e of allEmps) {
      const k = e.dept || '—';
      const s = map.get(k) || { n: 0, pct: 0, present: 0, absent: 0, hours: 0, ot: 0 };
      s.n++; s.pct += e.attendancePct; s.present += e.presentDays + e.lateDays; s.absent += e.absentDays;
      s.hours += e.totalHours; s.ot += e.overtimeHours;
      map.set(k, s);
    }
    return [...map.entries()]
      .map(([name, s]) => ({ name, n: s.n, pct: s.n ? Math.round((s.pct / s.n) * 10) / 10 : 0, present: s.present, absent: s.absent, hours: Math.round(s.hours), ot: Math.round(s.ot * 10) / 10 }))
      .sort((a, b) => b.pct - a.pct);
  }, [allEmps]);

  const drillEmp = emps.find(e => e.empId === drill) || allEmps.find(e => e.empId === drill);
  const drillHistory = useMemo(
    () => (drill ? employeeHistory(index, drill, from, to) : []),
    [index, drill, from, to],
  );

  const exportRows = (): Record<string, string | number>[] => emps.map(e => ({
    Year: year, 'Generated On': new Date().toISOString().slice(0, 10),
    'Employee ID': e.empId, Employee: e.name, Department: e.dept,
    'Working Days Expected': e.expectedDays, 'Present Days': e.presentDays, 'Late Days': e.lateDays,
    'Absent Days': e.absentDays, 'Half Days': e.halfDays, 'Approved Leave Days': e.leaveDays,
    'Total Working Hours': e.totalHours, 'Approved Overtime Hours': e.overtimeHours, 'Attendance %': e.attendancePct,
  }));

  return (
    <>
      <ViewHeader
        title="Yearly Attendance"
        subtitle={`${year} annual report · generated ${new Date().toISOString().slice(0, 10)}${dept ? ` · ${dept}` : ''}${q ? ` · filter "${q}"` : ''} · employee-days`}
      >
        <button className="btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} onClick={() => onYearChange(year - 1)}>← {year - 1}</button>
        <select className="form-input" style={{ width: 90, fontSize: 12, padding: '4px 8px' }} value={year} onChange={e => onYearChange(Number(e.target.value))}>
          {Array.from({ length: 7 }, (_, i) => new Date().getFullYear() - 6 + i + 1).filter(y => y <= new Date().getFullYear()).map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <button className="btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} onClick={() => onYearChange(year + 1)} disabled={year >= new Date().getFullYear()}>Next →</button>
        <select className="form-input" style={{ width: 150, fontSize: 12, padding: '4px 8px' }} value={dept} onChange={e => setDept(e.target.value)}>
          <option value="">All departments</option>
          {deptNames.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
        <input className="form-input" placeholder="Search employee…" style={{ width: 160, fontSize: 12, padding: '4px 8px' }} value={q} onChange={e => setQ(e.target.value)} />
        <button className="btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} disabled={!emps.length} onClick={() => exportXlsx(exportRows(), reportName('yearly', `${year}-01-01`, `${year}-12-31`))}>⭳ Excel</button>
        <button className="btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} disabled={!emps.length}
          onClick={() => { void exportPdf(
            [['Year', 'Year'], ['Generated On', 'Generated On'], ['Employee ID', 'Employee ID'], ['Employee', 'Employee'], ['Department', 'Department'], ['Expected Days', 'Working Days Expected'], ['Present Days', 'Present Days'], ['Late Days', 'Late Days'], ['Absent Days', 'Absent Days'], ['Half Days', 'Half Days'], ['Leave Days', 'Approved Leave Days'], ['Hours', 'Total Working Hours'], ['OT Hours', 'Approved Overtime Hours'], ['Attendance %', 'Attendance %']]
              .map(([h, k]) => ({ header: h, key: k })),
            exportRows(), 'Yearly Attendance', `${year} · generated ${new Date().toISOString().slice(0, 10)} · ${emps.length} employees`, reportName('yearly', `${year}-01-01`, `${year}-12-31`)); }}>
          ⭳ PDF
        </button>
      </ViewHeader>

      <div className="att-summary-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(128px, 1fr))', gap: 10, marginBottom: 14 }}>
        <KpiCard label="Active Employees" value={activeCount} sub="current payroll" tone="ocean" />
        <KpiCard label="Present Employee-Days" value={whole.presentEmployeeDays} tone="teal" />
        <KpiCard label="Late Employee-Days" value={whole.lateEmployeeDays} tone="gold" />
        <KpiCard label="Absent Employee-Days" value={whole.absentEmployeeDays} tone="red" />
        <KpiCard label="Half-Day Records" value={whole.halfDayEmployeeDays} tone="indigo" />
        <KpiCard label="Approved Leave Days" value={whole.leaveEmployeeDays} tone="plum" />
        <KpiCard label="Total Working Hours" value={`${hours(whole.workMinutes)} h`} wide tone="ocean" />
        <KpiCard label="Approved Overtime" value={`${hours(whole.overtimeMinutes)} h`} wide tone="teal" />
        <KpiCard label="Annual Attendance %" value={`${whole.attendancePct}%`} sub="of expected employee-days" wide tone="sand" />
      </div>

      <div className="att-analysis-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
        <div className="card" style={{ padding: 12 }}>
          <div className="card-title">January–December employee-days</div>
          <GroupedBars labels={byMonth.map(m => m.label)} height={170} series={[
            { name: 'Present', color: '#2E6B4F', values: byMonth.map(m => m.s.presentEmployeeDays) },
            { name: 'Late', color: '#A85622', values: byMonth.map(m => m.s.lateEmployeeDays) },
            { name: 'Absent', color: '#A32A22', values: byMonth.map(m => m.s.absentEmployeeDays) },
          ]} />
        </div>
        <div className="card" style={{ padding: 12 }}>
          <div className="card-title">Working hours &amp; overtime trend</div>
          <StackedLine labels={byMonth.map(m => m.label)} height={170} series={[
            { name: 'Worked hours', color: '#005172', values: byMonth.map(m => Math.round(m.s.workMinutes / 60)) },
            { name: 'Overtime hours', color: '#13262D', values: byMonth.map(m => Math.round(m.s.overtimeMinutes / 60)) },
          ]} />
        </div>
      </div>

      <div className="card" style={{ padding: 12, marginBottom: 14 }}>
        <div className="card-title">Department-wise annual attendance</div>
        <div className="table-wrap" style={{ boxShadow: 'none' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead><tr style={{ borderBottom: '2px solid var(--border)' }}>{['Department', 'Employees', 'Present+Late', 'Absent', 'Hours', 'OT h', 'Avg Att %'].map(h => <th key={h} style={col}>{h}</th>)}</tr></thead>
            <tbody>
              {byDept.map(d => (
                <tr key={d.name} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ ...cell, fontWeight: 600 }}>{d.name}</td>
                  <td style={cell}>{d.n}</td>
                  <td style={cell}>{d.present}</td>
                  <td style={cell}>{d.absent}</td>
                  <td style={cell}>{d.hours}</td>
                  <td style={cell}>{d.ot}</td>
                  <td style={cell}>{d.pct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card" style={{ padding: 12, marginBottom: 14 }}>
        <div className="card-title">Annual employee summary — click a row for the full history</div>
        <div className="table-wrap" style={{ boxShadow: 'none' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ borderBottom: '2px solid var(--border)' }}>
                {['Employee', 'ID', 'Department', 'Expected', 'Present', 'Late', 'Absent', 'Half', 'Leave', 'Hours', 'OT h', 'Att %'].map(h => <th key={h} style={col}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {emps.map(e => (
                <tr key={e.empId}
                  onClick={() => setDrill(e.empId === drill ? '' : e.empId)}
                  style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer', background: drill === e.empId ? 'var(--row-hover)' : undefined }}>
                  <td style={{ ...cell, fontWeight: 600 }}>{e.name}</td>
                  <td style={{ ...cell, color: 'var(--text-sub)' }}>{e.empId}</td>
                  <td style={cell}>{e.dept || '—'}</td>
                  <td style={cell}>{e.expectedDays}</td>
                  <td style={cell}>{e.presentDays}</td>
                  <td style={cell}>{e.lateDays}</td>
                  <td style={cell}>{e.absentDays}</td>
                  <td style={cell}>{e.halfDays}</td>
                  <td style={cell}>{e.leaveDays}</td>
                  <td style={cell}>{e.totalHours}</td>
                  <td style={cell}>{e.overtimeHours}</td>
                  <td style={{ ...cell, fontWeight: 600 }}>{e.attendancePct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!emps.length && <EmptyState title={`No attendance records for ${year}`} hint="Historical data appears here once loaded — older years stay preserved." />}
        </div>
      </div>

      {drillEmp && (
        <div className="card" style={{ padding: 12, marginBottom: 14 }}>
          <div className="card-title">
            {drillEmp.name} ({drillEmp.empId}) — full {year} history
            <button className="btn-sm" style={{ marginLeft: 'auto' }} onClick={() => setDrill('')}>Close</button>
          </div>
          <div className="table-wrap" style={{ boxShadow: 'none', maxHeight: 360, overflow: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead><tr style={{ borderBottom: '2px solid var(--border)', position: 'sticky', top: 0, background: 'var(--card)' }}>{['Date', 'Check In', 'Check Out', 'Worked', 'Overtime', 'Status'].map(h => <th key={h} style={col}>{h}</th>)}</tr></thead>
              <tbody>
                {drillHistory.map(d => (
                  <tr key={d.date} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ ...cell, fontWeight: 600 }}>{d.date}</td>
                    <td style={cell}>{d.checkIn || '—'}</td>
                    <td style={cell}>{d.checkOut ? (d.pendingCheckout ? `${d.checkOut} ⚠` : d.checkOut) : '—'}</td>
                    <td style={cell}>{d.workedMinutes ? `${(d.workedMinutes / 60).toFixed(1)} h` : '—'}</td>
                    <td style={cell}>{d.overtimeMinutes ? `${(d.overtimeMinutes / 60).toFixed(1)} h` : '—'}</td>
                    <td style={cell}><AttBadge status={d.displayStatus} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!drillHistory.length && <EmptyState title="No day-level records in this year for the selected employee." />}
          </div>
        </div>
      )}

      {canCorrect && (
        <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>
          Drill-down shows every stored day of {year} — past days without punches are marked Absent; today and future days never are. Corrections happen in the Daily or Calendar views.
        </div>
      )}
    </>
  );
}
