'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { alarmLevel, CHARGED, day, DISTRESS, dubaiDate, gpsOf, isLeader, LATE_DUTY, LATE_HEAD, LATE_RESCUE, lateBy, listOf, MESSAGES, nextDue, num, teamStage, text, type Rec } from '@/lib/exploration-rules';
import { callPhone, clockText, minutesText, openMap, PlaceMap } from '../destination/useDestination';
import { percent } from '../marketing/useMarketing';
import { plural, stampText, type Saved, type Values } from '../projects/shared';
import { HOME, useExploration } from './useExploration';

/* Exploration · Check-ins & Tracking (12-Exploration--checkins.html). Reloads itself every minute. */

const TONE: Record<string, Tone> = { 'On time': 'ok', 'Due soon': 'at', Overdue: 'cr', 'Need help': 'cr', SOS: 'cr', 'Back safe': 'nu' };
const STEPS = ['Manager told', 'Police search and rescue called (999)'];
const CHECK_IN: FormField[] = [
  { name: 'message', label: 'Message', kind: 'select', options: MESSAGES, required: true }, { name: 'position', label: 'Position (camp name or GPS)', required: true }, { name: 'people', label: 'People', kind: 'number', required: true },
  { name: 'time', label: 'Time (HH:MM), if not now' }, { name: 'date', label: 'Day, if not today', kind: 'date' },
];

