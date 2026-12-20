'use client';
import React, { useState } from 'react';
import { PageSummary, type SummaryItem, count, sum, n0, inMonth, inYear, isPast, withinDays, aedShort } from '@/components/ui/PageSummary';
import * as Sh from '../training/shared';

export default function TrainersView({ datasets }: { datasets: Sh.TrainingDatasets; setTab: (v: Sh.View) => void }) {
  const { trainers } = datasets;
  const [modal, setModal] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<any>({ name: '', nationality: '', contact: '', email: '', qualifications: '', certifications: '', expertise: '', experience: 0, status: 'Active', rating: 0, competencyAreas: '', availability: '', qualificationExpiry: '', practicalAuthorized: 0, notes: '' });

  const openAdd = () => { setEditId(null); setForm({ name: '', nationality: '', contact: '', email: '', qualifications: '', certifications: '', expertise: '', experience: 0, status: 'Active', rating: 0, competencyAreas: '', availability: '', qualificationExpiry: '', practicalAuthorized: 0, notes: '' }); setModal(true); };
  const openEdit = (t: any) => { setEditId(t.id); setForm({ ...t, expertise: (t.expertise || []).join(', '), competencyAreas: (t.competencyAreas || []).join(', ') }); setModal(true); };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = { ...form, id: editId || Sh.uid(), expertise: String(form.expertise).split(',').map((s: string) => s.trim()).filter(Boolean), competencyAreas: String(form.competencyAreas).split(',').map((s: string) => s.trim()).filter(Boolean), sessionsCompleted: editId ? (trainers.rows.find(x => x.id === editId)?.sessionsCompleted || 0) : 0, createdBy: 'Super Admin', createdDate: editId ? (trainers.rows.find(x => x.id === editId)?.createdDate || Sh.today()) : Sh.today(), updatedDate: Sh.today(), softDeleted: 0 };
    if (editId) { trainers.setRows(prev => prev.map(x => x.id === editId ? { ...x, ...payload } : x)); trainers.pushRow(payload as any); }
    else { trainers.setRows(prev => [payload as any, ...prev]); trainers.pushRow(payload as any); }
    setModal(false);
  };

  const remove = (id: string) => { const t = trainers.rows.find(x => x.id === id); if (t) trainers.pushRow({ ...t, softDeleted: 1, status: 'Inactive', updatedDate: Sh.today() } as any); trainers.setRows(prev => prev.filter(x => x.id !== id)); };

  return (
    <div>
      <Sh.Toolbar>
        <h2 style={{ margin: 0, fontSize: 20, flex: 1 }}>Trainers</h2>
        <button className="btn btn-primary" onClick={openAdd}>+ New Trainer</button>
      </Sh.Toolbar>
      <PageSummary label="Trainers summary" items={(() => { const t = datasets.trainers.rows.filter((r: any) => !r.softDeleted); const exp = t.filter((x: any) => withinDays(x.qualificationExpiry, 60)); return [
  { label: 'Trainers', value: t.length, caption: `${count(t, (x: any) => x.status === 'Active')} active` },
  { label: 'Cleared for outdoor', value: count(t, (x: any) => n0(x.practicalAuthorized) > 0), caption: 'Authorised for practical sessions' },
  { label: 'Qualification expiring', value: exp.length, caption: 'In the next 60 days', tone: exp.length ? 'warn' : 'ok' },
  { label: 'Qualification expired', value: count(t, (x: any) => isPast(x.qualificationExpiry)), caption: 'Must not lead a session', tone: count(t, (x: any) => isPast(x.qualificationExpiry)) ? 'crit' : 'ok' },
  { label: 'Sessions delivered', value: sum(t, (x: any) => n0(x.sessionsCompleted)), caption: 'All trainers' },
] as SummaryItem[]; })()} />
      <Sh.DataTable
        rows={trainers.rows.filter(t => !t.softDeleted)}
        ariaLabel="Training trainers"
        searchPlaceholder="Search name, nationality, expertise…"
        exportName="training-trainers"
        emptyMessage="No trainers."
        stickyFirstColumn
        columns={[
          { key: 'name', label: 'Name' },
          { key: 'nationality', label: 'Nationality' },
          { key: 'contact', label: 'Contact', width: 130 },
          { key: 'qualifications', label: 'Qualifications' },
          { key: 'experience', label: 'Experience', width: 110, align: 'right', numeric: true },
          { key: 'status', label: 'Status', width: 110, render: (_, t) => <span style={{ color: Sh.statusColor(String(t.status)) }}>{String(t.status)}</span> },
          { key: 'sessionsCompleted', label: 'Sessions', width: 100, align: 'right', numeric: true },
          { key: 'rating', label: 'Rating', width: 90, align: 'right', numeric: true },
          {
            key: 'actions', label: 'Actions', width: 160, sortable: false,
            render: (_, t) => (
              <>
                <button className="btn btn-outline btn-sm" onClick={() => openEdit(t)}>Edit</button>{' '}
                <button className="btn btn-outline btn-sm" onClick={() => remove(String(t.id))}>Archive</button>
              </>
            ),
          },
        ]}
      />
      {modal && (
        <Sh.Modal title={editId ? 'Edit Trainer' : 'New Trainer'} onClose={() => setModal(false)} width={620}
          footer={<><button className="btn btn-outline" onClick={() => setModal(false)}>Cancel</button><button className="btn btn-primary" onClick={submit as any}>Save</button></>}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Sh.Field label="Name *"><input className="form-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required /></Sh.Field>
            <Sh.Field label="Nationality"><input className="form-input" value={form.nationality} onChange={e => setForm({ ...form, nationality: e.target.value })} /></Sh.Field>
            <Sh.Field label="Contact"><input className="form-input" value={form.contact} onChange={e => setForm({ ...form, contact: e.target.value })} /></Sh.Field>
            <Sh.Field label="Email"><input className="form-input" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></Sh.Field>
            <Sh.Field label="Qualifications"><input className="form-input" value={form.qualifications} onChange={e => setForm({ ...form, qualifications: e.target.value })} /></Sh.Field>
            <Sh.Field label="Certifications"><input className="form-input" value={form.certifications} onChange={e => setForm({ ...form, certifications: e.target.value })} /></Sh.Field>
            <Sh.Field label="Expertise (comma)"><input className="form-input" value={form.expertise} onChange={e => setForm({ ...form, expertise: e.target.value })} /></Sh.Field>
            <Sh.Field label="Competency Areas (comma)"><input className="form-input" value={form.competencyAreas} onChange={e => setForm({ ...form, competencyAreas: e.target.value })} /></Sh.Field>
            <Sh.Field label="Experience (yrs)"><input type="number" className="form-input" value={form.experience} onChange={e => setForm({ ...form, experience: Number(e.target.value) })} /></Sh.Field>
            <Sh.Field label="Rating"><input type="number" className="form-input" value={form.rating} onChange={e => setForm({ ...form, rating: Number(e.target.value) })} /></Sh.Field>
            <Sh.Field label="Status"><select className="form-select" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>{Sh.TRAINER_STATUSES.map(x => <option key={x}>{x}</option>)}</select></Sh.Field>
            <Sh.Field label="Qualification Expiry"><input type="date" className="form-input" value={form.qualificationExpiry} onChange={e => setForm({ ...form, qualificationExpiry: e.target.value })} /></Sh.Field>
            <Sh.Field label="Practical Authorized"><select className="form-select" value={form.practicalAuthorized} onChange={e => setForm({ ...form, practicalAuthorized: Number(e.target.value) })}><option value={0}>No</option><option value={1}>Yes</option></select></Sh.Field>
            <Sh.Field label="Availability"><input className="form-input" value={form.availability} onChange={e => setForm({ ...form, availability: e.target.value })} /></Sh.Field>
          </div>
          <Sh.Field label="Notes"><textarea className="form-textarea" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></Sh.Field>
        </Sh.Modal>
      )}
    </div>
  );
}
