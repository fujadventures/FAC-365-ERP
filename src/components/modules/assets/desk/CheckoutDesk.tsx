'use client';

import { useMemo, useState, type CSSProperties } from 'react';
import { Card, Facts, Ring } from '@/components/proto-v2/desk';
import type { Kpi, Tone } from '@/components/proto-v2/types';
import { assetStage, CUSTODY, daysFrom, groupOf, isSafety, itemsOf, itemsOut, num, plusDays, requestOpen, requestStage, text, type Row } from '@/lib/asset-rules';
import { damageClosed } from '@/lib/asset-care-rules';
import { esc, htmlTable, printPage } from '../../events/useEvents';
import { oldest, percent } from '../../marketing/useMarketing';
import { dayText, money, plural, sum } from '../../projects/shared';
import CustodyWindow, { custodyGroups } from '../CustodyWindow';
import { pickAssets } from '../parts';
import { tagOf } from '../useAssets';
import { Actions, Btn, DeskPage, goDesk, Grid, List, MiniTable, Pill, requestWhat, Section, siteName, Tip, useDesk, type ListItem, type MiniRow, type Report } from './shared';

/* Assets · Requests & Check-out: prepare the trip, hand over at the counter and take everything back. */

type Desk = ReturnType<typeof useDesk>;
const day = (value: unknown) => text(value).slice(0, 10);
const tripOf = (r: Row) => text(r.tripName) || text(r.purpose) || 'Request';
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const FIELD = { font: 'inherit', fontSize: 13, border: '1px solid #E6E2D6', borderRadius: 10, padding: '6px 8px', background: '#fff' } as const;
const short = (date: string) => `${DAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]} ${Number(date.slice(8, 10))}`;

export default function CheckoutDesk({ tab }: { tab: string }) {
  const desk = useDesk('requests');
  const { assets: page, actions, scan } = desk;
  const { data, today } = page;
  const [custody, setCustody] = useState(false);

  const kpis = useMemo((): Kpi[] | undefined => {
    if (tab !== 'counter') return undefined;
    const all = data.requests;
    const stage = (r: Row) => requestStage(r, today);
    const waiting = all.filter(r => stage(r) === 'Submitted');
    const out = all.filter(r => itemsOut(r).length);
    const late = all.filter(r => stage(r) === 'Overdue');
    const lateGear = sum(late, r => itemsOut(r).filter(i => { const a = page.asset(i.assetId); return !!a && isSafety(a); }).length);
    const clash = all.filter(r => requestOpen(r) && !itemsOut(r).length && itemsOf(r).some(i => { const a = page.asset(i.assetId); return !a || page.blocked(a, day(r.requiredDate), day(r.returnDate), text(r.id)); }));
    const back = all.filter(r => r.status === 'Returned');
    const damaged = sum(back.filter(r => day(r.returnedDate).startsWith(today.slice(0, 7))), r => itemsOf(r).filter(i => i.conditionIn === 'Damaged').length);
    const quarter = back.filter(r => r.onTime !== undefined && day(r.returnedDate) && daysFrom(r.returnedDate, today) <= 90);
    return [
      { label: 'Waiting approval', value: String(waiting.length), note: waiting.length ? `Oldest ${plural(oldest(waiting, 'submittedDate', today), 'day')}` : 'Nothing waiting', tone: waiting.length ? 'at' : 'ok', icon: 'inbox' },
      { label: 'Out now', value: plural(sum(out, r => itemsOut(r).length), 'item'), note: out.length ? `On ${plural(new Set(out.map(tripOf)).size, 'trip')}` : 'Everything is in', tone: 'in', icon: 'box' },
      { label: 'Overdue returns', value: String(late.length), note: lateGear ? `${plural(lateGear, 'life-safety item')}` : late.length ? 'No life-safety gear' : 'None late', tone: late.length ? 'cr' : 'ok', icon: 'clock' },
      { label: 'Booking clashes', value: String(clash.length), note: clash[0] ? tripOf(clash[0]) : 'All free', tone: clash.length ? 'cr' : 'ok', icon: 'alert' },
      { label: 'Returned damaged', value: String(damaged), note: 'This month', tone: damaged ? 'at' : 'ok', icon: 'tool' },
      { label: 'Returned on time', value: percent(quarter.filter(r => r.onTime).length, quarter.length), note: quarter.length ? `${plural(quarter.length, 'return')} in 90 days` : 'No return in 90 days', tone: quarter.length ? 'ok' : 'nu', icon: 'check' },
    ];
  }, [tab, data.requests, today, page]);

  const report: Report = {
    title: 'Equipment requests', headers: ['Reference', 'Request', 'For', 'Trip or event', 'Needed', 'Return by', 'Status'],
    rows: data.requests.map(r => [text(r.ref) || text(r.facRef) || text(r.id), requestWhat(r, data.kits), text(r.empName), tripOf(r), day(r.requiredDate), day(r.returnDate), requestStage(r, today)]),
  };
  const buttons = [
    { label: 'Scan to return', icon: 'qr' as const, run: scan },
    { label: 'Request equipment', icon: 'plus' as const, primary: true, run: () => goDesk('requests', { view: 'table', new: String(Date.now()) }) },
  ];
  return (
    <DeskPage page="requests" tab={tab} assets={page} kpis={kpis} report={report} buttons={buttons} table
      windows={<>{desk.windows}{custody ? <CustodyWindow page={page} ask={desk.ask} say={desk.say} onClose={() => setCustody(false)} /> : null}</>}>
      {tab === 'booking' ? <BookingTab desk={desk} /> : tab === 'kits' ? <KitsTab desk={desk} /> : tab === 'people' ? <PeopleTab desk={desk} onCustody={() => setCustody(true)} /> : <CounterTab desk={desk} />}
    </DeskPage>
  );
}

