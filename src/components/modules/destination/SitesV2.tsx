'use client';

import { useMemo, useState } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { booked, checkpointsOf, entryOpen, hoursOf, limitsOf, num, RATING_TOPICS, safeCapacity, shiftActive, shiftDays, SITE_TYPES, slotsOf, visitorsBetween, visitorsOn, WAITING, WARNING_ACTIONS, WARNING_TYPES, warningNow, warningOpen, type Rec } from '@/lib/destination-rules';
import type { FieldTeam } from '@/lib/site-map';
import { PanelButtons, useAsk } from '../events/useEvents';
import { percent, text } from '../marketing/useMarketing';
import { average, Bars, CardsView, dayText, iso, Panel, plural, sum, type Values } from '../projects/shared';
import { SiteMap } from './SiteMap';
import { HOME, openMap, useDestination } from './useDestination';

/* Destinations · Sites & Access (11-Destinations--sites.html). */

const TONE: Record<string, Tone> = { Open: 'ok', 'Limited access': 'at', Closed: 'cr' };
const NEAR = 0.85;
const tone = (share: number): Tone => share > 1 ? 'cr' : share >= NEAR ? 'at' : 'ok';
const WARN: FormField[] = [{ name: 'type', label: 'Type', kind: 'select', options: WARNING_TYPES, required: true }, { name: 'message', label: 'Message to visitors', kind: 'textarea', required: true }];

