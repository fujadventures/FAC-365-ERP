'use client';

import { useState } from 'react';
import { PART_UNITS, partState, partToBuy } from '@/lib/asset-care-rules';
import { CATEGORIES, num, text, type Row } from '@/lib/asset-rules';
import type { FormField } from '@/components/proto-v2/types';
import { Window, type Ask } from '../events/useEvents';
import { money, plural, stampText, type Values } from '../projects/shared';
import { Find, LogTable, RowButtons, Small, Switch } from './careParts';
import { suggest } from './parts';
import { fileHref, unique, type AssetsPage } from './useAssets';

/* The spare parts on the shelf: what is there, what to order, and where each one went. */

const TONE: Record<string, string> = { 'In stock': 'ok', 'Order now': 'at', 'None left': 'cr', Stopped: 'nu' };
const MOVE: Record<string, string> = { In: 'Received', Used: 'Used', Back: 'Put back', Count: 'Counted' };
const SHOWN = 30;

export default function PartsWindow({ page, ask, onClose }: { page: AssetsPage; ask: (next: Ask) => void; onClose: () => void }) {
  const { data, save, staff } = page;
  const [tab, setTab] = useState('parts');
  const [find, setFind] = useState('');
  const [all, setAll] = useState(false);
  const words = find.trim().toLowerCase();
  const act = (action: string, body: Values, message: string) => save('parts', { action, ...body }, message);
  const kept = data.parts.filter(part => part.status !== 'Stopped');
  const buy = kept.filter(partToBuy);
  const byId = new Map(data.parts.map(part => [text(part.id), part]));
  const unit = (part: Row, n: unknown) => `${num(n).toLocaleString('en-US')} ${text(part.unit).toLowerCase()}`;

  const fields = (add: boolean): FormField[] => [
    { name: 'name', label: 'Part', required: true }, { name: 'partNo', label: 'Part number of the maker' }, { name: 'group', label: 'For which category', kind: 'select', options: CATEGORIES }, { name: 'unit', label: 'Counted in', kind: 'select', options: PART_UNITS, required: true },
    ...(add ? [{ name: 'qty', label: 'In stock now', kind: 'number' }, { name: 'cost', label: 'Price of one (AED), if in stock', kind: 'money' }] as FormField[] : []),
    { name: 'minimum', label: 'Order when only this many are left', kind: 'number' }, { name: 'place', label: 'Shelf or room', render: suggest(unique([...data.parts.map(part => part.place), ...page.places])) }, { name: 'supplier', label: 'Supplier', render: suggest(unique([...data.parts.map(part => part.supplier), ...data.covers.map(cover => cover.provider)])) },
  ];
  const edit = (part?: Row) => ask({ title: part ? `Edit ${text(part.name)}` : 'Add a spare part', submit: 'Save', ...(part ? {} : { note: 'When the stock falls to the number you set, the team is told once.' }), initial: part ? Object.fromEntries(['name', 'partNo', 'group', 'unit', 'minimum', 'place', 'supplier'].map(key => [key, text(part[key])])) : { unit: PART_UNITS[0] }, fields: fields(!part), onSave: v => act('save', { ...v, ...(part ? { id: text(part.id) } : {}) }, part ? 'Saved' : 'Part added') });
  const receive = (part: Row) => ask({ title: `Receive ${text(part.name)}`, submit: 'Add to stock', initial: { cost: num(part.cost) ? text(part.cost) : '' }, fields: [{ name: 'qty', label: `How many (${text(part.unit).toLowerCase()})`, kind: 'number', required: true }, { name: 'cost', label: 'Price of one (AED)', kind: 'money', required: true }, { name: 'note', label: 'Order or invoice number' }, { name: 'files', label: 'Invoice', kind: 'file' }], onSave: v => act('receive', { ...v, id: text(part.id) }, 'Added to stock') });
  const count = (part: Row) => ask({ title: `Correct the count: ${text(part.name)}`, submit: 'Save count', note: `The ERP says ${unit(part, part.qty)}.`, fields: [{ name: 'qty', label: 'Counted now', kind: 'number', required: true }, { name: 'reason', label: 'Why is it different?', kind: 'textarea', required: true }], onSave: v => act('count', { ...v, id: text(part.id) }, 'Count saved') });
  const stop = (part: Row) => ask({ title: `Stop keeping ${text(part.name)}`, submit: 'Stop keeping it', note: 'It stays in the list with its history. Edit it to keep it again.', fields: [], onSave: () => act('stop', { id: text(part.id) }, 'No longer kept') });

  const rows = data.parts.filter(part => !words || `${text(part.name)} ${text(part.partNo)} ${text(part.ref)} ${text(part.group)} ${text(part.place)} ${text(part.supplier)}`.toLowerCase().includes(words)).sort((a, b) => Number(a.status === 'Stopped') - Number(b.status === 'Stopped') || Number(partToBuy(b)) - Number(partToBuy(a)) || text(a.name).localeCompare(text(b.name)));
  const moves = [...data.partMoves].reverse().filter(move => !words || `${text(byId.get(text(move.partId))?.name)} ${text(move.jobRef)} ${text(move.assetName)}`.toLowerCase().includes(words));
  const total = tab === 'parts' ? rows.length : moves.length;
  const cut = <T,>(list: T[]) => all ? list : list.slice(0, SHOWN);

  return (
    <Window wide title="Spare parts" onClose={onClose} footer={staff ? <button type="button" className="btn btn-primary" onClick={() => edit()}>Add a part</button> : undefined}>
      <p className="fnote">{plural(kept.length, 'part')} kept, worth {money(Math.round(kept.reduce((sum, part) => sum + num(part.qty) * num(part.cost), 0)))}. {buy.length ? `${plural(buy.length, 'part')} to order.` : 'Nothing to order.'} A part goes to a job with “Use a part” on the work order.</p>
      <Switch label="What to show" options={[{ key: 'parts', label: 'Stock' }, { key: 'moves', label: 'In and out' }]} value={tab} onChange={key => { setTab(key); setAll(false); }} />
      <Find id="part-find" label="Find a part" value={find} onChange={setFind} />
      {tab === 'parts' ? <LogTable head={['Part', 'Stock', 'Price', 'Place', '']} empty={words ? 'No part matches.' : 'No spare part yet. Add the first one with the button below.'} rows={cut(rows).map(part => { const state = partState(part); return { key: text(part.id), cells: [
        <><b><bdi>{text(part.name)}</bdi></b><Small>{[part.ref, part.partNo, part.group].map(text).filter(Boolean).join(' · ')}</Small></>, <>{unit(part, part.qty)} <span className={`pill ${TONE[state]}`}>{state}</span>{num(part.minimum) ? <Small>Order at {num(part.minimum)}</Small> : null}</>, num(part.cost) ? money(num(part.cost)) : '—', <>{text(part.place) || '—'}{part.supplier ? <Small>{text(part.supplier)}</Small> : null}{page.filesOf(part.id).map((file, i) => <a key={text(file.id)} href={fileHref(file.id)} style={{ display: 'inline-block', padding: '4px 0', marginInlineEnd: 8, fontSize: 12, color: 'var(--ocean)' }}>{`Invoice ${i + 1}`}</a>)}</>,
        <RowButtons key="b" items={staff ? [part.status !== 'Stopped' && { label: 'Receive', run: () => receive(part) }, part.status !== 'Stopped' && { label: 'Count', run: () => count(part) }, { label: 'Edit', run: () => edit(part) }, part.status !== 'Stopped' && !num(part.qty) && { label: 'Stop keeping', run: () => stop(part) }] : []} />,
      ] }; })} /> : <LogTable head={['When', 'Part', 'Change', 'Left', 'For']} empty={words ? 'Nothing matches.' : 'Nothing came in or went out yet.'} rows={cut(moves).map(move => { const part = byId.get(text(move.partId)) || {}; return { key: text(move.id), cells: [
        <>{stampText(move.at)}<Small>{text(move.by)}</Small></>, text(part.name), `${MOVE[text(move.type)]} ${num(move.qty) > 0 ? '+' : ''}${num(move.qty)}`, unit(part, move.after), <>{[move.jobRef, move.assetName].map(text).filter(Boolean).join(' · ') || text(move.note) || '—'}</>,
      ] }; })} />}
      {!all && total > SHOWN ? <button type="button" className="btn btn-secondary btn-xs" style={{ marginTop: 10 }} onClick={() => setAll(true)}>Show {total - SHOWN} more</button> : null}
    </Window>
  );
}
