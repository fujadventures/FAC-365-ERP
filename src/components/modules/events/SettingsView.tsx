/*
 * Event module settings — persisted one row per key in `event_settings`
 * (key/value), so every administrator sees the same configuration. Only event
 * administrators may change values; everyone else sees a read-only view.
 */
'use client';
import React, { useEffect, useState } from 'react';
import { useEvents, useEventSetting, Kpi, Panel } from './shared';

interface SettingDef {
  key: string;
  label: string;
  hint: string;
  fallback: string;
  type?: 'text' | 'number' | 'select';
  options?: { value: string; label: string }[];
}

const SETTINGS: { group: string; items: SettingDef[] }[] = [
  {
    group: 'Organisation',
    items: [
      { key: 'org_name', label: 'Organisation name', hint: 'Shown on event documents and reports.', fallback: 'Desert Group' },
      { key: 'event_code_prefix', label: 'Event code prefix', hint: 'Prefix used when generating event codes.', fallback: 'EV' },
      { key: 'default_currency', label: 'Default currency', hint: 'Currency label used across budgets and expenses.', fallback: 'AED', type: 'select', options: ['AED', 'USD', 'EUR', 'GBP', 'SAR'].map(v => ({ value: v, label: v })) },
      { key: 'timezone', label: 'Default timezone', hint: 'Applied to new events and run sheets.', fallback: 'Asia/Dubai' },
      { key: 'fiscal_year_start', label: 'Fiscal year start (MM-DD)', hint: 'Used for department budget reporting.', fallback: '01-01' },
    ],
  },
  {
    group: 'Scheduling defaults',
    items: [
      { key: 'default_start_time', label: 'Default start time', hint: 'Pre-filled on new events.', fallback: '09:00' },
      { key: 'default_end_time', label: 'Default end time', hint: 'Pre-filled on new events.', fallback: '17:00' },
      { key: 'reminder_days', label: 'Milestone reminder (days)', hint: 'Advance warning window for upcoming milestones.', fallback: '7', type: 'number' },
      { key: 'auto_archive_days', label: 'Auto-archive after (days)', hint: 'Suggested archive age for closed events.', fallback: '180', type: 'number' },
    ],
  },
  {
    group: 'Controls & compliance',
    items: [
      { key: 'approval_threshold', label: 'Approval threshold (AED)', hint: 'Budget value above which senior approval is expected.', fallback: '50000', type: 'number' },
      { key: 'lpo_threshold', label: 'LPO threshold (AED)', hint: 'A purchase above this value must be committed through an LPO, never split into smaller advances.', fallback: '1000', type: 'number' },
      { key: 'budget_warning_pct', label: 'Budget warning threshold (%)', hint: 'Warn when committed spend exceeds this share of plan.', fallback: '90', type: 'number' },
      { key: 'require_permits', label: 'Require approved permits before execution', hint: 'Blocks execution readiness while permits are outstanding.', fallback: 'Yes', type: 'select', options: ['Yes', 'No'].map(v => ({ value: v, label: v })) },
      { key: 'require_safety_checklist', label: 'Require completed safety checklist', hint: 'Mandatory pre-event safety sign-off.', fallback: 'Yes', type: 'select', options: ['Yes', 'No'].map(v => ({ value: v, label: v })) },
      { key: 'procurement_budget_check', label: 'Enforce budget check on purchase requests', hint: 'Rejects requests that exceed the available budget line.', fallback: 'Yes', type: 'select', options: ['Yes', 'No'].map(v => ({ value: v, label: v })) },
      { key: 'risk_matrix', label: 'Risk matrix', hint: 'Likelihood × impact scale used by the risk register.', fallback: '5x5', type: 'select', options: ['5x5', '4x4', '3x3'].map(v => ({ value: v, label: v })) },
    ],
  },
  {
    group: 'Communication',
    items: [
      { key: 'notification_email', label: 'Notifications mailbox', hint: 'Team mailbox recorded for outbound notification routing.', fallback: 'events@desertgroup.ae' },
      { key: 'feedback_survey_url', label: 'Feedback survey URL', hint: 'Link included in post-event communication.', fallback: '' },
      { key: 'sponsor_default_tier', label: 'Default sponsor tier', hint: 'Pre-selected tier for new sponsors.', fallback: 'Gold', type: 'select', options: ['Platinum', 'Gold', 'Silver', 'Bronze', 'Supporting', 'Custom'].map(v => ({ value: v, label: v })) },
    ],
  },
];

