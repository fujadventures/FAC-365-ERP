'use client';

import { useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import Icon from '@/components/proto-v2/icons';
import { FileField } from '@/components/proto-v2/PageV2';
import type { FormField } from '@/components/proto-v2/types';
import { decodeTag, list, placeOf, placeText, RETURN_CONDITIONS, text, type Answer, type RequestItem, type Row } from '@/lib/asset-rules';

/*
 * The fields the Assets pages need besides the usual ones: find an asset by
 * name or by scanning it, sign, tick what is handed over, answer a checklist.
 * Each one holds a single text value, like every other form field.
 */

const LINE = { border: '1px solid var(--line)', borderRadius: 10 } as const;
const WRAP = { display: 'flex', flexWrap: 'wrap', gap: 6 } as const;
const same = (a: unknown, b: unknown) => text(a).toLowerCase() === text(b).toLowerCase();
export const tagOf = (asset?: Row) => text(asset?.assetTag) || text(asset?.id);
/** The asset a scanned address or a typed tag means. */
export const byCode = (assets: Row[], code: string) => { const wanted = decodeTag(code.trim()); return wanted ? assets.find(a => same(a.assetTag, wanted)) || assets.find(a => same(a.id, wanted)) || assets.find(a => same(a.serialNo, wanted)) : undefined; };

/* ── Pictures ──────────────────────────────────────────────────────────── */

const MOST = 1600;
async function smaller(file: { name: string; size: number; data: string }) {
  if (!/^data:image\//.test(file.data) || file.size < 400_000) return file;
  const image = new Image();
  image.src = file.data;
  try { await image.decode(); } catch { return file; }
  const scale = Math.min(1, MOST / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  const draw = canvas.getContext('2d');
  if (!draw) return file;
  draw.fillStyle = '#fff';
  draw.fillRect(0, 0, canvas.width, canvas.height);
  draw.drawImage(image, 0, 0, canvas.width, canvas.height);
  const data = canvas.toDataURL('image/jpeg', 0.8);
  return data.length < file.data.length ? { name: file.name.replace(/\.\w+$/, '') + '.jpg', size: Math.round(data.length * 0.75), data } : file;
}
/** Makes the photos inside a change small enough to send: a phone photo is 4 to 8 MB. */
export async function lighten(value: unknown): Promise<unknown> {
  if (typeof value === 'string') {
    if (!value.startsWith('[') || !value.includes('"data:image/') && !value.includes('\\"data:image/')) return value;
    return JSON.stringify(await lighten(list(value)));
  }
  if (Array.isArray(value)) return Promise.all(value.map(lighten));
  if (!value || typeof value !== 'object') return value;
  const row = value as Row;
  if (typeof row.data === 'string' && typeof row.name === 'string') return smaller(row as { name: string; size: number; data: string });
  return Object.fromEntries(await Promise.all(Object.entries(row).map(async ([key, inner]) => [key, await lighten(inner)])));
}

/* ── Fields ────────────────────────────────────────────────────────────── */

type Draw = NonNullable<FormField['render']>;
type FieldProps = Parameters<Draw>[0];

function Suggest({ id, value, onChange, options }: FieldProps & { options: string[] }) {
  return <><input id={id} list={`${id}-list`} autoComplete="off" value={value} onChange={e => onChange(e.target.value)} /><datalist id={`${id}-list`}>{options.map(option => <option key={option} value={option} />)}</datalist></>;
}
/** A text field that offers the words already in use. */
export const suggest = (options: string[]): Draw => field => <Suggest {...field} options={options} />;

function AssetPicker({ id, value, onChange, assets, many }: FieldProps & { assets: Row[]; many?: boolean }) {
  const [words, setWords] = useState('');
  const [missing, setMissing] = useState(false);
  const chosen = many ? list<string>(value) : value ? [value] : [];
  const find = words.trim().toLowerCase();
  const hits = useMemo(() => find.length < 2 ? [] : assets.filter(a => !chosen.includes(text(a.id)) && `${text(a.name)} ${tagOf(a)} ${text(a.serialNo)} ${text(a.location)}`.toLowerCase().includes(find)).slice(0, 8), [assets, find, value]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (asset: Row) => { onChange(many ? JSON.stringify([...new Set([...chosen, text(asset.id)])]) : text(asset.id)); setWords(''); setMissing(false); };
  const drop = (key: string) => { const left = chosen.filter(item => item !== key); onChange(many ? left.length ? JSON.stringify(left) : '' : ''); };
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {many || !chosen.length ? <input id={id} autoComplete="off" placeholder="Scan the QR, or type a name or tag" value={words} onChange={e => { setWords(e.target.value); setMissing(false); }}
        onKeyDown={e => { if (e.key !== 'Enter') return; e.preventDefault(); const asset = byCode(assets, words) || (hits.length === 1 ? hits[0] : undefined); if (asset) pick(asset); else setMissing(!!words.trim()); }} /> : null}
      {hits.length ? <div role="listbox" aria-label="Matching assets" style={{ ...LINE, overflow: 'hidden', maxHeight: 260, overflowY: 'auto' }}>{hits.map(asset => (
        <button key={text(asset.id)} type="button" role="option" aria-selected={false} onClick={() => pick(asset)} style={{ display: 'block', width: '100%', minHeight: 40, padding: '6px 12px', border: 0, borderBottom: '1px solid var(--line)', background: '#fff', font: 'inherit', fontSize: 13, textAlign: 'start', cursor: 'pointer', color: 'var(--ink)' }}>
          <b>{text(asset.name)}</b><small style={{ display: 'block', fontSize: 12, color: 'var(--mute)' }}>{tagOf(asset)} · {placeText(placeOf(asset.location)) || 'No place'}</small>
        </button>
      ))}</div> : null}
      {missing || (find.length >= 2 && !hits.length) ? <small role="status" style={{ fontSize: 12, color: 'var(--crit)' }}>No asset here has this name or tag.</small> : null}
      {chosen.length ? <span style={WRAP}>{chosen.map(key => { const asset = assets.find(a => a.id === key); return <button key={key} type="button" className="btn btn-secondary btn-xs" aria-label={`Remove ${text(asset?.name) || key}`} onClick={() => drop(key)}>{text(asset?.name) || key} · {tagOf(asset) || key}<Icon name="x" size={13} /></button>; })}</span> : null}
    </div>
  );
}
/** Finds one asset; the value is its id. */
export const pickAsset = (assets: Row[]): Draw => field => <AssetPicker {...field} assets={assets} />;
/** Finds several; the value is a JSON list of ids. */
export const pickAssets = (assets: Row[]): Draw => field => <AssetPicker {...field} assets={assets} many />;

function Signature({ id, value, onChange }: FieldProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const down = useRef(false);
  const at = (e: PointerEvent<HTMLCanvasElement>) => { const box = e.currentTarget.getBoundingClientRect(); return [(e.clientX - box.left) * e.currentTarget.width / box.width, (e.clientY - box.top) * e.currentTarget.height / box.height] as const; };
  const start = (e: PointerEvent<HTMLCanvasElement>) => {
    const draw = e.currentTarget.getContext('2d');
    if (!draw) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    down.current = true;
    draw.lineWidth = 3; draw.lineCap = 'round'; draw.lineJoin = 'round'; draw.strokeStyle = '#27251F';
    draw.beginPath(); draw.moveTo(...at(e));
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => { if (!down.current) return; const draw = e.currentTarget.getContext('2d'); draw?.lineTo(...at(e)); draw?.stroke(); };
  const stop = (e: PointerEvent<HTMLCanvasElement>) => { if (!down.current) return; down.current = false; onChange(e.currentTarget.toDataURL('image/png')); };
  const clear = () => { const canvas = ref.current; canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height); onChange(''); };
  return (
    <div style={{ display: 'grid', gap: 8, justifyItems: 'start' }}>
      <canvas id={id} ref={ref} width={720} height={200} role="img" aria-label={value ? 'Signed' : 'Sign here with a finger or the mouse'} onPointerDown={start} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} style={{ ...LINE, width: '100%', height: 130, background: '#fff', touchAction: 'none', cursor: 'crosshair' }} />
      <button type="button" className="btn btn-secondary btn-xs" onClick={clear} disabled={!value}><Icon name="undo" size={14} />Clear signature</button>
    </div>
  );
}
export const SIGNATURE: FormField = { name: 'signature', label: 'Signature of the person who takes it', required: true, wide: true, render: field => <Signature {...field} /> };

interface Picked { assetId: string; condition: string; note?: string }
function Items({ id, value, onChange, items, conditions, note }: FieldProps & { items: RequestItem[]; conditions: string[]; note?: boolean }) {
  const [code, setCode] = useState('');
  const [said, setSaid] = useState('');
  const picked = list<Picked>(value);
  const save = (next: Picked[]) => onChange(next.length ? JSON.stringify(next) : '');
  const set = (assetId: string, patch: Partial<Picked> | null) => {
    const others = picked.filter(item => item.assetId !== assetId);
    const old = picked.find(item => item.assetId === assetId);
    save(patch ? [...others, { assetId, condition: 'Good', ...old, ...patch }] : others);
  };
  const scan = () => {
    const wanted = decodeTag(code.trim());
    const item = items.find(one => same(one.tag, wanted) || same(one.assetId, wanted));
    setSaid(item ? `${item.name} ticked` : 'This tag is not on the list.');
    if (item) set(item.assetId, {});
    setCode('');
  };
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <input id={id} autoComplete="off" placeholder="Scan each QR, or tick the items below" value={code} onChange={e => setCode(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (code.trim()) scan(); } }} />
      <small role="status" style={{ fontSize: 12, color: 'var(--mute)' }}>{said || `${picked.length} of ${items.length} ticked`}</small>
      <div style={LINE}>{items.map((item, i) => {
        const on = picked.find(one => one.assetId === item.assetId);
        return (
          <div key={item.assetId} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 130px', gap: 10, alignItems: 'center', padding: '8px 12px', borderTop: i ? '1px solid var(--line)' : 0 }}>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 32, cursor: 'pointer' }}>
              <input type="checkbox" checked={!!on} onChange={e => set(item.assetId, e.target.checked ? {} : null)} style={{ width: 18, height: 18, flex: 'none' }} />
              <span>{item.name}<small style={{ display: 'block', fontSize: 12, color: 'var(--mute)' }}>{item.tag || item.assetId}</small></span>
            </label>
            <select aria-label={`Condition of ${item.name}`} disabled={!on} value={on?.condition || 'Good'} onChange={e => set(item.assetId, { condition: e.target.value })}>{conditions.map(c => <option key={c}>{c}</option>)}</select>
            {note && on && on.condition !== 'Good' ? <input aria-label={`Note about ${item.name}`} placeholder="What is wrong with it?" value={on.note || ''} onChange={e => set(item.assetId, { note: e.target.value })} style={{ gridColumn: '1 / -1' }} /> : null}
          </div>
        );
      })}</div>
      {picked.length < items.length ? <button type="button" className="btn btn-secondary btn-xs" style={{ justifySelf: 'start' }} onClick={() => save(items.map(item => picked.find(one => one.assetId === item.assetId) || { assetId: item.assetId, condition: 'Good' }))}><Icon name="checks" size={14} />Tick all</button> : null}
    </div>
  );
}
export const itemsField = (label: string, items: RequestItem[], conditions: string[] = RETURN_CONDITIONS, note = false): FormField => ({ name: 'items', label, required: true, wide: true, render: field => <Items {...field} items={items} conditions={conditions} note={note} /> });

