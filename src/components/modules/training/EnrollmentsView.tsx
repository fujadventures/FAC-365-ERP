'use client';
import React, { useState } from 'react';
import { PageSummary, type SummaryItem, count, sum, n0, inMonth, inYear, isPast, withinDays, aedShort } from '@/components/ui/PageSummary';
import * as Sh from '../training/shared';

export default function EnrollmentsView({ datasets }: { datasets: Sh.TrainingDatasets; setTab: (v: Sh.View) => void }) {
  const { enrollments, students, courses, batches } = datasets;
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState<any>({ studentId: '', studentName: '', courseId: '', courseName: '', batchId: '', batchName: '', enrollDate: Sh.today(), status: 'Confirmed', priceBreakdown: '', discount: 0, total: 0, paid: 0, outstanding: 0, paymentStatus: 'Unpaid', notes: '' });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const student = students.rows.find(s => s.id === form.studentId);
    const course = courses.rows.find(c => c.id === form.courseId);
    const batch = batches.rows.find(b => b.id === form.batchId);
    const total = (form.total || course?.price || 0) - (form.discount || 0);
    const payload: Sh.Enrollment = { ...form, id: Sh.uid(), studentName: student?.name || '', courseName: course?.name || '', batchName: batch?.name || '', total, outstanding: total - (form.paid || 0), paymentStatus: (form.paid || 0) >= total ? 'Paid' : ((form.paid || 0) > 0 ? 'Partial' : 'Unpaid'), createdBy: 'Super Admin', createdDate: Sh.nowStr(), updatedDate: Sh.nowStr() };
    enrollments.setRows(prev => [payload, ...prev]); enrollments.pushRow(payload);
    // update course enrolledCount
    if (course) courses.mutateField(course.id, { enrolledCount: (course.enrolledCount || 0) + 1 });
    if (batch) batches.mutateField(batch.id, { enrolledCount: (batch.enrolledCount || 0) + 1 });
    setModal(false);
  };

  const remove = (id: string) => { const e = enrollments.rows.find(x => x.id === id); if (e) enrollments.pushRow({ ...e, status: 'Cancelled', updatedDate: Sh.nowStr() } as any); enrollments.setRows(prev => prev.filter(x => x.id !== id)); };

  return (
    <div>
      <Sh.Toolbar>
        <h2 style={{ margin: 0, fontSize: 20, flex: 1 }}>Enrollments</h2>
        <button className="btn btn-primary" onClick={() => setModal(true)}>+ Enroll Student</button>
      </Sh.Toolbar>
      <PageSummary label="Enrollments summary" items={(() => { const e = datasets.enrollments.rows; return [
  { label: 'Enrolments', value: e.length, caption: `${count(e, (x: any) => inMonth(x.enrollDate))} this month` },
  { label: 'Billed', value: aedShort(sum(e, (x: any) => n0(x.total))), caption: 'Total of all enrolments' },
  { label: 'Collected', value: aedShort(sum(e, (x: any) => n0(x.paid))), caption: 'Paid so far' },
  { label: 'Outstanding', value: aedShort(sum(e, (x: any) => n0(x.outstanding))), caption: `${count(e, (x: any) => n0(x.outstanding) > 0)} learners still owe`, tone: sum(e, (x: any) => n0(x.outstanding)) > 0 ? 'warn' : 'ok' },
] as SummaryItem[]; })()} />
      <Sh.DataTable
        rows={enrollments.rows}
        ariaLabel="Training enrollments"
        searchPlaceholder="Search student, course, batch, payment status…"
        exportName="training-enrollments"
        emptyMessage="No enrollments."
        stickyFirstColumn
        totals={{
          studentName: 'Total',
          total: Sh.formatMoney(Sh.sum(enrollments.rows, 'total')),
          paid: Sh.formatMoney(Sh.sum(enrollments.rows, 'paid')),
          outstanding: Sh.formatMoney(Sh.sum(enrollments.rows, 'outstanding')),
        }}
        columns={[
          { key: 'studentName', label: 'Student' },
          { key: 'courseName', label: 'Course' },
          { key: 'batchName', label: 'Batch' },
          { key: 'enrollDate', label: 'Enroll Date', width: 130 },
          { key: 'status', label: 'Status', width: 110, render: (_, e) => <span style={{ color: Sh.statusColor(String(e.status)) }}>{String(e.status)}</span> },
          { key: 'total', label: 'Total', width: 120, align: 'right', numeric: true, render: value => Sh.formatMoney(Number(value) || 0) },
          { key: 'paid', label: 'Paid', width: 120, align: 'right', numeric: true, render: value => Sh.formatMoney(Number(value) || 0) },
          { key: 'outstanding', label: 'Outstanding', width: 130, align: 'right', numeric: true, render: value => Sh.formatMoney(Number(value) || 0) },
          { key: 'paymentStatus', label: 'Payment', width: 110, render: (_, e) => <span style={{ color: Sh.statusColor(String(e.paymentStatus)) }}>{String(e.paymentStatus)}</span> },
          {
            key: 'actions', label: 'Actions', width: 110, sortable: false,
            render: (_, e) => <button className="btn btn-outline btn-sm" onClick={() => remove(String(e.id))}>Cancel</button>,
          },
        ]}
      />
      {modal && (
        <Sh.Modal title="Enroll Student" onClose={() => setModal(false)} width={520}
          footer={<><button className="btn btn-outline" onClick={() => setModal(false)}>Cancel</button><button className="btn btn-primary" onClick={submit as any}>Enroll</button></>}>
          <Sh.Field label="Student"><select className="form-select" value={form.studentId} onChange={e => { const s = students.rows.find(x => x.id === e.target.value); setForm({ ...form, studentId: e.target.value, studentName: s?.name || '' }); }}>{students.rows.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Sh.Field>
          <Sh.Field label="Course"><select className="form-select" value={form.courseId} onChange={e => { const c = courses.rows.find(x => x.id === e.target.value); setForm({ ...form, courseId: e.target.value, courseName: c?.name || '', total: c?.price || 0 }); }}>{courses.rows.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Sh.Field>
          <Sh.Field label="Batch"><select className="form-select" value={form.batchId} onChange={e => { const b = batches.rows.find(x => x.id === e.target.value); setForm({ ...form, batchId: e.target.value, batchName: b?.name || '' }); }}>{batches.rows.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Sh.Field>
          <Sh.Field label="Discount"><input type="number" className="form-input" value={form.discount} onChange={e => setForm({ ...form, discount: Number(e.target.value) })} /></Sh.Field>
          <Sh.Field label="Paid"><input type="number" className="form-input" value={form.paid} onChange={e => setForm({ ...form, paid: Number(e.target.value) })} /></Sh.Field>
          <Sh.Field label="Status"><select className="form-select" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>{Sh.ENROLLMENT_STATUSES.map(x => <option key={x}>{x}</option>)}</select></Sh.Field>
          <Sh.Field label="Notes"><textarea className="form-textarea" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></Sh.Field>
        </Sh.Modal>
      )}
    </div>
  );
}
