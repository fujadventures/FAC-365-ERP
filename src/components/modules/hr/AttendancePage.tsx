'use client';

import { useMemo, type ComponentProps, type ReactNode } from 'react';
import './hr-prototype.css';
import './hr-employees.css';
import AttendanceCenter from './attendance/AttendanceCenter';
import { printContent } from '@/lib/print';
import type { AttendanceRecord, Employee, LeaveRequest } from '@/types';

/*
 * HR → Attendance, using the final design language of /hr/employees
 * (the 3405 page): .hrp header + KPI strip, then the existing attendance engine
 * (Dashboard / Daily / Weekly / Monthly / Yearly / Calendar) underneath.
 */

const I = (p: ReactNode, size = 16) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p}</svg>
);
const ICONS = {
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  check: <><circle cx="12" cy="12" r="9" /><path d="m8 12 2.5 2.5L16 9" /></>,
  alert: <><path d="M10.3 4 2.7 17.5A2 2 0 0 0 4.4 20.5h15.2a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0z" /><path d="M12 9.5v4M12 17h.01" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M8 3v4M16 3v4M3 10h18" /></>,
  users: <><circle cx="9" cy="8" r="4" /><path d="M2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 9M22 21a6 6 0 0 0-4-5.6" /></>,
};

const iso = (d: Date) => d.toISOString().slice(0, 10);

export default function AttendancePage({
  attendance,
  hrEmployees,
  leaveRequests,
  deptNames,
  isHRAdmin,
  currentUser,
  onRecordsChanged,
  onAdd,
}: {
  attendance: AttendanceRecord[];
  hrEmployees: Employee[];
  leaveRequests: LeaveRequest[];
  deptNames: string[];
  isHRAdmin: boolean;
  currentUser: ComponentProps<typeof AttendanceCenter>['currentUser'];
  onRecordsChanged: () => void;
  onAdd: () => void;
}) {
  const today = iso(new Date());
  const kpi = useMemo(() => {
    const rows = attendance.filter(a => a.date === today);
    const present = rows.filter(r => r.status === 'Present').length;
    const late = rows.filter(r => r.status === 'Late').length;
    const absent = rows.filter(r => r.status === 'Absent').length;
    const onLeave = leaveRequests.filter(l => l.status === 'Approved' && l.from <= today && l.to >= today).length;
    const total = hrEmployees.length;
    const coverage = total ? ((present + late) / total) * 100 : 0;
    return { present, late, absent, onLeave, coverage: coverage.toFixed(1) };
  }, [attendance, leaveRequests, hrEmployees, today]);

  const kpis = [
    { label: 'Present today', value: kpi.present, sub: 'checked in', icon: ICONS.check, tone: '' },
    { label: 'Late today', value: kpi.late, sub: 'after grace period', icon: ICONS.clock, tone: 'at' },
    { label: 'Absent today', value: kpi.absent, sub: 'no record', icon: ICONS.alert, tone: 'cr' },
    { label: 'On leave', value: kpi.onLeave, sub: 'approved today', icon: ICONS.calendar, tone: 'at' },
    { label: 'Coverage', value: `${kpi.coverage}%`, sub: `of ${hrEmployees.length} employees`, icon: ICONS.users, tone: '' },
  ];

  const print = () => {
    const rows = attendance.filter(a => a.date === today).map(a => {
      const e = hrEmployees.find(x => x.id === a.empId);
      return `<tr><td>${e?.name || a.empId}</td><td>${e?.dept || ''}</td><td>${a.status}</td><td>${a.checkIn || '—'}</td><td>${a.checkOut || '—'}</td><td>${a.totalHours ?? '—'}</td></tr>`;
    }).join('');
    printContent('Attendance', `
      <div class="section"><h3>Attendance · ${today}</h3>
      <p style="font-size:14px">Present: ${kpi.present} · Late: ${kpi.late} · Absent: ${kpi.absent} · On leave: ${kpi.onLeave} · Coverage: ${kpi.coverage}%</p></div>
      <table><thead><tr><th>Employee</th><th>Department</th><th>Status</th><th>In</th><th>Out</th><th>Hours</th></tr></thead><tbody>${rows || '<tr><td colspan="6">No attendance records for today.</td></tr>'}</tbody></table>
    `);
  };

  return (
    <div className="hrp">
      <div className="crumb2"><b>Human Resources</b> <span aria-hidden="true">›</span> Attendance</div>

      <div className="head">
        <div className="ht">
          <span className="hic">{I(ICONS.clock, 26)}</span>
          <div>
            <h1>Attendance</h1>
            <p>Daily, weekly, monthly and yearly attendance, with corrections and leave</p>
          </div>
        </div>
        <div className="hf">
          <button type="button" className="hb hb-s" onClick={print}>Print</button>
          {isHRAdmin && <button type="button" className="hb hb-p" onClick={onAdd}>+ Record</button>}
        </div>
      </div>

      <section className="hr-kpis" aria-label="Attendance indicators">
        {kpis.map(k => (
          <article className="pn k6" key={k.label}>
            <div className="k6t">
              <span className={`li ${k.tone}`}>{I(k.icon)}</span>
              <i className={`k6d ${k.tone}`} />
            </div>
            <div className="k6l">{k.label}</div>
            <div className="k6v">{k.value}</div>
            <div className="yoy">{k.sub}</div>
          </article>
        ))}
      </section>

      <AttendanceCenter
        attendance={attendance}
        hrEmployees={hrEmployees}
        leaveRequests={leaveRequests}
        deptNames={deptNames}
        isHRAdmin={isHRAdmin}
        currentUser={currentUser}
        onRecordsChanged={onRecordsChanged}
        compactDashboard
      />
    </div>
  );
}