function SettingField({ def, readOnly }: { def: SettingDef; readOnly: boolean }) {
  const ctx = useEvents();
  const [value, save, loaded] = useEventSetting(def.key, def.fallback);
  const [draft, setDraft] = useState(value);

  useEffect(() => { setDraft(value); }, [value]);

  const dirty = draft !== value;
  const commit = () => {
    if (!ctx.isEventsAdmin) { ctx.toast('Only event administrators can change settings.'); return; }
    save(draft);
    ctx.audit('Setting updated', 'event_settings', def.key, `${def.label}: ${draft || '(empty)'}`);
    ctx.toast(`${def.label} saved.`);
  };

  return (
    <div className="form-group" style={{ marginBottom: 12 }}>
      <label className="form-label">{def.label}</label>
      <div style={{ display: 'flex', gap: 6 }}>
        {def.type === 'select' ? (
          <select className="form-select" style={{ flex: 1 }} value={draft} disabled={readOnly} onChange={e => setDraft(e.target.value)}>
            {(def.options || []).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        ) : (
          <input className="form-input" style={{ flex: 1 }} type={def.type === 'number' ? 'number' : 'text'}
            value={draft} disabled={readOnly} onChange={e => setDraft(e.target.value)} />
        )}
        {!readOnly && (
          <button className="btn-sm" style={{ background: dirty ? 'var(--ocean-blue)' : 'var(--input-bg)', color: dirty ? '#fff' : 'var(--text-sub)', minWidth: 64 }}
            disabled={!loaded || !dirty} onClick={commit}>Save</button>
        )}
      </div>
      <div style={{ fontSize: 9.5, color: 'var(--text-sub)', marginTop: 3 }}>{def.hint}{!loaded ? ' · loading…' : ''}</div>
    </div>
  );
}

export default function SettingsView() {
  const ctx = useEvents();
  const readOnly = !ctx.isEventsAdmin;
  const auditCounts: Record<string, number> = {
    Events: ctx.datasets.events.rows.length,
    Requests: ctx.datasets.requests.rows.length,
    Venues: ctx.datasets.venues.rows.length,
    Vendors: ctx.datasets.vendors.rows.length,
    Resources: ctx.datasets.resources.rows.length,
    Budgets: ctx.datasets.budgets.rows.length,
    Expenses: ctx.datasets.expenses.rows.length,
    Sponsors: ctx.datasets.sponsors.rows.length,
    Risks: ctx.datasets.risks.rows.length,
    Incidents: ctx.datasets.incidents.rows.length,
    Documents: ctx.datasets.documents.rows.length,
    Evaluations: ctx.datasets.evaluations.rows.length,
  };

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Event Management Settings</div>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>
            Module configuration is stored centrally in <code>event_settings</code> and shared by every user.
            {readOnly ? ' You have read-only access.' : ''}
          </div>
        </div>
      </div>

      <div className="stat-grid-4" style={{ marginBottom: 12 }}>
        <Kpi label="Configured values" value={SETTINGS.reduce((s, g) => s + g.items.length, 0)} />
        <Kpi label="Events" value={auditCounts.Events || 0} />
        <Kpi label="Budget lines" value={auditCounts.Budgets || 0} />
        <Kpi label="Expenses" value={auditCounts.Expenses || 0} />
        <Kpi label="Risks" value={auditCounts.Risks || 0} />
        <Kpi label="Documents" value={auditCounts.Documents || 0} />
      </div>

      {readOnly && (
        <div className="badge badge-gold" style={{ display: 'block', padding: 8, marginBottom: 10 }}>
          Read-only: only Super Admin, Manager, Event Manager or Events department users can edit module settings.
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', gap: 12 }}>
        {SETTINGS.map(group => (
          <Panel key={group.group} title={group.group}>
            {group.items.map(def => <SettingField key={def.key} def={def} readOnly={readOnly} />)}
          </Panel>
        ))}

        <Panel title="Data footprint">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 11 }}>
            {Object.entries(auditCounts).map(([k, v]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', padding: '3px 0' }}>
                <span style={{ color: 'var(--text-sub)' }}>{k}</span><strong>{v}</strong>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 8 }}>
            All Event Management datasets are stored in the shared ERP database (`data/erp.db`) through `/api/data`.
            No duplicate employee, vendor, asset or user records are created by this module.
          </div>
        </Panel>

        <Panel title="Governance">
          <ul style={{ fontSize: 10.5, color: 'var(--text-sub)', lineHeight: 1.8, margin: '0 0 0 16px' }}>
            <li>Approval decisions are server-enforced and recorded immutably.</li>
            <li>Segregation of duties blocks self-approval on every record type.</li>
            <li>Significant records use soft delete and retain their history.</li>
            <li>Every configuration change is written to the event audit log.</li>
            <li>Module changes never alter Finance, HR, IT or Marketing records.</li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}
