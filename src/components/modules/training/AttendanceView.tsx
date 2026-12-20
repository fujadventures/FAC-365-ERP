'use client';
import React, { useState } from 'react';
import * as Sh from '../training/shared';

export default function AttendanceView({ datasets }: { datasets: Sh.TrainingDatasets; setTab: (v: Sh.View) => void }) {
  const { attendance, classroom, practical, enrollments, students, batches } = datasets;
  const [sessionType, setSessionType] = useState<'Classroom' | 'Practical'>('Classroom');
  const [sessionId, setSessionId] = useState('');
  const sessions = sessionType === 'Classroom' ? classroom.rows : practical.rows;
  const session = sessions.find(s => s.id === sessionId) || sessions[0];
  const currentSessionId = session?.id || '';
  const batchStudents = session ? enrollments.rows.filter(e => e.batchId === (session as any).batchId).map(e => students.rows.find(s => s.id === e.studentId)).filter(Boolean) : [];

  const mark = (studentId: string, status: Sh.AttendanceRecord['status']) => {
    const existing = attendance.rows.find(a => a.sessionId === currentSessionId && a.studentId === studentId);
    const student = students.rows.find(s => s.id === studentId);
    const payload: Sh.AttendanceRecord = {
      id: existing?.id || Sh.uid(),
      sessionId: currentSessionId,
      sessionType,
      studentId,
      studentName: student?.name || '',
      date: session?.date || Sh.today(),
      status,
      checkIn: existing?.checkIn || '',
      notes: existing?.notes || '',
      verifiedBy: 'Super Admin',
      gpsLocation: existing?.gpsLocation || '',
      createdBy: 'Super Admin',
      createdDate: existing?.createdDate || Sh.nowStr(),
    };
    if (existing) { attendance.setRows(prev => prev.map(a => a.id === existing.id ? payload : a)); }
    else { attendance.setRows(prev => [payload, ...prev]); }
    attendance.pushRow(payload);
  };

  const getStatus = (studentId: string) => attendance.rows.find(a => a.sessionId === currentSessionId && a.studentId === studentId)?.status;

  return (
    <div>
      <Sh.Toolbar>
        <h2 style={{ margin: 0, fontSize: 20, flex: 1 }}>Attendance</h2>
      </Sh.Toolbar>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <select className="form-select" value={sessionType} onChange={e => { setSessionType(e.target.value as any); setSessionId(''); }}>
          <option>Classroom</option><option>Practical</option>
        </select>
        <select className="form-select" value={sessionId || currentSessionId} onChange={e => setSessionId(e.target.value)}>
          {sessions.map(s => <option key={s.id} value={s.id}>{(s as any).sessionId} — {(s as any).courseName} ({(s as any).date})</option>)}
        </select>
      </div>
      {session ? (
        <Sh.DataTable
          rows={batchStudents as Sh.Student[]}
          ariaLabel="Session attendance"
          searchPlaceholder="Search student…"
          exportName="training-attendance"
          emptyMessage="No students in this batch."
          stickyFirstColumn
          pageSize={0}
          columnControl={false}
          columns={[
            { key: 'name', label: 'Student' },
            { key: 'status', label: 'Status', width: 130, sortable: false, render: (_, s) => <span style={{ color: Sh.statusColor(getStatus(s.id) || 'Absent') }}>{getStatus(s.id) || '—'}</span> },
            {
              key: 'mark', label: 'Mark', width: 320, sortable: false,
              render: (_, s) => (
                <>
                  {Sh.ATTENDANCE_STATUSES.map(st => (
                    <button key={st} className={`btn btn-sm ${getStatus(s.id) === st ? 'btn-primary' : 'btn-outline'}`} style={{ marginRight: 4 }} onClick={() => mark(s.id, st as Sh.AttendanceRecord['status'])}>{st}</button>
                  ))}
                </>
              ),
            },
          ]}
        />
      ) : <div className="card" style={{ padding: 16 }}>Select a session.</div>}
    </div>
  );
}
