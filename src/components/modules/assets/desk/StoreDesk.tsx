'use client';

import { useMemo } from 'react';
import { Card, Facts, Steps } from '@/components/proto-v2/desk';
import type { Kpi, Tone } from '@/components/proto-v2/types';
import {
  assetStage, countOpen, coverStage, coverType, coversAsset, COVERAGE, COVER_TYPES, daysFrom, groupOf, isPaper, isQuarantined, jobCost, jobDone, jobOpen, lineStage, num, placeOf, placeText, TAG_STATES, text, type Row,
} from '@/lib/asset-rules';
import { percent } from '../../marketing/useMarketing';
import { dayText, money, plural, sum, type Saved } from '../../projects/shared';
import { tagOf } from '../useAssets';
import { Actions, Btn, DeskPage, goDesk, Grid, List, MiniTable, Pill, Section, Tip, useDesk, type ListItem, type Report } from './shared';

/* Assets · Warranties & Contracts, and Stock Count & Locations. */

type Desk = ReturnType<typeof useDesk>;
const day = (value: unknown) => text(value).slice(0, 10);
const done = (result: Saved, say: string): Saved => result.error ? result : { message: say };
const providerOf = (c: Row) => text(c.provider) || text(c.vendorName);
const forOf = (c: Row) => text(c.assetName) || text(c.name).split(' · ')[0] || text(c.group) || '—';
const refOf = (r: Row) => text(r.ref) || text(r.id);
const STAGE_TONE: Record<string, Tone> = { Active: 'ok', 'Ending soon': 'at', Expired: 'cr' };
const CLAIM_TONE: Record<string, Tone> = { Filed: 'at', Accepted: 'ok', Refused: 'cr', Paid: 'ok' };

/* ═══ Warranties & Contracts ═══════════════════════════════════════════ */

export function WarrantyDesk({ tab }: { tab: string }) {
  const desk = useDesk('warranties');
  const { assets: page } = desk;
  const { data, today, usable } = page;
  const year = today.slice(0, 4);
  const missed = data.jobs.filter(j => j.coverId && !j.claimId && jobDone(j) && jobCost(j) > 0);

  const kpis = useMemo((): Kpi[] | undefined => {
    if (tab !== 'cover') return undefined;
    const live = data.covers.filter(c => coverStage(c, today) !== 'Expired');
    const covered = usable.filter(a => live.some(c => !isPaper(c) && coversAsset(c, a))).length;
    const ending = data.covers.filter(c => coverStage(c, today) === 'Ending soon');
    const open = data.claims.filter(c => ['Filed', 'Open', 'Submitted'].includes(text(c.status)));
    const saved = sum(data.claims.filter(c => text(c.filedAt).startsWith(year)), c => num(c.savedAmount));
    return [
      { label: 'Active cover', value: String(live.length), note: `${live.filter(c => !isPaper(c)).length} warranties and contracts`, tone: live.length ? 'in' : 'nu', icon: 'award' },
      { label: 'Assets covered', value: percent(covered, usable.length), note: `${covered} of ${usable.length}`, tone: covered ? 'ok' : 'nu', icon: 'shield' },
      { label: 'Ending in 60 days', value: String(ending.length), note: ending[0] ? `${forOf(ending[0])}, ${dayText(ending[0].endDate)}` : 'None', tone: ending.length ? 'at' : 'ok', icon: 'clock' },
      { label: 'Open claims', value: String(open.length), note: open.length ? money(sum(open, c => num(c.amount))) : 'None waiting', tone: open.length ? 'at' : 'ok', icon: 'inbox' },
      { label: `Saved in ${year}`, value: money(saved), note: 'Paid by providers', tone: saved ? 'ok' : 'nu', icon: 'coins' },
      { label: 'Paid although covered', value: String(missed.length), note: missed.length ? money(sum(missed, jobCost)) : 'None', tone: missed.length ? 'cr' : 'ok', icon: 'alert' },
    ];
  }, [tab, data.covers, data.claims, usable, today, year, missed]);

  const report: Report = {
    title: 'Warranties and contracts', headers: ['Ref', 'Type', 'For', 'Provider', 'Coverage', 'Starts', 'Ends', 'Cost (AED)', 'Status'],
    rows: data.covers.map(c => [refOf(c), coverType(c), forOf(c), providerOf(c), text(c.coverage) || text(c.coverageDetails), day(c.startDate), day(c.endDate), num(c.cost), coverStage(c, today)]),
  };
  const buttons = page.staff ? [{ label: 'Add warranty or contract', icon: 'plus' as const, primary: true, run: () => goDesk('warranties', { view: 'table', new: '1' }) }] : [];
  return (
    <DeskPage page="warranties" tab={tab} assets={page} kpis={kpis} report={report} buttons={buttons} table windows={desk.windows}>
      {tab === 'contracts' ? <ContractsTab desk={desk} /> : <CoverTab desk={desk} missed={missed} />}
    </DeskPage>
  );
}

