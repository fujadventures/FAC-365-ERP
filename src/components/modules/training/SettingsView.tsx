'use client';
import React, { useState } from 'react';
import * as Sh from '../training/shared';

export default function SettingsView({ datasets }: { datasets: Sh.TrainingDatasets; setTab: (v: Sh.View) => void }) {
  const { settings, auditLog } = datasets;
  const [key, setKey] = useState('');
  const [value, setValue] = useState('');

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const payload: Sh.TrainingSettings = { id: Sh.uid(), key, value, updatedBy: 'Super Admin', updatedDate: Sh.nowStr() };
    // upsert by key
    const existing = settings.rows.find(s => s.key === key);
    if (existing) settings.mutateField(existing.id, { value, updatedBy: 'Super Admin', updatedDate: Sh.nowStr() });
    else { settings.setRows(prev => [payload, ...prev]); settings.pushRow(payload); }
    setKey(''); setValue('');
  };

  return (
    <div>
      <Sh.Toolbar><h2 style={{ margin: 0, fontSize: 18, flex: 1 }}>Settings</h2></Sh.Toolbar>
      <form onSubmit={save} style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <input className="form-input" placeholder="Key" value={key} onChange={e => setKey(e.target.value)} style={{ width: 200 }} />
        <input className="form-input" placeholder="Value" value={value} onChange={e => setValue(e.target.value)} style={{ width: 300 }} />
        <button className="btn btn-primary" type="submit">Save Setting</button>
      </form>
      <Sh.DataTable
        rows={settings.rows}
        ariaLabel="Training settings"
        searchPlaceholder="Search key or value…"
        exportName="training-settings"
        emptyMessage="No settings."
        pageSize={0}
        stickyFirstColumn
        columns={[
          { key: 'key', label: 'Key' },
          { key: 'value', label: 'Value' },
          { key: 'updatedBy', label: 'Updated By', width: 160 },
          { key: 'updatedDate', label: 'Updated', width: 170 },
        ]}
      />

      <h3 style={{ marginTop: 16 }}>Audit Log</h3>
      <Sh.DataTable
        rows={auditLog.rows.slice(0, 50)}
        ariaLabel="Training audit log"
        searchPlaceholder="Search entity, action, actor…"
        exportName="training-audit-log"
        emptyMessage="No audit entries."
        stickyFirstColumn
        columns={[
          { key: 'createdDate', label: 'Date', width: 170 },
          { key: 'entityType', label: 'Entity', render: (_, a) => `${a.entityType}:${a.entityId}` },
          { key: 'action', label: 'Action', width: 140 },
          { key: 'actor', label: 'Actor', width: 150 },
          { key: 'details', label: 'Details' },
        ]}
      />
    </div>
  );
}