export default function SitesV2() {
  const page = useDestination(60);
  const { ask, node } = useAsk();
  const [slotSite, setSlotSite] = useState('');
  const [limitSite, setLimitSite] = useState('');
  const { data, today, save, sites, supervisor, head, stageOf } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const visitors = (s: Rec) => visitorsOn(data.counts, s.id, today);
    const share = (s: Rec) => { const room = safeCapacity(s).people; return room ? visitors(s).now / room : 0; };
    const live = (s: Rec) => data.warnings.filter(w => w.destId === s.id && warningNow(w, today));
    const coming = (s: Rec) => data.warnings.filter(w => w.destId === s.id && warningOpen(w) && !warningNow(w, today));
    const onSite = (s: Rec) => new Set(data.shifts.filter(x => x.destId === s.id && shiftActive(x)).map(x => x.rangerId)).size;
    const warningText = (s: Rec) => live(s).map(w => `${text(w.type)}${iso(w.reviewDate) ? ` until ${dayText(w.reviewDate, false)}` : ''}`).join(', ') || (share(s) >= NEAR ? 'Near capacity' : '—');
    const lastCheck = (s: Rec) => iso(s.lastInspection) ? `${dayText(s.lastInspection, false)}${s.lastScore === undefined ? '' : ` · ${num(s.lastScore)}%`}` : '—';
    const names = (list = data.sites) => list.map(s => sites.label(s.id));
    const reopening = (s: Rec) => data.reopens.some(r => r.destId === s.id && r.status === WAITING);
    const act = (action: string, message: string) => (s: Rec, v?: Values) => save('sites', { action, id: s.id, ...v }, message);
    const siteSections: { legend: string; fields: FormField[] }[] = [
      { legend: 'Site', fields: [{ name: 'name', label: 'Site name', required: true }, { name: 'type', label: 'Type', kind: 'select', options: SITE_TYPES, required: true }, { name: 'region', label: 'Area' }, { name: 'address', label: 'Address' }, { name: 'latitude', label: 'Latitude (for example 25.12)' }, { name: 'longitude', label: 'Longitude (for example 56.33)' }] },
      { legend: 'Visitors', fields: [{ name: 'openTime', label: 'Opening time (HH:MM)' }, { name: 'closeTime', label: 'Closing time (HH:MM)' }, { name: 'capacity', label: 'Safe capacity of the whole site', kind: 'number' }, { name: 'limits', label: 'Other limits, one per line (Car park: 80)', kind: 'textarea' }, { name: 'slotPlaces', label: 'Timed entry: places per entry time', kind: 'number' }, { name: 'slotMinutes', label: 'Timed entry: minutes per entry time', kind: 'number' }] },
      { legend: 'Patrol checkpoints', fields: [{ name: 'gatePoints', label: 'Gate and car park, one per line', kind: 'textarea' }, { name: 'trailPoints', label: 'Trail, one per line', kind: 'textarea' }] },
    ];
    const lines = (value: unknown) => Array.isArray(value) ? value.join('\n') : text(value);
    const bookable = data.sites.filter(s => slotsOf(s, data.settings).length);
    const slots = (v: Values) => {
      const s = data.sites.find(x => x.id === sites.id(v.site));
      return s ? slotsOf(s, data.settings).map(slot => `${slot} · ${Math.max(0, num(s.slotPlaces) - booked(data.entries, s.id, v.date || today, slot))} places left`) : [];
    };
    const bookings = data.entries.filter(e => entryOpen(e) && text(e.date) >= today).sort((a, b) => `${a.date}${a.slot}`.localeCompare(`${b.date}${b.slot}`));
    return {
      title: 'Sites & Access', purpose: 'Destinations · every site, who is there now, and whether it is safe to open', crumb: 'Sites & Access', home: HOME, icon: 'pin', titleFirst: true, onRefresh: page.reload,
      idOf: s => text(s.id), detailRef: s => text(s.destNo || s.id), detailTitle: s => text(s.name), statusOf: s => stageOf(s.id), statusTone: TONE,
      searchText: s => [s.name, s.type, s.region, s.address, warningText(s)].map(text).join(' '), listTitle: 'Sites', emptyText: supervisor ? 'No site yet. Start with Add site.' : 'No site yet. A supervisor adds them.',
      columns: [
        { key: 'name', label: 'Site' }, { key: 'type', label: 'Type' }, { key: 'now', label: 'Visitors now', value: s => { const room = safeCapacity(s).people; return room ? `${visitors(s).now} / ${room}` : String(visitors(s).now); } },
        { key: 'today', label: 'Today', kind: 'num', value: s => String(visitors(s).today) }, { key: 'rangers', label: 'Rangers on site', kind: 'num', value: s => String(onSite(s)) }, { key: 'warning', label: 'Warning', value: warningText },
        { key: 'inspection', label: 'Last inspection', value: lastCheck }, { key: 'status', label: 'Status', kind: 'status', value: s => stageOf(s.id) },
      ],
      kpis: list => {
        const now = sum(list, s => visitors(s).now);
        const room = sum(list, s => safeCapacity(s).people);
        const came = sum(list, s => visitors(s).today);
        const near = list.filter(s => share(s) >= NEAR);
        const closed = list.filter(s => stageOf(s.id) === 'Closed');
        const warned = data.warnings.filter(w => warningNow(w, today) && list.some(s => s.id === w.destId));
        const marks = data.ratings.filter(r => text(r.date) > shiftDays(today, -30) && list.some(s => s.id === r.destId)).map(r => num(r.rating));
        return [
          { label: 'Visitors on site now', value: now.toLocaleString('en-US'), note: room ? `${percent(now, room)} of safe capacity` : 'No safe capacity set', tone: room ? tone(now / room) : 'nu', icon: 'users' },
          { label: 'Visitors today', value: came.toLocaleString('en-US'), note: `Yesterday ${visitorsBetween(data.counts, shiftDays(today, -1), shiftDays(today, -1)).toLocaleString('en-US')}`, tone: 'in', icon: 'chart' },
          { label: 'Near capacity', value: String(near.length), note: near.map(s => text(s.name)).join(', ') || 'No site above 85%', tone: near.length ? 'at' : 'ok', icon: 'alert' },
          { label: 'Sites closed', value: String(closed.length), note: closed.map(s => text(s.name)).join(', ') || 'All sites open', tone: closed.length ? 'cr' : 'ok', icon: 'lock', tab: 'Closed' },
          { label: 'Active warnings', value: String(warned.length), note: [...new Set(warned.map(w => text(w.type)))].join(', ') || 'None', tone: warned.length ? 'at' : 'ok', icon: 'flag' },
          { label: 'Visitor rating', value: marks.length ? `${average(marks).toFixed(1)} / 5` : '—', note: marks.length ? `${plural(marks.length, 'opinion')} in 30 days` : 'No opinions in 30 days', tone: !marks.length ? 'nu' : average(marks) >= 4 ? 'ok' : 'at', icon: 'star' },
        ];
      },
      tabs: Object.keys(TONE).map(label => ({ label, match: (s: Rec) => stageOf(s.id) === label })),
      filters: [{ key: 'type', label: 'Type', value: s => text(s.type) }],
      notes: [
        { text: <><b>Visitor numbers</b> come from the gate counts that rangers enter. Entry bookings are kept apart, so a visitor is never counted twice.</> },
        { text: <><b>Rain in the mountains:</b> close wadi sites at an amber warning. The ERP has no live weather feed, so check the official warning and use Add warning or closure.</>, tone: 'at' },
      ],
      panels: () => {
        const from = shiftDays(today, -29);
        const month = data.sites.map(s => ({ s, n: visitorsBetween(data.counts, from, today, s.id) })).filter(x => x.n).sort((a, b) => b.n - a.n).slice(0, 7);
        const measured = data.sites.filter(s => safeCapacity(s).people).sort((a, b) => share(b) - share(a));
        const slotRow = bookable.find(s => s.id === slotSite) || bookable[0];
        const limited = data.sites.filter(s => (limitsOf(s.limits) || []).length);
        const limitRow = limited.find(s => s.id === limitSite) || [...limited].sort((a, b) => share(b) - share(a))[0];
        const all = limitRow ? [...(num(limitRow.visitorCapacity) ? [{ name: 'Whole site', people: num(limitRow.visitorCapacity) }] : []), ...(limitsOf(limitRow.limits) || [])].sort((a, b) => a.people - b.people) : [];
        const count = () => ask({ title: 'Gate count', submit: 'Save count', note: 'Enter only the people since the last count.', initial: { date: today, site: limitRow ? '' : names()[0] || '' }, fields: [{ name: 'site', label: 'Site', kind: 'select', options: names(), required: true }, { name: 'in', label: 'Came in', kind: 'number' }, { name: 'out', label: 'Left', kind: 'number' }, { name: 'date', label: 'Day', kind: 'date', required: true }], onSave: v => save('sites', { action: 'count', id: sites.id(v.site), in: v.in, out: v.out, date: v.date }) });
        const pick = (label: string, list: Rec[], value: unknown, set: (id: string) => void) => list.length > 1 ? <select aria-label={label} className="pv-pick" style={{ minHeight: 32, marginBottom: 10, maxWidth: '100%', fontSize: 12 }} value={text(value)} onChange={e => set(e.target.value)}>{list.map(s => <option key={text(s.id)} value={text(s.id)}>{text(s.name)}</option>)}</select> : null;
        return <>
          <Panel title="Live visitors against safe capacity" sub="Gate counts of today" icon="users" empty={!data.sites.length && 'No site yet.'}>
            {measured.length ? <Bars items={measured.slice(0, 6).map(s => ({ key: text(s.id), label: `${text(s.name)} · ${visitors(s).now} / ${safeCapacity(s).people}`, share: Math.min(1, share(s)), text: percent(visitors(s).now, safeCapacity(s).people), tone: tone(share(s)) }))} /> : <p className="fnote">Add the safe capacity of each site with Edit.</p>}
            <PanelButtons items={[{ label: 'Add gate count', run: count }]} />
          </Panel>
          <Panel title="Visitors by site · last 30 days" sub="People who came in" icon="chart" empty={!month.length && 'No gate counts in the last 30 days.'}><Bars items={month.map(({ s, n }) => ({ key: text(s.id), label: text(s.name), share: n / month[0].n, text: n.toLocaleString('en-US'), tone: 'in' }))} /></Panel>
          <Panel title={slotRow ? `Timed entry · ${text(slotRow.name)} today` : 'Timed entry'} sub="Booked against places per entry time" icon="ticket" empty={!slotRow && 'No site uses timed entry. Add places per entry time with Edit on a site.'}>
            {slotRow ? <>{pick('Site for timed entry', bookable, slotRow.id, setSlotSite)}<Bars items={slotsOf(slotRow, data.settings).map(slot => { const n = booked(data.entries, slotRow.id, today, slot); return { key: slot, label: `${slot} · ${n} / ${num(slotRow.slotPlaces)}`, share: n / num(slotRow.slotPlaces), text: percent(n, num(slotRow.slotPlaces)), tone: n >= num(slotRow.slotPlaces) ? 'at' as const : 'in' as const }; })} /></> : null}
          </Panel>
          <Panel title={limitRow ? `Every limit at ${text(limitRow.name)}` : 'Every limit of a site'} sub="The smallest one is the real limit" icon="shield" empty={!limitRow && 'No site has its limits listed. Add them with Edit, for example Car park: 80.'}>
            {limitRow ? <>{pick('Site for limits', limited, limitRow.id, setLimitSite)}<Bars items={all.map((l, i) => ({ key: l.name, label: `${l.name} · ${l.people}`, share: Math.min(1, visitors(limitRow).now / l.people), text: `${percent(visitors(limitRow).now, l.people)}${i ? '' : ' · real limit'}`, tone: tone(visitors(limitRow).now / l.people) }))} /></> : null}
          </Panel>
        </>;
      },
      views: [
        { label: 'Cards', render: (rows, open) => <CardsView rows={rows} open={open} face={s => ({ id: text(s.id), title: text(s.name), ref: text(s.type), status: stageOf(s.id), tone: TONE[stageOf(s.id)], progress: safeCapacity(s).people ? Math.min(100, Math.round(share(s) * 100)) : undefined, lines: [['Visitors now', String(visitors(s).now)], ['Rangers on site', String(onSite(s))], ['Warning', warningText(s)], ['Last inspection', lastCheck(s)]] })} /> },
        { label: 'Map', render: (rows, open) => <SiteMap updated={data.now} openSite={id => { const site = rows.find(s => s.id === id); if (site) open(site); }}
          input={{ today, now: page.now, sites: rows, shifts: data.shifts, incidents: data.incidents, warnings: data.warnings, counts: data.counts, teams: data.fieldTeams as unknown as FieldTeam[] }} /> },
      ],
      flow: ['Open', 'Limited access', 'Closed', 'Reopened'], flowStage: s => stageOf(s.id),
      extraButtons: [
        { label: 'Entry bookings', icon: 'ticket', ...(bookable.length ? {} : { disabledReason: 'No site uses timed entry. Add places per entry time to a site first.' }), form: {
          title: 'Entry bookings', submit: 'Book entry', sections: [{ legend: 'New booking', fields: [{ name: 'site', label: 'Site', kind: 'select', options: names(bookable), required: true }, { name: 'date', label: 'Date', kind: 'date', required: true }, { name: 'slot', label: 'Entry time', kind: 'select', optionsOf: slots, required: true }, { name: 'people', label: 'People', kind: 'number', required: true }, { name: 'name', label: 'Visitor name', required: true }, { name: 'phone', label: 'Phone' }] }],
          hint: () => <p className="fnote">{bookings.length ? `Coming: ${bookings.slice(0, 5).map(b => `${text(b.name)}, ${num(b.people)} people, ${page.siteName(b)} ${dayText(b.date, false)} ${text(b.slot)}`).join('; ')}${bookings.length > 5 ? ` and ${bookings.length - 5} more` : ''}.` : 'No booking yet.'}</p>,
          onSubmit: v => save('sites', { action: 'entry', id: sites.id(v.site), date: v.date, slot: v.slot.slice(0, 5), people: v.people, name: v.name, phone: v.phone }, 'Entry booked'),
        } },
        { label: 'Add site', icon: 'plus', ...(supervisor ? {} : { disabledReason: 'Only a supervisor can add a site.' }), form: { title: 'Add site', submit: 'Add site', sections: siteSections, onSubmit: v => save('sites', { action: 'create', ...v }, 'Site added') } },
      ],
      createLabel: 'Add warning or closure', onCreate: () => undefined,
      form: {
        title: 'Warning or closure', submit: 'Publish', flowNote: 'Open → Limited access → Closed → Reopened',
        sections: [{ legend: 'Warning', fields: [{ name: 'site', label: 'Site', kind: 'select', options: names(), required: true }, { name: 'type', label: 'Type', kind: 'select', options: WARNING_TYPES, required: true }, { name: 'action2', label: 'Action', kind: 'select', options: WARNING_ACTIONS, required: true }, { name: 'from', label: 'From', kind: 'date', required: true }, { name: 'until', label: 'Until', kind: 'date' }, { name: 'tell', label: 'Tell rangers on site', kind: 'select', options: ['Yes', 'No'], required: true }, { name: 'message', label: 'Message to visitors', kind: 'textarea', required: true, wide: true }] }],
        hint: v => v.action2 === 'Close site' ? <p className="fnote">A closed site stays closed after the last day, until somebody presses Reopen.</p> : v.type === 'Heat' ? <p className="fnote">Your heat limit is {data.settings.heatAbove} °C (Settings).</p> : null,
        onSubmit: v => save('warnings', { ...v, action: 'create', destId: sites.id(v.site) }),
      },
      edit: { title: 'Edit site', submit: 'Save changes', sections: siteSections, values: s => ({ name: text(s.name), type: text(s.type), region: text(s.region), address: text(s.address), latitude: text(s.latitude), longitude: text(s.longitude), openTime: text(s.openTime), closeTime: text(s.closeTime), capacity: num(s.visitorCapacity) ? text(s.visitorCapacity) : '', limits: (limitsOf(s.limits) || []).map(l => `${l.name}: ${l.people}`).join('\n'), slotPlaces: num(s.slotPlaces) ? text(s.slotPlaces) : '', slotMinutes: num(s.slotPlaces) ? text(s.slotMinutes) : '', gatePoints: lines(s.gatePoints), trailPoints: lines(s.trailPoints) }), onSave: (s, v) => save('sites', { action: 'update', id: s.id, ...v }, 'Site saved') },
      canEdit: () => supervisor, canDelete: s => !head ? false : data.shifts.some(x => x.destId === s.id) || data.works.some(x => x.destId === s.id) || data.counts.some(x => x.destId === s.id) || data.incidents.some(x => x.destId === s.id) ? 'This site already has records.' : true, onDelete: s => save('sites', { action: 'delete', id: s.id }, 'Site deleted'),
      actions: [
        { label: 'Gate count', tone: 'primary', show: () => true, ask: { title: 'Gate count', submit: 'Save count', note: 'Enter only the people since the last count.', initial: () => ({ date: today }), fields: [{ name: 'in', label: 'Came in', kind: 'number' }, { name: 'out', label: 'Left', kind: 'number' }, { name: 'date', label: 'Day', kind: 'date', required: true }] }, run: (s, v) => save('sites', { action: 'count', id: s.id, ...v }) },
        { label: 'Limit access', show: s => stageOf(s.id) === 'Open', ask: { title: 'Limit access', submit: 'Limit access', fields: WARN }, run: act('limit', 'Access limited') },
        { label: 'Close site', tone: 'danger', show: s => stageOf(s.id) !== 'Closed', ask: { title: 'Close site', submit: 'Close site', fields: WARN }, run: act('close', 'Site closed') },
        { label: 'Reopen', tone: 'primary', show: s => stageOf(s.id) !== 'Open' && !reopening(s), ask: { title: 'Reopen site', submit: head ? 'Reopen' : 'Ask to reopen', note: head ? undefined : `This goes to the ${page.seatName('Destinations manager')}.`, fields: [{ name: 'reason', label: 'Why is it safe to open?', kind: 'textarea', required: true }] }, run: (s, v) => save('sites', { action: 'reopen', id: s.id, ...v }) },
        { label: 'Add warning', show: () => true, ask: { title: 'Add warning', submit: 'Publish', initial: () => ({ from: today }), fields: [...WARN, { name: 'from', label: 'From', kind: 'date', required: true }, { name: 'until', label: 'Until', kind: 'date' }] }, run: (s, v) => save('warnings', { ...v, action: 'create', destId: s.id, action2: 'Warning only', tell: 'Yes' }) },
        { label: 'End a warning', show: s => [...live(s), ...coming(s)].some(w => w.accessRestriction !== 'Close site' || !warningNow(w, today)), ask: { title: 'End a warning', submit: 'End warning', fields: s => [{ name: 'warning', label: 'Warning', kind: 'select', options: [...live(s), ...coming(s)].filter(w => w.accessRestriction !== 'Close site' || !warningNow(w, today)).map(w => `${text(w.warningNo || w.id)} · ${text(w.type)}`), required: true }, { name: 'reason', label: 'Note', kind: 'textarea' }] }, run: (_, v) => save('warnings', { action: 'end', id: data.warnings.find(w => text(w.warningNo || w.id) === (v?.warning || '').split(' · ')[0])?.id, reason: v?.reason }, 'Warning ended') },
        { label: 'Add visitor opinion', show: () => true, ask: { title: 'Visitor opinion', submit: 'Save', initial: () => ({ date: today }), fields: [{ name: 'rating', label: 'Mark (5 is best)', kind: 'select', options: ['5', '4', '3', '2', '1'], required: true }, { name: 'topic', label: 'About', kind: 'select', options: RATING_TOPICS, required: true }, { name: 'comment', label: 'Comment', kind: 'textarea' }, { name: 'date', label: 'Day', kind: 'date', required: true }] }, run: act('rating', 'Opinion saved') },
        { label: 'Cancel a booking', show: s => bookings.some(b => b.destId === s.id), ask: { title: 'Cancel a booking', submit: 'Cancel booking', fields: s => [{ name: 'entry', label: 'Booking', kind: 'select', options: bookings.filter(b => b.destId === s.id).map((b, i) => `${i + 1}. ${text(b.name)}, ${num(b.people)} people, ${dayText(b.date, false)} ${text(b.slot)}`), required: true }] }, run: (s, v) => save('sites', { action: 'entry-cancel', id: bookings.filter(b => b.destId === s.id)[parseInt(v?.entry || '', 10) - 1]?.id }, 'Booking cancelled') },
        { label: 'Open map', show: s => !!num(s.latitude), run: s => openMap(s) },
      ],
      ...page.extras(),
      more: s => {
        const hours = hoursOf(s, data.settings);
        return [
          ['Open', `${hours.open} to ${hours.close}`], ['Area', [s.region, s.address].map(text).filter(Boolean).join(' · ') || '—'], ['Safe capacity', safeCapacity(s).people ? `${safeCapacity(s).people} (${safeCapacity(s).name})` : 'Not set'], ['Checkpoints', checkpointsOf(s).join(', ') || 'None'],
          ...[...live(s), ...coming(s)].map((w): [string, string] => [`${text(w.accessRestriction)}${warningNow(w, today) ? '' : ' (planned)'}`, `${text(w.type)}: ${text(w.riskDescription)} · from ${dayText(w.dateIdentified)}${iso(w.reviewDate) ? ` to ${dayText(w.reviewDate)}` : ''}`]),
          ...(reopening(s) ? [['Reopening', `Waits for the ${page.seatName('Destinations manager')}`] as [string, string]] : []),
        ];
      },
    };
  }, [page, data, today, save, sites, supervisor, head, stageOf, ask, slotSite, limitSite]);

  return <ProtoV2 label="Sites and access"><PageV2 config={config} rows={data.sites} loading={page.loading} error={page.error || undefined} />{node}</ProtoV2>;
}
