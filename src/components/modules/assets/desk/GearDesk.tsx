'use client';

import { useMemo, useState, type CSSProperties } from 'react';
import { Card, Facts, Ring } from '@/components/proto-v2/desk';
import Icon from '@/components/proto-v2/icons';
import type { FormField, Kpi, Tone } from '@/components/proto-v2/types';
import {
  assetStage, CATEGORIES, checkDue, isMotor, MATERIALS, coverType, COVER_TYPES, coversAsset, daysFrom, groupOf, holderOf, isPaper, isSafety, issueBlocks, itemsOf, jobOpen, meterNow, meterOf, num, requestOpen, requestStage, siteOf, text, type Row,
} from '@/lib/asset-rules';
import { isVehicle, licenceState, tripOpen, vehicleFacts } from '@/lib/asset-care-rules';
import { ACTIVITIES, MAX_BATCH, parseSizes } from '@/lib/asset-gear-rules';
import { percent } from '../../marketing/useMarketing';
import { dayText, goto, money, plural, short, stampText, sum, type Saved } from '../../projects/shared';
import { suggest } from '../parts';
import { STAGE_TONE } from '../stages';
import { tagOf } from '../useAssets';
import {
  Actions, Btn, DeskPage, goDesk, Grid, lifeOf, List, MiniTable, Pill, requestWhat, Section, siteName, Tip, useDesk, type ListItem, type MiniRow, type Report,
} from './shared';

/* Assets · Assets & Gear: every item, the batches it came in, its life left, the fleet and its value in Finance. */

type Desk = ReturnType<typeof useDesk>;
const FLEET = ['Boats', 'Vehicles'];
const FINANCE_LIMIT = 3000;
const isFleet = (a: Row) => FLEET.includes(groupOf(a));
/** Kayaks and trailers have no engine, so they have no meter. */
const meterText = (a: Row) => meterOf(a) && (isVehicle(a) || isMotor(a)) ? `${meterNow(a).toLocaleString('en-US')} ${meterOf(a)}` : '—';
const sizesText = (batch: Row) => { try { return (JSON.parse(text(batch.sizes)) as { size: string; count: number }[]).map(s => `${s.size || 'One size'} ${s.count}`).join(' · ') || '—'; } catch { return '—'; } };
const unitTone = (a: Row, today: string): Tone | '' => {
  const stage = assetStage(a);
  if (['Quarantined', 'Lost', 'Under repair'].includes(stage)) return 'cr';
  if (stage === 'Issued') return 'nu';
  const due = checkDue(a);
  return due && daysFrom(today, due) <= 14 ? 'at' : '';
};

export default function GearDesk({ tab }: { tab: string }) {
  const desk = useDesk('assets');
  const { assets: page } = desk;
  const { live, usable, today, data } = page;

  const kpis = useMemo((): Kpi[] | undefined => {
    if (tab !== 'gear') return undefined;
    const ready = usable.filter(a => !issueBlocks(a, today).length && assetStage(a) !== 'Issued');
    const safety = usable.filter(isSafety);
    const onTime = safety.filter(a => { const due = checkDue(a); return !due || due >= today; });
    const out = usable.filter(a => assetStage(a) === 'Issued');
    const late = data.requests.filter(r => requestStage(r, today) === 'Overdue');
    const locked = usable.filter(a => assetStage(a) === 'Quarantined');
    const ending = usable.filter(a => { const l = lifeOf(a, today); return (l.days !== null && l.days >= 0 && l.days <= 90) || (l.uses !== null && l.limit && l.uses <= Math.max(1, l.limit * 0.1)); });
    return [
      { label: 'Gear items', value: live.length.toLocaleString('en-US'), note: `${new Set(live.map(a => text(a.activity) || groupOf(a))).size} activities and groups`, tone: 'in', icon: 'layers' },
      { label: 'Ready to use', value: percent(ready.length, usable.length), note: `${ready.length.toLocaleString('en-US')} of ${usable.length.toLocaleString('en-US')}`, tone: ready.length === usable.length ? 'ok' : 'at', icon: 'check' },
      { label: 'Life-safety checked on time', value: percent(onTime.length, safety.length), note: safety.length ? `${onTime.length} of ${safety.length}` : 'No life-safety gear registered', tone: !safety.length ? 'nu' : onTime.length === safety.length ? 'ok' : 'cr', icon: 'shield' },
      { label: 'Out with people', value: String(out.length), note: late.length ? `${plural(late.length, 'request')} come back late` : 'None late', tone: late.length ? 'at' : 'ok', icon: 'users' },
      { label: 'Locked', value: String(locked.length), note: 'Failed a check, use limit or recall', tone: locked.length ? 'cr' : 'ok', icon: 'lock' },
      { label: 'Life ends in 90 days', value: String(ending.length), note: 'By years from making or by uses', tone: ending.length ? 'at' : 'ok', icon: 'clock' },
    ];
  }, [tab, live, usable, today, data.requests]);

  const report: Report = {
    title: 'Assets and gear', headers: ['Tag', 'Asset No.', 'Description', 'Category', 'Site', 'Assigned to', 'Current cost', 'Net book value', 'Status'],
    rows: live.map(a => [tagOf(a), /^AST-/.test(text(a.id)) ? text(a.facRef) : text(a.id), text(a.name), groupOf(a), siteOf(a), holderOf(a), num(a.purchaseCost), num(a.netBookValue), assetStage(a)]),
  };
  const buttons = [
    { label: 'Scan a tag', icon: 'qr' as const, run: desk.scan },
    ...(page.staff ? [{ label: 'Register gear', icon: 'plus' as const, primary: true, run: () => bulkWindow(desk) }] : []),
  ];
  return (
    <DeskPage page="assets" tab={tab} assets={page} kpis={kpis} report={report} buttons={buttons} table windows={desk.windows}>
      {tab === 'life' ? <LifeTab desk={desk} /> : tab === 'fleet' ? <FleetTab desk={desk} /> : tab === 'finance' ? <FinanceTab desk={desk} /> : <GearTab desk={desk} />}
    </DeskPage>
  );
}