export default function TrackingV2() {
  const page = useExploration(60);
  const { data, today, year, now, save, kit, person, memberOf, spot } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const stage = (t: Rec) => teamStage(t, now);
    const isOut = (t: Rec) => t.status === 'Out';
    const out = data.teams.filter(isOut);
    const label = (t: Rec) => `${text(t.name)} · ${text(t.missionId)}`;
    const due = (t: Rec) => !isOut(t) ? '—' : `${clockText(new Date(nextDue(t)).toISOString())}${lateBy(t, now) > 0 ? ` · ${minutesText(lateBy(t, now))} late` : ''}`;
    const device = (t: Rec) => text(data.kit.find(item => item.id === t.deviceId)?.name) || text(t.deviceId);
    const leader = (t: Rec) => listOf(t.memberIds).map(memberOf).find(isLeader) || memberOf(listOf(t.memberIds)[0]);
    const live = (t?: Rec): Saved => {
      if (!t) return { error: 'No team is in the field now.' };
      const at = gpsOf(t.lastPosition);
      return openMap(at ? { ...at } : spot(t.siteId));
    };
    const act = (action: string) => (t: Rec, v?: Values) => save('tracking', { ...v, action, id: t.id });
    const checkins = (t: Rec) => data.checkins.filter(c => c.teamId === t.id).sort((a, b) => text(b.at).localeCompare(text(a.at)));
    return {
      title: 'Check-ins & Tracking', purpose: 'Exploration · where every team is and when it must call next', crumb: 'Check-ins & Tracking', home: HOME, icon: 'pin', titleFirst: true, onRefresh: page.reload,
      note: 'A team that misses a check-in by 45 minutes turns red here and the duty officer is alerted. After 2 hours with no contact the escalation goes to Police search and rescue.',
      idOf: t => text(t.id), detailRef: t => text(t.missionId), detailTitle: t => text(t.name), statusOf: stage, statusTone: TONE, dateOf: t => dubaiDate(t.startedAt), searchText: t => [t.name, t.missionId, t.missionName, device(t), t.lastPosition].map(text).join(' '),
      listTitle: 'Teams', emptyText: 'No team has gone out yet. A team appears here when its mission starts.',
      columns: [
        { key: 'name', label: 'Team' }, { key: 'missionId', label: 'Mission', kind: 'ref' }, { key: 'device', label: 'Device', value: device }, { key: 'lastAt', label: 'Last check-in', value: t => dubaiDate(t.lastAt) === today ? clockText(t.lastAt) : stampText(t.lastAt) },
        { key: 'due', label: 'Next due', value: due }, { key: 'lastPosition', label: 'Last position', value: t => text(t.lastPosition) || 'At the start' }, { key: 'people', label: 'People', kind: 'num' }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: () => {
        const late = out.filter(t => alarmLevel(t, now) > 0);
        const soon = out.filter(t => stage(t) === 'Due soon');
        const devices = data.kit.filter(item => item.kind === 'Satellite device' && item.status !== 'Retired');
        const charged = devices.filter(item => num(item.battery) >= CHARGED).length;
        const calls = data.checkins.filter(c => dubaiDate(c.at).startsWith(year));
        const onTime = calls.filter(c => Date.parse(text(c.at)) - Date.parse(text(c.due)) < LATE_DUTY * 60000).length;
        const sos = calls.filter(c => c.message === 'SOS').length;
        return [
          { label: 'Teams in the field', value: String(out.length), note: out.length ? `${out.reduce((n, t) => n + num(t.people), 0)} people` : 'Nobody is out', tone: out.length ? 'in' : 'nu', icon: 'users' },
          { label: 'Overdue now', value: String(late.length), note: late[0] ? text(late[0].name) : 'All in contact', tone: late.length ? 'cr' : 'ok', icon: 'alert', tab: 'Overdue' },
          { label: 'Due in 30 min', value: String(soon.length), note: soon[0] ? `${text(soon[0].name)}, ${clockText(new Date(nextDue(soon[0])).toISOString())}` : 'None due', tone: soon.length ? 'at' : 'ok', icon: 'clock', tab: 'Due soon' },
          { label: 'Devices charged', value: devices.length ? `${charged} of ${devices.length}` : '—', note: devices.length ? `At ${CHARGED}% or more` : 'No device in the kit register', tone: !devices.length ? 'nu' : charged === devices.length ? 'ok' : 'at', icon: 'cpu' },
          { label: `Check-ins on time · ${year}`, value: percent(onTime, calls.length), note: calls.length ? `${onTime} of ${calls.length}` : 'No check-in yet', tone: !calls.length ? 'nu' : onTime / calls.length >= 0.95 ? 'ok' : 'at', icon: 'check' },
          { label: `SOS · ${year}`, value: String(sos), note: sos ? 'See Incidents' : 'None', tone: sos ? 'cr' : 'ok', icon: 'bell' },
        ];
      },
      tabs: [...['On time', 'Due soon', 'Overdue'].map(name => ({ label: name, match: (t: Rec) => stage(t) === name })), ...(out.some(t => DISTRESS.includes(stage(t))) ? [{ label: 'Need help', match: (t: Rec) => DISTRESS.includes(stage(t)) }] : []), { label: 'Back safe', match: t => stage(t) === 'Back safe' }],
      filters: [{ key: 'mission', label: 'Mission', value: t => text(t.missionId) }, { key: 'device', label: 'Device', value: device }],
      firstView: 'Map', viewOrder: ['Map', 'Table'],
      views: [{ label: 'Map', render: (rows, open) => <PlaceMap help="Add a GPX track on the Sites & Trails page." points={rows.map(t => ({ id: text(t.id), site: spot(t.siteId), label: text(t.name), note: `${stage(t)}${isOut(t) ? `, next ${due(t)}` : ''}`, tone: TONE[stage(t)], open: () => open(t) }))} /> }],
      flow: ['Due', 'Received', 'Overdue', 'Escalated', 'Found safe'], flowStage: t => !isOut(t) ? 'Found safe' : t.escalatedAt ? 'Escalated' : ['Overdue', ...DISTRESS].includes(stage(t)) ? 'Overdue' : stage(t) === 'Due soon' ? 'Due' : 'Received',
      extraButtons: [out.length > 1
        ? { label: 'Open live map', icon: 'map', form: { title: 'Open live map', submit: 'Open map', sections: [{ legend: 'Team', fields: [{ name: 'team', label: 'Team', kind: 'select', options: out.map(label), required: true }] }], hint: () => <p className="fnote">Opens Google Maps at the last position the team sent, or at the start of its route.</p>, onSubmit: v => live(out.find(t => label(t) === v.team)) } }
        : { label: 'Open live map', icon: 'map', ...(out.length ? {} : { disabledReason: 'No team is in the field now.' }), run: () => live(out[0]) }],
      createLabel: 'Log check-in', onCreate: () => undefined,
      form: { title: 'Log check-in', submit: 'Save check-in', sections: [{ legend: 'Check-in', fields: [{ name: 'team', label: 'Team', kind: 'select', options: out.map(label), required: true }, ...CHECK_IN] }],
        hint: v => { const t = out.find(row => label(row) === v.team); return <p className="fnote">{!out.length ? 'No team is in the field now.' : t ? `${num(t.people)} people left with this team. If one is missing it is saved as Need help.` : 'Need help and SOS alert the duty officer and the manager at once.'}</p>; },
        onValue: (name, v) => { const t = name === 'team' && out.find(row => label(row) === v.team); return t ? { people: text(t.people) } : {} as Values; },
        onSubmit: v => save('tracking', { ...v, action: 'check-in', id: out.find(t => label(t) === v.team)?.id }) },
      actions: [
        { label: 'Log check-in', tone: 'primary', show: isOut, ask: { title: 'Log check-in', submit: 'Save check-in', fields: CHECK_IN, initial: t => ({ people: text(t.people) }) }, run: act('check-in') },
        { label: 'Mark back safe', tone: 'primary', show: isOut, ask: { title: 'Mark back safe', submit: 'Back safe', note: 'Count everybody first.', initial: t => ({ people: text(t.people) }), fields: [{ name: 'people', label: 'People back', kind: 'number', required: true }, { name: 'time', label: 'Time (HH:MM), if not now' }, { name: 'date', label: 'Day, if not today', kind: 'date' }] }, run: act('back') },
        { label: 'Call team', show: isOut, run: t => { const who = leader(t); return callPhone(who?.phone, text(who?.name) || text(t.name)); } },
        { label: 'Escalate', tone: 'danger', show: isOut, ask: { title: 'Escalate', submit: 'Record it', note: 'The ERP alerts people here. It does not call 999: make that call by phone, then record it.', fields: [{ name: 'step', label: 'What was done?', kind: 'select', options: STEPS, required: true }, { name: 'note', label: 'Note', kind: 'textarea' }] }, run: act('escalate') },
      ],
      ...page.extras<Rec>(),
      more: t => [
        ['If overdue', `${LATE_DUTY} min: ${text(t.dutyName)} · ${LATE_HEAD} min: ${page.seatName('Exploration Manager')} · ${minutesText(LATE_RESCUE)}: Police search and rescue, 999`], ['Watched by', `${person(t.dutyOfficer)} (duty officer)`], ['Mission name', text(t.missionName)], ['People in the team', listOf(t.memberIds).map(id => text(memberOf(id)?.name)).filter(Boolean).join(', ')],
        ['Checks in every', plural(num(t.checkEvery), 'hour')], ['Left', stampText(t.startedAt)], ...(t.backAt ? [['Back', stampText(t.backAt)] as [string, string]] : []), ...(t.escalatedAt ? [['Escalated', `${text(t.escalation)} · ${stampText(t.escalatedAt)}`] as [string, string]] : []),
        ...checkins(t).slice(0, 8).map((c): [string, string] => [`Check-in ${dubaiDate(c.at) === today ? clockText(c.at) : stampText(c.at)}`, [text(c.message), text(c.position), `${num(c.people)} people`].filter(Boolean).join(' · ')]),
      ],
    };
  }, [page, data, today, year, now, save, person, memberOf, spot]);

  const rows = useMemo(() => [...data.teams].sort((a, b) => alarmLevel(b, now) - alarmLevel(a, now) || Number(b.status === 'Out') - Number(a.status === 'Out') || (a.status === 'Out' ? nextDue(a) - nextDue(b) : day(b.backAt).localeCompare(day(a.backAt)))), [data.teams, now]);
  return <ProtoV2 label="Check-ins and tracking"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
