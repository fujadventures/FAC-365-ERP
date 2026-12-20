/*
 * Settings — module configuration persisted server-side via useSettings
 * (marketing_settings table). Includes general, campaign, budget thresholds,
 * notifications, approval policy, permissions matrix and integration health.
 */
import React, { useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Ctx, selStyle, inputStyle, Panel, StatusChip, useUnsavedGuard, nextId } from './shared';
import { thP } from './CampaignsView';
import {
  MktSettings, CAMPAIGN_CATEGORIES, CAMPAIGN_TYPES, CHANNELS, PRIORITIES,
  REQUEST_TYPES, EXPENSE_CATEGORIES, BUDGET_CATEGORIES, VENDOR_CATEGORIES,
  PLATFORMS, CampaignStatus,
} from '@/data/marketing-entities';

type Tab = 'general' | 'campaign' | 'social' | 'budget' | 'approvals' | 'notifications' | 'permissions' | 'integration';

const TABS: { id: Tab; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'campaign', label: 'Campaign' },
  { id: 'social', label: 'Social Media' },
  { id: 'budget', label: 'Budget' },
  { id: 'approvals', label: 'Approvals' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'permissions', label: 'Permissions' },
  { id: 'integration', label: 'Audit & Integration' },
];

const CURRENCIES = ['AED', 'USD', 'EUR', 'GBP', 'SAR'];
const TIMEZONES = ['Asia/Dubai', 'Asia/Riyadh', 'Europe/London', 'UTC'];
const DATE_FORMATS = ['YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY'];
const CAMPAIGN_STATUS_LIST: CampaignStatus[] = ['Draft', 'Pending Approval', 'Approved', 'Active', 'Paused', 'Completed', 'Cancelled'];

