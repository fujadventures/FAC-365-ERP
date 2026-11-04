/*
 * Safety & incidents — incident register with corrective actions and closure
 * evidence, plus event safety checklists whose items are checked off (and
 * stamped with who/when). Persisted to `event_incidents` / `event_safety_checklists`.
 */
'use client';
import React, { useMemo, useState } from 'react';
import {
  useEvents, EvBadge, RecordForm, Toolbar, Kpi, EmptyRow, Panel,
  thStyle, tdStyle, nextRef, uid, today, nowStr,
  INCIDENT_SEVERITIES,
} from './shared';
import type { EventIncident, SafetyChecklist } from './shared';

type Tab = 'incidents' | 'checklists';

const INCIDENT_TYPES = ['Injury', 'Near Miss', 'Property Damage', 'Crowd Issue', 'Security', 'Fire', 'Electrical', 'Medical', 'Weather', 'Other'];
const INCIDENT_STATUSES = ['Open', 'Investigating', 'Resolved', 'Closed'];

const CHECKLIST_TEMPLATES: Record<string, string[]> = {
  'Fire Safety': ['Fire extinguishers in place and in date', 'Exits clearly signed and unobstructed', 'Emergency lighting tested', 'Assembly point briefed to staff', 'Fire marshal appointed'],
  'Crowd Management': ['Capacity limits enforced', 'Queue management barriers in place', 'Crowd density monitored', 'Emergency evacuation route briefed', 'Steward ratios confirmed'],
  'Medical': ['First-aid post staffed', 'Defibrillator available', 'Ambulance access route clear', 'Medical emergency contact published'],
  'Electrical': ['Temporary power certified', 'Cable management / matting in place', 'Distribution boards secured', 'Generator fuelled and tested'],
  'Structural': ['Stage / rigging certified', 'Wind loading checked', 'Temporary structures inspected', 'Barriers secured'],
  'Food Safety': ['Caterer licence on file', 'Cold chain verified', 'Allergen signage displayed', 'Food waste plan in place'],
  'Security': ['Access control points staffed', 'Bag check procedure in place', 'CCTV operational', 'Incident reporting channel briefed'],
  'Accessibility': ['Step-free access verified', 'Accessible toilets available', 'Assistance point staffed', 'Hearing loop tested'],
  'Weather': ['Weather forecast reviewed', 'Contingency plan for severe weather', 'Loose equipment secured', 'Shelter capacity checked'],
  'General': ['Site induction completed', 'Insurance certificates on file', 'Emergency contacts distributed', 'Risk assessment shared with team'],
};
const CHECKLIST_CATEGORIES = Object.keys(CHECKLIST_TEMPLATES);

