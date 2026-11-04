'use client';
import React, { useMemo, useState } from 'react';
import {
  useDestination, RecordForm, Modal, Panel, EvBadge, Kpi, Toolbar, EmptyRow, Pager, usePaged,
  formatMoney, toNum, today, nowStr, addDays, uid, nextRef, daysUntil,
  REGIONS, CONDITIONS, ASSIGNMENT_STATUSES, statusColor,
} from './shared';
import type { DestinationRanger, RangerAssignment, FieldDef } from './shared';

type Tab = 'rangers' | 'assignments';
const ASSIGNMENT_TYPES = ['Inspection', 'Maintenance Job', 'Patrol', 'Equipment Check', 'Safety Assessment', 'Incident Investigation', 'Other'];

export default function RangersView() {
  const ctx = useDestination();
  const d = ctx.datasets;
  const [tab, setTab] = useState<Tab>('rangers');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [rangerForm, setRangerForm] = useState<{ mode: 'new' | 'edit'; row?: DestinationRanger } | null>(null);
  const [assignForm, setAssignForm] = useState<{ mode: 'new' | 'edit'; row?: RangerAssignment } | null>(null);
  const [detail, setDetail] = useState<RangerAssignment | null>(null);
  const { page, size, skip, setPage } = usePaged(12);
  const { page: aPage, size: aSize, skip: aSkip, setPage: setAPage } = usePaged(12);

  const dests = useMemo(() => d.destinations.rows.filter(x => !Number(x.softDeleted || 0)), [d.destinations.rows]);
  const rangers = useMemo(() => d.rangers.rows.filter(r =>
    (!q || `${r.rangerNo} ${r.name} ${r.designation} ${r.region}`.toLowerCase().includes(q.toLowerCase())) && (!status || r.status === status)
  ).sort((a, b) => String(a.name).localeCompare(String(b.name))), [d.rangers.rows, q, status]);
  const assignments = useMemo(() => d.rangerAssignments.rows.filter(a =>
    (!q || `${a.assignmentNo} ${a.rangerName} ${a.destName} ${a.type}`.toLowerCase().includes(q.toLowerCase())) && (!status || a.status === status)
  ).sort((a, b) => String(b.scheduledDate).localeCompare(String(a.scheduledDate))), [d.rangerAssignments.rows, q, status]);

  const expiring = rangers.filter(r => r.certificationExpiry && (daysUntil(r.certificationExpiry) ?? 99) <= 30 && (daysUntil(r.certificationExpiry) ?? 99) >= -365);
  const openAssignments = assignments.filter(a => ['Assigned', 'Accepted', 'In Progress'].includes(a.status));

  const rangerFields: FieldDef[] = [
    { key: 'empId', label: 'Employee record', type: 'select', optionPairs: (ctx.employeeOptions || []).map(e => ({ value: e.value, label: e.label })) },
    { key: 'name', label: 'Ranger name', required: true },
    { key: 'designation', label: 'Designation' },
    { key: 'region', label: 'Assigned region', type: 'select', options: REGIONS },
    { key: 'qualifications', label: 'Qualifications', type: 'textarea' },
    { key: 'certificationExpiry', label: 'Certification expiry', type: 'date' },
    { key: 'workSchedule', label: 'Work schedule', placeholder: 'Sun–Thu 06:00–15:00' },
    { key: 'availability', label: 'Availability', type: 'select', options: ['Available', 'On Duty', 'Off Duty', 'On Leave', 'Unavailable'] },
    { key: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive'] },
    { key: 'destinations', label: 'Assigned destinations (comma separated)' },
    { key: 'assignedEquipment', label: 'Assigned equipment', type: 'textarea' },
    { key: 'trainingRecords', label: 'Training records', type: 'textarea' },
  ];

  const saveRanger = (data: Record<string, unknown>) => {
    const existing = rangerForm?.mode === 'edit' ? rangerForm.row : undefined;
    const row: DestinationRanger = {
      ...(existing || {} as DestinationRanger),
      id: existing?.id || `RNG-${uid()}`, rangerNo: existing?.rangerNo || nextRef(d.rangers.rows, 'rangerNo', 'RNG-'),
      empId: String(data.empId || ''), name: String(data.name || ''), designation: String(data.designation || ''),
      qualifications: String(data.qualifications || ''), certificationExpiry: String(data.certificationExpiry || ''),
      region: String(data.region || ''), destinations: String(data.destinations || data.destinations === undefined ? String(data.destinations || '') : ''),
      workSchedule: String(data.workSchedule || ''), availability: String(data.availability || 'Available'),
      assignedEquipment: String(data.assignedEquipment || ''), trainingRecords: String(data.trainingRecords || ''),
      status: String(data.status || 'Active'), createdBy: existing?.createdBy || ctx.currentUser?.username || '',
      createdDate: existing?.createdDate || today(), updatedDate: today(),
    };
    d.rangers.setRows(prev => existing ? prev.map(x => x.id === row.id ? row : x) : [row, ...prev]);
    d.rangers.pushRow(row);
    ctx.audit(existing ? 'Ranger record updated' : 'Ranger record created', 'destination_rangers', row.id, `${row.rangerNo} · ${row.name}`);
    ctx.toast('Ranger record saved.');
    setRangerForm(null);
  };

  const assignmentFields: FieldDef[] = [
    { key: 'rangerId', label: 'Ranger', type: 'select', optionPairs: rangers.filter(r => r.status === 'Active').map(r => ({ value: r.id, label: `${r.name} (${r.designation || r.rangerNo})` })), required: true },
    { key: 'destId', label: 'Destination', type: 'select', optionPairs: ctx.destinationOptions, required: true },
    { key: 'type', label: 'Assignment type', type: 'select', options: ASSIGNMENT_TYPES, required: true },
    { key: 'scheduledDate', label: 'Scheduled date', type: 'date', required: true },
    { key: 'startTime', label: 'Start time', type: 'time' },
    { key: 'refType', label: 'Linked record type', type: 'select', options: ['', 'Work Order', 'Inspection', 'Warning', 'Incident', 'Modification'] },
    { key: 'refId', label: 'Linked record' },
    { key: 'status', label: 'Status', type: 'select', options: ASSIGNMENT_STATUSES },
    { key: 'materials', label: 'Materials issued', type: 'textarea' },
    { key: 'followUp', label: 'Follow-up actions', type: 'textarea' },
  ];

  const saveAssignment = (data: Record<string, unknown>) => {
    const existing = assignForm?.mode === 'edit' ? assignForm.row : undefined;
    const ranger = rangers.find(r => r.id === data.rangerId);
    const dest = dests.find(x => x.id === data.destId);
    const row: RangerAssignment = {
      ...(existing || {} as RangerAssignment),
      id: existing?.id || `ASG-${uid()}`, assignmentNo: existing?.assignmentNo || nextRef(d.rangerAssignments.rows, 'assignmentNo', 'ASG-'),
      rangerId: String(data.rangerId || ''), rangerName: ranger?.name || '', destId: String(data.destId || ''), destName: dest?.name || '',
      type: String(data.type || ''), refId: String(data.refId || ''), refType: String(data.refType || ''),
      scheduledDate: String(data.scheduledDate || today()), startTime: String(data.startTime || ''), completionTime: existing?.completionTime || '',
      status: String(data.status || 'Assigned'), findings: existing?.findings || '', photographs: existing?.photographs || '',
      materials: String(data.materials || ''), labourHours: existing?.labourHours || 0, followUp: String(data.followUp || ''),
      createdBy: existing?.createdBy || ctx.currentUser?.username || '', createdDate: existing?.createdDate || today(), updatedDate: today(),
    };
    d.rangerAssignments.setRows(prev => existing ? prev.map(x => x.id === row.id ? row : x) : [row, ...prev]);
    d.rangerAssignments.pushRow(row);
    ctx.audit(existing ? 'Ranger assignment updated' : 'Ranger assignment created', 'destination_assignments', row.id, `${row.assignmentNo} · ${row.rangerName} · ${row.type}`);
    ctx.notify('Maintenance', `Ranger assignment ${row.assignmentNo}`, `${row.rangerName} assigned to ${row.type.toLowerCase()} at ${row.destName} on ${row.scheduledDate}.`, row.id, 'destination_assignments', 'Normal');
    ctx.toast('Ranger assignment saved.');
    setAssignForm(null);
  };

  const updateStatus = (a: RangerAssignment, next: string) => {
    const patch: Partial<RangerAssignment> = { status: next, updatedDate: today() };
    if (next === 'In Progress') patch.startTime = nowStr();
    if (next === 'Completed') patch.completionTime = nowStr();
    d.rangerAssignments.mutateField(a.id, patch);
    ctx.audit(`Ranger assignment ${next.toLowerCase()}`, 'destination_assignments', a.id, a.assignmentNo);
    if (next === 'In Progress' && a.refType === 'Work Order') {
      const wo = d.workOrders.rows.find(w => w.id === a.refId);
      if (wo && wo.status === 'Scheduled') d.workOrders.mutateField(wo.id, { status: 'In Progress', actualStart: today() } as never);
    }
    if (next === 'Completed' && a.refType === 'Work Order') {
      const wo = d.workOrders.rows.find(w => w.id === a.refId);
      if (wo && wo.status === 'In Progress') d.workOrders.mutateField(wo.id, { status: 'Completed', actualEnd: today() } as never);
    }
    ctx.toast(`Assignment ${next.toLowerCase()}.`);
  };

  const completeFields: FieldDef[] = [
    { key: 'findings', label: 'Findings', type: 'textarea', required: true },
    { key: 'photographs', label: 'Photograph references', type: 'textarea' },
    { key: 'labourHours', label: 'Labour hours', type: 'number' },
    { key: 'followUp', label: 'Follow-up actions', type: 'textarea' },
  ];

  const completeAssignment = (data: Record<string, unknown>) => {
    if (!detail) return;
    d.rangerAssignments.mutateField(detail.id, {
      findings: String(data.findings || ''), photographs: String(data.photographs || ''),
      labourHours: toNum(data.labourHours), followUp: String(data.followUp || ''), status: 'Completed',
      completionTime: nowStr(), updatedDate: today(),
    } as Partial<RangerAssignment>);
    ctx.audit('Ranger assignment completed', 'destination_assignments', detail.id, `${detail.assignmentNo} · ${String(data.findings).slice(0, 120)}`);
    ctx.toast('Assignment completed with field evidence.');
    setDetail(null);
  };

  const rPaged = rangers.slice(skip, skip + size);
  const aPaged = assignments.slice(aSkip, aSkip + aSize);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Rangers & Field Operations</h2>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Reuses ERP employee records. Assign inspections, maintenance, patrols and investigations with field evidence.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" onClick={() => ctx.exportCsv('ranger-workload', rangers, r => ({ Ranger: r.rangerNo, Name: r.name, Designation: r.designation, Region: r.region, Status: r.status, Assignments: assignments.filter(a => a.rangerId === r.id).length, Open: assignments.filter(a => a.rangerId === r.id && ['Assigned', 'Accepted', 'In Progress'].includes(a.status)).length }))}>Export CSV</button>
          {tab === 'rangers' ? <button className="btn-submit" onClick={() => setRangerForm({ mode: 'new' })}>+ New Ranger</button>
            : <button className="btn-submit" onClick={() => setAssignForm({ mode: 'new' })}>+ New Assignment</button>}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 8, marginTop: 10, marginBottom: 10 }}>
        <Kpi label="Active rangers" value={rangers.filter(r => r.status === 'Active').length} />
        <Kpi label="Available" value={rangers.filter(r => r.availability === 'Available').length} />
        <Kpi label="Open assignments" value={openAssignments.length} />
        <Kpi label="Completed" value={assignments.filter(a => a.status === 'Completed').length} />
        <Kpi label="Certificates expiring" value={expiring.length} warn />
      </div>

      <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
        {([['rangers', 'Ranger Register'], ['assignments', 'Field Assignments']] as [Tab, string][]).map(([id, label]) => (
          <button key={id} className="btn-sm" style={{ background: tab === id ? 'var(--primary, #006B97)' : undefined, color: tab === id ? '#fff' : undefined }} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      <div className="card" style={{ padding: 10 }}>
        <Toolbar>
          <input className="form-input" placeholder="Search rangers or assignments…" value={q} onChange={e => { setQ(e.target.value); setPage(0); setAPage(0); }} style={{ minWidth: 220 }} />
          <select className="form-select" value={status} onChange={e => { setStatus(e.target.value); setPage(0); setAPage(0); }}>
            <option value="">All statuses</option>
            {(tab === 'rangers' ? ['Active', 'Inactive'] : ASSIGNMENT_STATUSES).map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </Toolbar>

        {tab === 'rangers' && (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>{['Ranger', 'Employee', 'Designation', 'Region', 'Certification', 'Schedule', 'Availability', 'Assignments', 'Status', ''].map(h => <th key={h} style={{ padding: 6, fontSize: 10, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
                <tbody>
                  {rPaged.map(r => {
                    const days = daysUntil(r.certificationExpiry);
                    const own = assignments.filter(a => a.rangerId === r.id);
                    return (
                      <tr key={r.id} style={{ borderTop: '1px solid var(--border-color, #e2e8f0)' }}>
                        <td style={{ padding: 6, fontSize: 11, fontWeight: 600 }}>{r.rangerNo}<div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{r.name}</div></td>
                        <td style={{ padding: 6, fontSize: 11 }}>{r.empId || '—'}</td>
                        <td style={{ padding: 6, fontSize: 11 }}>{r.designation}</td>
                        <td style={{ padding: 6, fontSize: 11 }}>{r.region}</td>
                        <td style={{ padding: 6, fontSize: 11, color: days !== null && days <= 30 ? '#A32A22' : undefined }}>{r.certificationExpiry || '—'}{days !== null && days <= 30 ? ` (${days < 0 ? 'expired' : `${days}d`})` : ''}</td>
                        <td style={{ padding: 6, fontSize: 11 }}>{r.workSchedule}</td>
                        <td style={{ padding: 6 }}><EvBadge s={r.availability} /></td>
                        <td style={{ padding: 6, fontSize: 11 }}>{own.length} total · {own.filter(a => ['Assigned', 'Accepted', 'In Progress'].includes(a.status)).length} open</td>
                        <td style={{ padding: 6 }}><EvBadge s={r.status} /></td>
                        <td style={{ padding: 6, whiteSpace: 'nowrap' }}><button className="btn-sm" onClick={() => setRangerForm({ mode: 'edit', row: r })}>Edit</button></td>
                      </tr>
                    );
                  })}
                  {!rPaged.length && <EmptyRow colSpan={10} msg="No ranger records. Create a ranger linked to an existing employee." />}
                </tbody>
              </table>
            </div>
            <Pager page={page} size={size} total={rangers.length} setPage={setPage} />
          </>
        )}

        {tab === 'assignments' && (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>{['Assignment', 'Ranger', 'Destination', 'Type', 'Linked record', 'Scheduled', 'Status', 'Labour', 'Actions'].map(h => <th key={h} style={{ padding: 6, fontSize: 10, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
                <tbody>
                  {aPaged.map(a => (
                    <tr key={a.id} style={{ borderTop: '1px solid var(--border-color, #e2e8f0)' }}>
                      <td style={{ padding: 6, fontSize: 11, fontWeight: 600 }}>{a.assignmentNo}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{a.rangerName}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{a.destName}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{a.type}</td>
                      <td style={{ padding: 6, fontSize: 10.5 }}>{a.refType ? `${a.refType}: ${a.refId}` : '—'}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{a.scheduledDate} {a.startTime || ''}</td>
                      <td style={{ padding: 6 }}><EvBadge s={a.status} /></td>
                      <td style={{ padding: 6, fontSize: 11 }}>{a.labourHours || 0}h</td>
                      <td style={{ padding: 6, whiteSpace: 'nowrap' }}>
                        {a.status === 'Assigned' && <button className="btn-sm" onClick={() => updateStatus(a, 'Accepted')}>Accept</button>}
                        {a.status === 'Accepted' && <button className="btn-sm" onClick={() => updateStatus(a, 'In Progress')}>Start</button>}
                        {['Accepted', 'In Progress'].includes(a.status) && <button className="btn-sm" onClick={() => setDetail(a)}>Complete</button>}
                        <button className="btn-sm" onClick={() => setAssignForm({ mode: 'edit', row: a })}>Edit</button>
                      </td>
                    </tr>
                  ))}
                  {!aPaged.length && <EmptyRow colSpan={9} msg="No field assignments." />}
                </tbody>
              </table>
            </div>
            <Pager page={aPage} size={aSize} total={assignments.length} setPage={setAPage} />
          </>
        )}
      </div>

      {rangerForm && <RecordForm title={rangerForm.mode === 'edit' ? `Edit ${rangerForm.row?.name}` : 'New ranger'} fields={rangerFields}
        initial={rangerForm.mode === 'edit' && rangerForm.row ? { ...rangerForm.row } : { status: 'Active', availability: 'Available' }}
        onSubmit={saveRanger} onClose={() => setRangerForm(null)} width={720} />}

      {assignForm && <RecordForm title={assignForm.mode === 'edit' ? `Edit ${assignForm.row?.assignmentNo}` : 'New field assignment'} fields={assignmentFields}
        initial={assignForm.mode === 'edit' && assignForm.row ? { ...assignForm.row } : { scheduledDate: today(), status: 'Assigned' }}
        onSubmit={saveAssignment} onClose={() => setAssignForm(null)} width={720} />}

      {detail && <RecordForm title={`Complete ${detail.assignmentNo}`} fields={completeFields} initial={{ findings: '', photographs: '', labourHours: 0, followUp: '' }}
        onSubmit={completeAssignment} onClose={() => setDetail(null)} submitLabel="Complete assignment" />}
    </div>
  );
}
