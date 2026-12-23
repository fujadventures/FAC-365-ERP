'use client';

import { useCallback, useEffect, useState } from 'react';
import Icon from '@/components/proto-v2/icons';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField } from '@/components/proto-v2/types';
import { apiJson } from '@/lib/api-client';
import { CONDITIONS, CUSTODY, decodeTag, list, RETURN_CONDITIONS, TAG_STATES, text, type Row } from '@/lib/asset-rules';
import { useAsk } from '../events/useEvents';
import { dayText, post, type Saved, type Values } from '../projects/shared';
import { lighten, SIGNATURE, suggest } from './parts';
import { STAGE_TONE } from './stages';

/*
 * What a phone shows after it scans the QR code on an asset, and the page
 * where anybody types a tag to report a fault. Everyone may report; the Assets
 * team also hands out, takes back and counts from here, and fills in what the
 * register does not know yet. Everyone sees the assets in their own name and
 * says whether they have them.
 */

interface Card { staff: boolean; today: string; own?: boolean; custody?: string; asset: Row; requests?: Row[]; count?: Row | null; people?: string[]; places?: string[] }
interface Mine { name: string; assets: Row[] }
const PLACE = 'fac_count_place';
const FIRST = 20;

export default function ScanCard({ code = '' }: { code?: string }) {
  const { ask, say, node } = useAsk();
  const [typed, setTyped] = useState('');
  const [tag, setTag] = useState(code);
  const [card, setCard] = useState<Card | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async (wanted: string) => {
    setError('');
    try { setCard(await apiJson<Card>(`/api/assets/pages?asset=${encodeURIComponent(wanted)}`)); } catch (cause) { setCard(null); setError(cause instanceof Error ? cause.message : 'Could not open this asset.'); }
  }, []);
  useEffect(() => { if (tag) void load(tag); }, [tag, load]);
  const [mine, setMine] = useState<Mine | null>(null);
  const [all, setAll] = useState(false);
  const loadMine = useCallback(async () => { try { setMine(await apiJson<Mine>('/api/assets/pages?mine=1')); } catch { setMine(null); } }, []);
  useEffect(() => { void loadMine(); }, [loadMine]);

  const asset = card?.asset;
  const send = async (area: string, body: Row, message?: string): Promise<Saved> => {
    const result = await post(`/api/assets/command/${area}`, await lighten(body) as Row, message);
    if (!result.error) await Promise.all([tag ? load(tag) : undefined, loadMine()]);
    return result;
  };
  const form = (title: string, submit: string, fields: FormField[], onSave: (v: Values) => Promise<Saved>, extra: { note?: string; initial?: Values } = {}) => ask({ title, submit, fields, onSave, ...extra });
  const report = () => form('Report a fault', 'Send report', [
    { name: 'problem', label: 'What is wrong', kind: 'textarea', required: true }, { name: 'unsafe', label: 'Is it unsafe to use?', kind: 'select', options: ['No', 'Yes'], required: true }, { name: 'photos', label: 'Photos (up to 3)', kind: 'file' },
  ], async v => { const r = await send('work-orders', { action: 'report', assetId: asset?.id, ...v }); return r.error ? r : { message: `${text(r.data?.ref)} sent to the Assets team` }; }, { note: 'If it is unsafe, it is taken out of use now.' });
  const issue = () => form('Issue asset', 'Issue', [
    { name: 'person', label: 'Person', kind: 'select', options: card?.people || [], required: true }, { name: 'purpose', label: 'Trip, event or use', required: true }, { name: 'returnDate', label: 'Return by', kind: 'date', required: true }, { name: 'condition', label: 'Condition now', kind: 'select', options: CONDITIONS, required: true }, SIGNATURE,
  ], v => send('register', { action: 'issue', id: asset?.id, ...v }, 'Issued'), { initial: { condition: 'Good' } });
  const back = () => form('Return asset', 'Return', [
    { name: 'condition', label: 'Condition', kind: 'select', options: RETURN_CONDITIONS, required: true }, { name: 'note', label: 'What is wrong with it', kind: 'textarea' }, { name: 'photos', label: 'Photo (needed if damaged)', kind: 'file' },
  ], async v => { const r = await send('register', { action: 'return', id: asset?.id, ...v }, 'Returned'); return r.error || !list(r.data?.jobs).length ? r : { message: `Returned. Work order ${list<string>(r.data?.jobs).join(', ')} made` }; });
  const have = async (ids: unknown[]) => { const r = await send('custody', { action: 'confirm', ids }); say(r.error || (ids.length === 1 ? 'Confirmed. Thank you.' : `${ids.length} assets confirmed. Thank you.`)); };
  const havent = (row: Row) => form(`${text(row.name)} is not with me`, 'Send', [{ name: 'note', label: 'Where is it, or who has it', kind: 'textarea', required: true }], v => send('custody', { action: 'deny', ids: [row.id], note: v.note }, 'Sent to the Assets team'), { note: 'It stays in your name until the Assets team has checked it.' });
  const fill = () => form('Fill details', 'Save', [
    { name: 'photos', label: 'Photo', kind: 'file' }, { name: 'condition', label: 'Condition you see', kind: 'select', options: CONDITIONS }, { name: 'serialNo', label: `Serial number${asset?.serialNo ? ` (now ${text(asset.serialNo)})` : ''}` },
    ...(asset?.safety ? [{ name: 'madeOn', label: 'Made on (see the label)', kind: 'date' }, { name: 'useLimit', label: 'Use limit of the maker (uses)', kind: 'number' }] as FormField[] : []),
  ], v => send('register', { action: 'fill', id: asset?.id, ...v }, 'Saved'), { note: 'Fill in what you can see. Empty lines change nothing.' });
  const takeBack = () => form('Take back or hand over', 'Save', [
    { name: 'person', label: 'Hand over to (empty: back to the Assets team)', kind: 'select', options: card?.people || [] }, { name: 'condition', label: 'Condition now', kind: 'select', options: CONDITIONS }, { name: 'reason', label: 'Reason', kind: 'textarea', required: true },
  ], v => send('custody', { action: 'handover', ids: [asset?.id], ...v }, v.person ? 'Handed over' : 'Taken back'));
  const count = () => {
    let place = '';
    try { place = sessionStorage.getItem(PLACE) || ''; } catch { /* private window */ }
    form('Count it', 'Count it', [
      { name: 'foundAt', label: 'You are at', required: true, render: suggest(card?.places || []) }, { name: 'tagState', label: 'Tag condition', kind: 'select', options: TAG_STATES, required: true }, { name: 'photos', label: 'Photo', kind: 'file' },
    ], async v => {
      const r = await send('stock-count', { action: 'count', assetId: asset?.id, ...v });
      if (r.error) return r;
      try { sessionStorage.setItem(PLACE, v.foundAt); } catch { /* private window */ }
      return { message: `Counted: ${text(r.data?.status)}` };
    }, { initial: { foundAt: place, tagState: TAG_STATES[0] } });
  };

  const open = (mine?.assets || []).filter(row => row.custody !== CUSTODY[0] && row.custody !== CUSTODY[1]);
  const sorted = [...(mine?.assets || [])].sort((a, b) => CUSTODY.indexOf(text(b.custody)) - CUSTODY.indexOf(text(a.custody)));
  const stage = text(asset?.status);
  const facts: [string, string][] = asset ? [
    ['Tag', text(asset.tag)], ['Category', text(asset.category)], ['Place', text(asset.location) || text(asset.site) || '—'],
    ...(card?.staff ? [['Holder', text(asset.holder) || '—'], ['Condition', text(asset.condition) || '—'], ...(asset.nextCheck ? [['Next check', dayText(asset.nextCheck)]] : []), ...(card.custody ? [['Custody', card.custody]] : []), ['Data complete', `${text(asset.score)}%${list(asset.missing).length ? ` · missing ${list<string>(asset.missing).join(', ').toLowerCase()}` : ''}`], ...(asset.why ? [['Why it cannot go out', text(asset.why)]] : [])] as [string, string][] : []),
    ...(card?.requests || []).map((r): [string, string] => [text(r.status) === 'Issued' ? 'Out with' : 'Booked by', `${text(r.empName)}${r.tripName ? ` · ${text(r.tripName)}` : ''}${r.returnDate ? ` · until ${dayText(r.returnDate)}` : ''}`]),
  ] : [];

  return (
    <ProtoV2 label="Scanned asset">
      <div style={{ maxWidth: 620, margin: '0 auto', display: 'grid', gap: 16 }}>
        <h1 style={{ fontSize: 22, margin: 0 }}>{asset ? text(asset.name) : 'My assets and faults'}</h1>
        <form className="pn" style={{ margin: 0 }} onSubmit={e => { e.preventDefault(); const next = decodeTag(typed.trim()); if (!next) return; setTyped(''); setCard(null); if (next === tag) void load(next); else setTag(next); }}>
          <div className="ff"><label htmlFor="scan-tag">{asset ? 'Open another asset' : 'Report a fault: tag of the asset'}</label><input id="scan-tag" autoComplete="off" placeholder="Scan the QR, or type the tag" value={typed} onChange={e => setTyped(e.target.value)} /></div>
          <button type="submit" className="btn btn-secondary" style={{ marginTop: 10 }} disabled={!typed.trim()}><Icon name="search" size={16} />Open</button>
          {asset ? null : <p className="fnote">The tag is printed under the QR code. With a phone, point the camera at the code and this page opens by itself.</p>}
        </form>
        {error ? <p className="rnote cr" role="alert"><Icon name="alert" /><span>{error}</span></p> : null}
        {tag && !card && !error ? <p className="muted">Opening…</p> : null}
        {asset ? (
          <section className="pn" style={{ margin: 0 }} aria-label="Asset">
            <p style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '0 0 12px' }}><span className={`pill ${STAGE_TONE[stage] || 'nu'}`}>{stage}</span>{asset.safety ? <span className="pill at">Life-safety gear</span> : null}</p>
            {facts.map(([label, value], i) => <div key={`${label}${i}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 16, padding: '8px 0', borderTop: '1px solid var(--line)', fontSize: 14 }}><span style={{ color: 'var(--mute)', flex: 'none' }}>{label}</span><b style={{ textAlign: 'end', fontWeight: 500 }}>{value}</b></div>)}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
              {card?.staff && card.count ? <button type="button" className="btn btn-primary" onClick={count}><Icon name="qr" size={16} />Count it</button> : null}
              {card?.staff && stage === 'Issued' ? <button type="button" className="btn btn-primary" onClick={back}><Icon name="undo" size={16} />Return</button> : null}
              {card?.staff && ['In service', 'In storage'].includes(stage) && !asset.why ? <button type="button" className="btn btn-primary" onClick={issue}><Icon name="send" size={16} />Issue</button> : null}
              {card?.own && card.custody !== CUSTODY[0] ? <button type="button" className="btn btn-primary" onClick={() => void have([asset.id])}><Icon name="check" size={16} />I have it</button> : null}
              {card?.own && card.custody !== CUSTODY[1] ? <button type="button" className="btn btn-secondary" onClick={() => havent(asset)}><Icon name="x" size={16} />Not with me</button> : null}
              {card?.staff && stage !== 'Disposed' ? <button type="button" className="btn btn-secondary" onClick={fill}><Icon name="edit" size={16} />Fill details</button> : null}
              {card?.staff && text(asset.holder) && !['Issued', 'Lost', 'Disposed'].includes(stage) ? <button type="button" className="btn btn-secondary" onClick={takeBack}><Icon name="undo" size={16} />Take back</button> : null}
              <button type="button" className={`btn ${card?.staff ? 'btn-secondary' : 'btn-primary'}`} onClick={report}><Icon name="alert" size={16} />Report a fault</button>
            </div>
          </section>
        ) : null}
        {!tag && mine ? (
          <section className="pn" style={{ margin: 0 }} aria-label="Assets in my name">
            <h2 style={{ fontSize: 16, margin: '0 0 4px' }}>In my name{mine.assets.length ? ` · ${mine.assets.length}` : ''}</h2>
            <p className="fnote" style={{ marginTop: 0 }}>{mine.assets.length ? open.length ? `Say whether you have them. ${open.length} still to answer.` : 'You answered for every asset. Thank you.' : 'No asset is in your name. If you do have one, tell the Assets team so they can link your name.'}</p>
            {open.length > 1 ? <button type="button" className="btn btn-primary" style={{ marginTop: 10 }} onClick={() => void have(open.map(row => row.id))}><Icon name="check" size={16} />I have all {open.length}</button> : null}
            {sorted.slice(0, all ? undefined : FIRST).map(row => (
              <div key={text(row.id)} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', padding: '10px 0', borderTop: '1px solid var(--line)', marginTop: 10 }}>
                <span style={{ flex: '1 1 200px', fontSize: 14 }}><b style={{ fontWeight: 500 }}><bdi>{text(row.name)}</bdi></b><small style={{ display: 'block', fontSize: 12, color: 'var(--mute)' }}><bdi>{text(row.tag)}{row.location ? ` · ${text(row.location)}` : ''}</bdi></small></span>
                {row.custody === CUSTODY[0] ? <span className="pill ok">Confirmed</span> : <button type="button" className="btn btn-primary btn-xs" aria-label={`I have ${text(row.name)}`} onClick={() => void have([row.id])}>I have it</button>}
                {row.custody === CUSTODY[1] ? <span className="pill at">Not with me</span> : <button type="button" className="btn btn-secondary btn-xs" aria-label={`${text(row.name)} is not with me`} onClick={() => havent(row)}>Not with me</button>}
              </div>
            ))}
            {!all && sorted.length > FIRST ? <button type="button" className="btn btn-secondary btn-xs" onClick={() => setAll(true)}>Show {sorted.length - FIRST} more</button> : null}
          </section>
        ) : null}
      </div>
      {node}
    </ProtoV2>
  );
}
