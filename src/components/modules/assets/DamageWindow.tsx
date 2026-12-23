'use client';

import { useState } from 'react';
import { CLAIM_WAITING, damageClosed, damageCost, insuranceOn, WHO_PAYS } from '@/lib/asset-care-rules';
import { DAMAGE_KINDS, jobOpen, num, text, type Row } from '@/lib/asset-rules';
import type { FormField } from '@/components/proto-v2/types';
import { Window, type Ask } from '../events/useEvents';
import { dayText, money, plural, type Values } from '../projects/shared';
import { Find, LogTable, RowButtons, Small } from './careParts';
import { pickAsset } from './parts';
import { fileHref, unique, type AssetsPage } from './useAssets';

/* What was damaged, lost or in an accident: who had it, what it cost, what the insurance paid, and who pays. */

const TONE: Record<string, string> = { Open: 'at', [CLAIM_WAITING]: 'in', Closed: 'nu' };
const SHOWN = 30;

/** The questions of a damage record. From a work order the asset is already known. */
export const damageAsk = (page: AssetsPage, { before, job }: { before?: Row; job?: Row } = {}): Ask => {
  const FIELDS: FormField[] = [
    ...(before || job ? [] : [{ name: 'assetId', label: 'Asset', required: true, render: pickAsset(page.live) }]),
    { name: 'kind', label: 'What was it', kind: 'select', options: DAMAGE_KINDS, required: true }, { name: 'on', label: 'When', kind: 'date', required: true }, { name: 'what', label: 'What happened', kind: 'textarea', required: true }, { name: 'person', label: before ? 'Who had it' : 'Who had it (empty: the driver of that day or the holder)', kind: 'select', options: unique([before?.person, ...page.people]) },
    { name: 'place', label: 'Where' }, { name: 'policeNo', label: 'Police report number' }, { name: 'otherParty', label: 'Other party' }, ...(job || before?.jobId ? [] : [{ name: 'cost', label: 'Cost (AED), if known', kind: 'money' } as FormField]), { name: 'files', label: 'Photos or police report', kind: 'file' },
  ];
  return {
    title: before ? `Edit ${text(before.ref)}` : 'Record damage or an accident', submit: 'Save', ...(job ? { note: 'The cost comes from the work order when it is done.' } : {}), fields: FIELDS,
    initial: before ? Object.fromEntries(['kind', 'on', 'what', 'person', 'place', 'policeNo', 'otherParty', 'cost'].map(key => [key, text(before[key])])) : { kind: DAMAGE_KINDS[0], on: page.today, ...(job ? { what: text(job.description) || text(job.title) } : {}) },
    onSave: async v => { const result = await page.save('damage', { action: 'save', ...v, ...(before ? { id: before.id } : {}), ...(job ? { jobId: job.id } : {}) }); return result.error ? result : { message: before ? 'Saved' : `${text(result.data?.ref)} recorded` }; },
  };
};

