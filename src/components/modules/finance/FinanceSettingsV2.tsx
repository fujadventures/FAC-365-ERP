'use client';

import { useEffect, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import Icon from '@/components/proto-v2/icons';
import { apiJson } from '@/lib/api-client';

/*
 * Finance · Settings — the approved design (03-Finance--settings.html).
 *
 * The three panels the design shows: approval limits, tax defaults and the
 * period lock. Values live in `finance_settings` on the server. Anything the
 * ERP has not saved yet starts empty, exactly like the design's empty form.
 */

interface Settings {
  managerLimit: string;
  financeLimit: string;
  gmAbove: string;
  trn: string;
  vatRate: string;
  returnPeriod: string;
  lockBefore: string;
  allowOverride: string;
}

const EMPTY: Settings = {
  managerLimit: '', financeLimit: '', gmAbove: '', trn: '',
  vatRate: '5%', returnPeriod: 'Quarterly', lockBefore: '', allowOverride: 'No',
};

export default function FinanceSettingsV2() {
  const [values, setValues] = useState<Settings>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    apiJson<Record<string, string>>('/api/finance/settings')
      .then(saved => { if (alive) setValues({ ...EMPTY, ...(saved || {}) }); })
      .catch(e => { if (alive) setError((e as Error).message); })
      .finally(() => { if (alive) setLoaded(true); });
    return () => { alive = false; };
  }, []);

  const field = (name: keyof Settings, label: string, kind: 'text' | 'money' | 'date' | 'select' = 'text', options?: string[], required = true) => (
    <div className="ff">
      <label htmlFor={`fs-${name}`}>{label}{required ? <em aria-hidden="true">*</em> : null}</label>
      {kind === 'select' ? (
        <select id={`fs-${name}`} value={values[name]} onChange={e => setValues(v => ({ ...v, [name]: e.target.value }))}>
          <option value="">Select…</option>
          {(options ?? []).map(o => <option key={o} value={o}>{o}</option>)}
        </select>
      ) : (
        <input
          id={`fs-${name}`}
          type={kind === 'money' ? 'number' : kind === 'date' ? 'date' : 'text'}
          placeholder={kind === 'money' ? 'AED' : undefined}
          value={values[name]}
          onChange={e => setValues(v => ({ ...v, [name]: e.target.value }))}
        />
      )}
    </div>
  );

  const save = async () => {
    setMessage('');
    setError('');
    const missing = [values.managerLimit, values.financeLimit, values.gmAbove, values.trn, values.vatRate, values.returnPeriod, values.lockBefore]
      .some(v => !String(v).trim());
    if (missing) { setError('Fill every required field before saving.'); return; }
    try {
      await apiJson('/api/finance/settings', { method: 'PUT', body: JSON.stringify(values) });
      setMessage('Settings saved');
    } catch (e) { setError((e as Error).message); }
  };

  return (
    <ProtoV2 label="Finance settings">
      <section className="head">
        <div className="ht">
          <span className="hic"><Icon name="settings" size={26} sw={1.7} /></span>
          <div>
            <h1>Settings</h1>
            <p>Finance · approval limits, tax defaults and the period lock</p>
          </div>
        </div>
        <div className="hf">
          <label className="sel"><small>Reporting period</small><span><Icon name="cal" />This month<Icon name="down" size={15} /></span></label>
          <label className="sel"><small>Fiscal year</small><span><Icon name="layers" />{new Date().getFullYear()}<Icon name="down" size={15} /></span></label>
          <button type="button" className="btn btn-secondary"><Icon name="grid" />Customize</button>
          <button type="button" className="btn btn-secondary" onClick={() => window.dispatchEvent(new Event('finance-records-changed'))}><Icon name="refresh" />Refresh</button>
          <div className="btn-group">
            <button type="button" className="btn btn-excel"><Icon name="file" size={18} />Excel</button>
            <button type="button" className="btn btn-pdf" onClick={() => window.print()}><Icon name="file" size={18} />PDF</button>
          </div>
        </div>
      </section>

      <div className="crumb2">
        <Icon name="home" size={14} />
        <a href="/finance">Finance</a>
        <Icon name="right" size={13} />
        <b>Settings</b>
      </div>

      <section className="rgrid" style={{ ['--c' as string]: 1 }}>
        <article className="pn">
          <header className="ph">
            <span className="pic"><Icon name="scale" size={19} /></span>
            <div><h3>Approval limits</h3><p>Who approves what, by amount</p></div>
          </header>
          <div className="fg">
            {field('managerLimit', 'Manager limit (AED)', 'money')}
            {field('financeLimit', 'Finance manager limit (AED)', 'money')}
            {field('gmAbove', 'GM above (AED)', 'money')}
          </div>
        </article>

        <article className="pn">
          <header className="ph">
            <span className="pic"><Icon name="percent" size={19} /></span>
            <div><h3>Tax</h3><p>TRN and the VAT defaults</p></div>
          </header>
          <div className="fg">
            {field('trn', 'TRN')}
            {field('vatRate', 'Default VAT rate', 'select', ['5%', '0%'])}
            {field('returnPeriod', 'Return period', 'select', ['Quarterly', 'Monthly'])}
          </div>
        </article>

        <article className="pn">
          <header className="ph">
            <span className="pic"><Icon name="lock" size={19} /></span>
            <div><h3>Period lock</h3><p>Entries before this date cannot change</p></div>
          </header>
          <div className="fg">
            {field('lockBefore', 'Lock entries before', 'date')}
            <div className="ff">
              <label htmlFor="fs-allowOverride">Allow Finance Manager override</label>
              <select id="fs-allowOverride" value={values.allowOverride} onChange={e => setValues(v => ({ ...v, allowOverride: e.target.value }))}>
                <option value="No">No</option>
                <option value="Yes">Yes</option>
              </select>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
            <button type="button" className="btn btn-secondary" onClick={() => setValues(EMPTY)}>Cancel</button>
            <button type="button" className="btn btn-primary" onClick={() => { void save(); }} disabled={!loaded}>Save changes</button>
          </div>
          {message ? <p className="fnote" style={{ fontSize: 12, color: '#4A4A33' }}>{message}</p> : null}
          {error ? <p className="fnote" style={{ fontSize: 12, color: '#8E2A1F' }}>{error}</p> : null}
        </article>
      </section>
    </ProtoV2>
  );
}
