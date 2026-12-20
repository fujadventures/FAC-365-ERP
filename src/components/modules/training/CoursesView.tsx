'use client';
import React, { useState } from 'react';
import { PageSummary, type SummaryItem, count, sum, n0, inMonth, inYear, isPast, withinDays, aedShort } from '@/components/ui/PageSummary';
import * as Sh from '../training/shared';

export default function CoursesView({ datasets }: { datasets: Sh.TrainingDatasets; setTab: (v: Sh.View) => void }) {
  const { courses, competencies } = datasets;
  const [modal, setModal] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<any>({ code: '', name: '', category: Sh.TRAINING_CATEGORIES[0], description: '', syllabus: '', level: 'Beginner', mode: 'Offline', duration: '', classroomHours: 0, practicalHours: 0, capacity: 20, price: 0, registrationFee: 0, classroomFee: 0, practicalFee: 0, materialsFee: 0, assessmentFee: 0, certificateFee: 0, discount: 0, discountType: 'None', tax: 0, status: 'Draft', trainerId: '', prerequisites: '', competencies: [], assessmentRequirements: '', certificationRules: '', startDate: Sh.today(), endDate: Sh.today(), registrationDeadline: Sh.today(), venue: '', riskAssessment: '', equipment: '' });
  const openAdd = () => { setEditId(null); setForm({ ...form, code: Sh.nextRef(courses.rows, 'code', 'CRS-'), name: '', description: '' }); setModal(true); };
  const openEdit = (c: any) => { setEditId(c.id); setForm({ ...c, competencies: c.competencies || [] }); setModal(true); };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = { ...form, id: editId || Sh.uid(), enrolledCount: editId ? (courses.rows.find(x => x.id === editId)?.enrolledCount || 0) : 0, revenue: editId ? (courses.rows.find(x => x.id === editId)?.revenue || 0) : 0, completionRate: editId ? (courses.rows.find(x => x.id === editId)?.completionRate || 0) : 0, createdBy: 'Super Admin', createdDate: editId ? (courses.rows.find(x => x.id === editId)?.createdDate || Sh.today()) : Sh.today(), updatedDate: Sh.today(), updatedBy: 'Super Admin', softDeleted: 0, materials: form.materials || [] };
    if (editId) { courses.setRows(prev => prev.map(x => x.id === editId ? { ...x, ...payload } : x)); courses.pushRow(payload as any); }
    else { courses.setRows(prev => [payload as any, ...prev]); courses.pushRow(payload as any); }
    setModal(false);
  };

  const remove = (id: string) => {
    const c = courses.rows.find(x => x.id === id);
    if (c) courses.pushRow({ ...c, softDeleted: 1, status: 'Archived', updatedDate: Sh.today() } as any);
    courses.setRows(prev => prev.filter(x => x.id !== id));
  };

  return (
    <div>
      <Sh.Toolbar>
        <h2 style={{ margin: 0, fontSize: 20, flex: 1 }}>Courses & Programs</h2>
        <button className="btn btn-primary" onClick={openAdd}>+ New Course</button>
      </Sh.Toolbar>
      <PageSummary label="Courses summary" items={(() => { const c = datasets.courses.rows.filter((r: any) => !r.softDeleted); const open = c.filter((x: any) => /open|active|published/i.test(String(x.status))); return [
  { label: 'Courses', value: c.length, caption: `${open.length} open or running` },
  { label: 'Seats taken', value: `${sum(c, (x: any) => n0(x.enrolledCount))} / ${sum(c, (x: any) => n0(x.capacity))}`, caption: 'Enrolled against capacity' },
  { label: 'Registration closing', value: count(c, (x: any) => withinDays(x.registrationDeadline, 14)), caption: 'Deadline in the next 14 days', tone: count(c, (x: any) => withinDays(x.registrationDeadline, 14)) ? 'warn' : undefined },
  { label: 'Course revenue', value: aedShort(sum(c, (x: any) => n0(x.revenue))), caption: 'Recorded on the courses' },
  { label: 'Average completion', value: c.length ? `${Math.round(sum(c, (x: any) => n0(x.completionRate)) / c.length)}%` : '—', caption: 'Across all courses' },
] as SummaryItem[]; })()} />
      <Sh.DataTable
        rows={courses.rows.filter(c => !c.softDeleted)}
        ariaLabel="Training courses"
        searchPlaceholder="Search code, name, category…"
        exportName="training-courses"
        emptyMessage="No courses."
        stickyFirstColumn
        columns={[
          { key: 'code', label: 'Code', width: 120 },
          { key: 'name', label: 'Course' },
          { key: 'category', label: 'Category' },
          { key: 'level', label: 'Level', width: 110 },
          { key: 'mode', label: 'Mode', width: 100 },
          { key: 'status', label: 'Status', width: 110, render: (_, c) => <span style={{ color: Sh.statusColor(String(c.status)) }}>{String(c.status)}</span> },
          { key: 'capacity', label: 'Capacity', width: 100, align: 'right', numeric: true },
          { key: 'enrolledCount', label: 'Enrolled', width: 100, align: 'right', numeric: true },
          { key: 'price', label: 'Price', width: 120, align: 'right', numeric: true, render: value => Sh.formatMoney(Number(value) || 0) },
          {
            key: 'actions', label: 'Actions', width: 160, sortable: false,
            render: (_, c) => (
              <>
                <button className="btn btn-outline btn-sm" onClick={() => openEdit(c)}>Edit</button>{' '}
                <button className="btn btn-outline btn-sm" onClick={() => remove(String(c.id))}>Archive</button>
              </>
            ),
          },
        ]}
      />

      {modal && (
        <Sh.Modal title={editId ? 'Edit Course' : 'New Course'} onClose={() => setModal(false)} width={760}
          footer={<><button className="btn btn-outline" onClick={() => setModal(false)}>Cancel</button><button className="btn btn-primary" onClick={submit as any}>Save</button></>}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Sh.Field label="Code"><input className="form-input" value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} /></Sh.Field>
            <Sh.Field label="Name *"><input className="form-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required /></Sh.Field>
            <Sh.Field label="Category"><select className="form-select" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{Sh.TRAINING_CATEGORIES.map(x => <option key={x}>{x}</option>)}</select></Sh.Field>
            <Sh.Field label="Level"><select className="form-select" value={form.level} onChange={e => setForm({ ...form, level: e.target.value })}>{Sh.TRAINING_LEVELS.map(x => <option key={x}>{x}</option>)}</select></Sh.Field>
            <Sh.Field label="Mode"><select className="form-select" value={form.mode} onChange={e => setForm({ ...form, mode: e.target.value })}>{Sh.TRAINING_MODES.map(x => <option key={x}>{x}</option>)}</select></Sh.Field>
            <Sh.Field label="Status"><select className="form-select" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>{Sh.TRAINING_STATUSES.map(x => <option key={x}>{x}</option>)}</select></Sh.Field>
            <Sh.Field label="Duration"><input className="form-input" value={form.duration} onChange={e => setForm({ ...form, duration: e.target.value })} /></Sh.Field>
            <Sh.Field label="Capacity"><input type="number" className="form-input" value={form.capacity} onChange={e => setForm({ ...form, capacity: Number(e.target.value) })} /></Sh.Field>
            <Sh.Field label="Classroom Hours"><input type="number" className="form-input" value={form.classroomHours} onChange={e => setForm({ ...form, classroomHours: Number(e.target.value) })} /></Sh.Field>
            <Sh.Field label="Practical Hours"><input type="number" className="form-input" value={form.practicalHours} onChange={e => setForm({ ...form, practicalHours: Number(e.target.value) })} /></Sh.Field>
            <Sh.Field label="Price"><input type="number" className="form-input" value={form.price} onChange={e => setForm({ ...form, price: Number(e.target.value) })} /></Sh.Field>
            <Sh.Field label="Registration Fee"><input type="number" className="form-input" value={form.registrationFee} onChange={e => setForm({ ...form, registrationFee: Number(e.target.value) })} /></Sh.Field>
            <Sh.Field label="Start Date"><input type="date" className="form-input" value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })} /></Sh.Field>
            <Sh.Field label="End Date"><input type="date" className="form-input" value={form.endDate} onChange={e => setForm({ ...form, endDate: e.target.value })} /></Sh.Field>
            <Sh.Field label="Registration Deadline"><input type="date" className="form-input" value={form.registrationDeadline} onChange={e => setForm({ ...form, registrationDeadline: e.target.value })} /></Sh.Field>
            <Sh.Field label="Venue"><input className="form-input" value={form.venue} onChange={e => setForm({ ...form, venue: e.target.value })} /></Sh.Field>
          </div>
          <Sh.Field label="Description"><textarea className="form-textarea" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></Sh.Field>
          <Sh.Field label="Syllabus"><textarea className="form-textarea" value={form.syllabus} onChange={e => setForm({ ...form, syllabus: e.target.value })} /></Sh.Field>
          <Sh.Field label="Prerequisites"><input className="form-input" value={form.prerequisites} onChange={e => setForm({ ...form, prerequisites: e.target.value })} /></Sh.Field>
          <Sh.Field label="Assessment Requirements"><textarea className="form-textarea" value={form.assessmentRequirements} onChange={e => setForm({ ...form, assessmentRequirements: e.target.value })} /></Sh.Field>
          <Sh.Field label="Certification Rules"><textarea className="form-textarea" value={form.certificationRules} onChange={e => setForm({ ...form, certificationRules: e.target.value })} /></Sh.Field>
          <Sh.Field label="Risk Assessment"><textarea className="form-textarea" value={form.riskAssessment} onChange={e => setForm({ ...form, riskAssessment: e.target.value })} /></Sh.Field>
          <Sh.Field label="Equipment"><input className="form-input" value={form.equipment} onChange={e => setForm({ ...form, equipment: e.target.value })} /></Sh.Field>
        </Sh.Modal>
      )}
    </div>
  );
}
