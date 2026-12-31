'use client';

import { useMemo, useState } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, FormSection, PageConfig } from '@/components/proto-v2/types';
import {
  assetStage, CATEGORIES, checkDue, lifeEnd, CLEANUPS, cleanupOf, CONDITIONS, CRITICALITY, daysFrom, groupOf, healthParts, holderOf, isGone, isSafety, issueBlocks, limitReached, list, lookAlikeKey, MATERIALS, meterNow, meterOf, num, pastLife, placeOf, placeText,
  CUSTODY, MISSING, PRIORITIES, safetyWarnings, retireDate, RETURN_CONDITIONS, SAFETY, SCAN_DAYS, siteOf, STAGES, text, type Completeness, type Row,
} from '@/lib/asset-rules';
import { useAsk, Window } from '../events/useEvents';
import { percent } from '../marketing/useMarketing';
import { average, Bars, CardsView, dayText, goto, money, Panel, plural, short, stampText, sum, type Saved, type Values } from '../projects/shared';
import { isVehicle } from '@/lib/asset-care-rules';
import VehicleWindow, { vehicleLines } from './VehicleWindow';
import ReplacementView from './ReplacementView';
import CustodyWindow, { custodyGroups } from './CustodyWindow';
import { pickAsset, SIGNATURE, suggest, ticks } from './parts';
import { STAGE_TONE } from './stages';
import { fileHref, HOME, tagOf, useAssets, type Service } from './useAssets';

/* Assets · All Assets (07-Assets--register.html). */

const FLEET = ['Boats', 'Vehicles'];
const SERVICE = ['90 days', '250 engine hours', '10,000 km', '50 uses'];
const IMPORT = ['Name', 'Category', 'Tag', 'Location', 'Custodian', 'Purchase date', 'Purchase cost', 'Serial number'];
const healthOf = (asset: Row) => asset.health === undefined ? null : num(asset.health);
export const useText = (asset: Row) => { const unit = meterOf(asset); return !unit ? '—' : unit === 'uses' && num(asset.useLimit) ? `${num(asset.usageCount)} / ${num(asset.useLimit)} uses` : `${meterNow(asset).toLocaleString('en-US')} ${unit}`; };
export const leftText = (service: Service) => { const unit = text(service.plan.triggerType).replace('Every N ', ''); const n = Math.abs(service.left).toLocaleString('en-US'); return service.left < 0 ? `overdue ${n} ${unit}` : `in ${n} ${unit}`; };

function LocationMap({ rows, open }: { rows: Row[]; open: (row: Row) => void }) {
  const [more, setMore] = useState<string[]>([]);
  const sites = new Map<string, Row[]>();
  for (const row of rows) { const site = siteOf(row) || 'No place written'; sites.set(site, [...(sites.get(site) || []), row]); }
  return (
    <div className="pv-cards" style={{ alignItems: 'start' }}>{[...sites].sort((a, b) => b[1].length - a[1].length).map(([site, list]) => {
      const rooms = new Map<string, Row[]>();
      for (const row of list) { const place = placeOf(row.location); const room = placeText({ ...place, site: '' }) || 'Place in the building not written'; rooms.set(room, [...(rooms.get(room) || []), row]); }
      const all = [...rooms].sort((a, b) => b[1].length - a[1].length);
      return (
        <article className="pn" key={site} style={{ margin: 0 }}>
          <div className="pv-top"><div><b>{site}</b><small>{plural(list.length, 'asset')} · {short(sum(list, row => num(row.purchaseCost)))}</small></div></div>
          {all.slice(0, more.includes(site) ? undefined : 5).map(([room, inside]) => (
            <details key={room} style={{ borderTop: '1px solid var(--line)', padding: '8px 0' }}>
              <summary style={{ cursor: 'pointer', fontSize: 13 }}>{room} <b>{inside.length}</b></summary>
              {inside.slice(0, 40).map(row => <button key={text(row.id)} type="button" onClick={() => open(row)} style={{ display: 'block', width: '100%', minHeight: 32, padding: '4px 0', border: 0, background: 'none', font: 'inherit', fontSize: 13, color: 'var(--ocean)', textAlign: 'start', cursor: 'pointer' }}>{text(row.name)} · {tagOf(row)}</button>)}
              {inside.length > 40 ? <small style={{ fontSize: 12, color: 'var(--mute)' }}>{inside.length - 40} more: search in the table</small> : null}
            </details>
          ))}
          {all.length > 5 && !more.includes(site) ? <button type="button" className="btn btn-secondary btn-xs" onClick={() => setMore([...more, site])}>Show {all.length - 5} more</button> : null}
        </article>
      );
    })}</div>
  );
}