/* ── Register a delivery ───────────────────────────────────────────────── */

export function bulkWindow({ assets: page, ask, say }: Desk, preset: Record<string, string> = {}) {
  const fields: FormField[] = [
    { name: 'name', label: 'What it is (one item)', required: true }, { name: 'category', label: 'Category', kind: 'select', options: CATEGORIES, required: true }, { name: 'activity', label: 'Activity', kind: 'select', options: ACTIVITIES },
    { name: 'sizes', label: 'Sizes and counts (S 30, M 45, L 25)' }, { name: 'qty', label: 'Or the number of items, one size', kind: 'number' },
    { name: 'maker', label: 'Maker' }, { name: 'model', label: 'Model' }, { name: 'lot', label: 'Maker lot' }, { name: 'serialFrom', label: 'First serial number (the others count up)' },
    { name: 'supplier', label: 'Supplier' }, { name: 'invoiceNo', label: 'Invoice No.' }, { name: 'grnRef', label: 'Goods received note' },
    { name: 'purchaseDate', label: 'Bought on', kind: 'date', required: true }, { name: 'unitCost', label: 'Price of one item (AED)', kind: 'money', required: true },
    { name: 'madeOn', label: 'Made on', kind: 'date' }, { name: 'material', label: 'Material', kind: 'select', options: MATERIALS }, { name: 'retireBy', label: 'Retire by', kind: 'date' }, { name: 'useLimit', label: 'Use limit (uses)', kind: 'number' }, { name: 'usefulLife', label: 'Useful life (years, for Finance)', kind: 'number' },
    { name: 'location', label: 'Place (site · store · shelf)', required: true, render: suggest(page.places) }, { name: 'custodian', label: 'Responsible officer', kind: 'select', options: page.people },
    { name: 'photos', label: 'Photo of the label or the delivery', kind: 'file' }, { name: 'notes', label: 'Notes', kind: 'textarea' },
  ];
  ask({
    title: 'Register gear', submit: 'Register and make the QR codes', initial: preset,
    note: `Up to ${MAX_BATCH} items in one go. Every item gets its own tag and QR code when you save. Life-safety gear made of textile or plastic is retired 10 years after it was made.`,
    fields,
    onSave: async (v): Promise<Saved> => {
      const parsed = parseSizes(v.sizes);
      if (parsed.error) return { error: parsed.error };
      if (!parsed.sizes.length && !num(v.qty)) return { error: 'Write the sizes and counts, or the number of items.' };
      const made = await page.save('gear', { action: 'bulk', ...v, address: page.base });
      if (made.error) return made;
      say(`${text(made.data?.ref)} · ${plural(num(made.data?.count), 'item')} registered, each with its QR code`);
      goDesk('assets', { batch: text(made.data?.id) });
      return { message: `${text(made.data?.ref)} registered` };
    },
  });
}

/* ── Gear & batches ────────────────────────────────────────────────────── */

