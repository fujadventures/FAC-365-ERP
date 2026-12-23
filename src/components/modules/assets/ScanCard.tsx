'use client';

import { useCallback, useEffect, useState } from 'react';
import Icon from '@/components/proto-v2/icons';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField } from '@/components/proto-v2/types';
import { apiJson } from '@/lib/api-client';
import { CONDITIONS, decodeTag, list, RETURN_CONDITIONS, TAG_STATES, text, type Row } from '@/lib/asset-rules';
import { useAsk } from '../events/useEvents';
import { dayText, post, type Saved, type Values } from '../projects/shared';
import { lighten, SIGNATURE, suggest } from './parts';
import { STAGE_TONE } from './stages';

/*
 * What a phone shows after it scans the QR code on an asset, and the page
 * where anybody types a tag to report a fault. Everyone may report; the Assets
 * team also hands out, takes back and counts from here.
 */

interface Card { staff: boolean; today: string; asset: Row; requests?: Row[]; count?: Row | null; people?: string[]; places?: string[] }
const PLACE = 'fac_count_place';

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

  const asset = card?.asset;
  const send = async (area: string, body: Row, message?: string): Promise<Saved> => {
    const result = await post(`/api/assets/command/${area}`, await lighten(body) as Row, message);
    if (!result.error) await load(tag);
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

  const stage = text(asset?.status);
  const facts: [string, string][] = asset ? [
    ['Tag', text(asset.tag)], ['Category', text(asset.category)], ['Place', text(asset.location) || text(asset.site) || '—'],
    ...(card?.staff ? [['Holder', text(asset.holder) || '—'], ['Condition', text(asset.condition) || '—'], ...(asset.nextCheck ? [['Next check', dayText(asset.nextCheck)]] : []), ...(asset.why ? [['Why it cannot go out', text(asset.why)]] : [])] as [string, string][] : []),
    ...(card?.requests || []).map((r): [string, string] => [text(r.status) === 'Issued' ? 'Out with' : 'Booked by', `${text(r.empName)}${r.tripName ? ` · ${text(r.tripName)}` : ''}${r.returnDate ? ` · until ${dayText(r.returnDate)}` : ''}`]),
  ] : [];

  return (
    <ProtoV2 label="Scanned asset">
      <div style={{ maxWidth: 620, margin: '0 auto', display: 'grid', gap: 16 }}>
        <h1 style={{ fontSize: 22, margin: 0 }}>{asset ? text(asset.name) : 'Report an asset fault'}</h1>
        <form className="pn" style={{ margin: 0 }} onSubmit={e => { e.preventDefault(); const next = decodeTag(typed.trim()); if (!next) return; setTyped(''); setCard(null); if (next === tag) void load(next); else setTag(next); }}>
          <div className="ff"><label htmlFor="scan-tag">{asset ? 'Open another asset' : 'Tag of the asset'}</label><input id="scan-tag" autoComplete="off" placeholder="Scan the QR, or type the tag" value={typed} onChange={e => setTyped(e.target.value)} /></div>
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
              <button type="button" className={`btn ${card?.staff ? 'btn-secondary' : 'btn-primary'}`} onClick={report}><Icon name="alert" size={16} />Report a fault</button>
            </div>
          </section>
        ) : null}
      </div>
      {node}
    </ProtoV2>
  );
}