/** Reads the first sheet of an Excel or CSV file into import rows. */
async function readSheet(files: string): Promise<Row[]> {
  const file = list<{ data: string }>(files)[0];
  if (!file) return [];
  const { read, utils } = await import('xlsx');
  const book = read(file.data.split(',')[1], { type: 'base64', cellDates: true });
  const day = (value: unknown) => value instanceof Date ? new Date(value.getTime() - value.getTimezoneOffset() * 60000 + 1000).toISOString().slice(0, 10) : text(value);
  return utils.sheet_to_json<Row>(book.Sheets[book.SheetNames[0]], { defval: '' }).map(row => {
    const at = (label: string) => { const key = Object.keys(row).find(name => name.trim().toLowerCase() === label.toLowerCase()); return key ? row[key] : ''; };
    return { name: text(at('Name')), category: text(at('Category')), tag: text(at('Tag')), location: text(at('Location')), custodian: text(at('Custodian')), purchaseDate: day(at('Purchase date')), purchaseCost: text(at('Purchase cost')), serialNo: text(at('Serial number')) };
  }).filter(row => row.name || row.location || row.tag);
}

async function emptySheet() {
  const { utils, writeFile } = await import('xlsx');
  const book = utils.book_new();
  utils.book_append_sheet(book, utils.aoa_to_sheet([IMPORT]), 'Assets');
  utils.book_append_sheet(book, utils.aoa_to_sheet([['Category must be one of'], ...CATEGORIES.map(name => [name]), ['Purchase date like 2026-01-31']]), 'Help');
  writeFile(book, 'assets-to-import.xlsx');
}

