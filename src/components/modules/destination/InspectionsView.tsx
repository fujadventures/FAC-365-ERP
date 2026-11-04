'use client';
import React, { useMemo, useState } from 'react';
import {
  useDestination, Modal, Panel, EvBadge, Kpi, Toolbar, EmptyRow, Pager, usePaged,
  RecordForm, formatMoney, toNum, today, addDays, uid, nextRef, daysUntil,
  INSPECTION_TYPES, INSPECTION_STATUSES, INSPECTION_ITEM_RESULTS, SEVERITIES, CONDITIONS,
  CHECKLIST_TEMPLATES, MAINTENANCE_CATEGORIES, statusColor, conditionColor,
} from './shared';
import type { Inspection, FieldDef } from './shared';

interface CheckItem { item: string; result: string; severity: string; observation: string; }

const parseChecklist = (raw: unknown): CheckItem[] => {
  if (Array.isArray(raw)) return raw as CheckItem[];
  if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try { const p = JSON.parse(raw); return Array.isArray(p) ? p as CheckItem[] : []; } catch { return []; }
  }
  if (typeof raw === 'string' && raw.trim()) return raw.split('\n').filter(Boolean).map(line => ({ item: line, result: 'Pass', severity: 'Low', observation: '' }));
  return [];
};

const isSafetyCritical = (item: CheckItem): boolean =>
  ['High', 'Critical'].includes(item.severity) || /anchor|barrier|electrical|fire|structural|safety|emergency|handrail|rockfall/i.test(item.item);