function GearTab({ desk }: { desk: Desk }) {
  const { assets: page, openAsset, query, actions } = desk;
  const { data, live, usable, today } = page;
  const batches = useMemo(() => [...data.batches].sort((a, b) => text(b.createdAt).localeCompare(text(a.createdAt))), [data.batches]);
  const picked = batches.find(b => b.id === query.get('batch')) || batches[0];
  const items = useMemo(() => picked ? live.filter(a => a.batchId === picked.id).sort((a, b) => tagOf(a).localeCompare(tagOf(b), 'en', { numeric: true })) : [], [picked, live]);
  const recent = useMemo(() => [...live].sort((a, b) => text(b.updatedAt || b.createdAt).localeCompare(text(a.updatedAt || a.createdAt)))[0], [live]);
  const kinds = useMemo(() => {
    const groups = new Map<string, Row[]>();
    for (const a of usable) { const kind = text(a.activity) || groupOf(a); groups.set(kind, [...(groups.get(kind) || []), a]); }
    return [...groups].sort((a, b) => b[1].length - a[1].length);
  }, [usable]);
  const coming = useMemo(() => data.requests.filter(r => requestOpen(r) && r.status !== 'Issued' && text(r.requiredDate).slice(0, 10) >= today && daysFrom(today, r.requiredDate) <= 30).sort((a, b) => text(a.requiredDate).localeCompare(text(b.requiredDate))), [data.requests, today]);
  const sized = useMemo(() => {
    const lines = new Map<string, { name: string; site: string; sizes: Map<string, number> }>();
    for (const a of usable.filter(a => text(a.size) && assetStage(a) !== 'Issued')) {
      const key = `${text(a.name)}|${siteName(a)}`;
      const line = lines.get(key) || { name: text(a.name), site: siteName(a), sizes: new Map() };
      line.sizes.set(text(a.size), (line.sizes.get(text(a.size)) || 0) + 1);
      lines.set(key, line);
    }
    return [...lines.values()];
  }, [usable]);
  const tones = items.map(a => unitTone(a, today));
  const count = (tone: Tone | '') => tones.filter(t => t === tone).length;
  const life = recent ? lifeOf(recent, today) : null;

  return <>
    <Section>Gear file</Section>
    <Grid>
      <Card icon="qr" title={recent ? text(recent.name) : 'No gear yet'} sub={recent ? `${tagOf(recent)} · ${[recent.manufacturer, recent.model, recent.size && `size ${text(recent.size)}`, recent.serialNo && `serial ${text(recent.serialNo)}`].map(text).filter(Boolean).join(' · ') || groupOf(recent)}` : 'Register the first delivery'} span="s7"
        side={recent ? <Pill tone={STAGE_TONE[assetStage(recent)]}>{assetStage(recent)}</Pill> : undefined}>
        {recent && life ? <>
          <p className="zz-note">The item changed last. Scan a tag to open another one.</p>
          <div className="dk-r" style={{ gap: 18, flexWrap: 'wrap' }}>
            <span className="dk-r"><Ring share={life.days === null || !life.last ? 0 : Math.max(0, Math.min(100, (life.days / 3650) * 100))} tone={life.days !== null && life.days < 90 ? 'at' : 'ok'} /><span><b>Life left</b><br /><small>{life.days === null ? 'No last day known' : life.days < 0 ? 'Past its life' : plural(life.days, 'day')}</small></span></span>
            <span className="dk-r"><Ring share={life.limit ? (num(recent.usageCount) / life.limit) * 100 : 0} tone={life.uses !== null && life.uses <= 10 ? 'at' : 'ok'} /><span><b>Uses</b><br /><small>{life.limit ? `${num(recent.usageCount)} of ${life.limit}` : `${num(recent.usageCount)} · no limit set`}</small></span></span>
            <span className="dk-r"><Ring share={life.toCheck === null ? 0 : Math.max(0, Math.min(100, 100 - life.toCheck / 3.65))} tone={life.toCheck !== null && life.toCheck < 14 ? 'at' : 'ok'} /><span><b>Next check</b><br /><small>{life.check ? `${dayText(life.check)}${life.toCheck !== null && life.toCheck < 0 ? ' · late' : ''}` : 'Not planned'}</small></span></span>
          </div>
          <Facts rows={[['Place', siteName(recent)], ['Assigned to', holderOf(recent) || '—'], ['Retire by', life.last ? dayText(life.last) : '—'], ['Bought', [num(recent.purchaseCost) ? money(num(recent.purchaseCost)) : '', text(recent.purchaseDate) && dayText(recent.purchaseDate), text(recent.supplier)].filter(Boolean).join(' · ') || '—']]} />
          <Actions><Btn label="Open asset file" primary run={() => openAsset(recent)} /><Btn label="Issue, move or repair" run={() => actions('assets', text(recent.id))} /></Actions>
        </> : <p className="zz-note">Nothing is registered yet.</p>}
      </Card>
      <Card icon="history" title="Its story" sub="Every use, check and note" span="s5">
        <List empty="No change is recorded yet." max={6} items={recent ? page.extras().history(recent).map((item, i): ListItem => ({ key: String(i), icon: 'history', tone: 'in', title: item.title, text: item.meta })) : []} />
      </Card>
    </Grid>

    <Section>Batches and sizes</Section>
    <Grid>
      <Card icon="grid" title={picked ? `Batch ${text(picked.ref)} · ${plural(num(picked.qty), text(picked.name).toLowerCase() || 'item')}` : 'Batches'} sub={picked ? [text(picked.maker), text(picked.model), 'bought together, checked together'].filter(Boolean).join(' · ') : 'Gear bought together'} span="s7">
        {picked ? <>
          <div className="zz-units-wrap">
            <div className="zz-units">{items.map((a, i) => <span key={text(a.id)} className={tones[i]} title={`${tagOf(a)} · ${assetStage(a)}${a.size ? ` · size ${text(a.size)}` : ''}`} role="button" tabIndex={0} style={{ cursor: 'pointer' }} onClick={() => openAsset(a)} onKeyDown={e => { if (e.key === 'Enter') openAsset(a); }}>{String(i + 1).padStart(2, '0')}</span>)}</div>
            <div className="hx-c"><span><i className="hx-dot" />Ready {count('')}</span><span><i className="hx-dot at" />Check due {count('at')}</span><span><i className="hx-dot no" />Out {count('nu')}</span><span><i className="hx-dot cr" />Locked or in repair {count('cr')}</span></div>
          </div>
          <Facts rows={[['Bought', [money(num(picked.totalCost)), dayText(picked.purchaseDate), text(picked.supplier)].filter(Boolean).join(' · ')], ['Retire by', text(picked.retireBy) ? dayText(picked.retireBy) : '—'], ['Sizes', sizesText(picked)], ['Papers', [text(picked.invoiceNo) && `Invoice ${text(picked.invoiceNo)}`, text(picked.grnRef) && `GRN ${text(picked.grnRef)}`].filter(Boolean).join(' · ') || '—']]} />
          <Actions>
            <Btn label={`Print ${items.length} tags`} primary run={() => void page.print(items).then(r => desk.say(r.error || r.message || ''))} />
            <Btn label="Plan a check for all" run={() => goto('/assets/inspections')} />
          </Actions>
        </> : <><p className="zz-note">No delivery has been registered as a batch yet. Register gear makes one batch, with a tag and a QR code for every item.</p>{page.staff ? <Actions><Btn label="Register gear" primary run={() => bulkWindow(desk)} /></Actions> : null}</>}
      </Card>
      <Card icon="box" title="Bought in sets" sub="Each batch keeps its date, maker lot and supplier" span="s5">
        <List empty="No batch yet." max={6} items={batches.map((b): ListItem => {
          const own = live.filter(a => a.batchId === b.id);
          const bad = own.filter(a => unitTone(a, today) === 'cr').length;
          return { key: text(b.id), icon: 'box', tone: bad ? 'cr' : 'ok', title: `${text(b.name)} ${text(b.ref)} · ${num(b.qty)}`, text: [text(b.maker), text(b.lot) && `lot ${text(b.lot)}`, dayText(b.purchaseDate)].filter(Boolean).join(' · '), pill: bad ? `${bad} locked` : 'Fine', pillTone: bad ? 'cr' : 'ok', action: 'Open', onAction: () => goDesk('assets', { batch: text(b.id) }) };
        })} />
      </Card>
    </Grid>
    <Grid>
      <Card icon="pin" title="Sizes at each site" sub="What is on the shelf today" span="s12">
        <MiniTable head={[{ label: 'Gear' }, { label: 'Site' }, { label: 'Sizes on the shelf' }, { label: 'Total', num: true }]} empty="No gear has a size written yet. Sizes come with Register gear."
          rows={sized.map((line): MiniRow => ({ key: `${line.name}|${line.site}`, words: `${line.name} ${line.site}`, cells: [line.name, line.site, [...line.sizes].map(([size, n]) => `${size} ${n}`).join(' · '), sum([...line.sizes.values()], n => n)] }))} />
      </Card>
    </Grid>

    <Section>By activity</Section>
    <Grid>
      {kinds.slice(0, 4).map(([kind, rows]) => {
        const names = new Map<string, Row[]>();
        for (const a of rows) names.set(text(a.name), [...(names.get(text(a.name)) || []), a]);
        return (
          <Card key={kind} icon="compass" title={kind} sub={`${plural(rows.length, 'item')} · ${[...new Set(rows.map(siteName))].slice(0, 2).join(' and ')}`} span="s3">
            <List empty="Nothing here." max={5} items={[...names].sort((a, b) => b[1].length - a[1].length).map(([name, list]): ListItem => {
              const locked = list.filter(a => ['Quarantined', 'Under repair'].includes(assetStage(a))).length;
              const ready = list.filter(a => !issueBlocks(a, today).length && assetStage(a) !== 'Issued').length;
              return { key: name, icon: 'box', tone: locked ? 'at' : 'ok', title: name, text: `${list.length} · ${ready} ready`, pill: locked ? `${locked} locked` : 'Ready', pillTone: locked ? 'at' : 'ok', run: () => goDesk('assets', { view: 'table' }) };
            })} />
          </Card>
        );
      })}
    </Grid>
    <Grid>
      <Card icon="cal" title="Gear for the next trips" sub="Requests of the next 30 days and whether their gear is free" span="s12">
        <List empty="No trip asked for gear in the next 30 days." max={6} items={coming.map((r): ListItem => {
          const short = itemsOf(r).filter(item => { const a = page.asset(item.assetId); return !a || page.blocked(a, text(r.requiredDate).slice(0, 10), text(r.returnDate).slice(0, 10), text(r.id)); }).length;
          return { key: text(r.id), icon: 'cal', tone: short ? 'at' : 'ok', title: `${text(r.tripName) || requestWhat(r, data.kits)} · ${dayText(r.requiredDate)}`, text: `${requestWhat(r, data.kits)} · ${text(r.empName)}`, pill: !itemsOf(r).length ? 'Items not chosen' : short ? `${short} not free` : 'Ready', pillTone: short || !itemsOf(r).length ? 'at' : 'ok', action: 'Open', onAction: () => actions('requests', text(r.id)) };
        })} />
      </Card>
    </Grid>

    <Section>Bulk registration</Section>
    <Grid>
      <Card icon="qr" title={picked ? `QR codes of ${text(picked.ref)}` : 'Register a delivery in one go'} sub={picked ? `${plural(items.length, 'item')}, each with its own tag and code` : 'From the goods received note: sizes, serials, life and place'} span="s12">
        {picked ? <>
          <div className="zz-qr">{items.slice(0, 12).map(a => (
            <div key={text(a.id)}>
              {data.qrCodes.some(code => code.assetId === a.id) ? <img src={`/api/assets/pages?qr=${encodeURIComponent(text(a.id))}`} alt={`QR code of ${tagOf(a)}`} width={62} height={62} /> : <i />}
              <b>{tagOf(a)}</b><small>{a.size ? `Size ${text(a.size)}` : text(a.serialNo) || groupOf(a)}</small>
            </div>
          ))}</div>
          {items.length > 12 ? <p className="zz-note">{items.length - 12} more in this batch. Print shows all of them.</p> : null}
        </> : <Tip title="How it works">Write what came, the sizes and counts, the first serial number and the place. Every item is saved with its own tag and QR code, so the tags can be printed at once.</Tip>}
        <Actions>
          {page.staff ? <Btn label="Register gear" primary icon="plus" run={() => bulkWindow(desk)} /> : null}
          {picked ? <Btn label={`Print ${items.length} tags`} icon="printer" run={() => void page.print(items).then(r => desk.say(r.error || r.message || ''))} /> : null}
          {page.staff && picked ? <Btn label="Register more of the same" run={() => bulkWindow(desk, { name: text(picked.name), category: text(picked.category), activity: text(picked.activity), maker: text(picked.maker), model: text(picked.model), supplier: text(picked.supplier), location: text(picked.location), retireBy: '', unitCost: text(picked.unitCost) })} /> : null}
        </Actions>
      </Card>
    </Grid>
  </>;
}

