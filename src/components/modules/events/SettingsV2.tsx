'use client';

import { useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import Icon from '@/components/proto-v2/icons';
import { CHAIN, FINANCE_REVIEW } from '@/lib/events-rules';
import { downloadReportTable } from '@/lib/report-export';
import type { Values } from '../projects/shared';
import { HOME, useEvents } from './useEvents';

/* Events · Settings (10-Events--settings.html). Everyone in Events reads it; only the Marketing Manager changes it. */

const MAX = 1e10;

export default function SettingsV2() {
  const { data, loading, error: loadError, reload, decides, save } = useEvents();
  const [edits, setEdits] = useState<Values>({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const { settings } = data;
  const manager = decides('Marketing Manager');
  const saved: Values = { financeReview: settings.financeReview, gmAbove: String(settings.gmAbove), defaultCapacity: String(settings.defaultCapacity), waitlistOn: String(settings.waitlistOn) };
  const values: Values = { ...saved, ...edits };
  const ready = !loading && !loadError;
  const lock = !ready || !manager || busy;
  const touched = Object.keys(saved).some(key => saved[key] !== values[key]);
  const [limit, places] = [Number(values.gmAbove), Number(values.defaultCapacity)];
  const badLimit = !values.gmAbove.trim() || !Number.isFinite(limit) || limit < 0 || limit > MAX;
  const badPlaces = !Number.isInteger(places) || places < 1 || places > 100000;
  const set = (key: string, value: string) => { setMessage(''); setError(''); setEdits(now => ({ ...now, [key]: value })); };

  async function submit() {
    if (badLimit || badPlaces) { setError('Fill in every field with a valid value.'); return; }
    setBusy(true); setError(''); setMessage('');
    const result = await save('settings', { action: 'save', ...values }, 'Settings saved');
    setBusy(false);
    if (result.error) { setError(result.error); return; }
    setEdits({});
    setMessage('Settings saved');
  }

  const exportSettings = (format: 'xlsx' | 'pdf') => downloadReportTable({
    title: 'Events settings', subtitle: 'Approval and registration rules as saved', headers: ['Setting', 'Value'], orientation: 'portrait',
    rows: [['First approver', CHAIN[0]], ['Finance review', settings.financeReview], ['Main Manager approval above (AED)', settings.gmAbove], ['Default capacity', settings.defaultCapacity], ['Waitlist on', settings.waitlistOn ? 'Yes' : 'No'], ['Send confirmation SMS', 'Not available']],
  }, format, 'Events').catch(() => setError('The file could not be created. Please try again.'));

  const problem = error || loadError;
  return (
    <ProtoV2 label="Events settings">
      <section className="head">
        <div className="ht">
          <span className="hic"><Icon name="settings" size={26} sw={1.7} /></span>
          <div><h1>Settings</h1><p>Events</p></div>
        </div>
        <div className="hf">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { setMessage(''); setError(''); void reload(); }}><Icon name="refresh" />Refresh</button>
          <div className="btn-group">
            <button type="button" className="btn btn-excel" disabled={!ready} onClick={() => void exportSettings('xlsx')}><Icon name="file" size={18} />Excel</button>
            <button type="button" className="btn btn-pdf" disabled={!ready} onClick={() => void exportSettings('pdf')}><Icon name="file" size={18} />PDF</button>
          </div>
        </div>
      </section>

      <div className="crumb2"><Icon name="home" size={14} /><a href={HOME.href}>{HOME.label}</a><Icon name="right" size={13} /><b>Settings</b></div>

      <section className="rgrid" style={{ ['--c' as string]: 1 }}>
        <article className="pn">
          <header className="ph"><span className="pic"><Icon name="check" size={19} /></span><div><h3>Workflow</h3></div></header>
          <div className="fg">
            <div className="ff">
              <label htmlFor="evs-first">First approver<em aria-hidden="true">*</em></label>
              <select id="evs-first" required value={CHAIN[0]} disabled={lock} onChange={() => undefined}><option>{CHAIN[0]}</option></select>
            </div>
            <div className="ff">
              <label htmlFor="evs-finance">Finance review<em aria-hidden="true">*</em></label>
              <select id="evs-finance" required value={values.financeReview} disabled={lock} onChange={e => set('financeReview', e.target.value)}>{FINANCE_REVIEW.map(option => <option key={option}>{option}</option>)}</select>
            </div>
            <div className={`ff${ready && badLimit ? ' bad' : ''}`}>
              <label htmlFor="evs-gm">GM approval above (AED)</label>
              <input id="evs-gm" type="number" min={0} max={MAX} value={values.gmAbove} disabled={lock} onChange={e => set('gmAbove', e.target.value)} />
              {ready && badLimit ? <small className="err">Enter a number from 0 to {MAX.toLocaleString('en-US')}</small> : null}
            </div>
            <p className="fnote" style={{ gridColumn: '1 / -1' }}><Icon name="info" size={15} />These two rules apply to purchases. An event itself and its budget always pass Marketing, Finance and the Main Manager.</p>
          </div>
        </article>
        <article className="pn">
          <header className="ph"><span className="pic"><Icon name="ticket" size={19} /></span><div><h3>Registration</h3></div></header>
          <div className="fg">
            <div className={`ff${ready && badPlaces ? ' bad' : ''}`}>
              <label htmlFor="evs-places">Default capacity</label>
              <input id="evs-places" type="number" min={1} max={100000} value={values.defaultCapacity} disabled={lock} onChange={e => set('defaultCapacity', e.target.value)} />
              {ready && badPlaces ? <small className="err">Enter a whole number from 1 to 100,000</small> : null}
            </div>
            <label className="fck"><input type="checkbox" checked={values.waitlistOn === 'true'} disabled={lock} onChange={e => set('waitlistOn', String(e.target.checked))} />Waitlist on</label>
            <label className="fck"><input type="checkbox" checked={false} disabled onChange={() => undefined} />Send confirmation SMS (no SMS service is connected)</label>
          </div>
        </article>
      </section>

      <div className="sbar">
        {message ? <span className="fnote" role="status" style={{ margin: 0 }}><Icon name="check" size={15} />{message}</span> : null}
        {problem ? <span className="fnote" role="alert" style={{ margin: 0, color: 'var(--crit)' }}><Icon name="alert" size={15} />{problem}</span> : null}
        {ready && !manager && !problem ? <span className="fnote" style={{ margin: 0 }}><Icon name="lock" size={15} />Only the Marketing Manager can change these settings.</span> : null}
        <button type="button" className="btn btn-secondary" disabled={!touched || busy} onClick={() => { setEdits({}); setError(''); setMessage('Changes discarded'); }}>Cancel</button>
        <button type="button" className="btn btn-primary" disabled={lock || !touched} title={manager ? undefined : 'Only the Marketing Manager can change these settings'} onClick={() => void submit()}>Save changes</button>
      </div>
    </ProtoV2>
  );
}
