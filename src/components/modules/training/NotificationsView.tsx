'use client';
import React, { useState } from 'react';
import * as Sh from '../training/shared';

export default function NotificationsView({ datasets }: { datasets: Sh.TrainingDatasets; setTab: (v: Sh.View) => void }) {
  const { notifications } = datasets;
  const [form, setForm] = useState<any>({ recipientId: '', recipientType: 'Student', category: 'System', title: '', message: '' });

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = Sh.notify(form.recipientId, form.recipientType, form.category, form.title, form.message);
    notifications.setRows(prev => [payload, ...prev]); notifications.pushRow(payload);
    setForm({ recipientId: '', recipientType: 'Student', category: 'System', title: '', message: '' });
  };

  const markRead = (id: string) => notifications.mutateField(id, { read: 1 });

  return (
    <div>
      <Sh.Toolbar><h2 style={{ margin: 0, fontSize: 18, flex: 1 }}>Notifications</h2></Sh.Toolbar>
      <form onSubmit={add} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
        <Sh.Field label="Recipient ID"><input className="form-input" value={form.recipientId} onChange={e => setForm({ ...form, recipientId: e.target.value })} /></Sh.Field>
        <Sh.Field label="Recipient Type"><select className="form-select" value={form.recipientType} onChange={e => setForm({ ...form, recipientType: e.target.value })}><option>Student</option><option>Trainer</option><option>Admin</option><option>All</option></select></Sh.Field>
        <Sh.Field label="Category"><select className="form-select" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{Sh.NOTIFICATION_CATEGORIES.map(x => <option key={x}>{x}</option>)}</select></Sh.Field>
        <Sh.Field label="Title"><input className="form-input" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} /></Sh.Field>
        <div style={{ gridColumn: '1 / -1' }}><Sh.Field label="Message"><textarea className="form-textarea" value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} /></Sh.Field></div>
        <div><button className="btn btn-primary" type="submit">Send</button></div>
      </form>
      <Sh.DataTable
        rows={notifications.rows}
        ariaLabel="Training notifications"
        searchPlaceholder="Search recipient, category, title…"
        exportName="training-notifications"
        emptyMessage="No notifications."
        stickyFirstColumn
        columns={[
          { key: 'createdDate', label: 'Date', width: 150 },
          { key: 'recipientId', label: 'Recipient', render: (_, n) => `${n.recipientId} (${n.recipientType})` },
          { key: 'category', label: 'Category', width: 130 },
          { key: 'title', label: 'Title' },
          { key: 'message', label: 'Message' },
          { key: 'read', label: 'Read', width: 80, render: value => value ? 'Yes' : 'No' },
          {
            key: 'actions', label: 'Actions', width: 130, sortable: false,
            render: (_, n) => !n.read ? <button className="btn btn-outline btn-sm" onClick={() => markRead(String(n.id))}>Mark Read</button> : null,
          },
        ]}
      />
    </div>
  );
}
