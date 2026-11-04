'use client';
import React, { useEffect, useMemo, useState } from 'react';
import {
  useDestination, Panel, EvBadge, Kpi, Toolbar, EmptyRow, Pager, usePaged,
  today, nowStr, NOTIFICATION_CATEGORIES, formatMoney, toNum, printReport, daysUntil,
} from './shared';
import type { DestinationSettings } from './shared';

type Tab = 'workflow' | 'finance' | 'notifications' | 'permissions' | 'governance' | 'system';

interface SettingDef {
  key: string;
  label: string;
  hint?: string;
  type: 'bool' | 'number' | 'text' | 'select';
  def: string;
  options?: string[];
  suffix?: string;
}

const WORKFLOW_SETTINGS: SettingDef[] = [
  { key: 'workflow.requireAfterPhotos', label: 'Require after-work photographs to close a work order', type: 'bool', def: 'true' },
  { key: 'workflow.requireChecklist', label: 'Require a completed checklist to close a work order', type: 'bool', def: 'true' },
  { key: 'workflow.requireInspection', label: 'Require inspection findings before closure', type: 'bool', def: 'true' },
  { key: 'workflow.requireSafety', label: 'Require safety verification for safety-relevant work', type: 'bool', def: 'true' },
  { key: 'workflow.requireSupervisor', label: 'Require supervisor approval before closure', type: 'bool', def: 'true' },
  { key: 'workflow.preventiveLeadDays', label: 'Generate preventive work ahead of due date', type: 'number', def: '7', suffix: 'days' },
  { key: 'workflow.defaultFrequency', label: 'Default preventive frequency', type: 'select', def: 'Monthly', options: ['Weekly', 'Monthly', 'Quarterly', 'Semi-Annual', 'Annual'] },
  { key: 'workflow.autoNumbering', label: 'Use automatic sequential reference numbers', type: 'bool', def: 'true' },
];

const SAFETY_SETTINGS: SettingDef[] = [
  { key: 'safety.warningEvidence', label: 'Require resolution evidence to close a warning', type: 'bool', def: 'true' },
  { key: 'safety.highReviewDays', label: 'Verification review window for high/critical warnings', type: 'number', def: '7', suffix: 'days' },
  { key: 'safety.incidentCapa', label: 'Require investigation findings and CAPA to close an incident', type: 'bool', def: 'true' },
  { key: 'safety.autoRestrict', label: 'Offer access restriction when a critical warning is raised', type: 'bool', def: 'true' },
  { key: 'safety.criticalNotify', label: 'Escalate critical warnings to high-priority notifications', type: 'bool', def: 'true' },
];

const THRESHOLD_SETTINGS: SettingDef[] = [
  { key: 'docs.expiryDays', label: 'Document expiry watch window', type: 'number', def: '30', suffix: 'days' },
  { key: 'docs.certDays', label: 'Ranger certification expiry watch window', type: 'number', def: '30', suffix: 'days' },
  { key: 'docs.inspectionDays', label: 'Inspection due watch window', type: 'number', def: '14', suffix: 'days' },
  { key: 'docs.autoVersion', label: 'Increment version on document replacement', type: 'bool', def: 'true' },
  { key: 'maintenance.overdueDays', label: 'Grace period before a work order is flagged overdue', type: 'number', def: '0', suffix: 'days' },
];

const FINANCE_SETTINGS: SettingDef[] = [
  { key: 'finance.alertWatch', label: 'Budget watch threshold', type: 'number', def: '75', suffix: '%' },
  { key: 'finance.alertHigh', label: 'Budget alert threshold', type: 'number', def: '90', suffix: '%' },
  { key: 'finance.alertCritical', label: 'Budget critical threshold', type: 'number', def: '100', suffix: '%' },
  { key: 'finance.requireInvoiceValidation', label: 'Require invoice validation before approval', type: 'bool', def: 'true' },
  { key: 'finance.duplicateInvoiceBlock', label: 'Block duplicate invoice numbers per vendor', type: 'bool', def: 'true' },
  { key: 'finance.varianceAlertPct', label: 'Invoice variance alert threshold', type: 'number', def: '10', suffix: '%' },
  { key: 'finance.approvalLimit', label: 'Financial approval limit per record', type: 'number', def: '50000', suffix: 'AED' },
  { key: 'finance.currency', label: 'Default currency', type: 'select', def: 'AED', options: ['AED', 'USD', 'EUR', 'SAR', 'OMR'] },
  { key: 'finance.reconcileOnApproval', label: 'Re-derive budget position after each financial approval', type: 'bool', def: 'true' },
];

