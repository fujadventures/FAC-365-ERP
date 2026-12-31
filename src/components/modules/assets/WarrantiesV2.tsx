'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { CATEGORIES, COVER_TYPES, COVERAGE, coversAsset, coverStage, coverType as typeOf, isPaper, daysFrom, groupOf, jobCost, jobDone, num, text, type Row } from '@/lib/asset-rules';
import { useAsk } from '../events/useEvents';
import { REASON } from '../marketing/useMarketing';
import { average, Bars, dayText, money, Panel, plural, short, sum, type Values } from '../projects/shared';
import { pickAsset, suggest } from './parts';
import { HOME, unique, useAssets } from './useAssets';

/* Assets · Warranties & Contracts (07-Assets--warranties.html). */

const TONE: Record<string, Tone> = { Active: 'ok', 'Ending soon': 'at', Expired: 'nu' };
const openClaim = (c: Row) => ['Filed', 'Open', 'Submitted'].includes(text(c.status));

export default function WarrantiesV2({ start }: { start?: PageConfig<Row>['start'] } = {}) {
  const page = useAssets();
  const { data, today, save, asset, usable, staff } = page;
  const { ask, node } = useAsk();

  const config = useMemo<PageConfig<Row>>(() => {
    const year = today.slice(0, 4);
    const stage = (c: Row) => coverStage(c, today);
    const nameOf = (c: Row) => text(c.group) || page.nameOf(c.assetId, c.assetName || c.name);
    const claimsOf = (c: Row) => data.claims.filter(claim => claim.warrantyId === c.id);
    const act = (action: string, message: string) => (c: Row, v?: Values) => save('warranties', { action, id: c.id, ...v }, message);
    const providers = unique(data.covers.map(c => c.provider));
    const jobLabel = (j: Row) => `${text(j.ref) || text(j.woNo)} · ${text(j.title)}`;
    const jobsFor = (assetId: unknown) => data.jobs.filter(j => j.assetId === assetId && !j.claimId);
    const claimFields = (one?: string): FormField[] => [
      { name: 'workOrder', label: 'Work order', kind: 'select', optionsOf: v => jobsFor(one || v.assetId).map(jobLabel) }, { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true }, { name: 'problem', label: 'Problem', kind: 'textarea', required: true, wide: true }, { name: 'files', label: 'Photos or quote', kind: 'file', wide: true },
    ];
    const claimBody = (v: Values, assetId: string) => ({ action: 'claim', assetId, workOrderId: jobsFor(assetId).find(j => jobLabel(j) === v.workOrder)?.id, amount: v.amount, problem: v.problem, files: v.files });
    const fields = (add: boolean): FormField[] => [
      { name: 'type', label: 'Type', kind: 'select', options: COVER_TYPES, required: true }, { name: 'provider', label: 'Provider or authority', required: true, render: suggest(providers) }, { name: 'assetId', label: 'Asset', wide: true, render: pickAsset(usable) }, { name: 'group', label: 'Or a whole category', kind: 'select', options: CATEGORIES },
      { name: 'coverage', label: 'Coverage (warranty or contract)', kind: 'select', options: COVERAGE }, { name: 'startDate', label: 'Starts', kind: 'date', required: true }, { name: 'endDate', label: 'Ends', kind: 'date', required: true }, { name: 'responseHours', label: 'Response time (hours)', kind: 'number' }, { name: 'cost', label: 'Cost (AED)', kind: 'money' },
      { name: 'certificate', label: 'Certificate or contract', kind: 'file', wide: true, required: add },
    ];
    const answer = (claim: Row) => ask({
      title: `Answer to ${text(claim.ref) || 'the claim'}`, submit: 'Save answer', fields: [{ name: 'result', label: 'The provider says', kind: 'select', options: ['Accepted', 'Refused'], required: true }, { name: 'savedAmount', label: 'Amount the provider pays (AED)', kind: 'money' }, { name: 'note', label: 'Note', kind: 'textarea' }], initial: { savedAmount: text(claim.amount) },
      onSave: v => save('warranties', { action: 'claim-result', id: claim.id, ...v }, 'Answer saved'),
    });
    /** Jobs paid although a warranty covered them. */
    const missed = data.jobs.filter(j => j.coverId && !j.claimId && jobDone(j) && jobCost(j) > 0);
    return {
      title: 'Warranties & Contracts', purpose: 'Assets · warranties, service contracts and the providers behind them — never pay for a repair that is covered', crumb: 'Warranties & Contracts', home: HOME, icon: 'award', titleFirst: true, onRefresh: page.reload, ...(start ? { start } : {}),
      note: 'When a work order is raised, the warranty is checked first: “Covered — claim, do not pay”.',
      idOf: c => text(c.id), detailRef: c => text(c.ref) || text(c.contractRef) || text(c.id), detailTitle: c => `${nameOf(c)} · ${text(c.provider)}`, statusOf: stage, statusTone: TONE, dateOf: c => text(c.endDate).slice(0, 10), listTitle: 'Warranties and contracts', emptyText: 'No warranty or contract yet. Add the first one with its certificate.',
      searchText: c => [nameOf(c), c.provider, c.ref, typeOf(c)].map(text).join(' '),
      columns: [
        { key: 'name', label: 'Asset or group', value: nameOf, clamp: true }, { key: 'provider', label: 'Provider' }, { key: 'ref', label: 'Ref', kind: 'ref', value: c => text(c.ref) || text(c.contractRef) || '—' }, { key: 'type', label: 'Type', value: typeOf }, { key: 'coverage', label: 'Coverage', value: c => text(c.coverage) || text(c.coverageDetails) || '—' },
        { key: 'endDate', label: 'Ends', kind: 'date', value: c => c.endDate ? dayText(c.endDate) : '—' }, { key: 'claims', label: 'Claims', value: c => { const list = claimsOf(c); const saved = sum(list, x => num(x.savedAmount)); return list.length ? `${list.length}${saved ? ` · ${money(saved)} saved` : ''}` : '0'; } }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: all => {
        const live = all.filter(c => stage(c) !== 'Expired');
        const covered = usable.filter(a => live.some(c => !isPaper(c) && coversAsset(c, a))).length;
        const ending = all.filter(c => stage(c) === 'Ending soon');
        const fleet = ending.filter(c => { const a = asset(c.assetId); return ['Boats', 'Vehicles'].includes(text(c.group) || (a ? groupOf(a) : '')); }).length;
        const won = data.claims.filter(c => c.status === 'Accepted' && text(c.decidedAt).startsWith(year));
        const open = data.claims.filter(openClaim);
        const contracts = ending.filter(c => typeOf(c) === COVER_TYPES[1]);
        return [
          { label: 'Under warranty', value: covered.toLocaleString('en-US'), note: 'Assets covered now', tone: covered ? 'ok' : 'nu', icon: 'award', tab: 'Active' },
          { label: 'Ending in 60 days', value: String(ending.length), note: ending.length ? `${fleet} for boats or vehicles` : 'None', tone: ending.length ? 'at' : 'ok', icon: 'clock', tab: 'Ending soon' },
          { label: 'Saved by claims', value: short(sum(won, c => num(c.savedAmount))), note: `This year · ${plural(won.length, 'claim')} accepted`, tone: won.length ? 'ok' : 'nu', icon: 'coins' },
          { label: 'Open claims', value: String(open.length), note: open.length ? `Average ${plural(Math.round(average(open.map(c => daysFrom(c.filedAt, today)))), 'day')} so far` : 'None waiting', tone: open.length ? 'at' : 'ok', icon: 'inbox' },
          { label: 'Missed claims', value: String(missed.length), note: missed.length ? 'Paid for repairs that were covered' : 'No covered repair was paid', tone: missed.length ? 'cr' : 'ok', icon: 'alert' },
          { label: 'Contracts renewing', value: String(contracts.length), note: contracts[0] ? `Next ${dayText(contracts.map(c => text(c.endDate)).sort()[0])}` : 'None in 60 days', tone: contracts.length ? 'at' : 'nu', icon: 'refresh' },
        ];
      },
      panels: () => {
        const open = data.claims.filter(openClaim);
        const scores = providers.map(provider => {
          const answered = data.claims.filter(c => data.covers.some(cover => cover.id === c.warrantyId && cover.provider === provider) && c.decidedAt);
          const good = answered.filter(c => { const hours = num(data.covers.find(cover => cover.id === c.warrantyId)?.responseHours) || 72; return (Date.parse(text(c.decidedAt)) - Date.parse(text(c.filedAt))) / 3600000 <= hours; });
          return { provider, n: answered.length, share: answered.length ? good.length / answered.length : 0 };
        }).filter(p => p.n).sort((a, b) => b.share - a.share);
        return <>
          <Panel title="Open claims" sub="Waiting on the provider" icon="inbox" empty={!open.length && 'No claim is waiting.'}>
            {open.slice(0, 6).map(claim => <div key={text(claim.id)} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', padding: '8px 0', borderBottom: '1px solid var(--line)' }}><span style={{ flex: 1, minWidth: 150 }}><b>{text(claim.ref) || 'Claim'} · {page.nameOf(claim.assetId)}</b><small style={{ display: 'block', fontSize: 12, color: 'var(--mute)' }}>{money(num(claim.amount))} · filed {dayText(claim.filedAt)} · {text(claim.notes)}</small></span>{staff ? <button type="button" className="btn btn-secondary btn-xs" onClick={() => answer(claim)}>Add answer</button> : null}</div>)}
          </Panel>
          <Panel title="Service providers · SLA score" sub="Claims answered inside the promised time" icon="star" empty={!scores.length && 'No claim was answered yet, so there is no score.'}><Bars items={scores.map(p => ({ label: `${p.provider} · ${plural(p.n, 'claim')}`, share: p.share, text: `${Math.round(p.share * 100)}`, tone: p.share >= 0.9 ? 'ok' : p.share >= 0.75 ? 'at' : 'cr' }))} /></Panel>
        </>;
      },
      tabs: Object.keys(TONE).map(label => ({ label, match: (c: Row) => stage(c) === label })),
      filters: [{ key: 'type', label: 'Type', value: typeOf }, { key: 'provider', label: 'Provider', value: c => text(c.provider) }],
      flow: ['Added', 'Active', 'Ending soon', 'Renewed or ended'], flowStage: c => stage(c) === 'Expired' ? 'Renewed or ended' : text(c.startDate).slice(0, 10) > today ? 'Added' : stage(c),
      extraButtons: [{ label: 'File a claim', icon: 'send', ...(staff ? {} : { disabledReason: 'The Assets team files claims.' }), form: {
        title: 'File a claim', submit: 'File claim', sections: [{ legend: 'Claim', fields: [{ name: 'assetId', label: 'Asset', required: true, wide: true, render: pickAsset(usable) }, ...claimFields()] }],
        hint: v => { if (!v.assetId) return null; const cover = page.coverOf(asset(v.assetId)); return <p className={`rnote ${cover ? 'ok' : 'cr'}`}><span>{cover ? `Covered by ${text(cover.provider)} until ${dayText(cover.endDate)}.` : 'No warranty or contract covers this asset today.'}</span></p>; },
        onSubmit: v => { const cover = page.coverOf(asset(v.assetId)); return cover ? save('warranties', { ...claimBody(v, v.assetId), id: cover.id }, 'Claim filed') : { error: 'No warranty or contract covers this asset today.' }; },
      } }],
      createLabel: 'Add warranty or contract', onCreate: staff ? () => undefined : undefined,
      form: { title: 'Add warranty or contract', submit: 'Save', flowNote: 'Added → Active → Ending soon → Renewed or ended', hint: v => isPaper({ contractType: v.type }) ? <p className="fnote">{v.type === COVER_TYPES[2] ? 'The registration (licence) of one boat or vehicle.' : 'Insurance of one asset or a whole category.'} It never counts as cover for a repair. The team is told 60, 30 and 7 days before it ends.</p> : null, sections: [{ legend: 'Cover', fields: fields(true) }], onSubmit: v => v.assetId || v.group ? save('warranties', { ...v, action: 'save' }, 'Saved') : { error: 'Choose an asset or a category.' } },
      edit: { title: 'Edit cover', submit: 'Save', sections: [{ legend: 'Cover', fields: fields(false) }], values: c => ({ type: typeOf(c), provider: text(c.provider), assetId: text(c.assetId), group: text(c.group), coverage: text(c.coverage), startDate: text(c.startDate).slice(0, 10), endDate: text(c.endDate).slice(0, 10), responseHours: text(c.responseHours), cost: text(c.cost) }), onSave: (c, v) => save('warranties', { ...v, action: 'save', id: c.id }, 'Saved') },
      canEdit: c => staff && !/ended/i.test(text(c.status)),
      actions: [
        { label: 'File a claim', tone: 'primary', show: c => staff && !isPaper(c) && stage(c) !== 'Expired', ask: { title: 'File a claim', submit: 'File claim', fields: c => [...(c.assetId ? [] : [{ name: 'assetId', label: 'Asset', required: true, render: pickAsset(usable.filter(a => coversAsset(c, a))) } as FormField]), ...claimFields(text(c.assetId) || undefined)] }, run: (c, v) => save('warranties', { ...claimBody(v || {}, text(c.assetId) || text(v?.assetId)), id: c.id }, 'Claim filed') },
        { label: 'Renew', show: c => staff, ask: { title: 'Renew', submit: 'Renew', fields: [{ name: 'endDate', label: 'New end date', kind: 'date', required: true }, { name: 'cost', label: 'Cost (AED)', kind: 'money' }, { name: 'certificate', label: 'New certificate', kind: 'file' }] }, run: act('renew', 'Renewed') },
        { label: 'Let it end', tone: 'danger', show: c => staff && stage(c) !== 'Expired', ask: { title: 'Let it end', submit: 'Let it end', note: 'It stays in the list as ended.', fields: REASON }, run: act('end', 'Ended') },
      ],
      ...page.extras(c => text(c.id), c => claimsOf(c).map(claim => claim.id)),
      more: c => [
        ['Starts', c.startDate ? dayText(c.startDate) : '—'], ['Days left', stage(c) === 'Expired' || !c.endDate ? '—' : String(daysFrom(today, c.endDate))], ['Cost', num(c.cost) ? money(num(c.cost)) : '—'], ['Response time', c.responseHours ? `${text(c.responseHours)} hours` : 'Not agreed'], ...(c.group ? [['Assets in this category', String(usable.filter(a => coversAsset(c, a)).length)] as [string, string]] : []),
        ...claimsOf(c).map((claim): [string, string] => [text(claim.ref) || 'Claim', `${text(claim.status)} · ${money(num(claim.amount))}${num(claim.savedAmount) ? ` · ${money(num(claim.savedAmount))} saved` : ''} · ${text(claim.notes)}`]),
      ],
    };
  }, [page, data, today, save, asset, usable, staff, ask, start]);

  const rows = useMemo(() => [...data.covers].sort((a, b) => Number(coverStage(a, today) === 'Expired') - Number(coverStage(b, today) === 'Expired') || text(a.endDate).localeCompare(text(b.endDate))), [data.covers, today]);
  return <ProtoV2 label="Warranties and contracts"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} />{node}</ProtoV2>;
}
