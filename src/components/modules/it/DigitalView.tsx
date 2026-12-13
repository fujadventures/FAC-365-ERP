/*
 * Digital services workspace — application register, integration management and
 * release/environment management. Uses shared `integrations` table (apiKey is
 * NEVER rendered) and it_applications / it_releases.
 */
'use client';
import React, { useState } from 'react';
import {
  useIt, ITBadge as B, usePaged, IT_APP_TYPES, IT_ENVIRONMENTS, daysUntil,
  thStyle, tdStyle, uid, today, nowStr, nextRef,
} from './shared';
import type { ITApplication, ITIntegration, ITRelease, ITChangeRequest } from './shared';

const CRITICALITY = ['Low', 'Medium', 'High', 'Critical'];
const APP_STATUSES = ['Live', 'Under Maintenance', 'Degraded', 'Planned', 'Retired'];
const DATA_CATEGORIES = ['Public', 'Internal', 'Confidential', 'Restricted'];
const INTEGRATION_STATUSES = ['Connected', 'Disabled', 'Failing', 'Not Configured'];

export default function DigitalView(): React.ReactElement {
  const it = useIt();
  const [tab, setTab] = useState<'apps' | 'integrations' | 'releases'>('apps');

  const apps = it.datasets.apps.rows as ITApplication[];
  const integrations = it.datasets.integrations;
  const releases = it.datasets.releases.rows as ITRelease[];

  return (
    <div>
      <div style={{ display: 'flex', gap: 4, marginBottom: 12 }}>
        {([['apps', `Applications (${apps.length})`], ['integrations', `Integrations (${integrations.rows.length})`], ['releases', `Releases (${releases.length})`]] as const).map(([id, label]) => (
          <button key={id} className={`btn-sm ${tab === id ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {tab === 'apps' && <AppsSection />}
      {tab === 'integrations' && <IntegrationsSection />}
      {tab === 'releases' && <ReleasesSection />}
    </div>
  );
}

/* ═══════════════ Applications register ═══════════════ */
function AppsSection(): React.ReactElement {
  const it = useIt();
  const ds = it.datasets.apps;
  const rows = ds.rows as ITApplication[];
  const [q, setQ] = useState('');
  const [fType, setFType] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [selId, setSelId] = useState<string | null>(null);
  const pg = usePaged(12);
  const tickets = it.datasets.tickets.rows;

  const filtered = rows.filter(a =>
    (!fType || a.appType === fType) &&
    (!q || `${a.name} ${a.businessOwner} ${a.supplier} ${a.dept}`.toLowerCase().includes(q.toLowerCase())));

  const sel = rows.find(a => a.id === selId) || null;
  const relatedTickets = sel ? tickets.filter(t => (t.assetRef || '').includes(sel.name) || (t.projectRef || '').includes(sel.name)) : [];
  const relatedReleases = sel ? (it.datasets.releases.rows as ITRelease[]).filter(r => r.appRef === sel.id) : [];

  const create = (f: Record<string, string | string[]>) => {
    const appNo = nextRef(rows as unknown as Record<string, unknown>[], 'appNo', 'APP-');
    const row: ITApplication = {
      id: `ITAPP-${uid()}`, appNo,
      name: String(f.name || ''), appType: String(f.appType || ''), businessOwner: String(f.businessOwner || ''),
      technicalOwner: String(f.technicalOwner || ''), dept: String(f.dept || 'IT'), environment: String(f.environment || 'Production'),
      hosting: String(f.hosting || ''), supplier: String(f.supplier || ''), criticality: String(f.criticality || 'Medium'),
      dataClassification: String(f.dataClassification || 'Internal'), serviceStatus: String(f.serviceStatus || 'Live'),
      contractExpiry: String(f.contractExpiry || ''), supportInfo: String(f.supportInfo || ''),
      relatedAssets: Array.isArray(f.relatedAssets) ? f.relatedAssets as string[] : [],
      createdBy: it.currentUser?.username || '', createdDate: today(), updatedDate: nowStr(), notes: String(f.notes || ''),
    };
    ds.setRows(p => [row, ...p]); ds.pushRow(row);
    it.audit('application registered', 'it_applications', appNo, row.name);
    setShowForm(false);
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <div style={{ display: 'flex', gap: 6 }}>
          <input className="form-input" style={{ width: 180, fontSize: 12, padding: '4px 8px' }} placeholder="Search applications…" value={q} onChange={e => setQ(e.target.value)} />
          <select className="form-select" style={{ width: 'auto', fontSize: 12, padding: '4px 8px' }} value={fType} onChange={e => setFType(e.target.value)}>
            <option value="">All Types</option>{IT_APP_TYPES.map(t => <option key={t}>{t}</option>)}
          </select>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn-sm" onClick={() => it.exportCsv('it-applications', filtered, a => ({
            appNo: a.appNo, Name: a.name, Type: a.appType, Owner: a.businessOwner, Host: a.hosting,
            Criticality: a.criticality, Status: a.serviceStatus, ContractExpiry: a.contractExpiry,
          }))}>⇩ Export</button>
          {it.isItAdmin && <button className="btn-primary" onClick={() => setShowForm(true)}>+ Register Application</button>}
        </div>
      </div>

      <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
          <th style={thStyle}>App</th><th style={thStyle}>Type</th><th style={thStyle}>Owners</th>
          <th style={{ ...thStyle, textAlign: 'center' }}>Environment</th><th style={{ ...thStyle, textAlign: 'center' }}>Criticality</th>
          <th style={{ ...thStyle, textAlign: 'center' }}>Service Status</th><th style={{ ...thStyle, textAlign: 'center' }}>Contract Expiry</th>
        </tr></thead>
        <tbody>{filtered.slice(pg.skip, pg.skip + pg.size).map(a => (
          <tr key={a.id} style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer' }} onClick={() => setSelId(a.id)}>
            <td style={{ ...tdStyle, fontWeight: 600 }}><span className="badge" style={{ background: '#13262D', color: '#fff', fontSize: 12, marginRight: 6 }}>{a.appNo}</span>{a.name}</td>
            <td style={tdStyle}>{a.appType}</td>
            <td style={tdStyle}>{a.businessOwner}{a.technicalOwner ? ` · ${a.technicalOwner}` : ''}</td>
            <td style={{ ...tdStyle, textAlign: 'center' }}>{a.environment}</td>
            <td style={{ ...tdStyle, textAlign: 'center' }}><span style={{ color: a.criticality === 'Critical' ? '#A32A22' : a.criticality === 'High' ? '#C46A35' : '#475569', fontWeight: 700 }}>{a.criticality}</span></td>
            <td style={{ ...tdStyle, textAlign: 'center' }}><B s={a.serviceStatus} /></td>
            <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12, color: a.contractExpiry && (daysUntil(a.contractExpiry) || 999) < 60 ? '#A32A22' : undefined }}>
              {a.contractExpiry ? `${a.contractExpiry}${(daysUntil(a.contractExpiry) || 999) < 60 && (daysUntil(a.contractExpiry) || 999) > 0 ? ` (${daysUntil(a.contractExpiry)}d)` : ''}` : '—'}
            </td>
          </tr>
        ))}</tbody>
      </table></div>
      {filtered.length === 0 && <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-sub)', fontSize: 12 }}>No applications registered yet. The register records ownership, criticality and lifecycle — service availability appears only when a monitoring integration is configured.</div>}

      {sel && (
        <div className="modal-overlay" onClick={() => setSelId(null)}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 560, padding: 16, maxHeight: '84vh', overflow: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <strong>{sel.appNo} — {sel.name}</strong>
              <button style={{ background: 'none', border: 'none', cursor: 'pointer' }} onClick={() => setSelId(null)}>✕</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 14px', fontSize: 12 }}>
              <span style={{ color: 'var(--text-sub)' }}>Type / Env:</span><span>{sel.appType} · {sel.environment}{sel.hosting ? ` (${sel.hosting})` : ''}</span>
              <span style={{ color: 'var(--text-sub)' }}>Owners:</span><span>Business {sel.businessOwner || '—'} · Technical {sel.technicalOwner || '—'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Supplier:</span><span>{sel.supplier || '—'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Data classification:</span><span>{sel.dataClassification}</span>
              <span style={{ color: 'var(--text-sub)' }}>Support info:</span><span>{sel.supportInfo || '—'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Contract expiry:</span><span>{sel.contractExpiry || '—'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Notes:</span><span>{sel.notes || '—'}</span>
            </div>
            <div style={{ marginTop: 10 }}>
              <strong style={{ fontSize: 12 }}>Related records</strong>
              <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 4 }}>
                Releases: {relatedReleases.map(r => r.releaseNo).join(', ') || 'none'} ·
                Tickets mentioning this app: {relatedTickets.map(t => t.id).join(', ') || 'none'}
              </div>
            </div>
            {it.isItAdmin && (
              <div style={{ display: 'flex', gap: 4, marginTop: 10, flexWrap: 'wrap' }}>
                {APP_STATUSES.map(s => <button key={s} className={`btn-sm ${sel.serviceStatus === s ? 'btn-primary' : 'btn-ghost'}`} style={{ fontSize: 12 }}
                  onClick={() => { ds.mutateField(sel.id, { serviceStatus: s }); it.audit('app status', 'it_applications', sel.appNo, s); }}>{s}</button>)}
              </div>
            )}
          </div>
        </div>
      )}

      {showForm && <AppForm onClose={() => setShowForm(false)} onSubmit={create} />}
    </div>
  );
}

function AppForm({ onClose, onSubmit }: { onClose: () => void; onSubmit: (f: Record<string, string | string[]>) => void }) {
  const [f, setF] = useState<Record<string, string>>({
    name: '', appType: IT_APP_TYPES[0], businessOwner: '', technicalOwner: '', dept: 'IT',
    environment: 'Production', hosting: '', supplier: '', criticality: 'Medium',
    dataClassification: 'Internal', serviceStatus: 'Live', contractExpiry: '', supportInfo: '', notes: '',
  });
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 530 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">Register Application</div><button className="form-close" onClick={onClose}>✕</button></div>
        <div className="form-body" style={{ maxHeight: '68vh', overflow: 'auto' }}>
          <div className="form-group"><label className="form-label">Application name *</label>
            <input className="form-input" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Type</label>
              <select className="form-select" value={f.appType} onChange={e => setF({ ...f, appType: e.target.value })}>{IT_APP_TYPES.map(t => <option key={t}>{t}</option>)}</select></div>
            <div className="form-group"><label className="form-label">Environment</label>
              <select className="form-select" value={f.environment} onChange={e => setF({ ...f, environment: e.target.value })}>{IT_ENVIRONMENTS.map(t => <option key={t}>{t}</option>)}</select></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Business owner</label>
              <input className="form-input" value={f.businessOwner} onChange={e => setF({ ...f, businessOwner: e.target.value })} /></div>
            <div className="form-group"><label className="form-label">Technical owner</label>
              <input className="form-input" value={f.technicalOwner} onChange={e => setF({ ...f, technicalOwner: e.target.value })} /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Hosting</label>
              <input className="form-input" value={f.hosting} onChange={e => setF({ ...f, hosting: e.target.value })} placeholder="On-prem / Azure / AWS…" /></div>
            <div className="form-group"><label className="form-label">Supplier</label>
              <input className="form-input" value={f.supplier} onChange={e => setF({ ...f, supplier: e.target.value })} /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Criticality</label>
              <select className="form-select" value={f.criticality} onChange={e => setF({ ...f, criticality: e.target.value })}>{CRITICALITY.map(c => <option key={c}>{c}</option>)}</select></div>
            <div className="form-group"><label className="form-label">Data classification</label>
              <select className="form-select" value={f.dataClassification} onChange={e => setF({ ...f, dataClassification: e.target.value })}>{DATA_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Contract expiry</label>
              <input className="form-input" type="date" value={f.contractExpiry} onChange={e => setF({ ...f, contractExpiry: e.target.value })} /></div>
            <div className="form-group"><label className="form-label">Support info</label>
              <input className="form-input" value={f.supportInfo} onChange={e => setF({ ...f, supportInfo: e.target.value })} /></div>
          </div>
          <div className="form-group"><label className="form-label">Notes</label>
            <input className="form-input" value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></div>
          <div className="form-actions">
            <button className="btn-cancel" onClick={onClose}>Cancel</button>
            <button className="btn-submit" disabled={!f.name.trim()} onClick={() => onSubmit(f)}>Register</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════ Integration management (never expose apiKey) ═══════════════ */
function IntegrationsSection(): React.ReactElement {
  const it = useIt();
  const ds = it.datasets.integrations;
  const rows = ds.rows;
  return (
    <div>
      <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 10 }}>
        Connection health is shown only from recorded sync status — the module never invents results. Credentials are never displayed.
      </div>
      <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
          <th style={thStyle}>Integration</th><th style={thStyle}>Source → Destination</th><th style={thStyle}>Owner</th>
          <th style={{ ...thStyle, textAlign: 'center' }}>Status</th><th style={{ ...thStyle, textAlign: 'center' }}>Credential</th>
          <th style={{ ...thStyle, textAlign: 'center' }}>Last Sync</th><th style={{ ...thStyle, textAlign: 'center' }}>Last Error</th>
        </tr></thead>
        <tbody>{rows.map(r => (
          <tr key={r.id} style={{ borderBottom: '1px solid var(--border)' }}>
            <td style={{ ...tdStyle, fontWeight: 600 }}>{r.name}{r.notes ? <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{r.notes}</div> : null}</td>
            <td style={tdStyle}>{r.sourceSystem || '—'} → {r.destSystem || '—'}</td>
            <td style={tdStyle}>{r.owner || '—'}</td>
            <td style={{ ...tdStyle, textAlign: 'center' }}><B s={r.status || 'Not Configured'} /></td>
            <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12 }}>
              {r.apiKey ? <span className="badge" style={{ background: 'var(--fac-line)', color: '#334155', fontSize: 12 }} title="Credential is stored server-side and intentionally hidden">🔒 Configured</span>
                : <span className="badge badge-gray" style={{ fontSize: 12 }}>No credential</span>}
            </td>
            <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12 }}>{r.lastSync || 'never'}</td>
            <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12, color: r.lastError ? '#A32A22' : undefined }}>{r.lastError || '—'}</td>
          </tr>
        ))}</tbody>
      </table></div>
      {rows.length === 0 && <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-sub)', fontSize: 12 }}>No integrations registered.</div>}
      {it.isItAdmin && (
        <div style={{ marginTop: 12, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <button className="btn-primary" onClick={() => {
            const name = window.prompt('Integration name:') || '';
            if (!name.trim()) return;
            ds.pushRow({
              id: `ITINT-${uid()}`, name, type: 'API', status: 'Not Configured',
              endpoint: '', lastSync: '', notes: '', createdBy: it.currentUser?.username || '', createdDate: today(),
            } as ITIntegration);
            it.audit('integration registered', 'integrations', name, '');
          }}>+ Register Integration</button>
          <button className="btn-sm" onClick={() => {
            const e2 = window.prompt('Integration name to update:') || '';
            const row = rows.find(r => r.name === e2);
            if (!row) { it.toast('Integration not found.'); return; }
            const status = window.prompt(`Status for ${row.name} (${INTEGRATION_STATUSES.join(' / ')}):`, row.status || 'Connected') || row.status;
            if (!INTEGRATION_STATUSES.includes(status)) { it.toast('Invalid status.'); return; }
            const updated = { ...row, status, lastSync: nowStr() };
            ds.setRows(p => p.map(x => x.id === row.id ? updated : x)); ds.pushRow(updated);
            it.audit('integration status recorded', 'integrations', row.name, status);
          }}>Record sync status…</button>
        </div>
      )}
    </div>
  );
}

/* ═══════════════ Release / environment management ═══════════════ */
function ReleasesSection(): React.ReactElement {
  const it = useIt();
  const ds = it.datasets.releases;
  const rows = ds.rows as ITRelease[];
  const apps = it.datasets.apps.rows as ITApplication[];
  const [showForm, setShowForm] = useState(false);
  const [f, setF] = useState({
    appRef: '', version: '', env: 'Development' as string, deployWindow: '',
    notes: '', evidence: '', rollbackPlan: '', changeRef: '',
  });

  const create = () => {
    if (!f.appRef || !f.version.trim()) { it.toast('Select an application and enter a version.'); return; }
    /* Production releases must reference an approved change request */
    const app = apps.find(a => a.id === f.appRef);
    const change = f.changeRef ? (it.datasets.changes.rows as ITChangeRequest[]).find(c => c.changeNo === f.changeRef) : null;
    if (f.env === 'Production') {
      if (!change) { it.toast('Production deployments must reference a change request.'); return; }
      if (!['Scheduled', 'Implementation', 'Validation', 'Completed', 'Approved'].includes(change.approvedBy ? change.status : 'Pending Approval') || !change.approvedBy) {
        it.toast(`Change ${change.changeNo} is not approved yet — production releases require an approved change.`);
        return;
      }
    }
    const releaseNo = nextRef(rows as unknown as Record<string, unknown>[], 'releaseNo', 'REL-');
    const row: ITRelease = {
      id: `ITREL-${uid()}`, releaseNo, appRef: f.appRef, version: f.version, env: f.env,
      deployWindow: f.deployWindow, notes: f.notes, evidence: f.evidence, rollbackPlan: f.rollbackPlan,
      changeRef: f.changeRef, status: 'Draft', approvedBy: '', deployedBy: '', deployedDate: '', createdDate: today(),
      ...(app ? { appRefName: app.name } : {}),
    } as unknown as ITRelease;
    ds.setRows(p => [row, ...p]); ds.pushRow(row);
    it.audit('release registered', 'it_releases', releaseNo, `${app?.name || f.appRef} v${f.version} → ${f.env}`);
    setShowForm(false);
  };

  const setStatus = (r: ITRelease, next: string) => {
    if (next === 'Deployed' && r.env === 'Production' && !r.changeRef) {
      it.toast('A production deployment requires a change reference.');
      return;
    }
    ds.mutateField(r.id, {
      status: next,
      ...(next === 'Deployed' ? { deployedBy: it.currentUser?.name || '', deployedDate: nowStr() } : {}),
      ...(next === 'Approved' ? { approvedBy: it.currentUser?.name || '' } : {}),
    });
    it.audit('release status', 'it_releases', r.releaseNo, next);
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Development → Testing → Staging → Production. Production deployments require an approved change reference.</div>
        {it.isItAdmin && <button className="btn-primary" onClick={() => setShowForm(true)}>+ New Release</button>}
      </div>
      {IT_ENVIRONMENTS.map(env => {
        const envRows = rows.filter(r => r.env === env);
        if (envRows.length === 0) return null;
        return (
          <div key={env} style={{ marginBottom: 14 }}>
            <div className="section-label" style={{ margin: '0 0 6px' }}>{env}</div>
            <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr style={{ background: 'var(--table-head)' }}>
                <th style={thStyle}>Release</th><th style={thStyle}>Application</th><th style={thStyle}>Version</th>
                <th style={{ ...thStyle, textAlign: 'center' }}>Window</th><th style={{ ...thStyle, textAlign: 'center' }}>Change Ref</th>
                <th style={{ ...thStyle, textAlign: 'center' }}>Status</th><th style={{ ...thStyle, textAlign: 'center' }}>Actions</th>
              </tr></thead>
              <tbody>{envRows.map(r => {
                const app = apps.find(a => a.id === r.appRef);
                return (
                  <tr key={r.id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ ...tdStyle, fontWeight: 600 }}>{r.releaseNo}</td>
                    <td style={tdStyle}>{app?.name || r.appRef}</td>
                    <td style={tdStyle}>v{r.version}</td>
                    <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12 }}>{r.deployWindow || '—'}</td>
                    <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12 }}>{r.changeRef || <span style={{ color: r.env === 'Production' ? '#A32A22' : 'var(--text-sub)' }}>{r.env === 'Production' ? '⚠ required' : '—'}</span>}</td>
                    <td style={{ ...tdStyle, textAlign: 'center' }}><B s={r.status} /></td>
                    <td style={{ ...tdStyle, textAlign: 'center' }}>
                      {it.isItAdmin && r.status !== 'Deployed' && (
                        <div style={{ display: 'flex', gap: 3, justifyContent: 'center' }}>
                          {r.status === 'Draft' && <button className="btn-sm" style={{ fontSize: 12 }} onClick={() => setStatus(r, 'Approved')}>Approve</button>}
                          {r.status === 'Approved' && <button className="btn-sm" style={{ fontSize: 12, background: '#2E6B4F', color: '#fff' }} onClick={() => setStatus(r, 'Deployed')}>Deploy</button>}
                        </div>
                      )}
                      {r.status === 'Deployed' && <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>by {r.deployedBy} · {r.deployedDate}</span>}
                    </td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          </div>
        );
      })}
      {rows.length === 0 && <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-sub)', fontSize: 12 }}>No releases recorded yet.</div>}

      {showForm && (
        <div className="modal-overlay" onClick={() => setShowForm(false)}>
          <div className="form-window" style={{ width: 500 }} onClick={e => e.stopPropagation()}>
            <div className="form-head"><div className="form-title">New Release</div><button className="form-close" onClick={() => setShowForm(false)}>✕</button></div>
            <div className="form-body">
              <div className="form-group"><label className="form-label">Application *</label>
                <select className="form-select" value={f.appRef} onChange={e => setF({ ...f, appRef: e.target.value })}>
                  <option value="">Select…</option>
                  {apps.map(a => <option key={a.id} value={a.id}>{a.appNo} — {a.name}</option>)}
                </select></div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Version *</label>
                  <input className="form-input" value={f.version} onChange={e => setF({ ...f, version: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Target environment</label>
                  <select className="form-select" value={f.env} onChange={e => setF({ ...f, env: e.target.value })}>{IT_ENVIRONMENTS.map(e2 => <option key={e2}>{e2}</option>)}</select></div>
              </div>
              <div className="form-group"><label className="form-label">Deployment window</label>
                <input className="form-input" value={f.deployWindow} onChange={e => setF({ ...f, deployWindow: e.target.value })} placeholder="e.g. Thu 20:00–22:00" /></div>
              <div className="form-group"><label className="form-label">Change reference{f.env === 'Production' ? ' * (required)' : ''}</label>
                <select className="form-select" value={f.changeRef} onChange={e => setF({ ...f, changeRef: e.target.value })}>
                  <option value="">None</option>
                  {(it.datasets.changes.rows as ITChangeRequest[]).filter(c => c.approvedBy || ['Submitted', 'Pending Approval', 'Scheduled'].includes(c.status))
                    .map(c => <option key={c.id} value={c.changeNo}>{c.changeNo} — {c.title}{c.approvedBy ? ' ✓' : ''}</option>)}
                </select></div>
              <div className="form-group"><label className="form-label">Release notes</label>
                <textarea className="form-input" rows={2} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Test evidence</label>
                <input className="form-input" value={f.evidence} onChange={e => setF({ ...f, evidence: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Rollback plan</label>
                <input className="form-input" value={f.rollbackPlan} onChange={e => setF({ ...f, rollbackPlan: e.target.value })} /></div>
              <div className="form-actions">
                <button className="btn-cancel" onClick={() => setShowForm(false)}>Cancel</button>
                <button className="btn-submit" onClick={create}>Create</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