const NOTIFY_SETTINGS: SettingDef[] = [
  { key: 'notify.channels', label: 'Delivery channels', type: 'select', def: 'In-app', options: ['In-app', 'In-app + email', 'In-app + SMS'] },
  { key: 'notify.digest', label: 'Summary digest', type: 'select', def: 'Daily', options: ['Off', 'Daily', 'Weekly'] },
  { key: 'notify.priorityOnly', label: 'Only notify on high priority exceptions', type: 'bool', def: 'false' },
];

const GOVERNANCE_SETTINGS: SettingDef[] = [
  { key: 'governance.sod', label: 'Enforce segregation of duties (creator cannot approve)', type: 'bool', def: 'true' },
  { key: 'governance.immutableApprovals', label: 'Keep approval rows immutable (append-only)', type: 'bool', def: 'true' },
  { key: 'governance.softDelete', label: 'Use soft delete for destinations and assets', type: 'bool', def: 'true' },
  { key: 'governance.auditRetentionYears', label: 'Audit retention period', type: 'number', def: '7', suffix: 'years' },
  { key: 'governance.destinationScope', label: 'Restrict staff to assigned destinations', type: 'bool', def: 'true' },
];

const ALL_GROUPS: { id: Tab; label: string }[] = [
  { id: 'workflow', label: 'Workflow' },
  { id: 'finance', label: 'Finance' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'permissions', label: 'Permissions' },
  { id: 'governance', label: 'Governance & audit' },
  { id: 'system', label: 'System' },
];