export default function SafetyView() {
  const ctx = useEvents();
  const incidents = ctx.datasets.incidents;
  const checklists = ctx.datasets.safety;

  const [tab, setTab] = useState<Tab>('incidents');
  const [eventFilter, setEventFilter] = useState('');
  const [search, setSearch] = useState('');
  const [editingIncident, setEditingIncident] = useState<Record<string, unknown> | null>(null);
  const [editingChecklist, setEditingChecklist] = useState<Record<string, unknown> | null>(null);
  const [detailChecklist, setDetailChecklist] = useState<SafetyChecklist | null>(null);

  const eventTitle = (id: string) => ctx.eventOptions.find(e => e.id === id)?.title || id;

  const rows = useMemo(() => incidents.rows
    .filter(i => !eventFilter || i.eventId === eventFilter)
    .filter(i => {
      if (!search) return true;
      const q = search.toLowerCase();
      return [i.incidentNo, i.description, i.type, i.reportedBy].some(x => String(x || '').toLowerCase().includes(q));
    })
    .sort((a, b) => String(b.reportedDate || '').localeCompare(String(a.reportedDate || ''))),
  [incidents.rows, eventFilter, search]);

  const checklistRows = useMemo(() => checklists.rows
    .filter(c => !eventFilter || c.eventId === eventFilter)
    .sort((a, b) => String(b.createdDate || '').localeCompare(String(a.createdDate || ''))),
  [checklists.rows, eventFilter]);

  const open = incidents.rows.filter(i => ['Open', 'Investigating'].includes(i.status));
  const critical = incidents.rows.filter(i => i.severity === 'Critical' && i.status !== 'Closed');

  const saveIncident = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editingIncident || {};
    const eventId = String(data.eventId || base.eventId || '');
    const rec: EventIncident = {
      ...(base as unknown as EventIncident),
      ...(data as unknown as EventIncident),
      id: isNew ? uid() : String(data.id),
      incidentNo: String(base.incidentNo || nextRef(incidents.rows as unknown as Record<string, unknown>[], 'incidentNo', 'INC-')),
      eventId, eventTitle: eventTitle(eventId),
      severity: String(data.severity || base.severity || 'Medium'),
      status: String(data.status || base.status || 'Open'),
      reportedBy: String(data.reportedBy || base.reportedBy || ctx.currentUser?.name || ''),
      reportedDate: String(base.reportedDate || nowStr()),
      correctiveActions: String(data.correctiveActions || base.correctiveActions || ''),
      closureEvidence: String(base.closureEvidence || ''),
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
      updatedDate: nowStr(),
    };
    if (isNew) incidents.setRows(prev => [rec, ...prev]); else incidents.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    incidents.pushRow(rec);
    ctx.audit(isNew ? 'Incident reported' : 'Incident updated', 'event_incidents', rec.id, `${rec.incidentNo} · ${rec.type}`);
    if (isNew) {
      ctx.notify('Safety', `Incident reported (${rec.severity})`, `${rec.incidentNo}: ${rec.description}`, rec.id, 'event_incidents', rec.severity === 'Critical' || rec.severity === 'High' ? 'High' : 'Medium');
      // Open incidents also raise a risk register entry for traceability.
      const risk = {
        id: uid(), riskNo: nextRef(ctx.datasets.risks.rows as unknown as Record<string, unknown>[], 'riskNo', 'RSK-'),
        eventId, eventTitle: rec.eventTitle, category: 'Safety', description: `Incident follow-up: ${rec.type} — ${rec.description}`,
        likelihood: 'Possible', impact: rec.severity === 'Critical' ? 'Severe' : rec.severity === 'High' ? 'Major' : 'Moderate',
        riskScore: rec.severity === 'Critical' ? 15 : rec.severity === 'High' ? 12 : 9, severity: rec.severity === 'Critical' ? 'Critical' : rec.severity === 'High' ? 'High' : 'Medium',
        preventiveControls: rec.correctiveActions || '', mitigationActions: rec.correctiveActions || '', owner: rec.responsiblePerson || '',
        targetDate: '', status: 'Open', residualRisk: '', reviewHistory: [`${nowStr()} — auto-raised from ${rec.incidentNo}`],
        createdBy: ctx.currentUser?.name || '', createdDate: nowStr(), updatedDate: nowStr(),
      };
      ctx.datasets.risks.setRows(prev => [risk, ...prev]);
      ctx.datasets.risks.pushRow(risk);
    }
    ctx.toast(isNew ? 'Incident reported.' : 'Incident updated.');
    setEditingIncident(null);
  };

  const setIncidentStatus = (i: EventIncident, status: string) => {
    if (status === 'Closed' && !i.closureEvidence) {
      const evidence = window.prompt('Closure evidence is required. Describe the evidence on file:');
      if (!evidence) { ctx.toast('Incident not closed — closure evidence is required.'); return; }
      const patch = { status, closureEvidence: evidence, updatedDate: nowStr() };
      incidents.setRows(prev => prev.map(x => x.id === i.id ? { ...x, ...patch } : x));
      incidents.pushRow({ ...i, ...patch });
      ctx.audit('Incident closed', 'event_incidents', i.id, evidence);
      ctx.toast('Incident closed with evidence.');
      return;
    }
    const patch = { status, updatedDate: nowStr() };
    incidents.setRows(prev => prev.map(x => x.id === i.id ? { ...x, ...patch } : x));
    incidents.pushRow({ ...i, ...patch });
    ctx.audit(`Incident ${status.toLowerCase()}`, 'event_incidents', i.id, i.incidentNo);
    ctx.toast(`Incident marked ${status.toLowerCase()}.`);
  };

  const saveChecklist = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editingChecklist || {};
    const eventId = String(data.eventId || base.eventId || '');
    const category = String(data.category || 'General');
    const items = isNew
      ? (CHECKLIST_TEMPLATES[category] || CHECKLIST_TEMPLATES.General).map(label => ({ label, checked: false, checkedBy: '', checkedDate: '' }))
      : (Array.isArray(base.items) ? base.items : []);
    const rec: SafetyChecklist = {
      ...(base as unknown as SafetyChecklist),
      ...(data as unknown as SafetyChecklist),
      id: isNew ? uid() : String(data.id),
      eventId, eventTitle: eventTitle(eventId), category, items,
      status: String(data.status || base.status || 'In Progress'),
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
      updatedDate: nowStr(),
    };
    if (isNew) checklists.setRows(prev => [rec, ...prev]); else checklists.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    checklists.pushRow(rec);
    ctx.audit(isNew ? 'Safety checklist created' : 'Safety checklist updated', 'event_safety_checklists', rec.id, `${rec.category} · ${rec.eventTitle}`);
    ctx.toast(isNew ? 'Safety checklist created.' : 'Safety checklist updated.');
    setEditingChecklist(null);
  };

  const toggleItem = (c: SafetyChecklist, index: number) => {
    const items = (c.items || []).map((it, i) => i === index
      ? { ...it, checked: !it.checked, checkedBy: !it.checked ? (ctx.currentUser?.name || '') : '', checkedDate: !it.checked ? nowStr() : '' }
      : it);
    const allChecked = items.length > 0 && items.every(i => i.checked);
    const patch = { items, status: allChecked ? 'Completed' : (c.status === 'Completed' ? 'In Progress' : c.status), updatedDate: nowStr() };
    checklists.setRows(prev => prev.map(x => x.id === c.id ? { ...x, ...patch } : x));
    checklists.pushRow({ ...c, ...patch });
    if (allChecked && c.status !== 'Completed') {
      ctx.audit('Safety checklist completed', 'event_safety_checklists', c.id, c.category);
      ctx.notify('Safety', 'Safety checklist completed', `${c.category} checklist completed for ${c.eventTitle}.`, c.id, 'event_safety_checklists');
    }
  };

  const addChecklistItem = (c: SafetyChecklist) => {
    const label = window.prompt('New checklist item:');
    if (!label) return;
    const items = [...(c.items || []), { label, checked: false, checkedBy: '', checkedDate: '' }];
    const patch = { items, updatedDate: nowStr() };
    checklists.setRows(prev => prev.map(x => x.id === c.id ? { ...x, ...patch } : x));
    checklists.pushRow({ ...c, ...patch });
    ctx.audit('Safety checklist item added', 'event_safety_checklists', c.id, label);
  };

  const checklistProgress = (c: SafetyChecklist): number => {
    const items = c.items || [];
    return items.length ? Math.round((items.filter(i => i.checked).length / items.length) * 100) : 0;
  };

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Safety & Incidents</div>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Incident register, corrective actions and pre-event safety checklists.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }}
            onClick={() => ctx.exportCsv(tab === 'incidents' ? 'event-incidents' : 'event-safety-checklists',
              (tab === 'incidents' ? rows : checklistRows) as unknown as Record<string, unknown>[], (r: Record<string, unknown>): Record<string, string | number> => {
                if (tab === 'incidents') { const i = r as unknown as EventIncident; return { Ref: i.incidentNo, Event: i.eventTitle, Type: i.type, Severity: i.severity, Description: i.description, ReportedBy: i.reportedBy, Date: i.reportedDate, Status: i.status, Corrective: i.correctiveActions }; }
                const c = r as unknown as SafetyChecklist;
                return { Event: c.eventTitle, Category: c.category, Status: c.status, Items: c.items.length, Checked: c.items.filter(i => i.checked).length };
              })}>Export CSV</button>
          <button className="btn-primary" style={{ fontSize: 12, padding: '8px 16px' }}
            onClick={() => tab === 'incidents'
              ? setEditingIncident({ eventId: eventFilter || ctx.eventOptions[0]?.id || '', severity: 'Medium', status: 'Open', type: 'Injury', reportedBy: ctx.currentUser?.name || '' })
              : setEditingChecklist({ eventId: eventFilter || ctx.eventOptions[0]?.id || '', category: 'General', status: 'In Progress' })}>
            {tab === 'incidents' ? '+ Report Incident' : '+ New Checklist'}
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
        {([['incidents', 'Incident register'], ['checklists', 'Safety checklists']] as [Tab, string][]).map(([id, label]) => (
          <button key={id} className={`tab-btn ${tab === id ? 'active' : ''}`} style={{ padding: '6px 14px', fontSize: 12 }} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      <div className="stat-grid-4" style={{ marginBottom: 12 }}>
        <Kpi label="Incidents" value={incidents.rows.length} />
        <Kpi label="Open / investigating" value={open.length} warn={open.length > 0} />
        <Kpi label="Critical" value={critical.length} warn={critical.length > 0} />
        <Kpi label="Resolved / closed" value={incidents.rows.filter(i => ['Resolved', 'Closed'].includes(i.status)).length} />
        <Kpi label="Checklists" value={checklists.rows.length} />
        <Kpi label="Completed checklists" value={checklists.rows.filter(c => c.status === 'Completed').length} />
      </div>

      <Toolbar>
        <select className="form-select" style={{ maxWidth: 280 }} value={eventFilter} onChange={e => setEventFilter(e.target.value)}>
          <option value="">All events</option>
          {ctx.eventOptions.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
        </select>
        {tab === 'incidents' && <input className="form-input" style={{ maxWidth: 220 }} placeholder="Search incidents…" value={search} onChange={e => setSearch(e.target.value)} />}
        <span style={{ fontSize: 11, color: 'var(--text-sub)', marginLeft: 'auto' }}>{tab === 'incidents' ? `${rows.length} incident(s)` : `${checklistRows.length} checklist(s)`}</span>
      </Toolbar>

      {tab === 'incidents' && (
        <div className="table-wrap">
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={thStyle}>Ref</th><th style={thStyle}>Incident</th><th style={thStyle}>Event</th>
                <th style={thStyle}>Severity</th><th style={thStyle}>Reported</th><th style={thStyle}>Corrective actions</th>
                <th style={thStyle}>Status</th><th style={thStyle}>Actions</th>
              </tr></thead>
              <tbody>
                {rows.length === 0 && <EmptyRow colSpan={8} msg="No incidents recorded." />}
                {rows.map(i => (
                  <tr key={i.id}>
                    <td style={tdStyle}><strong>{i.incidentNo}</strong></td>
                    <td style={tdStyle}><div style={{ fontWeight: 600 }}>{i.type}</div><div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{i.description}</div></td>
                    <td style={tdStyle}>{i.eventTitle || eventTitle(i.eventId)}</td>
                    <td style={tdStyle}><EvBadge s={i.severity} color={`badge-${i.severity === 'Critical' || i.severity === 'High' ? 'red' : i.severity === 'Medium' ? 'gold' : 'green'}`} /></td>
                    <td style={tdStyle}>{i.reportedBy || '—'}<div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{i.reportedDate}</div></td>
                    <td style={tdStyle}>{i.correctiveActions || '—'}{i.responsiblePerson ? <div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{i.responsiblePerson}</div> : null}</td>
                    <td style={tdStyle}><EvBadge s={i.status} /></td>
                    <td style={tdStyle}>
                      <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                        {i.status === 'Open' && <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 10 }} onClick={() => setIncidentStatus(i, 'Investigating')}>Investigate</button>}
                        {i.status !== 'Resolved' && i.status !== 'Closed' && <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)', fontSize: 10 }} onClick={() => setIncidentStatus(i, 'Resolved')}>Resolve</button>}
                        {i.status !== 'Closed' && <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 10 }} onClick={() => setIncidentStatus(i, 'Closed')}>Close</button>}
                        <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 10 }} onClick={() => setEditingIncident(i as unknown as Record<string, unknown>)}>Edit</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'checklists' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: 10 }}>
          {checklistRows.length === 0 && <div className="empty-state" style={{ fontSize: 12 }}>No safety checklists yet — create one from a category template.</div>}
          {checklistRows.map(c => {
            const pct = checklistProgress(c);
            return (
              <div key={c.id} className="card" style={{ padding: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                  <div>
                    <strong style={{ fontSize: 12 }}>{c.category}</strong>
                    <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{c.eventTitle || eventTitle(c.eventId)}</div>
                  </div>
                  <EvBadge s={c.status} />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '8px 0' }}>
                  <div style={{ flex: 1, height: 6, background: 'var(--input-bg)', borderRadius: 3, overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: pct === 100 ? '#1F6E43' : '#005172' }} />
                  </div>
                  <span style={{ fontSize: 10 }}>{pct}%</span>
                </div>
                <div style={{ fontSize: 10.5, color: 'var(--text-sub)' }}>
                  {(c.items || []).filter(i => i.checked).length} of {(c.items || []).length} items checked
                </div>
                <div style={{ display: 'flex', gap: 4, marginTop: 8 }}>
                  <button className="btn-sm" style={{ background: 'var(--ocean-lt)', color: 'var(--ocean-blue)', fontSize: 10 }} onClick={() => setDetailChecklist(c)}>Open checklist</button>
                  <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 10 }} onClick={() => setEditingChecklist(c as unknown as Record<string, unknown>)}>Edit</button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {detailChecklist && (
        <div className="modal-overlay" onClick={() => setDetailChecklist(null)}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 640, width: '94vw' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <strong>{detailChecklist.category} — {detailChecklist.eventTitle}</strong>
              <button className="btn-sm" onClick={() => setDetailChecklist(null)}>✕</button>
            </div>
            <div style={{ fontSize: 10.5, color: 'var(--text-sub)', marginBottom: 8 }}>
              Each tick is stamped with the user and timestamp; completing every item notifies the events team.
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {(detailChecklist.items || []).map((it, i) => (
                <label key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 11, padding: '5px 6px', borderRadius: 5, background: it.checked ? 'var(--good-bg)' : 'var(--card-2)' }}>
                  <input type="checkbox" checked={it.checked} onChange={() => {
                    toggleItem(detailChecklist, i);
                    setDetailChecklist(c => c ? { ...c, items: (c.items || []).map((x, j) => j === i ? { ...x, checked: !x.checked, checkedBy: !x.checked ? (ctx.currentUser?.name || '') : '', checkedDate: !x.checked ? nowStr() : '' } : x) } : c);
                  }} />
                  <span style={{ flex: 1 }}>{it.label}{it.checked && <div style={{ fontSize: 9, color: 'var(--text-sub)' }}>{it.checkedBy} · {it.checkedDate}</div>}</span>
                </label>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 12 }}>
              <button className="btn-sm" style={{ background: 'var(--input-bg)' }} onClick={() => { addChecklistItem(detailChecklist); setDetailChecklist(null); }}>+ Add item</button>
              <button className="btn-cancel" onClick={() => setDetailChecklist(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {editingIncident && (
        <RecordForm title={editingIncident.id ? 'Edit incident' : 'Report incident'} fields={[
          { key: 'eventId', label: 'Event', type: 'select', required: true, span: 2, optionPairs: ctx.eventOptions.map(e => ({ value: e.id, label: e.title })) },
          { key: 'type', label: 'Incident type', type: 'select', options: INCIDENT_TYPES },
          { key: 'severity', label: 'Severity', type: 'select', options: INCIDENT_SEVERITIES },
          { key: 'description', label: 'Description', type: 'textarea', required: true },
          { key: 'reportedBy', label: 'Reported by', type: 'text' },
          { key: 'responsiblePerson', label: 'Responsible person', type: 'text' },
          { key: 'correctiveActions', label: 'Corrective actions', type: 'textarea' },
          { key: 'status', label: 'Status', type: 'select', options: INCIDENT_STATUSES },
        ]} initial={editingIncident} onSubmit={saveIncident} onClose={() => setEditingIncident(null)} submitLabel={editingIncident.id ? 'Save incident' : 'Report incident'} width={680} />
      )}

      {editingChecklist && (
        <RecordForm title={editingChecklist.id ? 'Edit checklist' : 'New safety checklist'} fields={[
          { key: 'eventId', label: 'Event', type: 'select', required: true, span: 2, optionPairs: ctx.eventOptions.map(e => ({ value: e.id, label: e.title })) },
          { key: 'category', label: 'Checklist category', type: 'select', options: CHECKLIST_CATEGORIES, required: true, span: 2 },
          { key: 'status', label: 'Status', type: 'select', options: ['In Progress', 'Completed', 'Cancelled'] },
        ]} initial={editingChecklist} onSubmit={saveChecklist} onClose={() => setEditingChecklist(null)} submitLabel={editingChecklist.id ? 'Save checklist' : 'Create checklist'} width={620} />
      )}
    </div>
  );
}