type Given = Omit<Answer, 'photo'> & { photo?: string };
const RESULTS: Answer['result'][] = ['Pass', 'Fail', 'Not used'];
function Checks({ id, value, onChange, items }: FieldProps & { items: string[] }) {
  const [big, setBig] = useState('');
  const given = list<Given>(value);
  const set = (item: string, patch: Partial<Given>) => { const old = given.find(one => one.item === item); onChange(JSON.stringify([...given.filter(one => one.item !== item), { item, result: 'Pass', ...old, ...patch }])); };
  return (
    <div id={id} style={LINE}>
      <p className="fnote" style={{ margin: 0, padding: '8px 12px' }}>{given.length} of {items.length} answered</p>
      {items.map(item => {
        const answer = given.find(one => one.item === item);
        return (
          <div key={item} style={{ display: 'grid', gap: 8, padding: '10px 12px', borderTop: '1px solid var(--line)' }}>
            <b style={{ fontSize: 13, fontWeight: 500 }}>{item}</b>
            <span className="seg2" role="group" aria-label={item} style={{ justifySelf: 'start' }}>{RESULTS.map(result => <button key={result} type="button" className={answer?.result === result ? 'on' : ''} aria-pressed={answer?.result === result} onClick={() => set(item, { result })}>{result}</button>)}</span>
            {answer?.result === 'Fail' ? <>
              <input aria-label={`What is wrong: ${item}`} placeholder="What is wrong?" value={answer.note || ''} onChange={e => set(item, { note: e.target.value })} />
              <FileField id={`${id}-${items.indexOf(item)}`} value={answer.photo} onChange={photo => { setBig(''); set(item, { photo }); }} onTooBig={names => setBig(`${names.join(', ')} is over 10 MB.`)} />
            </> : null}
          </div>
        );
      })}
      {big ? <small role="alert" style={{ display: 'block', padding: 12, fontSize: 12, color: 'var(--crit)' }}>{big}</small> : null}
    </div>
  );
}
export const checksField = (items: string[]): FormField => ({ name: 'answers', label: 'Checklist', required: true, wide: true, render: field => <Checks {...field} items={items} /> });

/** Boxes to tick; the value is a JSON list. */
export const ticks = (options: { key: string; label: ReactNode }[]): Draw => ({ id, value, onChange }) => {
  const on = list<string>(value);
  return <div id={id} role="group" style={{ display: 'grid', gap: 4, maxHeight: 260, overflowY: 'auto', ...LINE, padding: '6px 12px' }}>{options.map(({ key, label }) => (
    <label key={key} style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 32, cursor: 'pointer' }}>
      <input type="checkbox" checked={on.includes(key)} onChange={e => { const next = e.target.checked ? [...on, key] : on.filter(item => item !== key); onChange(next.length ? JSON.stringify(next) : ''); }} style={{ width: 18, height: 18, flex: 'none' }} /><span>{label}</span>
    </label>
  ))}</div>;
};