export default function SettingsView() {
  const ctx = useDestination();
  const d = ctx.datasets;
  const [tab, setTab] = useState<Tab>('workflow');
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [initialised, setInitialised] = useState(false);

  useEffect(() => {
    if (initialised || !d.settings.rows.length) return;
    const next: Record<string, string> = {};
    d.settings.rows.forEach(s => { next[s.key] = s.value; });
    setDraft(next);
    setInitialised(true);
  }, [d.settings.rows, initialised]);

  const getVal = (def: SettingDef): string =>
    draft[def.key] ?? d.settings.rows.find(s => s.key === def.key)?.value ?? def.def;
  const getBool = (def: SettingDef): boolean => getVal(def) === 'true';
  const getNum = (def: SettingDef): number => toNum(getVal(def));

  const setVal = (key: string, value: string) => setDraft(prev => ({ ...prev, [key]: value }));

  const persistGroup = (defs: SettingDef[], name: string) => {
    let changed = 0;
    defs.forEach(def => {
      const value = draft[def.key] ?? d.settings.rows.find(s => s.key === def.key)?.value ?? def.def;
      const existing = d.settings.rows.find(s => s.key === def.key);
      if (existing && existing.value === value) return;
      const row: DestinationSettings = {
        id: existing?.id || `DS-${def.key}`,
        key: def.key,
        value,
        updatedBy: ctx.currentUser?.name || '',
        updatedDate: nowStr(),
      };
      d.settings.setRows(prev => existing ? prev.map(s => s.id === row.id ? row : s) : [row, ...prev]);
      d.settings.pushRow(row);
      changed += 1;
    });
    if (!changed) { ctx.toast('No changes to save.'); return; }
    ctx.audit('Settings updated', 'destination_settings', name, `${changed} setting(s) changed`);
    ctx.notify('System', 'Destination settings updated', `${name}: ${changed} setting(s) changed by ${ctx.currentUser?.name || ''}.`, name, 'destination_settings');
    ctx.toast(`${changed} setting(s) saved.`);
  };

  const resetGroup = (defs: SettingDef[], name: string) => {
    const next = { ...draft };
    defs.forEach(x => { next[x.key] = x.def; });
    setDraft(next);
    ctx.toast(`${name} reset to defaults — press Save to apply.`);
  };

  const notifyCategories = (draft['notify.categories'] ?? d.settings.rows.find(s => s.key === 'notify.categories')?.value ?? NOTIFICATION_CATEGORIES.join(','))
    .split(',').map(x => x.trim()).filter(Boolean);
  const toggleCategory = (c: string) => {
    const set = new Set(notifyCategories);
    if (set.has(c)) set.delete(c); else set.add(c);
    setVal('notify.categories', Array.from(set).join(','));
  };

  const renderGroup = (defs: SettingDef[], groupName: string) => (
    <div>
      {defs.map(def => (
        <div key={def.key} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 0', borderBottom: '1px solid var(--border-color, #e2e8f0)' }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 11.5, fontWeight: 600 }}>{def.label}</div>
            {def.hint && <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{def.hint}</div>}
            <div style={{ fontSize: 9, color: 'var(--text-sub)', fontFamily: 'monospace' }}>{def.key}</div>
          </div>
          {def.type === 'bool' && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 10.5 }}>
              <input type="checkbox" checked={getBool(def)} onChange={e => setVal(def.key, e.target.checked ? 'true' : 'false')} />
              {getBool(def) ? 'Enabled' : 'Disabled'}
            </label>
          )}
          {def.type === 'number' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <input className="form-input" type="number" value={getVal(def)} onChange={e => setVal(def.key, e.target.value)} style={{ width: 100, textAlign: 'right' }} />
              <span style={{ fontSize: 10, color: 'var(--text-sub)' }}>{def.suffix}</span>
            </div>
          )}
          {def.type === 'text' && (
            <input className="form-input" value={getVal(def)} onChange={e => setVal(def.key, e.target.value)} style={{ width: 220 }} />
          )}
          {def.type === 'select' && (
            <select className="form-select" value={getVal(def)} onChange={e => setVal(def.key, e.target.value)} style={{ width: 160 }}>
              {(def.options || []).map(o => <option key={o} value={o}>{o}</option>)}
            </select>
          )}
        </div>
      ))}
      <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
        <button className="btn-submit" onClick={() => persistGroup(defs, groupName)}>Save {groupName.toLowerCase()}</button>
        <button className="btn-sm" onClick={() => resetGroup(defs, groupName)}>Reset to defaults</button>
      </div>
      <div style={{ fontSize: 9.5, color: 'var(--text-sub)', marginTop: 6 }}>
        Values are persisted in the ERP database (`destination_settings`) and applied by the module's workflow guards.
      </div>
    </div>
  );

  /* ── Governance: approvals + audit ── */
  const [approvalQ, setApprovalQ] = useState('');
  const [decisionFilter, setDecisionFilter] = useState('');
  const [auditQ, setAuditQ] = useState('');
  const [auditFrom, setAuditFrom] = useState('');
  const [auditTo, setAuditTo] = useState('');
  const { page: ap, size: asz, skip: askip, setPage: setAp } = usePaged(10);
  const { page: lp, size: lsz, skip: lskip, setPage: setLp } = usePaged(12);

  const approvals = useMemo(() => d.approvals.rows.filter(a =>
    (!approvalQ || `${a.approvalNo} ${a.destName} ${a.approver} ${a.comments}`.toLowerCase().includes(approvalQ.toLowerCase())) &&
    (!decisionFilter || a.decision === decisionFilter)
  ).sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || ''))), [d.approvals.rows, approvalQ, decisionFilter]);

  const auditRows = useMemo(() => d.auditLog.rows.filter(a =>
    (!auditQ || `${a.action} ${a.entity} ${a.entityId} ${a.user} ${a.details}`.toLowerCase().includes(auditQ.toLowerCase())) &&
    (!auditFrom || String(a.date || '') >= auditFrom) && (!auditTo || String(a.date || '').slice(0, 10) <= auditTo)
  ).sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))), [d.auditLog.rows, auditQ, auditFrom, auditTo]);

  const permissionRows: { area: string; allowed: boolean; note: string }[] = [
    { area: 'Create / edit destination records', allowed: ctx.isDestinationAdmin, note: 'Destination department roles' },
    { area: 'Approve workflow records', allowed: ctx.canApprove, note: 'Approver roles; segregation of duties enforced server-side' },
    { area: 'Financial approval & payments', allowed: ctx.canFinance, note: 'Finance roles only' },
    { area: 'Safety review & closure', allowed: ctx.canSafety, note: 'Safety roles only' },
    { area: 'Procurement / supplier linkage', allowed: ctx.canProcurement, note: 'Procurement roles only' },
    { area: 'Export reports & registers', allowed: true, note: 'All authenticated destination users' },
    { area: 'Configure module settings', allowed: ctx.isDestinationAdmin, note: 'Destination administration only' },
    { area: 'Delete records', allowed: ctx.isDestinationAdmin, note: 'Soft delete preferred; audit retained' },
  ];

  const counts: [string, number][] = [
    ['Destinations', d.destinations.rows.filter(x => !Number(x.softDeleted || 0)).length],
    ['Zones & facilities', d.zones.rows.length + d.facilities.rows.length],
    ['Destination assets', d.assets.rows.length],
    ['Maintenance requests', d.requests.rows.length],
    ['Work orders', d.workOrders.rows.length],
    ['Preventive schedules', d.schedules.rows.length],
    ['Inspections', d.inspections.rows.length],
    ['Modifications', d.modifications.rows.length],
    ['Budget lines', d.budgets.rows.length],
    ['Cost records', d.costs.rows.length],
    ['Invoices', d.invoices.rows.length],
    ['Warnings', d.warnings.rows.length],
    ['Incidents', d.incidents.rows.length],
    ['Fines', d.fines.rows.length],
    ['Contractor assignments', d.contractorAssignments.rows.length],
    ['Inventory usage', d.inventoryUsage.rows.length],
    ['Documents', d.documents.rows.length],
    ['Rangers', d.rangers.rows.length],
    ['Approvals', d.approvals.rows.length],
    ['Audit entries', d.auditLog.rows.length],
    ['Settings', d.settings.rows.length],
    ['Notifications', ctx.notifications.length],
    ['ERP stock items (shared)', (ctx.assets || []).length],
    ['ERP employees (shared)', (ctx.employees || []).length],
  ];

  const exportAudit = () => {
    printReport('Destination audit trail', `
      <div style="font-size:10px;margin-bottom:8px">${auditRows.length} entries · generated ${today()}</div>
      <table><thead><tr><th>Date</th><th>User</th><th>Action</th><th>Entity</th><th>Record</th><th>Details</th></tr></thead>
      <tbody>${auditRows.slice(0, 500).map(a => `<tr><td>${a.date}</td><td>${a.user}</td><td>${a.action}</td><td>${a.entity}</td><td>${a.entityId}</td><td>${a.details || ''}</td></tr>`).join('')}</tbody></table>
    `);
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Settings</h2>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>
            Workflow rules, financial thresholds, notification policy, permissions and the immutable governance trail.
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 8, marginTop: 10, marginBottom: 10 }}>
        <Kpi label="Configured settings" value={d.settings.rows.length} />
        <Kpi label="Approval decisions" value={d.approvals.rows.length} />
        <Kpi label="Audit entries" value={d.auditLog.rows.length} />
        <Kpi label="Unread alerts" value={ctx.notifications.filter(n => !n.read).length} warn />
        <Kpi label="Your role" value={ctx.currentUser?.role || '—'} />
      </div>

      <div style={{ display: 'flex', gap: 4, marginBottom: 8, flexWrap: 'wrap' }}>
        {ALL_GROUPS.map(g => (
          <button key={g.id} className="btn-sm" style={{ background: tab === g.id ? 'var(--primary, #006B97)' : undefined, color: tab === g.id ? '#fff' : undefined }}
            onClick={() => setTab(g.id)}>{g.label}</button>
        ))}
      </div>

      {tab === 'workflow' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', gap: 10 }}>
          <Panel title="Maintenance workflow">{renderGroup(WORKFLOW_SETTINGS, 'Maintenance workflow')}</Panel>
          <Panel title="Safety & incidents">{renderGroup(SAFETY_SETTINGS, 'Safety settings')}</Panel>
          <Panel title="Expiry thresholds">{renderGroup(THRESHOLD_SETTINGS, 'Thresholds')}</Panel>
        </div>
      )}

      {tab === 'finance' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', gap: 10 }}>
          <Panel title="Financial controls & thresholds">{renderGroup(FINANCE_SETTINGS, 'Finance settings')}</Panel>
          <Panel title="Live financial posture">
            {[
              ['Allocation', d.budgets.rows.reduce((s, b) => s + toNum(b.revised || b.planned), 0)],
              ['Committed', d.budgets.rows.reduce((s, b) => s + toNum(b.committed), 0)],
              ['Actual', d.budgets.rows.reduce((s, b) => s + toNum(b.actual), 0)],
              ['Paid', d.budgets.rows.reduce((s, b) => s + toNum(b.paid), 0)],
              ['Outstanding payable', d.invoices.rows.reduce((s, i) => s + Math.max(0, toNum(i.amount) - toNum(i.paidAmount)), 0)],
              ['Unapproved costs', d.costs.rows.filter(c => !c.approvedBy).length],
              ['Invoices awaiting validation', d.invoices.rows.filter(i => i.status === 'Pending').length],
            ].map(([label, value], i) => (
              <div key={String(label)} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, padding: '4px 0', borderBottom: '1px solid var(--border-color, #e2e8f0)' }}>
                <span>{label}</span><strong>{i < 5 ? formatMoney(toNum(value)) : value}</strong>
              </div>
            ))}
            <div style={{ fontSize: 9.5, color: 'var(--text-sub)', marginTop: 6 }}>
              Thresholds above drive the 75/90/100% alerts in My Budget and Finance. They do not alter ledger values.
            </div>
          </Panel>
        </div>
      )}

      {tab === 'notifications' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', gap: 10 }}>
          <Panel title="Delivery policy">{renderGroup(NOTIFY_SETTINGS, 'Notification policy')}</Panel>
          <Panel title="Categories">
            <div style={{ fontSize: 10.5, color: 'var(--text-sub)', marginBottom: 6 }}>Disable a category to stop new notifications of that type. Existing alerts are retained for audit.</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {NOTIFICATION_CATEGORIES.map(c => {
                const on = notifyCategories.includes(c);
                return (
                  <label key={c} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10.5, padding: '3px 8px', border: `1px solid ${on ? '#006B97' : 'var(--border-color, #e2e8f0)'}`, borderRadius: 12, cursor: 'pointer', background: on ? 'rgba(43,108,176,0.08)' : undefined }}>
                    <input type="checkbox" checked={on} onChange={() => toggleCategory(c)} style={{ display: 'none' }} />
                    {on ? '✓' : '＋'} {c}
                  </label>
                );
              })}
            </div>
            <button className="btn-submit" style={{ marginTop: 10 }} onClick={() => persistGroup([{ key: 'notify.categories', label: 'Notification categories', type: 'text', def: NOTIFICATION_CATEGORIES.join(',') }], 'Notification categories')}>Save categories</button>
          </Panel>
        </div>
      )}

      {tab === 'permissions' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(340px,1fr))', gap: 10 }}>
          <Panel title="Your permissions">
            <div style={{ fontSize: 10.5, marginBottom: 8 }}>
              Signed in as <strong>{ctx.currentUser?.name || '—'}</strong> ({ctx.currentUser?.role || '—'}, {ctx.currentUser?.dept || '—'}).
              Permissions mirror the server checks in `/api/destination`; the server remains the authority.
            </div>
            {permissionRows.map(p => (
              <div key={p.area} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '5px 0', borderBottom: '1px solid var(--border-color, #e2e8f0)' }}>
                <span style={{ flex: 1, fontSize: 11 }}>{p.area}<div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{p.note}</div></span>
                <EvBadge s={p.allowed ? 'Available' : 'Restricted'} />
              </div>
            ))}
          </Panel>
          <Panel title="Role model">
            <div style={{ fontSize: 10.5 }}>
              <strong>Approvers:</strong> Super Admin, Manager, Department Head, Destination Administrator/Manager, Regional Manager, Maintenance Manager, Safety Officer, Finance Manager.<br /><br />
              <strong>Finance authority:</strong> Super Admin, Manager, Destination Administrator, Finance Manager, Finance Officer, Accountant.<br /><br />
              <strong>Safety authority:</strong> Super Admin, Manager, Destination Administrator, Safety Officer, Field Supervisor, Ranger.<br /><br />
              <strong>Segregation of duties:</strong> the creator/owner of a record cannot approve it. Enforced in the UI and re-checked on the server before any decision is written.
            </div>
          </Panel>
          <Panel title="Destination-level access">
            <div style={{ fontSize: 10.5 }}>
              Destination records carry a destination reference. Staff assigned to a destination (ranger teams, managers) operate
              against those destination identifiers. The module never widens access beyond the authenticated ERP session, and
              every record is fetched through the authenticated `/api/data` endpoint.
            </div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 8 }}>
              Destination scoping is configured in the ERP access model. This module enforces the record-level references and the approval gates.
            </div>
          </Panel>
        </div>
      )}

      {tab === 'governance' && (
        <div>
          <Panel title="Governance policy">{renderGroup(GOVERNANCE_SETTINGS, 'Governance policy')}</Panel>
          <div style={{ height: 10 }} />

          <div className="card" style={{ padding: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
              <strong style={{ fontSize: 12 }}>Approval register ({approvals.length})</strong>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="btn-sm" onClick={() => ctx.exportCsv('destination-approvals', approvals, a => ({
                  Approval: a.approvalNo, Destination: a.destName, Approver: a.approver, Role: a.approverRole,
                  Decision: a.decision, From: a.previousStatus, To: a.newStatus, Timestamp: a.timestamp, Comments: a.comments,
                }))}>Export CSV</button>
              </div>
            </div>
            <Toolbar>
              <input className="form-input" placeholder="Search approvals…" value={approvalQ} onChange={e => { setApprovalQ(e.target.value); setAp(0); }} style={{ minWidth: 200 }} />
              <select className="form-select" value={decisionFilter} onChange={e => { setDecisionFilter(e.target.value); setAp(0); }}>
                <option value="">All decisions</option>
                {['Approved', 'Rejected', 'Returned for Revision'].map(x => <option key={x} value={x}>{x}</option>)}
              </select>
            </Toolbar>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>{['Approval', 'Destination', 'Approver', 'Role', 'Decision', 'Transition', 'When', 'Comments'].map(h => <th key={h} style={{ padding: 6, fontSize: 10, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
                <tbody>
                  {approvals.slice(askip, askip + asz).map(a => (
                    <tr key={a.id} style={{ borderTop: '1px solid var(--border-color, #e2e8f0)' }}>
                      <td style={{ padding: 6, fontSize: 10.5, fontWeight: 600 }}>{a.approvalNo || a.id}</td>
                      <td style={{ padding: 6, fontSize: 10.5 }}>{a.destName || '—'}</td>
                      <td style={{ padding: 6, fontSize: 10.5 }}>{a.approver}</td>
                      <td style={{ padding: 6, fontSize: 10.5 }}>{a.approverRole}</td>
                      <td style={{ padding: 6 }}><EvBadge s={a.decision} /></td>
                      <td style={{ padding: 6, fontSize: 10 }}>{a.previousStatus || '—'} → {a.newStatus || '—'}</td>
                      <td style={{ padding: 6, fontSize: 10 }}>{a.timestamp}</td>
                      <td style={{ padding: 6, fontSize: 10, color: 'var(--text-sub)', maxWidth: 220 }}>{a.comments || '—'}</td>
                    </tr>
                  ))}
                  {!approvals.length && <EmptyRow colSpan={8} msg="No approval decisions recorded yet." />}
                </tbody>
              </table>
            </div>
            <Pager page={ap} size={asz} total={approvals.length} setPage={setAp} />
          </div>

          <div style={{ height: 10 }} />
          <div className="card" style={{ padding: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
              <strong style={{ fontSize: 12 }}>Audit trail ({auditRows.length})</strong>
              <button className="btn-sm" onClick={exportAudit}>Print audit report</button>
            </div>
            <Toolbar>
              <input className="form-input" placeholder="Search audit trail…" value={auditQ} onChange={e => { setAuditQ(e.target.value); setLp(0); }} style={{ minWidth: 220 }} />
              <input className="form-input" type="date" value={auditFrom} onChange={e => { setAuditFrom(e.target.value); setLp(0); }} title="From" />
              <input className="form-input" type="date" value={auditTo} onChange={e => { setAuditTo(e.target.value); setLp(0); }} title="To" />
            </Toolbar>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>{['When', 'User', 'Action', 'Entity', 'Record', 'Details'].map(h => <th key={h} style={{ padding: 6, fontSize: 10, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
                <tbody>
                  {auditRows.slice(lskip, lskip + lsz).map(a => (
                    <tr key={a.id} style={{ borderTop: '1px solid var(--border-color, #e2e8f0)' }}>
                      <td style={{ padding: 6, fontSize: 10 }}>{a.date}</td>
                      <td style={{ padding: 6, fontSize: 10.5 }}>{a.user}</td>
                      <td style={{ padding: 6, fontSize: 10.5, fontWeight: 600 }}>{a.action}</td>
                      <td style={{ padding: 6, fontSize: 10 }}>{a.entity}</td>
                      <td style={{ padding: 6, fontSize: 10, fontFamily: 'monospace' }}>{a.entityId}</td>
                      <td style={{ padding: 6, fontSize: 10, color: 'var(--text-sub)' }}>{a.details || '—'}</td>
                    </tr>
                  ))}
                  {!auditRows.length && <EmptyRow colSpan={6} msg="No audit entries match the filters." />}
                </tbody>
              </table>
            </div>
            <Pager page={lp} size={lsz} total={auditRows.length} setPage={setLp} />
            <div style={{ fontSize: 9.5, color: 'var(--text-sub)', marginTop: 4 }}>
              Audit rows are append-only. Retention is {getNum(GOVERNANCE_SETTINGS[3])} year(s) per policy above.
            </div>
          </div>
        </div>
      )}

      {tab === 'system' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))', gap: 10 }}>
          <Panel title="Record inventory">
            {counts.map(([label, value]) => (
              <div key={label} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, padding: '3px 0', borderBottom: '1px solid var(--border-color, #e2e8f0)' }}>
                <span>{label}</span><strong>{value}</strong>
              </div>
            ))}
          </Panel>
          <Panel title="Schema & storage">
            <div style={{ fontSize: 10.5 }}>
              All destination tables are created and upgraded automatically on database open (`ensureDestinationSchema`).
              Data is persisted in the shared ERP SQLite database, not browser storage. Soft-deleted records are excluded
              from operational views but retained for audit.
            </div>
            <div style={{ marginTop: 8, fontSize: 10.5 }}>
              <div>• 19 modules share one server data service (`/api/data`).</div>
              <div>• Approvals use a dedicated server endpoint with role and SoD enforcement.</div>
              <div>• Document binaries stay in secure storage; only metadata and references are in the database.</div>
              <div>• Shared registers (employees, suppliers, assets, inventory) are read from the core ERP and never duplicated.</div>
            </div>
            <div style={{ marginTop: 10, fontSize: 10.5 }}>
              <div>Destinations created: {d.destinations.rows.length}</div>
              <div>Last record update: {(() => {
                const dates = [...d.destinations.rows, ...d.workOrders.rows, ...d.warnings.rows].map(x => String((x as { updatedDate?: string }).updatedDate || '')).filter(Boolean).sort();
                return dates[dates.length - 1] || '—';
              })()}</div>
            </div>
          </Panel>
          <Panel title="Data quality checks">
            {(() => {
              const checks: { label: string; count: number; view: 'destinations' | 'maintenance' | 'finance' | 'warnings' | 'incidents' | 'documents' }[] = [
                { label: 'Destinations without a manager', count: d.destinations.rows.filter(x => !x.manager && !Number(x.softDeleted || 0)).length, view: 'destinations' },
                { label: 'Open work orders without an assignee', count: d.workOrders.rows.filter(w => !w.assignedTo && !['Closed', 'Cancelled'].includes(w.status)).length, view: 'maintenance' },
                { label: 'Approved costs not linked to a budget line', count: d.costs.rows.filter(c => c.approvedBy && !d.budgets.rows.some(b => b.destId === c.destId && b.category === c.category)).length, view: 'finance' },
                { label: 'Active warnings without an owner', count: d.warnings.rows.filter(w => !w.responsibleManager && !['Resolved', 'Closed', 'Rejected'].includes(w.status)).length, view: 'warnings' },
                { label: 'Open incidents without corrective actions', count: d.incidents.rows.filter(i => !i.correctiveActions && i.status !== 'Closed').length, view: 'incidents' },
                { label: 'Documents expiring within 30 days', count: d.documents.rows.filter(x => x.expiryDate && (daysUntil(x.expiryDate) ?? 999) <= 30).length, view: 'documents' },
              ];
              return checks.map(c => (
                <div key={c.label} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 10.5, padding: '4px 0', borderBottom: '1px solid var(--border-color, #e2e8f0)' }}>
                  <span style={{ flex: 1 }}>{c.label}</span>
                  <strong style={{ color: c.count ? '#A32A22' : '#2E6B4F' }}>{c.count}</strong>
                  {c.count > 0 && <button className="btn-sm" onClick={() => ctx.goto(c.view)}>Review</button>}
                </div>
              ));
            })()}
          </Panel>
        </div>
      )}
    </div>
  );
}