function claim({ assets: page, ask }: Desk, cover: Row, job?: Row) {
  ask({
    title: `Claim from ${providerOf(cover)}`, submit: 'Send the claim', note: `${coverType(cover)} for ${forOf(cover)} until ${dayText(cover.endDate)}. Keep the photos or the quote with the claim.`,
    fields: [{ name: 'amount', label: 'Amount (AED)', kind: 'money', required: true }, { name: 'problem', label: 'Problem', kind: 'textarea', required: true }, { name: 'files', label: 'Photos or quote', kind: 'file' }],
    initial: job ? { amount: String(jobDone(job) ? jobCost(job) : num(job.estimatedCost) || ''), problem: text(job.description) || text(job.title) } : undefined,
    onSave: async v => done(await page.save('warranties', { action: 'claim', id: cover.id, assetId: job?.assetId || cover.assetId, workOrderId: job?.id, ...v }), 'Claim sent'),
  });
}

function CoverTab({ desk, missed }: { desk: Desk; missed: Row[] }) {
  const { assets: page, actions, ask } = desk;
  const { data, today } = page;
  const coverById = (id: unknown) => data.covers.find(c => c.id === id);
  const stop = data.jobs.filter(j => j.coverId && !j.claimId && jobOpen(j));
  const ending = data.covers.filter(c => day(c.endDate) && coverStage(c, today) !== 'Expired' && daysFrom(today, c.endDate) <= 365).sort((a, b) => day(a.endDate).localeCompare(day(b.endDate)));
  const claims = [...data.claims].sort((a, b) => text(b.filedAt).localeCompare(text(a.filedAt)));
  const answer = (c: Row) => ask({
    title: `Answer to ${refOf(c)}`, submit: 'Save answer', fields: [{ name: 'result', label: 'The provider says', kind: 'select', options: ['Accepted', 'Refused'], required: true }, { name: 'savedAmount', label: 'Amount the provider pays (AED)', kind: 'money' }, { name: 'note', label: 'Note', kind: 'textarea' }],
    initial: { savedAmount: text(c.amount) }, onSave: async v => done(await page.save('warranties', { action: 'claim-result', id: c.id, ...v }), 'Answer saved'),
  });
  const coverable = usable(page);
  return <>
    <Section>Cover and prices</Section>
    <Grid>
      <Card icon="alert" title="Stop: this repair is covered" sub="Open jobs on an asset under warranty or contract. Claim, do not pay" span="s7">
        <List empty="No open job is on a covered asset." items={stop.map((j): ListItem => { const c = coverById(j.coverId); return {
          key: text(j.id), icon: 'award', tone: 'at', title: `${text(j.ref) || text(j.woNo)} · ${text(j.title)}`, text: `${page.nameOf(j.assetId, j.assetName)}${c ? ` · ${providerOf(c)} until ${dayText(c.endDate)}` : ''}`, pill: 'Covered',
          ...(c && page.staff ? { action: 'Start a claim', primary: true, onAction: () => claim(desk, c, j) } : {}), run: () => actions('work-orders', text(j.id)),
        }; })} />
        <Tip title="The ERP checks first">When a work order is raised, the warranty is checked and the job says “Covered: claim, do not pay”.</Tip>
      </Card>
      <Card icon="cal" title={`What ends in the next 12 months`} sub="Renew or let it end, before the date" span="s5">
        <List empty="Nothing ends in the next 12 months." max={7} items={ending.map((c): ListItem => { const left = daysFrom(today, c.endDate); return { key: text(c.id), icon: 'file', tone: left <= 30 ? 'cr' : left <= 60 ? 'at' : 'ok', title: `${coverType(c)} · ${forOf(c)}`, text: `${providerOf(c)} · ends ${dayText(c.endDate)}`, pill: left <= 60 ? plural(left, 'day') : new Date(`${day(c.endDate)}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }), run: () => actions('warranties', text(c.id)) }; })} />
      </Card>
    </Grid>
    <Section>Claims</Section>
    <Grid>
      <Card icon="route" title="Where each claim is" sub="From the day it is sent to the provider's answer" span="s8">
        <List empty="No claim was sent yet." items={claims.slice(0, 10).map((c): ListItem => { const status = text(c.status) || 'Filed'; return {
          key: text(c.id), icon: 'receipt', tone: CLAIM_TONE[status] ?? 'nu', title: `${refOf(c)} · ${page.nameOf(c.assetId)}`, text: `${money(num(c.amount))} asked · ${dayText(c.filedAt)}${num(c.savedAmount) ? ` · ${money(num(c.savedAmount))} paid` : ''}${text(c.notes) ? ` · ${text(c.notes)}` : ''}`, pill: status,
          ...(status === 'Filed' && page.staff ? { action: 'Save the answer', onAction: () => answer(c) } : {}),
        }; })} />
        {claims.length ? <Steps items={[
          { label: 'Sent', text: `${claims.length} in all`, state: 'd' },
          { label: 'Waiting for the provider', text: `${claims.filter(c => (text(c.status) || 'Filed') === 'Filed').length} now`, state: claims.some(c => (text(c.status) || 'Filed') === 'Filed') ? 'c' : 'd' },
          { label: 'Answered', text: `${claims.filter(c => ['Accepted', 'Refused'].includes(text(c.status))).length} so far`, state: '' },
        ]} /> : null}
      </Card>
      <Card icon="coins" title={missed.length ? `${plural(missed.length, 'covered repair')} paid` : 'Covered repairs paid'} sub="Finished jobs on a covered asset with no claim" span="s4">
        <List empty="No covered repair was paid without a claim." items={missed.map((j): ListItem => { const c = coverById(j.coverId); return { key: text(j.id), icon: 'alert', tone: 'cr', title: `${text(j.ref) || text(j.woNo)} · ${page.nameOf(j.assetId, j.assetName)}`, text: `${money(jobCost(j))} · ${c ? providerOf(c) : 'cover'}`, ...(c && page.staff ? { action: 'Claim it', primary: true, onAction: () => claim(desk, c, j) } : {}) }; })} />
        {page.staff && coverable.length ? <Actions><Btn label="Start a claim" run={() => {
          const label = (c: Row) => `${forOf(c)} · ${providerOf(c)}`;
          ask({
            title: 'Start a claim', submit: 'Send the claim', note: 'Only a warranty or service contract takes a repair claim.',
            fields: [{ name: 'cover', label: 'Warranty or contract', kind: 'select', options: coverable.map(label), required: true }, { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true }, { name: 'problem', label: 'Problem', kind: 'textarea', required: true }, { name: 'files', label: 'Photos or quote', kind: 'file' }],
            onSave: async v => { const c = coverable.find(x => label(x) === v.cover); if (!c) return { error: 'Choose the cover.' }; return done(await page.save('warranties', { action: 'claim', id: c.id, assetId: c.assetId, amount: v.amount, problem: v.problem, files: v.files }), 'Claim sent'); },
          });
        }} /></Actions> : null}
      </Card>
    </Grid>
  </>;
}
const usable = (page: Desk['assets']) => page.data.covers.filter(c => !isPaper(c) && coverStage(c, page.today) !== 'Expired');

function ContractsTab({ desk }: { desk: Desk }) {
  const { assets: page, actions, ask } = desk;
  const { data, today } = page;
  const ending = data.covers.filter(c => coverStage(c, today) === 'Ending soon').sort((a, b) => day(a.endDate).localeCompare(day(b.endDate)));
  const renew = (c: Row) => ask({
    title: `Renew ${coverType(c).toLowerCase()} · ${forOf(c)}`, submit: 'Renew', note: `It ends ${dayText(c.endDate)} today. Add the new certificate or contract.`,
    fields: [{ name: 'endDate', label: 'New end date', kind: 'date', required: true }, { name: 'cost', label: 'Cost (AED)', kind: 'money' }, { name: 'certificate', label: 'New certificate or contract', kind: 'file' }],
    onSave: async v => done(await page.save('warranties', { action: 'renew', id: c.id, ...v }), `Renewed until ${dayText(v.endDate)}`),
  });
  const suppliers = useMemo(() => {
    const names = new Map<string, { covers: Row[]; claims: Row[]; items: Row[] }>();
    const at = (name: string) => { if (!names.has(name)) names.set(name, { covers: [], claims: [], items: [] }); return names.get(name)!; };
    data.covers.forEach(c => providerOf(c) && at(providerOf(c)).covers.push(c));
    data.claims.forEach(c => { const cover = data.covers.find(x => x.id === c.warrantyId); if (cover && providerOf(cover)) at(providerOf(cover)).claims.push(c); });
    page.live.forEach(a => text(a.supplier) && at(text(a.supplier)).items.push(a));
    return [...names].sort((a, b) => sum(b[1].items, x => num(x.purchaseCost)) - sum(a[1].items, x => num(x.purchaseCost)));
  }, [data.covers, data.claims, page.live]);
  return <>
    <Section>Contracts</Section>
    <Grid>
      <Card icon="file" title="Every warranty, contract and paper" sub="Press a row to open it" span="s8">
        <MiniTable head={[{ label: 'Ref' }, { label: 'Type' }, { label: 'For' }, { label: 'Provider' }, { label: 'Coverage' }, { label: 'Ends' }, { label: 'Cost', num: true }, { label: 'Status' }]} empty="No warranty or contract yet."
          rows={[...data.covers].sort((a, b) => day(a.endDate).localeCompare(day(b.endDate))).map(c => ({ key: text(c.id), words: `${refOf(c)} ${forOf(c)} ${providerOf(c)} ${coverType(c)}`, run: () => actions('warranties', text(c.id)),
            cells: [refOf(c), coverType(c), forOf(c), providerOf(c), text(c.coverage) || text(c.coverageDetails) || '—', dayText(c.endDate), num(c.cost) ? money(num(c.cost)) : '—', <Pill key="s" tone={STAGE_TONE[coverStage(c, today)]}>{coverStage(c, today)}</Pill>] }))} />
      </Card>
      <Card icon="clock" title={ending.length ? `${plural(ending.length, 'paper')} end in 60 days` : 'Ending in 60 days'} sub="Renew them with the new certificate" span="s4">
        <List empty="Nothing ends in the next 60 days." items={ending.map((c): ListItem => ({ key: text(c.id), icon: 'file', tone: daysFrom(today, c.endDate) <= 30 ? 'cr' : 'at', title: `${coverType(c)} · ${forOf(c)}`, text: `${providerOf(c)} · ${dayText(c.endDate)}`, pill: plural(daysFrom(today, c.endDate), 'day'), ...(page.staff ? { action: 'Renew', primary: true, onAction: () => renew(c) } : {}) }))} />
        <Facts rows={[['Types kept', COVER_TYPES.join(', ')], ['Coverage', COVERAGE.join(', ')]]} />
      </Card>
    </Grid>
    <Section>Suppliers</Section>
    <Grid>
      {suppliers.length ? suppliers.slice(0, 6).map(([name, s]) => {
        const answered = s.claims.filter(c => ['Accepted', 'Refused'].includes(text(c.status)));
        const accepted = answered.filter(c => text(c.status) === 'Accepted').length;
        return (
          <Card key={name} icon="org" title={name} sub={[s.items.length && plural(s.items.length, 'item bought'), s.covers.length && plural(s.covers.length, 'cover')].filter(Boolean).join(' · ') || 'Supplier'} span="s4"
            side={answered.length ? <Pill tone={accepted / answered.length >= 0.8 ? 'ok' : 'at'}>{percent(accepted, answered.length)} claims paid</Pill> : undefined}>
            <Facts rows={[
              ['Bought from them', s.items.length ? money(sum(s.items, a => num(a.purchaseCost))) : '—'],
              ['Groups', [...new Set(s.items.map(groupOf))].slice(0, 3).join(', ') || '—'],
              ['Covers now', String(s.covers.filter(c => coverStage(c, today) !== 'Expired').length)],
              ['Claims', s.claims.length ? `${s.claims.length} · ${money(sum(s.claims, c => num(c.savedAmount)))} paid` : 'None'],
              ['Items under repair or locked', String(s.items.filter(a => ['Under repair', 'Quarantined'].includes(assetStage(a))).length)],
            ]} />
          </Card>
        );
      }) : <Card icon="org" title="No supplier yet" sub="Suppliers come from the register and the covers" span="s12"><p className="zz-note">Register gear with its supplier, or add a warranty with its provider.</p></Card>}
    </Grid>
    <Grid>
      <Card icon="info" title="Supplier details come from Finance" sub="Names, bank details and contacts" span="s12">
        <p className="zz-note">This page counts what the Assets records say about each supplier. Their contact and bank details are kept by Finance, not here.</p>
      </Card>
    </Grid>
  </>;
}

/* ═══ Stock Count & Locations ══════════════════════════════════════════ */

const LINE_TONE: Record<string, Tone> = { Missing: 'cr', 'Wrong place': 'at', 'No tag': 'at', Found: 'ok', 'Not counted': 'nu' };

export function StockDesk({ tab }: { tab: string }) {
  const desk = useDesk('stock-count');
  const { assets: page } = desk;
  const { data, today } = page;
  const count = useMemo(() => data.counts.find(countOpen) || [...data.counts].sort((a, b) => text(b.createdAt || b.startDate).localeCompare(text(a.createdAt || a.startDate)))[0], [data.counts]);
  const lines = useMemo(() => count ? data.lines.filter(l => l.countId === count.id && page.asset(l.assetId)) : [], [data.lines, count, page]);

  const kpis = useMemo((): Kpi[] | undefined => {
    if (tab !== 'count') return undefined;
    const stage = (l: Row) => lineStage(l, count);
    const counted = lines.filter(l => l.countedAt).length;
    const missing = lines.filter(l => stage(l) === 'Missing');
    const wrong = lines.filter(l => stage(l) === 'Wrong place').length;
    const noTag = lines.filter(l => stage(l) === 'No tag').length;
    const unseen = page.usable.filter(a => !text(a.lastScannedAt) || daysFrom(a.lastScannedAt, today) > 90).length;
    return [
      { label: count && countOpen(count) ? 'Counted so far' : 'Last count', value: count ? percent(counted, lines.length) : '—', note: count ? `${refOf(count)} · ${counted} of ${lines.length}` : 'No count yet', tone: count ? 'in' : 'nu', icon: 'qr' },
      { label: 'Missing', value: String(missing.length), note: missing.length ? money(sum(missing, l => num(page.asset(l.assetId)?.purchaseCost))) : 'None', tone: missing.length ? 'cr' : 'ok', icon: 'search' },
      { label: 'Wrong place', value: String(wrong), note: 'Found at another site', tone: wrong ? 'at' : 'ok', icon: 'pin' },
      { label: 'No tag', value: String(noTag), note: 'Need a new label', tone: noTag ? 'at' : 'ok', icon: 'tag' },
      { label: 'Not seen in 90 days', value: String(unseen), note: 'No scan, count or hand-over', tone: unseen ? 'at' : 'ok', icon: 'eye' },
      { label: 'Moves waiting', value: String(data.approvals.filter(a => a.type === 'Transfer' && a.status === 'Waiting').length), note: 'Between sites, for approval', tone: 'nu', icon: 'truck' },
    ];
  }, [tab, count, lines, page, data.approvals, today]);

  const report: Report = {
    title: count ? `Stock count ${refOf(count)}` : 'Stock count', headers: ['Tag', 'Item', 'Expected at', 'Found at', 'Status', 'Counted by', 'Counted on'],
    rows: lines.map(l => { const a = page.asset(l.assetId)!; return [tagOf(a), text(a.name), text(l.expectedAt), text(l.foundAt), lineStage(l, count), text(l.countedBy), day(l.countedAt)]; }),
  };
  const buttons = [{ label: 'Scan a tag', icon: 'qr' as const, run: desk.scan }, ...(page.staff ? [{ label: 'Start a count', icon: 'plus' as const, primary: true, run: () => goDesk('stock-count', { view: 'table', new: '1' }) }] : [])];
  return (
    <DeskPage page="stock-count" tab={tab} assets={page} kpis={kpis} report={report} buttons={buttons} table windows={desk.windows}>
      {tab === 'missing' ? <MissingTab desk={desk} count={count} lines={lines} /> : tab === 'transfers' ? <TransfersTab desk={desk} /> : tab === 'places' ? <PlacesTab desk={desk} lines={lines} count={count} /> : <CountTab desk={desk} count={count} lines={lines} />}
    </DeskPage>
  );
}

function lineAct(page: Desk['assets'], action: string, l: Row, say: string) { return page.save('stock-count', { action, id: l.id }, say); }

function CountTab({ desk, count, lines }: { desk: Desk; count?: Row; lines: Row[] }) {
  const { assets: page, ask, confirm, openAsset } = desk;
  const open = !!count && countOpen(count);
  const stage = (l: Row) => lineStage(l, count);
  const left = lines.filter(l => stage(l) === 'Not counted');
  const counted = lines.length - left.length;
  const odd = lines.filter(l => ['Wrong place', 'No tag', 'Missing'].includes(stage(l)));
  const scan = () => ask({
    title: 'Count an item', submit: 'Count it', note: 'Scan the QR or type the tag. Say where you are, and whether the label is good.',
    fields: [{ name: 'tag', label: 'Tag', required: true }, { name: 'foundAt', label: 'Where you are', kind: 'select', options: page.places, required: true }, { name: 'tagState', label: 'Label', kind: 'select', options: TAG_STATES, required: true }, { name: 'note', label: 'Note' }],
    initial: { tagState: 'Good' },
    onSave: async v => { const r = await page.save('stock-count', { action: 'count', countId: count?.id, ...v }); return r.error ? r : { message: `${text(r.data?.name)} · ${text(r.data?.status)}` }; },
  });
  const sites = [...new Set(lines.map(l => placeOf(l.expectedAt).site || 'No place written'))].map(site => { const own = lines.filter(l => (placeOf(l.expectedAt).site || 'No place written') === site); return { site, all: own.length, done: own.filter(l => l.countedAt).length }; });
  return <>
    <Section>Count now</Section>
    <Grid>
      {count ? <Card icon="qr" title={`${open ? 'Counting' : 'Last count'}: ${text(count.sites)}`} sub={`${refOf(count)} · ${counted} of ${lines.length} counted${open ? ` · finish by ${dayText(count.finishBy)}` : ` · closed ${dayText(count.closedAt)}`}`} span="s7" side={<Pill tone={open ? 'in' : 'nu'}>{open ? 'Open' : 'Closed'}</Pill>}>
        <i className="dk-pb ok"><i style={{ width: `${Math.max(2, counted / Math.max(1, lines.length) * 100)}%` }} /></i>
        {sites.map(s => <div key={s.site} className="dk-hb1"><span>{s.site}</span><i className={`dk-pb ${s.done === s.all ? 'ok' : 'at'}`}><i style={{ width: `${Math.max(2, s.done / Math.max(1, s.all) * 100)}%` }} /></i><b>{s.done} of {s.all}</b></div>)}
        {open ? <>
          <h4 className="ax-h">Not counted yet</h4>
          <List empty="Everything is counted." max={6} items={left.map((l): ListItem => { const a = page.asset(l.assetId)!; return { key: text(l.id), icon: 'box', tone: 'nu', title: `${text(a.name)} · ${tagOf(a)}`, text: `Expected at ${text(l.expectedAt) || 'no place'}`, ...(page.staff ? { action: 'It is here', onAction: () => confirm({ title: `${text(a.name)} is in its place`, text: `${tagOf(a)} is counted as found at ${text(l.expectedAt)}.`, yes: 'Count it', run: () => lineAct(page, 'found', l, `${text(a.name)} found`) }) } : {}), run: () => openAsset(a) }; })} />
          {page.staff ? <Actions>
            <Btn label="Count an item" primary run={scan} />
            <Btn label="Close the count" run={() => confirm({ title: `Close ${refOf(count)}`, text: left.length ? `${plural(left.length, 'item')} ${left.length === 1 ? 'is' : 'are'} not counted and will be marked as missing.` : 'Every item was counted.', yes: 'Close the count', danger: left.length > 0, run: () => page.save('stock-count', { action: 'close', id: count.id, confirm: 'YES' }, `${refOf(count)} closed`) })} />
          </Actions> : null}
        </> : page.staff ? <Actions><Btn label="Start a new count" primary run={() => goDesk('stock-count', { view: 'table', new: '1' })} /></Actions> : null}
      </Card> : <Card icon="qr" title="No count yet" sub="Choose the sites and who counts" span="s7"><p className="zz-note">Start the first count. Every item at the sites you choose is put on the list.</p>{page.staff ? <Actions><Btn label="Start a count" primary run={() => goDesk('stock-count', { view: 'table', new: '1' })} /></Actions> : null}</Card>}
      <Card icon="users" title="Who counts where" sub={count ? refOf(count) : 'The next count'} span="s5">
        {count ? <Facts rows={[['Sites', text(count.sites)], ['Counted by', text(count.counters) || '—'], ['From', dayText(count.startDate)], ['Finish by', dayText(count.finishBy)], ['Counted by each person', [...new Set(lines.map(l => text(l.countedBy)).filter(Boolean))].map(n => `${n} ${lines.filter(l => text(l.countedBy) === n).length}`).join(', ') || 'Nobody yet']]} /> : <p className="zz-note">No count yet.</p>}
      </Card>
    </Grid>
    <Section>Discrepancy review</Section>
    <Grid>
      <Card icon="search" title="What the count found that the list did not expect" sub="Missing, at another site, or with no label" span="s12">
        <List empty="The count matches the list." items={odd.map((l): ListItem => { const a = page.asset(l.assetId)!; const s = stage(l); return {
          key: text(l.id), icon: s === 'Missing' ? 'search' : s === 'No tag' ? 'tag' : 'pin', tone: LINE_TONE[s], title: `${text(a.name)} · ${tagOf(a)}`, text: s === 'Wrong place' ? `Expected at ${text(l.expectedAt)}, found at ${text(l.foundAt)}` : s === 'No tag' ? `At ${text(l.foundAt) || text(l.expectedAt)} · the label is gone` : `Expected at ${text(l.expectedAt)} · ${money(num(a.purchaseCost))}`, pill: s,
          ...(page.staff ? s === 'Wrong place' ? { action: 'Moved back', onAction: () => confirm({ title: `${text(a.name)} moved back`, text: `It is counted as found at ${text(l.expectedAt)}.`, yes: 'Save', run: () => lineAct(page, 'back', l, 'Moved back') }) }
            : s === 'No tag' ? { action: 'New tag fixed', onAction: () => confirm({ title: `New tag on ${text(a.name)}`, text: `${tagOf(a)} has its label again.`, yes: 'Save', run: () => lineAct(page, 'tagged', l, 'New tag fixed') }) }
              : { action: 'Found it', primary: true, onAction: () => confirm({ title: `${text(a.name)} is found`, text: `It is counted as found at ${text(l.expectedAt)}.`, yes: 'Found', run: () => lineAct(page, 'found', l, `${text(a.name)} found`) }) } : {}), run: () => openAsset(a),
        }; })} />
      </Card>
    </Grid>
  </>;
}

function MissingTab({ desk, count, lines }: { desk: Desk; count?: Row; lines: Row[] }) {
  const { assets: page, confirm, openAsset } = desk;
  const stage = (l: Row) => lineStage(l, count);
  const missing = lines.filter(l => stage(l) === 'Missing');
  const lost = page.live.filter(a => /lost|stolen/i.test(text(a.status)));
  const wrong = lines.filter(l => stage(l) === 'Wrong place');
  const bySite = new Map<string, Row[]>();
  wrong.forEach(l => { const site = placeOf(l.foundAt).site || 'No place'; bySite.set(site, [...(bySite.get(site) || []), l]); });
  return <>
    <Section>Missing</Section>
    <Grid>
      <Card icon="search" title="Missing gear" sub={count ? `From ${refOf(count)}, and items marked lost` : 'Items marked lost'} span="s8">
        <List empty="Nothing is missing." items={[
          ...missing.map((l): ListItem => { const a = page.asset(l.assetId)!; return { key: text(l.id), icon: 'search', tone: 'cr', title: `${text(a.name)} · ${tagOf(a)}`, text: `Last place ${text(l.expectedAt) || '—'} · ${text(a.custodian) || 'no holder'} · ${money(num(a.purchaseCost))}`, pill: 'Missing', ...(page.staff ? { action: 'Found it', primary: true, onAction: () => confirm({ title: `${text(a.name)} is found`, text: `It is counted as found at ${text(l.expectedAt)}.`, yes: 'Found', run: () => lineAct(page, 'found', l, `${text(a.name)} found`) }) } : {}), run: () => openAsset(a) }; }),
          ...lost.filter(a => !missing.some(l => l.assetId === a.id)).map((a): ListItem => ({ key: text(a.id), icon: 'alert', tone: 'cr', title: `${text(a.name)} · ${tagOf(a)}`, text: `${placeText(placeOf(a.location)) || 'No place'} · ${money(num(a.purchaseCost))}`, pill: text(a.status), run: () => openAsset(a) })),
        ]} />
      </Card>
      <Card icon="info" title="What “missing” means" sub="The same on every page" span="s4">
        <ul className="hx-k"><li><span>Not counted when the count closed</span></li><li><span>A scan anywhere brings it back to the list</span></li><li className="at"><span>Missing for good goes to Disposal with the reason Lost</span></li></ul>
        <Facts rows={[['Missing now', String(missing.length)], ['Value', money(sum(missing, l => num(page.asset(l.assetId)?.purchaseCost)))], ['Marked lost', String(lost.length)]]} />
      </Card>
    </Grid>
    <Section>Wrong place</Section>
    <Grid>
      <Card icon="pin" title="Where the wrong-place gear is" sub="Found at another site than the register says" span="s12">
        {bySite.size ? <div className="zz-cage">{[...bySite].map(([site, list]) => (
          <article key={site} style={{ borderColor: '#E6E2D6', background: '#fff' }}><div className="hd"><div><b>{site}</b><small>{plural(list.length, 'item')} belong elsewhere</small></div></div>
            <List empty="" items={list.map((l): ListItem => { const a = page.asset(l.assetId)!; return { key: text(l.id), icon: 'pin', tone: 'at', title: `${text(a.name)} · ${tagOf(a)}`, text: `Belongs at ${text(l.expectedAt)}`, ...(page.staff ? { action: 'Moved back', onAction: () => confirm({ title: `${text(a.name)} moved back`, text: `It is counted as found at ${text(l.expectedAt)}.`, yes: 'Save', run: () => lineAct(page, 'back', l, 'Moved back') }) } : {}) }; })} />
          </article>
        ))}</div> : <p className="zz-note">Nothing was found at the wrong site.</p>}
      </Card>
    </Grid>
  </>;
}

function TransfersTab({ desk }: { desk: Desk }) {
  const { assets: page, ask, confirm } = desk;
  const { data, today } = page;
  const transfers = data.approvals.filter(a => a.type === 'Transfer').sort((a, b) => Number(b.status === 'Waiting') - Number(a.status === 'Waiting') || text(b.createdAt).localeCompare(text(a.createdAt)));
  const moves = data.history.filter(h => (h.action === 'Moved' || h.field === 'location') && daysFrom(h.date, today) <= 7);
  const owners = data.history.filter(h => ['custodian', 'assignedTo', 'dept'].includes(text(h.field)) && daysFrom(h.date, today) <= 30);
  const movable = page.usable.filter(a => assetStage(a) !== 'Issued');
  const move = () => {
    const label = (a: Row) => `${text(a.name)} · ${tagOf(a)}`;
    ask({
      title: 'Move an item', submit: 'Move', note: 'Inside the same site it moves at once. To another site it waits for the Assets manager.',
      fields: [{ name: 'asset', label: 'Item', kind: 'select', options: movable.map(label), required: true }, { name: 'location', label: 'New place (site · store · shelf)', kind: 'select', options: page.places, required: true }, { name: 'custodian', label: 'New holder', kind: 'select', options: page.people }, { name: 'reason', label: 'Why', required: true }],
      onSave: async v => { const a = movable.find(x => label(x) === v.asset); if (!a) return { error: 'Choose the item.' }; const r = await page.save('register', { action: 'move', id: a.id, location: v.location, custodian: v.custodian, reason: v.reason }); return r.error ? r : { message: r.data?.waiting ? `${text(r.data.ref)} sent for approval` : `${text(a.name)} moved` }; },
    });
  };
  return <>
    <Section>Transfer requests</Section>
    <Grid>
      <Card icon="truck" title="Transfer requests" sub="Moves to another site wait for the Assets manager" span="s12">
        <List empty="No move between sites was asked for." items={transfers.slice(0, 12).map((t): ListItem => {
          const mine = page.decides(t);
          return { key: text(t.id), icon: 'truck', tone: t.status === 'Waiting' ? 'at' : t.status === 'Approved' ? 'ok' : 'nu', title: `${text(t.recordRef)} · ${text(t.title)}`, text: `${text(t.from) || '—'} to ${text(t.to) || '—'} · ${text(t.reason) || ''} · ${page.person(t.createdBy)} · ${dayText(t.createdAt)}`, pill: t.status === 'Waiting' && !mine ? 'With others' : text(t.status),
            ...(mine ? { action: 'Approve', primary: true, onAction: () => confirm({ title: `Approve ${text(t.recordRef)}`, text: `${text(t.title)}. The register moves it at once.`, yes: 'Approve', run: () => page.decide('approve', 'Transfer approved')(t) }) } : {}) };
        })} />
        {page.staff ? <Actions><Btn label="Move an item" primary run={move} /></Actions> : null}
      </Card>
    </Grid>
    <Section>Department & employee transfers</Section>
    <Grid>
      <Card icon="users" title="Change of owner" sub="New holder or department in the last 30 days" span="s12">
        <List empty="No item changed holder in the last 30 days." max={8} items={owners.map((h, i): ListItem => ({ key: `${text(h.recordId)}${i}`, icon: 'user', tone: 'in', title: page.nameOf(h.recordId), text: `${text(h.oldValue) || 'Nobody'} to ${text(h.newValue) || 'Nobody'} · ${page.person(h.actor)} · ${dayText(h.date)}` }))} />
      </Card>
    </Grid>
    <Section>Movement history</Section>
    <Grid>
      <Card icon="history" title="Every move of the last 7 days" sub="From the register's own log" span="s12">
        {moves.length ? <div className="zz-mv">{moves.slice(0, 20).map((h, i) => (
          <div key={`${text(h.recordId)}${i}`}><time>{dayText(h.date)}</time><div><b>{page.nameOf(h.recordId)}</b><small>{text(h.oldValue) ? `${text(h.oldValue)} to ${text(h.newValue)}` : text(h.reason) || 'Moved'}</small></div><span>{page.person(h.actor)}</span><span /></div>
        ))}</div> : <p className="zz-note">Nothing moved in the last 7 days.</p>}
      </Card>
    </Grid>
  </>;
}

function PlacesTab({ desk, lines, count }: { desk: Desk; lines: Row[]; count?: Row }) {
  const { assets: page, openAsset } = desk;
  const tree = useMemo(() => {
    const sites = new Map<string, Map<string, Row[]>>();
    for (const a of page.usable) {
      const p = placeOf(a.location);
      const site = p.site || 'No place written';
      const store = [p.floor && `Floor ${p.floor}`, p.room, p.more].filter(Boolean).join(' · ') || 'No store written';
      if (!sites.has(site)) sites.set(site, new Map());
      const stores = sites.get(site)!;
      stores.set(store, [...(stores.get(store) || []), a]);
    }
    return [...sites].sort((a, b) => sum([...b[1].values()], l => l.length) - sum([...a[1].values()], l => l.length));
  }, [page.usable]);
  const attention = page.usable.filter(a => isQuarantined(a) || lines.some(l => l.assetId === a.id && ['Missing', 'Wrong place', 'No tag'].includes(lineStage(l, count))));
  const byPlace = new Map<string, Row[]>();
  attention.forEach(a => { const k = placeText(placeOf(a.location)) || 'No place'; byPlace.set(k, [...(byPlace.get(k) || []), a]); });
  return <>
    <Grid>
      {tree.length ? tree.slice(0, 9).map(([site, stores]) => (
        <Card key={site} icon="pin" title={site} sub={`${plural(sum([...stores.values()], l => l.length), 'item')} · ${stores.size} ${stores.size === 1 ? 'store or shelf' : 'stores and shelves'}`} span="s4">
          <List empty="" max={6} items={[...stores].sort((a, b) => b[1].length - a[1].length).map(([store, items]): ListItem => ({ key: store, icon: 'box', tone: items.some(isQuarantined) ? 'at' : 'in', title: store, text: [...new Set(items.map(groupOf))].slice(0, 3).join(', '), pill: String(items.length), run: () => openAsset(items[0]) }))} />
        </Card>
      )) : <Card icon="pin" title="No place yet" sub="Places come from the register" span="s12"><p className="zz-note">Register gear with its site, store and shelf.</p></Card>}
    </Grid>
    <Grid>
      <Card icon="alert" title="Shelves that need attention" sub="Locked items, or items the count did not find where expected" span="s12">
        <List empty="No shelf needs attention." items={[...byPlace].map(([place, items]): ListItem => ({ key: place, icon: 'pin', tone: 'at', title: place, text: items.slice(0, 4).map(a => `${text(a.name)} ${tagOf(a)}`).join(', ') + (items.length > 4 ? ` and ${items.length - 4} more` : ''), pill: plural(items.length, 'item'), run: () => openAsset(items[0]) }))} />
      </Card>
    </Grid>
  </>;
}