export default function RegisterV2({ start }: { start?: PageConfig<Row>['start'] } = {}) {
  const page = useAssets();
  const { data, today, save, live, usable, manager } = page;
  const { ask, say, node } = useAsk();
  const [cleaning, setCleaning] = useState(false);
  const [custody, setCustody] = useState(false);
  /** '' is every vehicle, an id is one. */
  const [vehicle, setVehicle] = useState<string | null>(null);

  const alike = useMemo(() => { const groups = new Map<string, number>(); live.forEach(a => groups.set(lookAlikeKey(a), (groups.get(lookAlikeKey(a)) || 0) + 1)); return groups; }, [live]);
  const rows = useMemo(() => [...data.drafts.map((d): Row => ({ ...d, isDraft: true })), ...data.assets], [data.drafts, data.assets]);
  const qr = useMemo(() => new Set(data.qrCodes.map(code => text(code.assetId))), [data.qrCodes]);
  const batches = useMemo(() => new Map(data.batches.map(batch => [text(batch.id), text(batch.ref)])), [data.batches]);

  const config = useMemo<PageConfig<Row>>(() => {
    const draft = (a: Row) => a.isDraft === true;
    const stage = (a: Row) => draft(a) ? 'Draft' : assetStage(a);
    const group = (a: Row) => draft(a) ? text(a.category) || '—' : groupOf(a);
    const place = (a: Row) => placeText(placeOf(a.location)) || '—';
    const may = (a: Row) => page.staff && !draft(a) && !isGone(a);
    const act = (action: string, message: string) => (a: Row, v?: Values) => save('register', { action, id: a.id, ...v }, message);
    const alikes = (a: Row) => draft(a) ? 1 : alike.get(lookAlikeKey(a)) || 1;
    const seen = (a: Row) => !!a.lastScannedAt && daysFrom(a.lastScannedAt, today) <= SCAN_DAYS;
    const replace = (a: Row) => (healthOf(a) !== null && healthOf(a)! < 40) || pastLife(a, today);
    const sections = (photo: boolean): FormSection[] => [
      { legend: 'Asset', fields: [
        { name: 'name', label: 'Asset name', required: true }, { name: 'category', label: 'Category', kind: 'select', options: CATEGORIES, required: true }, { name: 'criticality', label: 'Criticality', kind: 'select', options: CRITICALITY, required: true },
        { name: 'parentAssetId', label: 'Parent asset', render: pickAsset(usable) }, { name: 'location', label: 'Location', required: true, render: suggest(page.places) }, { name: 'custodian', label: 'Custodian', kind: 'select', options: page.people },
        { name: 'condition', label: 'Condition', kind: 'select', options: CONDITIONS }, { name: 'assetTag', label: 'Tag (empty: made for you)' },
      ] },
      { legend: 'Use and care', fields: [
        { name: 'useLimit', label: 'Use limit (uses)', kind: 'number' }, { name: 'retireBy', label: 'Retire by', kind: 'date' }, { name: 'madeOn', label: 'Made on', kind: 'date' }, { name: 'material', label: 'Material', kind: 'select', options: MATERIALS },
        { name: 'serviceEvery', label: 'Service every', kind: 'select', options: SERVICE }, { name: 'warrantyEnd', label: 'Warranty until', kind: 'date' },
      ] },
      { legend: 'Purchase', fields: [
        { name: 'purchaseDate', label: 'Purchase date', kind: 'date', required: photo }, { name: 'purchaseCost', label: 'Purchase cost (AED)', kind: 'money', required: photo }, { name: 'serialNo', label: 'Serial number' },
        { name: 'notes', label: 'Notes', kind: 'textarea', wide: true }, { name: 'photos', label: 'Photo', kind: 'file', required: photo, wide: true },
      ] },
    ];
    const care = <p className="fnote">Life-safety gear made of textile or plastic is retired 10 years after it was made, even without a retire-by date.</p>;
    const create = async (v: Row): Promise<Saved> => {
      const made = await save('register', { action: 'create', ...v, address: page.base });
      if (made.error) return made;
      const asset: Row = { id: made.data?.id, assetTag: made.data?.tag, name: v.name, location: v.location };
      const printed = await page.print([asset]);
      return { message: printed.error ? `Registered with tag ${tagOf(asset)}. ${printed.error}` : `Registered with tag ${tagOf(asset)}` };
    };
    const base = page.extras();
    const leaving = custodyGroups(page).filter(group => group.leaving);
    const soon = usable.filter(a => safetyWarnings(a, today).length);
    return {
      title: 'Assets & Gear', purpose: 'Assets · every asset with health, use and service — life-safety gear and fleet included', crumb: 'Assets & Gear', home: HOME, icon: 'layers', titleFirst: true, onRefresh: page.reload,
      notes: [{ tone: 'at', text: 'Life-safety gear is quarantined automatically when it reaches its use limit, has a fall or impact, or misses its inspection. It cannot be issued until it passes again.' },
        ...(leaving.length ? [{ tone: 'at' as const, text: `Leaving with assets: ${leaving.map(group => `${group.label} (${group.assets.length})`).join(', ')}. Take them back with the Custody button.` }] : []),
        ...(soon.length ? [{ tone: 'at' as const, text: `${plural(soon.length, 'life-safety item')} will soon reach the use limit, the last day or the 12-month check. Choose Check: Safety limit soon.` }] : [])],
      idOf: a => text(a.id), detailRef: a => draft(a) ? 'Draft' : tagOf(a), detailTitle: a => text(a.name), statusOf: stage, statusTone: STAGE_TONE, dateOf: a => text(a.purchaseDate).slice(0, 10), listTitle: 'Asset register', emptyText: 'No asset matches.',
      searchText: a => [a.name, a.assetTag, a.id, a.serialNo, a.facRef, place(a), a.location, holderOf(a), group(a)].map(text).join(' '),
      columns: [
        { key: 'name', label: 'Description', clamp: true }, { key: 'tag', label: 'Tag / QR', value: a => draft(a) ? 'Draft' : `${tagOf(a)}${qr.has(text(a.id)) ? ' · QR' : ''}` }, { key: 'category', label: 'Category', value: group }, { key: 'location', label: 'Site / Store / Shelf', value: place }, { key: 'custodian', label: 'Assigned To', kind: 'person', value: a => holderOf(a) || '—' },
        { key: 'health', label: 'Health', kind: 'progress', value: a => healthOf(a) === null ? '—' : String(healthOf(a)) }, { key: 'use', label: 'Use or meter', value: a => draft(a) ? '—' : useText(a) },
        { key: 'service', label: 'Next service', value: a => { const next = page.serviceOf(a.id); const check = checkDue(a); return next ? next.next ? dayText(next.due) : next.due : check ? `Check ${dayText(check)}` : '—'; } },
        // The columns of the government asset report (April 2026), shown with Customise.
        { key: 'assetNo', label: 'Asset No.', value: a => draft(a) || /^AST-/.test(text(a.id)) ? text(a.facRef) || '—' : text(a.id) }, { key: 'cat', label: 'Main Category', value: a => text(a.cat) || group(a) }, { key: 'subcat', label: 'Sub-category', value: a => text(a.subcat) || '—' },
        { key: 'invoiceNo', label: 'Invoice No.' }, { key: 'supplier', label: 'Supplier', clamp: true }, { key: 'inUse', label: 'In Use', value: a => draft(a) ? '—' : text(a.assignedEmp) === 'نعم' || !!holderOf(a) || assetStage(a) === 'Issued' ? 'Yes' : 'No' }, { key: 'qty', label: 'Units', kind: 'num' },
        { key: 'ageYears', label: 'Useful Life (Years)', value: a => text(a.ageYears) || text(a.usefulLife) || '—' }, { key: 'expectedLife', label: 'End of Life (Year)', value: a => text(a.expectedLife).slice(0, 4) || lifeEnd(a).slice(0, 4) || '—' },
        { key: 'purchaseDate', label: 'In-Service Date', kind: 'date', value: a => text(a.purchaseDate).slice(0, 10) || '—' }, { key: 'netBookValue', label: 'Net Book Value', kind: 'money' }, { key: 'purchaseCost', label: 'Current Cost', kind: 'money' },
        { key: 'assetAccount', label: 'Asset Cost Account' }, { key: 'depreciationRate', label: 'Depreciation Rate' }, { key: 'account', label: 'Accumulated Depreciation Account' }, { key: 'depreciationExpense', label: 'Depreciation Expense', kind: 'money' },
        { key: 'createdAt', label: 'Created On', kind: 'date', value: a => text(a.createdAt).slice(0, 10) || '—' },
        // Gear fields.
        { key: 'brand', label: 'Brand & Model', value: a => [a.manufacturer, a.model].map(text).filter(Boolean).join(' ') || '—' }, { key: 'serialNo', label: 'Serial No.' }, { key: 'size', label: 'Size' }, { key: 'batch', label: 'Batch No.', value: a => text(batches.get(text(a.batchId))) || '—' },
        { key: 'condition', label: 'Condition' }, { key: 'activity', label: 'Activity', value: a => text(a.activity) || group(a) }, { key: 'lastInspected', label: 'Last Inspection', kind: 'date', value: a => text(a.lastInspected).slice(0, 10) || '—' }, { key: 'nextInspection', label: 'Next Inspection', kind: 'date', value: a => checkDue(a) || '—' },
        { key: 'usageCount', label: 'Uses Count', value: a => num(a.useLimit) ? `${num(a.usageCount)} of ${num(a.useLimit)}` : String(num(a.usageCount)) }, { key: 'retireDate', label: 'Retire Date', kind: 'date', value: a => retireDate(a) || text(a.retireBy).slice(0, 10) || '—' },
        { key: 'officer', label: 'Responsible Officer', kind: 'person', value: a => text(a.custodian) || holderOf(a) || '—' }, { key: 'warrantyEnd', label: 'Warranty End', kind: 'date', value: a => text(a.warrantyEnd).slice(0, 10) || '—' }, { key: 'photo', label: 'Photo', value: a => page.filesOf(a.id).some(f => /\.(jpe?g|png|webp)$/i.test(text(f.name))) ? 'Yes' : 'No' },
        { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      hiddenColumns: ['assetNo', 'cat', 'subcat', 'invoiceNo', 'supplier', 'inUse', 'qty', 'ageYears', 'expectedLife', 'purchaseDate', 'assetAccount', 'depreciationRate', 'account', 'depreciationExpense', 'createdAt', 'brand', 'serialNo', 'size', 'batch', 'condition', 'activity', 'lastInspected', 'nextInspection', 'usageCount', 'retireDate', 'officer', 'warrantyEnd', 'photo', 'use'],
      ...(start ? { start } : {}),
      kpis: () => {
        const scores = live.map(healthOf).filter((n): n is number => n !== null);
        const gear = usable.filter(isSafety);
        const ready = gear.filter(a => !issueBlocks(a, today).length || assetStage(a) === 'Issued');
        const fleet = usable.filter(a => FLEET.includes(groupOf(a)));
        const free = fleet.filter(a => !['Under repair', 'Quarantined'].includes(assetStage(a)));
        const unseen = usable.filter(a => !seen(a)).length;
        const old = usable.filter(replace);
        return [
          { label: 'Purchase value', value: short(sum(live, a => num(a.purchaseCost))), note: `${live.length.toLocaleString('en-US')} assets`, tone: 'in', icon: 'coins' },
          { label: 'Average health', value: scores.length ? `${Math.round(average(scores))} / 100` : '—', note: `${plural(scores.filter(n => n < 50).length, 'asset')} below 50`, tone: !scores.length ? 'nu' : average(scores) >= 70 ? 'ok' : 'at', icon: 'heart' },
          { label: 'Safety gear ready', value: percent(ready.length, gear.length), note: gear.length ? `${ready.length} of ${gear.length} · ${gear.filter(a => assetStage(a) === 'Quarantined').length} quarantined` : 'No life-safety gear registered', tone: !gear.length ? 'nu' : ready.length === gear.length ? 'ok' : 'cr', icon: 'shield' },
          { label: 'Fleet available', value: percent(free.length, fleet.length), note: fleet.length ? `${free.length} of ${fleet.length} boats and vehicles` : 'No boats or vehicles', tone: !fleet.length ? 'nu' : free.length === fleet.length ? 'ok' : 'at', icon: 'truck' },
          { label: 'Not scanned in 90 days', value: unseen.toLocaleString('en-US'), note: unseen ? 'Check they still exist' : 'All seen', tone: unseen ? 'at' : 'ok', icon: 'qr' },
          { label: 'Replace soon', value: String(old.length), note: 'Health under 40 or past life', tone: old.length ? 'cr' : 'ok', icon: 'alert' },
        ];
      },
      panels: () => {
        const limits = usable.filter(a => isSafety(a) && num(a.useLimit)).sort((a, b) => num(b.usageCount) / num(b.useLimit) - num(a.usageCount) / num(a.useLimit)).slice(0, 5);
        const next = usable.filter(a => ['Boats', 'Vehicles', 'Generators'].includes(groupOf(a))).flatMap(a => { const s = page.serviceOf(a.id); return s ? [s] : []; }).map(s => ({ s, share: Math.max(0, Math.min(1, 1 - s.left / Math.max(1, num(s.plan.interval)))) })).sort((a, b) => b.share - a.share).slice(0, 5);
        return <>
          <Panel title="Life-safety gear · use limits" sub="Uses so far against the maker’s limit" icon="shield" empty={!limits.length && 'No life-safety gear has a use limit yet. Set it with Edit on the asset.'}><Bars items={limits.map(a => { const share = num(a.usageCount) / num(a.useLimit); return { key: text(a.id), label: `${text(a.name)} · ${num(a.usageCount)} / ${num(a.useLimit)}`, share, text: percent(num(a.usageCount), num(a.useLimit)), tone: limitReached(a) ? 'cr' : share >= 0.7 ? 'at' : 'ok' }; })} /></Panel>
          <Panel title="Boats and vehicles · next service" sub="Service by date, engine hours or km" icon="truck" empty={!next.length && 'No boat, vehicle or generator has a maintenance plan yet. Make one on the Maintenance page.'}><Bars items={next.map(({ s, share }) => ({ key: text(s.asset.id), label: `${text(s.asset.name)} · ${leftText(s)}`, share, text: `${Math.round(share * 100)}%`, tone: s.state === 'Overdue' ? 'cr' : s.state === 'Due soon' ? 'at' : 'ok' }))} /></Panel>
        </>;
      },
      tabs: [...STAGES, ...(data.drafts.length ? ['Draft'] : []), ...['Lost', 'Disposed'].filter(label => data.assets.some(a => assetStage(a) === label))].map(label => ({ label, match: (a: Row) => stage(a) === label })),
      filters: [
        { key: 'category', label: 'Category', value: group }, { key: 'location', label: 'Location', value: a => siteOf(a) }, { key: 'custodian', label: 'Custodian', value: holderOf },
        { key: 'check', label: 'Check', value: a => draft(a) ? [] : [replace(a) && 'Replace soon', safetyWarnings(a, today).length && 'Safety limit soon', !seen(a) && 'Not scanned in 90 days'].filter((word): word is string => !!word), options: ['Replace soon', 'Safety limit soon', 'Not scanned in 90 days'] }, { key: 'alike', label: 'Look-alikes', value: a => alikes(a) > 1 ? 'Bought together' : '', options: ['Bought together'] },
        { key: 'missing', label: 'Missing', value: a => page.completeOf(a.id)?.missing || [], options: MISSING }, { key: 'custody', label: 'Custody', value: a => draft(a) || isGone(a) ? '' : page.custodyOf(a), options: CUSTODY },
      ],
      views: [
        { label: 'Cards', render: (all, open) => <><CardsView rows={all.slice(0, 60)} open={open} face={a => ({ id: text(a.id), title: text(a.name), ref: draft(a) ? 'Draft' : tagOf(a), image: page.filesOf(a.id).filter(f => /\.(jpe?g|png)$/i.test(text(f.name))).map(f => fileHref(f.id, true))[0], lines: [['Category', group(a)], ['Place', place(a)], ['Custodian', holderOf(a) || '—'], ['Use', draft(a) ? '—' : useText(a)]], status: stage(a), tone: STAGE_TONE[stage(a)] || 'nu', progress: healthOf(a) ?? undefined })} />{all.length > 60 ? <p className="fnote">Showing 60 of {all.length.toLocaleString('en-US')}. Search or filter to see the others.</p> : null}</> },
        { label: 'Map', render: (all, open) => <LocationMap rows={all.filter(a => !draft(a))} open={open} /> },
        { label: 'Replacement plan', always: true, render: (all, open) => <ReplacementView rows={all} today={today} staff={page.staff} open={open} ask={ask} say={say} save={body => save('register', body, 'Plan saved')} /> },
      ],
      flow: ['Registered', 'In service', 'Issued', 'Returned'], flowStage: a => draft(a) ? '' : assetStage(a) === 'Issued' ? 'Issued' : 'In service',
      extraButtons: [
        { label: 'Print QR tags', icon: 'printer', form: {
          title: 'Print QR tags', submit: 'Print tags',
          sections: [{ legend: 'Which assets', fields: [{ name: 'category', label: 'Category', kind: 'select', options: CATEGORIES }, { name: 'site', label: 'Location', kind: 'select', options: page.sites }, { name: 'only', label: 'Only', kind: 'select', options: ['Tags never printed', 'All tags'] }, ...(manager ? [{ name: 'address', label: 'ERP address in the code' } as FormField] : [])] }],
          hint: v => <p className="fnote">{plural(chosen(v).length, 'tag')} chosen, up to 200 in one print. The code opens {page.base}. To print a few, tick them in the table.</p>,
          onSubmit: async v => {
            if (v.address) { const kept = await save('settings', { action: 'save', address: v.address }); return kept.error ? kept : { message: 'Address saved. Press Print QR tags again to print with it.' }; }
            return page.print(chosen(v));
          },
        } },
        { label: 'Import', icon: 'upload', ...(page.staff ? {} : { disabledReason: 'The Assets team imports assets.' }), run: () => ask({
          title: 'Import assets', submit: 'Import', note: `Excel file with the columns: ${IMPORT.join(', ')}. All rows are saved, or none.`,
          fields: [{ name: 'sample', label: 'Empty file to fill in', render: () => <button type="button" className="btn btn-secondary btn-xs" style={{ justifySelf: 'start' }} onClick={() => void emptySheet()}>Download empty file</button> }, { name: 'file', label: 'Excel file', required: true, render: field => <SheetField {...field} /> }],
          onSave: async v => {
            let found: Row[];
            try { found = await readSheet(v.file); } catch { return { error: 'This file could not be read. Save it as Excel (.xlsx) and try again.' }; }
            const result = await save('register', { action: 'import', rows: found });
            return result.error ? result : { message: `${plural(num(result.data?.count), 'asset')} imported` };
          },
        }) },
        { label: 'Custody', icon: 'users', run: () => setCustody(true) },
        { label: 'Vehicle log', icon: 'truck', run: () => setVehicle('') },
        { label: 'Clean data', icon: 'sparkle', run: () => setCleaning(true) },
      ],
      createLabel: 'Register asset', onCreate: page.staff ? () => undefined : undefined,
      form: {
        title: 'Register asset', submit: 'Register and print QR', flowNote: 'Registered → In service → Issued → Returned', sections: sections(true), hint: v => v.category === SAFETY ? care : null,
        onSubmit: create, onDraft: v => save('register', { action: 'draft', ...v }, 'Saved as draft'),
      },
      edit: {
        title: 'Edit asset', submit: 'Save', sections: sections(false),
        values: a => ({ ...Object.fromEntries(['name', 'criticality', 'parentAssetId', 'condition', 'useLimit', 'retireBy', 'madeOn', 'material', 'serviceEvery', 'warrantyEnd', 'purchaseCost', 'serialNo', 'notes'].map(key => [key, text(a[key])])), purchaseDate: text(a.purchaseDate).slice(0, 10), retireBy: text(a.retireBy).slice(0, 10), warrantyEnd: text(a.warrantyEnd).slice(0, 10), criticality: CRITICALITY.find(c => c.startsWith(text(a.criticality).slice(0, 1).toUpperCase() || '-')) || '', category: draft(a) ? text(a.category) : groupOf(a), location: draft(a) ? text(a.location) : placeText(placeOf(a.location)), custodian: draft(a) ? text(a.custodian) : holderOf(a), assetTag: text(a.assetTag) }),
        onSave: (a, v) => save('register', { ...v, action: draft(a) ? 'draft' : 'edit', id: a.id }, draft(a) ? 'Draft saved' : 'Saved'),
      },
      canEdit: a => page.staff && !isGone(a),
      canDelete: a => draft(a) ? page.staff : 'An asset leaves the register through Disposal, so its history stays.', onDelete: a => save('register', { action: 'delete-draft', id: a.id }, 'Draft deleted'),
      bulkActions: [{ label: 'Print QR tags', icon: 'printer', applies: a => !draft(a), run: list => { void page.print(list).then(r => say(r.error || r.message || '')); } },
        ...(page.staff ? [{ label: 'Make QR codes', icon: 'qr' as const, applies: (a: Row) => !draft(a) && !qr.has(text(a.id)), run: (list: Row[]) => { void save('gear', { action: 'qr', ids: list.map(a => a.id), address: page.base }, `${plural(list.length, 'QR code')} made`).then(r => say(r.error || r.message || '')); } }] : [])],
      detailTop: a => !draft(a) && qr.has(text(a.id)) ? <img src={`/api/assets/pages?qr=${encodeURIComponent(text(a.id))}`} alt={`QR code of ${tagOf(a)}`} width={96} height={96} style={{ display: 'block', margin: '0 0 10px', border: '1px solid var(--line)', borderRadius: 10 }} /> : null,
      actions: [
        { label: 'Register and print QR', tone: 'primary', show: a => draft(a) && page.staff, run: a => create({ ...Object.fromEntries(Object.entries(a).filter(([key]) => !['createdBy', 'isDraft'].includes(key))) }) },
        { label: 'Issue', tone: 'primary', show: a => may(a) && ['In service', 'In storage'].includes(assetStage(a)), ask: { title: 'Issue asset', submit: 'Issue', note: 'Hand it over only after the person signs.', initial: () => ({ condition: 'Good' }), fields: [{ name: 'person', label: 'Person', kind: 'select', options: page.people, required: true }, { name: 'purpose', label: 'Trip, event or use', required: true }, { name: 'returnDate', label: 'Return by', kind: 'date', required: true }, { name: 'condition', label: 'Condition now', kind: 'select', options: CONDITIONS, required: true }, SIGNATURE] }, run: act('issue', 'Issued') },
        { label: 'Return', tone: 'primary', show: a => may(a) && assetStage(a) === 'Issued', ask: { title: 'Return asset', submit: 'Return', note: 'If it is damaged, a work order is made for you.', fields: [{ name: 'condition', label: 'Condition', kind: 'select', options: RETURN_CONDITIONS, required: true }, { name: 'note', label: 'What is wrong with it', kind: 'textarea' }, { name: 'photos', label: 'Photo (needed if damaged)', kind: 'file' }] }, run: act('return', 'Returned') },
        { label: 'Take back or hand over', show: a => may(a) && !!holderOf(a) && !['Issued', 'Lost'].includes(assetStage(a)), ask: { title: 'Take back or hand over', submit: 'Save', note: 'Leave "Hand over to" empty when it goes back to the Assets team.', fields: [{ name: 'person', label: 'Hand over to', kind: 'select', options: page.people }, { name: 'condition', label: 'Condition now', kind: 'select', options: CONDITIONS }, { name: 'reason', label: 'Reason', kind: 'textarea', required: true }] },
          run: (a, v) => save('custody', { action: 'handover', ids: [a.id], ...v }, v?.person ? 'Handed over' : 'Taken back') },
        { label: 'Found again', tone: 'primary', show: a => may(a) && assetStage(a) === 'Lost', ask: { title: 'Found again', submit: 'Save', fields: [{ name: 'reason', label: 'Where it was', kind: 'textarea', required: true }] }, run: act('found', 'Back in service') },
        { label: 'Quarantine', tone: 'danger', show: a => may(a) && !['Quarantined', 'Lost'].includes(assetStage(a)), ask: { title: 'Quarantine asset', submit: 'Quarantine', note: 'It cannot be issued until it passes an inspection.', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] }, run: act('quarantine', 'In quarantine') },
        { label: 'Plan inspection', show: a => may(a) && assetStage(a) === 'Quarantined', run: () => goto('/assets/inspections') },
        { label: 'Send to repair', show: a => may(a) && !['Issued', 'Under repair', 'Lost'].includes(assetStage(a)), ask: { title: 'Send to repair', submit: 'Send to repair', initial: () => ({ priority: 'High' }), fields: [{ name: 'problem', label: 'Problem', kind: 'textarea', required: true }, { name: 'priority', label: 'Priority', kind: 'select', options: PRIORITIES, required: true }, { name: 'assignedTo', label: 'Assign to', kind: 'select', options: [...page.people, 'Contractor'] }, { name: 'estimatedCost', label: 'Estimated cost (AED)', kind: 'money' }] },
          run: async (a, v) => { const r = await act('repair', 'Work order made')(a, v); return r.error || !r.data?.covered ? r : { message: text(r.data.covered) }; } },
        { label: 'Move', show: a => may(a) && !['Issued', 'Lost'].includes(assetStage(a)), ask: { title: 'Move to another place', submit: 'Move', note: 'Another room of the same building is saved at once. Another site needs an approval.', fields: [{ name: 'location', label: 'New place', required: true, render: suggest(page.places) }, { name: 'custodian', label: 'New custodian', kind: 'select', options: page.people }, { name: 'reason', label: 'Reason', kind: 'textarea', required: true }] },
          run: async (a, v) => { const r = await act('move', 'Moved')(a, v); return r.data?.waiting ? { message: `${text(r.data.ref)} sent for approval` } : r; } },
        { label: 'Vehicle log', show: a => !draft(a) && !isGone(a) && isVehicle(a), run: a => setVehicle(text(a.id)) },
        { label: 'Add reading', show: a => may(a) && !!meterOf(a) && meterOf(a) !== 'uses', ask: { title: 'Add meter reading', submit: 'Save reading', initial: a => ({ value: String(meterNow(a)) }), fields: a => [{ name: 'value', label: `Reading now (${meterOf(a)})`, kind: 'number', required: true }, { name: 'note', label: 'Note' }] }, run: act('meter', 'Reading saved') },
      ],
      ...base,
      onAttach: page.staff ? (a, files) => draft(a) ? save('register', { ...a, action: 'draft', photos: files }, 'Photo added') : save('notes', { action: 'attach', recordId: a.id, files }, 'Document added') : undefined,
      more: a => {
        if (draft(a)) return [['Saved by', page.person(a.createdBy)]];
        const parts = healthParts(a, today, num(a.repairsTotal), num(a.downHours));
        const cover = page.coverOf(a);
        const jobs = data.jobs.filter(job => job.assetId === a.id);
        const scanned = text(a.lastScannedAt);
        const full = page.completeOf(a.id);
        const held = page.custodyOf(a);
        const answer = page.answerOf(a.id);
        return [
          ...(full ? [['Data complete', full.missing.length ? `${full.score}% · missing: ${full.missing.join(', ').toLowerCase()}` : '100%'] as [string, string]] : []),
          ...(held ? [['Custody', `${held}${held === CUSTODY[0] ? ` on ${dayText(answer?.answeredAt)}` : held === CUSTODY[1] ? ` · ${text(answer?.note)}` : ''}`] as [string, string]] : []),
          ...vehicleLines(page, a),
          ...safetyWarnings(a, today).map((warning): [string, string] => ['Safety limit soon', warning.text]),
          ...(a.quarantineReason && assetStage(a) === 'Quarantined' ? [['Why in quarantine', text(a.quarantineReason)] as [string, string]] : []), ...(a.outTo && assetStage(a) === 'Issued' ? [['Out for', text(a.outTo)] as [string, string]] : []),
          ['How health is worked out', parts.map(part => `${part.label} ${part.points === null ? 'unknown' : `${part.points}/20`} (${part.why})`).join('; ')],
          ['Purchase', [text(a.purchaseDate) ? dayText(a.purchaseDate) : 'No date', num(a.purchaseCost) ? money(num(a.purchaseCost)) : 'no cost written'].join(' · ')], ['Criticality', text(a.criticality) || '—'], ['Condition', text(a.condition) || '—'], ['Serial number', text(a.serialNo) || '—'],
          ...(isSafety(a) ? [['Last day of use', retireDate(a) ? dayText(retireDate(a)) : 'Not known: add the made-on date'], ['Next 12-month check', checkDue(a) ? dayText(checkDue(a)) : 'Not known']] as [string, string][] : []),
          ['Cover', cover ? `${text(cover.provider)} until ${dayText(cover.endDate)}` : a.warrantyEnd ? `Warranty until ${dayText(a.warrantyEnd)}` : 'None'], ['Repairs so far', `${money(num(a.repairsTotal))} · ${plural(jobs.length, 'work order')}`], ['Last scanned', scanned ? stampText(scanned) : 'Never'],
          ...(a.parentAssetId ? [['Part of', page.nameOf(a.parentAssetId)] as [string, string]] : []), ...(alikes(a) > 1 ? [['Bought together', `${alikes(a)} with the same name, price and date. They are separate assets.`] as [string, string]] : []), ...(a.notes ? [['Notes', text(a.notes)] as [string, string]] : []),
        ];
      },
    };
    function chosen(v: Values) { return usable.filter(a => (!v.category || groupOf(a) === v.category) && (!v.site || siteOf(a) === v.site) && (v.only === 'All tags' || !a.tagPrintedAt)); }
  }, [page, data, today, save, live, usable, manager, ask, say, alike, qr, batches, start]);

  return <ProtoV2 label="All assets"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} />{custody ? <CustodyWindow page={page} ask={ask} say={say} onClose={() => setCustody(false)} /> : null}{vehicle === null ? null : <VehicleWindow page={page} ask={ask} only={vehicle} onClose={() => setVehicle(null)} />}{cleaning ? <CleanWindow missing={live.map(a => page.completeOf(a.id)!)} assets={data.assets} manager={manager} groups={[...alike.values()].filter(n => n > 1)} onClose={() => setCleaning(false)} run={steps => save('register', { action: 'cleanup', steps })} say={say} /> : null}{node}</ProtoV2>;
}

