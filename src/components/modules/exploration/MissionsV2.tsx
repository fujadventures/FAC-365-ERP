'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, FormSection, PageConfig, Tone } from '@/components/proto-v2/types';
import {
  canLead, day, debriefDue, dubaiDate, FINANCE, gap, isLeader, leadersNeeded, LINES, linesOf, listOf, MISSION_FLOW, nextDue, notCleared, num, OBJECTIVES, peopleOf, RISK, RISKS, shiftDays, text, type Rec,
} from '@/lib/exploration-rules';
import { clockText, PlaceMap } from '../destination/useDestination';
import { REASON } from '../marketing/useMarketing';
import { dayText, goto, money, MonthView, Panel, plural, Steps, type Values } from '../projects/shared';
import { HOME, useExploration } from './useExploration';

/* Exploration · Missions (12-Exploration--missions.html): the plan, its safety, the approval, the go of the morning and the debrief. */

export const MISSION_TONE: Record<string, Tone> = { Planning: 'nu', 'In approval': 'at', Approved: 'in', 'In the field': 'ok', Debrief: 'at', Completed: 'ok', Cancelled: 'cr' };
export const datesText = (from: unknown, to: unknown) => !day(from) ? 'No dates yet' : day(from) === day(to) || !day(to) ? dayText(from, false) : `${dayText(from, false)} – ${dayText(to, false)}`;
const DECISIONS = ['Go', 'No-go: delay', 'No-go: cancel'];