/* ── Life left ─────────────────────────────────────────────────────────── */

function LifeTab({ desk }: { desk: Desk }) {
  const { assets: page, openAsset, confirm } = desk;
  const { usable, today } = page;
  const year = Number(today.slice(0, 4)) + 1;
  const ending = useMemo(() => usable.map(a => ({ a, life: lifeOf(a, today) }))
    .filter(({ life }) => (life.days !== null && life.days <= 120) || (life.uses !== null && life.limit && life.uses <= Math.max(1, life.limit * 0.1)))
    .sort((x, y) => Math.min(x.life.days ?? 1e9, (x.life.uses ?? 1e9) * 3) - Math.min(y.life.days ?? 1e9, (y.life.uses ?? 1e9) * 3)), [usable, today]);
  const cards = useMemo(() => {
    const map = new Map<string, { key: string; list: Row[]; life: ReturnType<typeof lifeOf>; byUses: boolean }>();
    for (const { a, life } of ending) {
      const byUses = !!(life.uses !== null && life.limit && (life.days === null || life.uses * 3 < life.days));
      const key = `${text(a.name)}|${byUses ? `u${life.uses}` : life.last}`;
      const card = map.get(key) || { key, list: [], life, byUses };
      card.list.push(a);
      map.set(key, card);
    }
    return [...map.values()];
  }, [ending]);
  const groups = useMemo(() => {
    const map = new Map<string, Row[]>();
    for (const { a } of ending) map.set(text(a.name), [...(map.get(text(a.name)) || []), a]);
    return [...map];
  }, [ending]);
  const nextYear = usable.filter(a => { const l = lifeOf(a, today); return l.last.startsWith(String(year)) || num(a.replaceYear) === year; });
  const byGroup = new Map<string, Row[]>();
  for (const a of nextYear) byGroup.set(groupOf(a), [...(byGroup.get(groupOf(a)) || []), a]);
  const price = (a: Row) => num(a.replacePrice) || num(a.purchaseCost);
  const plan = (list: Row[], label: string) => confirm({
    title: `Add to the ${year} replacement plan`, yes: 'Add to the plan', text: `${plural(list.length, 'item')} (${label}) go into the replacement plan for ${year} at ${money(price(list[0]))} each. You can change it in the table view, Replacement plan.`,
    run: () => page.save('register', { action: 'replacement', ids: list.map(a => a.id), year: String(year), price: String(price(list[0]) || '') }, `${plural(list.length, 'item')} in the ${year} plan`),
  });
  return <>
    <Grid>
      <Card icon="clock" title="Life ends soon" sub="Days left, by years from making or by uses" span="s7">
        {cards.length ? <div className="zz-cd">{cards.slice(0, 12).map(({ key, list, life, byUses }) => {
          const n = byUses ? life.uses! : life.days!;
          const a = list[0];
          const tags = list.map(tagOf).sort();
          return (
            <article key={key} className={n <= (byUses ? 3 : 45) ? 'cr' : ''}>
              <b className="n">{Math.max(0, n)}<small>{byUses ? 'uses' : 'days'}</small></b>
              <span>{list.length > 1 ? `${list.length} × ${text(a.name)}` : `${text(a.name)} ${tagOf(a)}`}</span>
              <small>{byUses ? `${num(a.usageCount)} of ${life.limit} uses` : life.days! < 0 ? `Ended ${dayText(life.last)}` : `Last day ${dayText(life.last)}`}{list.length > 1 ? ` · ${tags[0]} to ${tags[tags.length - 1]}` : ''}</small>
              <div className="dk-r"><Btn label="Open" run={() => openAsset(a)} />{page.staff ? <Btn label="Plan" primary={n <= 45} run={() => plan(list, text(a.name))} /> : null}</div>
            </article>
          );
        })}</div> : <p className="zz-note">No item reaches its last day in the next 120 days or its use limit soon. Items need a made-on date, a retire-by date or a use limit to be counted here.</p>}
        {cards.length > 12 ? <p className="zz-note">{cards.length - 12} more. The table view shows all of them with the Retire Date column.</p> : null}
      </Card>
      <Card icon="cart" title="Order the replacements" sub="Grouped by item, with the last price paid" span="s5">
        <List empty="Nothing to order yet." max={8} items={groups.map(([name, list]): ListItem => ({
          key: name, icon: 'cart', tone: 'at', title: `${list.length} × ${name}`, text: [text(list[0].supplier), price(list[0]) ? `${money(price(list[0]))} each` : 'no price written'].filter(Boolean).join(' · '),
          ...(page.staff ? { action: 'Plan', onAction: () => plan(list, name) } : {}),
        }))} />
        <Tip title="Locked gear is in Inspections">An item that failed a check stays locked until it passes again.</Tip>
      </Card>
    </Grid>
    <Grid>
      <Card icon="wallet" title={`What we must replace in ${year}`} sub="From the life of each item and the replacement plan" span="s12">
        <Facts rows={[[`Total for ${year}`, `${money(sum(nextYear, price))} for ${plural(nextYear.length, 'item')}`], ...[...byGroup].map(([g, list]): [string, string] => [g, `${plural(list.length, 'item')} · ${money(sum(list, price))}`])]} />
        {!nextYear.length ? <p className="zz-note">No item ends its life in {year} and none is in the {year} replacement plan.</p> : null}
        <Actions><Btn label="Open the replacement plan" run={() => goDesk('assets', { view: 'table' })} /></Actions>
      </Card>
    </Grid>
  </>;
}

