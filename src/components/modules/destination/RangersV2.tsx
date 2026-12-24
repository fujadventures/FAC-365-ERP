'use client';

import { useMemo, useState } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { CHECK_IN_EVERY, checkpointsOf, MISSED_AFTER, num, OBSERVATIONS, patrolCover, rangerStage, repeatPlaces, ROUTES, scannedOf, shiftActive, shiftDays, shiftSpan, type Rec } from '@/lib/destination-rules';
import { Window } from '../events/useEvents';
import { percent, text } from '../marketing/useMarketing';
import { Bars, dayText, Facts, HeatView, iso, Panel, plural, Steps, sum, type Saved, type Values } from '../projects/shared';
import { callPhone, clockText, HOME, minutesText, PlaceMap, useDestination } from './useDestination';

/* Destinations · Rangers & Patrols (11-Destinations--rangers.html). One row per ranger, with today's shift. */

const TONE: Record<string, Tone> = { 'On patrol': 'ok', 'On duty': 'in', 'Missed check-in': 'cr', 'Off duty': 'nu', 'On leave': 'at' };
interface Row { id: string; person: Rec; shift?: Rec }

export default function RangersV2() {
  const page = useDestination();
  const { data, today, now, month, save, sites, siteOf, supervisor, isMe } = page;
  const [roster, setRoster] = useState(false);

  const rows = useMemo<Row[]>(() => data.rangers.map(person => {
    const list = data.shifts.filter(s => s.rangerId === person.id && s.status !== 'Cancelled').sort((a, b) => shiftSpan(a).from - shiftSpan(b).from);
    // The shift being worked, else the next one of today, else the one already finished today.
    const ofToday = list.filter(s => iso(s.scheduledDate) === today);
    return { id: text(person.id), person, shift: list.find(shiftActive) || ofToday.find(s => s.status === 'Planned' && shiftSpan(s).to > now) || ofToday[ofToday.length - 1] };
  }), [data.rangers, data.shifts, today, now]);

  const config = useMemo<PageConfig<Row>>(() => {
    const stage = (r: Row) => rangerStage(r.shift, r.person.onLeave === true, now);
    const working = (r: Row) => !!r.shift && shiftActive(r.shift);
    const wanted = (s?: Rec) => s ? checkpointsOf(siteOf(s.destId), s.route) : [];
    const left = (r: Row) => { const seen = r.shift ? scannedOf(r.shift, data.scans) : new Set<string>(); return wanted(r.shift).filter(p => !seen.has(p)); };
    const points = (r: Row) => !r.shift ? '—' : wanted(r.shift).length ? `${wanted(r.shift).length - left(r).length} / ${wanted(r.shift).length}` : 'None set';
    const lastScan = (r: Row) => [...data.scans].reverse().find(s => s.shiftId === r.shift?.id);
    const seen = (r: Row) => working(r) ? `${text(lastScan(r)?.point) || 'Checked in'} · ${minutesText(Math.max(0, (now - Date.parse(text(r.shift?.lastSeen))) / 60000))} ago` : '—';
    const hours = (s?: Rec) => s ? `${text(s.startTime)}–${text(s.endTime)}` : '—';
    const mine = (r: Row) => supervisor || isMe(r.person.name);
    const coming = (r: Row) => data.shifts.filter(s => s.rangerId === r.id && s.status === 'Planned' && shiftSpan(s).to > now).sort((a, b) => shiftSpan(a).from - shiftSpan(b).from);
    const act = (action: string, message: string) => (r: Row, v?: Values): Promise<Saved> => save('rangers', { action, id: r.shift?.id, ...v }, message);
    const names = data.rangers.map(p => text(p.name));
    const siteNames = data.sites.map(s => sites.label(s.id));
    const expiry = (r: Row) => iso(r.person.certificationExpiry);
    const noStaff = names.length ? undefined : 'No active employee is in the Rangers department yet.';
    return {
      title: 'Rangers & Patrols', purpose: 'Destinations · who is on duty, where, and that everyone is safe', crumb: 'Rangers & Patrols', home: HOME, icon: 'users', titleFirst: true, onRefresh: page.reload,
      idOf: r => r.id, detailRef: r => text(r.shift?.assignmentNo) || 'Ranger', detailTitle: r => text(r.person.name), statusOf: stage, statusTone: TONE, dateOf: () => undefined,
      searchText: r => [r.person.name, r.shift?.destName, r.shift?.route].map(text).join(' '), listTitle: 'Rangers today', emptyText: 'No ranger yet. HR adds the people; choose the Rangers department on the employee.',
      columns: [
        { key: 'name', label: 'Ranger', kind: 'person', value: r => text(r.person.name) }, { key: 'site', label: 'Site', value: r => r.shift ? page.siteName(r.shift) : '—' }, { key: 'shift', label: 'Shift', value: r => hours(r.shift) },
        { key: 'in', label: 'Checked in', value: r => r.shift?.checkedInAt ? clockText(r.shift.checkedInAt) : '—' }, { key: 'points', label: 'Checkpoints', value: points }, { key: 'seen', label: 'Last seen', value: seen },
        { key: 'radio', label: 'Radio', value: r => text(r.shift?.radio || r.person.radio) || '—' }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const duty = list.filter(working);
        const daily = data.shifts.filter(s => iso(s.scheduledDate) === today && s.status !== 'Cancelled');
        const cover = patrolCover(daily, data.scans, data.sites);
        const missed = list.filter(r => stage(r) === 'Missed check-in');
        const week = patrolCover(data.shifts.filter(s => iso(s.scheduledDate) > shiftDays(today, -7) && iso(s.scheduledDate) <= today && s.status !== 'Cancelled'), data.scans, data.sites);
        const expired = list.filter(r => expiry(r) && expiry(r) < today);
        const unknown = list.filter(r => !expiry(r)).length;
        const extra = data.overtime.filter(o => text(o.date).startsWith(month) && !['Rejected', 'Returned'].includes(text(o.status)));
        return [
          { label: 'On duty now', value: String(duty.length), note: `${new Set(duty.map(r => r.shift?.destId)).size} of ${plural(data.sites.length, 'site')}`, tone: duty.length ? 'ok' : 'nu', icon: 'users' },
          { label: 'Checkpoints scanned', value: percent(cover.done, cover.due), note: cover.due ? `${cover.done} of ${cover.due} today` : 'No checkpoints due today', tone: cover.due ? 'in' : 'nu', icon: 'pin' },
          { label: 'Missed check-in', value: String(missed.length), note: missed[0] ? `${text(missed[0].person.name)}, ${page.siteName(missed[0].shift || {})}` : 'Everyone checked in', tone: missed.length ? 'cr' : 'ok', icon: 'alert', tab: 'Missed check-in' },
          { label: 'Patrol cover · 7 days', value: percent(week.done, week.due), note: 'Target 90%', tone: !week.due ? 'nu' : week.share >= 0.9 ? 'ok' : 'at', icon: 'shield' },
          { label: 'First aid expired', value: String(expired.length), note: expired.map(r => text(r.person.name)).join(', ') || (unknown ? `${unknown} without a date` : 'All in date'), tone: expired.length ? 'cr' : unknown ? 'at' : 'ok', icon: 'heart' },
          { label: 'Overtime this month', value: `${sum(extra, o => num(o.hours))} h`, note: plural(new Set(extra.map(o => o.rangerName)).size, 'ranger'), tone: extra.length ? 'at' : 'nu', icon: 'clock' },
        ];
      },
      tabs: Object.keys(TONE).map(label => ({ label, match: (r: Row) => stage(r) === label })),
      filters: [{ key: 'site', label: 'Site', value: r => r.shift ? page.siteName(r.shift) : 'No shift today' }, { key: 'shift', label: 'Shift', value: r => r.shift ? hours(r.shift) : 'No shift today' }],
      note: <><b>Working alone:</b> each ranger checks in every {CHECK_IN_EVERY} minutes, by a scan or with I am OK. After {MISSED_AFTER} minutes without a sign the supervisor and the nearest ranger get an alert in the ERP. The ERP notices it when somebody has a Destinations page open, so keep this page open during shifts.</>,
      panels: () => {
        const latest = [...data.scans].filter(s => text(s.at).slice(0, 10) >= shiftDays(today, -1) && iso(data.shifts.find(x => x.id === s.shiftId)?.scheduledDate) >= shiftDays(today, -1)).reverse().slice(0, 6);
        const from = shiftDays(today, -6);
        const cover = data.sites.map(s => ({ s, c: patrolCover(data.shifts.filter(x => x.destId === s.id && iso(x.scheduledDate) >= from && iso(x.scheduledDate) <= today && x.status !== 'Cancelled'), data.scans, data.sites) })).filter(x => x.c.due).sort((a, b) => b.c.share - a.c.share);
        const seenToday = data.observations.filter(o => Date.parse(text(o.at)) > now - 86400000).reverse().slice(0, 5);
        // Where incidents and observed problems repeat, a patrol is worth more.
        const trouble = repeatPlaces([...data.incidents.map(i => ({ destId: i.destId, location: i.location, dateTime: i.dateTime })), ...data.observations.filter(o => ['Hazard', 'Damage', 'Litter'].includes(text(o.type))).map(o => ({ destId: o.destId, location: o.place, dateTime: o.at }))], today).filter(p => p.count >= 3).slice(0, 4);
        return <>
          <Panel title="Today on patrol" sub="Latest checkpoint scans" icon="pin" empty={!latest.length && 'No checkpoint scanned yet.'}><Steps items={latest.map(s => ({ key: text(s.id), date: clockText(s.at), text: `${text(s.rangerName)} · ${text(s.point)}`, tone: 'ok' }))} /></Panel>
          <Panel title="Checkpoint cover by site · 7 days" sub="% of planned scans" icon="chart" empty={!cover.length && 'No patrol with checkpoints in the last 7 days.'}><Bars items={cover.slice(0, 7).map(({ s, c }) => ({ key: text(s.id), label: text(s.name), share: c.share, text: percent(c.done, c.due), tone: c.share >= 0.9 ? 'ok' : c.share >= 0.75 ? 'at' : 'cr' }))} /></Panel>
          <Panel title="Observations on patrol · 24 hours" sub="Logged by the rangers" icon="flag" empty={!seenToday.length && 'Nothing logged in the last 24 hours.'}><Facts items={seenToday.map(o => [text(o.note), `${page.siteName(o)}${text(o.place) ? `, ${text(o.place)}` : ''} · ${clockText(o.at)}`])} /></Panel>
          <Panel title="Patrol plan suggestion" sub="Send more patrols where problems happen" icon="target" empty={!trouble.length && 'No place with three or more problems in 30 days.'}><Facts items={trouble.map(p => [`${p.place}, ${sites.label(p.destId)}`, `+${p.count >= 5 ? '2 patrols' : '1 patrol'} · ${p.count} problems in 30 days`])} /></Panel>
        </>;
      },
      views: [{ label: 'Live map', render: (list, open) => <PlaceMap points={list.filter(r => r.shift && stage(r) !== 'Off duty').map(r => ({ id: r.id, site: siteOf(r.shift?.destId), label: text(r.person.name), note: stage(r), tone: TONE[stage(r)], open: () => open(r) }))} /> }],
      flow: ['Planned', 'Checked in', 'On patrol', 'Checked out'], flowStage: r => text(r.shift?.status),
      extraButtons: [
        { label: 'Roster', icon: 'cal', run: () => setRoster(true) },
        { label: 'Log observation', icon: 'flag', form: { title: 'Log observation', submit: 'Save observation', sections: [{ legend: 'Observation', fields: [{ name: 'site', label: 'Site', kind: 'select', options: siteNames, required: true }, { name: 'type', label: 'Type', kind: 'select', options: OBSERVATIONS, required: true }, { name: 'place', label: 'Place' }, { name: 'note', label: 'What did you see?', kind: 'textarea', required: true, wide: true }, { name: 'files', label: 'Photos', kind: 'file', wide: true }] }], onSubmit: v => save('rangers', { ...v, action: 'observation', destId: sites.id(v.site) }, 'Observation saved') } },
        { label: 'Send message to all', icon: 'send', ...(supervisor ? {} : { disabledReason: 'Only a supervisor can write to all rangers.' }), form: { title: 'Message to all rangers', submit: 'Send message', sections: [{ legend: 'Message', fields: [{ name: 'text', label: 'Message', kind: 'textarea', required: true, wide: true }] }], hint: () => <p className="fnote">It arrives under the bell in the ERP. For something urgent use the radio as well.</p>, onSubmit: v => save('rangers', { action: 'message', text: v.text }) } },
      ],
      ...(supervisor ? {
        createLabel: 'Plan shift', onCreate: () => undefined,
        form: {
          title: 'Plan shift', submit: 'Save shift', flowNote: 'Planned → Checked in → On patrol → Checked out',
          sections: [{ legend: 'Shift', fields: [{ name: 'ranger', label: 'Ranger', kind: 'select', options: names, required: true }, { name: 'site', label: 'Site', kind: 'select', options: siteNames, required: true }, { name: 'date', label: 'Date', kind: 'date', required: true }, { name: 'from', label: 'From (HH:MM)', required: true }, { name: 'to', label: 'To (HH:MM)', required: true }, { name: 'route', label: 'Patrol route', kind: 'select', options: ROUTES }, { name: 'radio', label: 'Radio' }] }],
          hint: v => {
            const person = data.rangers.find(p => p.name === v.ranger);
            const marks = v.site ? checkpointsOf(siteOf(sites.id(v.site)), v.route || ROUTES[0]).length : -1;
            const parts = [noStaff, person && iso(person.certificationExpiry) && iso(person.certificationExpiry) < (v.date || today) ? person.certificateFrom ? `The first aid certificate of ${v.ranger} ends before this shift. Renew it in Training first.` : `The first aid certificate of ${v.ranger} has expired.` : '', marks === 0 ? 'This route has no checkpoints yet. Add them with Edit on the Sites page.' : marks > 0 ? `${plural(marks, 'checkpoint')} on this route.` : ''].filter(Boolean);
            return parts.length ? <p className="fnote">{parts.join(' ')}</p> : null;
          },
          onValue: (name, v): Values => name === 'ranger' ? { radio: text(data.rangers.find(p => p.name === v.ranger)?.radio) } : {},
          onSubmit: v => save('rangers', { ...v, action: 'shift', rangerId: data.rangers.find(p => p.name === v.ranger)?.id, destId: sites.id(v.site) }, 'Shift saved'),
        },
      } : {}),
      edit: { title: 'Ranger card', submit: 'Save card', sections: [{ legend: 'Card', fields: [{ name: 'certificationExpiry', label: 'First aid certificate valid until (Training decides once it has the certificate)', kind: 'date' }, { name: 'radio', label: 'Radio' }, { name: 'phone', label: 'Phone' }] }], values: r => ({ certificationExpiry: expiry(r), radio: text(r.person.radio), phone: text(r.person.phone) }), onSave: (r, v) => save('rangers', { action: 'card', id: r.id, ...v }, 'Ranger card saved') },
      canEdit: () => supervisor,
      actions: [
        { label: 'Check in', tone: 'primary', show: r => mine(r) && r.shift?.status === 'Planned' && now >= shiftSpan(r.shift).from - 3600000 && now < shiftSpan(r.shift).to, run: act('checkin', 'Checked in') },
        { label: 'Scan checkpoint', tone: 'primary', show: r => mine(r) && working(r) && left(r).length > 0, ask: { title: 'Scan checkpoint', submit: 'Save scan', note: 'Choose the checkpoint, or scan its QR code with a scanner in the second field.', fields: r => [{ name: 'chosen', label: 'Checkpoint', kind: 'select', options: left(r) }, { name: 'code', label: 'Scanned code' }] }, run: (r, v) => save('rangers', { action: 'scan', id: r.shift?.id, point: v?.code || v?.chosen }, 'Checkpoint saved') },
        { label: 'I am OK', show: r => isMe(r.person.name) && working(r), run: act('ok', 'Thank you. Next check-in in 30 minutes') },
        { label: 'Check out', show: r => mine(r) && working(r), run: act('checkout', 'Checked out') },
        { label: 'Call ranger', show: r => !!text(r.person.phone), run: r => callPhone(r.person.phone, text(r.person.name)) },
        { label: 'Send nearest ranger', tone: 'danger', show: r => supervisor && stage(r) === 'Missed check-in', run: r => save('rangers', { action: 'send', id: r.shift?.id }) },
        { label: 'Mark safe', tone: 'primary', show: r => supervisor && stage(r) === 'Missed check-in', run: act('safe', 'Marked safe') },
        { label: 'Cancel a shift', tone: 'danger', show: r => supervisor && coming(r).length > 0, ask: { title: 'Cancel a shift', submit: 'Cancel shift', fields: r => [{ name: 'shift', label: 'Shift', kind: 'select', options: coming(r).map(s => `${text(s.assignmentNo || s.id)} · ${page.siteName(s)}, ${dayText(s.scheduledDate, false)} ${hours(s)}`), required: true }] }, run: (r, v) => save('rangers', { action: 'cancel', id: coming(r).find(s => (v?.shift || '').startsWith(`${text(s.assignmentNo || s.id)} · `))?.id }, 'Shift cancelled') },
      ],
      ...page.extras() as unknown as Partial<PageConfig<Row>>,
      documents: r => page.extras().documents({ id: r.id }),
      history: r => data.shifts.filter(s => s.rangerId === r.id).flatMap(s => page.extras().history(s)).concat(page.extras().history({ id: r.id })),
      more: r => [
        ['Patrol route', text(r.shift?.route) || '—'], ['Still to scan', left(r).join(', ') || (r.shift && wanted(r.shift).length ? 'All scanned' : '—')], ['Phone', text(r.person.phone) || '—'], ['First aid certificate', expiry(r) ? `${dayText(expiry(r))}${expiry(r) < today ? ' · expired' : ''}` : 'No date saved'],
        ['Next shifts', coming(r).slice(0, 4).map(s => `${dayText(s.scheduledDate, false)} ${hours(s)}, ${page.siteName(s)}`).join('; ') || 'None planned'],
      ],
    };
  }, [page, data, today, now, month, save, sites, siteOf, supervisor, isMe]);

  const days = Array.from({ length: 7 }, (_, i) => shiftDays(today, i));
  return (
    <ProtoV2 label="Rangers and patrols">
      <PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} />
      {roster ? (
        <Window title="Roster · next 7 days" wide onClose={() => setRoster(false)}>
          {data.rangers.length ? <HeatView columns={days.map(day => dayText(day, false))} rows={data.rangers.map(p => ({ id: text(p.id), label: text(p.name), cells: days.map(day => {
            const list = data.shifts.filter(s => s.rangerId === p.id && iso(s.scheduledDate) === day && s.status !== 'Cancelled');
            return { text: list.map(s => `${text(s.startTime)}–${text(s.endTime)}`).join(', ') || '—', tone: list.length ? 'in' as const : '' as const, title: list.map(s => `${page.siteName(s)}, ${text(s.route)}`).join('; ') || 'No shift' };
          }) }))} /> : <p>No active employee is in the Rangers department yet.</p>}
        </Window>
      ) : null}
    </ProtoV2>
  );
}
