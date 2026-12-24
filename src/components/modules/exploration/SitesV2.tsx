'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { day, GRADES, num, RESURVEY, resurveyDue, SITE_TYPES, surveyStage, text, type Rec } from '@/lib/exploration-rules';
import { openMap, PlaceMap } from '../destination/useDestination';
import { REASON } from '../marketing/useMarketing';
import { CardsView, dayText, plural, sum, type Values } from '../projects/shared';
import { HOME, useExploration } from './useExploration';

/* Exploration · Sites & Trails (12-Exploration--sites.html). Length and position come from the GPX track. */

const TONE: Record<string, Tone> = { New: 'in', Surveyed: 'ok', 'Re-survey due': 'at', Closed: 'cr' };
const HANDED = 'Handed to Destinations';
const fields = (gpx: boolean): FormField[] => [
  { name: 'name', label: 'Name', required: true }, { name: 'type', label: 'Type', kind: 'select', options: SITE_TYPES, required: true }, { name: 'gpx', label: gpx ? 'GPX track' : 'New GPX track, if it changed', kind: 'file', gpx: 'only', required: gpx, wide: true }, { name: 'grade', label: 'Grade', kind: 'select', options: GRADES, required: true },
  { name: 'resurveyEvery', label: 'Re-survey every', kind: 'select', options: RESURVEY, required: true }, { name: 'hazards', label: 'Hazards', kind: 'textarea', required: true, wide: true }, { name: 'maxGroup', label: 'Largest group', kind: 'number' }, { name: 'description', label: 'Description', kind: 'textarea', wide: true },
];

