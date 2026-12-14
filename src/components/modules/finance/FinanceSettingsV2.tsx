'use client';

import { useCallback, useEffect, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import Icon from '@/components/proto-v2/icons';
import { apiJson } from '@/lib/api-client';

/*
 * Finance · Settings — the approved design (03-Finance--settings.html).
 *
 * The three panels the design shows: approval limits, tax defaults and the
 * period lock. Values live in `finance_settings` on the server. Anything the
 * ERP has not saved yet starts empty, exactly like the design's empty form.
 *
 * The old ERP had no such page, and nothing reads these values yet: requests
 * and requisitions still follow their own approval steps, and posting is
 * stopped by closing a period in Reports & Statements. Each panel says so,
 * so nobody mistakes a saved number here for a rule the ERP enforces.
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
  const [saved, setSaved] = useState<Settings>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const got = await apiJson<Record<string, string>>('/api/finance/settings');
      const next = { ...EMPTY, ...(got || {}) };
      setValues(next);
      setSaved(next);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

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
      setSaved(values);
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
          <button type="button" className="btn btn-secondary" onClick={() => { setMessage(''); void load(); }}><Icon name="refresh" />Refresh</button>
          <div className="btn-group">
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
          <p className="fnote" style={{ fontSize: 12 }}><Icon name="history" size={15} />Saved for reference only. Requests and requisitions still go through their own manager and Finance steps, and nothing checks these amounts yet.</p>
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
          <p className="fnote" style={{ fontSize: 12 }}><Icon name="history" size={15} />Saved for reference only. VAT on each LPO, bill and invoice is still set on that record.</p>
        </article>

        <article className="pn">
          <header className="ph">
            <span className="pic"><Icon name="lock" size={19} /></span>
            <div><h3>Period lock</h3><p>The date you plan to lock entries before</p></div>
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
          <p className="fnote" style={{ fontSize: 12 }}><Icon name="history" size={15} />Saved for reference only. To stop posting in a month, close the period in Reports & Statements.</p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
            <button type="button" className="btn btn-secondary" onClick={() => { setValues(saved); setError(''); setMessage(''); }}>Undo changes</button>
            <button type="button" className="btn btn-primary" onClick={() => { void save(); }} disabled={!loaded}>Save changes</button>
          </div>
          {message ? <p className="fnote" style={{ fontSize: 12, color: '#4A4A33' }}>{message}</p> : null}
          {error ? <p className="fnote" style={{ fontSize: 12, color: '#8E2A1F' }}>{error}</p> : null}
        </article>
      </section>
    </ProtoV2>
  );
}