/* ── Vehicles & boats ──────────────────────────────────────────────────── */

function FleetTab({ desk }: { desk: Desk }) {
  const { assets: page, openAsset } = desk;
  const { usable, today, data } = page;
  const fleet = useMemo(() => usable.filter(isFleet), [usable]);
  const stateOf = (a: Row): { word: string; tone: Tone; left: string; right: string } => {
    const trip = tripOpen(data.vehicleLog, a.id);
    const service = page.serviceOf(a.id);
    const meter = meterText(a);
    if (trip) return { word: 'On a trip', tone: 'in', left: text(trip.purpose) || text(trip.driver), right: trip.backBy ? `Back ${dayText(trip.backBy)}` : 'Out now' };
    if (['Under repair', 'Quarantined'].includes(assetStage(a))) { const job = data.jobs.find(j => j.assetId === a.id && jobOpen(j)); return { word: 'In repair', tone: 'cr', left: text(job?.title) || 'Work order open', right: job?.dueDate ? `Back ${dayText(job.dueDate)}` : meter }; }
    if (service?.state === 'Overdue') return { word: 'Service late', tone: 'at', left: meter, right: service.next ? `Due ${dayText(service.due)}` : `Due ${service.due}` };
    return { word: assetStage(a) === 'Issued' ? 'Out' : 'Free', tone: 'ok', left: meter, right: service ? `Service ${service.next ? dayText(service.due) : service.due}` : 'No service plan' };
  };
  const papers = data.covers.filter(c => isPaper(c) && fleet.some(a => coversAsset(c, a))).sort((a, b) => text(a.endDate).localeCompare(text(b.endDate)));
  const insurance = (a: Row) => data.covers.filter(c => coverType(c) === COVER_TYPES[3] && coversAsset(c, a)).map(c => text(c.endDate).slice(0, 10)).sort().pop();
  const fuel = fleet.filter(isVehicle).map(a => ({ a, f: vehicleFacts(data.vehicleLog, a.id, today) })).filter(x => x.f.km || x.f.fuelCost);
  const drivers = [...data.drivers].sort((a, b) => text(a.until).localeCompare(text(b.until)));
  const last = (a: Row) => data.vehicleLog.filter(e => e.assetId === a.id && e.type === 'Trip').sort((x, y) => text(y.outAt).localeCompare(text(x.outAt)))[0];
  if (!fleet.length) return <Grid><Card icon="truck" title="Vehicles and boats" sub="Boats and vehicles that carry the gear" span="s12"><p className="zz-note">No boat or vehicle is in the register yet. Register one with the category Boats or Vehicles.</p></Card></Grid>;
  return <>
    <Grid>
      <Card icon="truck" title="Fleet today" sub="Boats and vehicles that carry the gear" span="s12">
        <div className="zz-fleet" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(190px,1fr))', gap: 12 } as CSSProperties}>
          {fleet.map(a => ({ a, s: stateOf(a) })).sort((x, y) => Number(y.s.tone === 'cr') - Number(x.s.tone === 'cr') || Number(y.s.tone === 'at') - Number(x.s.tone === 'at')).slice(0, 10).map(({ a, s }) => (
            <article key={text(a.id)} role="button" tabIndex={0} style={{ cursor: 'pointer' }} onClick={() => openAsset(a)} onKeyDown={e => { if (e.key === 'Enter') openAsset(a); }}>
              <span className={`st ${s.tone === 'ok' ? '' : s.tone}`} />
              <div className="zz-bd"><b>{text(a.name)}</b><small>{tagOf(a)} · {siteName(a)}</small><Pill tone={s.tone}>{s.word}</Pill><div className="rw"><span>{s.left}</span><span>{s.right}</span></div></div>
            </article>
          ))}
        </div>
        {fleet.length > 10 ? <p className="zz-note">The 10 that need you first. All {fleet.length} are in the list below.</p> : null}
      </Card>
    </Grid>
    <Grid>
      <Card icon="file" title="Papers of the vehicles and boats" sub="What ends first is on top" span="s4">
        <List empty="No registration or insurance is recorded for the fleet. Add them on Warranties." max={6} items={papers.map((c): ListItem => {
          const days = text(c.endDate) ? daysFrom(today, c.endDate) : null;
          const tone: Tone = days === null ? 'nu' : days < 0 ? 'cr' : days <= 60 ? 'at' : 'ok';
          return { key: text(c.id), icon: 'file', tone, title: `${fleet.find(a => coversAsset(c, a))?.name ?? text(c.group)} · ${coverType(c).toLowerCase()}`, text: `${text(c.provider) || '—'}${text(c.endDate) ? ` · ends ${dayText(c.endDate)}` : ''}`, pill: days === null ? 'No end date' : days < 0 ? 'Ended' : days <= 60 ? `${plural(days, 'day')}` : 'Fine', action: tone === 'ok' ? undefined : 'Renew', onAction: () => goto('/assets/warranties') };
        })} />
      </Card>
      <Card icon="coins" title="Fuel and cost this month" sub="From the vehicle log" span="s4">
        <List empty="No trip or fuel is written in the vehicle log this month." max={6} items={fuel.map(({ a, f }): ListItem => ({
          key: text(a.id), icon: 'truck', tone: 'in', title: text(a.name), text: `${f.km.toLocaleString('en-US')} km · ${money(f.fuelCost)}${f.per100 ? ` · ${f.per100} l per 100 km` : ''}`, pill: f.km ? `AED ${(f.fuelCost / f.km).toFixed(2)} per km` : `${f.litres} litres`, pillTone: 'nu',
        }))} />
      </Card>
      <Card icon="user" title="Drivers" sub="Who may drive, and until when" span="s4">
        <List empty="No driver is recorded yet. Add them with the Vehicle log in the table view." max={6} items={drivers.map((d): ListItem => {
          const state = licenceState(d, today);
          const tone: Tone = state === 'Valid' ? 'ok' : state === 'Ending soon' ? 'at' : 'cr';
          return { key: text(d.id), icon: 'user', tone, title: text(d.name), text: text(d.until) ? `Driving licence ends ${dayText(d.until)}` : 'Licence date not written', pill: state === 'Ending soon' ? `${plural(daysFrom(today, d.until), 'day')}` : state };
        })} />
        <Tip title="No licence, no key">The vehicle log does not start a trip for a driver whose licence has ended.</Tip>
      </Card>
    </Grid>
    <Grid>
      <Card icon="list" title="Vehicles and boats" sub="Click a row to open it" span="s12">
        <MiniTable head={[{ label: 'Name' }, { label: 'Tag' }, { label: 'Kind' }, { label: 'With' }, { label: 'Meter', num: true }, { label: 'Insurance ends' }, { label: 'Last trip' }, { label: 'Status' }]} empty="No boat or vehicle." size={15}
          rows={fleet.map((a): MiniRow => { const s = stateOf(a); const ins = insurance(a); const trip = last(a); return { key: text(a.id), words: `${text(a.name)} ${tagOf(a)} ${holderOf(a)}`, run: () => openAsset(a), cells: [text(a.name), tagOf(a), groupOf(a) === 'Boats' ? 'Boat' : 'Vehicle', holderOf(a) || '—', meterText(a), ins ? dayText(ins) : '—', trip ? `${text(trip.purpose) || text(trip.driver)} · ${stampText(trip.outAt)}` : '—', <Pill key="s" tone={s.tone}>{s.word}</Pill>] }; })} />
        <Actions><Btn label="Vehicle log and all columns" run={() => goDesk('assets', { tab: 'fleet', view: 'table' })} /></Actions>
      </Card>
    </Grid>
  </>;
}

