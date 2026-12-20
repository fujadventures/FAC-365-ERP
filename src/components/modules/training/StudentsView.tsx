'use client';
import React, { useState } from 'react';
import { PageSummary, type SummaryItem, count, sum, n0, inMonth, inYear, isPast, withinDays, aedShort } from '@/components/ui/PageSummary';
import * as Sh from '../training/shared';

export default function StudentsView({ datasets }: { datasets: Sh.TrainingDatasets; setTab: (v: Sh.View) => void }) {
  const { students, enrollments } = datasets;
  const [modal, setModal] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<any>({ name: '', gender: 'Male', nationality: '', idNumber: '', mobile: '', email: '', company: '', emergencyContact: '', address: '', status: 'Active', notes: '' });

  const openAdd = () => { setEditId(null); setForm({ name: '', gender: 'Male', nationality: '', idNumber: '', mobile: '', email: '', company: '', emergencyContact: '', address: '', status: 'Active', notes: '' }); setModal(true); };
  const openEdit = (s: any) => { setEditId(s.id); setForm({ ...s }); setModal(true); };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = { ...form, id: editId || Sh.uid(), registrationDate: editId ? (students.rows.find(x => x.id === editId)?.registrationDate || Sh.today()) : Sh.today(), createdBy: 'Super Admin', createdDate: editId ? (students.rows.find(x => x.id === editId)?.createdDate || Sh.today()) : Sh.today(), updatedDate: Sh.today(), softDeleted: 0 };
    if (editId) { students.setRows(prev => prev.map(x => x.id === editId ? { ...x, ...payload } : x)); students.pushRow(payload as any); }
    else { students.setRows(prev => [payload as any, ...prev]); students.pushRow(payload as any); }
    setModal(false);
  };

  const remove = (id: string) => { const s = students.rows.find(x => x.id === id); if (s) students.pushRow({ ...s, softDeleted: 1, status: 'Inactive', updatedDate: Sh.today() } as any); students.setRows(prev => prev.filter(x => x.id !== id)); };

  return (
    <div>
      <Sh.Toolbar>
        <h2 style={{ margin: 0, fontSize: 20, flex: 1 }}>Students</h2>
        <button className="btn btn-primary" onClick={openAdd}>+ New Student</button>
      </Sh.Toolbar>
      <PageSummary label="Students summary" items={(() => { const s = datasets.students.rows.filter((r: any) => !r.softDeleted); const e = datasets.enrollments.rows; return [
  { label: 'Learners', value: s.length, caption: `${count(s, (x: any) => x.status === 'Active')} active` },
  { label: 'Graduated', value: count(s, (x: any) => x.status === 'Graduated'), caption: 'Completed their programme' },
  { label: 'New this month', value: count(s, (x: any) => inMonth(x.registrationDate)), caption: 'Registered this month' },
  { label: 'With an enrolment', value: new Set(e.map((x: any) => x.studentId)).size, caption: `${s.length - new Set(e.map((x: any) => x.studentId)).size} not enrolled yet` },
  { label: 'UAE nationals', value: count(s, (x: any) => /emirat|uae/i.test(String(x.nationality))), caption: 'By recorded nationality' },
] as SummaryItem[]; })()} />
      <Sh.DataTable
        rows={students.rows.filter(s => !s.softDeleted)}
        ariaLabel="Training students"
        searchPlaceholder="Search name, nationality, ID, email…"
        exportName="training-students"
        emptyMessage="No students."
        stickyFirstColumn
        columns={[
          { key: 'name', label: 'Name' },
          { key: 'gender', label: 'Gender', width: 100 },
          { key: 'nationality', label: 'Nationality' },
          { key: 'idNumber', label: 'ID No.', width: 130 },
          { key: 'mobile', label: 'Mobile', width: 130 },
          { key: 'email', label: 'Email' },
          { key: 'status', label: 'Status', width: 110, render: (_, s) => <span style={{ color: Sh.statusColor(String(s.status)) }}>{String(s.status)}</span> },
          {
            key: 'enrollments', label: 'Enrollments', width: 120, align: 'right', numeric: true,
            value: s => enrollments.rows.filter(e => e.studentId === s.id).length,
          },
          {
            key: 'actions', label: 'Actions', width: 160, sortable: false,
            render: (_, s) => (
              <>
                <button className="btn btn-outline btn-sm" onClick={() => openEdit(s)}>Edit</button>{' '}
                <button className="btn btn-outline btn-sm" onClick={() => remove(String(s.id))}>Archive</button>
              </>
            ),
          },
        ]}
      />
      {modal && (
        <Sh.Modal title={editId ? 'Edit Student' : 'New Student'} onClose={() => setModal(false)} width={620}
          footer={<><button className="btn btn-outline" onClick={() => setModal(false)}>Cancel</button><button className="btn btn-primary" onClick={submit as any}>Save</button></>}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Sh.Field label="Name *"><input className="form-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required /></Sh.Field>
            <Sh.Field label="Gender"><select className="form-select" value={form.gender} onChange={e => setForm({ ...form, gender: e.target.value })}>{Sh.GENDERS.map(x => <option key={x}>{x}</option>)}</select></Sh.Field>
            <Sh.Field label="Nationality"><input className="form-input" value={form.nationality} onChange={e => setForm({ ...form, nationality: e.target.value })} /></Sh.Field>
            <Sh.Field label="ID Number"><input className="form-input" value={form.idNumber} onChange={e => setForm({ ...form, idNumber: e.target.value })} /></Sh.Field>
            <Sh.Field label="Mobile"><input className="form-input" value={form.mobile} onChange={e => setForm({ ...form, mobile: e.target.value })} /></Sh.Field>
            <Sh.Field label="Email"><input className="form-input" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></Sh.Field>
            <Sh.Field label="Company"><input className="form-input" value={form.company} onChange={e => setForm({ ...form, company: e.target.value })} /></Sh.Field>
            <Sh.Field label="Emergency Contact"><input className="form-input" value={form.emergencyContact} onChange={e => setForm({ ...form, emergencyContact: e.target.value })} /></Sh.Field>
            <Sh.Field label="Status"><select className="form-select" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>{Sh.STUDENT_STATUSES.map(x => <option key={x}>{x}</option>)}</select></Sh.Field>
          </div>
          <Sh.Field label="Address"><textarea className="form-textarea" value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} /></Sh.Field>
          <Sh.Field label="Notes"><textarea className="form-textarea" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></Sh.Field>
        </Sh.Modal>
      )}
    </div>
  );
}
