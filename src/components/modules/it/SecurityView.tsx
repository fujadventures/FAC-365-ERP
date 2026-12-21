/*
 * IT security workspace. Restricted data controls:
 *  - Incidents are fetched via /api/it?action=security, which enforces the
 *    authorised-role list SERVER-SIDE; unauthorised users receive 403 and see
 *    a restricted notice (no data leak).
 *  - Vulnerability/access/backup/certificate/policy registers are IT-dept data
 *    via /api/data; write actions require IT admin role.
 */
'use client';
import Icon from '@/components/proto-v2/icons';
import React, { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '@/lib/api-client';
import {
  useIt, ITBadge as B, usePaged, IT_SECURITY_TYPES, IT_SECURITY_SEVERITIES,
  IT_SECURITY_STATUSES, IT_VULN_STATUSES, IT_PROVISIONING_STATUSES,
  thStyle, tdStyle, uid, today, nowStr, nextRef, decodeRows, daysUntil,
} from './shared';
import type {
  ITSecurityIncident, ITVulnerability, ITAccessRequest, ITAccessReview,
  ITBackupRecord, ITCertificate, ITSecurityPolicy, Dataset,
} from './shared';

export default function SecurityView(): React.ReactElement {
  const it = useIt();
  const [tab, setTab] = useState<'incidents' | 'vulns' | 'access' | 'backups' | 'certs' | 'policies'>('incidents');
  return (
    <div>
      <div style={{ display: 'flex', gap: 4, marginBottom: 12, flexWrap: 'wrap' }}>
        {([['incidents', 'Incidents'], ['vulns', 'Vulnerabilities'], ['access', 'Access Management'], ['backups', 'Backup & Recovery'], ['certs', 'Certificates'], ['policies', 'Policies & Compliance']] as const).map(([id, label]) => (
          <button key={id} className={`btn-sm ${tab === id ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {tab === 'incidents' && <IncidentsSection />}
      {tab === 'vulns' && <VulnsSection />}
      {tab === 'access' && <AccessSection />}
      {tab === 'backups' && <BackupsSection />}
      {tab === 'certs' && <CertsSection />}
      {tab === 'policies' && <PoliciesSection />}
    </div>
  );
}

/* ═══════════════ Security incidents (server-gated) ═══════════════ */
function IncidentsSection(): React.ReactElement {
  const it = useIt();
  const [rows, setRows] = useState<ITSecurityIncident[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'forbidden'>('loading');
  const [showForm, setShowForm] = useState(false);
  const [selId, setSelId] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState('');
  const pg = usePaged(12);

  const load = useCallback(() => {
    setState('loading');
    apiFetch('/api/it?action=security')
      .then(r => {
        if (r.status === 403) { setState('forbidden'); return null; }
        return r.ok ? r.json() : [];
      })
      .then((d: unknown) => {
        if (Array.isArray(d)) {
          setRows(decodeRows<ITSecurityIncident>(d as Record<string, unknown>[]));
          setState('ready');
        }
      })
      .catch(() => setRows([]));
  }, []);

  useEffect(() => { load(); }, [load]);

  const ds: Dataset<ITSecurityIncident> = {
    rows,
    setRows,
    pushRow: (row) => {
      apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table: 'it_security_incidents', data: row }) }).catch(() => { /* ignore */ });
    },
    mutateField: (id, patch) => setRows(prev => {
      const next = prev.map(r => r.id === id ? { ...r, ...patch, updatedDate: nowStr() } : r);
      const updated = next.find(r => r.id === id);
      if (updated) {
        apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table: 'it_security_incidents', data: { ...updated, timeline: JSON.stringify(updated.timeline || []), relatedTickets: JSON.stringify(updated.relatedTickets || []) } }) }).catch(() => { /* ignore */ });
      }
      return next;
    }),
  };

  if (state === 'forbidden') {
    return (
      <div className="card" style={{ padding: 20, textAlign: 'center' }}>
        <div style={{ marginBottom: 6 }}><Icon name="lock" size={20} /></div>
        <strong style={{ fontSize: 14 }}>Security incidents are restricted</strong>
        <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 6, maxWidth: 440, margin: '6px auto 0' }}>
          Your role ({it.currentUser?.role || 'unknown'}) is not authorised to view security incident data.
          The server refused this request. Authorised roles: Super Admin, Manager and IT/Security department personnel.
        </div>
      </div>
    );
  }

  const sel = rows.find(r => r.id === selId) || null;
  const filtered = rows.filter(r => !filterStatus || r.status === filterStatus);

  const create = (f: Record<string, string>) => {
    const incidentNo = nextRef(rows as unknown as Record<string, unknown>[], 'incidentNo', 'SEC-');
    const row: ITSecurityIncident = {
      id: `ITSEC-${uid()}`, incidentNo, type: f.type, severity: f.severity, source: f.source,
      reportedBy: it.currentUser?.name || '', owner: f.owner, affectedSystems: f.affectedSystems,
      detectionTime: nowStr(), status: 'Reported', businessImpact: f.businessImpact,
      evidence: f.evidence, containment: '', recovery: '', rootCause: '', closureSummary: '',
      timeline: [{ date: nowStr(), text: 'Incident reported', by: it.currentUser?.name || '' }],
      restricted: 1, relatedTickets: [], createdBy: it.currentUser?.username || '',
      createdDate: today(), updatedDate: nowStr(),
    };
    ds.setRows(prev => [row, ...prev]);
    ds.pushRow(row);
    it.audit('security incident reported', 'it_security_incidents', incidentNo, `${f.type} · ${f.severity}`);
    it.notify('Security Incidents', 'Security incident reported', `${row.incidentNo} — ${f.type} (${f.severity})`, row.incidentNo, 'security');
    setShowForm(false);
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', gap: 6 }}>
          <select className="form-select" style={{ width: 'auto', fontSize: 12, padding: '4px 8px' }} value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
            <option value="">All Statuses</option>{IT_SECURITY_STATUSES.map(s => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn-sm" onClick={() => { load(); it.toast('Incident list reloaded from the security store.'); }}>Refresh</button>
          {it.isItAdmin && <button className="btn-primary" onClick={() => setShowForm(true)}>+ Report Incident</button>}
        </div>
      </div>

      {sel && (
        <IncidentDetail
          incident={sel}
          onClose={() => setSelId(null)}
          onUpdate={(patch, timelineEntry) => {
            ds.mutateField(sel.id, { ...patch, ...(timelineEntry ? { timeline: [...(sel.timeline || []), timelineEntry] } : {}) });
            it.audit('security incident updated', 'it_security_incidents', sel.incidentNo, Object.keys(patch).join(','));
            if (patch.status) it.notify('Security Incidents', `Incident ${patch.status}`, sel.incidentNo, sel.incidentNo, 'security');
          }}
        />
      )}

      <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
          <th style={thStyle}>Incident</th><th style={thStyle}>Type</th><th style={{ ...thStyle, textAlign: 'center' }}>Severity</th>
          <th style={thStyle}>Owner</th><th style={{ ...thStyle, textAlign: 'center' }}>Detected</th>
          <th style={{ ...thStyle, textAlign: 'center' }}>Status</th>
        </tr></thead>
        <tbody>{filtered.slice(pg.skip, pg.skip + pg.size).map(r => (
          <tr key={r.id} style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer' }} onClick={() => setSelId(r.id)}>
            <td style={{ ...tdStyle, fontWeight: 600 }}><span className="badge" style={{ background: 'var(--fac-danger)', color: '#fff', fontSize: 12, marginRight: 6 }}>{r.incidentNo}</span>{r.type}</td>
            <td style={tdStyle}>{r.affectedSystems || '—'}</td>
            <td style={{ ...tdStyle, textAlign: 'center' }}><span style={{ color: r.severity === 'Critical' ? '#A32A22' : r.severity === 'High' ? '#C46A34' : '#405866', fontWeight: 700 }}>{r.severity}</span></td>
            <td style={tdStyle}>{r.owner || 'Unassigned'}</td>
            <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12 }}>{r.detectionTime}</td>
            <td style={{ ...tdStyle, textAlign: 'center' }}><B s={r.status} /></td>
          </tr>
        ))}</tbody>
      </table></div>
      {filtered.length === 0 && (
        <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-sub)', fontSize: 12 }}>
          {state === 'loading' ? 'Loading incidents…' : 'No security incidents recorded. This register holds only reported incidents — no simulated alerts are shown.'}
        </div>
      )}

      {showForm && <IncidentForm onClose={() => setShowForm(false)} onSubmit={create} />}
    </div>
  );
}

const filters_ok = (_r: ITSecurityIncident) => true;

function IncidentDetail({ incident, onClose, onUpdate }: {
  incident: ITSecurityIncident;
  onClose: () => void;
  onUpdate: (patch: Partial<ITSecurityIncident>, timelineEntry?: { date: string; text: string; by: string }) => void;
}) {
  const it = useIt();
  const [note, setNote] = useState('');
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 620, padding: 16, maxHeight: '86vh', overflow: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
          <strong style={{ fontSize: 14 }}><span className="badge" style={{ background: 'var(--fac-danger)', color: '#fff', fontSize: 12, marginRight: 6 }}>{incident.incidentNo}</span>{incident.type} — {incident.severity}</strong>
          <button aria-label="Close" style={{ background: 'none', border: 'none', cursor: 'pointer' }} onClick={onClose}><Icon name="x" size={16} /></button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 14px', fontSize: 12, marginBottom: 10 }}>
          <span style={{ color: 'var(--text-sub)' }}>Affected systems:</span><span>{incident.affectedSystems || '—'}</span>
          <span style={{ color: 'var(--text-sub)' }}>Detection source:</span><span>{incident.source || '—'}</span>
          <span style={{ color: 'var(--text-sub)' }}>Reported by:</span><span>{incident.reportedBy} · {incident.detectionTime}</span>
          <span style={{ color: 'var(--text-sub)' }}>Owner:</span><span>{incident.owner || 'Unassigned'}</span>
          <span style={{ color: 'var(--text-sub)' }}>Business impact:</span><span>{incident.businessImpact || '—'}</span>
          <span style={{ color: 'var(--text-sub)' }}>Evidence refs:</span><span>{incident.evidence || '—'}</span>
        </div>

        {it.isItAdmin && (
          <>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', margin: '10px 0' }}>
              {IT_SECURITY_STATUSES.map(s => (
                <button key={s} className={`btn-sm ${incident.status === s ? 'btn-primary' : 'btn-ghost'}`} style={{ fontSize: 12 }}
                  onClick={() => onUpdate({ status: s }, { date: nowStr(), text: `Status → ${s}`, by: it.currentUser?.name || '' })}>{s}</button>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 14px', fontSize: 12 }}>
              <span style={{ color: 'var(--text-sub)' }}>Containment actions:</span>
              <textarea className="form-input" rows={2} defaultValue={incident.containment} onBlur={e => onUpdate({ containment: e.target.value })} />
              <span style={{ color: 'var(--text-sub)' }}>Recovery actions:</span>
              <textarea className="form-input" rows={2} defaultValue={incident.recovery} onBlur={e => onUpdate({ recovery: e.target.value })} />
              <span style={{ color: 'var(--text-sub)' }}>Root cause:</span>
              <textarea className="form-input" rows={2} defaultValue={incident.rootCause} onBlur={e => onUpdate({ rootCause: e.target.value })} />
              <span style={{ color: 'var(--text-sub)' }}>Closure summary:</span>
              <textarea className="form-input" rows={2} defaultValue={incident.closureSummary} onBlur={e => onUpdate({ closureSummary: e.target.value })} />
            </div>
            <div style={{ marginTop: 8 }}>
              <strong style={{ fontSize: 12 }}>Restricted timeline</strong>
              <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 4 }}>
                {(incident.timeline || []).map((t, i) => (
                  <div key={i} style={{ fontSize: 12, padding: '4px 8px', background: 'var(--input-bg)', borderRadius: 6 }}>
                    <strong>{t.by}</strong> · {t.text} <span style={{ color: 'var(--text-sub)' }}>— {t.date}</span>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <input className="form-input" style={{ flex: 1, fontSize: 12 }} placeholder="Add restricted timeline entry…" value={note} onChange={e => setNote(e.target.value)} />
                <button className="btn-sm" onClick={() => {
                  if (!note.trim()) return;
                  onUpdate({}, { date: nowStr(), text: note, by: it.currentUser?.name || '' });
                  setNote('');
                }}>Add</button>
              </div>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 8 }}>
              Timeline entries and details are restricted. The system never auto-disables accounts or changes firewalls — response actions require configured integrations and explicit approvals.
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function IncidentForm({ onClose, onSubmit }: { onClose: () => void; onSubmit: (f: Record<string, string>) => void }) {
  const [f, setF] = useState({ type: IT_SECURITY_TYPES[0], severity: 'Medium', source: '', owner: '', affectedSystems: '', businessImpact: '', evidence: '' });
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 500 }} onClick={e => e.stopPropagation()}>
        <div className="form-head" style={{ background: 'var(--fac-danger)' }}><div className="form-title">Report Security Incident</div><button aria-label="Close" className="form-close" onClick={onClose}><Icon name="x" size={16} /></button></div>
        <div className="form-body">
          <div className="form-row">
            <div className="form-group"><label className="form-label">Incident type</label>
              <select className="form-select" value={f.type} onChange={e => setF({ ...f, type: e.target.value })}>{IT_SECURITY_TYPES.map(t => <option key={t}>{t}</option>)}</select></div>
            <div className="form-group"><label className="form-label">Severity</label>
              <select className="form-select" value={f.severity} onChange={e => setF({ ...f, severity: e.target.value })}>{IT_SECURITY_SEVERITIES.map(s => <option key={s}>{s}</option>)}</select></div>
          </div>
          <div className="form-group"><label className="form-label">Detection source</label>
            <input className="form-input" value={f.source} onChange={e => setF({ ...f, source: e.target.value })} placeholder="User report / AV alert / audit…" /></div>
          <div className="form-group"><label className="form-label">Affected systems</label>
            <input className="form-input" value={f.affectedSystems} onChange={e => setF({ ...f, affectedSystems: e.target.value })} /></div>
          <div className="form-group"><label className="form-label">Security owner</label>
            <input className="form-input" value={f.owner} onChange={e => setF({ ...f, owner: e.target.value })} /></div>
          <div className="form-group"><label className="form-label">Business impact</label>
            <textarea className="form-input" rows={2} value={f.businessImpact} onChange={e => setF({ ...f, businessImpact: e.target.value })} /></div>
          <div className="form-group"><label className="form-label">Evidence references</label>
            <input className="form-input" value={f.evidence} onChange={e => setF({ ...f, evidence: e.target.value })} placeholder="File/log references (handled under evidence rules)" /></div>
          <div className="form-actions">
            <button className="btn-cancel" onClick={onClose}>Cancel</button>
            <button className="btn-submit" onClick={() => onSubmit(f)}>Report</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════ Vulnerabilities ═══════════════ */
function VulnsSection(): React.ReactElement {
  const it = useIt();
  const ds = it.datasets.vulns;
  const rows = ds.rows as ITVulnerability[];
  const [showForm, setShowForm] = useState(false);
  const [f, setF] = useState({ assetRef: '', severity: 'Medium', source: '', owner: '', dueDate: '', mitigation: '' });
  const overdue = rows.filter(v => v.status === 'Open' && v.dueDate && (daysUntil(v.dueDate) || 0) < 0);

  const create = () => {
    const vulnNo = nextRef(rows as unknown as Record<string, unknown>[], 'vulnNo', 'VUL-');
    const row: ITVulnerability = {
      id: `ITVUL-${uid()}`, vulnNo, assetRef: f.assetRef, severity: f.severity, source: f.source,
      discoveredDate: today(), owner: f.owner, dueDate: f.dueDate, mitigation: f.mitigation,
      status: 'Open', evidence: '', createdDate: today(), updatedDate: nowStr(),
    };
    ds.setRows(p => [row, ...p]); ds.pushRow(row);
    it.audit('vulnerability recorded', 'it_vulnerabilities', vulnNo, `${f.assetRef} ${f.severity}`);
    setShowForm(false);
  };

  return (
    <div>
      <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 10 }}>
        {overdue.length > 0 && <span style={{ color: 'var(--fac-danger)' }}>{overdue.length} overdue remediation(s). </span>}
        Counts come from recorded assessments and validated data imports only — a "0" means nothing recorded, not that systems were scanned.
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}>
        {it.isItAdmin && <button className="btn-primary" onClick={() => setShowForm(true)}>+ Record Vulnerability</button>}
      </div>
      <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
          <th style={thStyle}>ID</th><th style={thStyle}>Asset / Application</th><th style={{ ...thStyle, textAlign: 'center' }}>Severity</th>
          <th style={thStyle}>Source</th><th style={thStyle}>Owner</th><th style={{ ...thStyle, textAlign: 'center' }}>Due</th>
          <th style={{ ...thStyle, textAlign: 'center' }}>Status</th>
        </tr></thead>
        <tbody>{rows.map(v => {
          const od = v.status === 'Open' && v.dueDate && (daysUntil(v.dueDate) || 0) < 0;
          return (
            <tr key={v.id} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ ...tdStyle, fontWeight: 600 }}>{v.vulnNo}</td>
              <td style={tdStyle}>{v.assetRef || '—'}{v.mitigation ? <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{v.mitigation}</div> : null}</td>
              <td style={{ ...tdStyle, textAlign: 'center' }}><span style={{ color: v.severity === 'Critical' ? '#A32A22' : v.severity === 'High' ? '#C46A34' : '#405866', fontWeight: 700 }}>{v.severity}</span></td>
              <td style={tdStyle}>{v.source || '—'}</td>
              <td style={tdStyle}>{v.owner || '—'}</td>
              <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12, color: od ? '#A32A22' : undefined }}>{v.dueDate || '—'}{od ? ' · overdue' : ''}</td>
              <td style={{ ...tdStyle, textAlign: 'center' }}>
                {it.isItAdmin ? (
                  <select className="form-select" style={{ fontSize: 12, padding: '1px 4px', width: 100 }} value={v.status}
                    onChange={e => { ds.mutateField(v.id, { status: e.target.value }); it.audit('vulnerability status', 'it_vulnerabilities', v.vulnNo, e.target.value); }}>
                    {IT_VULN_STATUSES.map(s => <option key={s}>{s}</option>)}
                  </select>
                ) : <B s={v.status} />}
              </td>
            </tr>
          );
        })}</tbody>
      </table></div>
      {rows.length === 0 && <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-sub)', fontSize: 12 }}>No vulnerabilities recorded. Connect an authorised vulnerability scanner (Settings → Integrations) or record validated findings.</div>}

      {showForm && (
        <div className="modal-overlay" onClick={() => setShowForm(false)}>
          <div className="form-window" style={{ width: 460 }} onClick={e => e.stopPropagation()}>
            <div className="form-head"><div className="form-title">Record Vulnerability</div><button aria-label="Close" className="form-close" onClick={() => setShowForm(false)}><Icon name="x" size={16} /></button></div>
            <div className="form-body">
              <div className="form-group"><label className="form-label">Affected asset / application</label>
                <input className="form-input" value={f.assetRef} onChange={e => setF({ ...f, assetRef: e.target.value })} /></div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Severity</label>
                  <select className="form-select" value={f.severity} onChange={e => setF({ ...f, severity: e.target.value })}>{IT_SECURITY_SEVERITIES.map(s => <option key={s}>{s}</option>)}</select></div>
                <div className="form-group"><label className="form-label">Discovery source</label>
                  <input className="form-input" value={f.source} onChange={e => setF({ ...f, source: e.target.value })} /></div>
              </div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Remediation owner</label>
                  <input className="form-input" value={f.owner} onChange={e => setF({ ...f, owner: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Due date</label>
                  <input className="form-input" type="date" value={f.dueDate} onChange={e => setF({ ...f, dueDate: e.target.value })} /></div>
              </div>
              <div className="form-group"><label className="form-label">Mitigation / notes</label>
                <input className="form-input" value={f.mitigation} onChange={e => setF({ ...f, mitigation: e.target.value })} /></div>
              <div className="form-actions">
                <button className="btn-cancel" onClick={() => setShowForm(false)}>Cancel</button>
                <button className="btn-submit" onClick={create}>Record</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══════════════ Access management (requests + reviews) ═══════════════ */
function AccessSection(): React.ReactElement {
  const it = useIt();
  const reqs = it.datasets.accessReqs;
  const revs = it.datasets.accessReviews;
  const rows = reqs.rows as ITAccessRequest[];
  const reviews = revs.rows as ITAccessReview[];
  const [sub, setSub] = useState<'requests' | 'reviews'>('requests');
  const [showForm, setShowForm] = useState(false);
  const [f, setF] = useState({ userName: '', system: '', requestedRole: '', justification: '', approver: '', effectiveDate: '', expiryDate: '', tempAccess: false });

  const createReq = () => {
    const requestNo = nextRef(rows as unknown as Record<string, unknown>[], 'requestNo', 'ACC-');
    const row: ITAccessRequest = {
      id: `ITACC-${uid()}`, requestNo, userName: f.userName, system: f.system, requestedRole: f.requestedRole,
      justification: f.justification, approver: f.approver, effectiveDate: f.effectiveDate, expiryDate: f.expiryDate,
      tempAccess: f.tempAccess ? 1 : 0, provisioningStatus: 'Not Provisioned', approvedBy: '', approvedDate: '',
      reviews: '', createdBy: it.currentUser?.username || '', createdDate: today(), updatedDate: nowStr(),
    };
    reqs.setRows(p => [row, ...p]); reqs.pushRow(row);
    it.audit('access request submitted', 'it_access_requests', requestNo, `${f.userName} → ${f.system}/${f.requestedRole}`);
    it.notify('Access Approvals', 'Access request pending approval', `${row.requestNo} — ${f.userName}: ${f.requestedRole} on ${f.system}`, row.requestNo, 'access');
    setShowForm(false);
  };

  /* Approval must NOT mark as provisioned — provisioning status is separate. */
  const approve = (r: ITAccessRequest, decision: 'Approved' | 'Rejected') => {
    reqs.mutateField(r.id, {
      approvedBy: decision === 'Approved' ? (it.currentUser?.name || '') : '',
      approvedDate: decision === 'Approved' ? today() : '',
      provisioningStatus: decision === 'Rejected' ? 'Provision Denied' : r.provisioningStatus,
    });
    it.audit(`access request ${decision.toLowerCase()}`, 'it_access_requests', r.requestNo, `${r.userName}/${r.system}`);
    it.notify('Access Approvals', `Access request ${decision.toLowerCase()}`, `${r.requestNo} — ${r.userName}: ${r.requestedRole}`, r.requestNo, 'access');
  };

  const setProvisioning = (r: ITAccessRequest, status: string) => {
    reqs.mutateField(r.id, { provisioningStatus: status });
    it.audit('provisioning status', 'it_access_requests', r.requestNo, status);
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
        <div style={{ display: 'flex', gap: 4 }}>
          <button className={`btn-sm ${sub === 'requests' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setSub('requests')}>Access Requests ({rows.length})</button>
          <button className={`btn-sm ${sub === 'reviews' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setSub('reviews')}>Access Reviews ({reviews.length})</button>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-sub)', textAlign: 'right' }}>
          Least privilege · separation of duties · approval ≠ provisioned until the target system confirms the change.
        </div>
      </div>

      {sub === 'requests' && <>
        {it.isItAdmin && <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
          <button className="btn-primary" onClick={() => setShowForm(true)}>+ New Access Request</button>
        </div>}
        <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
            <th style={thStyle}>Request</th><th style={thStyle}>User</th><th style={thStyle}>System / Role</th>
            <th style={thStyle}>Justification</th><th style={{ ...thStyle, textAlign: 'center' }}>Approver</th>
            <th style={{ ...thStyle, textAlign: 'center' }}>Approval</th><th style={{ ...thStyle, textAlign: 'center' }}>Provisioning</th>
          </tr></thead>
          <tbody>{rows.map(r => (
            <tr key={r.id} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ ...tdStyle, fontWeight: 600 }}>{r.requestNo}{r.tempAccess === 1 && <div style={{ fontSize: 12, color: '#A85622' }}>temporary → {r.expiryDate || '?'}</div>}</td>
              <td style={tdStyle}>{r.userName}</td>
              <td style={tdStyle}>{r.system} · {r.requestedRole}</td>
              <td style={{ ...tdStyle, maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.justification}</td>
              <td style={{ ...tdStyle, textAlign: 'center' }}>{r.approver || '—'}</td>
              <td style={{ ...tdStyle, textAlign: 'center' }}>
                {r.approvedBy ? <span style={{ color: '#1F6E43', fontSize: 12 }}>Approved · {r.approvedBy}</span>
                  : r.provisioningStatus === 'Provision Denied' ? <span className="badge badge-red" style={{ fontSize: 12 }}>Denied</span>
                  : it.isItAdmin ? (
                    <span style={{ display: 'flex', gap: 3, justifyContent: 'center' }}>
                      <button className="btn-sm" style={{ fontSize: 12, background: '#1F6E43', color: '#fff' }} onClick={() => approve(r, 'Approved')}>Approve</button>
                      <button className="btn-sm" style={{ fontSize: 12, background: 'var(--fac-danger)', color: '#fff' }} onClick={() => approve(r, 'Rejected')}>Reject</button>
                    </span>
                  ) : <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>Pending</span>}
              </td>
              <td style={{ ...tdStyle, textAlign: 'center' }}>
                {it.isItAdmin && r.approvedBy && r.provisioningStatus !== 'Provisioned' ? (
                  <select className="form-select" style={{ fontSize: 12, padding: '1px 4px', width: 130 }} value={r.provisioningStatus}
                    onChange={e => setProvisioning(r, e.target.value)}>
                    {IT_PROVISIONING_STATUSES.map(s => <option key={s}>{s}</option>)}
                  </select>
                ) : <B s={r.provisioningStatus} />}
              </td>
            </tr>
          ))}</tbody>
        </table></div>
        {rows.length === 0 && <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-sub)', fontSize: 12 }}>No access requests recorded.</div>}
      </>}

      {sub === 'reviews' && <>
        <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
            <th style={thStyle}>Review</th><th style={thStyle}>Account</th><th style={thStyle}>System</th>
            <th style={{ ...thStyle, textAlign: 'center' }}>Reviewer</th><th style={{ ...thStyle, textAlign: 'center' }}>Last / Next</th>
            <th style={{ ...thStyle, textAlign: 'center' }}>Status</th><th style={thStyle}>Findings</th>
          </tr></thead>
          <tbody>{reviews.map(r => (
            <tr key={r.id} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ ...tdStyle, fontWeight: 600 }}>{r.reviewNo}</td>
              <td style={tdStyle}>{r.userAccount}</td>
              <td style={tdStyle}>{r.system}</td>
              <td style={{ ...tdStyle, textAlign: 'center' }}>{r.reviewer}</td>
              <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12 }}>{r.lastReviewDate || '—'} → {r.nextReviewDate || '—'}</td>
              <td style={{ ...tdStyle, textAlign: 'center' }}><B s={r.status} /></td>
              <td style={tdStyle}>{r.findings || '—'}</td>
            </tr>
          ))}</tbody>
        </table></div>
        {reviews.length === 0 && <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-sub)', fontSize: 12 }}>No access reviews scheduled. Schedule reviews for privileged and service accounts.</div>}
        {it.isItAdmin && <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
          <button className="btn-primary" onClick={() => {
            const user = window.prompt('Account to review:') || '';
            if (!user.trim()) return;
            const system = window.prompt('System:', 'ERP') || 'ERP';
            const reviewNo = nextRef(reviews as unknown as Record<string, unknown>[], 'reviewNo', 'REV-');
            const row: ITAccessReview = {
              id: `ITREV-${uid()}`, reviewNo, userAccount: user, system, reviewer: it.currentUser?.name || '',
              lastReviewDate: '', nextReviewDate: today(), status: 'Pending', findings: '', createdDate: today(),
            };
            revs.setRows(p => [row, ...p]); revs.pushRow(row);
            it.audit('access review scheduled', 'it_access_reviews', reviewNo, `${user}/${system}`);
          }}>+ Schedule Review</button>
        </div>}
      </>}

      {showForm && (
        <div className="modal-overlay" onClick={() => setShowForm(false)}>
          <div className="form-window" style={{ width: 500 }} onClick={e => e.stopPropagation()}>
            <div className="form-head"><div className="form-title">New Access Request</div><button aria-label="Close" className="form-close" onClick={() => setShowForm(false)}><Icon name="x" size={16} /></button></div>
            <div className="form-body">
              <div className="form-row">
                <div className="form-group"><label className="form-label">User *</label>
                  <input className="form-input" value={f.userName} onChange={e => setF({ ...f, userName: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">System *</label>
                  <input className="form-input" value={f.system} onChange={e => setF({ ...f, system: e.target.value })} placeholder="ERP / Email / VPN…" /></div>
              </div>
              <div className="form-group"><label className="form-label">Requested role / permission *</label>
                <input className="form-input" value={f.requestedRole} onChange={e => setF({ ...f, requestedRole: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Business justification *</label>
                <textarea className="form-input" rows={2} value={f.justification} onChange={e => setF({ ...f, justification: e.target.value })} /></div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Approver</label>
                  <input className="form-input" value={f.approver} onChange={e => setF({ ...f, approver: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Effective date</label>
                  <input className="form-input" type="date" value={f.effectiveDate} onChange={e => setF({ ...f, effectiveDate: e.target.value })} /></div>
              </div>
              <div className="form-group">
                <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={f.tempAccess} onChange={e => setF({ ...f, tempAccess: e.target.checked })} /> Temporary access
                </label>
              </div>
              {f.tempAccess && <div className="form-group"><label className="form-label">Expiry date *</label>
                <input className="form-input" type="date" value={f.expiryDate} onChange={e => setF({ ...f, expiryDate: e.target.value })} /></div>}
              <div className="form-actions">
                <button className="btn-cancel" onClick={() => setShowForm(false)}>Cancel</button>
                <button className="btn-submit" disabled={!f.userName.trim() || !f.system.trim() || !f.requestedRole.trim() || (f.tempAccess && !f.expiryDate)} onClick={createReq}>Submit Request</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══════════════ Backup & recovery ═══════════════ */
function BackupsSection(): React.ReactElement {
  const it = useIt();
  const ds = it.datasets.backups;
  const rows = ds.rows as ITBackupRecord[];
  return (
    <div>
      <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 10 }}>
        A successful backup job is not the same as a verified restore. Restore Test column shows the last verified recovery test only.
      </div>
      <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
          <th style={thStyle}>System</th><th style={thStyle}>Policy</th><th style={{ ...thStyle, textAlign: 'center' }}>Last Success</th>
          <th style={{ ...thStyle, textAlign: 'center' }}>Last Failure</th><th style={{ ...thStyle, textAlign: 'center' }}>RPO / RTO</th>
          <th style={{ ...thStyle, textAlign: 'center' }}>Last Restore Test</th><th style={{ ...thStyle, textAlign: 'center' }}>Status</th>
        </tr></thead>
        <tbody>{rows.map(b => {
          const failed = b.lastFailed && (!b.lastSuccess || b.lastFailed > b.lastSuccess);
          return (
            <tr key={b.id} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ ...tdStyle, fontWeight: 600 }}>{b.system}</td>
              <td style={tdStyle}>{b.policy || '—'}<div style={{ fontSize: 12, color: 'var(--text-sub)' }}>retention {b.retention || '—'}</div></td>
              <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12 }}>{b.lastSuccess || 'never'}</td>
              <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12, color: failed ? '#A32A22' : undefined }}>{b.lastFailed || '—'}{failed ? ' · failed' : ''}</td>
              <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12 }}>{b.rpo || '—'} / {b.rto || '—'}</td>
              <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12, color: b.restoreTestResult === 'Passed' ? '#1F6E43' : b.restoreTestResult ? '#A32A22' : undefined }}>
                {b.restoreTestDate ? `${b.restoreTestDate} · ${b.restoreTestResult || '?'}` : 'not tested'}
              </td>
              <td style={{ ...tdStyle, textAlign: 'center' }}><B s={b.status || 'Unknown'} /></td>
            </tr>
          );
        })}</tbody>
      </table></div>
      {rows.length === 0 && <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-sub)', fontSize: 12 }}>No backup records. Connect the backup system (Settings → Integrations) or record protected systems manually.</div>}
      {it.isItAdmin && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
          <button className="btn-primary" onClick={() => {
            const system = window.prompt('Protected system:') || '';
            if (!system.trim()) return;
            const row: ITBackupRecord = {
              id: `ITBKP-${uid()}`, system, policy: '', lastSuccess: '', lastFailed: '',
              retention: '', rpo: '', rto: '', restoreTestDate: '', restoreTestResult: '',
              owner: it.currentUser?.name || '', status: 'Configured', notes: '', createdDate: today(),
            };
            ds.setRows(p => [row, ...p]); ds.pushRow(row);
            it.audit('backup record added', 'it_backup_records', system, '');
          }}>+ Record Protected System</button>
        </div>
      )}
    </div>
  );
}

/* ═══════════════ Certificates ═══════════════ */
function CertsSection(): React.ReactElement {
  const it = useIt();
  const ds = it.datasets.certs;
  const rows = ds.rows as ITCertificate[];
  const expiring = rows.filter(c => c.expiryDate && (daysUntil(c.expiryDate) || 999) <= 30 && (daysUntil(c.expiryDate) || 999) >= -1);
  return (
    <div>
      <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 10 }}>
        {expiring.length > 0 ? <span style={{ color: '#A85622' }}>{expiring.length} certificate(s) expiring within 30 days.</span> : 'No certificates expiring within 30 days.'}
      </div>
      <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
          <th style={thStyle}>Certificate</th><th style={thStyle}>Owner</th><th style={thStyle}>App / Server</th>
          <th style={{ ...thStyle, textAlign: 'center' }}>Expiry</th><th style={{ ...thStyle, textAlign: 'center' }}>Renewal status</th>
          <th style={{ ...thStyle, textAlign: 'center' }}>Change ref</th>
        </tr></thead>
        <tbody>{rows.map(c => {
          const d = c.expiryDate ? daysUntil(c.expiryDate) : null;
          return (
            <tr key={c.id} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ ...tdStyle, fontWeight: 600 }}>{c.name}</td>
              <td style={tdStyle}>{c.owner || '—'}</td>
              <td style={tdStyle}>{c.appRef || '—'}</td>
              <td style={{ ...tdStyle, textAlign: 'center', color: d !== null && d <= 30 ? '#A32A22' : undefined }}>
                {c.expiryDate || '—'}{d !== null && d >= 0 && d <= 30 ? ` (${d}d)` : d !== null && d < 0 ? ' EXPIRED' : ''}
              </td>
              <td style={{ ...tdStyle, textAlign: 'center' }}><B s={c.renewalStatus || '—'} /></td>
              <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12 }}>{c.changeRef || '—'}</td>
            </tr>
          );
        })}</tbody>
      </table></div>
      {rows.length === 0 && <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-sub)', fontSize: 12 }}>No certificates tracked.</div>}
      {it.isItAdmin && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
          <button className="btn-primary" onClick={() => {
            const name = window.prompt('Certificate name (e.g. *.domain.tld):') || '';
            if (!name.trim()) return;
            const expiryDate = window.prompt('Expiry date (YYYY-MM-DD):') || '';
            const row: ITCertificate = {
              id: `ITCERT-${uid()}`, name, owner: it.currentUser?.name || '', appRef: '',
              expiryDate, renewalStatus: 'Active', changeRef: '', notes: '', createdDate: today(),
            };
            ds.setRows(p => [row, ...p]); ds.pushRow(row);
            it.audit('certificate tracked', 'it_certificates', name, expiryDate);
          }}>+ Track Certificate</button>
        </div>
      )}
    </div>
  );
}

/* ═══════════════ Policies & compliance ═══════════════ */
function PoliciesSection(): React.ReactElement {
  const it = useIt();
  const ds = it.datasets.policies;
  const rows = ds.rows as ITSecurityPolicy[];
  const due = rows.filter(p => p.reviewDate && (daysUntil(p.reviewDate) || 999) <= 0);
  return (
    <div>
      <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 10 }}>
        {due.length > 0 ? <span style={{ color: '#A85622' }}>{due.length} policy review(s) due. </span> : null}
        Policy acknowledgement/compliance requires recorded evidence — a checklist alone is not a compliance claim.
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}>
        {it.isItAdmin && <button className="btn-primary" onClick={() => {
          const title = window.prompt('Policy title:') || '';
          if (!title.trim()) return;
          const category = window.prompt('Category (Access Control / Data Protection / Acceptable Use…):', 'Access Control') || 'Access Control';
          const reviewDate = window.prompt('Next review date (YYYY-MM-DD):') || '';
          const row: ITSecurityPolicy = {
            id: `ITPOL-${uid()}`, title, category, owner: it.currentUser?.name || '',
            reviewDate, status: 'Active', ackRequired: 0, summary: '', createdDate: today(),
          };
          ds.setRows(p => [row, ...p]); ds.pushRow(row);
          it.audit('security policy added', 'it_security_policies', title, category);
        }}>+ Add Policy</button>}
      </div>
      <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
          <th style={thStyle}>Policy</th><th style={thStyle}>Category</th><th style={thStyle}>Owner</th>
          <th style={{ ...thStyle, textAlign: 'center' }}>Review due</th><th style={{ ...thStyle, textAlign: 'center' }}>Status</th>
          <th style={{ ...thStyle, textAlign: 'center' }}>Acknowledgement</th>
        </tr></thead>
        <tbody>{rows.map(p => {
          const od = p.reviewDate && (daysUntil(p.reviewDate) || 999) <= 0;
          return (
            <tr key={p.id} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ ...tdStyle, fontWeight: 600 }}>{p.title}{p.summary ? <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{p.summary}</div> : null}</td>
              <td style={tdStyle}>{p.category}</td>
              <td style={tdStyle}>{p.owner}</td>
              <td style={{ ...tdStyle, textAlign: 'center', color: od ? '#A85622' : undefined }}>{p.reviewDate || '—'}{od ? ' · overdue' : ''}</td>
              <td style={{ ...tdStyle, textAlign: 'center' }}><B s={p.status} /></td>
              <td style={{ ...tdStyle, textAlign: 'center' }}>
                {p.ackRequired === 1 ? <span className="badge badge-blue" style={{ fontSize: 12 }}>Required</span> : <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>Optional</span>}
                {it.isItAdmin && (
                  <button className="btn-sm btn-ghost" style={{ fontSize: 12, marginLeft: 4 }}
                    onClick={() => { ds.mutateField(p.id, { ackRequired: p.ackRequired === 1 ? 0 : 1 }); }}>
                    {p.ackRequired === 1 ? 'unset' : 'require'}
                  </button>
                )}
              </td>
            </tr>
          );
        })}</tbody>
      </table></div>
      {rows.length === 0 && <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-sub)', fontSize: 12 }}>No security policies registered yet.</div>}
    </div>
  );
}

