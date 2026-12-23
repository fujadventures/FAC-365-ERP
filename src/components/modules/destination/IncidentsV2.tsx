'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { ALERT_RULES, ALERT_TO, EMERGENCY, INCIDENT_TYPES, incidentOpen, repeatPlaces, responseMinutes, SEVERITIES, shiftActive, shiftDays, type Rec } from '@/lib/destination-rules';
import { text } from '../marketing/useMarketing';
import { average, Bars, dayText, daysBetween, Facts, iso, Panel, plural, stampText, type Values } from '../projects/shared';
import { FINE_FIELDS } from './FinesV2';
import { callPhone, clockText, HOME, minutesText, PlaceMap, useDestination } from './useDestination';

/* Destinations · Incidents (11-Destinations--incidents.html). */

const TONE: Record<string, Tone> = { Reported: 'cr', Responding: 'at', Investigating: 'in', Closed: 'ok' };
const FIELDS: FormField[] = [
  { name: 'type', label: 'Type', kind: 'select', options: INCIDENT_TYPES, required: true }, { name: 'severity', label: 'Severity', kind: 'select', options: SEVERITIES, required: true }, { name: 'location', label: 'Location on the site' },
  { name: 'description', label: 'What happened', kind: 'textarea', required: true, wide: true }, { name: 'people', label: 'People involved', kind: 'textarea', wide: true }, { name: 'files', label: 'Photos', kind: 'file', wide: true },
];

