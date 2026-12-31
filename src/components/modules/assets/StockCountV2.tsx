'use client';

import { useMemo, useState } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { COUNT_TABS, countOpen, holderOf, isSafety, lineStage, num, placeOf, TAG_STATES, text, type Row } from '@/lib/asset-rules';
import { FileField } from '@/components/proto-v2/PageV2';
import { PanelButtons, useAsk, Window } from '../events/useEvents';
import { percent } from '../marketing/useMarketing';
import { Bars, dayText, goto, money, Panel, plural, short, stampText, sum, type Saved } from '../projects/shared';
import { suggest, ticks } from './parts';
import { HOME, tagOf, useAssets } from './useAssets';

/* Assets · Stock Count & Tags (07-Assets--stock-count.html). */

const TONE: Record<string, Tone> = { Missing: 'cr', 'Wrong place': 'at', 'No tag': 'at', Found: 'ok', 'Not counted': 'nu' };

export default function StockCountV2({ start }: { start?: PageConfig<Row>['start'] } = {}) {
  const page = useAssets();
  const { data, today, save, asset, staff } = page;
  const { ask, say, node } = useAsk();
  const [scanning, setScanning] = useState(false);
  const count = useMemo(() => data.counts.find(countOpen) || [...data.counts].sort((a, b) => text(b.createdAt || b.startDate).localeCompare(text(a.createdAt || a.startDate)))[0], [data.counts]);
  const rows = useMemo(() => count ? data.lines.filter(line => line.countId === count.id && asset(line.assetId)) : [], [data.lines, count, asset]);
  const open = !!count && countOpen(count);

  const config = useMemo<PageConfig<Row>>(() => {
    const stage = (l: Row) => lineStage(l, count);
    const it = (l: Row) => asset(l.assetId) || {};
    const value = (l: Row) => num(it(l).purchaseCost);
    const siteOf = (l: Row) => placeOf(l.expectedAt).site || 'No place written';
    const act = (action: string, message: string) => (l: Row, v?: Record<string, string>) => save('stock-count', { action, id: l.id, ...v }, message);
    const sites = [...new Set(rows.map(siteOf))].map(site => { const own = rows.filter(l => siteOf(l) === site); return { site, all: own.length, done: own.filter(l => l.countedAt).length }; }).sort((a, b) => b.all - a.all);
    const who = (l: Row) => text(l.countedBy);
    const newCount = page.sites.map(site => ({ key: site, label: `${site} · ${page.usable.filter(a => placeOf(a.location).site === site).length}` }));
    const close = () => {
      const left = rows.filter(l => stage(l) === 'Not counted').length;
      ask({ title: 'Close this count', submit: 'Close count', note: left ? `${plural(left, 'asset')} ${left === 1 ? 'is' : 'are'} not counted and will be marked as missing.` : 'Every asset was counted.', fields: left ? [{ name: 'confirm', label: `Write YES to mark ${left} as missing`, required: true }] : [], onSave: async v => { const r = await save('stock-count', { action: 'close', id: count?.id, confirm: v.confirm }, 'Count closed'); return r; } });
    };
    return {
      title: 'Stock Count & Tags', purpose: 'Assets · scan every asset once a year; find what is missing or in the wrong place, and keep QR tags in good shape', crumb: 'Stock Count & Tags', home: HOME, icon: 'qr', titleFirst: true, onRefresh: page.reload, ...(start ? { start } : {}),
      ...(count ? { note: open && !rows.length ? `Count ${text(count.ref) || text(count.id)} is open but has no assets in it. Close it, then start a new one.` : open ? `Count ${text(count.ref) || text(count.id)} is open for ${text(count.sites)}. Finish by ${dayText(count.finishBy)}. Counters: ${text(count.counters) || '—'}.` : `This is the last count (${text(count.ref) || text(count.id)}, ${text(count.sites)}). It is closed.` } : {}),
      idOf: l => text(l.id), detailRef: l => tagOf(it(l)), detailTitle: l => text(it(l).name), statusOf: stage, statusTone: TONE, dateOf: () => undefined, listTitle: open ? 'Assets in this count' : 'Not found, wrong place or untagged', emptyText: count ? 'This count has no assets.' : 'No count yet. Start with Start count.',
      searchText: l => [it(l).name, tagOf(it(l)), l.expectedAt, l.foundAt, l.countedBy].map(text).join(' '),
      columns: [
        { key: 'name', label: 'Asset', value: l => text(it(l).name), clamp: true }, { key: 'tag', label: 'Tag', kind: 'ref', value: l => tagOf(it(l)) }, { key: 'expectedAt', label: 'Should be at' }, { key: 'foundAt', label: 'Found at', value: l => text(l.foundAt) || '—' },
        { key: 'seen', label: 'Last seen', kind: 'date', value: l => it(l).lastScannedAt ? dayText(it(l).lastScannedAt) : 'Never scanned' }, { key: 'countedBy', label: 'Counted by', kind: 'person', value: l => who(l) || '—' }, { key: 'value', label: 'Value', kind: 'money', value: l => money(value(l)) }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: all => {
        const done = all.filter(l => l.countedAt).length;
        const of = (label: string) => all.filter(l => stage(l) === label);
        const damaged = all.filter(l => l.tagCondition === 'Damaged').length;
        const full = sites.filter(s => s.done === s.all);
        const left = sites.filter(s => s.done < s.all);
        return [
          { label: 'Counted', value: percent(done, all.length), note: all.length ? `${done.toLocaleString('en-US')} of ${all.length.toLocaleString('en-US')} scanned` : 'No count yet', tone: !all.length ? 'nu' : done === all.length ? 'ok' : 'at', icon: 'qr' },
          { label: 'Missing', value: String(of('Missing').length), note: of('Missing').length ? `${short(sum(of('Missing'), value))} purchase value` : open ? 'Known when the count closes' : 'None', tone: of('Missing').length ? 'cr' : 'ok', icon: 'alert', tab: 'Missing' },
          { label: 'Wrong place', value: String(of('Wrong place').length), note: 'Found at another site', tone: of('Wrong place').length ? 'at' : 'ok', icon: 'pin', tab: 'Wrong place' },
          { label: 'No tag', value: String(of('No tag').length), note: 'Print and stick', tone: of('No tag').length ? 'at' : 'ok', icon: 'tag', tab: 'No tag' },
          { label: 'Tag damaged', value: String(damaged), note: 'Cannot be scanned', tone: damaged ? 'at' : 'ok', icon: 'tag' },
          { label: 'Sites finished', value: sites.length ? `${open ? full.length : sites.length} of ${sites.length}` : '—', note: open && left.length ? `${left.slice(0, 2).map(s => s.site).join(', ')} left` : sites.length ? 'All finished' : 'No count yet', tone: !sites.length ? 'nu' : left.length ? 'at' : 'ok', icon: 'flag' },
        ];
      },
      panels: () => {
        const people = [...new Set(rows.filter(l => text(l.countedAt).slice(0, 10) === today).map(who))].map(name => { const own = rows.filter(l => who(l) === name && text(l.countedAt).slice(0, 10) === today).sort((a, b) => text(b.countedAt).localeCompare(text(a.countedAt))); return { name, n: own.length, at: text(own[0]?.foundAt) }; });
        return <>
          <Panel title="Count progress by site" sub="Scanned against the register" icon="pin" empty={!sites.length && 'No count yet.'}><Bars items={sites.slice(0, 8).map(s => ({ label: `${s.site} · ${s.done} / ${s.all}`, share: s.done / s.all, text: percent(s.done, s.all), tone: s.done === s.all ? 'ok' : s.done ? 'in' : 'nu' }))} /></Panel>
          <Panel title="Counters today" sub="Scanning with the phone" icon="users">
            {people.length ? people.map(p => <div key={p.name} style={{ padding: '7px 0', borderBottom: '1px solid var(--line)' }}><b>{p.name}</b><small style={{ display: 'block', fontSize: 12, color: 'var(--mute)' }}>{p.at} · {p.n} scanned</small></div>) : <p className="muted">{open ? 'Nobody has scanned today.' : 'No count is open.'}</p>}
            {open && staff ? <PanelButtons items={[{ label: 'Scan assets', icon: 'qr', run: () => setScanning(true) }, { label: 'Close count', icon: 'check', run: close }]} /> : null}
          </Panel>
        </>;
      },
      tabs: [...COUNT_TABS, ...(open ? ['Not counted'] : [])].map(label => ({ label, match: (l: Row) => stage(l) === label })),
      filters: [{ key: 'site', label: 'Should be at', value: siteOf }, { key: 'who', label: 'Counted by', value: who }, { key: 'tag', label: 'Tag', value: l => text(l.tagCondition) }],
      flow: ['Not counted', 'Counted', 'Checked', 'Closed'], flowStage: l => !open ? 'Closed' : !l.countedAt ? 'Not counted' : stage(l) === 'Found' ? 'Checked' : 'Counted',
      extraButtons: [
        { label: 'Print selected tags', icon: 'printer', disabledReason: rows.length ? undefined : 'Start a count first. Tags of any asset can be printed on the All Assets page.', run: () => { const need = rows.filter(l => l.tagCondition === 'Damaged' || stage(l) === 'No tag').map(it); return need.length ? page.print(need) : { message: 'Tick the assets in the table, then press Print QR tags.' }; } },
        ...(open ? [{ label: 'Scan assets', icon: 'qr' as const, run: () => setScanning(true), ...(staff ? {} : { disabledReason: 'The Assets team counts.' }) }] : []),
      ],
      bulkActions: [{ label: 'Print QR tags', icon: 'printer', run: list => { void page.print(list.map(it)).then(r => say(r.error || r.message || '')); } }],
      createLabel: 'Start count', onCreate: staff && !open ? () => undefined : undefined,
      form: {
        title: 'Start count', submit: 'Start count', flowNote: 'Not counted → Counted → Checked → Closed',
        sections: [{ legend: 'Count', fields: [{ name: 'sites', label: 'Sites', required: true, wide: true, render: ticks(newCount) }, { name: 'counters', label: 'Counters', required: true, wide: true, render: ticks(page.people.map(name => ({ key: name, label: name }))) }, { name: 'startDate', label: 'Start', kind: 'date', required: true }, { name: 'finishBy', label: 'Finish by', kind: 'date', required: true }, { name: 'notes', label: 'Notes', kind: 'textarea', wide: true }] }],
        onSubmit: async v => { const r = await save('stock-count', { action: 'start', ...v }); return r.error ? r : { message: `${text(r.data?.ref)} started with ${plural(num(r.data?.count), 'asset')}` }; },
      },
      actions: [
        { label: 'Found it', tone: 'primary', show: l => staff && ['Missing', 'Not counted'].includes(stage(l)), ask: { title: 'Found it', submit: 'Save', note: 'It is marked as found in its own place.', fields: [{ name: 'note', label: 'Note' }] }, run: act('found', 'Found') },
        { label: 'Move back', tone: 'primary', show: l => staff && stage(l) === 'Wrong place', run: l => act('back', 'Back in its place')(l) },
        { label: 'Keep it there', show: l => staff && stage(l) === 'Wrong place', run: () => goto('/assets/register') },
        { label: 'Write off', tone: 'danger', show: l => staff && stage(l) === 'Missing', run: () => goto('/assets/disposal') },
        { label: 'Print tag', show: () => staff, run: l => page.print([it(l)]) },
        { label: 'New tag is on', show: l => staff && (stage(l) === 'No tag' || l.tagCondition === 'Damaged'), run: l => act('tagged', 'Tag fixed')(l) },
      ],
      ...page.extras(l => text(l.id), l => [l.assetId]),
      more: l => [['Counted', l.countedAt ? stampText(l.countedAt) : 'Not yet'], ['Tag', text(l.tagCondition) || '—'], ['Custodian', holderOf(it(l)) || '—'], ...(isSafety(it(l)) ? [['Life-safety gear', 'Yes'] as [string, string]] : []), ...(l.notes ? [['Note', text(l.notes)] as [string, string]] : []), ...(l.movedBack ? [['Moved back', 'Yes'] as [string, string]] : [])],
    };
  }, [page, data, today, save, asset, staff, rows, count, open, ask, say, start]);

  return <ProtoV2 label="Stock count"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} />{scanning ? <ScanWindow places={page.places} onClose={() => setScanning(false)} scan={body => save('stock-count', { action: 'count', ...body })} /> : null}{node}</ProtoV2>;
}