/* ── Finance value ─────────────────────────────────────────────────────── */

type Match = 'Same' | 'Cost differs' | 'Not in Finance' | 'Under limit' | 'No asset here';
function FinanceTab({ desk }: { desk: Desk }) {
  const { assets: page, openAsset, ask } = desk;
  const { live, data, today } = page;
  const [show, setShow] = useState<'All' | Match>('All');
  const fixed = data.fixedAssets;
  const lines = useMemo(() => {
    const byNo = new Map(fixed.map(f => [text(f.assetNo).toLowerCase(), f]));
    const byId = new Map(fixed.map(f => [text(f.id), f]));
    const used = new Set<string>();
    const out: { key: string; asset?: Row; fixed?: Row; match: Match }[] = [];
    for (const a of live) {
      const f: Row | undefined = (text(a.fixedAssetId) ? byId.get(text(a.fixedAssetId)) : undefined) || [a.assetTag, a.id, a.facRef].map(v => byNo.get(text(v).toLowerCase())).find((x): x is Row => !!x);
      if (f) used.add(text(f.id));
      const cost = num(a.purchaseCost);
      const match: Match = f ? (Math.abs(num(f.purchaseCost) - cost) < 1 ? 'Same' : 'Cost differs') : cost >= FINANCE_LIMIT ? 'Not in Finance' : 'Under limit';
      out.push({ key: text(a.id), asset: a, fixed: f, match });
    }
    for (const f of fixed) if (!used.has(text(f.id)) && !/dispos|retired|sold/i.test(text(f.status))) out.push({ key: `fa:${text(f.id)}`, fixed: f, match: 'No asset here' });
    return out;
  }, [live, fixed]);
  const counts = (m: Match) => lines.filter(l => l.match === m).length;
  const shown = lines.filter(l => show === 'All' ? l.match !== 'Under limit' : l.match === show);
  const groups = new Map<string, Row[]>();
  for (const a of live.filter(a => num(a.purchaseCost) >= FINANCE_LIMIT)) groups.set(groupOf(a), [...(groups.get(groupOf(a)) || []), a]);
  const monthly = (a: Row) => num(a.depreciationExpense) ? num(a.depreciationExpense) / 12 : num(a.usefulLife) ? num(a.purchaseCost) / num(a.usefulLife) / 12 : 0;
  const year = today.slice(0, 4);
  const link = (a: Row) => ask({
    title: `Join ${text(a.name)} to Finance`, submit: 'Join', note: 'Choose the Finance fixed asset that stands for this item. One Finance asset may stand for one item only.',
    fields: [{ name: 'fixedAssetId', label: 'Finance fixed asset', kind: 'select', required: true, options: fixed.filter(f => !live.some(x => x.fixedAssetId === f.id)).map(f => `${text(f.assetNo) || text(f.id)} · ${text(f.name)} · ${money(num(f.purchaseCost))}`) }],
    onSave: v => page.save('gear', { action: 'link-finance', id: a.id, fixedAssetId: v.fixedAssetId.split(' · ')[0] }, 'Joined to Finance'),
  });
  const TONE: Record<Match, Tone> = { Same: 'ok', 'Cost differs': 'cr', 'Not in Finance': 'at', 'Under limit': 'nu', 'No asset here': 'cr' };
  return <>
    <Grid>
      <Card icon="scale" title="Assets and Finance, side by side" sub={`Every item over ${money(FINANCE_LIMIT)} should have one Finance record with the same cost`} span="s12"
        side={<span className="dk-seg">{(['All', 'Same', 'Cost differs', 'Not in Finance', 'No asset here'] as const).map(m => <button key={m} type="button" className={show === m ? 'on' : ''} onClick={() => setShow(m)}>{m}{m === 'All' ? '' : ` ${counts(m)}`}</button>)}</span>}>
        {!fixed.length ? <Tip tone="at" title="Finance has no fixed assets yet">The Finance fixed asset register is empty, so nothing can be matched. Items over {money(FINANCE_LIMIT)} show as Not in Finance until Finance records them.</Tip> : null}
        <MiniTable head={[{ label: 'In Assets' }, { label: 'Cost', num: true }, { label: 'Match' }, { label: 'In Finance' }, { label: 'Finance cost', num: true }, { label: 'Book value', num: true }, { label: '' }]} empty="Nothing to show for this choice." size={12}
          rows={shown.map((l): MiniRow => ({
            key: l.key, words: `${text(l.asset?.name)} ${text(l.fixed?.assetNo)} ${text(l.fixed?.name)} ${l.match}`, run: l.asset ? () => openAsset(l.asset!) : undefined,
            cells: [l.asset ? `${text(l.asset.name)} · ${tagOf(l.asset)}` : 'Not found here', l.asset ? money(num(l.asset.purchaseCost)) : '—', <Pill key="m" tone={TONE[l.match]}>{l.match}</Pill>, l.fixed ? `${text(l.fixed.assetNo) || text(l.fixed.id)} · ${text(l.fixed.name)}` : '—', l.fixed ? money(num(l.fixed.purchaseCost)) : '—', l.fixed ? money(num(l.fixed.netBookValue)) : '—',
              l.asset && !l.fixed && page.staff && fixed.length ? <button key="b" type="button" className="btn btn-xs btn-secondary" onClick={e => { e.stopPropagation(); link(l.asset!); }}>Link</button> : null],
          }))} />
        <Tip tone={counts('Cost differs') + counts('No asset here') ? 'at' : undefined} title={`${plural(counts('Cost differs') + counts('No asset here') + counts('Not in Finance'), 'line')} need a person`}>A cost that differs or a Finance record with no item here is for Finance to check. An item over the limit that is not in Finance is for the Assets team to report.</Tip>
      </Card>
    </Grid>
    <Grid>
      <Card icon="chart" title="Value worn off each month" sub={`Straight-line depreciation of the items over ${money(FINANCE_LIMIT)}, from the register`} span="s7">
        <MiniTable head={[{ label: 'Group' }, { label: 'Items', num: true }, { label: 'Bought (AED)', num: true }, { label: 'Worn off a month', num: true }, { label: 'Book value now', num: true }]} empty={`No item costs ${money(FINANCE_LIMIT)} or more.`}
          rows={[...groups].sort((a, b) => sum(b[1], x => num(x.purchaseCost)) - sum(a[1], x => num(x.purchaseCost))).map(([g, list]): MiniRow => ({ key: g, words: g, cells: [g, list.length, Math.round(sum(list, x => num(x.purchaseCost))).toLocaleString('en-US'), Math.round(sum(list, monthly)).toLocaleString('en-US'), Math.round(sum(list, x => num(x.netBookValue))).toLocaleString('en-US')] }))} />
        <p className="zz-note">Book value is the net book value written in the register. Finance books the depreciation itself.</p>
      </Card>
      <Card icon="receipt" title={`Value changes in ${year}`} sub="What came in and what left this year" span="s5">
        <Facts rows={[
          ['Added', `${money(sum(live.filter(a => text(a.purchaseDate).startsWith(year)), a => num(a.purchaseCost)))} · ${plural(live.filter(a => text(a.purchaseDate).startsWith(year)).length, 'item')}`],
          ['Disposed', `${money(sum(data.disposals.filter(d => text(d.disposedAt).startsWith(year)), d => num(page.asset(d.assetId)?.purchaseCost)))} · ${plural(data.disposals.filter(d => text(d.disposedAt).startsWith(year)).length, 'item')}`],
          ['Book value now', short(sum(live, a => num(a.netBookValue)))],
          ['Joined to Finance', `${live.filter(a => a.fixedAssetId).length} of ${live.filter(a => num(a.purchaseCost) >= FINANCE_LIMIT).length} over the limit`],
        ]} />
        {page.staff ? <Actions><Btn label="Join the next item" primary disabled={lines.some(l => l.match === 'Not in Finance') && fixed.length ? undefined : 'Nothing is waiting to be joined'} run={() => { const next = lines.find(l => l.match === 'Not in Finance'); if (next?.asset) link(next.asset); }} /></Actions> : null}
        <p className="zz-note"><Icon name="info" size={14} /> A link is only a pointer. It never changes the Finance record.</p>
      </Card>
    </Grid>
  </>;
}

