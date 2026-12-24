'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { day, dubaiDate, fixesLate, fixesOf, gap, INCIDENT_KINDS, num, SEVERITIES, text, type Rec } from '@/lib/exploration-rules';
import { clockText } from '../destination/useDestination';
import { BoardView, dayText, money, stampText, sum, type Values } from '../projects/shared';
import { choices, HOME, useExploration } from './useExploration';

/* Exploration · Incidents & Fines (12-Exploration--incidents.html). Fines on handed-over routes come from Destinations and are read here only. */

const TONE: Record<string, Tone> = { Reported: 'at', Investigating: 'in', 'Actions open': 'at', Closed: 'ok' };

export default function IncidentsV2() {
  const page = useExploration();
  const { data, today, year, save, missions, sites, head, people, person } = page;

  const rows = useMemo<Rec[]>(() => [
    ...data.incidents,
    ...data.fines.map((f): Rec => ({ ...f, fromDestinations: true, kind: 'Fine', severity: 'Minor', actions: [], destinationStatus: f.status, status: ['Paid', 'Cancelled'].includes(text(f.status)) ? 'Closed' : 'Reported' })),
  ].sort((a, b) => Number(a.status === 'Closed') - Number(b.status === 'Closed') || text(b.at).localeCompare(text(a.at))), [data.incidents, data.fines]);

  const config = useMemo<PageConfig<Rec>>(() => {
    const status = (i: Rec) => text(i.status) || 'Reported';
    const title = (i: Rec) => text(i.what).split('\n')[0].slice(0, 90);
    const ref = (i: Rec) => text(i.ref || i.id);
    const own = (i: Rec) => !i.fromDestinations && status(i) !== 'Closed';
    const doneOf = (i: Rec) => fixesOf(i).filter(f => f.doneAt).length;
    const openFixes = (i: Rec) => choices(fixesOf(i).filter(f => !f.doneAt) as unknown as Rec[], f => text(f.text));
    // A mission or a route: the server accepts the id of either.
    const live = data.missions.filter(m => !['Planning', 'Cancelled'].includes(text(m.status)));
    const places = [...live.map(m => missions.label(m.id)), ...data.sites.map(s => sites.label(s.id))];
    const whereId = (v: Values) => missions.id(v.where) || sites.id(v.where);
    const fields: FormField[] = [
      { name: 'what', label: 'What happened', kind: 'textarea', required: true, wide: true }, { name: 'kind', label: 'Kind', kind: 'select', options: INCIDENT_KINDS, required: true }, { name: 'where', label: 'Mission or route', kind: 'select', options: places, required: true }, { name: 'date', label: 'Date', kind: 'date', required: true },
      { name: 'time', label: 'Time (HH:MM)', required: true }, { name: 'severity', label: 'Severity', kind: 'select', options: SEVERITIES, required: true }, { name: 'amount', label: 'Amount (AED), for a fine', kind: 'money' }, { name: 'people', label: 'People involved', kind: 'textarea', wide: true }, { name: 'files', label: 'Photos', kind: 'file', wide: true },
    ];
    const act = (action: string, message?: string) => (i: Rec, v?: Values) => save('incidents', { ...v, action, id: i.id }, message);
    const inYear = (i: Rec) => dubaiDate(i.at).startsWith(year);
    const base = page.extras<Rec>();
    return {
      title: 'Incidents & Fines', purpose: 'Exploration · what went wrong or nearly did, and what we changed', crumb: 'Incidents & Fines', home: HOME, icon: 'alert', titleFirst: true, onRefresh: page.reload,
      idOf: i => text(i.id), detailRef: ref, detailTitle: title, statusOf: status, statusTone: TONE, dateOf: i => dubaiDate(i.at), searchText: i => [i.what, ref(i), i.kind, i.place, i.reportedBy].map(text).join(' '), listTitle: 'Incidents', emptyText: 'No incident recorded.',
      columns: [
        { key: 'what', label: 'What happened', value: title, clamp: true }, { key: 'ref', label: 'Ref', kind: 'ref', value: ref }, { key: 'kind', label: 'Kind' }, { key: 'place', label: 'Mission or route' }, { key: 'at', label: 'Date', kind: 'date', value: i => dayText(dubaiDate(i.at)) },
        { key: 'severity', label: 'Severity', kind: 'status', tone: i => i.severity === 'Major' ? 'cr' : i.severity === 'Serious' ? 'at' : 'nu' }, { key: 'fixes', label: 'Actions', kind: 'progress', value: i => fixesOf(i).length ? String(Math.round(doneOf(i) / fixesOf(i).length * 100)) : '—' }, { key: 'status', label: 'Status', kind: 'status', value: status },
      ],
      kpis: list => {
        const open = list.filter(i => status(i) !== 'Closed');
        const near = list.filter(i => i.kind === 'Near miss' && inYear(i)).length;
        const injuries = list.filter(i => i.kind === 'Injury');
        const last = injuries.map(i => dubaiDate(i.at)).sort().pop();
        const late = sum(list, i => fixesLate(i, today).length);
        const fines = list.filter(i => i.kind === 'Fine' && inYear(i));
        const hurt = injuries.filter(inYear).length;
        return [
          { label: 'Open incidents', value: String(open.length), note: open.some(i => i.severity === 'Major') ? 'One is major' : open.length ? 'None major' : 'Nothing open', tone: open.length ? 'at' : 'ok', icon: 'alert' },
          { label: `Near misses · ${year}`, value: String(near), note: 'Reporting them is good', tone: 'in', icon: 'eye', tab: 'Near miss' },
          { label: `Injuries · ${year}`, value: String(hurt), note: hurt ? 'See each root cause' : 'None', tone: hurt ? 'cr' : 'ok', icon: 'heart', tab: 'Injury' },
          { label: 'Actions overdue', value: String(late), note: late ? 'Past their due date' : 'All on time', tone: late ? 'cr' : 'ok', icon: 'clock', tab: 'Actions open' },
          { label: 'Days since injury', value: last ? String(gap(last, today)) : '—', note: last ? `Last on ${dayText(last)}` : 'No injury recorded', tone: last && gap(last, today) < 30 ? 'at' : 'ok', icon: 'cal' },
          { label: `Fines on routes · ${year}`, value: String(fines.length), note: fines.length ? money(sum(fines, i => num(i.amount))) : 'None', tone: fines.length ? 'at' : 'nu', icon: 'flag', tab: 'Fine' },
        ];
      },
      tabs: [...['Injury', 'Near miss', 'Overdue team', 'Fine'].map(label => ({ label, match: (i: Rec) => i.kind === label })), ...['Actions open', 'Closed'].map(label => ({ label, match: (i: Rec) => status(i) === label }))],
      filters: [{ key: 'kind', label: 'Kind', value: i => text(i.kind) }, { key: 'severity', label: 'Severity', value: i => text(i.severity) }],
      views: [{ label: 'Board', render: (list, open) => <BoardView rows={list} open={open} stages={Object.keys(TONE)} stageOf={status} face={i => ({ id: text(i.id), title: title(i), status: status(i), tone: TONE[status(i)], lines: [[text(i.kind), text(i.place)], ['Date', dayText(dubaiDate(i.at))], ...(fixesOf(i).length ? [['Actions', `${doneOf(i)} of ${fixesOf(i).length} done`] as [string, string]] : [])] })} /> }],
      flow: ['Reported', 'Investigating', 'Root cause', 'Actions', 'Closed'], flowStage: i => status(i) === 'Actions open' ? 'Actions' : status(i) === 'Investigating' && i.rootCause ? 'Root cause' : status(i),
      createLabel: 'Report incident', onCreate: () => undefined,
      form: { title: 'Report incident', submit: 'Report', flowNote: 'Reported → Investigating → Root cause → Actions → Closed', sections: [{ legend: 'Incident', fields }], hint: v => <p className="fnote">{v.kind === 'Injury' ? 'If someone is in danger call the ambulance 998 or the police 999 first.' : 'Nobody is blamed for reporting a near miss. It helps the next team.'}</p>, onSubmit: v => save('incidents', { ...v, action: 'create', where: whereId(v) }) },
      edit: { title: 'Edit incident', submit: 'Save changes', values: i => ({ what: text(i.what), kind: text(i.kind), where: missions.label(i.missionId) || sites.label(i.siteId), date: dubaiDate(i.at), time: clockText(i.at), severity: text(i.severity), amount: num(i.amount) ? text(i.amount) : '', people: text(i.people), files: '' }), onSave: (i, v) => save('incidents', { ...v, action: 'update', id: i.id, where: whereId(v) }, 'Incident saved') },
      canEdit: i => own(i) && page.mayChange(i), onDelete: i => save('incidents', { action: 'delete', id: i.id }, 'Incident deleted'),
      canDelete: i => i.fromDestinations ? 'This fine belongs to Destinations.' : status(i) !== 'Reported' || i.auto ? 'An incident that is investigated stays in the register.' : page.mayChange(i) || 'Only the person who reported it can delete it.',
      actions: [
        { label: 'Investigate', tone: 'primary', show: i => own(i) && status(i) === 'Reported', ask: { title: 'Start investigation', submit: 'Start', fields: [{ name: 'owner', label: 'Who investigates?', kind: 'select', options: people, required: true }] }, run: act('investigate', 'Investigation started') },
        { label: 'Add action', tone: 'primary', show: i => own(i) && status(i) !== 'Reported', ask: { title: 'Add corrective action', submit: 'Add action', initial: i => ({ rootCause: text(i.rootCause) }), fields: [{ name: 'rootCause', label: 'Root cause: why did it happen?', kind: 'textarea', required: true }, { name: 'text', label: 'What will be changed?', kind: 'textarea', required: true }, { name: 'owner', label: 'Who does it?', kind: 'select', options: people, required: true }, { name: 'due', label: 'Due date', kind: 'date', required: true }] }, run: act('add-action') },
        { label: 'Action done', show: i => own(i) && openFixes(i).all.length > 0, ask: { title: 'Action done', submit: 'Save', fields: i => [{ name: 'fix', label: 'Action', kind: 'select', options: openFixes(i).all, required: true }, { name: 'note', label: 'Note', kind: 'textarea' }] }, run: (i, v = {}) => save('incidents', { action: 'action-done', id: i.id, actionId: openFixes(i).id(v.fix), note: v.note }) },
        { label: 'Close', show: i => own(i) && head, ask: { title: 'Close incident', submit: 'Close incident', note: 'Every action must be done first.', initial: i => ({ rootCause: text(i.rootCause) }), fields: [{ name: 'rootCause', label: 'Root cause', kind: 'textarea', required: true }] }, run: act('close', 'Incident closed') },
      ],
      ...base,
      onAttach: (i: Rec, files: string) => i.fromDestinations ? { error: 'This fine belongs to Destinations. Add the document there.' } : base.onAttach(i, files),
      onComment: (i: Rec, words: string) => i.fromDestinations ? { error: 'This fine belongs to Destinations. Write the comment there.' } : base.onComment(i, words),
      more: i => {
        const list: [string, unknown][] = i.fromDestinations
          ? [['Fine details', `${money(num(i.amount))} · ${text(i.destinationStatus)}`], ['Written by', 'Destinations, on a route Exploration handed over'], ['When', stampText(i.at)]]
          : [['When', stampText(i.at)], ['What happened', i.what], ['People involved', i.people], ['Reported by', person(i.reportedBy)], ['Investigated by', i.investigator], ['Root cause', i.rootCause || 'Not known yet'],
            ...fixesOf(i).map((f): [string, unknown] => ['Corrective action', `${f.text} · ${f.owner} · ${f.doneAt ? `done ${dayText(f.doneAt)}` : `by ${dayText(f.due)}${day(f.due) < today ? ', late' : ''}`}`]), ['Fine details', i.kind === 'Fine' ? money(num(i.amount)) : ''], ['Closed', i.closedAt ? `${stampText(i.closedAt)} · ${text(i.closedBy)}` : '']];
        return list.filter(([, value]) => text(value)).map(([label, value]): [string, string] => [label, text(value)]);
      },
    };
  }, [page, data, today, year, save, missions, sites, head, people, person]);

  return <ProtoV2 label="Incidents and fines"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
