'use client';
import React, { useMemo, useState } from 'react';
import * as Sh from '../training/shared';

type Group = Sh.NationalityGroup;

const classify = Sh.nationalityGroup;

const GROUP_COLORS: Record<Group, string> = {
  Emirati: '#005172',
  GCC: '#126B93',
  Arab: '#A85622',
  Other: '#767266',
  'Not recorded': '#C4332A',
};

export default function ReportsView({ datasets }: { datasets: Sh.TrainingDatasets }) {
  const d = datasets;
  const [courseFilter, setCourseFilter] = useState('all');
  const [groupFilter, setGroupFilter] = useState<'all' | Group>('all');

  const studentIdsInCourse = useMemo(() => {
    if (courseFilter === 'all') return null;
    return new Set(d.enrollments.rows.filter(e => e.courseId === courseFilter).map(e => e.studentId));
  }, [courseFilter, d.enrollments.rows]);

  const countryRows = useMemo(() => {
    const map = new Map<string, { country: string; group: Group; registrations: number; enrollments: number; hours: number }>();
    d.students.rows.forEach(student => {
      if (studentIdsInCourse && !studentIdsInCourse.has(student.id)) return;
      const country = (student.nationality || '').trim() || 'Not recorded';
      const group = classify(country);
      if (groupFilter !== 'all' && group !== groupFilter) return;
      const key = country.toLowerCase();
      const row = map.get(key) ?? { country, group, registrations: 0, enrollments: 0, hours: 0 };
      row.registrations += 1;
      row.enrollments += d.enrollments.rows.filter(e => e.studentId === student.id).length;
      row.hours += d.logbook.rows
        .filter(l => l.studentId === student.id && l.status === 'Approved')
        .reduce((sum, l) => sum + (l.approvedHours || l.hours || 0), 0);
      map.set(key, row);
    });
    return Array.from(map.values()).sort((a, b) => b.registrations - a.registrations || a.country.localeCompare(b.country));
  }, [d.students.rows, d.enrollments.rows, d.logbook.rows, studentIdsInCourse, groupFilter]);

  const totals = useMemo(() => {
    const base = { Emirati: 0, GCC: 0, Arab: 0, Other: 0, 'Not recorded': 0 } as Record<Group, number>;
    countryRows.forEach(row => { base[row.group] += row.registrations; });
    return {
      ...base,
      total: countryRows.reduce((sum, row) => sum + row.registrations, 0),
      countries: countryRows.filter(row => row.group !== 'Not recorded').length,
    };
  }, [countryRows]);

  const exportRegistrations = () => {
    const rows: (string | number)[][] = [
      ['Country / nationality', 'Group', 'Registrations', 'Enrollments', 'Approved logbook hours'],
    ];
    countryRows.forEach(row => rows.push([row.country, row.group, row.registrations, row.enrollments, row.hours]));
    rows.push([]);
    rows.push(['UAE nationals (Emirati)', '', totals.Emirati, '', '']);
    rows.push(['GCC nationals', '', totals.GCC, '', '']);
    rows.push(['Other Arab nationals', '', totals.Arab, '', '']);
    rows.push(['Other nationalities', '', totals.Other, '', '']);
    rows.push(['Not recorded', '', totals['Not recorded'], '', '']);
    rows.push(['Total registrations', '', totals.total, '', '']);
    Sh.downloadCsv('registrations_by_country.csv', rows);
  };

  const exportEnrollment = () => {
    const rows: (string | number)[][] = [['Student', 'Nationality', 'Course', 'Batch', 'Status', 'Total', 'Paid', 'Outstanding']];
    d.enrollments.rows
      .filter(e => courseFilter === 'all' || e.courseId === courseFilter)
      .forEach(e => {
        const student = d.students.rows.find(s => s.id === e.studentId);
        rows.push([e.studentName, student?.nationality || 'Not recorded', e.courseName, e.batchName, e.status, e.total, e.paid, e.outstanding]);
      });
    Sh.downloadCsv('enrollment_report.csv', rows);
  };

  const exportAttendance = () => {
    const rows: (string | number)[][] = [['Session', 'Type', 'Student', 'Date', 'Status']];
    d.attendance.rows.forEach(a => rows.push([a.sessionId, a.sessionType, a.studentName, a.date, a.status]));
    Sh.downloadCsv('attendance_report.csv', rows);
  };

  const exportLogbook = () => {
    const rows: (string | number)[][] = [['Student', 'Nationality', 'Course', 'Date', 'Hours', 'Approved', 'Status']];
    d.logbook.rows
      .filter(l => courseFilter === 'all' || l.courseId === courseFilter)
      .forEach(l => {
        const student = d.students.rows.find(s => s.id === l.studentId);
        rows.push([l.studentName, student?.nationality || 'Not recorded', l.courseName, l.activityDate, l.hours, l.approvedHours, l.status]);
      });
    Sh.downloadCsv('logbook_report.csv', rows);
  };

  const exportFinance = () => {
    const rows: (string | number)[][] = [['Invoice', 'Student', 'Course', 'Amount', 'Paid', 'Outstanding', 'Status']];
    d.invoices.rows.forEach(i => rows.push([i.invoiceNo, i.studentName, i.courseName, i.amount, i.paid, i.outstanding, i.status]));
    Sh.downloadCsv('finance_report.csv', rows);
  };

  return (
    <div>
      <Sh.Toolbar><h2 style={{ margin: 0, fontSize: 20, flex: 1 }}>Reports & Analytics</h2></Sh.Toolbar>

      <Sh.Toolbar>
        <select className="form-select" value={courseFilter} onChange={e => setCourseFilter(e.target.value)} style={{ width: 220 }}>
          <option value="all">All activities / courses</option>
          {d.courses.rows.map(course => <option key={course.id} value={course.id}>{course.name}</option>)}
        </select>
        <select className="form-select" value={groupFilter} onChange={e => setGroupFilter(e.target.value as 'all' | Group)} style={{ width: 190 }}>
          <option value="all">All nationality groups</option>
          <option value="Emirati">UAE nationals (Emirati)</option>
          <option value="GCC">GCC nationals</option>
          <option value="Arab">Other Arab nationals</option>
          <option value="Other">Other nationalities</option>
          <option value="Not recorded">Not recorded</option>
        </select>
        <button className="btn btn-primary" onClick={exportRegistrations}>Export country report (CSV)</button>
      </Sh.Toolbar>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10, marginBottom: 14 }}>
        {[
          { label: 'Registered students', value: totals.total, color: '#005172' },
          { label: 'UAE nationals (Emirati)', value: totals.Emirati, color: GROUP_COLORS.Emirati },
          { label: 'GCC nationals', value: totals.GCC, color: GROUP_COLORS.GCC },
          { label: 'Other Arab nationals', value: totals.Arab, color: GROUP_COLORS.Arab },
          { label: 'Other nationalities', value: totals.Other + totals['Not recorded'], color: GROUP_COLORS.Other },
          { label: 'Countries represented', value: totals.countries, color: '#282313' },
        ].map(kpi => (
          <div key={kpi.label} className="stat-tile" style={{ borderTop: `3px solid ${kpi.color}` }}>
            <div className="stat-val" style={{ color: kpi.color }}>{kpi.value}</div>
            <div className="stat-lbl">{kpi.label}</div>
          </div>
        ))}
      </div>

      <Sh.Panel title="Registrations by country and nationality" action={`${countryRows.length} countries${courseFilter === 'all' ? '' : ' · filtered by activity'}`}>
        <Sh.DataTable
          rows={countryRows}
          ariaLabel="Registrations by country and nationality"
          searchPlaceholder="Search country or group…"
          exportName="training-registrations-by-country"
          emptyMessage="No registrations match these filters."
          stickyFirstColumn
          totals={{
            country: 'Total',
            registrations: totals.total,
            enrollments: countryRows.reduce((sum, row) => sum + row.enrollments, 0),
            hours: countryRows.reduce((sum, row) => sum + row.hours, 0),
          }}
          columns={[
            { key: 'country', label: 'Country / nationality', render: value => <span style={{ fontWeight: 600 }}>{String(value)}</span> },
            { key: 'group', label: 'Group', width: 160, render: (_, row) => <span style={{ color: GROUP_COLORS[row.group], fontWeight: 600 }}>{row.group}</span> },
            { key: 'registrations', label: 'Registrations', width: 130, align: 'right', numeric: true },
            { key: 'enrollments', label: 'Enrollments', width: 120, align: 'right', numeric: true },
            { key: 'hours', label: 'Approved logbook hours', width: 190, align: 'right', numeric: true },
          ]}
        />
      </Sh.Panel>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 12 }}>
        <Sh.Panel title="Students by Status">
          {Sh.STUDENT_STATUSES.map(st => <div key={st}>{st}: {d.students.rows.filter(s => s.status === st).length}</div>)}
        </Sh.Panel>
        <Sh.Panel title="Courses by Status">
          {Sh.TRAINING_STATUSES.map(st => <div key={st}>{st}: {d.courses.rows.filter(c => c.status === st).length}</div>)}
        </Sh.Panel>
        <Sh.Panel title="Certificates by Status">
          {Sh.CERTIFICATE_STATUSES.map(st => <div key={st}>{st}: {d.certificates.rows.filter(c => c.status === st).length}</div>)}
        </Sh.Panel>
        <Sh.Panel title="Logbook by Status">
          {Sh.LOGBOOK_STATUSES.map(st => <div key={st}>{st}: {d.logbook.rows.filter(l => l.status === st).length}</div>)}
        </Sh.Panel>
      </div>

      <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
        <button className="btn btn-outline" onClick={exportEnrollment}>Export Enrollment (CSV)</button>
        <button className="btn btn-outline" onClick={exportAttendance}>Export Attendance (CSV)</button>
        <button className="btn btn-outline" onClick={exportLogbook}>Export Logbook (CSV)</button>
        <button className="btn btn-outline" onClick={exportFinance}>Export Finance (CSV)</button>
      </div>
    </div>
  );
}
