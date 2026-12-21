/*
 * IT settings — SLA policy editor, business calendar, ticket categories,
 * reference formats and the module permission matrix. Integration credentials
 * are NEVER displayed; connected state appears only after verification.
 */
'use client';
import React, { useState } from 'react';
import { useIt, useItSetting, tdStyle, thStyle, today } from './shared';
import type { ITSLAPolicy } from './shared';

const BUSINESS_HOURS_PRESETS = [
  { id: 'sun-thu-8-16', label: 'Sun–Thu · 08:00–16:00 (ERP default)' },
  { id: 'mon-fri-9-17', label: 'Mon–Fri · 09:00–17:00' },
  { id: 'mon-fri-8-17', label: 'Mon–Fri · 08:00–17:00' },
  { id: '24-7', label: '24×7 (SLA counts all hours)' },
];

const PERMISSION_MATRIX: { role: string; caps: string }[] = [
  { role: 'IT Administrator', caps: 'Full module administration, all settings, security data' },
  { role: 'Service Desk Agent', caps: 'Tickets: assign, work, resolve; knowledge drafts; requests' },
  { role: 'IT Manager', caps: 'Dashboards, approvals, changes, budget, projects' },
  { role: 'Project Manager', caps: 'IT projects workspace, tasks, milestones' },
  { role: 'Asset Manager', caps: 'IT asset register and licences' },
  { role: 'System Administrator', caps: 'Integrations, settings, CMDB' },
  { role: 'Security Analyst', caps: 'Security incidents, vulnerabilities, backups, certificates' },
  { role: 'Security Administrator', caps: 'Everything an analyst sees + policies and access reviews' },
  { role: 'Budget Approver', caps: 'My Budget approvals and threshold alerts' },
  { role: 'Employee', caps: 'Own tickets, IT requests via catalogue, own notifications' },
  { role: 'Auditor', caps: 'Read-only reports and audit history' },
];