export default function SitesV2() {
  const page = useExploration();
  const { data, today, year, save, sites, members, head, spot } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const stage = (s: Rec) => surveyStage(s, data.checks, today);
    const due = (s: Rec) => resurveyDue(s, data.checks);
    const dueText = (s: Rec) => stage(s) === 'Closed' ? '—' : due(s) ? `${dayText(due(s))}${due(s) < today ? ' · overdue' : ''}` : day(s.lastSurvey) ? 'After heavy rain' : '—';
    const act = (action: string, message?: string) => (s: Rec, v?: Values) => save('sites', { ...v, action, id: s.id }, message);
    const ready = data.sites.filter(s => stage(s) === 'Surveyed' && !s.destId);
    return {
      title: 'Sites & Trails', purpose: 'Exploration · every trail, cave, peak and wadi the team has walked', crumb: 'Sites & Trails', home: HOME, icon: 'route', titleFirst: true, onRefresh: page.reload,
      idOf: s => text(s.id), detailRef: s => text(s.id), detailTitle: s => text(s.name), statusOf: stage, statusTone: TONE, dateOf: s => day(s.lastSurvey) || day(s.submittedAt), searchText: s => [s.name, s.id, s.type, s.difficulty, s.hazards].map(text).join(' '),
      listTitle: 'Sites', emptyText: 'No site or trail yet. Start with Add site.',
      columns: [
        { key: 'name', label: 'Site or trail' }, { key: 'type', label: 'Type' }, { key: 'distance', label: 'Length', value: s => num(s.distance) ? num(s.distance) < 1 ? `${Math.round(num(s.distance) * 1000)} m` : `${num(s.distance)} km` : '—' }, { key: 'difficulty', label: 'Grade' },
        { key: 'lastSurvey', label: 'Last survey', kind: 'date', value: s => day(s.lastSurvey) ? dayText(s.lastSurvey) : 'Not yet' }, { key: 'due', label: 'Re-survey due', value: dueText }, { key: 'hazards', label: 'Hazards', clamp: true }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const late = list.filter(s => stage(s) === 'Re-survey due');
        const given = list.filter(s => s.destId).length;
        const closed = list.filter(s => stage(s) === 'Closed').length;
        const walked = data.surveys.filter(s => day(s.date).startsWith(year));
        const fresh = list.filter(s => day(s.submittedAt).startsWith(year)).length;
        return [
          { label: 'Sites and trails', value: String(list.length), note: `${Math.round(sum(list, s => num(s.distance)) * 10) / 10} km in all`, tone: 'in', icon: 'route' },
          { label: 'Re-survey due', value: String(late.length), note: late[0] ? text(late[0].name) : 'All surveys are current', tone: late.length ? 'at' : 'ok', icon: 'refresh', tab: 'Re-survey due' },
          { label: 'Handed to Destinations', value: String(given), note: list.length ? `of ${list.length}` : 'None yet', tone: given ? 'ok' : 'nu', icon: 'share' },
          { label: 'Closed', value: String(closed), note: closed ? 'No mission may go there' : 'None closed', tone: closed ? 'cr' : 'ok', icon: 'lock', tab: 'Closed' },
          { label: `Km mapped · ${year}`, value: String(Math.round(sum(walked, s => num(s.km)) * 10) / 10), note: plural(walked.length, 'survey'), tone: 'ok', icon: 'map' },
          { label: 'New this year', value: String(fresh), note: fresh ? 'Added to the register' : 'None yet', tone: 'in', icon: 'plus' },
        ];
      },
      tabs: ['Surveyed', 'Re-survey due', 'New', 'Closed'].map(label => ({ label, match: (s: Rec) => stage(s) === label })), filters: [{ key: 'type', label: 'Type', value: s => text(s.type) }, { key: 'grade', label: 'Grade', value: s => text(s.difficulty) }],
      firstView: 'Map', viewOrder: ['Map', 'Cards', 'Table'],
      views: [
        { label: 'Map', render: (rows, open) => <PlaceMap help="Add a GPX track with Edit." points={rows.map(s => ({ id: text(s.id), site: spot(s.id), label: text(s.name), note: `${text(s.type)}, ${stage(s)}`, tone: TONE[stage(s)], open: () => open(s) }))} /> },
        { label: 'Cards', render: (rows, open) => <CardsView rows={rows} open={open} face={s => ({ id: text(s.id), title: text(s.name), ref: text(s.id), status: stage(s), tone: TONE[stage(s)], lines: [['Type', text(s.type)], ['Grade', text(s.difficulty)], ['Length', `${num(s.distance)} km`], ['Hazards', text(s.hazards)], ['Re-survey due', dueText(s)]] })} /> },
      ],
      flow: ['New', 'Surveyed', HANDED, 'Re-survey'], flowStage: s => stage(s) === 'Surveyed' ? s.destId ? HANDED : 'Surveyed' : stage(s) === 'Re-survey due' ? 'Re-survey' : stage(s) === 'New' ? 'New' : '',
      extraButtons: [{ label: 'Hand over to Destinations', icon: 'share', ...(!head ? { disabledReason: 'Only the Exploration Manager can hand a route over.' } : !ready.length ? { disabledReason: 'No surveyed route is waiting to be handed over.' } : {}), form: {
        title: 'Hand over to Destinations', submit: 'Hand over', sections: [{ legend: 'Route', fields: [{ name: 'route', label: 'Site or trail', kind: 'select', options: ready.map(s => sites.label(s.id)), required: true }] }],
        hint: () => <p className="fnote">Destinations gets the route on its Sites page and adds its capacity and hours. You keep the survey.</p>, onSubmit: v => save('sites', { action: 'hand-over', id: sites.id(v.route) }),
      } }],
      createLabel: 'Add site', onCreate: () => undefined,
      form: { title: 'Add site', submit: 'Save site', sections: [{ legend: 'Site', fields: fields(true) }], hint: () => <p className="fnote">The length and the place on the map are read from the GPX track.</p>, onSubmit: v => save('sites', { ...v, action: 'create' }) },
      edit: { title: 'Edit site', submit: 'Save changes', sections: [{ legend: 'Site', fields: fields(false) }], values: s => ({ name: text(s.name), type: text(s.type), grade: text(s.difficulty), resurveyEvery: text(s.resurveyEvery), hazards: text(s.hazards), maxGroup: num(s.maxGroup) ? text(s.maxGroup) : '', description: text(s.description), gpx: '' }), onSave: (s, v) => save('sites', { ...v, action: 'update', id: s.id }, 'Site saved') },
      onDelete: s => save('sites', { action: 'delete', id: s.id }, 'Site deleted'),
      canDelete: s => !head ? 'Only the Exploration Manager can delete a site.' : s.destId || data.missions.some(m => m.siteId === s.id) || data.checks.some(c => c.siteId === s.id) || data.warnings.some(w => w.siteId === s.id) ? 'This route has records. Close it instead.' : true,
      attachGpx: true,
      actions: [
        { label: 'Upload GPX', tone: 'primary', show: s => stage(s) !== 'Closed', ask: { title: 'Save a survey', submit: 'Save survey', note: 'Use the track walked on the survey. It gives the new length and starts the next re-survey time.', initial: s => ({ date: today, hazards: text(s.hazards) }), fields: [{ name: 'gpx', label: 'GPX track', kind: 'file', gpx: 'only', required: true }, { name: 'date', label: 'Survey day', kind: 'date', required: true }, { name: 'hazards', label: 'Hazards seen', kind: 'textarea' }] }, run: act('survey') },
        { label: 'Plan survey', show: s => stage(s) !== 'Closed', ask: { title: 'Plan survey', submit: 'Save plan', fields: [{ name: 'date', label: 'Survey day', kind: 'date', required: true }, { name: 'who', label: 'Who surveys it?', kind: 'select', options: data.members.filter(m => m.active !== false).map(m => members.label(m.id)), required: true }] }, run: (s, v = {}) => save('sites', { action: 'plan-survey', id: s.id, date: v.date, memberId: members.id(v.who) }) },
        { label: 'Hand over', show: s => head && stage(s) === 'Surveyed' && !s.destId, run: act('hand-over') },
        { label: 'Open map', show: s => !!num(s.gpsLat), run: s => openMap(spot(s.id)) },
        { label: 'Close', tone: 'danger', show: s => head && stage(s) !== 'Closed', ask: { title: 'Close route', submit: 'Close route', note: 'Leaders of open missions on this route are told.', fields: REASON }, run: act('close', 'Route closed') },
        { label: 'Open again', tone: 'primary', show: s => head && stage(s) === 'Closed', ask: { title: 'Open route again', submit: 'Open route', fields: REASON }, run: act('reopen', 'Route is open again') },
      ],
      ...page.extras<Rec>(),
      more: s => {
        const used = data.missions.filter(m => m.siteId === s.id && !['Planning', 'Cancelled'].includes(text(m.status)));
        const list: [string, unknown][] = [
          ['GPX track', Array.isArray(s.track) && s.track.length ? `${num(s.distance)} km, start ${num(s.gpsLat).toFixed(4)}, ${num(s.gpsLng).toFixed(4)}` : 'No track yet'], ['Used by Destinations', s.destId ? `Yes, since ${dayText(s.handedOverAt)}` : 'No'], ['Max group', num(s.maxGroup) ? `${num(s.maxGroup)} people` : 'No limit set'],
          ['Re-survey every', s.resurveyEvery], ['Survey planned', s.surveyPlanned ? `${dayText(s.surveyPlanned)}, ${text(s.surveyor)}` : ''], ['Surveyed by', s.surveyedBy], ['Missions here', used.length ? used.slice(0, 4).map(m => text(m.id)).join(', ') : ''], ['Closed because', s.closedReason], ['Description', s.description],
        ];
        return list.filter(([, value]) => text(value)).map(([label, value]): [string, string] => [label, text(value)]);
      },
    };
  }, [page, data, today, year, save, sites, members, head, spot]);

  return <ProtoV2 label="Sites and trails"><PageV2 config={config} rows={data.sites} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