export default function DamageWindow({ page, ask, onClose }: { page: AssetsPage; ask: (next: Ask) => void; onClose: () => void }) {
  const { data, save, staff, manager, asset } = page;
  const [find, setFind] = useState('');
  const [all, setAll] = useState(false);
  const words = find.trim().toLowerCase();
  const jobOf = (item: Row) => item.jobId ? data.jobs.find(job => job.id === item.jobId) : undefined;
  const act = (action: string, item: Row, v: Values, message: string) => save('damage', { action, id: item.id, ...v }, message);
  const costOf = (item: Row) => item.status === 'Closed' ? num(item.finalCost) : damageCost(item, jobOf(item));

  const claim = (item: Row, insurer: string) => ask({ title: `Claim for ${text(item.ref)}`, submit: 'Save claim', note: `${insurer} covered it on ${dayText(item.on)}. Send the claim to them yourself, then write it here.`, initial: { amount: costOf(item) ? String(costOf(item)) : '' }, fields: [{ name: 'claimNo', label: 'Claim number', required: true }, { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true }, { name: 'files', label: 'Claim papers', kind: 'file' }], onSave: v => act('claim', item, v, 'Claim saved') });
  const answer = (item: Row) => ask({ title: `Answer to claim ${text(item.claimNo)}`, submit: 'Save answer', initial: { amount: text(item.claimed) }, fields: [{ name: 'result', label: 'The insurance says', kind: 'select', options: ['Paid', 'Refused'], required: true }, { name: 'amount', label: 'Amount paid (AED)', kind: 'money' }, { name: 'note', label: 'Note', kind: 'textarea' }], onSave: v => act('claim-result', item, v, 'Answer saved') });
  const close = (item: Row) => ask({ title: `Close ${text(item.ref)}`, submit: 'Close', note: `Cost ${money(costOf(item))}${num(item.paid) ? `, insurance paid ${money(num(item.paid))}` : ''}. This writes down who pays. The ERP takes money from nobody.`, fields: [{ name: 'whoPays', label: 'Who pays', kind: 'select', options: WHO_PAYS, required: true }, { name: 'note', label: 'Why', kind: 'textarea', required: true }], onSave: v => act('close', item, v, 'Closed') });

  const rows = [...data.damages].reverse().filter(item => !words || `${text(item.assetName)} ${text(item.tag)} ${text(item.ref)} ${text(item.person)} ${text(item.kind)} ${text(item.claimNo)}`.toLowerCase().includes(words)).sort((a, b) => Number(damageClosed(a)) - Number(damageClosed(b)) || text(b.on).localeCompare(text(a.on)));
  const open = data.damages.filter(item => !damageClosed(item));
  const year = data.damages.filter(item => text(item.on).startsWith(page.today.slice(0, 4)));
  return (
    <Window wide title="Damage and accidents" onClose={onClose} footer={staff ? <button type="button" className="btn btn-primary" onClick={() => ask(damageAsk(page))}>Record damage</button> : undefined}>
      <p className="fnote">{plural(open.length, 'open record')}. This year: {plural(year.length, 'record')}, cost {money(year.reduce((sum, item) => sum + costOf(item), 0))}, insurance paid {money(year.reduce((sum, item) => sum + num(item.paid), 0))}. A record is made by itself when something comes back damaged or lost.</p>
      <Find id="damage-find" label="Find an asset, a person or a claim" value={find} onChange={setFind} />
      <LogTable head={['Asset', 'What happened', 'Who had it', 'Cost', 'Status', '']} empty={words ? 'Nothing matches.' : 'No damage or accident is written down.'} rows={(all ? rows : rows.slice(0, SHOWN)).map(item => {
        const job = jobOf(item);
        const thing = asset(item.assetId);
        const cover = thing && insuranceOn(data.covers, thing, text(item.on));
        const busy = item.status === CLAIM_WAITING || (!!job && jobOpen(job));
        return { key: text(item.id), cells: [
          <><b><bdi>{text(item.assetName)}</bdi></b><Small>{text(item.ref)} · {text(item.tag)}</Small></>, <>{text(item.kind)} · {dayText(item.on)}<Small>{[item.what, item.place, item.policeNo && `police ${text(item.policeNo)}`, item.otherParty && `other party ${text(item.otherParty)}`].map(text).filter(Boolean).join(' · ')}</Small>{[item.id, item.jobId].filter(Boolean).flatMap(page.filesOf).map((file, i) => <a key={text(file.id)} href={fileHref(file.id)} style={{ display: 'inline-block', padding: '4px 0', marginInlineEnd: 8, fontSize: 12, color: 'var(--ocean)' }}>{`File ${i + 1}`}</a>)}</>, text(item.person) || 'Not known',
          <>{costOf(item) ? money(costOf(item)) : 'Not known yet'}<Small>{[job && `${text(job.ref) || text(job.woNo)}${jobOpen(job) ? ', not finished' : ''}`, num(item.paid) && `insurance paid ${money(num(item.paid))}`].filter(Boolean).join(' · ')}</Small></>,
          <><span className={`pill ${TONE[text(item.status)] || 'nu'}`}>{text(item.status)}</span><Small>{damageClosed(item) ? `${text(item.whoPays)}. ${text(item.closeNote)}` : item.status === CLAIM_WAITING ? `${text(item.insurer)} · ${text(item.claimNo)}` : item.answer === 'Refused' ? 'The insurance refused' : cover || num(item.paid) ? '' : 'No insurance on that day'}</Small></>,
          <RowButtons key="b" items={staff && !damageClosed(item) ? [item.status === CLAIM_WAITING ? { label: 'Add answer', run: () => answer(item) } : cover && !num(item.paid) && { label: 'Insurance claim', run: () => claim(item, text(cover.provider)) }, { label: 'Edit', run: () => ask(damageAsk(page, { before: item })) }, manager && !busy && { label: 'Close', run: () => close(item) }] : []} />,
        ] };
      })} />
      {!all && rows.length > SHOWN ? <button type="button" className="btn btn-secondary btn-xs" style={{ marginTop: 10 }} onClick={() => setAll(true)}>Show {rows.length - SHOWN} more</button> : null}
    </Window>
  );
}