export default function SettingsView(): React.ReactElement {
  const it = useIt();
  const [tab, setTab] = useState<'general' | 'sla' | 'catalog' | 'permissions'>('general');

  return (
    <div>
      <div style={{ display: 'flex', gap: 4, marginBottom: 12 }}>
        {([['general', 'General'], ['sla', 'SLA Policies'], ['catalog', 'Categories & Format'], ['permissions', 'Permissions']] as const).map(([id, label]) => (
          <button key={id} className={`btn-sm ${tab === id ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {tab === 'general' && <GeneralSettings />}
      {tab === 'sla' && <SlaSettings />}
      {tab === 'catalog' && <CatalogSettings />}
      {tab === 'permissions' && <PermissionsSettings />}
    </div>
  );
}

/* ═══════════════ General ═══════════════ */
function GeneralSettings(): React.ReactElement {
  const it = useIt();
  const [deptName, setDeptName, deptLoaded] = useItSetting('deptName', 'Information Technology');
  const [tz, setTz] = useItSetting('timezone', 'Asia/Dubai');
  const [hours, setHours] = useItSetting('businessHours', 'sun-thu-8-16');
  const [currency, setCurrency] = useItSetting('currency', 'AED');
  const [ticketPrefix, setTicketPrefix] = useItSetting('ticketPrefix', 'TKT');
  const [problemPrefix, setProblemPrefix] = useItSetting('problemPrefix', 'PRB');
  const [changePrefix, setChangePrefix] = useItSetting('changePrefix', 'CHG');
  const [autoAssign, setAutoAssign] = useItSetting('autoAssign', 'on');
  const [saved, setSaved] = useState<string>('');

  const saveAll = () => {
    // setters above persist on every change (useItSetting); record the moment
    setSaved(`Saved ${today()} ${new Date().toLocaleTimeString()}`);
    it.audit('IT settings updated', 'it_settings', 'general', `${deptName}, ${tz}, ${hours}, ${currency}`);
  };

  return (
    <div className="card" style={{ padding: 14, maxWidth: 620 }}>
      <strong style={{ fontSize: 12 }}>General</strong>
      <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '8px 14px', marginTop: 10, alignItems: 'center' }}>
        <label style={{ fontSize: 12 }}>Department name</label>
        <input className="form-input" value={deptName} onChange={e => setDeptName(e.target.value)} style={{ fontSize: 12 }} />
        <label style={{ fontSize: 12 }}>Default timezone</label>
        <input className="form-input" value={tz} onChange={e => setTz(e.target.value)} style={{ fontSize: 12 }} />
        <label style={{ fontSize: 12 }}>Business calendar</label>
        <select className="form-select" value={hours} onChange={e => setHours(e.target.value)} style={{ fontSize: 12 }}>
          {BUSINESS_HOURS_PRESETS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
        <label style={{ fontSize: 12 }}>Currency</label>
        <input className="form-input" value={currency} onChange={e => setCurrency(e.target.value)} style={{ fontSize: 12 }} />
        <label style={{ fontSize: 12 }}>Ticket reference prefix</label>
        <input className="form-input" value={ticketPrefix} onChange={e => setTicketPrefix(e.target.value)} style={{ fontSize: 12 }} />
        <label style={{ fontSize: 12 }}>Problem reference prefix</label>
        <input className="form-input" value={problemPrefix} onChange={e => setProblemPrefix(e.target.value)} style={{ fontSize: 12 }} />
        <label style={{ fontSize: 12 }}>Change reference prefix</label>
        <input className="form-input" value={changePrefix} onChange={e => setChangePrefix(e.target.value)} style={{ fontSize: 12 }} />
        <label style={{ fontSize: 12 }} htmlFor="it-auto-assign">New tickets</label>
        <select id="it-auto-assign" className="form-select" value={autoAssign} onChange={e => setAutoAssign(e.target.value)} style={{ fontSize: 12 }}>
          <option value="on">Assign to the technician with the fewest open tickets</option>
          <option value="off">Leave unassigned for the help desk to pick</option>
        </select>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'center' }}>
        <button className="btn-primary" onClick={saveAll} disabled={!it.isItAdmin} title={it.isItAdmin ? '' : 'Administrator only'}>Save Settings</button>
        {saved && <span style={{ fontSize: 12, color: '#1F6E43' }}>{saved}</span>}
        {!it.isItAdmin && <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>View — editing requires the IT administrator role.</span>}
      </div>
      {deptLoaded && <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 6 }}>Setting keys live in the it_settings table; business hours drive SLA deadline calculations.</div>}
    </div>
  );
}

/* ═══════════════ SLA policies ═══════════════ */
function SlaSettings(): React.ReactElement {
  const it = useIt();
  const ds = it.datasets.slaPolicies;
  const rows = ds.rows as ITSLAPolicy[];
  const [editId, setEditId] = useState<string | null>(null);

  return (
    <div>
      <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 10 }}>
        Priority-based response/resolution targets. businessHoursOnly=1 walks deadlines through the configured business calendar (non-working hours paused).
      </div>
      <div className="card" style={{ padding: 14, maxWidth: 760 }}>
        <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
            <th style={thStyle}>Policy</th><th style={thStyle}>Priority</th><th style={{ ...thStyle, textAlign: 'center' }}>Respond (h)</th>
            <th style={{ ...thStyle, textAlign: 'center' }}>Resolve (h)</th><th style={{ ...thStyle, textAlign: 'center' }}>Business hours</th>
            <th style={{ ...thStyle, textAlign: 'center' }}>Warning %</th><th style={{ ...thStyle, textAlign: 'center' }}>Active</th>
          </tr></thead>
          <tbody>{rows.map(p => (
            <tr key={p.id} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ ...tdStyle, fontWeight: 600 }}>{p.name}</td>
              <td style={tdStyle}>{p.priority}</td>
              {editId === p.id && it.isItAdmin ? (
                <>
                  <td style={{ ...tdStyle, textAlign: 'center' }}><input type="number" step={0.5} className="form-input" style={{ width: 60, fontSize: 12, padding: '1px 4px' }} defaultValue={p.responseHours} onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n)) { ds.mutateField(p.id, { responseHours: n }); it.audit('SLA updated', 'it_sla_policies', p.name, `respond=${n}h`); } }} /></td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}><input type="number" step={0.5} className="form-input" style={{ width: 60, fontSize: 12, padding: '1px 4px' }} defaultValue={p.resolutionHours} onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n)) { ds.mutateField(p.id, { resolutionHours: n }); it.audit('SLA updated', 'it_sla_policies', p.name, `resolve=${n}h`); } }} /></td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}><input type="checkbox" checked={p.businessHoursOnly === 1} onChange={e => ds.mutateField(p.id, { businessHoursOnly: e.target.checked ? 1 : 0 })} /></td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}><input type="number" className="form-input" style={{ width: 50, fontSize: 12, padding: '1px 4px' }} defaultValue={p.warningPct} onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n)) ds.mutateField(p.id, { warningPct: n }); }} /></td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}><button className="btn-sm" style={{ fontSize: 12 }} onClick={() => setEditId(null)}>Done</button></td>
                </>
              ) : (
                <>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{p.responseHours}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{p.resolutionHours}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{p.businessHoursOnly === 1 ? 'Yes' : 'Calendar'}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{p.warningPct}%</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>
                    {it.isItAdmin ? (
                      <button className="btn-sm" style={{ fontSize: 12 }} onClick={() => setEditId(p.id)}>Edit</button>
                    ) : '—'}
                  </td>
                </>
              )}
            </tr>
          ))}</tbody>
        </table></div>
      </div>
    </div>
  );
}

/* ═══════════════ Categories & reference formats ═══════════════ */
function CatalogSettings(): React.ReactElement {
  const it = useIt();
  const items = it.datasets.catalogue.rows as { id: string; catalogueNo: string; name: string; owner: string; active: number }[];
  return (
    <div className="card" style={{ padding: 14 }}>
      <strong style={{ fontSize: 12 }}>Service Catalogue Items</strong>
      <div className="table-wrap" style={{ marginTop: 8 }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr style={{ background: 'var(--table-head)' }}>
          <th style={thStyle}>Item</th><th style={thStyle}>Owner</th><th style={{ ...thStyle, textAlign: 'center' }}>State</th>
        </tr></thead>
        <tbody>{items.map(i2 => (
          <tr key={i2.id} style={{ borderBottom: '1px solid var(--border)' }}>
            <td style={tdStyle}>{i2.catalogueNo} {i2.name}</td>
            <td style={tdStyle}>{i2.owner || '—'}</td>
            <td style={{ ...tdStyle, textAlign: 'center' }}>
              {it.isItAdmin ? (
                <button className="btn-sm" style={{ fontSize: 12 }} onClick={() => it.datasets.catalogue.mutateField(i2.id, { active: i2.active ? 0 : 1 })}>
                  {i2.active ? 'Active ✓' : 'Inactive'}
                </button>
              ) : (i2.active ? 'Active' : 'Inactive')}
            </td>
          </tr>
        ))}</tbody>
      </table></div>
      {items.length === 0 && <div style={{ fontSize: 12, color: 'var(--text-sub)', padding: 10 }}>Catalogue items are maintained under Tickets → Knowledge & Catalogue.</div>}
      <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 10 }}>
        Ticket categories, priorities and statuses are code-defined lists (IT_TICKET_TYPES / IT_PRIORITIES / IT_TICKET_STATUSES) shared across the module for consistency.
        Reference formats follow the general settings prefixes.
      </div>
    </div>
  );
}

/* ═══════════════ Permissions matrix ═══════════════ */
function PermissionsSettings(): React.ReactElement {
  const it = useIt();
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, alignItems: 'start' }}>
        <div className="card" style={{ padding: 14 }}>
          <strong style={{ fontSize: 12 }}>Module Permission Matrix</strong>
          <div style={{ fontSize: 12, color: 'var(--text-sub)', margin: '4px 0 10px' }}>Enforced server-side: security data is filtered at the API, not just hidden in the UI.</div>
          <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr style={{ background: 'var(--table-head)' }}><th style={thStyle}>Role</th><th style={thStyle}>Capabilities</th></tr></thead>
            <tbody>{PERMISSION_MATRIX.map(r => (
              <tr key={r.role} style={{ borderBottom: '1px solid var(--border)' }}>
                <td style={{ ...tdStyle, fontWeight: 600 }}>{r.role}</td>
                <td style={tdStyle}>{r.caps}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </div>
        <div>
          <div className="card" style={{ padding: 14, marginBottom: 12 }}>
            <strong style={{ fontSize: 12 }}>Your session</strong>
            <div style={{ fontSize: 12, marginTop: 6, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '3px 10px' }}>
              <span style={{ color: 'var(--text-sub)' }}>User:</span><span>{it.currentUser?.name || '—'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Role:</span><span>{it.currentUser?.role || '—'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Dept:</span><span>{it.currentUser?.dept || '—'}</span>
              <span style={{ color: 'var(--text-sub)' }}>IT admin:</span><span>{it.isItAdmin ? 'Yes' : 'No'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Security access:</span><span>{it.isSecurityRole ? 'Yes' : 'No (restricted)'}</span>
            </div>
          </div>
          <div className="card" style={{ padding: 14 }}>
            <strong style={{ fontSize: 12 }}>Integrations</strong>
            <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 4 }}>
              Connect Finance, Procurement, Identity (auth), Email, Monitoring, Backup, Endpoint management and vulnerability scanners under
              the Digital → Integrations register. Connection status is only ever set from recorded verification — a new integration stays
              "Not Configured" until its first successful recorded sync. Credentials are stored server-side and are never displayed in the UI or audit logs.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
