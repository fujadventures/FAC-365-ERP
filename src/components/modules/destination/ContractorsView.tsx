'use client';
import React, { useMemo, useState } from 'react';
import {
  useDestination, RecordForm, Modal, Panel, EvBadge, Kpi, Toolbar, EmptyRow, Pager, usePaged,
  formatMoney, toNum, today, nowStr, uid, nextRef, daysUntil,
  ASSIGNMENT_STATUSES, SERVICE_CATEGORIES, CONTRACTOR_STATUSES,
} from './shared';
import type { ContractorAssignment, FieldDef } from './shared';

type Tab = 'assignments' | 'directory';

/**
 * Contractors & suppliers.
 * Assignments reuse the existing supplier/vendor register (LPO suppliers) and
 * are linked to work orders. Compliance/insurance expiry is read from the
 * document register where the contractor is named. No contractor master is
 * duplicated — the directory view is derived from live assignment records.
 */
export default function ContractorsView() {
  const ctx = useDestination();
  const d = ctx.datasets;
  const [tab, setTab] = useState<Tab>('assignments');
  const [q, setQ] = useState('');
  const [destFilter, setDestFilter] = useState('');
  const [status, setStatus] = useState('');
  const [form, setForm] = useState<{ mode: 'new' | 'edit'; row?: ContractorAssignment } | null>(null);
  const [complete, setComplete] = useState<ContractorAssignment | null>(null);
  const [detail, setDetail] = useState<ContractorAssignment | null>(null);
  const { page, size, skip, setPage } = usePaged(12);

  const dests = useMemo(() => d.destinations.rows.filter(x => !Number(x.softDeleted || 0)), [d.destinations.rows]);
  const rows = useMemo(() => d.contractorAssignments.rows.filter(a =>
    (!q || `${a.assignmentNo} ${a.contractorName} ${a.destName} ${a.serviceCategory} ${a.workOrderNo}`.toLowerCase().includes(q.toLowerCase())) &&
    (!destFilter || a.destId === destFilter) && (!status || a.status === status)
  ).sort((a, b) => String(b.assignedDate || b.createdDate).localeCompare(String(a.assignedDate || a.createdDate))), [d.contractorAssignments.rows, q, destFilter, status]);
  const paged = rows.slice(skip, skip + size);

  const supplierOptions = useMemo(() => {
    const names = new Set<string>();
    (ctx.vendorOptions || []).forEach(v => names.add(v.value));
    d.contractorAssignments.rows.forEach(a => { if (a.contractorName) names.add(a.contractorName); });
    return Array.from(names).sort().map(v => ({ value: v, label: v }));
  }, [ctx.vendorOptions, d.contractorAssignments.rows]);

  const workOrderOptions = useMemo(() => d.workOrders.rows.filter(w => !Number(w.softDeleted || 0) && !['Closed', 'Cancelled'].includes(w.status)).map(w => ({
    value: w.id, label: `${w.workOrderNo} — ${w.destName} · ${w.status}`,
  })), [d.workOrders.rows]);

  const live = rows.filter(a => ['Assigned', 'Accepted', 'In Progress'].includes(a.status));
  const rework = rows.filter(a => a.status === 'Rework Required');
  const rated = rows.filter(a => toNum(a.qualityRating) > 0);
  const avgRating = rated.length ? Math.round((rated.reduce((s, a) => s + toNum(a.qualityRating), 0) / rated.length) * 10) / 10 : 0;
  const committedValue = live.reduce((s, a) => s + toNum(a.agreedRate), 0);

  /* Compliance & insurance from the document register, matched by contractor name. */
  const complianceFor = (name: string) => {
    const docs = d.documents.rows.filter(x => (x.name || '').toLowerCase().includes(name.toLowerCase()) || (x.uploadedBy || '').toLowerCase().includes(name.toLowerCase()));
    const ins = docs.filter(x => ['Insurance', 'Contract', 'Permit'].includes(x.category) && x.expiryDate);
    const expiring = ins.filter(x => (daysUntil(x.expiryDate) ?? 999) <= 30);
    const expired = ins.filter(x => (daysUntil(x.expiryDate) ?? 999) < 0);
    return { docs: ins.length, expiring, expired };
  };

  const directory = useMemo(() => {
    const m = new Map<string, { name: string; assignments: number; open: number; completed: number; rework: number; totalValue: number; ratings: number[]; last: string }>();
    d.contractorAssignments.rows.forEach(a => {
      const name = a.contractorName || 'Unassigned';
      const cur = m.get(name) || { name, assignments: 0, open: 0, completed: 0, rework: 0, totalValue: 0, ratings: [], last: '' };
      cur.assignments += 1;
      if (['Assigned', 'Accepted', 'In Progress'].includes(a.status)) cur.open += 1;
      if (a.status === 'Completed') cur.completed += 1;
      if (a.status === 'Rework Required') cur.rework += 1;
      cur.totalValue += toNum(a.agreedRate);
      if (toNum(a.qualityRating) > 0) cur.ratings.push(toNum(a.qualityRating));
      if (!cur.last || String(a.assignedDate || '').localeCompare(cur.last) > 0) cur.last = String(a.assignedDate || '');
      m.set(name, cur);
    });
    return Array.from(m.values()).sort((a, b) => b.assignments - a.assignments);
  }, [d.contractorAssignments.rows]);

  const fields: FieldDef[] = [
    { key: 'destId', label: 'Destination', type: 'select', optionPairs: ctx.destinationOptions, required: true },
    { key: 'contractorName', label: 'Contractor / supplier', type: 'select', optionPairs: supplierOptions, required: true },
    { key: 'workOrderId', label: 'Linked work order', type: 'select', optionPairs: workOrderOptions },
    { key: 'serviceCategory', label: 'Service category', type: 'select', options: SERVICE_CATEGORIES, required: true },
    { key: 'assignedDate', label: 'Assigned date', type: 'date', required: true },
    { key: 'startDate', label: 'Planned start', type: 'date' },
    { key: 'endDate', label: 'Planned completion', type: 'date' },
    { key: 'agreedRate', label: 'Agreed rate / value', type: 'money' },
    { key: 'status', label: 'Status', type: 'select', options: ASSIGNMENT_STATUSES },
    { key: 'complianceStatus', label: 'Compliance status', type: 'select', options: ['Compliant', 'Insurance Expiring', 'Insurance Expired', 'Documentation Pending', 'Non-Compliant', 'Suspended'] },
  ];

  const save = (data: Record<string, unknown>) => {
    const existing = form?.mode === 'edit' ? form.row : undefined;
    const dest = dests.find(x => x.id === data.destId);
    const wo = d.workOrders.rows.find(w => w.id === data.workOrderId);
    const row: ContractorAssignment = {
      ...(existing || {} as ContractorAssignment),
      id: existing?.id || `CA-${uid()}`, assignmentNo: existing?.assignmentNo || nextRef(d.contractorAssignments.rows, 'assignmentNo', 'CA-'),
      destId: String(data.destId || ''), destName: dest?.name || '', workOrderId: String(data.workOrderId || ''),
      workOrderNo: wo?.workOrderNo || '', contractorId: '', contractorName: String(data.contractorName || ''),
      serviceCategory: String(data.serviceCategory || ''), assignedDate: String(data.assignedDate || today()),
      startDate: String(data.startDate || ''), endDate: String(data.endDate || ''), agreedRate: toNum(data.agreedRate),
      status: String(data.status || 'Assigned'), completionTime: existing?.completionTime || '',
      qualityRating: existing?.qualityRating || 0, complianceStatus: String(data.complianceStatus || 'Documentation Pending'),
      createdBy: existing?.createdBy || ctx.currentUser?.username || '',
      createdDate: existing?.createdDate || today(), updatedDate: today(),
    };
    d.contractorAssignments.setRows(prev => existing ? prev.map(x => x.id === row.id ? row : x) : [row, ...prev]);
    d.contractorAssignments.pushRow(row);
    ctx.audit(existing ? 'Contractor assignment updated' : 'Contractor assignment created', 'contractor_assignments', row.id, `${row.assignmentNo} · ${row.contractorName} · ${row.serviceCategory}`);
    if (row.status === 'Assigned') ctx.notify('Contractors', `Contractor assigned ${row.assignmentNo}`, `${row.contractorName} → ${row.destName} (${row.serviceCategory}).`, row.id, 'contractor_assignments');
    if (['Insurance Expired', 'Non-Compliant'].includes(row.complianceStatus)) {
      ctx.notify('Contractors', `Compliance issue: ${row.contractorName}`, `${row.destName}: ${row.complianceStatus}. Work should not proceed until resolved.`, row.id, 'contractor_assignments', 'High');
    }
    ctx.toast(existing ? 'Assignment updated.' : 'Contractor assignment created.');
    setForm(null);
  };

  const move = (a: ContractorAssignment, next: string) => {
    d.contractorAssignments.mutateField(a.id, { status: next, updatedDate: today() } as Partial<ContractorAssignment>);
    ctx.audit(`Contractor assignment ${next.toLowerCase()}`, 'contractor_assignments', a.id, `${a.assignmentNo} · ${a.contractorName}`);
    if (next === 'Rejected') ctx.toast('Assignment rejected.');
    else ctx.toast(`Assignment marked ${next.toLowerCase()}.`);
  };

  const completeFields: FieldDef[] = [
    { key: 'completionTime', label: 'Completion date / time', type: 'date', required: true },
    { key: 'qualityRating', label: 'Quality rating (1–5)', type: 'number', required: true },
    { key: 'note', label: 'Completion note / findings', type: 'textarea', required: true },
    { key: 'rework', label: 'Rework required', type: 'check', placeholder: 'Mark as rework' },
  ];

  const saveCompletion = (data: Record<string, unknown>) => {
    if (!complete) return;
    const rating = Math.max(0, Math.min(5, toNum(data.qualityRating)));
    const rework = Number(data.rework) === 1;
    d.contractorAssignments.mutateField(complete.id, {
      completionTime: String(data.completionTime || today()), qualityRating: rating,
      status: rework ? 'Rework Required' : 'Completed',
      complianceStatus: complete.complianceStatus, updatedDate: today(),
    } as Partial<ContractorAssignment>);
    ctx.audit(rework ? 'Contractor rework required' : 'Contractor assignment completed', 'contractor_assignments', complete.id, `${complete.assignmentNo} · rating ${rating}/5 · ${String(data.note).slice(0, 140)}`);
    if (rework) ctx.notify('Contractors', `Rework required: ${complete.contractorName}`, `${complete.destName}: ${String(data.note).slice(0, 120)}`, complete.id, 'contractor_assignments', 'High');
    else ctx.notify('Contractors', `Contractor work completed`, `${complete.contractorName} completed ${complete.serviceCategory} at ${complete.destName} — rating ${rating}/5.`, complete.id, 'contractor_assignments');
    ctx.toast(rework ? 'Rework recorded against the contractor.' : 'Contractor work completed and rated.');
    setComplete(null);
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Contractors & Suppliers</h2>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Assignments reuse the ERP supplier register; compliance, insurance and performance are tracked against live work.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" onClick={() => ctx.exportCsv('contractor-assignments', rows, a => ({ Assignment: a.assignmentNo, Contractor: a.contractorName, Destination: a.destName, Service: a.serviceCategory, WorkOrder: a.workOrderNo, Rate: toNum(a.agreedRate), Status: a.status, Rating: a.qualityRating, Compliance: a.complianceStatus }))}>Export CSV</button>
          <button className="btn-submit" onClick={() => setForm({ mode: 'new' })}>+ New Assignment</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 8, marginTop: 10, marginBottom: 10 }}>
        <Kpi label="Assignments" value={rows.length} />
        <Kpi label="Active" value={live.length} />
        <Kpi label="Completed" value={rows.filter(a => a.status === 'Completed').length} />
        <Kpi label="Rework required" value={rework.length} warn={rework.length > 0} />
        <Kpi label="Avg. rating" value={`${avgRating}/5`} />
        <Kpi label="Active commitment" value={formatMoney(committedValue)} />
      </div>

      <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
        {([['assignments', 'Assignments'], ['directory', 'Supplier directory']] as [Tab, string][]).map(([id, label]) => (
          <button key={id} className="btn-sm" style={{ background: tab === id ? 'var(--primary, #006B97)' : undefined, color: tab === id ? '#fff' : undefined }} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      <div className="card" style={{ padding: 10 }}>
        {tab === 'assignments' && (
          <>
            <Toolbar>
              <input className="form-input" placeholder="Search assignments…" value={q} onChange={e => { setQ(e.target.value); setPage(0); }} style={{ minWidth: 220 }} />
              <select className="form-select" value={destFilter} onChange={e => { setDestFilter(e.target.value); setPage(0); }}>
                <option value="">All destinations</option>
                {dests.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
              <select className="form-select" value={status} onChange={e => { setStatus(e.target.value); setPage(0); }}>
                <option value="">All statuses</option>
                {ASSIGNMENT_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </Toolbar>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>{['Assignment', 'Contractor', 'Destination', 'Service', 'Work order', 'Rate', 'Dates', 'Rating', 'Compliance', 'Status', 'Actions'].map(h => <th key={h} style={{ padding: 6, fontSize: 10, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
                <tbody>
                  {paged.map(a => {
                    const comp = complianceFor(a.contractorName);
                    return (
                      <tr key={a.id} style={{ borderTop: '1px solid var(--border-color, #e2e8f0)', cursor: 'pointer' }} onClick={() => setDetail(a)}>
                        <td style={{ padding: 6, fontSize: 11, fontWeight: 600 }}>{a.assignmentNo}<div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{a.assignedDate}</div></td>
                        <td style={{ padding: 6, fontSize: 11 }}>{a.contractorName}</td>
                        <td style={{ padding: 6, fontSize: 11 }}>{a.destName}</td>
                        <td style={{ padding: 6, fontSize: 11 }}>{a.serviceCategory}</td>
                        <td style={{ padding: 6, fontSize: 10.5 }}>{a.workOrderNo || '—'}</td>
                        <td style={{ padding: 6, fontSize: 11 }}>{formatMoney(toNum(a.agreedRate))}</td>
                        <td style={{ padding: 6, fontSize: 10.5 }}>{a.startDate || '—'}<div style={{ color: 'var(--text-sub)' }}>{a.endDate || ''}</div></td>
                        <td style={{ padding: 6, fontSize: 11 }}>{toNum(a.qualityRating) ? `${a.qualityRating}/5` : '—'}</td>
                        <td style={{ padding: 6, fontSize: 10.5 }}>
                          {a.complianceStatus || '—'}
                          {comp.expired.length > 0 && <div style={{ color: '#A32A22', fontSize: 9 }}>insurance expired</div>}
                          {!comp.expired.length && comp.expiring.length > 0 && <div style={{ color: '#B45309', fontSize: 9 }}>{comp.expiring.length} expiring</div>}
                        </td>
                        <td style={{ padding: 6 }}><EvBadge s={a.status} /></td>
                        <td style={{ padding: 6, whiteSpace: 'nowrap' }} onClick={e => e.stopPropagation()}>
                          {a.status === 'Assigned' && <button className="btn-sm" onClick={() => move(a, 'Accepted')}>Accept</button>}{' '}
                          {a.status === 'Accepted' && <button className="btn-sm" onClick={() => move(a, 'In Progress')}>Start</button>}{' '}
                          {['Accepted', 'In Progress'].includes(a.status) && <button className="btn-sm" onClick={() => setComplete(a)}>Complete</button>}{' '}
                          <button className="btn-sm" onClick={() => setForm({ mode: 'edit', row: a })}>Edit</button>
                        </td>
                      </tr>
                    );
                  })}
                  {!paged.length && <EmptyRow colSpan={11} msg="No contractor assignments match the filters." />}
                </tbody>
              </table>
            </div>
            <Pager page={page} size={size} total={rows.length} setPage={setPage} />
          </>
        )}

        {tab === 'directory' && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['Supplier / contractor', 'Assignments', 'Open', 'Completed', 'Rework', 'Total value', 'Avg. rating', 'Last assignment', 'Compliance', 'Status'].map(h => <th key={h} style={{ padding: 6, fontSize: 10, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
              <tbody>
                {directory.map(s => {
                  const comp = complianceFor(s.name);
                  const rating = s.ratings.length ? Math.round((s.ratings.reduce((a, b) => a + b, 0) / s.ratings.length) * 10) / 10 : 0;
                  const status = comp.expired.length ? 'Suspended' : s.rework ? 'Pending Approval' : 'Active';
                  return (
                    <tr key={s.name} style={{ borderTop: '1px solid var(--border-color, #e2e8f0)' }}>
                      <td style={{ padding: 6, fontSize: 11, fontWeight: 600 }}>{s.name}<div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>reused supplier register</div></td>
                      <td style={{ padding: 6, fontSize: 11 }}>{s.assignments}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{s.open}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{s.completed}</td>
                      <td style={{ padding: 6, fontSize: 11, color: s.rework ? '#A32A22' : undefined }}>{s.rework}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{formatMoney(s.totalValue)}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{rating ? `${rating}/5` : '—'}</td>
                      <td style={{ padding: 6, fontSize: 11 }}>{s.last || '—'}</td>
                      <td style={{ padding: 6, fontSize: 10.5 }}>
                        {comp.expired.length ? <span style={{ color: '#A32A22' }}>Insurance expired</span>
                          : comp.expiring.length ? <span style={{ color: '#B45309' }}>{comp.expiring.length} document(s) expiring</span>
                            : comp.docs ? <span style={{ color: '#2E6B4F' }}>Compliant documents on file</span>
                              : <span style={{ color: 'var(--text-sub)' }}>No compliance documents</span>}
                      </td>
                      <td style={{ padding: 6 }}><EvBadge s={status === 'Pending Approval' ? 'Pending Approval' : status} /></td>
                    </tr>
                  );
                })}
                {!directory.length && <EmptyRow colSpan={10} msg="No contractor assignments yet. The supplier directory is derived from live assignments." />}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div style={{ height: 10 }} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 10 }}>
        <Panel title="Compliance & insurance watchlist">
          {directory.map(s => ({ s, c: complianceFor(s.name) })).filter(x => x.c.expired.length || x.c.expiring.length).map(({ s, c }) => (
            <div key={s.name} style={{ fontSize: 10.5, padding: '3px 0', borderBottom: '1px solid var(--border-color, #e2e8f0)' }}>
              <strong>{s.name}</strong>
              {c.expired.map(x => <div key={x.id} style={{ color: '#A32A22' }}>{x.category} expired {x.expiryDate}</div>)}
              {c.expiring.map(x => <div key={x.id} style={{ color: '#B45309' }}>{x.category} expires {x.expiryDate}</div>)}
            </div>
          ))}
          {!directory.some(s => { const c = complianceFor(s.name); return c.expired.length || c.expiring.length; }) && <div style={{ fontSize: 10.5, color: 'var(--text-sub)' }}>No compliance expiries detected. Register insurance and contract documents against the contractor name in Documents.</div>}
        </Panel>
        <Panel title="Rework register">
          {rework.map(a => (
            <div key={a.id} style={{ display: 'flex', gap: 6, fontSize: 10.5, padding: '3px 0', borderBottom: '1px solid var(--border-color, #e2e8f0)' }}>
              <span style={{ flex: 1 }}>{a.contractorName} · {a.serviceCategory}<div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{a.destName} · {a.assignmentNo}</div></span>
              <button className="btn-sm" onClick={() => setComplete(a)}>Re-assess</button>
            </div>
          ))}
          {!rework.length && <div style={{ fontSize: 10.5, color: 'var(--text-sub)' }}>No rework outstanding.</div>}
        </Panel>
      </div>

      {form && <RecordForm title={form.mode === 'edit' ? `Edit ${form.row?.assignmentNo}` : 'New contractor assignment'} fields={fields}
        initial={form.mode === 'edit' && form.row ? { ...form.row } : { destId: destFilter, assignedDate: today(), status: 'Assigned', complianceStatus: 'Documentation Pending' }}
        onSubmit={save} onClose={() => setForm(null)} width={740} />}

      {complete && <RecordForm title={`Complete assignment — ${complete.contractorName}`} fields={completeFields}
        initial={{ completionTime: today(), qualityRating: complete.qualityRating || 4 }}
        onSubmit={saveCompletion} onClose={() => setComplete(null)} submitLabel="Record completion" />}

      {detail && (
        <Modal title={`${detail.assignmentNo} · ${detail.contractorName}`} onClose={() => setDetail(null)} width={680}
          footer={<><button className="btn-cancel" onClick={() => setDetail(null)}>Close</button><button className="btn-submit" onClick={() => { setForm({ mode: 'edit', row: detail }); setDetail(null); }}>Edit assignment</button></>}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {[['Contractor', detail.contractorName], ['Destination', detail.destName], ['Service', detail.serviceCategory], ['Work order', detail.workOrderNo || '—'], ['Agreed rate', formatMoney(toNum(detail.agreedRate))], ['Assigned', detail.assignedDate], ['Planned start', detail.startDate], ['Planned completion', detail.endDate], ['Completed', detail.completionTime], ['Quality rating', toNum(detail.qualityRating) ? `${detail.qualityRating}/5` : '—'], ['Compliance', detail.complianceStatus], ['Status', detail.status]].map(([k, v]) => (
              <div key={k}><div style={{ fontSize: 9.5, color: 'var(--text-sub)', textTransform: 'uppercase' }}>{k}</div><div style={{ fontSize: 11 }}>{v || '—'}</div></div>
            ))}
          </div>
          <Panel title="Audit trail">
            {d.auditLog.rows.filter(a => a.entityId === detail.id).map(a => (
              <div key={a.id} style={{ fontSize: 10.5, padding: '3px 0' }}><strong>{a.action}</strong> · {a.user} · {a.date}<div style={{ color: 'var(--text-sub)' }}>{a.details}</div></div>
            ))}
            {!d.auditLog.rows.some(a => a.entityId === detail.id) && <div style={{ fontSize: 10.5, color: 'var(--text-sub)' }}>No audit entries.</div>}
          </Panel>
        </Modal>
      )}
    </div>
  );
}