export default function IncidentsV2() {
  const page = useDestination();
  const { data, today, now, month, save, sites, siteOf, supervisor, head, person } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const status = (i: Rec) => text(i.status);
    const title = (i: Rec) => text(i.description).split('\n')[0].slice(0, 90) || text(i.type);
    const speed = (i: Rec) => { const n = responseMinutes(i); return n !== null ? minutesText(n) : incidentOpen(i) ? `Waiting ${minutesText(Math.max(0, (now - Date.parse(text(i.dateTime))) / 60000))}` : '—'; };
    const act = (action: string, message?: string) => (i: Rec, v?: Values) => save('incidents', { action, id: i.id, ...v }, message);
    const rule = (name: string) => text(data.alertRules[0]?.[name]) || (name === 'Any incident' ? ALERT_TO[0] : ALERT_TO[1]);
    // Rangers on duty first, the ones at this site before the others.
    const helpers = (i: Rec) => {
      const duty = data.shifts.filter(shiftActive).sort((a, b) => Number(b.destId === i.destId) - Number(a.destId === i.destId)).map(s => text(s.rangerName));
      return [...new Set([...duty, ...data.rangers.map(r => text(r.name)), ...page.team])].filter(Boolean);
    };
    const may = (i: Rec) => incidentOpen(i);
    return {
      title: 'Incidents', purpose: 'Destinations · what went wrong, who answered, and what stops it happening again', crumb: 'Incidents', home: HOME, icon: 'alert', titleFirst: true, onRefresh: page.reload,
      idOf: i => text(i.id), detailRef: i => text(i.incidentNo || i.id), detailTitle: title, statusOf: status, statusTone: TONE, dateOf: i => iso(i.dateTime),
      searchText: i => [i.description, i.incidentNo, i.type, i.destName, i.location, i.reportedBy].map(text).join(' '), listTitle: 'Incidents', emptyText: 'No incident recorded.',
      columns: [
        { key: 'title', label: 'Incident', value: title }, { key: 'incidentNo', label: 'Reference', kind: 'ref' }, { key: 'site', label: 'Site', value: page.siteName }, { key: 'type', label: 'Type' }, { key: 'severity', label: 'Severity', kind: 'status', tone: i => i.severity === 'High' ? 'cr' : i.severity === 'Medium' ? 'at' : 'nu' },
        { key: 'reportedBy', label: 'Reported by', kind: 'person', value: i => person(i.reportedBy) }, { key: 'response', label: 'Response', value: speed }, { key: 'status', label: 'Status', kind: 'status', value: status },
      ],
      kpis: list => {
        const open = list.filter(incidentOpen);
        const high = open.filter(i => i.severity === 'High').length;
        const recent = list.filter(i => iso(i.dateTime) > shiftDays(today, -30));
        const times = recent.map(responseMinutes).filter((n): n is number => n !== null);
        const monthly = list.filter(i => iso(i.dateTime).startsWith(month));
        const before = shiftDays(month + '-01', -1).slice(0, 7);
        const last = list.filter(i => iso(i.dateTime).startsWith(before)).length;
        const medical = monthly.filter(i => i.type === 'Medical');
        const spot = repeatPlaces(list, today).find(p => p.count > 1);
        const closed = list.filter(i => i.closedAt && iso(i.dateTime) > shiftDays(today, -90));
        const quick = closed.filter(i => daysBetween(iso(i.dateTime), iso(i.closedAt)) <= 7).length;
        return [
          { label: 'Open now', value: String(open.length), note: high ? `${high} high severity` : open.length ? 'None high' : 'Nothing open', tone: high ? 'cr' : open.length ? 'at' : 'ok', icon: 'alert' },
          { label: 'Average response', value: times.length ? minutesText(average(times)) : '—', note: 'Until help is sent · target 10 min', tone: !times.length ? 'nu' : average(times) <= 10 ? 'ok' : 'at', icon: 'clock' },
          { label: 'This month', value: String(monthly.length), note: `Last month ${last}`, tone: monthly.length > last ? 'at' : 'ok', icon: 'cal' },
          { label: 'Medical', value: String(medical.length), note: `${medical.filter(i => i.ambulanceAt).length} with an ambulance`, tone: medical.length ? 'at' : 'ok', icon: 'heart' },
          { label: 'Hot spot', value: spot ? String(spot.count) : '—', note: spot ? `${spot.place}, ${sites.label(spot.destId)}` : 'No place repeats', tone: spot && spot.count >= 3 ? 'cr' : 'nu', icon: 'pin' },
          { label: 'Closed in 7 days', value: closed.length ? `${Math.round(quick / closed.length * 100)}%` : '—', note: closed.length ? `${quick} of ${closed.length} in 90 days` : 'None closed in 90 days', tone: !closed.length ? 'nu' : quick / closed.length >= 0.8 ? 'ok' : 'at', icon: 'check', tab: 'Closed' },
        ];
      },
      tabs: Object.keys(TONE).map(label => ({ label, match: (i: Rec) => status(i) === label })),
      filters: [{ key: 'site', label: 'Site', value: page.siteName }, { key: 'type', label: 'Type', value: i => text(i.type) }, { key: 'severity', label: 'Severity', value: i => text(i.severity) }],
      panelColumns: 3,
      panels: () => {
        const monthly = data.incidents.filter(i => iso(i.dateTime).startsWith(month));
        const types = INCIDENT_TYPES.map(type => ({ type, n: monthly.filter(i => i.type === type).length })).filter(x => x.n).sort((a, b) => b.n - a.n);
        const places = repeatPlaces(data.incidents, today).filter(p => p.count >= 3).slice(0, 5);
        return <>
          <Panel title="Incidents by type · this month" sub="Number" icon="chart" empty={!types.length && 'No incident this month.'}><Bars items={types.map(({ type, n }) => ({ label: type, share: n / types[0].n, text: String(n), tone: 'in' }))} /></Panel>
          <Panel title="Repeat places" sub="Same spot 3 or more times in 30 days" icon="pin" empty={!places.length && 'No place repeats.'}><Facts items={places.map(p => [`${sites.label(p.destId)} · ${p.place}`, plural(p.count, 'incident')])} /></Panel>
          <Panel title="Alert rules" sub="Who is told in the ERP" icon="bell"><Facts items={ALERT_RULES.map(name => [name, `${rule(name)}${name === 'Fire' ? ` · call Civil Defence ${EMERGENCY.fire}` : ''}`])} /></Panel>
        </>;
      },
      views: [{ label: 'Map', render: (rows, open) => <PlaceMap points={rows.map(i => ({ id: text(i.id), site: siteOf(i.destId), label: text(i.type), note: `${status(i)}${text(i.location) ? `, ${text(i.location)}` : ''}`, tone: TONE[status(i)] || 'nu', open: () => open(i) }))} /> }],
      flow: ['Reported', 'Responding', 'Investigating', 'Closed'], flowStage: status,
      extraButtons: [{ label: 'Alert rules', icon: 'bell', ...(head ? {} : { disabledReason: 'Only the head of Destinations can change the alert rules.' }), preset: Object.fromEntries(ALERT_RULES.map(name => [name, rule(name)])), form: {
        title: 'Alert rules', submit: 'Save rules', sections: [{ legend: 'Who is told', fields: ALERT_RULES.map((name): FormField => ({ name, label: name, kind: 'select', options: ALERT_TO, required: true })) }],
        hint: () => <p className="fnote">Alerts arrive under the bell in the ERP. No SMS or WhatsApp service is connected.</p>, onSubmit: v => save('incidents', { action: 'rules', ...v }, 'Alert rules saved'),
      } }],
      createLabel: 'Report incident', onCreate: () => undefined,
      form: {
        title: 'Report incident', submit: 'Report and alert', flowNote: 'Reported → Responding → Investigating → Closed',
        sections: [{ legend: 'Incident', fields: [{ name: 'site', label: 'Site', kind: 'select', options: data.sites.map(s => sites.label(s.id)), required: true }, ...FIELDS, { name: 'date', label: 'Date, if not now', kind: 'date' }, { name: 'time', label: 'Time (HH:MM), if not now' }] }],
        hint: v => <p className="fnote">{v.type === 'Fire' ? `Call Civil Defence ${EMERGENCY.fire} first.` : v.type === 'Medical' ? `If someone is in danger call the ambulance ${EMERGENCY.ambulance} first.` : v.type === 'Missing person' ? `Call the police ${EMERGENCY.police} if the person is not found quickly.` : `Emergency numbers: police ${EMERGENCY.police}, ambulance ${EMERGENCY.ambulance}, Civil Defence ${EMERGENCY.fire}.`}</p>,
        onSubmit: v => save('incidents', { ...v, action: 'create', destId: sites.id(v.site) }),
      },
      edit: { title: 'Edit incident', submit: 'Save changes', sections: [{ legend: 'Incident', fields: FIELDS }], values: i => ({ type: text(i.type), severity: text(i.severity), location: text(i.location), description: text(i.description), people: text(i.people), files: '' }), onSave: (i, v) => save('incidents', { action: 'update', id: i.id, ...v }, 'Incident saved') },
      canEdit: i => incidentOpen(i) && page.mayChange(i),
      actions: [
        { label: 'Send ranger', tone: 'primary', show: i => may(i) && status(i) !== 'Investigating', ask: { title: 'Send ranger', submit: 'Send', note: 'Rangers on duty are at the top of the list.', fields: i => [{ name: 'ranger', label: 'Who goes?', kind: 'select', options: helpers(i), required: true }] }, run: act('respond') },
        { label: 'Call ambulance', tone: 'danger', show: i => may(i) && !i.ambulanceAt, run: async i => { const saved = await save('incidents', { action: 'ambulance', id: i.id }, 'Saved'); return saved.error ? saved : callPhone(EMERGENCY.ambulance, 'the ambulance'); } },
        { label: 'Start investigation', show: i => may(i) && status(i) !== 'Investigating', run: act('investigate', 'Investigation started') },
        { label: 'Issue fine', show: () => true, ask: { title: 'Issue fine', submit: 'Issue fine', fields: FINE_FIELDS }, run: (i, v) => save('fines', { ...v, action: 'create', destId: i.destId, incidentId: i.id }, 'Fine issued') },
        { label: 'Close', tone: 'primary', show: i => supervisor && may(i), ask: { title: 'Close incident', submit: 'Close incident', fields: [{ name: 'cause', label: 'Cause', kind: 'textarea', required: true }, { name: 'prevention', label: 'What stops it happening again?', kind: 'textarea', required: true }] }, run: act('close', 'Incident closed') },
      ],
      ...page.extras(),
      more: i => [
        ['When', stampText(i.dateTime)], ['Location', text(i.location) || '—'], ['What happened', text(i.description)], ['People involved', text(i.people) || '—'], ...(i.responder ? [['Sent', `${text(i.responder)} · ${clockText(i.respondedAt)}`] as [string, string]] : []),
        ...(i.ambulanceAt ? [['Ambulance called', `${stampText(i.ambulanceAt)} · ${person(i.ambulanceBy)}`] as [string, string]] : []), ...(i.closedAt ? [['Cause', text(i.investigationFindings)], ['Prevention', text(i.preventiveActions)], ['Closed', `${dayText(i.closedAt)} · ${person(i.closedBy)}`]] as [string, string][] : []),
        ...(data.fines.filter(f => f.incidentId === i.id).map((f): [string, string] => ['Fine', `${text(f.fineNo)} · ${text(f.status)}`])),
      ],
    };
  }, [page, data, today, now, month, save, sites, siteOf, supervisor, head, person]);

  const rows = useMemo(() => [...data.incidents].sort((a, b) => Number(incidentOpen(b)) - Number(incidentOpen(a)) || text(b.dateTime).localeCompare(text(a.dateTime))), [data.incidents]);
  return <ProtoV2 label="Incidents"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
