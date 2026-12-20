'use client';
import React, { useState } from 'react';
import { PageSummary, type SummaryItem, count, sum, n0, inMonth, inYear, isPast, withinDays, aedShort } from '@/components/ui/PageSummary';
import * as Sh from '../training/shared';

export default function ClassroomView({ datasets }: { datasets: Sh.TrainingDatasets; setTab: (v: Sh.View) => void }) {
  const { classroom, courses, batches, trainers } = datasets;
  const [modal, setModal] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<any>({ courseId: '', courseName: '', batchId: '', trainerId: '', trainerName: '', roomId: Sh.ROOMS[0], title: '', date: Sh.today(), startTime: '09:00', endTime: '12:00', duration: 3, capacity: 20, status: 'Scheduled', topic: '', notes: '', materials: [] });

  const openAdd = () => { setEditId(null); setForm({ ...form, title: '' }); setModal(true); };
  const openEdit = (s: any) => { setEditId(s.id); setForm({ ...s }); setModal(true); };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const course = courses.rows.find(c => c.id === form.courseId);
    const trainer = trainers.rows.find(t => t.id === form.trainerId);
    const batch = batches.rows.find(b => b.id === form.batchId);
    const payload = { ...form, id: editId || Sh.uid(), sessionId: editId ? form.sessionId : Sh.nextRef(classroom.rows, 'sessionId', 'CLS-'), courseName: course?.name || form.courseName, trainerName: trainer?.name || form.trainerName, batchId: form.batchId, createdBy: 'Super Admin', createdDate: editId ? (classroom.rows.find(x => x.id === editId)?.createdDate || Sh.today()) : Sh.today(), updatedDate: Sh.today() };
    if (editId) { classroom.setRows(prev => prev.map(x => x.id === editId ? { ...x, ...payload } : x)); classroom.pushRow(payload as any); }
    else { classroom.setRows(prev => [payload as any, ...prev]); classroom.pushRow(payload as any); }
    setModal(false);
  };

  const remove = (id: string) => { const s = classroom.rows.find(x => x.id === id); if (s) classroom.pushRow({ ...s, status: 'Cancelled', updatedDate: Sh.today() } as any); classroom.setRows(prev => prev.filter(x => x.id !== id)); };

  return (
    <div>
      <Sh.Toolbar>
        <h2 style={{ margin: 0, fontSize: 20, flex: 1 }}>Classroom Sessions</h2>
        <button className="btn btn-primary" onClick={openAdd}>+ New Session</button>
      </Sh.Toolbar>
      <PageSummary label="Classroom summary" items={(() => { const c = datasets.classroom.rows; return [
  { label: 'Sessions', value: c.length, caption: `${count(c, (x: any) => inMonth(x.date))} this month` },
  { label: 'Next 7 days', value: count(c, (x: any) => withinDays(x.date, 7)), caption: 'Rooms and trainers booked' },
  { label: 'Completed', value: count(c, (x: any) => /complete|done/i.test(String(x.status))), caption: 'Delivered' },
  { label: 'Hours scheduled', value: sum(c, (x: any) => n0(x.duration)), caption: 'Total duration recorded' },
] as SummaryItem[]; })()} />
      <Sh.DataTable
        rows={classroom.rows}
        ariaLabel="Classroom sessions"
        searchPlaceholder="Search session, course, trainer, room…"
        exportName="training-classroom-sessions"
        emptyMessage="No sessions."
        stickyFirstColumn
        columns={[
          { key: 'sessionId', label: 'Session', width: 110 },
          { key: 'courseName', label: 'Course' },
          { key: 'batchName', label: 'Batch', value: s => batches.rows.find(b => b.id === s.batchId)?.name || s.batchId, render: (_, s) => batches.rows.find(b => b.id === s.batchId)?.name || String(s.batchId) },
          { key: 'trainerName', label: 'Trainer' },
          { key: 'roomId', label: 'Room', width: 100 },
          { key: 'date', label: 'Date', width: 120 },
          { key: 'time', label: 'Time', width: 130, sortable: false, render: (_, s) => `${s.startTime}-${s.endTime}` },
          { key: 'duration', label: 'Duration', width: 100, align: 'right', numeric: true, render: value => `${Number(value) || 0}h` },
          { key: 'status', label: 'Status', width: 110, render: (_, s) => <span style={{ color: Sh.statusColor(String(s.status)) }}>{String(s.status)}</span> },
          {
            key: 'actions', label: 'Actions', width: 160, sortable: false,
            render: (_, s) => (
              <>
                <button className="btn btn-outline btn-sm" onClick={() => openEdit(s)}>Edit</button>{' '}
                <button className="btn btn-outline btn-sm" onClick={() => remove(String(s.id))}>Cancel</button>
              </>
            ),
          },
        ]}
      />
      {modal && (
        <Sh.Modal title={editId ? 'Edit Session' : 'New Classroom Session'} onClose={() => setModal(false)} width={620}
          footer={<><button className="btn btn-outline" onClick={() => setModal(false)}>Cancel</button><button className="btn btn-primary" onClick={submit as any}>Save</button></>}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Sh.Field label="Course"><select className="form-select" value={form.courseId} onChange={e => { const c = courses.rows.find(x => x.id === e.target.value); setForm({ ...form, courseId: e.target.value, courseName: c?.name || '' }); }}>{courses.rows.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Sh.Field>
            <Sh.Field label="Batch"><select className="form-select" value={form.batchId} onChange={e => setForm({ ...form, batchId: e.target.value })}>{batches.rows.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Sh.Field>
            <Sh.Field label="Trainer"><select className="form-select" value={form.trainerId} onChange={e => { const t = trainers.rows.find(x => x.id === e.target.value); setForm({ ...form, trainerId: e.target.value, trainerName: t?.name || '' }); }}>{trainers.rows.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Sh.Field>
            <Sh.Field label="Room"><select className="form-select" value={form.roomId} onChange={e => setForm({ ...form, roomId: e.target.value })}>{Sh.ROOMS.map(r => <option key={r}>{r}</option>)}</select></Sh.Field>
            <Sh.Field label="Title"><input className="form-input" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} /></Sh.Field>
            <Sh.Field label="Date"><input type="date" className="form-input" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></Sh.Field>
            <Sh.Field label="Start Time"><input type="time" className="form-input" value={form.startTime} onChange={e => setForm({ ...form, startTime: e.target.value })} /></Sh.Field>
            <Sh.Field label="End Time"><input type="time" className="form-input" value={form.endTime} onChange={e => setForm({ ...form, endTime: e.target.value })} /></Sh.Field>
            <Sh.Field label="Duration (h)"><input type="number" className="form-input" value={form.duration} onChange={e => setForm({ ...form, duration: Number(e.target.value) })} /></Sh.Field>
            <Sh.Field label="Capacity"><input type="number" className="form-input" value={form.capacity} onChange={e => setForm({ ...form, capacity: Number(e.target.value) })} /></Sh.Field>
            <Sh.Field label="Status"><select className="form-select" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>{Sh.SESSION_STATUSES.map(x => <option key={x}>{x}</option>)}</select></Sh.Field>
          </div>
          <Sh.Field label="Topic"><input className="form-input" value={form.topic} onChange={e => setForm({ ...form, topic: e.target.value })} /></Sh.Field>
          <Sh.Field label="Notes"><textarea className="form-textarea" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></Sh.Field>
        </Sh.Modal>
      )}
    </div>
  );
}