/* ── Counter ───────────────────────────────────────────────────────────── */

function CounterTab({ desk }: { desk: Desk }) {
  const { assets: page, actions, confirm } = desk;
  const { data, today } = page;
  const stage = (r: Row) => requestStage(r, today);
  const give = data.requests.filter(r => ['Approved', 'Ready to collect'].includes(stage(r)) && day(r.requiredDate) <= today).sort((a, b) => day(a.requiredDate).localeCompare(day(b.requiredDate)));
  const back = data.requests.filter(r => stage(r) === 'Issued' && day(r.returnDate) === today);
  const late = data.requests.filter(r => stage(r) === 'Overdue');
  const [pickedId, setPicked] = useState('');
  const picked = give.find(r => r.id === pickedId) || give[0];
  const remind = (r: Row) => confirm({ title: 'Send a reminder', yes: 'Send reminder', text: `${text(r.empName)} is told that ${requestWhat(r, data.kits)} for ${tripOf(r)} was due back on ${dayText(r.returnDate)}.`, run: () => page.save('requests', { action: 'remind', id: r.id }, 'Reminder sent') });
  const counter: ListItem[] = [
    ...give.map((r): ListItem => ({ key: `g:${text(r.id)}`, icon: 'send', tone: stage(r) === 'Ready to collect' ? 'ok' : 'in', title: `${dayText(r.requiredDate)} · ${tripOf(r)}`, text: `${text(r.empName)} · ${requestWhat(r, data.kits)}`, pill: stage(r) === 'Ready to collect' ? 'Packed' : 'Choose items', run: () => setPicked(text(r.id)), action: 'Give', primary: true, onAction: () => actions('requests', text(r.id)) })),
    ...back.map((r): ListItem => ({ key: `b:${text(r.id)}`, icon: 'undo', tone: 'at', title: `Back today · ${tripOf(r)}`, text: `${text(r.empName)} · ${plural(itemsOut(r).length, 'item')} out`, pill: 'Due', action: 'Take back', onAction: () => actions('requests', text(r.id)) })),
    ...late.map((r): ListItem => ({ key: `l:${text(r.id)}`, icon: 'clock', tone: 'cr', title: `${dayText(r.returnDate)} · ${tripOf(r)}`, text: `${text(r.empName)} · ${plural(itemsOut(r).length, 'item')}`, pill: `${plural(daysFrom(r.returnDate, today), 'day')} late`, ...(page.staff ? { action: 'Remind', onAction: () => remind(r) } : {}) })),
  ];
  const items = picked ? itemsOf(picked) : [];
  const ready = items.filter(i => { const a = page.asset(i.assetId); return !!a && !page.blocked(a, day(picked!.requiredDate), day(picked!.returnDate), text(picked!.id)); });
  return <>
    <Grid>
      <Card icon="inbox" title="Today at the counter" sub={`${plural(give.length, 'request')} to give, ${back.length} to take back, ${late.length} late`} span="s6">
        <List empty="Nothing to give or take back today." max={8} items={counter} />
      </Card>
      <Card icon="qr" title={picked ? `Give: ${tripOf(picked)}` : 'Give out'} sub={picked ? `${text(picked.empName)} · back on ${dayText(picked.returnDate)}` : 'The next request to hand over'} span="s6">
        {picked ? <>
          <List empty="This request has no items chosen yet. Choose them in the request." items={items.map((i): ListItem => {
            const a = page.asset(i.assetId);
            const why = a ? page.blocked(a, day(picked.requiredDate), day(picked.returnDate), text(picked.id)) : 'No longer in the register.';
            return { key: i.assetId, icon: why ? 'alert' : 'check', tone: why ? 'cr' : 'ok', title: `${i.name} · ${i.tag || i.assetId}`, text: why || (a ? `${siteName(a)}${a.lastInspected ? ` · checked ${dayText(a.lastInspected)}` : ''}` : ''), pill: why ? 'Cannot go' : 'Ready' };
          })} />
          <div className="dk-r"><b>{ready.length} of {items.length} ready</b><i className="dk-pb ok" style={{ flex: 1 }}><i style={{ width: `${items.length ? ready.length / items.length * 100 : 0}%` }} /></i>
            <Btn label="Scan and sign" primary icon="qr" run={() => actions('requests', text(picked.id))} /></div>
          <p className="zz-note">The handover opens the request: tick what goes, the person signs on the screen.</p>
        </> : <p className="zz-note">No approved request is waiting to be handed over.</p>}
      </Card>
    </Grid>
    <Grid><TripNeeds desk={desk} /></Grid>
  </>;
}