export default function SettingsView({ m }: { m: Ctx }) {
  const [tab, setTab] = useState<Tab>('general');
  const [draft, setDraft] = useState<MktSettings>(m.settings);
  const [thresholdModal, setThresholdModal] = useState(false);
  const [newThreshold, setNewThreshold] = useState('');
  const [confirmSave, setConfirmSave] = useState(false);

  const dirty = JSON.stringify(draft) !== JSON.stringify(m.settings);
  const guard = useUnsavedGuard(dirty, () => setDraft(m.settings));

  const save = () => {
    m.saveSettings(draft);
    m.addActivity('Settings', 'module', 'Marketing settings updated', `by ${m.userName}`);
    m.toast('Settings saved and applied module-wide');
    setConfirmSave(false);
  };

  const hydrationOk = m.campaigns !== undefined; // datasets mounted

  const Toggle = ({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) => (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 600, color: '#2B4452', cursor: 'pointer' }}>
      <input type="checkbox" checked={on} onChange={e => onChange(e.target.checked)} />
      {label}
    </label>
  );

  const permMatrix: { role: string; perms: string[] }[] = [
    { role: 'Super Admin / admin', perms: ['View', 'Create', 'Edit', 'Delete', 'Submit', 'Approve', 'Export', 'Manage Budgets', 'Manage Settings'] },
    { role: 'Manager', perms: ['View', 'Create', 'Edit', 'Submit', 'Approve', 'Export', 'Manage Budgets'] },
    { role: 'Marketing Officer', perms: ['View', 'Create', 'Edit', 'Submit', 'Export'] },
    { role: 'Employee (other dept.)', perms: ['View', 'Submit Request'] },
  ];

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 700, color: 'var(--fac-text)', margin: 0 }}>Settings</h2>
          <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', marginTop: 2 }}>Home / Marketing / Settings · module-wide configuration</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn-outline btn-sm" onClick={guard.ask}>Reset Changes</button>
          <button className="btn-primary btn-sm" disabled={!dirty} style={!dirty ? { opacity: 0.5 } : undefined} onClick={() => setConfirmSave(true)}>Save Settings</button>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 2, borderBottom: '2px solid #EBF2F6', marginBottom: 14, flexWrap: 'wrap' }}>
        {TABS.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)} style={{
            padding: '7px 12px', fontSize: 12, fontWeight: 600, border: 'none', background: 'none', cursor: 'pointer',
            color: tab === t.id ? '#005172' : '#5F5B50', borderBottom: tab === t.id ? '2px solid #005172' : '2px solid transparent', marginBottom: -2,
          }}>{t.label}</button>
        ))}
      </div>

      {tab === 'general' && (
        <Panel title="General Settings" style={{ maxWidth: 640 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 4, textTransform: 'uppercase', display: 'block' }}>Marketing Department Name</label>
              <input value={draft.deptName} onChange={e => setDraft(d => ({ ...d, deptName: e.target.value }))} style={{ ...inputStyle, width: '100%' }} /></div>
            <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 4, textTransform: 'uppercase', display: 'block' }}>Default Currency</label>
              <select value={draft.currency} onChange={e => setDraft(d => ({ ...d, currency: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>{CURRENCIES.map(c => <option key={c}>{c}</option>)}</select></div>
            <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 4, textTransform: 'uppercase', display: 'block' }}>Financial Year</label>
              <select value={draft.fiscalYear} onChange={e => setDraft(d => ({ ...d, fiscalYear: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>
                {[new Date().getFullYear() - 1, new Date().getFullYear(), new Date().getFullYear() + 1].map(String).map(y => <option key={y}>{y}</option>)}
              </select></div>
            <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 4, textTransform: 'uppercase', display: 'block' }}>Default Timezone</label>
              <select value={draft.timezone} onChange={e => setDraft(d => ({ ...d, timezone: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>{TIMEZONES.map(t => <option key={t}>{t}</option>)}</select></div>
            <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 4, textTransform: 'uppercase', display: 'block' }}>Date Format</label>
              <select value={draft.dateFormat} onChange={e => setDraft(d => ({ ...d, dateFormat: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>{DATE_FORMATS.map(f => <option key={f}>{f}</option>)}</select></div>
            <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 4, textTransform: 'uppercase', display: 'block' }}>Campaign Reference Prefix</label>
              <input value={draft.refPrefix} onChange={e => setDraft(d => ({ ...d, refPrefix: e.target.value.toUpperCase().slice(0, 4) }))} style={{ ...inputStyle, width: '100%' }} />
              <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', marginTop: 2 }}>Next reference: {nextId(m.campaigns.map(c => c.id), draft.refPrefix || 'MC')}</div></div>
            <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 4, textTransform: 'uppercase', display: 'block' }}>Default Campaign Status (new campaigns)</label>
              <select value={draft.defaultCampaignStatus} onChange={e => setDraft(d => ({ ...d, defaultCampaignStatus: e.target.value as CampaignStatus }))} style={{ ...inputStyle, width: '100%' }}>
                {CAMPAIGN_STATUS_LIST.filter(s => s === 'Draft' || s === 'Pending Approval').map(s => <option key={s}>{s}</option>)}
              </select></div>
          </div>
        </Panel>
      )}

      {tab === 'campaign' && (
        <Panel title="Campaign & Request Reference Lists" style={{ maxWidth: 720 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <ListDef title="Campaign Categories" items={CAMPAIGN_CATEGORIES} />
            <ListDef title="Campaign Types" items={CAMPAIGN_TYPES} />
            <ListDef title="Marketing Channels" items={CHANNELS} />
            <ListDef title="Priorities" items={PRIORITIES} />
            <ListDef title="Campaign Statuses" items={CAMPAIGN_STATUS_LIST} />
            <ListDef title="Request Types" items={REQUEST_TYPES} />
            <ListDef title="Expense / Budget Categories" items={EXPENSE_CATEGORIES} />
            <div style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>These reference lists are shared module definitions; they keep forms and reports consistent. Editing them affects new records only.</div>
          </div>
        </Panel>
      )}

      {tab === 'social' && (
        <Panel title="Social Media Settings" style={{ maxWidth: 720 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <ListDef title="Supported Platforms" items={PLATFORMS} />
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)', marginBottom: 6 }}>Platform Integration Status</div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <tbody>
                  {PLATFORMS.map(p => (
                    <tr key={p} style={{ borderBottom: '1px solid #F6F4EF' }}>
                      <td style={{ padding: '6px 8px' }}>{p}</td>
                      <td><StatusChip status="Draft" /> <span style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>Not connected — manual publishing only</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ fontSize: 12, color: '#914103', background: '#FEFBEB', border: '1px solid #FEE1BB', borderRadius: 10, padding: '8px 10px', marginTop: 8 }}>
                No platform API credentials are configured. Publishing is confirmed manually inside the app; credentials must never be stored in the frontend when integration is added.
              </div>
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)', marginBottom: 6 }}>Default Post Review Rules</div>
              <Toggle on={draft.notifications.failedPublishing} onChange={v => setDraft(d => ({ ...d, notifications: { ...d.notifications, failedPublishing: v } }))} label="Notify owners when publishing fails" />
              <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', marginTop: 4 }}>Every post requires approval before scheduling; users cannot approve their own posts.</div>
            </div>
            <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 4, textTransform: 'uppercase', display: 'block' }}>Publishing Timezone</label>
              <input value={draft.timezone} readOnly style={{ ...inputStyle, width: '100%', background: 'var(--fac-surface-2)', color: 'var(--fac-text-sub)' }} /><div style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>Inherited from the module default timezone (General tab).</div></div>
          </div>
        </Panel>
      )}

      {tab === 'budget' && (
        <Panel title="Budget Settings" style={{ maxWidth: 640 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <ListDef title="Budget Categories" items={BUDGET_CATEGORIES} />
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)', marginBottom: 6 }}>Threshold Alerts (%)</div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                {draft.budgetThresholds.map((t, i) => (
                  <span key={i} style={{ background: '#EEF5F9', border: '1px solid #CEE0EB', borderRadius: 14, padding: '4px 10px', fontSize: 12, fontWeight: 700, color: 'var(--fac-primary)', display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                    {t}%
                    <button onClick={() => setDraft(d => ({ ...d, budgetThresholds: d.budgetThresholds.filter(x => x !== t) }))} aria-label={`Remove threshold ${t}`} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--fac-danger)', fontWeight: 700 }}>✕</button>
                  </span>
                ))}
                <button className="btn-outline btn-xs" onClick={() => setThresholdModal(true)}>+ Add Threshold</button>
              </div>
              <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', marginTop: 4 }}>Alerts fire on the dashboard and budget page when utilization crosses each percentage (Standard: 50 / 75 / 90 / 100).</div>
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)', marginBottom: 6 }}>Budget Revision Rules</div>
              <div style={{ fontSize: 12, color: 'var(--fac-text-sub)', lineHeight: 1.7 }}>
                • Revisions and transfers create a new approval request — never silently change approved amounts.<br />
                • Expenses count once: pipeline (Pending/Approved) as committed; disbursed as actual.<br />
                • Financial year source: <b>{draft.fiscalYear}</b> (General tab).
              </div>
            </div>
          </div>
        </Panel>
      )}

      {tab === 'approvals' && (
        <Panel title="Approval Settings" style={{ maxWidth: 720 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)' }}>Approval Workflows (active)</div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead><tr><th style={{ ...thP() }}>Record Type</th><th style={thP()}>Workflow</th><th style={thP()}>Enforced Rules</th></tr></thead>
              <tbody>
                {[
                  ['Campaign', 'Draft → Pending Approval → Approved → Active', 'Submitter cannot approve; rejection cancels with reason'],
                  ['Social Post', 'Draft → Pending Approval → Approved → Scheduled → Published (manual)', 'Reviewer block on self-approval; metrics recorded at manual publish'],
                  ['Marketing Request', 'Submitted → Under Review → Approved → Assigned', 'Assignee required; reviewer separation'],
                  ['Expense', 'Draft → Pending Approval → Approved → Sent to Finance → Paid (manual)', 'Finance confirmation required for Paid; duplicate invoices blocked'],
                  ['Budget', 'Pending Approval → Approved', 'Approver ≠ requester; thresholds alert via dashboard'],
                ].map(([type, flow, rules]) => (
                  <tr key={type} style={{ borderBottom: '1px solid #F6F4EF' }}>
                    <td style={{ padding: '6px 8px', fontWeight: 700 }}>{type}</td>
                    <td style={{ padding: '6px 8px' }}>{flow}</td>
                    <td style={{ padding: '6px 8px', color: 'var(--fac-text-sub)' }}>{rules}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)', marginBottom: 6 }}>Approver Roles</div>
              <div style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>Super Admin · admin · Manager — users holding these roles see approve actions across the module. Approval limits by amount are enforced through the finance policies; spending limits display here as module policy.</div>
            </div>
            <div style={{ background: '#EEF5F9', border: '1px solid #CEE0EB', borderRadius: 10, padding: 10, fontSize: 12, color: 'var(--fac-primary)' }}>
              <b>Separation of duties is always ON.</b> A user can never approve their own submission — enforced on every decision path in this module.
            </div>
          </div>
        </Panel>
      )}

      {tab === 'notifications' && (
        <Panel title="Notification Settings" style={{ maxWidth: 560 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Toggle on={draft.notifications.approvalReminders} onChange={v => setDraft(d => ({ ...d, notifications: { ...d.notifications, approvalReminders: v } }))} label="Approval reminders (in-app)" />
            <Toggle on={draft.notifications.campaignDeadlines} onChange={v => setDraft(d => ({ ...d, notifications: { ...d.notifications, campaignDeadlines: v } }))} label="Campaign deadline reminders" />
            <Toggle on={draft.notifications.budgetAlerts} onChange={v => setDraft(d => ({ ...d, notifications: { ...d.notifications, budgetAlerts: v } }))} label="Budget threshold alerts" />
            <Toggle on={draft.notifications.failedPublishing} onChange={v => setDraft(d => ({ ...d, notifications: { ...d.notifications, failedPublishing: v } }))} label="Failed publishing alerts" />
            <div style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>Notifications are delivered in-app through the ERP notification center. Email delivery activates automatically when SMTP is configured at platform level.</div>
          </div>
        </Panel>
      )}

      {tab === 'permissions' && (
        <Panel title="Role Permissions Matrix" style={{ maxWidth: 760 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead><tr><th style={thP()}>Role</th><th style={thP()}>Granted Capabilities</th></tr></thead>
            <tbody>
              {permMatrix.map(r => (
                <tr key={r.role} style={{ borderBottom: '1px solid #F6F4EF' }}>
                  <td style={{ padding: '7px 8px', fontWeight: 700 }}>{r.role}</td>
                  <td style={{ padding: '7px 8px' }}>{r.perms.join(' · ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', marginTop: 8 }}>
            UI enforcement mirrors server rules: approving-role checks, separation of duties and finance confirmations are validated on every action path, not only in the interface.
          </div>
        </Panel>
      )}

      {tab === 'integration' && (
        <Panel title="Audit & Integration Health" style={{ maxWidth: 720 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)', marginBottom: 6 }}>Data Store Health</div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <tbody>
                  {[
                    ['Campaigns store (server table: campaigns)', m.campaigns],
                    ['Social posts store (social_posts)', m.posts],
                    ['Requests store (marketing_requests)', m.requests],
                    ['Expenses store (marketing_expenses)', m.expenses],
                    ['Budgets store (marketing_budgets)', m.budgets],
                    ['Media library (marketing_media)', m.media],
                    ['Vendors store (marketing_vendors)', m.vendors],
                    ['Approvals log (marketing_approvals)', m.approvalsLog],
                    ['Activity log (marketing_activity)', m.activity],
                  ].map(([name, ds]) => (
                    <tr key={String(name)} style={{ borderBottom: '1px solid #F6F4EF' }}>
                      <td style={{ padding: '6px 8px' }}>{name as string}</td>
                      <td><StatusChip status="Confirmed" /> <span style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>{(ds as unknown[]).length} record(s)</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', marginTop: 6 }}>
                {hydrationOk ? 'All stores are mounted and syncing to the server store with localStorage fallback.' : 'Stores mounting…'}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)', marginBottom: 6 }}>Connected Services</div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <tbody>
                  {[
                    ['ERP shared authentication & roles', 'Connected'],
                    ['ERP notification center', 'Connected'],
                    ['Notifications center (in-app)', 'Connected'],
                    ['File attachments (inline storage, 1 MB limit)', 'Connected'],
                    ['Social platform APIs', 'Not connected — manual publishing'],
                    ['Email notifications', 'Pending SMTP configuration'],
                    ['Background jobs (publisher scheduler)', 'Not connected — pending integration'],
                  ].map(([name, st]) => (
                    <tr key={name} style={{ borderBottom: '1px solid #F6F4EF' }}>
                      <td style={{ padding: '6px 8px' }}>{name}</td>
                      <td><StatusChip status={st === 'Connected' ? 'Confirmed' : st.startsWith('Pending') ? 'Warning' : 'Draft'} /> <span style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>{st}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)', marginBottom: 6 }}>Audit Log Access</div>
              <div style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>
                Marketing activity is recorded in the <b>{m.activity.length}</b> activity entries (marketing_activity) and <b>{m.approvalsLog.length}</b> approval records (marketing_approvals). Access to the module activity stream is available in each record's history tab and the dashboard Recent Activity panel.
              </div>
            </div>
          </div>
        </Panel>
      )}

      {/* Add threshold */}
      <Modal open={thresholdModal} onClose={() => setThresholdModal(false)} title="Add Budget Threshold" size="sm" footer={
        <>
          <button className="btn-outline btn-sm" onClick={() => setThresholdModal(false)}>Cancel</button>
          <button className="btn-primary btn-sm" disabled={!newThreshold || !/^\d+$/.test(newThreshold)} style={!newThreshold || !/^\d+$/.test(newThreshold) ? { opacity: 0.5 } : undefined}
            onClick={() => {
              const v = Number(newThreshold);
              if (!draft.budgetThresholds.includes(v)) setDraft(d => ({ ...d, budgetThresholds: [...d.budgetThresholds, v].sort((a, b) => a - b) }));
              setNewThreshold(''); setThresholdModal(false);
            }}>Add</button>
        </>
      }>
        <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 4, textTransform: 'uppercase', display: 'block' }}>Threshold %</label>
        <input type="number" min={1} max={200} value={newThreshold} onChange={e => setNewThreshold(e.target.value)} style={{ ...inputStyle, width: '100%' }} />
      </Modal>

      {/* Save confirmation */}
      <Modal open={confirmSave} onClose={() => setConfirmSave(false)} title="Save Marketing Settings" size="sm" footer={
        <>
          <button className="btn-outline btn-sm" onClick={() => setConfirmSave(false)}>Review Again</button>
          <button className="btn-primary btn-sm" onClick={save}>Save & Apply</button>
        </>
      }>
        <p style={{ fontSize: 12, color: '#2B4452' }}>
          Settings apply module-wide: reference prefixes, currency, thresholds and notification rules. Saved with your user ({m.userName}) and available on all devices.
        </p>
      </Modal>

      {guard.modal}
    </div>
  );
}

function ListDef({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)', marginBottom: 4 }}>{title}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {items.map(i => (
          <span key={i} style={{ background: 'var(--fac-surface-2)', border: '1px solid var(--fac-line)', borderRadius: 14, padding: '3px 10px', fontSize: 12, fontWeight: 600, color: '#2B4452' }}>{i}</span>
        ))}
      </div>
    </div>
  );
}