/** Stays open while the counter walks: choose the place once, then scan one after another. */
function ScanWindow({ places, onClose, scan }: { places: string[]; onClose: () => void; scan: (body: Row) => Promise<Saved> }) {
  const [place, setPlace] = useState('');
  const [tag, setTag] = useState('');
  const [state, setState] = useState(TAG_STATES[0]);
  const [photos, setPhotos] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ key: number; text: string; tone: Tone }[]>([]);
  const submit = async () => {
    if (busy || !tag.trim()) return;
    if (!place.trim()) { setDone(list => [{ key: Date.now(), text: 'Choose where you are first.', tone: 'cr' }, ...list]); return; }
    setBusy(true);
    const code = tag;
    const result = await scan({ tag: code, foundAt: place, tagState: state, photos });
    setBusy(false);
    setDone(list => [{ key: Date.now(), text: result.error ? `${code}: ${result.error}` : `${text(result.data?.name)}: ${text(result.data?.status)}`, tone: result.error ? 'cr' : TONE[text(result.data?.status)] || 'ok' }, ...list]);
    if (!result.error) { setTag(''); setPhotos(''); setState(TAG_STATES[0]); }
  };
  return (
    <Window wide title="Scan assets" onClose={onClose}>
      <form className="fg" onSubmit={e => { e.preventDefault(); void submit(); }}>
        <div className="ff wide"><label htmlFor="s-place">You are at</label>{suggest(places)({ id: 's-place', value: place, onChange: setPlace, values: {} })}</div>
        <div className="ff"><label htmlFor="s-tag">Scan or type the tag</label><input id="s-tag" autoFocus autoComplete="off" value={tag} onChange={e => setTag(e.target.value)} /></div>
        <div className="ff"><label htmlFor="s-state">Tag condition</label><select id="s-state" value={state} onChange={e => setState(e.target.value)}>{TAG_STATES.map(s => <option key={s}>{s}</option>)}</select></div>
        <div className="ff wide"><label htmlFor="s-photo">Photo</label><FileField id="s-photo" value={photos} onChange={setPhotos} onTooBig={names => setDone(list => [{ key: Date.now(), text: `${names.join(', ')} is over 10 MB.`, tone: 'cr' }, ...list])} /></div>
        <div className="ff wide"><button type="submit" className="btn btn-primary" disabled={busy || !tag.trim()} style={{ justifySelf: 'start' }}>{busy ? 'Saving…' : 'Count it'}</button></div>
      </form>
      <div role="status" aria-live="polite" style={{ marginTop: 12 }}>{done.slice(0, 12).map(line => <p key={line.key} style={{ margin: '4px 0' }}><span className={`pill ${line.tone}`}>{line.text}</span></p>)}</div>
      <p className="fnote">With a phone, open the camera and point it at the QR code. The page that opens has the same button.</p>
    </Window>
  );
}