/** Pick a kit and the days: the page says what is free, and books it. */
function TripNeeds({ desk }: { desk: Desk }) {
  const { assets: page, ask } = desk;
  const { data, today } = page;
  const [kitId, setKit] = useState('');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(plusDays(today, 1));
  const kit = data.kits.find(k => k.id === kitId) || data.kits[0];
  const ids = (kit?.items as string[] | undefined) || [];
  const rows = ids.map(id => ({ id, a: page.asset(id) }));
  const names = new Map<string, { total: number; free: number }>();
  for (const { a } of rows) { const name = a ? text(a.name) : 'Removed item'; const n = names.get(name) || { total: 0, free: 0 }; n.total++; if (a && !page.blocked(a, from, to)) n.free++; names.set(name, n); }
  const allFree = [...names.values()].every(n => n.free === n.total);
  const book = () => kit && ask({
    title: `Request ${text(kit.name)}`, submit: 'Check and submit', note: `${plural(ids.length, 'item')} are checked and booked together, from ${dayText(from)} to ${dayText(to)}.`,
    fields: [{ name: 'tripName', label: 'Trip or event', required: true }, { name: 'empName', label: 'For', kind: 'select', options: page.people, required: true }, { name: 'people', label: 'People', kind: 'number' }],
    onSave: v => page.save('requests', { ...v, action: 'save', kitId: kit.id, requiredDate: from, returnDate: to, assetIds: '[]' }, 'Request sent for approval'),
  });
  return (
    <Card icon="compass" title="What does this trip need?" sub="Pick the kit and the days. The ERP checks every item" span="s12">
      {data.kits.length ? <>
        <div className="dk-r" style={{ flexWrap: 'wrap', gap: 10 }}>
          <span className="dk-seg">{data.kits.slice(0, 8).map(k => <button key={text(k.id)} type="button" className={kit?.id === k.id ? 'on' : ''} onClick={() => setKit(text(k.id))}>{text(k.name)}</button>)}</span>
          <label className="dk-r"><small>From</small><input type="date" style={FIELD} value={from} min={today} onChange={e => { setFrom(e.target.value); if (e.target.value > to) setTo(e.target.value); }} /></label>
          <label className="dk-r"><small>Back</small><input type="date" style={FIELD} value={to} min={from} onChange={e => setTo(e.target.value)} /></label>
        </div>
        <MiniTable head={[{ label: 'Item' }, { label: 'In the kit', num: true }, { label: 'Free on these days', num: true }, { label: '' }]} empty="This kit has no items."
          rows={[...names].map(([name, n]): MiniRow => ({ key: name, words: name, cells: [name, n.total, n.free, <Pill key="p" tone={n.free === n.total ? 'ok' : 'cr'}>{n.free === n.total ? 'Free' : `${n.total - n.free} not free`}</Pill>] }))} />
        <Tip tone={allFree ? undefined : 'at'} title={allFree ? 'Everything is free and checked for these days.' : 'Some items are not free'}>{allFree ? 'Booking holds every item for these days, so nobody else can take it.' : 'Open the item in the table to see why, or choose other days.'}</Tip>
        <Actions>{page.staff ? <Btn label="Book this kit" primary disabled={!ids.length ? 'This kit is empty' : allFree ? undefined : 'Some items are not free on these days'} run={book} /> : null}</Actions>
      </> : <p className="zz-note">No kit yet. Make one on the Kits tab: a kit keeps the things of one trip together.</p>}
    </Card>
  );
}

