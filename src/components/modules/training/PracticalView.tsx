'use client';
import React, { useState } from 'react';
import { PageSummary, type SummaryItem, count, sum, n0, inMonth, inYear, isPast, withinDays, aedShort } from '@/components/ui/PageSummary';
import * as Sh from '../training/shared';

export default function PracticalView({ datasets }: { datasets: Sh.TrainingDatasets; setTab: (v: Sh.View) => void }) {
  const { practical, courses, batches, trainers } = datasets;
  const [modal, setModal] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<any>({ courseId: '', courseName: '', batchId: '', trainerId: '', trainerName: '', location: '', route: '', date: Sh.today(), startTime: '07:00', endTime: '12:00', duration: 5, capacity: 15, status: 'Scheduled', safetyChecklist: '', safetyApprovedBy: '', safetyApprovedDate: '', weather: '', emergencyContacts: '', equipment: '', notes: '' });

  const openAdd = () => { setEditId(null); setModal(true); };
  const openEdit = (s: any) => { setEditId(s.id); setForm({ ...s }); setModal(true); };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const course = courses.rows.find(c => c.id === form.courseId);
    const trainer = trainers.rows.find(t => t.id === form.trainerId);
    const batch = batches.rows.find(b => b.id === form.batchId);
    const payload = { ...form, id: editId || Sh.uid(), sessionId: editId ? form.sessionId : Sh.nextRef(practical.rows, 'sessionId', 'PRA-'), courseName: course?.name || form.courseName, trainerName: trainer?.name || form.trainerName, createdBy: 'Super Admin', createdDate: editId ? (practical.rows.find(x => x.id === editId)?.createdDate || Sh.today()) : Sh.today(), updatedDate: Sh.today() };
    if (editId) { practical.setRows(prev => prev.map(x => x.id === editId ? { ...x, ...payload } : x)); practical.pushRow(payload as any); }
    else { practical.setRows(prev => [payload as any, ...prev]); practical.pushRow(payload as any); }
    setModal(false);
  };

  const remove = (id: string) => { const s = practical.rows.find(x => x.id === id); if (s) practical.pushRow({ ...s, status: 'Cancelled', updatedDate: Sh.today() } as any); practical.setRows(prev => prev.filter(x => x.id !== id)); };

  return (
    <div>
      <Sh.Toolbar>
        <h2 style={{ margin: 0, fontSize: 20, flex: 1 }}>Practical / Outdoor Sessions</h2>
        <button className="btn btn-primary" onClick={openAdd}>+ New Practical Session</button>
      </Sh.Toolbar>
      <PageSummary label="Practical summary" items={(() => { const p = datasets.practical.rows; const noSafety = p.filter((x: any) => !x.safetyApprovedBy && !/complete|cancel/i.test(String(x.status))); return [
  { label: 'Outdoor sessions', value: p.length, caption: `${count(p, (x: any) => inMonth(x.date))} this month` },
  { label: 'Next 7 days', value: count(p, (x: any) => withinDays(x.date, 7)), caption: 'Check weather and equipment' },
  { label: 'Safety not approved', value: noSafety.length, caption: 'Cannot run until approved', tone: noSafety.length ? 'crit' : 'ok' },
  { label: 'Completed', value: count(p, (x: any) => /complete|done/i.test(String(x.status))), caption: 'Delivered' },
] as SummaryItem[]; })()} />
      <Sh.DataTable
        rows={practical.rows}
        ariaLabel="Practical and outdoor sessions"
        searchPlaceholder="Search session, course, trainer, location…"
        exportName="training-practical-sessions"
        emptyMessage="No practical sessions."
        stickyFirstColumn
        columns={[
          { key: 'sessionId', label: 'Session', width: 110 },
          { key: 'courseName', label: 'Course' },
          { key: 'trainerName', label: 'Trainer' },
          { key: 'location', label: 'Location' },
          { key: 'date', label: 'Date', width: 120 },
          { key: 'duration', label: 'Duration', width: 100, align: 'right', numeric: true, render: value => `${Number(value) || 0}h` },
          { key: 'safety', label: 'Safety Approved', width: 210, sortable: false, render: (_, s) => s.safetyApprovedBy ? `${s.safetyApprovedBy} (${s.safetyApprovedDate})` : '—' },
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
        <Sh.Modal title={editId ? 'Edit Practical Session' : 'New Practical Session'} onClose={() => setModal(false)} width={720}
          footer={<><button className="btn btn-outline" onClick={() => setModal(false)}>Cancel</button><button className="btn btn-primary" onClick={submit as any}>Save</button></>}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Sh.Field label="Course"><select className="form-select" value={form.courseId} onChange={e => { const c = courses.rows.find(x => x.id === e.target.value); setForm({ ...form, courseId: e.target.value, courseName: c?.name || '' }); }}>{courses.rows.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Sh.Field>
            <Sh.Field label="Batch"><select className="form-select" value={form.batchId} onChange={e => setForm({ ...form, batchId: e.target.value })}>{batches.rows.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Sh.Field>
            <Sh.Field label="Trainer"><select className="form-select" value={form.trainerId} onChange={e => { const t = trainers.rows.find(x => x.id === e.target.value); setForm({ ...form, trainerId: e.target.value, trainerName: t?.name || '' }); }}>{trainers.rows.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Sh.Field>
            <Sh.Field label="Location"><input className="form-input" value={form.location} onChange={e => setForm({ ...form, location: e.target.value })} /></Sh.Field>
            <Sh.Field label="Route"><input className="form-input" value={form.route} onChange={e => setForm({ ...form, route: e.target.value })} /></Sh.Field>
            <Sh.Field label="Date"><input type="date" className="form-input" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></Sh.Field>
            <Sh.Field label="Start Time"><input type="time" className="form-input" value={form.startTime} onChange={e => setForm({ ...form, startTime: e.target.value })} /></Sh.Field>
            <Sh.Field label="End Time"><input type="time" className="form-input" value={form.endTime} onChange={e => setForm({ ...form, endTime: e.target.value })} /></Sh.Field>
            <Sh.Field label="Duration (h)"><input type="number" className="form-input" value={form.duration} onChange={e => setForm({ ...form, duration: Number(e.target.value) })} /></Sh.Field>
            <Sh.Field label="Capacity"><input type="number" className="form-input" value={form.capacity} onChange={e => setForm({ ...form, capacity: Number(e.target.value) })} /></Sh.Field>
            <Sh.Field label="Status"><select className="form-select" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>{Sh.SESSION_STATUSES.map(x => <option key={x}>{x}</option>)}</select></Sh.Field>
            <Sh.Field label="Weather"><input className="form-input" value={form.weather} onChange={e => setForm({ ...form, weather: e.target.value })} /></Sh.Field>
          </div>
          <Sh.Field label="Safety Checklist"><textarea className="form-textarea" value={form.safetyChecklist} onChange={e => setForm({ ...form, safetyChecklist: e.target.value })} placeholder="Pre-session safety checks, equipment, briefings..." /></Sh.Field>
          <Sh.Field label="Safety Approved By"><input className="form-input" value={form.safetyApprovedBy} onChange={e => setForm({ ...form, safetyApprovedBy: e.target.value, safetyApprovedDate: e.target.value ? Sh.today() : '' })} /></Sh.Field>
          <Sh.Field label="Emergency Contacts"><textarea className="form-textarea" value={form.emergencyContacts} onChange={e => setForm({ ...form, emergencyContacts: e.target.value })} /></Sh.Field>
          <Sh.Field label="Equipment"><input className="form-input" value={form.equipment} onChange={e => setForm({ ...form, equipment: e.target.value })} /></Sh.Field>
          <Sh.Field label="Notes"><textarea className="form-textarea" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></Sh.Field>
        </Sh.Modal>
      )}
    </div>
  );
}
