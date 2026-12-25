'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import Icon from '@/components/proto-v2/icons';
import { downloadReportTable } from '@/lib/report-export';
import { useIt, useItSetting } from './shared';
import type { ITSLAPolicy } from './shared';
import PlanLinks from './PlanLinks';
import SettingsView from './SettingsView';

/*
 * IT · Settings in the approved design (08-IT--settings.html).
 * SLA: response hours of the Critical, High and Normal (Medium) policies in
 * it_sla_policies, which the server uses to set ticket deadlines.
 * Routing: the default assignee is the existing auto-assign switch. Auto-close
 * and requester emails are not built yet, so those two say so instead of
 * pretending to save. Everything else stays under "All IT settings".
 */

const SLA: { key: 'Critical' | 'High' | 'Medium'; label: string }[] = [
  { key: 'Critical', label: 'Critical response (hours)' },
  { key: 'High', label: 'High response (hours)' },
  { key: 'Medium', label: 'Normal response (hours)' },
];
const AUTO = 'Least busy IT staff (automatic)';
const QUEUE = 'Help desk queue (unassigned)';

export default function SettingsV2() {
  const it = useIt();
  const policies = it.datasets.slaPolicies.rows as ITSLAPolicy[];
  const [autoAssign, setAutoAssign, loaded] = useItSetting('autoAssign', 'on');
  const policyOf = (p: string) => policies.find(x => x.priority === p && x.active) || policies.find(x => x.priority === p);
  const saved = useMemo(() => ({
    Critical: String(policyOf('Critical')?.responseHours ?? ''),
    High: String(policyOf('High')?.responseHours ?? ''),
    Medium: String(policyOf('Medium')?.responseHours ?? ''),
    assignee: autoAssign === 'off' ? QUEUE : AUTO,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [policies, autoAssign]);
  const [values, setValues] = useState(saved);
  const [touched, setTouched] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [showAll, setShowAll] = useState(false);
  useEffect(() => { if (!touched) setValues(saved); }, [saved, touched]);

  const set = (k: keyof typeof values, v: string) => { setTouched(true); setMessage(''); setValues(prev => ({ ...prev, [k]: v })); };
  const bad = (k: 'Critical' | 'High' | 'Medium') => { const n = Number(values[k]); return values[k].trim() === '' || !Number.isFinite(n) || n <= 0 || n > 720; };

  function save() {
    setError(''); setMessage('');
    if (!it.isItAdmin) { setError('Only IT staff can change IT settings.'); return; }
    if (SLA.some(s => bad(s.key))) { setError('Response hours must be a number above 0 and at most 720.'); return; }
    const changes: string[] = [];
    for (const s of SLA) {
      const p = policyOf(s.key);
      const n = Math.round(Number(values[s.key]) * 2) / 2;
      if (!p) { setError(`There is no ${s.key} SLA policy. Add it under All IT settings.`); return; }
      if (Number(p.responseHours) !== n) {
        it.datasets.slaPolicies.mutateField(p.id, { responseHours: n });
        changes.push(`${s.key} respond ${p.responseHours}h → ${n}h`);
      }
    }
    const want = values.assignee === QUEUE ? 'off' : 'on';
    if (want !== autoAssign) { setAutoAssign(want); changes.push(`Default assignee: ${values.assignee}`); }
    if (!changes.length) { setMessage('Nothing changed'); return; }
    it.audit('IT settings updated', 'it_settings', 'sla-routing', changes.join('; '));
    setTouched(false);
    setMessage('Settings saved');
  }

  const exportSettings = (format: 'xlsx' | 'pdf') => downloadReportTable({
    title: 'IT settings',
    subtitle: 'SLA response targets and ticket routing as saved',
    headers: ['Setting', 'Value'],
    rows: [
      ...policies.map(p => [`${p.name} · respond / resolve`, `${p.responseHours} h / ${p.resolutionHours} h${p.businessHoursOnly ? ' (business hours)' : ''}`]),
      ['Default assignee', saved.assignee],
      ['Auto-close resolved tickets', 'Not set up'],
      ['Email the requester on update', 'Not set up'],
    ],
    orientation: 'portrait',
  }, format, 'IT');

  const num = (k: 'Critical' | 'High' | 'Medium', label: string) => (
    <div className={`ff${touched && bad(k) ? ' bad' : ''}`}>
      <label htmlFor={`its-${k}`}>{label}<em aria-hidden="true">*</em></label>
      <input id={`its-${k}`} type="number" min={0.5} step={0.5} required value={values[k]} disabled={!it.isItAdmin} onChange={e => set(k, e.target.value)} />
      {touched && bad(k) ? <small className="err">Enter hours above 0</small> : null}
    </div>
  );

  return (
    <>
      <ProtoV2 label="IT settings">
        <section className="head">
          <div className="ht">
            <span className="hic"><Icon name="settings" size={26} sw={1.7} /></span>
            <div><h1>Settings</h1><p>IT · SLA targets and ticket routing</p></div>
          </div>
          <div className="hf">
            <button type="button" className="btn btn-secondary" onClick={() => setShowAll(true)}><Icon name="list" />All IT settings</button>
            <div className="btn-group">
              <button type="button" className="btn btn-excel" onClick={() => void exportSettings('xlsx')}><Icon name="file" size={18} />Excel</button>
              <button type="button" className="btn btn-pdf" onClick={() => void exportSettings('pdf')}><Icon name="file" size={18} />PDF</button>
            </div>
          </div>
        </section>

        <div className="crumb2">
          <Icon name="home" size={14} />
          <a href="/it">IT</a>
          <Icon name="right" size={13} />
          <b>Settings</b>
        </div>

        <section className="rgrid" style={{ ['--c' as string]: 1 }}>
        <article className="pn">
          <header className="ph">
            <span className="pic"><Icon name="clock" size={19} /></span>
            <div><h3>SLA</h3><p>How fast IT answers a new ticket. Resolve times and Low priority are under All IT settings</p></div>
          </header>
          <div className="fg">
            {SLA.map(s => <div key={s.key} style={{ display: 'contents' }}>{num(s.key, s.label)}</div>)}
          </div>
        </article>

        <article className="pn">
          <header className="ph">
            <span className="pic"><Icon name="share" size={19} /></span>
            <div><h3>Routing</h3><p>Who gets a new ticket and what happens after it is fixed</p></div>
          </header>
          <div className="fg">
            <div className="ff">
              <label htmlFor="its-assignee">Default assignee</label>
              <select id="its-assignee" value={values.assignee} disabled={!it.isItAdmin} onChange={e => set('assignee', e.target.value)}>
                <option>{AUTO}</option>
                <option>{QUEUE}</option>
              </select>
            </div>
            <div className="ff">
              <label htmlFor="its-autoclose">Auto-close resolved after (days)</label>
              <input id="its-autoclose" type="number" disabled aria-describedby="its-autoclose-why" placeholder="Not set up" />
              <small id="its-autoclose-why" className="muted" style={{ fontSize: 12 }}>Not built yet: resolved tickets stay open until the requester or IT closes them.</small>
            </div>
            <label className="fck" title="Not built yet: ticket updates show in the ERP notifications only.">
              <input type="checkbox" disabled /> Email the requester on update
              <small className="muted" style={{ fontSize: 12 }}>(not built yet: updates show in ERP notifications)</small>
            </label>
          </div>
        </article>
        </section>

        <div className="sbar">
          {message ? <span className="fnote" style={{ margin: 0 }}><Icon name="check" size={15} />{message}</span> : null}
          {error ? <span className="fnote" style={{ margin: 0, color: 'var(--crit)' }}><Icon name="alert" size={15} />{error}</span> : null}
          <button type="button" className="btn btn-secondary" disabled={!touched} onClick={() => { setValues(saved); setTouched(false); setError(''); setMessage('Changes discarded'); }}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={!it.isItAdmin || !loaded} title={!it.isItAdmin ? 'Only IT staff can change IT settings' : undefined} onClick={save}>Save changes</button>
        </div>
        <PlanLinks />
      </ProtoV2>
      {showAll ? createPortal(
        <div className="modal-overlay" onClick={() => setShowAll(false)}>
          <div className="modal" style={{ maxWidth: 1100, padding: 16, maxHeight: '86vh', overflow: 'auto' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <strong>All IT settings</strong>
              <button type="button" className="btn-sm" onClick={() => setShowAll(false)}>Close</button>
            </div>
            <SettingsView />
          </div>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