/* ── Booking ───────────────────────────────────────────────────────────── */

function BookingTab({ desk }: { desk: Desk }) {
  const { assets: page, actions } = desk;
  const { data, today, usable } = page;
  const days = Array.from({ length: 14 }, (_, i) => plusDays(today, i));
  const end = days[13];
  const open = data.requests.filter(r => requestOpen(r) && day(r.requiredDate) && day(r.returnDate) && day(r.requiredDate) <= end && day(r.returnDate) >= today);
  const rows = new Map<string, { asset: Row; bars: { from: string; to: string; label: string; tone: Tone; id: string }[] }>();
  for (const r of open) for (const item of itemsOf(r)) {
    const a = page.asset(item.assetId);
    if (!a) continue;
    const line = rows.get(text(a.id)) || { asset: a, bars: [] };
    line.bars.push({ from: day(r.requiredDate), to: day(r.returnDate), label: tripOf(r), tone: 'in', id: text(r.id) });
    // A day after each trip to clean and check, so nobody gets wet or unchecked gear.
    line.bars.push({ from: plusDays(day(r.returnDate), 1), to: plusDays(day(r.returnDate), 1), label: 'Clean and check', tone: 'at', id: text(r.id) });
    rows.set(text(a.id), line);
  }
  const pos = (from: string, to: string) => {
    const a = Math.max(0, daysFrom(today, from)), b = Math.min(13, daysFrom(today, to));
    return b < a ? null : { left: a / 14 * 100, width: (b - a + 1) / 14 * 100 };
  };
  // Can it go: kinds of gear that are booked in the next 7 days, against how many there are.
  const week = days.slice(0, 7);
  const kinds = new Map<string, { total: number; booked: number[] }>();
  const kindOf = (a: Row) => `${text(a.name)}${a.size ? ` ${text(a.size)}` : ''}`;
  for (const r of open) for (const item of itemsOf(r)) {
    const a = page.asset(item.assetId);
    if (!a) continue;
    const k = kinds.get(kindOf(a)) || { total: usable.filter(x => kindOf(x) === kindOf(a)).length, booked: week.map(() => 0) };
    week.forEach((d, i) => { if (day(r.requiredDate) <= d && d <= day(r.returnDate)) k.booked[i]++; });
    kinds.set(kindOf(a), k);
  }
  const since = plusDays(today, -90);
  const past = data.requests.filter(r => day(r.requiredDate) >= since && day(r.requiredDate) <= today);
  const history = new Map<string, { booked: number; used: number; none: number }>();
  for (const r of past) {
    const key = requestWhat(r, data.kits).split(' · ')[0];
    const h = history.get(key) || { booked: 0, used: 0, none: 0 };
    h.booked++;
    if (['Issued', 'Returned'].includes(text(r.status))) h.used++; else if (['Cancelled', 'Rejected'].includes(text(r.status)) || (day(r.requiredDate) < today && requestOpen(r) && !itemsOut(r).length)) h.none++;
    history.set(key, h);
  }
  return <>
    <Section>Booking calendar</Section>
    <Grid>
      <Card icon="cal" title="Who has what, the next 14 days" sub="Each trip holds its gear, and the day after it is kept to clean and check" span="s12">
        {rows.size ? <div className="ax-gw" style={{ '--n': 14, '--w': '150px', '--cw': '44px' } as CSSProperties}><div>
          <div className="ax-gd"><span />{days.map(d => <b key={d} className={d === today ? 'on' : ''}>{short(d)}</b>)}</div>
          {[...rows.values()].slice(0, 15).map(({ asset, bars }) => (
            <div key={text(asset.id)} className="ax-gr">
              <div><b>{text(asset.name)}</b><small>{tagOf(asset)} · {groupOf(asset)}</small></div>
              <div className="ax-gt" style={{ '--d': 14 } as CSSProperties}>
                {bars.map((bar, i) => { const p = pos(bar.from, bar.to); return p ? <i key={i} className={bar.tone === 'at' ? 'at' : ''} style={{ insetInlineStart: `${p.left}%`, width: `${p.width}%` }} title={`${bar.label} · ${dayText(bar.from)} to ${dayText(bar.to)}`} tabIndex={0} role="button" onClick={() => actions('requests', bar.id)} onKeyDown={e => { if (e.key === 'Enter') actions('requests', bar.id); }}>{bar.label}</i> : null; })}
              </div>
            </div>
          ))}
          <div className="hx-c" style={{ marginTop: 10 }}><span><i className="hx-dot in" />Booked</span><span><i className="hx-dot at" />Clean and check</span></div>
        </div></div> : <p className="zz-note">Nothing is booked for the next 14 days.</p>}
        {rows.size > 15 ? <p className="zz-note">{rows.size - 15} more items are booked. The table view lists every request.</p> : null}
      </Card>
    </Grid>
    <Section>Availability and clashes</Section>
    <Grid>
      <Card icon="alert" title="Can it go? Gear against bookings, next 7 days" sub="Each box shows how many are left on that day" span="s7">
        {kinds.size ? <div className="zz-mx">
          <div style={{ '--c': '180px repeat(7,minmax(0,1fr))' } as CSSProperties}><b />{week.map(d => <b key={d}>{short(d)}</b>)}</div>
          {[...kinds].slice(0, 10).map(([name, k]) => (
            <div key={name} style={{ '--c': '180px repeat(7,minmax(0,1fr))' } as CSSProperties}>
              <span className="h">{name}<small>{k.total} in total</small></span>
              {k.booked.map((n, i) => { const left = k.total - n; return <span key={i} className={left <= 0 ? 'cr' : left <= Math.max(1, k.total * 0.2) ? 'at' : 'ok'}>{left}</span>; })}
            </div>
          ))}
        </div> : <p className="zz-note">Nothing is booked in the next 7 days.</p>}
      </Card>
      <Card icon="history" title="How bookings went" sub="The last 90 days: booked, used, and not collected" span="s5">
        <List empty="No request in the last 90 days." max={6} items={[...history].sort((a, b) => b[1].booked - a[1].booked).map(([name, h]): ListItem => ({
          key: name, icon: 'history', tone: h.none > h.booked / 3 ? 'at' : 'ok', title: name, text: `${h.booked} booked · ${h.used} used${h.none ? ` · ${h.none} not collected` : ''}`, pill: percent(h.used, h.booked), pillTone: h.none > h.booked / 3 ? 'at' : 'ok',
        }))} />
      </Card>
    </Grid>
  </>;
}