function SheetField({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  return <><input id={id} type="file" accept=".xlsx,.xls,.csv" onChange={e => { const file = e.target.files?.[0]; if (!file) { onChange(''); return; } const reader = new FileReader(); reader.onload = () => onChange(JSON.stringify([{ name: file.name, size: file.size, data: String(reader.result) }])); reader.readAsDataURL(file); }} />{value ? <small style={{ fontSize: 12 }}>{list<Row>(value)[0]?.name as string}</small> : null}</>;
}

/** Shows what a cleaning step would change before anything is saved. */
function CleanWindow({ missing, assets, manager, groups, onClose, run, say }: { missing: Completeness[]; assets: Row[]; manager: boolean; groups: number[]; onClose: () => void; run: (steps: string[]) => Promise<Saved>; say: (words: string) => void }) {
  const [steps, setSteps] = useState('');
  const [sure, setSure] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const plan = useMemo(() => CLEANUPS.map(step => ({ ...step, changes: assets.flatMap(asset => { const change = cleanupOf(asset, step.key); return change ? [{ asset, ...change }] : []; }) })), [assets]);
  const picked = list<string>(steps);
  const start = async () => { setBusy(true); setError(''); const result = await run(picked); setBusy(false); setSure(false); if (result.error) setError(result.error); else { say(`${plural(num(result.data?.count), 'asset')} cleaned`); onClose(); } };
  return (
    <Window wide title="Clean the register" onClose={onClose} footer={sure
      ? <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void start()}>{busy ? 'Saving…' : 'Yes, save these changes'}</button>
      : <button type="button" className="btn btn-primary" disabled={!picked.length || !manager} title={manager ? undefined : 'Only the Assets manager can save this.'} onClick={() => setSure(true)}>Clean chosen steps</button>}>
      <p className="fnote">Nothing is deleted. The old value of every change stays in the history of the asset.</p>
      {ticks(plan.map(step => ({ key: step.key, label: <>{step.label} · <b>{plural(step.changes.length, 'change')}</b></> })))({ id: 'steps', value: steps, onChange: next => { setSteps(next); setSure(false); }, values: {} })}
      {plan.filter(step => picked.includes(step.key)).map(step => (
        <div key={step.key} style={{ marginTop: 14 }}><b>{step.label}</b>
          <table className="tbl" style={{ width: '100%', fontSize: 13, marginTop: 6 }}><thead><tr><th style={{ textAlign: 'start' }}>Asset</th><th style={{ textAlign: 'start' }}>Now</th><th style={{ textAlign: 'start' }}>After</th></tr></thead><tbody>{step.changes.slice(0, 8).map(({ asset, from, to }) => <tr key={text(asset.id)}><td>{text(asset.name)}</td><td>{from || 'empty'}</td><td>{to || 'empty'}</td></tr>)}</tbody></table>
          {step.changes.length > 8 ? <small style={{ fontSize: 12, color: 'var(--mute)' }}>and {step.changes.length - 8} more</small> : null}
        </div>
      ))}
      {missing.length ? <section style={{ marginTop: 18 }}><b>What is still missing · data {Math.round(average(missing.map(one => one.score)))}% complete</b>
        <p className="fnote">These are filled in one asset at a time: scan its QR with a phone and press Fill details. The Missing filter lists the assets.</p>
        <Bars items={MISSING.map(label => ({ label, n: missing.filter(one => one.missing.includes(label)).length })).filter(row => row.n).sort((a, b) => b.n - a.n).map(row => ({ label: row.label, share: row.n / missing.length, text: row.n.toLocaleString('en-US'), tone: 'at' as const }))} /></section> : null}
      <p className="fnote" style={{ marginTop: 14 }}>{groups.length ? `${groups.reduce((total, n) => total + n, 0)} assets in ${plural(groups.length, 'group')} have the same name, price and date. They are separate things bought together, so they stay. The Look-alikes filter shows them.` : 'No look-alike assets.'}</p>
      {manager ? null : <p className="fnote">You can look at the changes. The Assets manager saves them.</p>}
      {error ? <p className="rnote cr" role="alert"><span>{error}</span></p> : null}
    </Window>
  );
}
