'use client';
import React, { useMemo, useState } from 'react';
import {
  useDestination, useDecision, DecisionDialog, RecordForm, Modal, Panel, EvBadge, Kpi, Toolbar,
  EmptyRow, Pager, usePaged, formatMoney, toNum, today, addDays, uid, nextRef,
  INCIDENT_TYPES, INCIDENT_STATUSES, SEVERITIES,
} from './shared';
import type { Incident, FieldDef } from './shared';

/**
 * Incidents & corrective actions.
 * Open → Under Investigation → Corrective Action → Verification → Closed.
 * Corrective / preventive actions (CAPA) are captured on the incident, a
 * corrective work order can be raised and linked, and closure is authorised
 * on the server with investigation findings and CAPA as mandatory evidence.
 */
export default function IncidentsView() {
  const ctx = useDestination();
  const d = ctx.datasets;
  const decide = useDecision();
  const [q, setQ] = useState('');
  const [destFilter, setDestFilter] = useState('');
  const [status, setStatus] = useState('');
  const [severity, setSeverity] = useState('');
  const [form, setForm] = useState<{ mode: 'new' | 'edit'; row?: Incident } | null>(null);
  const [detail, setDetail] = useState<Incident | null>(null);
  const [investigate, setInvestigate] = useState<Incident | null>(null);
  const [decision, setDecision] = useState<{ row: Incident; next: string; kind: 'review' | 'close' } | null>(null);
  const { page, size, skip, setPage } = usePaged(12);

  const dests = useMemo(() => d.destinations.rows.filter(x => !Number(x.softDeleted || 0)), [d.destinations.rows]);
  const rows = useMemo(() => d.incidents.rows.filter(i =>
    (!q || `${i.incidentNo} ${i.destName} ${i.description} ${i.reportedBy} ${i.location} ${i.type}`.toLowerCase().includes(q.toLowerCase())) &&
    (!destFilter || i.destId === destFilter) && (!status || i.status === status) && (!severity || i.severity === severity)
  ).sort((a, b) => String(b.dateTime || b.createdDate).localeCompare(String(a.dateTime || a.createdDate))), [d.incidents.rows, q, destFilter, status, severity]);
  const paged = rows.slice(skip, skip + size);

  const open = rows.filter(i => ['Open', 'Under Investigation', 'Corrective Action', 'Verification'].includes(i.status));
  const critical = open.filter(i => ['Critical', 'High'].includes(i.severity));
  const awaitingVerification = rows.filter(i => i.status === 'Verification');
  const closed = rows.filter(i => i.status === 'Closed');
  const capaOpen = open.filter(i => !i.correctiveActions || String(i.correctiveActions).trim() === '');
  const withWo = rows.filter(i => i.linkedWorkOrderId);

  const syncDestRisks = (destId: string) => {
    const count = d.warnings.rows.filter(w => w.destId === destId && ['Reported', 'Reviewed', 'Active', 'Corrective Action', 'Verification'].includes(w.status)).length
      + d.incidents.rows.filter(i => i.destId === destId && i.status !== 'Closed').length;
    if (count >= 0) d.destinations.mutateField(destId, { openRisks: count } as never);
  };

  const fields: FieldDef[] = [
    { key: 'destId', label: 'Destination', type: 'select', optionPairs: ctx.destinationOptions, required: true },
    { key: 'zoneId', label: 'Zone', type: 'select', optionPairs: d.zones.rows.map(z => ({ value: z.id, label: `${z.destName} — ${z.name}` })) },
    { key: 'location', label: 'Specific location', required: true },
    { key: 'type', label: 'Incident type', type: 'select', options: INCIDENT_TYPES, required: true },
    { key: 'severity', label: 'Severity', type: 'select', options: SEVERITIES, required: true },
    { key: 'dateTime', label: 'Date & time', type: 'date', required: true },
    { key: 'description', label: 'What happened', type: 'textarea', required: true },
    { key: 'reportedBy', label: 'Reported by', type: 'select', optionPairs: ctx.employeeOptions },
    { key: 'evidence', label: 'Evidence / photograph references', type: 'textarea' },
    { key: 'investigationFindings', label: 'Investigation findings', type: 'textarea' },
    { key: 'correctiveActions', label: 'Corrective actions', type: 'textarea' },
    { key: 'preventiveActions', label: 'Preventive actions', type: 'textarea' },
  ];

  const save = (data: Record<string, unknown>) => {
    const existing = form?.mode === 'edit' ? form.row : undefined;
    const dest = dests.find(x => x.id === data.destId);
    const row: Incident = {
      ...(existing || {} as Incident),
      id: existing?.id || `INC-${uid()}`, incidentNo: existing?.incidentNo || nextRef(d.incidents.rows, 'incidentNo', 'INC-'),
      destId: String(data.destId || ''), destName: dest?.name || '', zoneId: String(data.zoneId || ''),
      location: String(data.location || ''), type: String(data.type || ''), severity: String(data.severity || 'Medium'),
      description: String(data.description || ''), dateTime: String(data.dateTime || today()),
      reportedBy: String(data.reportedBy || ctx.currentUser?.name || ''), evidence: String(data.evidence || ''),
      investigationFindings: String(data.investigationFindings || ''), correctiveActions: String(data.correctiveActions || ''),
      preventiveActions: String(data.preventiveActions || ''), linkedWorkOrderId: existing?.linkedWorkOrderId || '',
      closureApproval: existing?.closureApproval || '', status: existing?.status || 'Open',
      createdBy: existing?.createdBy || ctx.currentUser?.username || '',
      createdDate: existing?.createdDate || today(), updatedDate: today(),
    };
    d.incidents.setRows(prev => existing ? prev.map(x => x.id === row.id ? row : x) : [row, ...prev]);
    d.incidents.pushRow(row);
    ctx.audit(existing ? 'Incident updated' : 'Incident reported', 'incidents', row.id, `${row.incidentNo} · ${row.type} · ${row.severity}`);
    if (!existing) {
      ctx.notify('Incidents', `Incident ${row.incidentNo} reported`, `${row.destName}: ${row.type} (${row.severity}). ${row.description.slice(0, 100)}`, row.id, 'incidents', row.severity === 'Critical' ? 'High' : 'Normal');
      if (['Critical', 'High'].includes(row.severity)) {
        ctx.notify('Safety', `High-severity incident at ${row.destName}`, `${row.incidentNo}: investigation required.`, row.id, 'incidents', 'High');
      }
    }
    syncDestRisks(row.destId);
    ctx.toast(existing ? 'Incident updated.' : 'Incident reported.');
    setForm(null);
  };

  const updateStatus = (i: Incident, next: string, note?: string) => {
    const patch: Partial<Incident> = { status: next, updatedDate: today() };
    if (note) patch.investigationFindings = `${i.investigationFindings || ''}${i.investigationFindings ? '\n' : ''}${note}`;
    d.incidents.mutateField(i.id, patch);
    syncDestRisks(i.destId);
    ctx.audit(`Incident ${next.toLowerCase()}`, 'incidents', i.id, `${i.incidentNo}${note ? ` · ${note.slice(0, 120)}` : ''}`);
    ctx.toast(`Incident marked ${next.toLowerCase()}.`);
  };

  const investigateFields: FieldDef[] = [
    { key: 'investigationFindings', label: 'Investigation findings', type: 'textarea', required: true },
    { key: 'correctiveActions', label: 'Corrective actions', type: 'textarea', required: true },
    { key: 'preventiveActions', label: 'Preventive actions', type: 'textarea' },
    { key: 'evidence', label: 'Additional evidence references', type: 'textarea' },
  ];

  const saveInvestigation = (data: Record<string, unknown>) => {
    if (!investigate) return;
    const patch: Partial<Incident> = {
      investigationFindings: String(data.investigationFindings || ''),
      correctiveActions: String(data.correctiveActions || ''),
      preventiveActions: String(data.preventiveActions || ''),
      evidence: data.evidence ? `${investigate.evidence || ''}${investigate.evidence ? ', ' : ''}${String(data.evidence)}` : investigate.evidence,
      status: investigate.status === 'Open' ? 'Under Investigation' : investigate.status,
      updatedDate: today(),
    };
    d.incidents.mutateField(investigate.id, patch);
    ctx.audit('Incident investigation recorded', 'incidents', investigate.id, `${investigate.incidentNo} · CAPA and findings recorded`);
    ctx.notify('Incidents', `Investigation recorded ${investigate.incidentNo}`, `${investigate.destName}: findings and corrective actions captured.`, investigate.id, 'incidents');
    ctx.toast('Investigation findings and corrective actions recorded.');
    setInvestigate(null);
  };

  const createCorrectiveWorkOrder = (i: Incident) => {
    if (i.linkedWorkOrderId) { ctx.toast('A corrective work order is already linked to this incident.'); return; }
    const id = `WO-${uid()}`;
    const row = {
      id, workOrderNo: nextRef(d.workOrders.rows, 'workOrderNo', 'WO-'), requestId: '', requestNo: i.incidentNo,
      destId: i.destId, destName: i.destName, zoneId: i.zoneId, facilityId: '', assetId: '',
      scopeOfWork: `Corrective actions for ${i.incidentNo}: ${String(i.correctiveActions || i.description).slice(0, 200)}`,
      assignedTo: '', assignedRole: 'Corrective Maintenance', priority: i.severity === 'Critical' ? 'Critical' : 'High',
      maintenanceType: 'Corrective', scheduledStart: today(), scheduledEnd: addDays(today(), 7),
      actualStart: '', actualEnd: '', labourHours: 0, materials: '', equipment: '',
      contractorCharges: 0, transportCosts: 0, estimatedCost: 0, approvedCost: 0, actualCost: 0,
      beforePhotos: '', afterPhotos: '', completionChecklist: '', technicalNotes: '', inspectionResults: '',
      supervisorApproval: '', safetyVerification: '', poRef: '', invoiceRef: '', completionReport: '',
      status: 'Submitted', createdBy: ctx.currentUser?.username || '', createdDate: today(),
      updatedDate: today(), updatedBy: '', softDeleted: 0,
    };
    d.workOrders.setRows(prev => [row, ...prev]); d.workOrders.pushRow(row);
    d.incidents.mutateField(i.id, { linkedWorkOrderId: id, status: 'Corrective Action', updatedDate: today() } as Partial<Incident>);
    syncDestRisks(i.destId);
    ctx.audit('Corrective work order raised from incident', 'destination_work_orders', id, `${i.incidentNo} → ${row.workOrderNo}`);
    ctx.notify('Maintenance', `Corrective work order ${row.workOrderNo}`, `${i.destName}: linked to incident ${i.incidentNo}.`, id, 'destination_work_orders', 'High');
    ctx.toast(`Corrective work order ${row.workOrderNo} created and linked.`);
  };

  const applyDecision = (kind: 'Approved' | 'Rejected' | 'Returned for Revision', comments: string) => {
    if (!decision) return;
    if (!ctx.canSafety) { ctx.toast('Incident closure requires a safety role.'); return; }
    const { row, next, kind: stage } = decision;
    if (stage === 'close') {
      if (!String(row.investigationFindings || '').trim()) { ctx.toast('Closure blocked: investigation findings are required.'); return; }
      if (!String(row.correctiveActions || '').trim()) { ctx.toast('Closure blocked: corrective actions are required.'); return; }
    }
    const newStatus = kind === 'Approved' ? next : kind === 'Rejected' ? 'Corrective Action' : row.status;
    const patch: Record<string, unknown> = { status: newStatus };
    if (kind === 'Approved' && stage === 'close') {
      patch.closureApproval = `${ctx.currentUser?.name || 'Safety'} · ${today()} · ${comments || 'Verified and closed'}`;
    }
    const ok = decide({
      table: 'incidents', id: row.id, entity: 'incident', entityId: row.incidentNo,
      destId: row.destId, destName: row.destName, decision: kind,
      previousStatus: row.status, newStatus, comments, submittedBy: row.createdBy, patch,
      apply: () => {
        d.incidents.mutateField(row.id, patch as Partial<Incident>);
        syncDestRisks(row.destId);
        if (kind === 'Approved' && stage === 'close') {
          ctx.notify('Incidents', `Incident ${row.incidentNo} closed`, `${row.destName}: closure verified by ${ctx.currentUser?.name || ''}.`, row.id, 'incidents');
          if (detail?.id === row.id) setDetail({ ...row, ...(patch as Partial<Incident>) });
        }
      },
    });
    if (ok) setDecision(null);
  };

  const linkedWo = (i: Incident) => d.workOrders.rows.find(w => w.id === i.linkedWorkOrderId);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Incidents & Corrective Actions</h2>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Investigation, corrective/preventive actions, linked work orders and server-verified closure.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" onClick={() => ctx.exportCsv('destination-incidents', rows, i => ({ Incident: i.incidentNo, Destination: i.destName, Type: i.type, Severity: i.severity, Status: i.status, Date: i.dateTime, ReportedBy: i.reportedBy, Findings: i.investigationFindings, Corrective: i.correctiveActions, Preventive: i.preventiveActions, WorkOrder: linkedWo(i)?.workOrderNo || '', Closure: i.closureApproval }))}>Export CSV</button>
          <button className="btn-submit" onClick={() => setForm({ mode: 'new' })}>+ Report Incident</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 8, marginTop: 10, marginBottom: 10 }}>
        <Kpi label="Open incidents" value={open.length} warn={open.length > 0} />
        <Kpi label="Critical / high" value={critical.length} warn={critical.length > 0} />
        <Kpi label="Awaiting verification" value={awaitingVerification.length} />
        <Kpi label="Closeable without CAPA" value={capaOpen.length} warn={capaOpen.length > 0} />
        <Kpi label="Linked work orders" value={withWo.length} />
        <Kpi label="Closed" value={closed.length} />
        <Kpi label="Total reported" value={rows.length} />
      </div>

      <div className="card" style={{ padding: 10 }}>
        <Toolbar>
          <input className="form-input" placeholder="Search incidents…" value={q} onChange={e => { setQ(e.target.value); setPage(0); }} style={{ minWidth: 220 }} />
          <select className="form-select" value={destFilter} onChange={e => { setDestFilter(e.target.value); setPage(0); }}>
            <option value="">All destinations</option>
            {dests.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <select className="form-select" value={status} onChange={e => { setStatus(e.target.value); setPage(0); }}>
            <option value="">All statuses</option>
            {INCIDENT_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <select className="form-select" value={severity} onChange={e => { setSeverity(e.target.value); setPage(0); }}>
            <option value="">All severities</option>
            {SEVERITIES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </Toolbar>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>{['Incident', 'Destination', 'Type', 'Severity', 'Reported', 'Work order', 'CAPA', 'Status', 'Actions'].map(h => <th key={h} style={{ padding: 6, fontSize: 10, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
            <tbody>
              {paged.map(i => (
                <tr key={i.id} style={{ borderTop: '1px solid var(--border-color, #e2e8f0)', cursor: 'pointer' }} onClick={() => setDetail(i)}>
                  <td style={{ padding: 6, fontSize: 11, fontWeight: 600 }}>{i.incidentNo}<div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{i.reportedBy}</div></td>
                  <td style={{ padding: 6, fontSize: 11 }}>{i.destName}</td>
                  <td style={{ padding: 6, fontSize: 11 }}>{i.type}<div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{String(i.description || '').slice(0, 52)}</div></td>
                  <td style={{ padding: 6 }}><EvBadge s={i.severity} /></td>
                  <td style={{ padding: 6, fontSize: 11 }}>{i.dateTime}</td>
                  <td style={{ padding: 6, fontSize: 10.5 }}>{linkedWo(i)?.workOrderNo || '—'}</td>
                  <td style={{ padding: 6, fontSize: 10.5 }}>
                    {i.correctiveActions ? <span style={{ color: '#2E6B4F' }}>Recorded</span> : <span style={{ color: '#B45309' }}>Required</span>}
                  </td>
                  <td style={{ padding: 6 }}><EvBadge s={i.status} /></td>
                  <td style={{ padding: 6, whiteSpace: 'nowrap' }} onClick={e => e.stopPropagation()}>
                    {['Open', 'Under Investigation'].includes(i.status) && <button className="btn-sm" onClick={() => setInvestigate(i)}>Investigate</button>}{' '}
                    {['Open', 'Under Investigation'].includes(i.status) && <button className="btn-sm" onClick={() => setDecision({ row: i, next: 'Corrective Action', kind: 'review' })}>→ CAPA</button>}{' '}
                    {i.status === 'Corrective Action' && !i.linkedWorkOrderId && <button className="btn-sm" onClick={() => createCorrectiveWorkOrder(i)}>→ WO</button>}{' '}
                    {i.status === 'Corrective Action' && <button className="btn-sm" onClick={() => updateStatus(i, 'Verification')}>Verify</button>}{' '}
                    {i.status === 'Verification' && <button className="btn-sm" onClick={() => setDecision({ row: i, next: 'Closed', kind: 'close' })}>Close</button>}{' '}
                    <button className="btn-sm" onClick={() => setForm({ mode: 'edit', row: i })}>Edit</button>
                  </td>
                </tr>
              ))}
              {!paged.length && <EmptyRow colSpan={9} msg="No incidents recorded." />}
            </tbody>
          </table>
        </div>
        <Pager page={page} size={size} total={rows.length} setPage={setPage} />
      </div>

      <div style={{ height: 10 }} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 10 }}>
        <Panel title="Incidents by type">
          {Array.from(rows.reduce((m, i) => m.set(i.type || 'Other', (m.get(i.type || 'Other') || 0) + 1), new Map<string, number>()).entries())
            .sort((a, b) => b[1] - a[1]).map(([k, v]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, padding: '2px 0' }}>
                <span>{k}</span><strong>{v}</strong>
              </div>
            ))}
          {!rows.length && <div style={{ fontSize: 10.5, color: 'var(--text-sub)' }}>No incidents recorded.</div>}
        </Panel>
        <Panel title="Corrective actions outstanding">
          {open.filter(i => !i.correctiveActions).slice(0, 8).map(i => (
            <div key={i.id} style={{ display: 'flex', gap: 6, fontSize: 10.5, padding: '3px 0', borderBottom: '1px solid var(--border-color, #e2e8f0)' }}>
              <span style={{ flex: 1 }}>{i.incidentNo} · {i.type}<div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{i.destName} · {i.severity}</div></span>
              <button className="btn-sm" onClick={() => setInvestigate(i)}>Record CAPA</button>
            </div>
          ))}
          {!open.some(i => !i.correctiveActions) && <div style={{ fontSize: 10.5, color: 'var(--text-sub)' }}>All open incidents have corrective actions recorded.</div>}
        </Panel>
      </div>

      {form && <RecordForm title={form.mode === 'edit' ? `Edit ${form.row?.incidentNo}` : 'Report incident'} fields={fields}
        initial={form.mode === 'edit' && form.row ? { ...form.row } : { destId: destFilter, dateTime: today(), severity: 'Medium', reportedBy: ctx.currentUser?.name || '' }}
        onSubmit={save} onClose={() => setForm(null)} width={760} />}

      {investigate && <RecordForm title={`Investigation & CAPA — ${investigate.incidentNo}`} fields={investigateFields}
        initial={{ investigationFindings: investigate.investigationFindings, correctiveActions: investigate.correctiveActions, preventiveActions: investigate.preventiveActions }}
        onSubmit={saveInvestigation} onClose={() => setInvestigate(null)} submitLabel="Record investigation" width={700} />}

      {decision && (
        <DecisionDialog
          title={decision.kind === 'close' ? `Incident closure — ${decision.row.incidentNo}` : `Incident review — ${decision.row.incidentNo}`}
          previous={decision.row.status} next={decision.next}
          description={<>{decision.row.destName} · {decision.row.type} · {decision.row.severity} severity<br />{String(decision.row.description || '').slice(0, 180)}</>}
          warn={decision.kind === 'close'
            ? (!decision.row.investigationFindings ? 'Closure blocked: investigation findings are required.' : !decision.row.correctiveActions ? 'Closure blocked: corrective actions are required.' : undefined)
            : !ctx.canSafety ? 'Incident decisions require a safety role.' : undefined}
          onClose={() => setDecision(null)} onDecision={applyDecision} />
      )}

      {detail && (
        <Modal title={`${detail.incidentNo} · ${detail.destName}`} onClose={() => setDetail(null)} width={780}
          footer={<><button className="btn-cancel" onClick={() => setDetail(null)}>Close</button><button className="btn-submit" onClick={() => { setForm({ mode: 'edit', row: detail }); setDetail(null); }}>Edit incident</button></>}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
            <EvBadge s={detail.severity} /><EvBadge s={detail.status} />
            <span style={{ fontSize: 10.5 }}>{detail.dateTime} · {detail.type} · reported by {detail.reportedBy}</span>
            {detail.linkedWorkOrderId && <span className="badge badge-blue" style={{ fontSize: 9 }}>WO {linkedWo(detail)?.workOrderNo || detail.linkedWorkOrderId}</span>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {[
              ['Description', detail.description],
              ['Location', `${detail.zoneId ? d.zones.rows.find(z => z.id === detail.zoneId)?.name || '' : ''} ${detail.location || ''}`],
              ['Evidence', detail.evidence],
              ['Investigation findings', detail.investigationFindings],
              ['Corrective actions', detail.correctiveActions],
              ['Preventive actions', detail.preventiveActions],
              ['Closure approval', detail.closureApproval],
              ['Linked work order', linkedWo(detail) ? `${linkedWo(detail)!.workOrderNo} · ${linkedWo(detail)!.status} · ${formatMoney(toNum(linkedWo(detail)!.actualCost || linkedWo(detail)!.estimatedCost))}` : '—'],
            ].map(([k, v]) => (
              <div key={k} style={['Description', 'Investigation findings', 'Corrective actions', 'Preventive actions'].includes(String(k)) ? { gridColumn: '1 / -1' } : undefined}>
                <div style={{ fontSize: 9.5, color: 'var(--text-sub)', textTransform: 'uppercase' }}>{k}</div>
                <div style={{ fontSize: 11 }}>{String(v || '—')}</div>
              </div>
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