/* ── Kits ──────────────────────────────────────────────────────────────── */

function KitsTab({ desk }: { desk: Desk }) {
  const { assets: page, ask } = desk;
  const { data, today } = page;
  const [openId, setOpen] = useState('');
  const kit = data.kits.find(k => k.id === openId) || data.kits[0];
  const contents = (k: Row) => {
    const names = new Map<string, { n: number; free: number }>();
    for (const id of (k.items as string[]) || []) { const a = page.asset(id); const name = a ? text(a.name) : 'Removed item'; const v = names.get(name) || { n: 0, free: 0 }; v.n++; if (a && !page.blocked(a)) v.free++; names.set(name, v); }
    return [...names];
  };
  const kitWindow = (k?: Row) => ask({
    title: k ? `Change ${text(k.name)}` : 'New kit', submit: 'Save kit', initial: k ? { name: text(k.name), description: text(k.description), assetIds: JSON.stringify(k.items || []) } : undefined,
    fields: [{ name: 'name', label: 'Kit name', required: true }, { name: 'assetIds', label: 'What is in it', required: true, render: pickAssets(page.usable) }, { name: 'description', label: 'Notes', kind: 'textarea' }],
    onSave: v => page.save('requests', { action: 'save-kit', ...(k ? { id: k.id } : {}), ...v }, 'Kit saved'),
  });
  const request = (k: Row) => ask({
    title: `Request ${text(k.name)}`, submit: 'Check and submit', note: `All ${plural(((k.items as string[]) || []).length, 'item')} are checked and booked together.`, initial: { requiredDate: today, returnDate: plusDays(today, 1) },
    fields: [{ name: 'tripName', label: 'Trip or event', required: true }, { name: 'empName', label: 'For', kind: 'select', options: page.people, required: true }, { name: 'people', label: 'People', kind: 'number' }, { name: 'requiredDate', label: 'Needed from', kind: 'date', required: true }, { name: 'returnDate', label: 'Return by', kind: 'date', required: true }],
    onSave: v => page.save('requests', { ...v, action: 'save', kitId: k.id, assetIds: '[]' }, 'Request sent for approval'),
  });
  return <>
    <Section>Kits</Section>
    <Grid>
      <Card icon="box" title="Kits ready to pack" sub="Each kit has a fixed list. What is not free today shows in red" span="s12" side={page.staff ? <Btn label="New kit" icon="plus" run={() => kitWindow()} /> : undefined}>
        {data.kits.length ? <div className="zz-pack">{data.kits.map(k => {
          const list = contents(k);
          const total = sum(list, ([, v]) => v.n), free = sum(list, ([, v]) => v.free);
          const share = total ? Math.round(free / total * 100) : 0;
          return (
            <article key={text(k.id)}>
              <div className="top"><div><b>{text(k.name)}</b><br /><small>{plural(total, 'item')}{text(k.description) ? ` · ${text(k.description)}` : ''}</small></div><div className="zz-ring" style={{ '--p': share } as CSSProperties} data-t={`${share}%`} /></div>
              <ul>{list.slice(0, 6).map(([name, v]) => <li key={name} className={v.free < v.n ? 'no' : ''}>{name}<span>{v.free < v.n ? `${v.free} of ${v.n}` : v.n}</span></li>)}</ul>
              {list.length > 6 ? <small>+ {list.length - 6} more lines</small> : null}
              <div className="dk-r">
                {page.staff ? <Btn label="Request kit" primary run={() => request(k)} /> : null}
                <Btn label="See the list" run={() => setOpen(text(k.id))} />
                {page.staff ? <Btn label="Change" run={() => kitWindow(k)} /> : null}
              </div>
            </article>
          );
        })}</div> : <><p className="zz-note">No kit yet. A kit keeps the things of one trip together, so they are booked and handed over in one step.</p>{page.staff ? <Actions><Btn label="New kit" primary run={() => kitWindow()} /></Actions> : null}</>}
      </Card>
    </Grid>
    <Grid>
      {kit ? <Card icon="list" title={text(kit.name)} sub="What must be inside" span="s7">
        <MiniTable head={[{ label: 'Item' }, { label: 'Tag' }, { label: 'Place' }, { label: 'Today' }]} empty="This kit is empty." size={12}
          rows={((kit.items as string[]) || []).map((id): MiniRow => { const a = page.asset(id); const why = a ? page.blocked(a) : 'No longer in the register.'; return { key: id, words: `${text(a?.name)} ${a ? tagOf(a) : ''}`, run: a ? () => desk.openAsset(a) : undefined, cells: [text(a?.name) || 'Removed item', a ? tagOf(a) : '—', a ? siteName(a) : '—', <Pill key="p" tone={why ? 'cr' : 'ok'}>{why ? 'Not free' : 'Ready'}</Pill>] }; })} />
        <Actions><Btn label="Print the list" icon="printer" run={() => printPage(text(kit.name), `<h1>${esc(kit.name)}</h1>${htmlTable(['Item', 'Tag', 'Place'], ((kit.items as string[]) || []).map(id => { const a = page.asset(id); return [text(a?.name), a ? tagOf(a) : '', a ? siteName(a) : '']; }))}`)} /></Actions>
      </Card> : null}
      <Card icon="checks" title="Who must say yes?" sub="The ERP finds the person" span={kit ? 's5' : 's12'}>
        <List empty="" items={[
          { key: 'a', icon: 'user', tone: 'in', title: 'The line manager of the person', text: 'First yes, when HR has a line manager for the person', pill: '1st yes', pillTone: 'nu' },
          { key: 'b', icon: 'shield', tone: 'in', title: 'The Assets manager', text: 'Last yes for every request, and the only yes when there is no line manager', pill: '2nd yes', pillTone: 'nu' },
          { key: 'c', icon: 'lock', tone: 'at', title: 'Your own request', text: 'Nobody says yes to their own request', pill: 'Another person', pillTone: 'at' },
          { key: 'd', icon: 'alert', tone: 'cr', title: 'Life-safety gear', text: 'Cannot be handed over while it is locked, past its life or late for its check', pill: 'Check first', pillTone: 'cr' },
        ]} />
      </Card>
    </Grid>
  </>;
}

