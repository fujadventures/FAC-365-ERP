'use client';
import CompactHRActions from '../CompactHRActions';
import { useMemo, useState } from 'react';
import type { AttendanceRecord, Employee, LeaveRequest } from '@/types';
import { detailRows, todayISO, type AttendancePolicy, type DayDetail } from '@/lib/attendance';
import { AttBadge, exportPdf, exportXlsx, EmptyState, reportName, useAttIndex, ViewHeader } from './widgets';
import { CorrectModal } from './CorrectModal';

const fmtHours = (mins: number): string => (mins > 0 ? `${(mins / 60).toFixed(1)} h` : '—');

/** Daily attendance: today's (or any chosen day's) employee-level detail. */
export default function DailyView({ rows, employees, leaves, policy, date, onDateChange, deptNames, isHRAdmin, canCorrect, onRowsChanged }: {
  rows: AttendanceRecord[];
  employees: Employee[];
  leaves: LeaveRequest[];
  policy: AttendancePolicy;
  date: string;
  onDateChange: (d: string) => void;
  deptNames: string[];
  isHRAdmin: boolean;
  canCorrect: boolean;
  onRowsChanged: () => void;
}) {
  const index = useAttIndex(rows, employees, leaves, policy, date, date, todayISO());
  const [dept, setDept] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<DayDetail | null>(null);

  const details = useMemo(() => {
    let list = (index.byDate.get(date) || []).filter(d => d.status !== 'Public Holiday' && d.status !== 'Weekly Off');
    if (dept) list = list.filter(d => d.dept === dept);
    if (status) list = list.filter(d => d.displayStatus.startsWith(status));
    if (q) list = list.filter(d => `${d.name} ${d.empId}`.toLowerCase().includes(q.toLowerCase()));
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [index, date, dept, status, q]);

  const worked = details.reduce((s, d) => s + d.workedMinutes, 0);
  const overtime = details.reduce((s, d) => s + d.overtimeMinutes, 0);
  const missing = details.filter(d => d.pendingCheckout).length;

  return (
    <>
      <ViewHeader title="Daily Attendance" subtitle={`${date} · ${details.length} employees · worked ${fmtHours(worked)} · overtime ${fmtHours(overtime)}`}>
        <input type="date" className="form-input" style={{ width: 150, fontSize: 12, padding: '4px 8px' }} value={date} onChange={e => onDateChange(e.target.value)} />
        <select className="form-input" style={{ width: 150, fontSize: 12, padding: '4px 8px' }} value={dept} onChange={e => setDept(e.target.value)}>
          <option value="">All departments</option>
          {deptNames.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
        <select className="form-input" style={{ width: 160, fontSize: 12, padding: '4px 8px' }} value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {['Present', 'Late', 'Half Day', 'Absent', 'Pending Check-out', 'On Leave', 'No Record Yet'].map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <input className="form-input" placeholder="Search employee…" style={{ width: 170, fontSize: 12, padding: '4px 8px' }} value={q} onChange={e => setQ(e.target.value)} />
        <button className="btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} onClick={() => exportXlsx(detailRows(details), reportName('daily', date, ''))} disabled={!details.length}>⭳ Excel</button>
        <button className="btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} onClick={() => { void exportPdf(
          [
            ['Date', 'date'], ['Employee ID', 'empId'], ['Employee', 'name'], ['Department', 'dept'],
            ['Designation', 'designation'], ['Check In', 'checkIn'], ['Check Out', 'checkOut'],
            ['Worked (h)', 'workedH'], ['Overtime (h)', 'overtimeH'], ['Status', 'status'], ['Missing Punch', 'missing'],
          ].map(([h, k]) => ({ header: h, key: k })),
          detailRows(details).map(r => ({ ...r, workedH: r['Worked (h)'], overtimeH: r['Overtime (h)'], checkIn: r['Check In'], checkOut: r['Check Out'] })),
          'Daily Attendance', `${date} · ${details.length} employees`, reportName('daily', date, ''));
        }} disabled={!details.length}>⭳ PDF</button>
      </ViewHeader>

      {missing > 0 && (
        <div style={{ background: 'rgba(168,86,34,0.08)', border: '1px solid rgba(168,86,34,0.4)', borderRadius: 10, padding: '8px 12px', fontSize: 12, color: 'var(--fac-accent)', marginBottom: 10 }}>
          ⚠ Missing punch alerts: {missing} employee(s) have a check-in without a later check-out — no working hours are counted until the punch pair is valid.
        </div>
      )}

      <div className="table-wrap">
        <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '2px solid var(--border)' }}>
              {['Employee', 'ID', 'Department', 'Designation', 'Check-in', 'Check-out', 'Worked', 'Overtime', 'Break', 'Status', ''].map(h => (
                <th key={h} style={{ padding: '6px 8px', textAlign: 'left', fontSize: 12, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {details.map(d => (
              <tr key={d.empId} style={{ borderBottom: '1px solid var(--border)' }}>
                <td style={{ padding: '6px 8px', fontWeight: 600 }}>{d.name}</td>
                <td style={{ padding: '6px 8px', color: 'var(--text-sub)' }}>{d.empId}</td>
                <td style={{ padding: '6px 8px' }}>{d.dept || '—'}</td>
                <td style={{ padding: '6px 8px' }}>{d.designation || '—'}</td>
                <td style={{ padding: '6px 8px', fontVariantNumeric: 'tabular-nums' }}>{d.checkIn || '—'}</td>
                <td style={{ padding: '6px 8px', fontVariantNumeric: 'tabular-nums' }}>
                  {d.checkOut ? (d.pendingCheckout ? <span title="identical single punch">{d.checkOut} ⚠</span> : d.checkOut) : <span style={{ color: 'var(--fac-accent)' }}>Pending</span>}
                  {d.crossMidnight ? ' (+1d)' : ''}
                </td>
                <td style={{ padding: '6px 8px', fontVariantNumeric: 'tabular-nums' }}>{fmtHours(d.workedMinutes)}</td>
                <td style={{ padding: '6px 8px', fontVariantNumeric: 'tabular-nums' }}>{fmtHours(d.overtimeMinutes)}</td>
                <td style={{ padding: '6px 8px', color: 'var(--text-sub)' }}>—</td>
                <td style={{ padding: '6px 8px' }}><AttBadge status={d.displayStatus} /></td>
                <td style={{ padding: '6px 8px' }}>
                  {canCorrect && isHRAdmin && (
                    <CompactHRActions><button className="btn-sm" onClick={() => setSelected(d)}>Correct attendance</button></CompactHRActions>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!details.length && <EmptyState title={`No attendance records for ${date}`} hint="Try another date — punches sync automatically every 15 minutes." />}
      </div>

      {selected && (
        <CorrectModal
          detail={selected}
          onClose={() => setSelected(null)}
          onSaved={() => { setSelected(null); onRowsChanged(); }}
        />
      )}
    </>
  );
}