export default function InspectionsView() {
  const ctx = useDestination();
  const d = ctx.datasets;
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [result, setResult] = useState('');
  const [destFilter, setDestFilter] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [detail, setDetail] = useState<Inspection | null>(null);
  const [signoff, setSignoff] = useState<Inspection | null>(null);
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [items, setItems] = useState<CheckItem[]>([]);
  const { page, size, skip, setPage } = usePaged(12);

  const dests = useMemo(() => d.destinations.rows.filter(x => !Number(x.softDeleted || 0)), [d.destinations.rows]);
  const rows = useMemo(() => d.inspections.rows.filter(i =>
    (!q || `${i.inspectionNo} ${i.destName} ${i.inspector} ${i.inspectionType}`.toLowerCase().includes(q.toLowerCase())) &&
    (!type || i.inspectionType === type) && (!result || i.result === result) && (!destFilter || i.destId === destFilter)
  ).sort((a, b) => String(b.inspectionDate).localeCompare(String(a.inspectionDate))), [d.inspections.rows, q, type, result, destFilter]);
  const paged = rows.slice(skip, skip + size);

  const openNew = () => {
    const t = INSPECTION_TYPES[0];
    setDraft({ destId: destFilter || dests[0]?.id || '', inspectionType: t, inspectionDate: today(), inspector: ctx.currentUser?.name || '', status: 'Completed', severity: 'Low', nextInspectionDate: addDays(today(), 90) });
    setItems((CHECKLIST_TEMPLATES[t] || []).map(i => ({ item: i, result: 'Pass', severity: 'Low', observation: '' })));
    setFormOpen(true);
  };

  const changeType = (t: string) => {
    setDraft(x => ({ ...x, inspectionType: t }));
    setItems((CHECKLIST_TEMPLATES[t] || []).map(i => ({ item: i, result: 'Pass', severity: 'Low', observation: '' })));
  };

  const saveInspection = () => {
    const dest = dests.find(x => x.id === draft.destId);
    if (!dest) { ctx.toast('Select a destination.'); return; }
    if (!items.length) { ctx.toast('Add at least one checklist item.'); return; }
    const fails = items.filter(i => i.result === 'Fail');
    const attention = items.filter(i => i.result === 'Needs Attention');
    const overall = fails.length ? 'Fail' : attention.length ? 'Needs Attention' : 'Pass';
    const severity = fails.some(i => i.severity === 'Critical') ? 'Critical' : fails.some(i => i.severity === 'High') ? 'High' : fails.length ? 'Medium' : attention.length ? 'Low' : 'Low';
    const id = `INS-${uid()}`;
    const inspectionNo = nextRef(d.inspections.rows, 'inspectionNo', 'INS-');
    const corrective = fails.map(i => `${i.item}: ${i.observation || 'failed inspection'}`).join('; ');
    const row: Inspection = {
      id, inspectionNo, destId: dest.id, destName: dest.name, zoneId: String(draft.zoneId || ''), facilityId: String(draft.facilityId || ''),
      assetId: String(draft.assetId || ''), inspectionType: String(draft.inspectionType || ''), inspector: String(draft.inspector || ''),
      inspectionDate: String(draft.inspectionDate || today()), checklist: JSON.stringify(items), result: overall, severity,
      observations: String(draft.observations || ''), photographs: String(draft.photographs || ''), correctiveActions: corrective,
      linkedRequestId: '', reviewer: '', signoff: '', nextInspectionDate: String(draft.nextInspectionDate || ''),
      status: 'Completed', createdBy: ctx.currentUser?.username || '', createdDate: today(), updatedDate: today(),
    };
    d.inspections.setRows(prev => [row, ...prev]);
    d.inspections.pushRow(row);
    ctx.audit('Inspection recorded', 'inspections', id, `${inspectionNo} · ${overall} · ${items.length} checklist items`);
    d.destinations.mutateField(dest.id, { lastInspection: row.inspectionDate, updatedDate: today() } as never);

    /* Safety-critical failures trigger a warning and a corrective maintenance request. */
    const criticalFails = fails.filter(isSafetyCritical);
    if (criticalFails.length) {
      const warningId = `WARN-${uid()}`;
      const warning = {
        id: warningId, warningNo: nextRef(d.warnings.rows, 'warningNo', 'WARN-'), destId: dest.id, destName: dest.name,
        zoneId: row.zoneId, location: row.zoneId || dest.name,
        riskDescription: `Inspection ${inspectionNo} failed safety-critical item(s): ${criticalFails.map(i => i.item).join('; ')}`,
        severity, dateIdentified: today(), reportedBy: row.inspector, photographs: row.photographs,
        immediateControls: 'Area restricted / warning notice issued pending corrective action and verification.',
        responsibleManager: dest.manager, linkedRequestId: '', accessRestriction: 'Restricted',
        reviewDate: addDays(today(), 7), resolutionEvidence: '', closureApproval: '',
        status: 'Reported', createdBy: ctx.currentUser?.username || '', createdDate: today(), updatedDate: today(),
      };
      d.warnings.setRows(prev => [warning, ...prev]); d.warnings.pushRow(warning);
      ctx.notify('Safety', `Safety warning ${warning.warningNo} raised`, `${dest.name}: ${criticalFails.map(i => i.item).join('; ').slice(0, 120)}`, warningId, 'warnings', 'High');
      ctx.audit('Safety warning raised by failed inspection', 'warnings', warningId, `${inspectionNo} · ${severity}`);

      const requestId = `MR-${uid()}`;
      const request = {
        id: requestId, requestNo: nextRef(d.requests.rows, 'requestNo', 'MR-'), destId: dest.id, destName: dest.name,
        zoneId: row.zoneId, facilityId: row.facilityId, assetId: row.assetId, requestDate: today(), reportedBy: row.inspector,
        category: row.inspectionType.includes('Climbing') ? 'Climbing Area Repair' : row.inspectionType.includes('Trail') ? 'Trail Repair' : 'Emergency Repair',
        description: `Corrective action for inspection ${inspectionNo}: ${criticalFails.map(i => i.item).join('; ')}`,
        priority: severity === 'Critical' ? 'Critical' : 'High', severity, safetyImpact: 'High', operationalImpact: 'High',
        attachments: row.photographs, requestedCompletionDate: addDays(today(), 7), estimatedCost: 0,
        suggestedAction: 'Inspect, make safe, repair and obtain verification before reopening.', assignedManager: dest.manager,
        status: 'Submitted', comments: `Linked warning ${warning.warningNo}`, createdBy: ctx.currentUser?.username || '',
        createdDate: today(), updatedDate: today(),
      };
      d.requests.setRows(prev => [request, ...prev]); d.requests.pushRow(request);
      d.inspections.mutateField(id, { linkedRequestId: requestId } as Partial<Inspection>);
      d.warnings.mutateField(warningId, { linkedRequestId: requestId } as never);
      ctx.notify('Maintenance', `Corrective request ${request.requestNo} created`, `${dest.name}: raised from failed inspection ${inspectionNo}.`, requestId, 'maintenance_requests', 'High');
      ctx.audit('Corrective maintenance request raised from inspection', 'maintenance_requests', requestId, inspectionNo);
    }

    ctx.toast(`Inspection ${inspectionNo} recorded: ${overall}${criticalFails.length ? ' — safety warning and corrective request created' : ''}.`);
    setFormOpen(false);
  };

  const saveSignoff = (data: Record<string, unknown>) => {
    if (!signoff) return;
    const patch = { reviewer: String(data.reviewer || ''), signoff: String(data.signoff || ''), status: 'Signed Off', observations: `${signoff.observations}\nReviewer: ${data.reviewNotes || ''}`, updatedDate: today() } as Partial<Inspection>;
    d.inspections.mutateField(signoff.id, patch);
    ctx.audit('Inspection reviewed and signed off', 'inspections', signoff.id, `${signoff.inspectionNo} · reviewer ${patch.reviewer}`);
    ctx.toast('Inspection signed off.');
    setSignoff(null);
  };

  const signoffFields: FieldDef[] = [
    { key: 'reviewer', label: 'Reviewer', type: 'select', optionPairs: ctx.employeeOptions, required: true },
    { key: 'signoff', label: 'Sign-off date', type: 'date', required: true },
    { key: 'reviewNotes', label: 'Review notes', type: 'textarea' },
  ];

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Inspections & Condition Assessments</h2>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Configurable checklists, condition scale and automatic safety escalation.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" onClick={() => ctx.exportCsv('inspections', rows, i => ({ Inspection: i.inspectionNo, Destination: i.destName, Type: i.inspectionType, Date: i.inspectionDate, Result: i.result, Severity: i.severity, Inspector: i.inspector, Status: i.status }))}>Export CSV</button>
          <button className="btn-submit" onClick={openNew}>+ New Inspection</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 8, marginTop: 10, marginBottom: 10 }}>
        <Kpi label="Total inspections" value={rows.length} />
        <Kpi label="Failed" value={rows.filter(i => i.result === 'Fail').length} warn />
        <Kpi label="Needs attention" value={rows.filter(i => i.result === 'Needs Attention').length} />
        <Kpi label="Upcoming (30d)" value={rows.filter(i => i.nextInspectionDate && (daysUntil(i.nextInspectionDate) ?? 99) >= 0 && (daysUntil(i.nextInspectionDate) ?? 99) <= 30).length} />
        <Kpi label="Critical findings" value={rows.filter(i => i.severity === 'Critical').length} warn />
      </div>

      <div className="card" style={{ padding: 10 }}>
        <Toolbar>
          <input className="form-input" placeholder="Search inspections…" value={q} onChange={e => { setQ(e.target.value); setPage(0); }} style={{ minWidth: 220 }} />
          <select className="form-select" value={destFilter} onChange={e => { setDestFilter(e.target.value); setPage(0); }}>
            <option value="">All destinations</option>
            {dests.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <select className="form-select" value={type} onChange={e => { setType(e.target.value); setPage(0); }}>
            <option value="">All inspection types</option>
            {INSPECTION_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
          <select className="form-select" value={result} onChange={e => { setResult(e.target.value); setPage(0); }}>
            <option value="">All results</option>
            {['Pass', 'Fail', 'Needs Attention'].map(r => <option key={r} value={r}>{r}</option>)}
          </select>
        </Toolbar>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>{['Inspection', 'Destination', 'Type', 'Date', 'Inspector', 'Result', 'Severity', 'Next due', 'Status', 'Actions'].map(h => <th key={h} style={{ padding: 6, fontSize: 10, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
            <tbody>
              {paged.map(i => (
                <tr key={i.id} style={{ borderTop: '1px solid var(--border-color, #e2e8f0)', cursor: 'pointer' }} onClick={() => setDetail(i)}>
                  <td style={{ padding: 6, fontSize: 11, fontWeight: 600 }}>{i.inspectionNo}</td>
                  <td style={{ padding: 6, fontSize: 11 }}>{i.destName}</td>
                  <td style={{ padding: 6, fontSize: 11 }}>{i.inspectionType}</td>
                  <td style={{ padding: 6, fontSize: 11 }}>{i.inspectionDate}</td>
                  <td style={{ padding: 6, fontSize: 11 }}>{i.inspector}</td>
                  <td style={{ padding: 6 }}><EvBadge s={i.result} /></td>
                  <td style={{ padding: 6 }}><EvBadge s={i.severity} /></td>
                  <td style={{ padding: 6, fontSize: 11 }}>{i.nextInspectionDate || '—'}</td>
                  <td style={{ padding: 6 }}><EvBadge s={i.status} /></td>
                  <td style={{ padding: 6, whiteSpace: 'nowrap' }} onClick={e => e.stopPropagation()}>
                    <button className="btn-sm" onClick={() => setDetail(i)}>View</button>{' '}
                    {i.status !== 'Signed Off' && i.status !== 'Closed' && <button className="btn-sm" onClick={() => setSignoff(i)}>Sign off</button>}
                  </td>
                </tr>
              ))}
              {!paged.length && <EmptyRow colSpan={10} msg="No inspections match the filters." />}
            </tbody>
          </table>
        </div>
        <Pager page={page} size={size} total={rows.length} setPage={setPage} />
      </div>

      {formOpen && (
        <Modal title="New destination inspection" onClose={() => setFormOpen(false)} width={880}
          footer={<><button className="btn-cancel" onClick={() => setFormOpen(false)}>Cancel</button><button className="btn-submit" onClick={saveInspection}>Save inspection</button></>}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="form-group"><label className="form-label">Destination *</label>
              <select className="form-select" style={{ width: '100%' }} value={String(draft.destId || '')} onChange={e => setDraft(x => ({ ...x, destId: e.target.value }))}>
                <option value="">— Select —</option>{dests.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Inspection type *</label>
              <select className="form-select" style={{ width: '100%' }} value={String(draft.inspectionType || '')} onChange={e => changeType(e.target.value)}>
                {INSPECTION_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Inspector *</label>
              <select className="form-select" style={{ width: '100%' }} value={String(draft.inspector || '')} onChange={e => setDraft(x => ({ ...x, inspector: e.target.value }))}>
                <option value="">— Select —</option>{ctx.employeeOptions.map(e => <option key={e.value} value={e.value}>{e.label}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Inspection date *</label>
              <input type="date" className="form-input" style={{ width: '100%' }} value={String(draft.inspectionDate || '')} onChange={e => setDraft(x => ({ ...x, inspectionDate: e.target.value }))} />
            </div>
            <div className="form-group"><label className="form-label">Zone</label>
              <select className="form-select" style={{ width: '100%' }} value={String(draft.zoneId || '')} onChange={e => setDraft(x => ({ ...x, zoneId: e.target.value }))}>
                <option value="">— Select —</option>{d.zones.rows.filter(z => z.destId === draft.destId).map(z => <option key={z.id} value={z.id}>{z.name}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Next inspection date</label>
              <input type="date" className="form-input" style={{ width: '100%' }} value={String(draft.nextInspectionDate || '')} onChange={e => setDraft(x => ({ ...x, nextInspectionDate: e.target.value }))} />
            </div>
            <div className="form-group" style={{ gridColumn: '1 / -1' }}><label className="form-label">Observations</label>
              <textarea className="form-input" style={{ width: '100%', minHeight: 50 }} value={String(draft.observations || '')} onChange={e => setDraft(x => ({ ...x, observations: e.target.value }))} />
            </div>
            <div className="form-group" style={{ gridColumn: '1 / -1' }}><label className="form-label">Photograph / evidence references</label>
              <input className="form-input" style={{ width: '100%' }} value={String(draft.photographs || '')} onChange={e => setDraft(x => ({ ...x, photographs: e.target.value }))} />
            </div>
          </div>

          <Panel title={`Checklist (${items.length} items)`} action={<button className="btn-sm" onClick={() => setItems(prev => [...prev, { item: '', result: 'Pass', severity: 'Low', observation: '' }])}>+ Add item</button>}>
            {items.map((it, idx) => (
              <div key={idx} style={{ display: 'grid', gridTemplateColumns: '2fr 110px 100px 2fr 28px', gap: 6, marginBottom: 6, alignItems: 'center' }}>
                <input className="form-input" placeholder="Checklist item" value={it.item} onChange={e => setItems(prev => prev.map((x, i) => i === idx ? { ...x, item: e.target.value } : x))} />
                <select className="form-select" value={it.result} onChange={e => setItems(prev => prev.map((x, i) => i === idx ? { ...x, result: e.target.value } : x))}>
                  {INSPECTION_ITEM_RESULTS.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
                <select className="form-select" value={it.severity} onChange={e => setItems(prev => prev.map((x, i) => i === idx ? { ...x, severity: e.target.value } : x))}>
                  {SEVERITIES.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
                <input className="form-input" placeholder="Observation" value={it.observation} onChange={e => setItems(prev => prev.map((x, i) => i === idx ? { ...x, observation: e.target.value } : x))} />
                <button className="btn-sm" onClick={() => setItems(prev => prev.filter((_, i) => i !== idx))}>✕</button>
              </div>
            ))}
            {!items.length && <div style={{ fontSize: 10.5, color: 'var(--text-sub)' }}>No checklist items. Select an inspection type or add items manually.</div>}
            <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 6 }}>
              Failed safety-critical items automatically raise a safety warning and a corrective maintenance request. Condition scale: Excellent / Good / Fair / Poor / Critical.
            </div>
          </Panel>
        </Modal>
      )}

      {detail && (
        <Modal title={`${detail.inspectionNo} · ${detail.destName}`} onClose={() => setDetail(null)} width={780}
          footer={<><button className="btn-cancel" onClick={() => setDetail(null)}>Close</button>{detail.status !== 'Signed Off' && <button className="btn-submit" onClick={() => { setSignoff(detail); setDetail(null); }}>Review & sign off</button>}</>}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            <EvBadge s={detail.result} /><EvBadge s={detail.severity} /><EvBadge s={detail.status} />
            <span style={{ fontSize: 10.5 }}>{detail.inspectionType} · {detail.inspectionDate} · {detail.inspector}</span>
          </div>
          <Panel title="Checklist findings">
            <table style={{ width: '100%' }}><thead><tr>{['Item', 'Result', 'Severity', 'Observation'].map(h => <th key={h} style={{ textAlign: 'left', fontSize: 10, padding: 4 }}>{h}</th>)}</tr></thead>
              <tbody>{parseChecklist(detail.checklist).map((it, idx) => <tr key={idx}><td style={{ fontSize: 11, padding: 4 }}>{it.item}</td><td style={{ padding: 4 }}><EvBadge s={it.result} /></td><td style={{ padding: 4 }}><EvBadge s={it.severity} /></td><td style={{ fontSize: 11, padding: 4 }}>{it.observation || '—'}</td></tr>)}</tbody></table>
          </Panel>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 8 }}>
            {[['Observations', detail.observations], ['Corrective actions', detail.correctiveActions], ['Photographs', detail.photographs], ['Linked maintenance request', detail.linkedRequestId], ['Reviewer', detail.reviewer], ['Sign-off', detail.signoff], ['Next inspection', detail.nextInspectionDate]].map(([k, v]) => (
              <div key={k}><div style={{ fontSize: 9.5, color: 'var(--text-sub)', textTransform: 'uppercase' }}>{k}</div><div style={{ fontSize: 11 }}>{v || '—'}</div></div>
            ))}
          </div>
        </Modal>
      )}

      {signoff && <RecordForm title={`Sign off ${signoff.inspectionNo}`} fields={signoffFields}
        initial={{ reviewer: ctx.currentUser?.name || '', signoff: today() }} onSubmit={saveSignoff} onClose={() => setSignoff(null)} submitLabel="Sign off inspection" />}
    </div>
  );
}
