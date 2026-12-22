'use client';

import { useState } from 'react';
import { FileField } from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import Icon from '@/components/proto-v2/icons';
import { downloadReportTable } from '@/lib/report-export';
import type { Values } from '../projects/shared';
import { fileHref, HOME, text, useMarketing } from './useMarketing';

/*
 * Marketing · Settings (09-Marketing--settings.html), over /api/marketing/settings.
 * Everyone in Marketing reads it; only the Marketing Manager changes it.
 */

const MAX = 1e10;

export default function SettingsV2() {
  const { data, loading, error: loadError, reload, manager, save, filesOf } = useMarketing();
  const [edits, setEdits] = useState<Values>({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const { settings } = data;
  const saved: Values = { primaryColour: settings.primaryColour, hashtags: settings.hashtags, financeAbove: String(settings.financeAbove), postsNeedApproval: String(settings.postsNeedApproval), files: '' };
  const values: Values = { ...saved, ...edits };
  const ready = !loading && !loadError;
  const lock = !ready || !manager || busy;
  const touched = Object.keys(saved).some(key => saved[key] !== values[key]);
  const [logo] = filesOf('settings:logo');
  const badColour = !/^#[0-9a-f]{6}$/i.test(values.primaryColour);
  const limit = Number(values.financeAbove);
  const badLimit = !values.financeAbove.trim() || !Number.isFinite(limit) || limit < 0 || limit > MAX;
  const set = (key: string, value: string) => { setMessage(''); setError(''); setEdits(now => ({ ...now, [key]: value })); };

  async function submit() {
    if (badColour || badLimit) { setError('Fill in every field with a valid value.'); return; }
    setBusy(true); setError(''); setMessage('');
    const result = await save('settings', { action: 'save', ...values }, 'Settings saved');
    setBusy(false);
    if (result.error) { setError(result.error); return; }
    setEdits({});
    setMessage('Settings saved');
  }

  const exportSettings = (format: 'xlsx' | 'pdf') => downloadReportTable({
    title: 'Marketing settings', subtitle: 'Brand and approval rules as saved', headers: ['Setting', 'Value'], orientation: 'portrait',
    rows: [['Primary colour', settings.primaryColour], ['Logo', logo ? text(logo.name) : 'Not saved yet'], ['Hashtags', settings.hashtags || 'Not set yet'], ['Campaign approver', settings.campaignApprover], ['Finance review above (AED)', settings.financeAbove], ['Posts need approval', settings.postsNeedApproval ? 'Yes' : 'No']],
  }, format, 'Marketing').catch(() => setError('The file could not be created. Please try again.'));

  const problem = error || loadError;
  return (
    <ProtoV2 label="Marketing settings">
      <section className="head">
        <div className="ht">
          <span className="hic"><Icon name="settings" size={26} sw={1.7} /></span>
          <div><h1>Settings</h1><p>Marketing</p></div>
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
          <header className="ph"><span className="pic"><Icon name="image" size={19} /></span><div><h3>Brand</h3></div></header>
          <div className="fg">
            <div className={`ff${ready && badColour ? ' bad' : ''}`}>
              <label htmlFor="mks-colour">Primary colour</label>
              <input id="mks-colour" type="text" maxLength={7} value={values.primaryColour} disabled={lock} onChange={e => set('primaryColour', e.target.value.trim())} />
              {ready && badColour ? <small className="err">Enter the colour as #RRGGBB</small> : null}
            </div>
            <div className="ff wide">
              <label htmlFor="mks-logo">Logo</label>
              {manager ? <FileField id="mks-logo" value={values.files} onChange={files => set('files', files)} onTooBig={names => setError(`${names.join(', ')} is over 10 MB and was not added.`)} /> : null}
              {logo ? <p className="fnote"><Icon name="clip" size={15} />Saved now: <a href={fileHref(logo.id)}>{text(logo.name)}</a></p> : <p className="fnote">No logo file saved yet.</p>}
            </div>
            <div className="ff wide">
              <label htmlFor="mks-tags">Hashtags</label>
              <input id="mks-tags" type="text" maxLength={500} value={values.hashtags} disabled={lock} onChange={e => set('hashtags', e.target.value)} />
            </div>
          </div>
        </article>
        <article className="pn">
          <header className="ph"><span className="pic"><Icon name="check" size={19} /></span><div><h3>Approvals</h3></div></header>
          <div className="fg">
            <div className="ff">
              <label htmlFor="mks-approver">Campaign approver<em aria-hidden="true">*</em></label>
              <select id="mks-approver" required value={settings.campaignApprover} disabled={lock} onChange={() => undefined}><option>{settings.campaignApprover}</option></select>
            </div>
            <div className={`ff${ready && badLimit ? ' bad' : ''}`}>
              <label htmlFor="mks-finance">Finance review above (AED)</label>
              <input id="mks-finance" type="number" min={0} max={MAX} value={values.financeAbove} disabled={lock} onChange={e => set('financeAbove', e.target.value)} />
              {ready && badLimit ? <small className="err">Enter a number from 0 to {MAX.toLocaleString('en-US')}</small> : null}
            </div>
            <label className="fck"><input type="checkbox" checked={values.postsNeedApproval === 'true'} disabled={lock} onChange={e => set('postsNeedApproval', String(e.target.checked))} />Posts need approval</label>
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
