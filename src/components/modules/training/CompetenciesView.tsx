'use client';
import React, { useState } from 'react';
import { PageSummary, type SummaryItem, count, sum, n0, inMonth, inYear, isPast, withinDays, aedShort } from '@/components/ui/PageSummary';
import * as Sh from '../training/shared';

export default function CompetenciesView({ datasets }: { datasets: Sh.TrainingDatasets; setTab: (v: Sh.View) => void }) {
  const { competencies, studentCompetencies, courses, students } = datasets;
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState<any>({ code: '', name: '', description: '', courseId: '', courseName: '', required: 1, category: '' });
  const [assignModal, setAssignModal] = useState<Sh.Competency | null>(null);
  const [selStudent, setSelStudent] = useState('');

  const openAdd = () => { setForm({ code: Sh.nextRef(competencies.rows, 'code', 'COMP-'), name: '', description: '', courseId: '', courseName: '', required: 1, category: '' }); setModal(true); };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const course = courses.rows.find(c => c.id === form.courseId);
    const payload = { ...form, id: Sh.uid(), courseName: course?.name || form.courseName, createdBy: 'Super Admin', createdDate: Sh.today() };
    competencies.setRows(prev => [payload as any, ...prev]); competencies.pushRow(payload as any);
    setModal(false);
  };
  const remove = (id: string) => { const c = competencies.rows.find(x => x.id === id); if (c) competencies.pushRow({ ...c } as any); competencies.setRows(prev => prev.filter(x => x.id !== id)); };

  const assign = () => {
    if (!assignModal || !selStudent) return;
    const comp = assignModal;
    const payload: Sh.StudentCompetency = { id: Sh.uid(), studentId: selStudent, competencyId: comp.id, competencyName: comp.name, status: 'Not Started', achievedDate: '', evidence: '', verifiedBy: '' };
    studentCompetencies.setRows(prev => [payload, ...prev]); studentCompetencies.pushRow(payload);
    setAssignModal(null); setSelStudent('');
  };

  const setStatus = (id: string, status: Sh.StudentCompetency['status']) => {
    studentCompetencies.mutateField(id, { status, achievedDate: status === 'Achieved' ? Sh.today() : '' });
  };

  return (
    <div>
      <Sh.Toolbar>
        <h2 style={{ margin: 0, fontSize: 20, flex: 1 }}>Competencies</h2>
        <button className="btn btn-primary" onClick={openAdd}>+ New Competency</button>
      </Sh.Toolbar>
      <PageSummary label="Competencies summary" items={(() => { const c = datasets.competencies.rows; const s = datasets.studentCompetencies.rows; return [
  { label: 'Competencies', value: c.length, caption: `${count(c, (x: any) => n0(x.required) > 0)} required` },
  { label: 'Achieved', value: count(s, (x: any) => x.status === 'Achieved'), caption: 'Learner competencies signed off' },
  { label: 'In progress', value: count(s, (x: any) => x.status === 'In Progress'), caption: 'Working towards' },
  { label: 'Expired', value: count(s, (x: any) => x.status === 'Expired'), caption: 'Need renewal', tone: count(s, (x: any) => x.status === 'Expired') ? 'warn' : undefined },
] as SummaryItem[]; })()} />
      <Sh.DataTable
        rows={competencies.rows}
        ariaLabel="Training competencies"
        searchPlaceholder="Search code, name, course…"
        exportName="training-competencies"
        emptyMessage="No competencies."
        stickyFirstColumn
        columns={[
          { key: 'code', label: 'Code', width: 120 },
          { key: 'name', label: 'Competency' },
          { key: 'courseName', label: 'Course' },
          { key: 'category', label: 'Category', width: 140 },
          { key: 'required', label: 'Required', width: 100, render: value => value ? 'Yes' : 'No' },
          {
            key: 'actions', label: 'Actions', width: 160, sortable: false,
            render: (_, c) => (
              <>
                <button className="btn btn-outline btn-sm" onClick={() => { setAssignModal(c as Sh.Competency); setSelStudent(''); }}>Assign</button>{' '}
                <button className="btn btn-outline btn-sm" onClick={() => remove(String(c.id))}>Delete</button>
              </>
            ),
          },
        ]}
      />

      <h3 style={{ marginTop: 16 }}>Student Competency Status</h3>
      <Sh.DataTable
        rows={studentCompetencies.rows}
        ariaLabel="Student competency status"
        searchPlaceholder="Search student or competency…"
        exportName="training-student-competencies"
        emptyMessage="No assignments."
        stickyFirstColumn
        columns={[
          { key: 'studentName', label: 'Student', value: sc => students.rows.find(s => s.id === sc.studentId)?.name || sc.studentId, render: (_, sc) => students.rows.find(s => s.id === sc.studentId)?.name || String(sc.studentId) },
          { key: 'competencyName', label: 'Competency' },
          { key: 'status', label: 'Status', width: 130, render: (_, sc) => <span style={{ color: Sh.statusColor(String(sc.status)) }}>{String(sc.status)}</span> },
          { key: 'achievedDate', label: 'Achieved', width: 120, render: value => value ? String(value) : '—' },
          {
            key: 'actions', label: 'Update', width: 160, sortable: false,
            render: (_, sc) => (
              <select className="form-select" value={String(sc.status)} onChange={e => setStatus(String(sc.id), e.target.value as Sh.StudentCompetency['status'])} style={{ width: 140 }}>
                {Sh.COMPETENCY_STATUSES.map(x => <option key={x}>{x}</option>)}
              </select>
            ),
          },
        ]}
      />

      {modal && (
        <Sh.Modal title="New Competency" onClose={() => setModal(false)} width={520}
          footer={<><button className="btn btn-outline" onClick={() => setModal(false)}>Cancel</button><button className="btn btn-primary" onClick={submit as any}>Save</button></>}>
          <Sh.Field label="Code"><input className="form-input" value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} /></Sh.Field>
          <Sh.Field label="Name"><input className="form-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></Sh.Field>
          <Sh.Field label="Course"><select className="form-select" value={form.courseId} onChange={e => { const c = courses.rows.find(x => x.id === e.target.value); setForm({ ...form, courseId: e.target.value, courseName: c?.name || '' }); }}>{courses.rows.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Sh.Field>
          <Sh.Field label="Category"><input className="form-input" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} /></Sh.Field>
          <Sh.Field label="Required"><select className="form-select" value={form.required} onChange={e => setForm({ ...form, required: Number(e.target.value) })}><option value={1}>Yes</option><option value={0}>No</option></select></Sh.Field>
          <Sh.Field label="Description"><textarea className="form-textarea" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></Sh.Field>
        </Sh.Modal>
      )}
      {assignModal && (
        <Sh.Modal title={`Assign Competency: ${assignModal.name}`} onClose={() => setAssignModal(null)} width={420}
          footer={<><button className="btn btn-outline" onClick={() => setAssignModal(null)}>Cancel</button><button className="btn btn-primary" onClick={assign}>Assign</button></>}>
          <Sh.Field label="Student"><select className="form-select" value={selStudent} onChange={e => setSelStudent(e.target.value)}>{students.rows.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Sh.Field>
        </Sh.Modal>
      )}
    </div>
  );
}
