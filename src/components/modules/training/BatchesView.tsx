'use client';
import React, { useState } from 'react';
import { PageSummary, type SummaryItem, count, sum, n0, inMonth, inYear, isPast, withinDays, aedShort } from '@/components/ui/PageSummary';
import * as Sh from '../training/shared';

export default function BatchesView({ datasets }: { datasets: Sh.TrainingDatasets; setTab: (v: Sh.View) => void }) {
  const { batches, courses } = datasets;
  const [modal, setModal] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<any>({ courseId: '', courseName: '', name: '', code: '', startDate: Sh.today(), endDate: Sh.today(), capacity: 20, enrolledCount: 0, trainerId: '', trainerName: '', venue: '', status: 'Planned', notes: '' });

  const openAdd = () => { setEditId(null); setForm({ ...form, code: Sh.nextRef(batches.rows, 'code', 'BAT-'), name: '' }); setModal(true); };
  const openEdit = (b: any) => { setEditId(b.id); setForm({ ...b }); setModal(true); };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const course = courses.rows.find(c => c.id === form.courseId);
    const trainer = datasets_trainers_placeholder(form.trainerId);
    const payload = { ...form, id: editId || Sh.uid(), courseName: course?.name || form.courseName, trainerName: form.trainerName, createdBy: 'Super Admin', createdDate: editId ? (batches.rows.find(x => x.id === editId)?.createdDate || Sh.today()) : Sh.today(), updatedDate: Sh.today() };
    if (editId) { batches.setRows(prev => prev.map(x => x.id === editId ? { ...x, ...payload } : x)); batches.pushRow(payload as any); }
    else { batches.setRows(prev => [payload as any, ...prev]); batches.pushRow(payload as any); }
    setModal(false);
  };

  // helper inline
  function datasets_trainers_placeholder(id: string) { return id; }

  const remove = (id: string) => { const b = batches.rows.find(x => x.id === id); if (b) batches.pushRow({ ...b, status: 'Cancelled', updatedDate: Sh.today() } as any); batches.setRows(prev => prev.filter(x => x.id !== id)); };

  return (
    <div>
      <Sh.Toolbar>
        <h2 style={{ margin: 0, fontSize: 20, flex: 1 }}>Batches</h2>
        <button className="btn btn-primary" onClick={openAdd}>+ New Batch</button>
      </Sh.Toolbar>
      <PageSummary label="Batches summary" items={(() => { const b = datasets.batches.rows.filter((r: any) => !r.softDeleted); return [
  { label: 'Batches', value: b.length, caption: `${count(b, (x: any) => /progress|running|active/i.test(String(x.status)))} running now` },
  { label: 'Starting in 30 days', value: count(b, (x: any) => withinDays(x.startDate, 30)), caption: 'Check trainer and venue' },
  { label: 'Seats taken', value: `${sum(b, (x: any) => n0(x.enrolledCount))} / ${sum(b, (x: any) => n0(x.capacity))}`, caption: 'Enrolled against capacity' },
  { label: 'Full batches', value: count(b, (x: any) => n0(x.capacity) > 0 && n0(x.enrolledCount) >= n0(x.capacity)), caption: 'No seat left', tone: count(b, (x: any) => n0(x.capacity) > 0 && n0(x.enrolledCount) >= n0(x.capacity)) ? 'warn' : undefined },
  { label: 'Without a trainer', value: count(b, (x: any) => !x.trainerId), caption: 'Assign before the start date', tone: count(b, (x: any) => !x.trainerId) ? 'crit' : 'ok' },
] as SummaryItem[]; })()} />
      <Sh.DataTable
        rows={batches.rows}
        ariaLabel="Training batches"
        searchPlaceholder="Search code, batch, course, trainer…"
        exportName="training-batches"
        emptyMessage="No batches."
        stickyFirstColumn
        columns={[
          { key: 'code', label: 'Code', width: 120 },
          { key: 'name', label: 'Batch' },
          { key: 'courseName', label: 'Course' },
          { key: 'trainerName', label: 'Trainer' },
          { key: 'startDate', label: 'Start', width: 120 },
          { key: 'endDate', label: 'End', width: 120 },
          { key: 'capacity', label: 'Capacity', width: 100, align: 'right', numeric: true },
          { key: 'enrolledCount', label: 'Enrolled', width: 100, align: 'right', numeric: true },
          { key: 'status', label: 'Status', width: 110, render: (_, b) => <span style={{ color: Sh.statusColor(String(b.status)) }}>{String(b.status)}</span> },
          {
            key: 'actions', label: 'Actions', width: 170, sortable: false,
            render: (_, b) => (
              <>
                <button className="btn btn-outline btn-sm" onClick={() => openEdit(b)}>Edit</button>{' '}
                <button className="btn btn-outline btn-sm" onClick={() => remove(String(b.id))}>Cancel</button>
              </>
            ),
          },
        ]}
      />
      {modal && (
        <Sh.Modal title={editId ? 'Edit Batch' : 'New Batch'} onClose={() => setModal(false)} width={620}
          footer={<><button className="btn btn-outline" onClick={() => setModal(false)}>Cancel</button><button className="btn btn-primary" onClick={submit as any}>Save</button></>}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Sh.Field label="Course"><select className="form-select" value={form.courseId} onChange={e => { const c = courses.rows.find(x => x.id === e.target.value); setForm({ ...form, courseId: e.target.value, courseName: c?.name || '' }); }}>{courses.rows.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Sh.Field>
            <Sh.Field label="Batch name"><input className="form-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></Sh.Field>
            <Sh.Field label="Code"><input className="form-input" value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} /></Sh.Field>
            <Sh.Field label="Trainer"><select className="form-select" value={form.trainerId} onChange={e => { const t = datasets.trainers.rows.find(x => x.id === e.target.value); setForm({ ...form, trainerId: e.target.value, trainerName: t?.name || '' }); }}>{datasets.trainers.rows.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Sh.Field>
            <Sh.Field label="Start Date"><input type="date" className="form-input" value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })} /></Sh.Field>
            <Sh.Field label="End Date"><input type="date" className="form-input" value={form.endDate} onChange={e => setForm({ ...form, endDate: e.target.value })} /></Sh.Field>
            <Sh.Field label="Capacity"><input type="number" className="form-input" value={form.capacity} onChange={e => setForm({ ...form, capacity: Number(e.target.value) })} /></Sh.Field>
            <Sh.Field label="Venue"><input className="form-input" value={form.venue} onChange={e => setForm({ ...form, venue: e.target.value })} /></Sh.Field>
            <Sh.Field label="Status"><select className="form-select" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>{Sh.BATCH_STATUSES.map(x => <option key={x}>{x}</option>)}</select></Sh.Field>
          </div>
          <Sh.Field label="Notes"><textarea className="form-textarea" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></Sh.Field>
        </Sh.Modal>
      )}
    </div>
  );
}