/* ── People & clearance ────────────────────────────────────────────────── */

function PeopleTab({ desk, onCustody }: { desk: Desk; onCustody: () => void }) {
  const { assets: page, openAsset } = desk;
  const { data, today } = page;
  const groups = useMemo(() => custodyGroups(page), [page]);
  const [who, setWho] = useState('');
  const person = groups.find(g => g.key === who) || groups[0];
  const lateIds = new Set(data.requests.filter(r => requestStage(r, today) === 'Overdue').flatMap(r => itemsOut(r).map(i => i.assetId)));
  const deptOf = (g: typeof groups[number]) => text(data.people.find(p => p.id === g.empId)?.dept) || '—';
  const mainSite = (g: typeof groups[number]) => { const counts = new Map<string, number>(); for (const a of g.assets) counts.set(siteName(a), (counts.get(siteName(a)) || 0) + 1); return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] || '—'; };
  const statement = (g: typeof groups[number]) => printPage(`Asset statement · ${g.label}`, `<h1>Asset statement · ${esc(g.label)}</h1><p>${esc(dayText(today))} · ${g.assets.length} items · ${esc(money(sum(g.assets, a => num(a.purchaseCost))))}</p>${htmlTable(['Tag', 'Item', 'Place', 'Value (AED)', 'Status'], g.assets.map(a => [tagOf(a), text(a.name), siteName(a), num(a.purchaseCost), assetStage(a)]))}<p style="margin-top:40px">Signature: ______________________ Date: ____________</p>`);
  const leaving = groups.filter(g => g.leaving);
  const damages = [...data.damages].sort((a, b) => Number(damageClosed(a)) - Number(damageClosed(b)) || text(b.on).localeCompare(text(a.on)));
  return <>
    <Section>Employee asset statement</Section>
    <Grid>
      <Card icon="user" title={person ? person.label : 'Nobody holds gear'} sub={person ? `Everything in this name today${person.leaving ? ` · ${person.leaving}` : ''}` : 'Assets with a holder show here'} span="s7"
        side={groups.length ? <select aria-label="Person" value={person?.key || ''} onChange={e => setWho(e.target.value)} style={{ ...FIELD, maxWidth: 220 }}>{groups.map(g => <option key={g.key} value={g.key}>{g.label} ({g.assets.length})</option>)}</select> : undefined}>
        {person ? <>
          <List empty="Nothing in this name." max={8} items={person.assets.map((a): ListItem => ({ key: text(a.id), icon: 'box', tone: lateIds.has(text(a.id)) ? 'cr' : 'ok', title: `${text(a.name)} · ${tagOf(a)}`, text: `${siteName(a)} · ${assetStage(a)}`, pill: lateIds.has(text(a.id)) ? 'Late' : num(a.purchaseCost) ? money(num(a.purchaseCost)) : '—', pillTone: lateIds.has(text(a.id)) ? 'cr' : 'nu', run: () => openAsset(a) }))} />
          <Actions><Btn label="Print statement" primary icon="printer" run={() => statement(person)} />{page.staff ? <Btn label="Take back or hand over" run={onCustody} /> : null}</Actions>
        </> : <p className="zz-note">No asset has a holder written yet.</p>}
      </Card>
      <Card icon="checks" title="What they answered" sub="Each holder is asked to confirm what is in their name" span="s5">
        {person ? <>
          <div className="dk-r" style={{ gap: 14 }}><Ring share={person.assets.length ? person.yes / person.assets.length * 100 : 0} big /><Facts rows={[['Items', String(person.assets.length)], ['Value', money(sum(person.assets, a => num(a.purchaseCost)))], [CUSTODY[0], String(person.yes)], [CUSTODY[1], String(person.no)], [CUSTODY[2], String(person.wait)]]} /></div>
          {person.no ? <Tip tone="cr" title={`${plural(person.no, 'item')} not with them`}>They said these are not with them. Find them or record them as lost.</Tip> : null}
        </> : <p className="zz-note">Nothing to answer.</p>}
      </Card>
    </Grid>
    <Section>Outstanding equipment</Section>
    <Grid>
      <Card icon="users" title="Outstanding equipment" sub="Every person with gear: how much, what it is worth, and what is late" span="s12">
        <MiniTable head={[{ label: 'Employee' }, { label: 'Department' }, { label: 'Site' }, { label: 'Items', num: true }, { label: 'Value (AED)', num: true }, { label: 'Late items', num: true }, { label: 'Confirmed', num: true }, { label: 'Status' }]} empty="Nobody holds gear." size={15}
          rows={groups.map((g): MiniRow => { const late = g.assets.filter(a => lateIds.has(text(a.id))).length; const tone: Tone = g.leaving ? 'at' : late || g.no ? 'cr' : 'ok'; return { key: g.key, words: `${g.label} ${g.names.join(' ')} ${deptOf(g)}`, run: () => setWho(g.key), cells: [g.label, deptOf(g), mainSite(g), g.assets.length, Math.round(sum(g.assets, a => num(a.purchaseCost))).toLocaleString('en-US'), late, `${g.yes} of ${g.assets.length}`, <Pill key="s" tone={tone}>{g.leaving ? 'Leaving' : late ? 'Late' : g.no ? 'Not with them' : 'OK'}</Pill>] }; })} />
      </Card>
    </Grid>
    <Grid>
      <Card icon="alert" title="Lost and damaged" sub="Each case is checked, then it is decided who pays" span="s6">
        <List empty="No damage or loss is recorded." max={6} items={damages.map((d): ListItem => ({
          key: text(d.id), icon: 'alert', tone: damageClosed(d) ? 'nu' : 'cr', title: `${text(d.assetName)} · ${text(d.tag)}`, text: [text(d.kind), text(d.person), text(d.on) && dayText(d.on), num(d.cost) ? money(num(d.cost)) : ''].filter(Boolean).join(' · '), pill: text(d.status) || 'Open', pillTone: damageClosed(d) ? 'nu' : 'at', run: d.assetId ? () => openAsset(text(d.assetId)) : undefined,
        }))} />
      </Card>
      <Card icon="flag" title="Exit clearance" sub="Everything in the name of a person who is leaving must come back first" span="s6">
        {leaving.length ? <List empty="" max={8} items={leaving.flatMap(g => g.assets.map((a): ListItem => ({ key: `${g.key}:${text(a.id)}`, icon: 'flag', tone: 'at', title: `${g.label} · ${text(a.name)}`, text: `${tagOf(a)} · ${g.leaving}`, pill: num(a.purchaseCost) ? money(num(a.purchaseCost)) : 'Not yet', pillTone: 'at', run: () => openAsset(a) })))} />
          : <p className="zz-note">Nobody who is leaving holds gear.</p>}
        {leaving.length && page.staff ? <Actions><Btn label="Take back or hand over" primary run={onCustody} /></Actions> : null}
      </Card>
    </Grid>
  </>;
}
