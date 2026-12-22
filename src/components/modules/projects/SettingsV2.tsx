'use client';

import { useCallback, useEffect, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import Icon from '@/components/proto-v2/icons';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import { PROJECT_ROLE_LABELS } from '@/lib/project-workflow';
import { downloadReportTable } from '@/lib/report-export';
import { HOME, type Values } from './shared';

/*
 * Projects · Settings (06-Projects--settings.html), over /api/projects/settings.
 * Everyone in Projects reads it; only a Super Admin changes it. Extra stages and
 * their conditions stay in the full workflow editor (/projects/workflow).
 */

const ROLES = ['dept-manager', 'finance-reviewer', 'strategic-reviewer', 'final-approver'] as const;
const STAGES = [['stage1', 'Stage 1 approver'], ['stage2', 'Stage 2 approver'], ['stage3', 'Stage 3 approver']] as const;
const NUMBERS = { financeAbove: { label: 'Finance review above (AED)', max: 1e10 }, atRiskPct: { label: 'At risk when behind by (%)', max: 100 }, escalateDays: { label: 'Escalate overdue tasks after (days)', max: 365 } } as const;
type NumberKey = keyof typeof NUMBERS;

export default function SettingsV2() {
  const { currentUser } = useERP();
  const admin = currentUser?.role === 'Super Admin';
  const [saved, setSaved] = useState<Values | null>(null);
  const [values, setValues] = useState<Values>({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => apiJson<Record<string, unknown>>('/api/projects/settings').then(data => {
    const next = Object.fromEntries(Object.entries(data).map(([key, value]) => [key, String(value ?? '')]));
    setSaved(next); setValues(next); setError('');
  }).catch(() => setError('Could not load the settings. Refresh the page to try again.')), []);
  useEffect(() => { void load(); }, [load]);

  const touched = !!saved && Object.keys(saved).some(key => saved[key] !== values[key]);
  const set = (key: string, value: string) => { setMessage(''); setError(''); setValues(now => ({ ...now, [key]: value })); };
  const bad = (key: NumberKey) => { const n = Number(values[key]); return !String(values[key] ?? '').trim() || !Number.isFinite(n) || n < 0 || n > NUMBERS[key].max; };
  const lock = !saved || !admin || busy;

  async function save() {
    if ((Object.keys(NUMBERS) as NumberKey[]).some(bad) || STAGES.some(([key]) => !values[key])) { setError('Fill in every field with a valid value.'); return; }
    setBusy(true); setError(''); setMessage('');
    try {
      await apiJson('/api/projects/settings', { method: 'PUT', body: JSON.stringify({ ...values, financeAbove: Number(values.financeAbove), atRiskPct: Number(values.atRiskPct), escalateDays: Number(values.escalateDays) }) });
      await load();
      setMessage('Settings saved');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The settings were not saved.'); } finally { setBusy(false); }
  }

  const exportSettings = (format: 'xlsx' | 'pdf') => downloadReportTable({
    title: 'Projects settings', subtitle: 'Approval stages and health rules as saved', headers: ['Setting', 'Value'], orientation: 'portrait',
    rows: saved ? [...STAGES.map(([key, label]) => [label, PROJECT_ROLE_LABELS[saved[key] as (typeof ROLES)[number]] || saved[key]]), ...(Object.keys(NUMBERS) as NumberKey[]).map(key => [NUMBERS[key].label, saved[key]])] : [],
  }, format, 'Projects').catch(() => setError('The file could not be created. Please try again.'));

  const number = (key: NumberKey) => (
    <div className={`ff${saved && bad(key) ? ' bad' : ''}`}>
      <label htmlFor={`prs-${key}`}>{NUMBERS[key].label}</label>
      <input id={`prs-${key}`} type="number" min={0} max={NUMBERS[key].max} value={values[key] ?? ''} disabled={lock} onChange={e => set(key, e.target.value)} />
      {saved && bad(key) ? <small className="err">Enter a number from 0 to {NUMBERS[key].max.toLocaleString('en-US')}</small> : null}
    </div>
  );

  return (
    <ProtoV2 label="Projects settings">
      <section className="head">
        <div className="ht">
          <span className="hic"><Icon name="settings" size={26} sw={1.7} /></span>
          <div><h1>Settings</h1><p>Projects</p></div>
        </div>
        <div className="hf">
          {admin ? <a className="btn btn-secondary" href="/projects/workflow"><Icon name="layers" />All approval stages</a> : null}
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { setMessage(''); void load(); }}><Icon name="refresh" />Refresh</button>
          <div className="btn-group">
            <button type="button" className="btn btn-excel" disabled={!saved} onClick={() => void exportSettings('xlsx')}><Icon name="file" size={18} />Excel</button>
            <button type="button" className="btn btn-pdf" disabled={!saved} onClick={() => void exportSettings('pdf')}><Icon name="file" size={18} />PDF</button>
          </div>
        </div>
      </section>

      <div className="crumb2"><Icon name="home" size={14} /><a href={HOME.href}>{HOME.label}</a><Icon name="right" size={13} /><b>Settings</b></div>

      <section className="rgrid" style={{ ['--c' as string]: 1 }}>
        <article className="pn">
          <header className="ph"><span className="pic"><Icon name="check" size={19} /></span><div><h3>Approval stages</h3></div></header>
          <div className="fg">
            {STAGES.map(([key, label]) => (
              <div className="ff" key={key}>
                <label htmlFor={`prs-${key}`}>{label}<em aria-hidden="true">*</em></label>
                <select id={`prs-${key}`} required value={values[key] ?? ''} disabled={lock} onChange={e => set(key, e.target.value)}>
                  <option value="">Select…</option>
                  {ROLES.map(role => <option key={role} value={role}>{PROJECT_ROLE_LABELS[role]}</option>)}
                </select>
              </div>
            ))}
            {number('financeAbove')}
          </div>
        </article>
        <article className="pn">
          <header className="ph"><span className="pic"><Icon name="settings" size={19} /></span><div><h3>Health rules</h3></div></header>
          <div className="fg">{number('atRiskPct')}{number('escalateDays')}</div>
        </article>
      </section>

      <div className="sbar">
        {message ? <span className="fnote" role="status" style={{ margin: 0 }}><Icon name="check" size={15} />{message}</span> : null}
        {error ? <span className="fnote" role="alert" style={{ margin: 0, color: 'var(--crit)' }}><Icon name="alert" size={15} />{error}</span> : null}
        {!admin && !error ? <span className="fnote" style={{ margin: 0 }}><Icon name="lock" size={15} />Only a Super Admin can change these settings.</span> : null}
        <button type="button" className="btn btn-secondary" disabled={!touched || busy} onClick={() => { setValues(saved || {}); setError(''); setMessage('Changes discarded'); }}>Cancel</button>
        <button type="button" className="btn btn-primary" disabled={lock || !touched} title={admin ? undefined : 'Only a Super Admin can change these settings'} onClick={() => void save()}>Save changes</button>
      </div>
    </ProtoV2>
  );
}
