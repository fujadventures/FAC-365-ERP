'use client';

import { useCallback, useEffect, useState } from 'react';
import Icon from '@/components/proto-v2/icons';
import { apiJson } from '@/lib/api-client';
import type { Rec } from '@/lib/it-plan-rules';
import type { Watch } from '@/lib/zabbix';
import { post, stampText } from '../projects/shared';

/* IT settings: where results of the operational plan come from by themselves (Zabbix and the backup emails). */

const PATH = '/api/it/plan/links';
const NAMES: Record<string, string> = { network: 'Network', servers: 'Servers', website: 'Website', field: 'Field systems' };
const text = (value: unknown) => value === null || value === undefined ? '' : String(value);
interface Data {
  manager: boolean; today: string; kinds: string[];
  zabbix: { url: string; since: string; watch: Record<string, Watch[]>; state: Rec } | null;
  backup: { folder: string; from: string; state: Rec } | null;
}
interface Alert { id: string; name: string; down: boolean }

export default function PlanLinks() {
  const [data, setData] = useState<Data | null>(null);
  const [form, setForm] = useState({ url: '', token: '', since: '', folder: '', from: '', kind: '', device: '', alert: '' });
  const [watch, setWatch] = useState<Record<string, Watch[]>>({});
  const [changed, setChanged] = useState(false);
  const [devices, setDevices] = useState<{ id: string; name: string }[] | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState<{ part: string; bad: boolean; text: string } | null>(null);
  const set = (key: keyof typeof form, value: string) => setForm(old => ({ ...old, [key]: value }));
  const say = (part: string, cause: unknown) => setNote({ part, bad: true, text: cause instanceof Error ? cause.message : String(cause) });

  const load = useCallback(async () => {
    const next = await apiJson<Data>(PATH);
    setData(next);
    setWatch(next.zabbix?.watch || {});
    setChanged(false);
    setForm(old => ({ ...old, url: next.zabbix?.url || old.url, token: '', since: next.zabbix?.since || '', folder: next.backup?.folder || old.folder, from: next.backup?.from || old.from, kind: old.kind || next.kinds[0] || '' }));
  }, []);
  useEffect(() => { load().catch(cause => say('zabbix', cause)); }, [load]);
  const connected = !!data?.zabbix && !!data.manager;
  const address = data?.zabbix?.url;
  useEffect(() => { if (connected) apiJson<{ devices: { id: string; name: string }[] }>(`${PATH}?devices`).then(next => setDevices(next.devices), cause => say('zabbix', cause)); }, [connected, address]);

  if (!data) return note ? <p className="fnote" role="alert" style={{ color: 'var(--crit)' }}><Icon name="alert" size={15} /><span>{note.text}</span></p> : null;
  const { zabbix, backup, manager } = data;

  const send = async (part: string, body: Rec) => {
    setBusy(part); setNote(null);
    const result = await post(PATH, body);
    if (!result.error) await load().catch(() => undefined);
    setNote({ part, bad: !!result.error, text: result.error || text(result.data?.message) || 'Saved' });
    setBusy('');
  };
  const pickDevice = async (device: string) => {
    setForm(old => ({ ...old, device, alert: '' })); setAlerts([]);
    if (!device) return;
    try {
      const next = (await apiJson<{ alerts: Alert[] }>(`${PATH}?device=${encodeURIComponent(device)}`)).alerts;
      setAlerts(next);
      if (next[0]?.down) set('alert', next[0].id);
    } catch (cause) { say('zabbix', cause); }
  };
  const add = () => {
    const [device, alert] = [devices?.find(item => item.id === form.device), alerts.find(item => item.id === form.alert)];
    if (!device || !alert) return;
    setWatch(old => ({ ...old, [form.kind]: [...(old[form.kind] || []).filter(item => item.hostId !== device.id), { hostId: device.id, host: device.name, triggerId: alert.id, trigger: alert.name }] }));
    setChanged(true); setAlerts([]); setForm(old => ({ ...old, device: '', alert: '' }));
  };
  const message = (part: string) => note?.part === part ? <p className="fnote" role={note.bad ? 'alert' : 'status'} style={note.bad ? { color: 'var(--crit)' } : undefined}><Icon name={note.bad ? 'alert' : 'check'} size={15} /><span>{note.text}</span></p> : null;
  const facts = (state: Rec, lines: string[]) => (
    <>
      {text(state.error) ? <p className="fnote" role="alert" style={{ color: 'var(--crit)' }}><Icon name="alert" size={15} /><span>{text(state.error)}</span></p> : null}
      {[state.read ? `Last read ${stampText(text(state.read))}` : '', ...lines].filter(Boolean).map(line => <p className="fnote" key={line}><Icon name="info" size={15} /><span>{line}</span></p>)}
    </>
  );
  const count = (label: string, value: unknown) => Number(value) ? `${label}: ${Number(value)}` : '';
  const row = { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 } as const;
  const why = manager ? undefined : 'Only the IT manager can change the connections.';

  return (
    <section className="rgrid" style={{ ['--c' as string]: 1, marginTop: 16 }}>
      <article className="pn">
        <header className="ph">
          <span className="pic"><Icon name="chart" size={19} /></span>
          <div><h3>Results from Zabbix</h3><p>Outages and the monthly monitoring report come into the operational plan by themselves. The ERP only reads Zabbix.</p></div>
        </header>
        <div className="fg">
          <div className="ff"><label htmlFor="pl-url">Address of Zabbix</label><input id="pl-url" dir="ltr" value={form.url} disabled={!manager} placeholder="http://server/zabbix" onChange={e => set('url', e.target.value)} /></div>
          <div className="ff"><label htmlFor="pl-token">Read-only token</label><input id="pl-token" type="password" autoComplete="off" value={form.token} disabled={!manager} placeholder={zabbix ? 'Saved. Type a new one to replace it' : 'Paste the token here'} onChange={e => set('token', e.target.value)} /></div>
        </div>
        <div style={row}>
          <button type="button" className="btn btn-primary" disabled={!manager || !!busy || !form.url} title={why} onClick={() => void send('zabbix', { action: 'connect', url: form.url, token: form.token })}><Icon name="monitor" size={16} />Connect and test</button>
          {zabbix ? <button type="button" className="btn btn-secondary" disabled={!manager || !!busy} title={why} onClick={() => void send('zabbix', { action: 'off', id: 'zabbix' })}>Remove the connection</button> : null}
        </div>
        {message('zabbix')}
        {zabbix ? facts(zabbix.state, [zabbix.state.version ? `Connected to Zabbix ${text(zabbix.state.version)}` : '', count('In a locked month, not added', zabbix.state.locked), ...(Array.isArray(zabbix.state.waiting) ? zabbix.state.waiting as string[] : []).map(item => `No monitoring report for ${item}: Zabbix did not watch all the hours. Add it by hand.`)]) : <p className="fnote"><Icon name="info" size={15} /><span>Not connected yet</span></p>}

        {zabbix ? (
          <>
            <header className="ph" style={{ marginTop: 18 }}><div><h3>What to watch</h3><p>Choose each device once, with the alert that means it stopped.</p></div></header>
            {data.kinds.length ? null : <p className="fnote"><Icon name="info" size={15} /><span>Save the plan first: import it in IT reports.</span></p>}
            {data.kinds.map(kind => (
              <div key={kind} style={{ padding: '10px 0', borderTop: '1px solid var(--line)' }}>
                <b style={{ fontSize: 14 }}>{NAMES[kind]}</b>
                {(watch[kind] || []).length ? (watch[kind] || []).map(item => (
                  <div key={item.hostId} style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6, fontSize: 13 }}>
                    <span data-no-translate style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{item.host}<span className="muted"> · {item.trigger}</span></span>
                    <button type="button" className="btn btn-xs btn-secondary" disabled={!manager} aria-label={`Remove ${item.host}`} onClick={() => { setWatch(old => ({ ...old, [kind]: old[kind].filter(one => one.hostId !== item.hostId) })); setChanged(true); }}>Remove</button>
                  </div>
                )) : <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>Nothing chosen: outages are typed by hand</p>}
              </div>
            ))}
            {manager && data.kinds.length ? (
              <>
                <div className="fg" style={{ marginTop: 10 }}>
                  <div className="ff"><label htmlFor="pl-kind">Add to</label><select id="pl-kind" value={form.kind} onChange={e => set('kind', e.target.value)}>{data.kinds.map(kind => <option key={kind} value={kind}>{NAMES[kind]}</option>)}</select></div>
                  <div className="ff"><label htmlFor="pl-device">Device</label><select id="pl-device" value={form.device} disabled={!devices} onChange={e => void pickDevice(e.target.value)}><option value="">{devices ? 'Choose a device' : 'Loading the devices'}</option>{devices?.map(item => <option key={item.id} value={item.id} data-no-translate>{item.name}</option>)}</select></div>
                  <div className="ff"><label htmlFor="pl-alert">Alert that means it stopped</label><select id="pl-alert" value={form.alert} disabled={!alerts.length} onChange={e => set('alert', e.target.value)}><option value="">Choose an alert</option>{alerts.map(item => <option key={item.id} value={item.id} data-no-translate>{item.name}</option>)}</select></div>
                  <div className="ff"><label htmlFor="pl-since">First day to count</label><input id="pl-since" type="date" max={data.today} value={form.since} onChange={e => { set('since', e.target.value); setChanged(true); }} /></div>
                </div>
                <div style={row}>
                  <button type="button" className="btn btn-secondary" disabled={!form.device || !form.alert} onClick={add}><Icon name="plus" size={16} />Add device</button>
                  <button type="button" className="btn btn-primary" disabled={!changed || !!busy} onClick={() => void send('watch', { action: 'watch', watch, since: form.since })}>Save what to watch</button>
                  <button type="button" className="btn btn-secondary" disabled={changed || !!busy} title={changed ? 'Changed, not saved yet' : undefined} onClick={() => void send('watch', { action: 'read' })}><Icon name="refresh" size={16} />Read now</button>
                </div>
                {changed ? <p className="fnote"><Icon name="info" size={15} /><span>Changed, not saved yet</span></p> : null}
              </>
            ) : null}
            {message('watch')}
          </>
        ) : null}
      </article>

      <article className="pn">
        <header className="ph">
          <span className="pic"><Icon name="db" size={19} /></span>
          <div><h3>Results from backup emails</h3><p>The ERP reads the Veeam result emails saved in one folder. Each email becomes a backup result with the email as its proof.</p></div>
        </header>
        <div className="fg">
          <div className="ff"><label htmlFor="pl-folder">Folder on the ERP computer</label><input id="pl-folder" dir="ltr" value={form.folder} disabled={!manager} placeholder="D:\Backup emails" onChange={e => set('folder', e.target.value)} /></div>
          <div className="ff"><label htmlFor="pl-from">Address that sends the emails</label><input id="pl-from" dir="ltr" type="email" value={form.from} disabled={!manager} onChange={e => set('from', e.target.value)} /></div>
        </div>
        <div style={row}>
          <button type="button" className="btn btn-primary" disabled={!manager || !!busy || !form.folder || !form.from} title={why} onClick={() => void send('backup', { action: 'mail', folder: form.folder, from: form.from })}>Save folder</button>
          {backup ? <button type="button" className="btn btn-secondary" disabled={!manager || !!busy} title={why} onClick={() => void send('backup', { action: 'read' })}><Icon name="refresh" size={16} />Read now</button> : null}
          {backup ? <button type="button" className="btn btn-secondary" disabled={!manager || !!busy} title={why} onClick={() => void send('backup', { action: 'off', id: 'backup' })}>Remove the connection</button> : null}
        </div>
        {message('backup')}
        {backup ? facts(backup.state, [count('Emails read', backup.state.count), text(backup.state.last) ? `Last result: ${text(backup.state.last)}` : '', count('Other emails left out', backup.state.unread), count('In a locked month, not added', backup.state.locked), count('No plan for their year', backup.state.unplaced)]) : <p className="fnote"><Icon name="info" size={15} /><span>Not connected yet</span></p>}
      </article>
    </section>
  );
}
