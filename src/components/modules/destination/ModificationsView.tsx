'use client';
import React, { useMemo, useState } from 'react';
import {
  useDestination, useDecision, DecisionDialog, RecordForm, Modal, Panel, EvBadge, Kpi,
  Toolbar, EmptyRow, Pager, usePaged, formatMoney, toNum, today, uid, nextRef,
  MODIFICATION_STATUSES, MODIFICATION_TYPES, CONDITIONS, statusColor,
} from './shared';
import type { Modification, ModificationMilestone, FieldDef } from './shared';

const STAGE_FLOW: Record<string, string> = {
  Draft: 'Submitted',
  Submitted: 'Technical Review',
  'Technical Review': 'Safety & Environmental Review',
  'Safety & Environmental Review': 'Budget Approval',
  'Budget Approval': 'Authorized',
  Authorized: 'Procurement',
  Procurement: 'Implementation',
  Implementation: 'Inspection',
  Inspection: 'Handover',
  Handover: 'Asset Update',
  'Asset Update': 'Closed',
};

export default function ModificationsView() {
  const ctx = useDestination();
  const d = ctx.datasets;
  const decide = useDecision();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [destFilter, setDestFilter] = useState('');
  const [form, setForm] = useState<{ mode: 'new' | 'edit'; row?: Modification } | null>(null);
  const [detail, setDetail] = useState<Modification | null>(null);
  const [progressForm, setProgressForm] = useState<Modification | null>(null);
  const [milestoneForm, setMilestoneForm] = useState<Modification | null>(null);
  const [decision, setDecision] = useState<{ row: Modification; next: string } | null>(null);
  const { page, size, skip, setPage } = usePaged(12);

  const dests = useMemo(() => d.destinations.rows.filter(x => !Number(x.softDeleted || 0)), [d.destinations.rows]);
  const rows = useMemo(() => d.modifications.rows.filter(m => !Number(m.softDeleted || 0) &&
    (!q || `${m.modNo} ${m.destName} ${m.proposedWork} ${m.projectManager}`.toLowerCase().includes(q.toLowerCase())) &&
    (!status || m.status === status) && (!destFilter || m.destId === destFilter)
  ).sort((a, b) => String(b.updatedDate || b.createdDate).localeCompare(String(a.updatedDate || a.createdDate))), [d.modifications.rows, q, status, destFilter]);
  const paged = rows.slice(skip, skip + size);
  const pending = rows.filter(m => ['Submitted', 'Technical Review', 'Safety & Environmental Review', 'Budget Approval'].includes(m.status));
  const active = rows.filter(m => ['Authorized', 'Procurement', 'Implementation', 'Inspection', 'Handover', 'Asset Update'].includes(m.status));

  const fields: FieldDef[] = [
    { key: 'destId', label: 'Destination', type: 'select', optionPairs: ctx.destinationOptions, required: true },
    { key: 'zoneId', label: 'Zone', type: 'select', optionPairs: d.zones.rows.map(z => ({ value: z.id, label: `${z.destName} — ${z.name}` })) },
    { key: 'facilityId', label: 'Facility', type: 'select', optionPairs: d.facilities.rows.map(f => ({ value: f.id, label: `${f.destName} — ${f.name}` })) },
    { key: 'projectManager', label: 'Project manager', type: 'select', optionPairs: ctx.employeeOptions },
    { key: 'contractor', label: 'Contractor', type: 'select', optionPairs: ctx.vendorOptions },
    { key: 'estimatedBudget', label: 'Estimated budget', type: 'money' },
    { key: 'fundingSource', label: 'Funding source' },
    { key: 'projectSchedule', label: 'Project schedule / target completion', type: 'date' },
    { key: 'existingCondition', label: 'Existing condition', type: 'textarea' },
    { key: 'reasonForModification', label: 'Reason for modification', type: 'textarea', required: true },
    { key: 'proposedWork', label: 'Proposed work', type: 'textarea', required: true },
    { key: 'expectedBenefits', label: 'Expected benefits', type: 'textarea' },
    { key: 'technicalDrawings', label: 'Technical drawing references', type: 'textarea' },
    { key: 'beforePhotos', label: 'Before photograph references', type: 'textarea' },
    { key: 'requiredPermits', label: 'Required permits', type: 'textarea' },
    { key: 'safetyAssessment', label: 'Safety assessment', type: 'textarea' },
    { key: 'environmentalAssessment', label: 'Environmental assessment', type: 'textarea' },
    { key: 'supportingDocuments', label: 'Supporting document references', type: 'textarea' },
  ];

  const save = (data: Record<string, unknown>) => {
    const existing = form?.mode === 'edit' ? form.row : undefined;
    const dest = dests.find(x => x.id === data.destId);
    const id = existing?.id || `MOD-${uid()}`;
    const row: Modification = {
      ...(existing || {} as Modification),
      id, modNo: existing?.modNo || nextRef(d.modifications.rows, 'modNo', 'MOD-'),
      destId: String(data.destId || ''), destName: dest?.name || '', zoneId: String(data.zoneId || ''),
      facilityId: String(data.facilityId || ''), existingCondition: String(data.existingCondition || ''),
      reasonForModification: String(data.reasonForModification || ''), proposedWork: String(data.proposedWork || ''),
      expectedBenefits: String(data.expectedBenefits || ''), technicalDrawings: String(data.technicalDrawings || ''),
      beforePhotos: String(data.beforePhotos || ''), estimatedBudget: toNum(data.estimatedBudget),
      fundingSource: String(data.fundingSource || ''), projectManager: String(data.projectManager || ''),
      contractor: String(data.contractor || ''), projectSchedule: String(data.projectSchedule || ''),
      requiredPermits: String(data.requiredPermits || ''), safetyAssessment: String(data.safetyAssessment || ''),
      environmentalAssessment: String(data.environmentalAssessment || ''), supportingDocuments: String(data.supportingDocuments || ''),
      status: existing?.status || 'Draft', actualCost: existing?.actualCost || 0, progress: existing?.progress || 0,
      completionDate: existing?.completionDate || '', handoverDate: existing?.handoverDate || '',
      assetUpdated: existing?.assetUpdated || 0, createdBy: existing?.createdBy || ctx.currentUser?.username || '',
      createdDate: existing?.createdDate || today(), updatedDate: today(), updatedBy: ctx.currentUser?.username || '', softDeleted: 0,
    };
    d.modifications.setRows(prev => existing ? prev.map(x => x.id === id ? row : x) : [row, ...prev]);
    d.modifications.pushRow(row);
    ctx.audit(existing ? 'Modification updated' : 'Modification created', 'modifications', id, `${row.modNo} · ${dest?.name || ''}`);
    ctx.toast(existing ? 'Modification updated.' : 'Modification request created as draft.');
    setForm(null);
    if (detail?.id === row.id) setDetail(row);
  };

  const submit = (m: Modification) => {
    d.modifications.mutateField(m.id, { status: 'Submitted', updatedDate: today() } as Partial<Modification>);
    ctx.audit('Modification submitted', 'modifications', m.id, m.modNo);
    ctx.notify('Approvals', `Modification ${m.modNo} submitted`, `${m.destName}: ${m.proposedWork.slice(0, 90)}`, m.id, 'modifications');
    ctx.toast('Modification submitted for technical review.');
  };

  const applyDecision = (decisionKind: 'Approved' | 'Rejected' | 'Returned for Revision', comments: string) => {
    if (!decision) return;
    const { row, next } = decision;
    if (next === 'Budget Approval' && !ctx.canFinance) { ctx.toast('Budget approval requires a finance role.'); return; }
    const ok = decide({
      table: 'modifications', id: row.id, entity: 'modification', entityId: row.modNo, destId: row.destId, destName: row.destName,
      decision: decisionKind, previousStatus: row.status, newStatus: decisionKind === 'Approved' ? next : row.status,
      comments, submittedBy: row.createdBy, patch: { status: decisionKind === 'Approved' ? next : 'Rejected', progress: decisionKind === 'Approved' && next === 'Implementation' ? 5 : undefined },
      apply: () => {
        const newStatus = decisionKind === 'Approved' ? next : 'Rejected';
        d.modifications.mutateField(row.id, { status: newStatus, updatedDate: today() } as Partial<Modification>);
        if (detail?.id === row.id) setDetail({ ...row, status: newStatus });
        if (decisionKind === 'Approved' && next === 'Procurement') ctx.notify('Procurement', `${row.modNo} authorized for procurement`, `${row.destName}: ${row.proposedWork.slice(0, 90)}`, row.id, 'modifications');
      },
    });
    if (ok) setDecision(null);
  };

  const progressFields: FieldDef[] = [
    { key: 'progress', label: 'Progress (%)', type: 'number', required: true },
    { key: 'actualCost', label: 'Actual cost to date', type: 'money' },
    { key: 'completionDate', label: 'Completion date', type: 'date' },
    { key: 'note', label: 'Progress note', type: 'textarea', required: true },
  ];

  const saveProgress = (data: Record<string, unknown>) => {
    if (!progressForm) return;
    const p = Math.max(0, Math.min(100, toNum(data.progress)));
    d.modifications.mutateField(progressForm.id, { progress: p, actualCost: toNum(data.actualCost), completionDate: String(data.completionDate || progressForm.completionDate), updatedDate: today() } as Partial<Modification>);
    ctx.audit('Modification progress updated', 'modifications', progressForm.id, `${p}% · actual ${formatMoney(toNum(data.actualCost))} · ${String(data.note).slice(0, 140)}`);
    ctx.toast('Progress recorded.');
    setProgressForm(null);
  };

  const milestoneFields: FieldDef[] = [
    { key: 'title', label: 'Milestone', required: true },
    { key: 'dueDate', label: 'Due date', type: 'date', required: true },
    { key: 'owner', label: 'Owner', type: 'select', optionPairs: ctx.employeeOptions },
    { key: 'status', label: 'Status', type: 'select', options: ['Pending', 'In Progress', 'Completed', 'Overdue', 'Cancelled'] },
    { key: 'completionEvidence', label: 'Evidence', type: 'textarea' },
  ];

  const saveMilestone = (data: Record<string, unknown>) => {
    if (!milestoneForm) return;
    const row: ModificationMilestone = {
      id: `MIL-${uid()}`, modId: milestoneForm.id, modNo: milestoneForm.modNo,
      title: String(data.title || ''), dueDate: String(data.dueDate || ''), status: String(data.status || 'Pending'),
      owner: String(data.owner || ''), completionEvidence: String(data.completionEvidence || ''),
      createdBy: ctx.currentUser?.username || '', createdDate: today(), updatedDate: today(),
    };
    d.milestones.setRows(prev => [row, ...prev]); d.milestones.pushRow(row);
    ctx.audit('Modification milestone added', 'modification_milestones', row.id, `${milestoneForm.modNo} · ${row.title}`);
    ctx.toast('Milestone added.');
    setMilestoneForm(null);
  };

  const completeMilestone = (m: ModificationMilestone) => {
    d.milestones.mutateField(m.id, { status: 'Completed', completionEvidence: m.completionEvidence || 'Completed via project tracker', updatedDate: today() } as Partial<ModificationMilestone>);
    ctx.audit('Milestone completed', 'modification_milestones', m.id, `${m.modNo} · ${m.title}`);
  };

  const handover = (m: Modification) => {
    if (!m.assetUpdated) {
      /* Update the destination and create the resulting asset record. */
      d.modifications.mutateField(m.id, { status: 'Asset Update', handoverDate: today(), progress: 95, updatedDate: today() } as Partial<Modification>);
      if (!d.assets.rows.some(a => a.serialNumber === `MOD-${m.modNo}`)) {
        const asset = {
          id: `DA-${uid()}`, assetNo: nextRef(d.assets.rows, 'assetNo', 'AST-'), destId: m.destId, destName: m.destName,
          zoneId: m.zoneId, facilityId: m.facilityId, erpAssetId: '', name: `Modification ${m.modNo}: ${m.proposedWork.slice(0, 60)}`,
          category: 'Modification & Improvement', subCategory: 'Handover Asset', description: m.proposedWork,
          manufacturer: '', model: '', serialNumber: `MOD-${m.modNo}`, purchaseDate: today(), installationDate: today(),
          warrantyExpiry: '', expectedLifeYears: 10, condition: 'Good', status: 'Active',
          replacementValue: toNum(m.actualCost || m.estimatedBudget), maintenanceSchedule: '', lastMaintenance: '',
          nextMaintenance: '', responsiblePerson: m.projectManager, photographs: '', documents: m.supportingDocuments,
          createdBy: ctx.currentUser?.username || '', createdDate: today(), updatedDate: today(), softDeleted: 0,
        };
        d.assets.setRows(prev => [asset, ...prev]); d.assets.pushRow(asset);
      }
      d.modifications.mutateField(m.id, { assetUpdated: 1, updatedDate: today() } as Partial<Modification>);
      ctx.audit('Modification handed over and asset register updated', 'modifications', m.id, `${m.modNo} · asset MOD-${m.modNo}`);
      ctx.toast('Handover recorded and the destination asset register updated.');
    } else {
      d.modifications.mutateField(m.id, { status: 'Closed', completionDate: m.completionDate || today(), progress: 100, updatedDate: today() } as Partial<Modification>);
      ctx.audit('Modification project closed', 'modifications', m.id, m.modNo);
      ctx.toast('Modification project closed.');
    }
  };

  const detailMilestones = detail ? d.milestones.rows.filter(x => x.modId === detail.id) : [];
  const detailAudit = detail ? d.auditLog.rows.filter(x => x.entityId === detail.id) : [];

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Modifications & Improvement Projects</h2>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Technical, safety, environmental, budget and handover workflow with milestone tracking.</div>
        </div>
        <button className="btn-submit" onClick={() => setForm({ mode: 'new' })}>+ New Modification</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))', gap: 8, marginTop: 10, marginBottom: 10 }}>
        <Kpi label="Total projects" value={rows.length} />
        <Kpi label="Pending approval" value={pending.length} onClick={() => setStatus('')} />
        <Kpi label="Active implementation" value={active.length} />
        <Kpi label="Estimated budget" value={formatMoney(rows.reduce((s, m) => s + toNum(m.estimatedBudget), 0))} />
        <Kpi label="Actual cost" value={formatMoney(rows.reduce((s, m) => s + toNum(m.actualCost), 0))} />
        <Kpi label="Closed" value={rows.filter(m => m.status === 'Closed').length} />
      </div>

      <div className="card" style={{ padding: 10 }}>
        <Toolbar>
          <input className="form-input" placeholder="Search projects…" value={q} onChange={e => { setQ(e.target.value); setPage(0); }} style={{ minWidth: 220 }} />
          <select className="form-select" value={destFilter} onChange={e => { setDestFilter(e.target.value); setPage(0); }}>
            <option value="">All destinations</option>
            {dests.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <select className="form-select" value={status} onChange={e => { setStatus(e.target.value); setPage(0); }}>
            <option value="">All statuses</option>
            {MODIFICATION_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <button className="btn-sm" onClick={() => ctx.exportCsv('modification-projects', rows, m => ({ Project: m.modNo, Destination: m.destName, Status: m.status, Progress: m.progress, Budget: toNum(m.estimatedBudget), Actual: toNum(m.actualCost), Manager: m.projectManager }))}>Export CSV</button>
        </Toolbar>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>{['Project', 'Destination', 'Proposed work', 'Manager', 'Budget', 'Actual', 'Progress', 'Status', 'Actions'].map(h => <th key={h} style={{ padding: 6, fontSize: 10, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
            <tbody>
              {paged.map(m => (
                <tr key={m.id} style={{ borderTop: '1px solid var(--border-color, #e2e8f0)', cursor: 'pointer' }} onClick={() => setDetail(m)}>
                  <td style={{ padding: 6, fontSize: 11, fontWeight: 600 }}>{m.modNo}</td>
                  <td style={{ padding: 6, fontSize: 11 }}>{m.destName}</td>
                  <td style={{ padding: 6, fontSize: 11, maxWidth: 230 }}>{String(m.proposedWork || '').slice(0, 80)}</td>
                  <td style={{ padding: 6, fontSize: 11 }}>{m.projectManager}</td>
                  <td style={{ padding: 6, fontSize: 11 }}>{formatMoney(toNum(m.estimatedBudget))}</td>
                  <td style={{ padding: 6, fontSize: 11 }}>{formatMoney(toNum(m.actualCost))}</td>
                  <td style={{ padding: 6, fontSize: 11 }}>{m.progress || 0}%</td>
                  <td style={{ padding: 6 }}><EvBadge s={m.status} /></td>
                  <td style={{ padding: 6, whiteSpace: 'nowrap' }} onClick={e => e.stopPropagation()}>
                    {m.status === 'Draft' && <button className="btn-sm" onClick={() => submit(m)}>Submit</button>}{' '}
                    {STAGE_FLOW[m.status] && m.status !== 'Draft' && m.status !== 'Handover' && m.status !== 'Asset Update' && (
                      <button className="btn-sm" onClick={() => setDecision({ row: m, next: STAGE_FLOW[m.status] })}>{STAGE_FLOW[m.status]}</button>
                    )}{' '}
                    {['Implementation', 'Inspection'].includes(m.status) && <button className="btn-sm" onClick={() => setProgressForm(m)}>Progress</button>}{' '}
                    {['Handover', 'Asset Update'].includes(m.status) && <button className="btn-sm" onClick={() => handover(m)}>{m.assetUpdated ? 'Close' : 'Handover'}</button>}{' '}
                    <button className="btn-sm" onClick={() => setForm({ mode: 'edit', row: m })}>Edit</button>
                  </td>
                </tr>
              ))}
              {!paged.length && <EmptyRow colSpan={9} msg="No modification projects match the filters." />}
            </tbody>
          </table>
        </div>
        <Pager page={page} size={size} total={rows.length} setPage={setPage} />
      </div>

      {form && <RecordForm title={form.mode === 'edit' ? `Edit ${form.row?.modNo}` : 'New modification request'} fields={fields}
        initial={form.mode === 'edit' && form.row ? { ...form.row } : { destId: destFilter, projectSchedule: '' }}
        onSubmit={save} onClose={() => setForm(null)} width={820} />}

      {progressForm && <RecordForm title={`Update progress ${progressForm.modNo}`} fields={progressFields}
        initial={{ progress: progressForm.progress, actualCost: progressForm.actualCost, completionDate: progressForm.completionDate }}
        onSubmit={saveProgress} onClose={() => setProgressForm(null)} />}

      {milestoneForm && <RecordForm title={`Add milestone to ${milestoneForm.modNo}`} fields={milestoneFields}
        initial={{ status: 'Pending' }} onSubmit={saveMilestone} onClose={() => setMilestoneForm(null)} />}

      {decision && (
        <DecisionDialog title={`Advance ${decision.row.modNo}`} previous={decision.row.status} next={decision.next}
          description={<>{decision.row.destName} · {decision.row.proposedWork.slice(0, 160)}<br />Budget {formatMoney(toNum(decision.row.estimatedBudget))} · Manager {decision.row.projectManager || '—'}</>}
          warn={decision.next === 'Budget Approval' && !ctx.canFinance ? 'Budget approval requires a finance role.' : undefined}
          onClose={() => setDecision(null)} onDecision={applyDecision} />
      )}

      {detail && (
        <Modal title={`${detail.modNo} · ${detail.destName}`} onClose={() => setDetail(null)} width={900}
          footer={<><button className="btn-cancel" onClick={() => setDetail(null)}>Close</button><button className="btn-submit" onClick={() => { setForm({ mode: 'edit', row: detail }); setDetail(null); }}>Edit project</button></>}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            <EvBadge s={detail.status} /><span style={{ fontSize: 10.5 }}>{detail.progress || 0}% · {formatMoney(toNum(detail.estimatedBudget))} budget · {formatMoney(toNum(detail.actualCost))} actual</span>
            {detail.assetUpdated ? <span className="badge badge-green" style={{ fontSize: 9 }}>Asset register updated</span> : null}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>{[['Existing condition', detail.existingCondition], ['Reason', detail.reasonForModification], ['Proposed work', detail.proposedWork], ['Expected benefits', detail.expectedBenefits], ['Technical drawings', detail.technicalDrawings], ['Before photos', detail.beforePhotos]].map(([k, v]) => <div key={k} style={{ marginBottom: 6 }}><div style={{ fontSize: 9.5, color: 'var(--text-sub)', textTransform: 'uppercase' }}>{k}</div><div style={{ fontSize: 11 }}>{v || '—'}</div></div>)}</div>
            <div>{[['Funding source', detail.fundingSource], ['Project manager', detail.projectManager], ['Contractor', detail.contractor], ['Schedule', detail.projectSchedule], ['Required permits', detail.requiredPermits], ['Safety assessment', detail.safetyAssessment], ['Environmental assessment', detail.environmentalAssessment], ['Supporting documents', detail.supportingDocuments]].map(([k, v]) => <div key={k} style={{ marginBottom: 6 }}><div style={{ fontSize: 9.5, color: 'var(--text-sub)', textTransform: 'uppercase' }}>{k}</div><div style={{ fontSize: 11 }}>{v || '—'}</div></div>)}</div>
          </div>
          <div style={{ marginTop: 8 }}>
            <Panel title={`Milestones (${detailMilestones.length})`} action={<button className="btn-sm" onClick={() => setMilestoneForm(detail)}>+ Add milestone</button>}>
              {detailMilestones.map(m => (
                <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, padding: '4px 0', borderBottom: '1px solid var(--border-color, #e2e8f0)' }}>
                  <span style={{ flex: 1 }}>{m.title} · due {m.dueDate} · {m.owner}</span>
                  <EvBadge s={m.status} />
                  {m.status !== 'Completed' && <button className="btn-sm" onClick={() => completeMilestone(m)}>Complete</button>}
                </div>
              ))}
              {!detailMilestones.length && <div style={{ fontSize: 10.5, color: 'var(--text-sub)' }}>No milestones defined.</div>}
            </Panel>
          </div>
          <div style={{ marginTop: 10 }}>
            <Panel title="Activity & audit history">
              {detailAudit.map(a => <div key={a.id} style={{ fontSize: 10.5, padding: '3px 0' }}><strong>{a.action}</strong> · {a.user} · {a.date}<div style={{ color: 'var(--text-sub)' }}>{a.details}</div></div>)}
              {!detailAudit.length && <div style={{ fontSize: 10.5, color: 'var(--text-sub)' }}>No audit entries.</div>}
            </Panel>
          </div>
        </Modal>
      )}
    </div>
  );
}
