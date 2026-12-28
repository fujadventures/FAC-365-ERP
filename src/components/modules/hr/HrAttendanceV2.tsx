'use client';
import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { AttendanceRecord, Employee } from '@/types';

/** An attendance row holds only the employee's number; the name comes from the register. */
type Row = AttendanceRecord & { person?: Employee };
const TONE: Record<string, Tone> = { Present: 'ok', Late: 'at', Absent: 'cr', 'On Leave': 'in', 'Half Day': 'at', Pending: 'nu' };

const hours = (n: number) => (Number(n) > 0 ? `${Number(n)} h` : '—');

export default function HrAttendanceV2({ rows, employees, onNew }: { rows: AttendanceRecord[]; employees: Employee[]; onNew?: () => void }) {
  const data = useMemo<Row[]>(() => {
    const people = new Map((employees || []).map(e => [e.id, e]));
    return (rows || []).map(r => ({ ...r, person: people.get(r.empId) }));
  }, [rows, employees]);
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayRows = data.filter(r => String(r.date || '') === todayStr);
  const present = todayRows.filter(r => r.status === 'Present').length;
  const late = todayRows.filter(r => r.status === 'Late').length;
  const absent = todayRows.filter(r => r.status === 'Absent').length;
  const onLeave = todayRows.filter(r => String(r.status) === 'On Leave').length;
  const half = todayRows.filter(r => r.status === 'Half Day').length;

  const config: PageConfig<Row> = {
    title: 'Attendance',
    purpose: 'Daily attendance, shifts and working hours.',
    crumb: 'Attendance',
    home: { label: 'HR', href: '/hr' },
    icon: 'clock',
    listTitle: 'Daily Attendance',
    listSub: 'Click a row to open it',
    columns: [
      { key: 'empName', label: 'Employee', kind: 'person', value: r => r.person?.name || r.empId },
      { key: 'date', label: 'Date', kind: 'date' },
      { key: 'empId', label: 'ID' },
      { key: 'dept', label: 'Department', value: r => r.person?.dept || '—' },
      { key: 'designation', label: 'Designation', value: r => r.person?.role || '—' },
      { key: 'checkIn', label: 'Check-in', value: r => r.checkIn || '—' },
      { key: 'checkOut', label: 'Check-out', value: r => r.checkOut || '—' },
      { key: 'worked', label: 'Worked', value: r => hours(r.totalHours) },
      { key: 'overtime', label: 'Overtime', value: r => hours(r.overtime) },
      { key: 'status', label: 'Status', kind: 'status', value: r => String(r.status || '—') },
    ],
    statusTone: TONE,
    kpis: () => [
      { label: 'Total Active Employees', value: String((employees||[]).filter(e=>e.status==='Active').length), note: 'Active staff', tone: 'ok' as const, icon: 'user' as const },
      { label: 'Expected Employees Today', value: String((employees||[]).filter(e=>e.status==='Active').length), note: 'Expected today', tone: 'in' as const, icon: 'clock' as const },
      { label: 'Present', value: String(present), note: 'Present today', tone: 'ok' as const, icon: 'check' as const },
      { label: 'Late', value: String(late), note: 'Late today', tone: 'at' as const, icon: 'clock' as const },
      { label: 'Absent', value: String(absent), note: 'Absent today', tone: 'cr' as const, icon: 'alert' as const },
      { label: 'On Leave', value: String(onLeave), note: 'On leave', tone: 'in' as const, icon: 'cal' as const },
      { label: 'Half Day', value: String(half), note: 'Half day', tone: 'at' as const, icon: 'clock' as const },
      { label: 'Pending Check-out', value: String(todayRows.filter(r=>r.checkIn && !r.checkOut).length), note: 'Not checked out', tone: 'at' as const, icon: 'clock' as const },
      { label: 'Total Working Hours', value: '—', note: 'Not tracked', tone: 'nu' as const, icon: 'clock' as const },
      { label: 'Approved Overtime', value: '—', note: 'Not tracked', tone: 'nu' as const, icon: 'clock' as const },
      { label: 'Present Employee-Days', value: String(present), note: 'Today', tone: 'ok' as const, icon: 'check' as const },
      { label: 'Late Employee-Days', value: String(late), note: 'Today', tone: 'at' as const, icon: 'clock' as const },
    ],
    tabs: [
      { label: 'Dashboard', match: () => true },
      { label: 'Daily', match: () => true },
      { label: 'Shift Roster', match: () => false },
      { label: 'Weekly', match: () => false },
      { label: 'Monthly', match: () => false },
      { label: 'Yearly', match: () => false },
      { label: 'Calendar', match: () => false },
    ],
    panels: () => [
      <article key="daily" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span><div><h3>Daily Attendance</h3><p>Today</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{todayRows.length} record(s) today</div></article>,
      <article key="guides" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 17l6-6 4 4 8-8"/></svg></span><div><h3>Guides needed vs on shift – next 7 days</h3><p>Coverage</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>Not tracked</div></article>,
      <article key="gaps" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 2v4M12 18v4"/></svg></span><div><h3>Shift Gaps</h3><p>Gaps</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>Not tracked</div></article>,
      <article key="weekly" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3.5" y="5" width="17" height="15.5" rx="2"/></svg></span><div><h3>Weekly Attendance</h3><p>This week</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>Not tracked</div></article>,
      <article key="monthly" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3.5" y="5" width="17" height="15.5" rx="2"/></svg></span><div><h3>Monthly Attendance</h3><p>This month</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>Not tracked</div></article>,
      <article key="yearly" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3.5" y="5" width="17" height="15.5" rx="2"/></svg></span><div><h3>Yearly Attendance</h3><p>This year</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>Not tracked</div></article>,
      <article key="dept" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 17l6-6 4 4 8-8"/></svg></span><div><h3>Department-wise annual attendance</h3><p>By department</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>Not tracked</div></article>,
      <article key="cal" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M8 3v4M16 3v4M3.5 10h17"/></svg></span><div><h3>Attendance Calendar</h3><p>Calendar view</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>See calendar</div></article>,
    ],
    onCreate: onNew,
    createLabel: 'Add Record',
    idOf: r => String(r.id),
    statusOf: r => String(r.status || '—'),
    searchText: r => [r.person?.name, r.empId, r.person?.dept, r.status, r.date].filter(Boolean).join(' '),
  };
  return <ProtoV2 label="Attendance"><PageV2 config={config} rows={data} /></ProtoV2>;
}
