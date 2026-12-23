'use client';

import { useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import Icon from '@/components/proto-v2/icons';
import { downloadReportTable } from '@/lib/report-export';
import type { Values } from '../projects/shared';
import { HOME, useDestination } from './useDestination';

/* Destinations · Settings (11-Destinations--settings.html). Everyone in Destinations reads it; only the head changes it. */

export default function SettingsV2() {
  const { data, loading, error: loadError, reload, head, seatName, save } = useDestination();
  const [edits, setEdits] = useState<Values>({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const { settings } = data;
  const owner = seatName('Destinations manager');
  const saved: Values = { openTime: settings.openTime, closeTime: settings.closeTime, heatAbove: String(settings.heatAbove), supervisorConfirms: String(settings.supervisorConfirms), paymentDays: String(settings.paymentDays) };
  const values: Values = { ...saved, ...edits };
  const ready = !loading && !loadError;
  const lock = !ready || !head || busy;
  const touched = Object.keys(saved).some(key => saved[key] !== values[key]);
  const whole = (value: string, min: number, max: number) => Number.isInteger(Number(value)) && Number(value) >= min && Number(value) <= max;
  const bad: Record<string, string> = {
    openTime: values.openTime ? '' : 'This field is required',
    closeTime: !values.closeTime ? 'This field is required' : values.closeTime <= values.openTime ? 'The closing time must be after the opening time' : '',
    heatAbove: whole(values.heatAbove, 25, 60) ? '' : 'Enter a whole number from 25 to 60',
    paymentDays: whole(values.paymentDays, 1, 365) ? '' : 'Enter a whole number from 1 to 365',
  };
  const set = (key: string, value: string) => { setMessage(''); setError(''); setEdits(now => ({ ...now, [key]: value })); };

  async function submit() {
    if (Object.values(bad).some(Boolean)) { setError('Fill in every field with a valid value.'); return; }
    setBusy(true); setError(''); setMessage('');
    const result = await save('settings', { action: 'save', ...values }, 'Settings saved');
    setBusy(false);
    if (result.error) { setError(result.error); return; }
    setEdits({});
    setMessage('Settings saved');
  }

  const exportSettings = (format: 'xlsx' | 'pdf') => downloadReportTable({
    title: 'Destinations settings', subtitle: 'Site and fine rules as saved', headers: ['Setting', 'Value'], orientation: 'portrait',
    rows: [['Default opening time', settings.openTime], ['Default closing time', settings.closeTime], ['Heat warning above (°C)', settings.heatAbove], ['Supervisor confirms fines', settings.supervisorConfirms ? 'Yes' : 'No'], ['Payment due (days)', settings.paymentDays]],
  }, format, 'Destinations').catch(() => setError('The file could not be created. Please try again.'));

  const field = (key: string, label: string, type: string, limits: { min?: number; max?: number } = {}) => (
    <div className={`ff${ready && bad[key] ? ' bad' : ''}`}>
      <label htmlFor={`des-${key}`}>{label}<em aria-hidden="true">*</em></label>
      <input id={`des-${key}`} type={type} required value={values[key]} disabled={lock} {...limits} onChange={e => set(key, e.target.value)} />
      {ready && bad[key] ? <small className="err">{bad[key]}</small> : null}
    </div>
  );
  const problem = error || loadError;
  return (
    <ProtoV2 label="Destinations settings">
      <section className="head">
        <div className="ht">
          <span className="hic"><Icon name="settings" size={26} sw={1.7} /></span>
          <div><h1>Settings</h1><p>Destinations</p></div>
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
          <header className="ph"><span className="pic"><Icon name="pin" size={19} /></span><div><h3>Sites</h3></div></header>
          <div className="fg">
            {field('openTime', 'Default opening time', 'time')}
            {field('closeTime', 'Default closing time', 'time')}
            {field('heatAbove', 'Heat warning above (°C)', 'number', { min: 25, max: 60 })}
            <p className="fnote" style={{ gridColumn: '1 / -1' }}><Icon name="info" size={15} />A site can have its own times. The heat limit is shown when somebody adds a heat warning; the ERP has no live weather feed.</p>
          </div>
        </article>
        <article className="pn">
          <header className="ph"><span className="pic"><Icon name="flag" size={19} /></span><div><h3>Fines</h3></div></header>
          <div className="fg">
            <label className="fck"><input type="checkbox" checked={values.supervisorConfirms === 'true'} disabled={lock} onChange={e => set('supervisorConfirms', String(e.target.checked))} />Supervisor confirms fines</label>
            {field('paymentDays', 'Payment due (days)', 'number', { min: 1, max: 365 })}
          </div>
        </article>
      </section>

      <div className="sbar">
        {message ? <span className="fnote" role="status" style={{ margin: 0 }}><Icon name="check" size={15} />{message}</span> : null}
        {problem ? <span className="fnote" role="alert" style={{ margin: 0, color: 'var(--crit)' }}><Icon name="alert" size={15} />{problem}</span> : null}
        {ready && !head && !problem ? <span className="fnote" style={{ margin: 0 }}><Icon name="lock" size={15} />Only the {owner} can change these settings.</span> : null}
        <button type="button" className="btn btn-secondary" disabled={!touched || busy} onClick={() => { setEdits({}); setError(''); setMessage('Changes discarded'); }}>Cancel</button>
        <button type="button" className="btn btn-primary" disabled={lock || !touched} title={head ? undefined : `Only the ${owner} can change these settings`} onClick={() => void submit()}>Save changes</button>
      </div>
    </ProtoV2>
  );
}