export default function MissionsV2() {
  const page = useExploration();
  const { data, today, year, save, sites, members, kit, missions, siteOf, memberOf, head, staff, person, decides } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const status = (m: Rec) => text(m.status) || 'Planning';
    const goText = (m: Rec) => { const go = m.go as Rec | undefined; return go?.decision ? `${text(go.decision)} · ${dayText(go.date, false)}` : status(m) === 'Approved' ? 'On the day' : '—'; };
    const devices = data.kit.filter(item => item.kind === 'Satellite device' && item.status !== 'Retired');
    const others = data.kit.filter(item => item.status !== 'Retired');
    const team = data.members.filter(member => member.active !== false);
    const memberNames = team.map(member => members.label(member.id));
    const officers = data.officers.map(user => text(user.name));
    const sections: FormSection[] = [
      { legend: 'Mission', fields: [
        { name: 'title', label: 'Name', required: true }, { name: 'type', label: 'Objective', kind: 'select', options: OBJECTIVES, required: true }, { name: 'route', label: 'Route', kind: 'select', options: data.sites.filter(s => s.status !== 'Closed').map(s => sites.label(s.id)), required: true },
        { name: 'leader', label: 'Leader', kind: 'select', options: memberNames, required: true }, { name: 'startDate', label: 'Start', kind: 'date', required: true }, { name: 'endDate', label: 'End', kind: 'date', required: true },
        { name: 'team', label: 'Team members', kind: 'select', multiple: true, optionsOf: v => memberNames.filter(name => name !== v.leader), required: true, wide: true },
      ] },
      { legend: 'Safety', fields: [
        { name: 'hazards', label: 'Hazards and controls (one on each line, as Loose rock: helmets on all day)', kind: 'textarea', required: true, wide: true }, { name: 'riskLevel', label: 'Risk level', kind: 'select', options: RISKS, required: true },
        { name: 'checkEvery', label: 'Check-in every (hours)', kind: 'number', required: true }, { name: 'emergencyPlan', label: 'Emergency plan', kind: 'textarea', required: true, wide: true },
        { name: 'device', label: 'Satellite device', kind: 'select', options: devices.map(item => kit.label(item.id)), required: true }, { name: 'weatherLimits', label: 'Weather limits (no-go if)', required: true },
      ] },
      { legend: 'Kit and cost', fields: [
        { name: 'kit', label: 'Kit to take', kind: 'select', multiple: true, optionsOf: v => others.map(item => kit.label(item.id)).filter(name => name !== v.device), wide: true }, { name: 'budget', label: 'Estimated cost (AED)', kind: 'money' }, { name: 'line', label: 'Budget line', kind: 'select', options: LINES },
        { name: 'files', label: 'Route file or permit', kind: 'file', gpx: true, wide: true },
      ] },
    ];
    const body = (v: Values) => ({ ...v, siteId: sites.id(v.route), leaderId: members.id(v.leader), memberIds: members.ids(v.team), deviceId: kit.id(v.device), kitIds: kit.ids(v.kit) });
    const valuesOf = (m: Rec): Values => ({
      title: text(m.title), type: OBJECTIVES.includes(text(m.type)) ? text(m.type) : '', route: sites.label(m.siteId), leader: members.label(m.leaderId), startDate: day(m.startDate), endDate: day(m.endDate), team: members.labels(m.memberIds), hazards: text(m.hazards), riskLevel: text(m.riskLevel),
      checkEvery: num(m.checkEvery) ? text(m.checkEvery) : '', emergencyPlan: text(m.emergencyPlan), device: kit.label(m.deviceId), weatherLimits: text(m.weatherLimits), kit: kit.labels(m.kitIds), budget: num(m.budget) ? text(m.budget) : '', line: text(m.line), files: '',
    });
    /** What would stop this plan, while it is being typed. The server checks everything again. */
    const hint = (v: Values) => {
      const ids = [...new Set([members.id(v.leader), ...members.ids(v.team).split(', ')].filter(Boolean))];
      const site = siteOf(sites.id(v.route));
      const leaders = ids.filter(id => isLeader(memberOf(id))).length;
      const lines = [
        ...ids.map(id => { const why = notCleared(memberOf(id), v.endDate || today); return why ? `${members.label(id)} ${why}.` : ''; }),
        site && v.leader && !canLead(memberOf(members.id(v.leader)), site.difficulty) ? `${v.leader} may not lead a route of grade ${text(site.difficulty)}.` : '',
        ids.length > 1 && leaders < leadersNeeded(ids.length) ? `${ids.length} people need ${plural(leadersNeeded(ids.length), 'leader')}; this team has ${leaders}.` : '',
      ].filter(Boolean);
      return <p className="fnote">{lines.length ? `Fix before approval: ${lines.slice(0, 4).join(' ')}` : `${site ? `${text(site.name)}: ${text(site.difficulty)}, ${num(site.distance)} km. ` : ''}A plan with a cost also goes to Finance.`}</p>;
    };
    const submit = (v: Values) => save('missions', { ...body(v), action: 'create' });
    const draft = (v: Values) => save('missions', { ...body(v), action: 'draft' });
    const act = (action: string, message?: string) => (m: Rec, v?: Values) => save('missions', { ...v, action, id: m.id }, message);
    const leads = (m: Rec) => head || page.isMe(m.teamLead);
    const signs = (m: Rec) => status(m) === 'In approval' && decides(text(m.waitingFor), m.createdBy, m.teamLead);
    const goToday = (m: Rec) => { const go = m.go as Rec | undefined; return go?.decision === 'Go' && go.date === today; };
    const flowNote = `${MISSION_FLOW.join(' → ')}`;
    const running = data.missions.filter(m => m.status === 'In the field');
    const out = data.teams.filter(t => t.status === 'Out');
    const scouts = (m: Rec) => listOf(m.memberIds).map(members.label).filter(Boolean);
    return {
      title: 'Missions', purpose: 'Exploration · every expedition from the plan to the debrief', crumb: 'Missions', home: HOME, icon: 'compass', titleFirst: true, onRefresh: page.reload,
      idOf: m => text(m.id), detailRef: m => text(m.id), detailTitle: m => text(m.title), statusOf: status, statusTone: MISSION_TONE, dateOf: m => day(m.startDate), searchText: m => [m.title, m.id, m.targetArea, m.teamLead, m.teamMembers, m.type].map(text).join(' '),
      listTitle: 'Missions', emptyText: 'No mission yet. Start with Plan expedition.',
      columns: [
        { key: 'title', label: 'Mission' }, { key: 'id', label: 'Code', kind: 'ref' }, { key: 'targetArea', label: 'Route', value: m => text(m.targetArea) || '—' }, { key: 'teamLead', label: 'Leader', kind: 'person', value: m => text(m.teamLead) || '—' }, { key: 'dates', label: 'Dates', value: m => datesText(m.startDate, m.endDate) },
        { key: 'people', label: 'Team', kind: 'num', value: m => String(peopleOf(m).length || '—') }, { key: 'riskLevel', label: 'Risk', kind: 'status', value: m => text(m.riskLevel) || '—', tone: m => m.riskLevel === 'High' ? 'cr' : m.riskLevel === 'Medium' ? 'at' : m.riskLevel ? 'ok' : 'nu' },
        { key: 'go', label: 'Go / no-go', value: goText }, { key: 'status', label: 'Status', kind: 'status', value: status },
      ],
      kpis: list => {
        const waiting = list.filter(m => status(m) === 'In approval');
        const soon = list.filter(m => ['Planning', 'In approval', 'Approved'].includes(status(m)) && day(m.startDate) >= today && day(m.startDate) <= shiftDays(today, 30));
        const debriefs = list.filter(m => status(m) === 'Debrief');
        const lateDebriefs = debriefs.filter(m => debriefDue(m) < today).length;
        const mine = list.filter(m => day(m.startDate).startsWith(year) && !['Planning', 'Cancelled'].includes(status(m)));
        const missed = data.incidents.filter(i => i.kind === 'Overdue team' && dubaiDate(i.at).startsWith(year)).length;
        const people = out.reduce((n, t) => n + num(t.people), 0);
        return [
          { label: 'In the field now', value: String(list.filter(m => status(m) === 'In the field').length), note: people ? plural(people, 'person').replace('persons', 'people') : 'Nobody is out', tone: people ? 'in' : 'nu', icon: 'compass', tab: 'In the field' },
          { label: 'Next 30 days', value: String(soon.length), note: soon.length ? `First ${dayText(soon.map(m => day(m.startDate)).sort()[0], false)}` : 'Nothing planned', tone: 'in', icon: 'cal' },
          { label: 'Waiting approval', value: String(waiting.length), note: waiting[0] ? `${page.seatName(waiting[0].waitingFor)} is next` : 'Nothing waiting', tone: waiting.length ? 'at' : 'ok', icon: 'clock', tab: 'In approval' },
          { label: 'Debriefs open', value: String(debriefs.length), note: lateDebriefs ? `${lateDebriefs} over 7 days` : 'Due within 7 days', tone: lateDebriefs ? 'cr' : debriefs.length ? 'at' : 'ok', icon: 'msg', tab: 'Debrief' },
          { label: `Missions · ${year}`, value: String(mine.length), note: `${mine.filter(m => status(m) === 'Completed').length} completed`, tone: 'ok', icon: 'flag' },
          { label: `Overdue check-ins · ${year}`, value: String(missed), note: missed ? 'Each one is in Incidents' : 'None missed', tone: missed ? 'cr' : 'ok', icon: 'alert' },
        ];
      },
      panelColumns: 1,
      panels: () => running.length ? <>{running.slice(0, 2).map(m => {
        const teams = data.teams.filter(t => t.missionId === m.id);
        const check = page.checkToday(m.siteId);
        const go = m.go as Rec | undefined;
        const events = [
          ...(check ? [{ at: text(check.at), text: `Weather check: ${text(check.weather)}, ${num(check.heat)} °C, flood risk ${text(check.flood)}`, tone: 'in' as Tone }] : []),
          ...(go?.date === today ? [{ at: text(go.at), text: `${text(go.decision)} by ${text(go.by)} · ${text(go.weather)}`, tone: 'ok' as Tone }] : []),
          ...teams.filter(t => dubaiDate(t.startedAt) === today).map(t => ({ at: text(t.startedAt), text: `${text(t.name)} left · ${num(t.people)} people`, tone: 'ok' as Tone })),
          ...data.checkins.filter(c => c.missionId === m.id && dubaiDate(c.at) === today).map(c => ({ at: text(c.at), text: `Check-in ${text(c.message)}${c.position ? ` at ${text(c.position)}` : ''} · ${num(c.people)} people`, tone: (['Need help', 'SOS'].includes(text(c.message)) ? 'cr' : 'ok') as Tone })),
          ...teams.filter(t => t.status === 'Out').map(t => ({ at: new Date(nextDue(t)).toISOString(), text: `Next check-in of ${text(t.name)} is due`, tone: (nextDue(t) < page.now ? 'cr' : 'at') as Tone })),
        ].sort((a, b) => a.at.localeCompare(b.at));
        return <Panel key={text(m.id)} title={`Today on ${text(m.targetArea)}`} sub={`${text(m.id)} · day ${gap(day(m.startDate), today) + 1} of ${gap(day(m.startDate), day(m.endDate)) + 1}`} icon="route" empty={!events.length && 'Nothing recorded today yet.'}><Steps items={events.map((e, i) => ({ key: `${m.id}-${i}`, date: clockText(e.at), text: e.text, tone: e.tone }))} /></Panel>;
      })}</> : <Panel title="Today in the field" sub="Weather, departure and check-ins" icon="route" empty="No team is in the field now." />,
      tabs: [...['Planning', 'In approval', 'Approved', 'In the field', 'Debrief'].map(label => ({ label, match: (m: Rec) => status(m) === label })), { label: 'High', match: (m: Rec) => m.riskLevel === 'High' }],
      filters: [{ key: 'route', label: 'Route', value: m => text(m.targetArea) }, { key: 'leader', label: 'Leader', value: m => text(m.teamLead) }, { key: 'risk', label: 'Risk', value: m => text(m.riskLevel) }],
      views: [
        { label: 'Calendar', render: (rows, open) => <MonthView items={rows.filter(m => day(m.startDate)).flatMap(m => {
          const days = Math.max(0, gap(day(m.startDate), day(m.endDate) || day(m.startDate)));
          const dates = days > 31 ? [day(m.startDate), day(m.endDate)] : Array.from({ length: days + 1 }, (_, i) => shiftDays(day(m.startDate), i));
          return dates.map(date => ({ id: `${m.id}:${date}`, date, title: text(m.title), tone: MISSION_TONE[status(m)] || 'nu', open: () => open(m) }));
        })} /> },
        { label: 'Map', render: (rows, open) => <PlaceMap help="Add a GPX track on the Sites & Trails page." points={rows.map(m => ({ id: text(m.id), site: page.spot(m.siteId), label: text(m.id), note: `${status(m)}, ${text(m.targetArea) || 'no route'}`, tone: MISSION_TONE[status(m)] || 'nu', open: () => open(m) }))} /> },
      ],
      flow: m => listOf(m.chain).includes(FINANCE) || num(m.budget) ? [...MISSION_FLOW.slice(0, 3), FINANCE, ...MISSION_FLOW.slice(3)] : MISSION_FLOW,
      flowStage: m => ({ 'In approval': text(m.waitingFor), Approved: MISSION_FLOW[3], Completed: 'Debrief', Cancelled: '' } as Record<string, string>)[status(m)] ?? status(m),
      ...(staff ? {
        extraButtons: [{ label: 'Copy a past plan', icon: 'layers', ...(data.missions.length ? {} : { disabledReason: 'There is no plan to copy yet.' }), form: {
          title: 'Copy a past plan', submit: 'Send for risk review', flowNote, hint, onSubmit: submit, onDraft: draft,
          sections: [{ legend: 'Plan to copy', fields: [{ name: 'copy', label: 'Mission', kind: 'select', options: data.missions.map(m => missions.label(m.id)), required: true, wide: true }] }, ...sections],
          onValue: (name, v) => { const old = name === 'copy' && data.missions.find(m => missions.label(m.id) === v.copy); return old ? { ...valuesOf(old), startDate: '', endDate: '' } : {}; },
        } }],
        createLabel: 'Plan expedition', onCreate: () => undefined,
        form: { title: 'Plan expedition', submit: 'Send for risk review', flowNote, sections, hint, onSubmit: submit, onDraft: draft },
        edit: { title: 'Edit plan', submit: 'Save plan', sections, values: valuesOf, onSave: (m, v) => save('missions', { ...body(v), action: 'update', id: m.id }, 'Plan saved. Send it for risk review when it is ready.') },
        canEdit: (m: Rec) => status(m) === 'Planning' && page.mayChange(m, m.teamLead),
        onDelete: (m: Rec) => save('missions', { action: 'delete', id: m.id }, 'Plan deleted'),
        canDelete: (m: Rec) => status(m) !== 'Planning' ? 'Only a plan that was not approved can be deleted. Cancel it instead.' : page.mayChange(m) || 'Only its owner or the manager can delete a plan.',
      } : {}),
      attachGpx: true,
      actions: [
        { label: 'Approve', tone: 'primary', show: signs, run: act('approve') },
        { label: 'Return', show: signs, ask: { title: 'Return for changes', submit: 'Return', fields: REASON }, run: act('return', 'Returned') },
        { label: 'Reject', tone: 'danger', show: signs, ask: { title: 'Reject the plan', submit: 'Reject', fields: REASON }, run: act('reject', 'Rejected') },
        { label: 'Send for risk review', tone: 'primary', show: m => staff && status(m) === 'Planning' && page.mayChange(m, m.teamLead), run: act('submit') },
        { label: 'Record go / no-go', tone: 'primary', show: m => status(m) === 'Approved' && leads(m) && !goToday(m), ask: { title: 'Go or no-go', submit: 'Save decision', note: 'Go is recorded on the day itself, after the check on the Route Conditions page.', fields: m => [
          { name: 'decision', label: 'Decision', kind: 'select', options: DECISIONS, required: true }, { name: 'weather', label: `Weather check (no-go if ${text(m.weatherLimits)})`, required: true }, { name: 'reason', label: 'Reason, for a no-go', kind: 'textarea' }, { name: 'newStart', label: 'New start date, for a delay', kind: 'date' },
        ], initial: m => { const check = page.checkToday(m.siteId); return check ? { weather: `${text(check.weather)}, ${num(check.heat)} °C, flood risk ${text(check.flood)}` } : {} as Values; } }, run: act('go') },
        { label: 'Start mission', tone: 'primary', show: m => status(m) === 'Approved' && leads(m) && goToday(m), ask: { title: 'Start mission', submit: 'Start mission', note: 'The duty officer stays at the base and is alerted when a check-in is missed.', fields: (m): FormField[] => [
          { name: 'officer', label: 'Duty officer', kind: 'select', options: officers, required: true }, { name: 'scouts', label: 'People of a second (scout) team, if there is one', kind: 'select', multiple: true, options: scouts(m) },
          { name: 'scoutDevice', label: 'Satellite device of the scout team', kind: 'select', options: listOf(m.kitIds).filter(id => devices.some(item => item.id === id)).map(kit.label) },
        ] }, run: (m, v = {}) => save('missions', { action: 'start', id: m.id, dutyOfficer: data.officers.find(user => user.name === v.officer)?.id, scoutIds: members.ids(v.scouts), scoutDevice: kit.id(v.scoutDevice) }) },
        { label: 'Close with debrief', tone: 'primary', show: m => status(m) === 'Debrief' && leads(m), ask: { title: 'Close with debrief', submit: 'Close mission', note: 'The field report must be reviewed and the kit returned first.', fields: m => [{ name: 'note', label: 'What was agreed in the debrief?', kind: 'textarea', required: true }, { name: 'actualCost', label: 'Final cost (AED)', kind: 'money', required: num(m.budget) > 0 }] }, run: act('close', 'Mission closed') },
        { label: 'Write field report', show: m => staff && ['In the field', 'Debrief'].includes(status(m)), run: () => goto('/exploration/reports') },
        { label: 'Open check-ins', show: m => staff && status(m) === 'In the field', run: () => goto('/exploration/tracking') },
        { label: 'Ask for another route', show: m => ['Approved', 'In the field'].includes(status(m)) && leads(m), ask: { title: 'Ask for another route', submit: 'Send', fields: m => [{ name: 'route', label: 'New route', kind: 'select', options: data.sites.filter(s => s.status !== 'Closed' && s.id !== m.siteId).map(s => sites.label(s.id)), required: true }, ...REASON] }, run: (m, v = {}) => save('missions', { action: 'reroute', id: m.id, siteId: sites.id(v.route), reason: v.reason }) },
        { label: 'Cancel mission', tone: 'danger', show: m => staff && ['In approval', 'Approved', 'Planning'].includes(status(m)) && page.mayChange(m, m.teamLead), ask: { title: 'Cancel mission', submit: 'Cancel mission', fields: REASON }, run: act('cancel', 'Mission cancelled') },
      ],
      ...page.extras<Rec>(),
      more: m => {
        const site = siteOf(m.siteId);
        const report = data.reports.find(r => r.missionId === m.id);
        const ask = data.reroutes.find(r => r.missionId === m.id && r.status === 'Waiting approval');
        const list: [string, unknown][] = [
          ['Objective', m.type], ['Team members', m.teamMembers], ['Top hazards', linesOf(m.hazards).join(' · ')], ['Emergency plan', m.emergencyPlan], ['Check-in plan', num(m.checkEvery) ? `Every ${plural(num(m.checkEvery), 'hour')} with ${kit.label(m.deviceId) || text(m.deviceId)}${m.dutyOfficer ? `, watched by ${person(m.dutyOfficer)}` : ''}` : ''],
          ['Weather limits', m.weatherLimits ? `No-go if ${text(m.weatherLimits)}` : ''], ['Kit', listOf(m.kitIds).map(id => kit.label(id) || id).join(', ')], ['Route grade', site ? `${text(site.difficulty)}, ${num(site.distance)} km` : ''],
          ['Estimated cost', num(m.budget) ? `${money(num(m.budget))} from ${text(m.line)}` : ''], ['Final cost', num(m.actualCost) ? money(num(m.actualCost)) : ''], ['Risk checked by', m.riskReviewedBy], ['Approved by', m.approvedBy], ['Waiting for', status(m) === 'In approval' ? page.seatName(m.waitingFor) : ''],
          ['Returned with', m.returnReason], ['Cancelled because', m.cancelReason], ['New route asked for', ask ? `${text(ask.siteName)}: ${text(ask.reason)}` : ''], ['Field report', report ? `${text(report.id)} · ${text(report.status)}` : status(m) === 'Debrief' ? `Due ${dayText(debriefDue(m))}` : ''], ['Debrief', m.debriefNote], ['Notes', m.notes],
        ];
        return list.filter(([, value]) => text(value)).map(([label, value]): [string, string] => [label, text(value)]);
      },
    };
  }, [page, data, today, year, save, sites, members, kit, missions, siteOf, memberOf, head, staff, person, decides]);

  const rows = useMemo(() => {
    const order = ['In the field', 'Debrief', 'In approval', 'Approved', 'Planning', 'Completed', 'Cancelled'];
    return [...data.missions].sort((a, b) => order.indexOf(text(a.status)) - order.indexOf(text(b.status)) || day(b.startDate).localeCompare(day(a.startDate)));
  }, [data.missions]);
  return <ProtoV2 label="Missions"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
