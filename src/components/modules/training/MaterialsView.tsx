'use client';
import React, { useState } from 'react';
import { PageSummary, type SummaryItem, count, sum, n0, inMonth, inYear, isPast, withinDays, aedShort } from '@/components/ui/PageSummary';
import * as Sh from '../training/shared';

export default function MaterialsView({ datasets }: { datasets: Sh.TrainingDatasets; setTab: (v: Sh.View) => void }) {
  const { materials, courses } = datasets;
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState<any>({ courseId: '', courseName: '', title: '', type: 'PDF', url: '', description: '', accessRoles: 'All', version: 1 });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const course = courses.rows.find(c => c.id === form.courseId);
    const payload = { ...form, id: Sh.uid(), courseName: course?.name || form.courseName, uploadedBy: 'Super Admin', uploadedAt: Sh.nowStr(), downloads: 0 };
    materials.setRows(prev => [payload as any, ...prev]); materials.pushRow(payload as any);
    setModal(false);
  };

  const remove = (id: string) => { const m = materials.rows.find(x => x.id === id); if (m) materials.pushRow({ ...m } as any); materials.setRows(prev => prev.filter(x => x.id !== id)); };

  return (
    <div>
      <Sh.Toolbar>
        <h2 style={{ margin: 0, fontSize: 20, flex: 1 }}>Training Materials</h2>
        <button className="btn btn-primary" onClick={() => setModal(true)}>+ Add Material</button>
      </Sh.Toolbar>
      <PageSummary label="Materials summary" items={(() => { const m = datasets.materials.rows; return [
  { label: 'Materials', value: m.length, caption: `${new Set(m.map((x: any) => x.courseId)).size} courses covered` },
  { label: 'Downloads', value: sum(m, (x: any) => n0(x.downloads)), caption: 'All time' },
  { label: 'Added this month', value: count(m, (x: any) => inMonth(x.uploadedAt)), caption: 'New or updated' },
] as SummaryItem[]; })()} />
      <Sh.DataTable
        rows={materials.rows}
        ariaLabel="Training materials"
        searchPlaceholder="Search title, course, type…"
        exportName="training-materials"
        emptyMessage="No materials."
        stickyFirstColumn
        columns={[
          { key: 'title', label: 'Title' },
          { key: 'courseName', label: 'Course' },
          { key: 'type', label: 'Type', width: 100 },
          { key: 'uploadedAt', label: 'Uploaded', width: 150 },
          { key: 'downloads', label: 'Downloads', width: 110, align: 'right', numeric: true },
          { key: 'accessRoles', label: 'Access', width: 130 },
          {
            key: 'actions', label: 'Actions', width: 110, sortable: false,
            render: (_, m) => <button className="btn btn-outline btn-sm" onClick={() => remove(String(m.id))}>Delete</button>,
          },
        ]}
      />
      {modal && (
        <Sh.Modal title="Add Material" onClose={() => setModal(false)} width={520}
          footer={<><button className="btn btn-outline" onClick={() => setModal(false)}>Cancel</button><button className="btn btn-primary" onClick={submit as any}>Save</button></>}>
          <Sh.Field label="Course"><select className="form-select" value={form.courseId} onChange={e => { const c = courses.rows.find(x => x.id === e.target.value); setForm({ ...form, courseId: e.target.value, courseName: c?.name || '' }); }}>{courses.rows.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Sh.Field>
          <Sh.Field label="Title"><input className="form-input" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} /></Sh.Field>
          <Sh.Field label="Type"><select className="form-select" value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}>{Sh.MATERIAL_TYPES.map(x => <option key={x}>{x}</option>)}</select></Sh.Field>
          <Sh.Field label="URL"><input className="form-input" value={form.url} onChange={e => setForm({ ...form, url: e.target.value })} /></Sh.Field>
          <Sh.Field label="Access Roles"><input className="form-input" value={form.accessRoles} onChange={e => setForm({ ...form, accessRoles: e.target.value })} /></Sh.Field>
          <Sh.Field label="Description"><textarea className="form-textarea" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></Sh.Field>
        </Sh.Modal>
      )}
    </div>
  );
}
