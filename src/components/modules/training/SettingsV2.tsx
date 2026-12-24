'use client';

import { useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import Icon from '@/components/proto-v2/icons';
import { downloadReportTable } from '@/lib/report-export';
import type { Values } from '../projects/shared';
import { HEAD } from '@/lib/training-rules';
import { text } from '../marketing/useMarketing';
import { HOME, useTraining } from './useTraining';

/* Training · Settings (14-Training--settings.html). Everyone in Training reads it; only the head changes it. */

export default function SettingsV2() {
  const { data, loading, error: loadError, reload, head, seatName, save } = useTraining();
  const [edits, setEdits] = useState<Values>({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const { settings } = data;
  const owner = seatName(HEAD);
  const saved: Values = {
    remindDays: String(settings.remindDays), notifyManager: String(settings.notifyManager), managerApproval: String(settings.managerApproval), maxPerYear: String(settings.maxPerYear || ''),
    minAttendance: String(settings.minAttendance), traineesPerTrainer: String(settings.traineesPerTrainer || ''), address: text(settings.address),
  };
  const values: Values = { ...saved, ...edits };
  const ready = !loading && !loadError;
  const lock = !ready || !head || busy;
  const touched = Object.keys(saved).some(key => saved[key] !== values[key]);
  const whole = (value: string, min: number, max: number) => Number.isInteger(Number(value)) && Number(value) >= min && Number(value) <= max;
  const bad: Record<string, string> = {
    remindDays: whole(values.remindDays, 1, 365) ? '' : 'Enter a whole number from 1 to 365', minAttendance: whole(values.minAttendance, 1, 100) ? '' : 'Enter a whole number from 1 to 100',
    maxPerYear: !values.maxPerYear || whole(values.maxPerYear, 1, 100) ? '' : 'Enter a whole number, or leave it empty', traineesPerTrainer: !values.traineesPerTrainer || whole(values.traineesPerTrainer, 1, 100) ? '' : 'Enter a whole number, or leave it empty',
    address: !values.address || /^https?:\/\/[a-z0-9.-]+(:\d{1,5})?\/*$/i.test(values.address.trim()) ? '' : 'Start with https://',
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
    title: 'Training settings', subtitle: 'Certificate and enrolment rules as saved', headers: ['Setting', 'Value'], orientation: 'portrait',
    rows: [['Remind before expiry (days)', settings.remindDays], ['Notify manager', settings.notifyManager ? 'Yes' : 'No'], ['Web address for QR codes', text(settings.address) || 'Not set'], ['Manager approval needed', settings.managerApproval ? 'Yes' : 'No'], ['Max courses per employee per year', settings.maxPerYear || 'No limit'], ['Attendance needed to pass (%)', settings.minAttendance], ['Trainees per trainer', settings.traineesPerTrainer || 'No limit']],
  }, format, 'Training').catch(() => setError('The file could not be created. Please try again.'));

  const field = (key: string, label: string, type: string, required = true) => (
    <div className={`ff${ready && bad[key] ? ' bad' : ''}`}>
      <label htmlFor={`trn-${key}`}>{label}{required ? <em aria-hidden="true">*</em> : null}</label>
      <input id={`trn-${key}`} type={type} required={required} value={values[key]} disabled={lock} onChange={e => set(key, e.target.value)} />
      {ready && bad[key] ? <small className="err">{bad[key]}</small> : null}
    </div>
  );
  const check = (key: string, label: string) => <label className="fck"><input type="checkbox" checked={values[key] === 'true'} disabled={lock} onChange={e => set(key, String(e.target.checked))} />{label}</label>;
  const problem = error || loadError;
  return (
    <ProtoV2 label="Training settings">
      <section className="head">
        <div className="ht">
          <span className="hic"><Icon name="settings" size={26} sw={1.7} /></span>
          <div><h1>Settings</h1><p>Training</p></div>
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
          <header className="ph"><span className="pic"><Icon name="award" size={19} /></span><div><h3>Certificates</h3></div></header>
          <div className="fg">
            {field('remindDays', 'Remind before expiry (days)', 'number')}
            {check('notifyManager', 'Notify manager')}
            {field('address', 'Web address of the ERP for QR codes', 'url', false)}
            <p className="fnote" style={{ gridColumn: '1 / -1' }}><Icon name="info" size={15} />Phones open this address when they scan a certificate or a check-in code. People outside can check a certificate only when the address can be reached from the internet.</p>
          </div>
        </article>
        <article className="pn">
          <header className="ph"><span className="pic"><Icon name="users" size={19} /></span><div><h3>Enrolment</h3></div></header>
          <div className="fg">
            {check('managerApproval', 'Manager approval needed')}
            {field('maxPerYear', 'Max courses per employee per year', 'number', false)}
            {field('minAttendance', 'Attendance needed to pass (%)', 'number')}
            {field('traineesPerTrainer', 'Trainees per trainer (most)', 'number', false)}
            <p className="fnote" style={{ gridColumn: '1 / -1' }}><Icon name="info" size={15} />An empty box means no limit. A course can have its own number of trainees per trainer.</p>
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
