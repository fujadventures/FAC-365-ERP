'use client';
import React, { useMemo, useState } from 'react';
import {
  useDestination, useDecision, DecisionDialog, RecordForm, Modal, Panel, EvBadge, Kpi, Toolbar,
  EmptyRow, Pager, usePaged, formatMoney, toNum, today, addDays, uid, nextRef, daysUntil,
  WARNING_TYPES, WARNING_STATUSES, SEVERITIES, canCloseWarning, priorityColor,
} from './shared';
import type { Warning, FieldDef } from './shared';

/**
 * Warnings & safety.
 * A warning follows Reported → Reviewed/Active → Corrective Action → Verification
 * → Resolved → Closed. Closure of High/Critical warnings is enforced on the
 * server: resolution evidence and a verification review date are mandatory.
 */
export default function WarningsView() {
  const ctx = useDestination();
  const d = ctx.datasets;
  const decide = useDecision();
  const [q, setQ] = useState('');
  const [destFilter, setDestFilter] = useState('');
  const [status, setStatus] = useState('');
  const [severity, setSeverity] = useState('');
  const [form, setForm] = useState<{ mode: 'new' | 'edit'; row?: Warning } | null>(null);
  const [detail, setDetail] = useState<Warning | null>(null);
  const [evidence, setEvidence] = useState<Warning | null>(null);
  const [decision, setDecision] = useState<{ row: Warning; next: string; kind: 'review' | 'close' | 'verify' } | null>(null);
  const { page, size, skip, setPage } = usePaged(12);

  const dests = useMemo(() => d.destinations.rows.filter(x => !Number(x.softDeleted || 0)), [d.destinations.rows]);
  const rows = useMemo(() => d.warnings.rows.filter(w =>
    (!q || `${w.warningNo} ${w.destName} ${w.riskDescription} ${w.reportedBy} ${w.location}`.toLowerCase().includes(q.toLowerCase())) &&
    (!destFilter || w.destId === destFilter) && (!status || w.status === status) && (!severity || w.severity === severity)
  ).sort((a, b) => String(b.dateIdentified || b.createdDate).localeCompare(String(a.dateIdentified || a.createdDate))), [d.warnings.rows, q, destFilter, status, severity]);
  const paged = rows.slice(skip, skip + size);

  const active = rows.filter(w => ['Reported', 'Reviewed', 'Active', 'Corrective Action', 'Verification'].includes(w.status));
  const critical = active.filter(w => ['Critical', 'High'].includes(w.severity));
  const overdueReview = active.filter(w => w.reviewDate && w.reviewDate < today() && w.status === 'Verification');

  const syncDestRisks = (destId: string) => {
    const count = d.warnings.rows.filter(w => w.destId === destId && ['Reported', 'Reviewed', 'Active', 'Corrective Action', 'Verification'].includes(w.status)).length;
    const dest = d.destinations.rows.find(x => x.id === destId);
    if (dest) d.destinations.mutateField(destId, { openRisks: count, updatedDate: today() } as never);
  };

  const fields: FieldDef[] = [
    { key: 'destId', label: 'Destination', type: 'select', optionPairs: ctx.destinationOptions, required: true },
    { key: 'zoneId', label: 'Zone', type: 'select', optionPairs: d.zones.rows.map(z => ({ value: z.id, label: `${z.destName} — ${z.name}` })) },
    { key: 'location', label: 'Specific location' },
    { key: 'riskDescription', label: 'Risk / hazard description', type: 'textarea', required: true },
    { key: 'severity', label: 'Severity', type: 'select', options: SEVERITIES, required: true },
    { key: 'dateIdentified', label: 'Date identified', type: 'date', required: true },
    { key: 'reportedBy', label: 'Reported by', type: 'select', optionPairs: ctx.employeeOptions },
    { key: 'immediateControls', label: 'Immediate controls applied', type: 'textarea', required: true },
    { key: 'responsibleManager', label: 'Responsible manager', type: 'select', optionPairs: ctx.employeeOptions },
    { key: 'accessRestriction', label: 'Access restriction', type: 'select', options: ['None', 'Restricted', 'Closed', 'Permit Only', 'Partial Closure'] },
    { key: 'photographs', label: 'Photograph references', type: 'textarea' },
    { key: 'reviewDate', label: 'Verification review date', type: 'date' },
  ];

  const save = (data: Record<string, unknown>) => {
    const existing = form?.mode === 'edit' ? form.row : undefined;
    const dest = dests.find(x => x.id === data.destId);
    const row: Warning = {
      ...(existing || {} as Warning),
      id: existing?.id || `WARN-${uid()}`, warningNo: existing?.warningNo || nextRef(d.warnings.rows, 'warningNo', 'WARN-'),
      destId: String(data.destId || ''), destName: dest?.name || '', zoneId: String(data.zoneId || ''),
      location: String(data.location || ''), riskDescription: String(data.riskDescription || ''),
      severity: String(data.severity || 'Medium'), dateIdentified: String(data.dateIdentified || today()),
      reportedBy: String(data.reportedBy || ctx.currentUser?.name || ''), photographs: String(data.photographs || ''),
      immediateControls: String(data.immediateControls || ''), responsibleManager: String(data.responsibleManager || ''),
      linkedRequestId: existing?.linkedRequestId || '', accessRestriction: String(data.accessRestriction || 'None'),
      reviewDate: String(data.reviewDate || ''), resolutionEvidence: existing?.resolutionEvidence || '',
      closureApproval: existing?.closureApproval || '', status: existing?.status || 'Reported',
      createdBy: existing?.createdBy || ctx.currentUser?.username || '',
      createdDate: existing?.createdDate || today(), updatedDate: today(),
    };
    d.warnings.setRows(prev => existing ? prev.map(x => x.id === row.id ? row : x) : [row, ...prev]);
    d.warnings.pushRow(row);
    ctx.audit(existing ? 'Safety warning updated' : 'Safety warning raised', 'warnings', row.id, `${row.warningNo} · ${row.severity} · ${row.riskDescription.slice(0, 100)}`);
    if (!existing) {
      ctx.notify('Safety', `Safety warning ${row.warningNo} (${row.severity})`, `${row.destName}: ${row.riskDescription.slice(0, 110)}`, row.id, 'warnings', row.severity === 'Critical' ? 'High' : 'Normal');
      if (['Restricted', 'Closed', 'Partial Closure'].includes(row.accessRestriction)) {
        ctx.notify('Closure', `Access restriction applied — ${row.destName}`, `${row.accessRestriction} access due to ${row.warningNo}.`, row.id, 'warnings', 'High');
      }
    }
    syncDestRisks(row.destId);
    ctx.toast(existing ? 'Warning updated.' : 'Warning recorded.');
    setForm(null);
  };

  const applyDecision = (kind: 'Approved' | 'Rejected' | 'Returned for Revision', comments: string) => {
    if (!decision) return;
    /* Role + evidence guard mirrors the server rule. */
    if (!ctx.canSafety) { ctx.toast('Safety decisions require a safety role.'); return; }
    const { row, next, kind: stage } = decision;
    if (stage === 'close') {
      const check = canCloseWarning(row);
      if (!check.ok) { ctx.toast(`Cannot close warning: missing ${check.missing.join(', ')}.`); return; }
    }
    const newStatus = kind === 'Approved' ? next : kind === 'Rejected' ? 'Rejected' : row.status;
    const patch: Record<string, unknown> = { status: newStatus };
    if (kind === 'Approved' && stage === 'close') {
      patch.closureApproval = `${ctx.currentUser?.name || 'Safety'} · ${today()}`;
      patch.resolutionEvidence = row.resolutionEvidence;
    }
    if (kind === 'Approved' && stage === 'review') {
      patch.reviewDate = row.reviewDate || addDays(today(), 7);
    }
    const ok = decide({
      table: 'warnings', id: row.id, entity: 'safety warning', entityId: row.warningNo,
      destId: row.destId, destName: row.destName, decision: kind,
      previousStatus: row.status, newStatus, comments, submittedBy: row.createdBy, patch,
      apply: () => {
        d.warnings.mutateField(row.id, patch as Partial<Warning>);
        syncDestRisks(row.destId);
        if (kind === 'Approved' && stage === 'close') {
          ctx.notify('Safety', `Warning ${row.warningNo} closed`, `${row.destName}: hazard verified resolved by ${ctx.currentUser?.name || ''}.`, row.id, 'warnings');
          if (detail?.id === row.id) setDetail({ ...row, ...(patch as Partial<Warning>) });
        }
      },
    });
    if (ok) setDecision(null);
  };

  const submitVerification = (data: Record<string, unknown>) => {
    if (!evidence) return;
    const patch = {
      resolutionEvidence: String(data.resolutionEvidence || ''),
      reviewDate: String(data.reviewDate || evidence.reviewDate || ''),
      photographs: `${evidence.photographs || ''}${data.photographs ? `, ${data.photographs}` : ''}`,
      status: 'Verification', updatedDate: today(),
    } as Partial<Warning>;
    d.warnings.mutateField(evidence.id, patch);
    syncDestRisks(evidence.destId);
    ctx.audit('Warning submitted for verification', 'warnings', evidence.id, `${evidence.warningNo} · evidence recorded`);
    ctx.notify('Safety', `Warning ${evidence.warningNo} awaiting verification`, `${evidence.destName}: resolution evidence submitted.`, evidence.id, 'warnings', 'Normal');
    ctx.toast('Resolution evidence recorded — warning awaiting safety verification.');
    setEvidence(null);
  };

  const evidenceFields: FieldDef[] = [
    { key: 'resolutionEvidence', label: 'Resolution evidence (work order, inspection, photographs)', type: 'textarea', required: true },
    { key: 'photographs', label: 'Additional photograph references' },
    { key: 'reviewDate', label: 'Verification review date', type: 'date', required: true },
  ];

  const createCorrectiveRequest = (w: Warning) => {
    if (w.linkedRequestId) { ctx.toast('A corrective maintenance request is already linked to this warning.'); return; }
    const dest = dests.find(x => x.id === w.destId);
    const id = `MR-${uid()}`;
    const row = {
      id, requestNo: nextRef(d.requests.rows, 'requestNo', 'MR-'), destId: w.destId, destName: w.destName,
      zoneId: w.zoneId, facilityId: '', assetId: '', requestDate: today(), reportedBy: w.reportedBy,
      category: 'Emergency Repair', description: `Corrective action for ${w.warningNo}: ${w.riskDescription}`,
      priority: w.severity === 'Critical' ? 'Critical' : 'High', severity: w.severity, safetyImpact: 'High',
      operationalImpact: 'High', attachments: w.photographs, requestedCompletionDate: addDays(today(), 7),
      estimatedCost: 0, suggestedAction: 'Make safe, repair the hazard and obtain safety verification before closing the warning.',
      assignedManager: w.responsibleManager || dest?.manager || '', status: 'Submitted',
      comments: `Linked warning ${w.warningNo}`, createdBy: ctx.currentUser?.username || '', createdDate: today(), updatedDate: today(),
    };
    d.requests.setRows(prev => [row, ...prev]); d.requests.pushRow(row);
    d.warnings.mutateField(w.id, { linkedRequestId: id, status: 'Corrective Action', updatedDate: today() } as Partial<Warning>);
    syncDestRisks(w.destId);
    ctx.audit('Corrective request raised from warning', 'maintenance_requests', id, `${w.warningNo} → ${row.requestNo}`);
    ctx.notify('Maintenance', `Corrective request ${row.requestNo} created`, `${w.destName}: linked to safety warning ${w.warningNo}.`, id, 'maintenance_requests', 'High');
    ctx.toast(`Corrective request ${row.requestNo} created and linked.`);
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Warnings & Safety</h2>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Hazard lifecycle with access restriction, corrective work linkage and server-verified closure.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" onClick={() => ctx.exportCsv('safety-warnings', rows, w => ({ Warning: w.warningNo, Destination: w.destName, Severity: w.severity, Status: w.status, Identified: w.dateIdentified, Review: w.reviewDate, Controls: w.immediateControls, LinkedRequest: w.linkedRequestId }))}>Export CSV</button>
          <button className="btn-submit" onClick={() => setForm({ mode: 'new' })}>+ Raise Warning</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 8, marginTop: 10, marginBottom: 10 }}>
        <Kpi label="Open warnings" value={active.length} warn={active.length > 0} />
        <Kpi label="Critical / high" value={critical.length} warn={critical.length > 0} />
        <Kpi label="Awaiting verification" value={rows.filter(w => w.status === 'Verification').length} />
        <Kpi label="Overdue review" value={overdueReview.length} warn={overdueReview.length > 0} />
        <Kpi label="Restricted access" value={rows.filter(w => ['Restricted', 'Closed', 'Partial Closure'].includes(w.accessRestriction) && !['Closed', 'Resolved', 'Rejected'].includes(w.status)).length} warn />
        <Kpi label="Resolved / closed" value={rows.filter(w => ['Resolved', 'Closed'].includes(w.status)).length} />
      </div>

      <div className="card" style={{ padding: 10 }}>
        <Toolbar>
          <input className="form-input" placeholder="Search warnings…" value={q} onChange={e => { setQ(e.target.value); setPage(0); }} style={{ minWidth: 220 }} />
          <select className="form-select" value={destFilter} onChange={e => { setDestFilter(e.target.value); setPage(0); }}>
            <option value="">All destinations</option>
            {dests.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <select className="form-select" value={status} onChange={e => { setStatus(e.target.value); setPage(0); }}>
            <option value="">All statuses</option>
            {WARNING_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <select className="form-select" value={severity} onChange={e => { setSeverity(e.target.value); setPage(0); }}>
            <option value="">All severities</option>
            {SEVERITIES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </Toolbar>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>{['Warning', 'Destination', 'Hazard', 'Severity', 'Identified', 'Access', 'Linked request', 'Status', 'Actions'].map(h => <th key={h} style={{ padding: 6, fontSize: 10, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
            <tbody>
              {paged.map(w => (
                <tr key={w.id} style={{ borderTop: '1px solid var(--border-color, #e2e8f0)', cursor: 'pointer' }} onClick={() => setDetail(w)}>
                  <td style={{ padding: 6, fontSize: 11, fontWeight: 600 }}>{w.warningNo}<div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{w.reportedBy}</div></td>
                  <td style={{ padding: 6, fontSize: 11 }}>{w.destName}</td>
                  <td style={{ padding: 6, fontSize: 11, maxWidth: 250 }}>{String(w.riskDescription || '').slice(0, 80)}</td>
                  <td style={{ padding: 6 }}><EvBadge s={w.severity} /></td>
                  <td style={{ padding: 6, fontSize: 11 }}>{w.dateIdentified}</td>
                  <td style={{ padding: 6, fontSize: 10.5 }}>{w.accessRestriction || 'None'}</td>
                  <td style={{ padding: 6, fontSize: 10.5 }}>{w.linkedRequestId ? 'Linked' : '—'}</td>
                  <td style={{ padding: 6 }}><EvBadge s={w.status} /></td>
                  <td style={{ padding: 6, whiteSpace: 'nowrap' }} onClick={e => e.stopPropagation()}>
                    {w.status === 'Reported' && <button className="btn-sm" onClick={() => setDecision({ row: w, next: 'Active', kind: 'review' })}>Review</button>}{' '}
                    {['Reviewed', 'Active'].includes(w.status) && !w.linkedRequestId && <button className="btn-sm" onClick={() => createCorrectiveRequest(w)}>→ Request</button>}{' '}
                    {['Reviewed', 'Active', 'Corrective Action'].includes(w.status) && <button className="btn-sm" onClick={() => setEvidence(w)}>Evidence</button>}{' '}
                    {w.status === 'Verification' && <button className="btn-sm" onClick={() => setDecision({ row: w, next: 'Resolved', kind: 'close' })}>Verify & close</button>}{' '}
                    <button className="btn-sm" onClick={() => setForm({ mode: 'edit', row: w })}>Edit</button>
                  </td>
                </tr>
              ))}
              {!paged.length && <EmptyRow colSpan={9} msg="No safety warnings match the filters." />}
            </tbody>
          </table>
        </div>
        <Pager page={page} size={size} total={rows.length} setPage={setPage} />
      </div>

      {form && <RecordForm title={form.mode === 'edit' ? `Edit ${form.row?.warningNo}` : 'Raise safety warning'} fields={fields}
        initial={form.mode === 'edit' && form.row ? { ...form.row } : { destId: destFilter, dateIdentified: today(), severity: 'Medium', accessRestriction: 'None', reportedBy: ctx.currentUser?.name || '' }}
        onSubmit={save} onClose={() => setForm(null)} width={760} />}

      {evidence && <RecordForm title={`Resolution evidence — ${evidence.warningNo}`} fields={evidenceFields}
        initial={{ resolutionEvidence: evidence.resolutionEvidence, reviewDate: evidence.reviewDate || addDays(today(), 7) }}
        onSubmit={submitVerification} onClose={() => setEvidence(null)} submitLabel="Submit for verification" width={640} />}

      {decision && (
        <DecisionDialog
          title={decision.kind === 'close' ? `Safety closure — ${decision.row.warningNo}` : `Safety review — ${decision.row.warningNo}`}
          previous={decision.row.status} next={decision.next}
          description={<>{decision.row.destName} · {decision.row.severity} severity<br />{decision.row.riskDescription.slice(0, 180)}</>}
          warn={decision.kind === 'close'
            ? (!decision.row.resolutionEvidence ? 'Closure blocked: resolution evidence is required.' : !decision.row.reviewDate && ['Critical', 'High'].includes(decision.row.severity) ? 'Closure blocked: a verification review date is required for high/critical warnings.' : undefined)
            : !ctx.canSafety ? 'Safety decisions require a safety role.' : undefined}
          onClose={() => setDecision(null)} onDecision={applyDecision} />
      )}

      {detail && (
        <Modal title={`${detail.warningNo} · ${detail.destName}`} onClose={() => setDetail(null)} width={760}
          footer={<><button className="btn-cancel" onClick={() => setDetail(null)}>Close</button><button className="btn-submit" onClick={() => { setForm({ mode: 'edit', row: detail }); setDetail(null); }}>Edit warning</button></>}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
            <EvBadge s={detail.severity} /><EvBadge s={detail.status} />
            <span style={{ fontSize: 10.5 }}>Identified {detail.dateIdentified} by {detail.reportedBy}</span>
            {detail.accessRestriction && detail.accessRestriction !== 'None' && <span className="badge badge-red" style={{ fontSize: 9 }}>Access: {detail.accessRestriction}</span>}
            {detail.reviewDate && <span className="badge badge-gold" style={{ fontSize: 9 }}>Review {detail.reviewDate}</span>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {[['Hazard', detail.riskDescription], ['Location', `${detail.zoneId ? d.zones.rows.find(z => z.id === detail.zoneId)?.name || '' : ''} ${detail.location || ''}`], ['Immediate controls', detail.immediateControls], ['Responsible manager', detail.responsibleManager], ['Photographs', detail.photographs], ['Resolution evidence', detail.resolutionEvidence], ['Closure approval', detail.closureApproval], ['Linked request', detail.linkedRequestId ? d.requests.rows.find(r => r.id === detail.linkedRequestId)?.requestNo || detail.linkedRequestId : '—']].map(([k, v]) => (
              <div key={k} style={{ marginBottom: 6 }}>
                <div style={{ fontSize: 9.5, color: 'var(--text-sub)', textTransform: 'uppercase' }}>{k}</div>
                <div style={{ fontSize: 11 }}>{v || '—'}</div>
              </div>
            ))}
          </div>
          <Panel title="Lifecycle & audit">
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
