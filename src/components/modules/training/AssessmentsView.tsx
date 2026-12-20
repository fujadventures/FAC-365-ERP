'use client';
import React, { useState } from 'react';
import { PageSummary, type SummaryItem, count, sum, n0, inMonth, inYear, isPast, withinDays, aedShort } from '@/components/ui/PageSummary';
import * as Sh from '../training/shared';

export default function AssessmentsView({ datasets }: { datasets: Sh.TrainingDatasets; setTab: (v: Sh.View) => void }) {
  const { assessments, assessmentResults, courses, batches, trainers, students, enrollments } = datasets;
  const [modal, setModal] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<any>({ courseId: '', courseName: '', batchId: '', name: '', type: 'Quiz', totalMarks: 100, passingMarks: 50, date: Sh.today(), trainerId: '', trainerName: '', status: 'Scheduled', instructions: '', weight: 1 });
  const [resultModal, setResultModal] = useState<Sh.Assessment | null>(null);
  const [marks, setMarks] = useState<Record<string, number>>({});
  const [comments, setComments] = useState<Record<string, string>>({});

  const openAdd = () => { setEditId(null); setModal(true); };
  const openEdit = (a: any) => { setEditId(a.id); setForm({ ...a }); setModal(true); };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const course = courses.rows.find(c => c.id === form.courseId);
    const trainer = trainers.rows.find(t => t.id === form.trainerId);
    const payload = { ...form, id: editId || Sh.uid(), courseName: course?.name || form.courseName, trainerName: trainer?.name || form.trainerName, createdBy: 'Super Admin', createdDate: editId ? (assessments.rows.find(x => x.id === editId)?.createdDate || Sh.today()) : Sh.today(), updatedDate: Sh.today() };
    if (editId) { assessments.setRows(prev => prev.map(x => x.id === editId ? { ...x, ...payload } : x)); assessments.pushRow(payload as any); }
    else { assessments.setRows(prev => [payload as any, ...prev]); assessments.pushRow(payload as any); }
    setModal(false);
  };

  const remove = (id: string) => { const a = assessments.rows.find(x => x.id === id); if (a) assessments.pushRow({ ...a, status: 'Cancelled', updatedDate: Sh.today() } as any); assessments.setRows(prev => prev.filter(x => x.id !== id)); };

  const saveResults = () => {
    if (!resultModal) return;
    const batchStudents = students.rows.filter(s => resultModal.batchId ? (datasets.enrollments.rows.filter(e => e.batchId === resultModal.batchId).some(e => e.studentId === s.id)) : true);
    const list = batchStudents.length ? batchStudents : students.rows;
    list.forEach(s => {
      const m = marks[s.id];
      if (m === undefined) return;
      const status = m >= resultModal.passingMarks ? 'Pass' : 'Fail';
      const payload: Sh.AssessmentResult = { id: Sh.uid(), assessmentId: resultModal.id, studentId: s.id, studentName: s.name, marks: m, status, trainerComments: comments[s.id] || '', date: Sh.today(), createdBy: 'Super Admin', createdDate: Sh.nowStr() };
      assessmentResults.setRows(prev => [payload, ...prev.filter(r => !(r.assessmentId === resultModal.id && r.studentId === s.id))]);
      assessmentResults.pushRow(payload);
    });
    setResultModal(null); setMarks({}); setComments({});
  };

  return (
    <div>
      <Sh.Toolbar>
        <h2 style={{ margin: 0, fontSize: 20, flex: 1 }}>Assessments</h2>
        <button className="btn btn-primary" onClick={openAdd}>+ New Assessment</button>
      </Sh.Toolbar>
      <PageSummary label="Assessments summary" items={(() => { const a = datasets.assessments.rows; const r = datasets.assessmentResults.rows; const passed = count(r, (x: any) => /pass/i.test(String(x.status))); return [
  { label: 'Assessments', value: a.length, caption: `${count(a, (x: any) => withinDays(x.date, 14))} in the next 14 days` },
  { label: 'Results recorded', value: r.length, caption: 'Marks entered' },
  { label: 'Pass rate', value: r.length ? `${Math.round(passed / r.length * 100)}%` : '—', caption: `${passed} passed` },
  { label: 'Awaiting marks', value: count(a, (x: any) => isPast(x.date) && !r.some((y: any) => y.assessmentId === x.id)), caption: 'Held, no result yet', tone: count(a, (x: any) => isPast(x.date) && !r.some((y: any) => y.assessmentId === x.id)) ? 'warn' : undefined },
] as SummaryItem[]; })()} />
      <Sh.DataTable
        rows={assessments.rows}
        ariaLabel="Training assessments"
        searchPlaceholder="Search name, course, type, status…"
        exportName="training-assessments"
        emptyMessage="No assessments."
        stickyFirstColumn
        columns={[
          { key: 'name', label: 'Assessment' },
          { key: 'courseName', label: 'Course' },
          { key: 'type', label: 'Type', width: 110 },
          { key: 'date', label: 'Date', width: 120 },
          { key: 'marks', label: 'Pass/Total', width: 110, align: 'right', numeric: true, value: a => a.passingMarks, render: (_, a) => `${a.passingMarks}/${a.totalMarks}` },
          { key: 'status', label: 'Status', width: 120, render: (_, a) => <span style={{ color: Sh.statusColor(String(a.status)) }}>{String(a.status)}</span> },
          {
            key: 'actions', label: 'Actions', width: 230, sortable: false,
            render: (_, a) => (
              <>
                <button className="btn btn-outline btn-sm" onClick={() => openEdit(a)}>Edit</button>{' '}
                <button className="btn btn-outline btn-sm" onClick={() => setResultModal(a as Sh.Assessment)}>Results</button>{' '}
                <button className="btn btn-outline btn-sm" onClick={() => remove(String(a.id))}>Cancel</button>
              </>
            ),
          },
        ]}
      />
      {modal && (
        <Sh.Modal title={editId ? 'Edit Assessment' : 'New Assessment'} onClose={() => setModal(false)} width={620}
          footer={<><button className="btn btn-outline" onClick={() => setModal(false)}>Cancel</button><button className="btn btn-primary" onClick={submit as any}>Save</button></>}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Sh.Field label="Course"><select className="form-select" value={form.courseId} onChange={e => { const c = courses.rows.find(x => x.id === e.target.value); setForm({ ...form, courseId: e.target.value, courseName: c?.name || '' }); }}>{courses.rows.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Sh.Field>
            <Sh.Field label="Batch"><select className="form-select" value={form.batchId} onChange={e => setForm({ ...form, batchId: e.target.value })}>{batches.rows.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Sh.Field>
            <Sh.Field label="Name"><input className="form-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></Sh.Field>
            <Sh.Field label="Type"><select className="form-select" value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}>{Sh.ASSESSMENT_TYPES.map(x => <option key={x}>{x}</option>)}</select></Sh.Field>
            <Sh.Field label="Total Marks"><input type="number" className="form-input" value={form.totalMarks} onChange={e => setForm({ ...form, totalMarks: Number(e.target.value) })} /></Sh.Field>
            <Sh.Field label="Passing Marks"><input type="number" className="form-input" value={form.passingMarks} onChange={e => setForm({ ...form, passingMarks: Number(e.target.value) })} /></Sh.Field>
            <Sh.Field label="Date"><input type="date" className="form-input" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></Sh.Field>
            <Sh.Field label="Trainer"><select className="form-select" value={form.trainerId} onChange={e => { const t = trainers.rows.find(x => x.id === e.target.value); setForm({ ...form, trainerId: e.target.value, trainerName: t?.name || '' }); }}>{trainers.rows.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Sh.Field>
            <Sh.Field label="Status"><select className="form-select" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>{Sh.SESSION_STATUSES.map(x => <option key={x}>{x}</option>)}</select></Sh.Field>
            <Sh.Field label="Weight"><input type="number" className="form-input" value={form.weight} onChange={e => setForm({ ...form, weight: Number(e.target.value) })} /></Sh.Field>
          </div>
          <Sh.Field label="Instructions"><textarea className="form-textarea" value={form.instructions} onChange={e => setForm({ ...form, instructions: e.target.value })} /></Sh.Field>
        </Sh.Modal>
      )}
      {resultModal && (
        <Sh.Modal title={`Results — ${resultModal.name}`} onClose={() => setResultModal(null)} width={720}
          footer={<><button className="btn btn-outline" onClick={() => setResultModal(null)}>Cancel</button><button className="btn btn-primary" onClick={saveResults}>Save Results</button></>}>
          <table className="data-table">
            <thead><tr><th>Student</th><th>Marks</th><th>Comments</th></tr></thead>
            <tbody>
              {students.rows.filter(s => resultModal.batchId ? enrollments.rows.filter(e => e.batchId === resultModal.batchId).some(e => e.studentId === s.id) : true).map(s => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td><input type="number" className="form-input" style={{ width: 80 }} value={marks[s.id] ?? ''} onChange={e => setMarks({ ...marks, [s.id]: Number(e.target.value) })} /></td>
                  <td><input className="form-input" value={comments[s.id] || ''} onChange={e => setComments({ ...comments, [s.id]: e.target.value })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Sh.Modal>
      )}
    </div>
  );
}
