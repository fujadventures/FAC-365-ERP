'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { day, linesOf, listOf, num, onTime, OPEN, PROCESS_FLOW, PROCESS_KINDS, processStage, TIME_UNITS, text, WAITING, type Rec } from '@/lib/strategy-rules';
import { CardsView, dayText, stampText, type Values } from '../projects/shared';
import { facts, HOME, share, useStrategy } from './useStrategy';

/* Strategy · Processes & Services (13-Strategy--processes.html). */

const TONE: Record<string, Tone> = { Documented: 'ok', 'Under review': 'at', Draft: 'nu', 'Review due': 'at', Returned: 'at', Rejected: 'cr' };
const TARGET = 0.9;

export default function ProcessesV2() {
  const page = useStrategy();
  const { data, today, year, save, staff, isMe, people, person } = page;
  const rows = data.processes;

  const config = useMemo<PageConfig<Rec>>(() => {
    const stage = (p: Rec) => processStage(p, today);
    const steps = (p: Rec) => listOf(p.steps).map(text).filter(Boolean);
    const mine = (p: Rec) => staff || isMe(p.owner);
    const written = (p: Rec) => !!day(p.lastReview);
    const time = (p: Rec) => !num(p.targetTime) ? '—' : num(p.nowTime) ? `Target ${num(p.targetTime)} ${text(p.timeUnit)} · now ${num(p.nowTime)}` : `Target ${num(p.targetTime)} ${text(p.timeUnit)}`;
    const act = (action: string, message?: string) => (p: Rec, v?: Values) => save('processes', { ...v, action, id: p.id }, message);
    const fields: FormField[] = [
      { name: 'name', label: 'Name', required: true, wide: true }, { name: 'kind', label: 'Kind', kind: 'select', options: PROCESS_KINDS, required: true }, { name: 'owner', label: 'Owner', kind: 'select', options: people, required: true }, { name: 'department', label: 'Department', kind: 'select', options: page.departments, required: true },
      { name: 'steps', label: 'Steps, one on each line', kind: 'textarea', required: true, wide: true }, { name: 'targetTime', label: 'Target time', kind: 'number' }, { name: 'unit', label: 'Time unit', kind: 'select', options: TIME_UNITS }, { name: 'files', label: 'Map', kind: 'file', wide: true },
    ];
    return {
      title: 'Processes & Services', purpose: 'Strategy · how work is done and the services visitors get, with owners, service times and yearly review', crumb: 'Processes & Services', home: HOME, icon: 'route', titleFirst: true, onRefresh: page.reload,
      idOf: p => text(p.id), detailTitle: p => text(p.name), detailRef: p => text(p.kind), statusOf: stage, statusTone: TONE, dateOf: () => undefined, searchText: p => [p.name, p.owner, p.dept, ...steps(p)].map(text).join(' '), listTitle: 'Processes', emptyText: 'No process yet.',
      columns: [
        { key: 'name', label: 'Process or service', clamp: true }, { key: 'kind', label: 'Kind' }, { key: 'owner', label: 'Owner', kind: 'person', value: p => person(p.owner) }, { key: 'dept', label: 'Department' }, { key: 'steps', label: 'Steps', kind: 'num', value: p => String(steps(p).length) },
        { key: 'time', label: 'Service time', value: time }, { key: 'lastReview', label: 'Last review', kind: 'date', value: p => written(p) ? dayText(p.lastReview) : '—' }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const services = list.filter(p => p.kind === PROCESS_KINDS[0]);
        const due = list.filter(p => stage(p) === 'Review due').length;
        const timed = services.filter(p => onTime(p) !== null);
        const good = timed.filter(p => onTime(p)).length;
        const ready = list.filter(written).length;
        const better = list.filter(p => day(p.improvedOn).startsWith(year)).length;
        return [
          { label: 'Processes', value: String(list.length - services.length), note: 'How work is done', tone: 'in', icon: 'route', tab: PROCESS_KINDS[1] },
          { label: 'Services', value: String(services.length), note: 'What visitors get', tone: 'in', icon: 'heart', tab: PROCESS_KINDS[0] },
          { label: 'Review due', value: String(due), note: due ? 'Older than 12 months' : 'None', tone: due ? 'at' : 'ok', icon: 'clock', tab: 'Review due' },
          { label: 'Services on time', value: share(good, timed.length), note: timed.length ? `Target ${TARGET * 100}%` : 'No time measured yet', tone: !timed.length ? 'nu' : good / timed.length >= TARGET ? 'ok' : 'at', icon: 'check' },
          { label: 'Documented', value: share(ready, list.length), note: list.length ? `${ready} of ${list.length} approved` : 'Nothing written yet', tone: !list.length ? 'nu' : ready === list.length ? 'ok' : 'at', icon: 'book' },
          { label: 'Improved this year', value: String(better), note: `In ${year}`, tone: better ? 'ok' : 'nu', icon: 'sparkle' },
        ];
      },
      tabs: [...PROCESS_KINDS.map(label => ({ label, match: (p: Rec) => p.kind === label })), { label: 'Review due', match: p => stage(p) === 'Review due' }, { label: 'Draft', match: p => OPEN.includes(stage(p)) }, { label: 'Under review', match: p => p.status === WAITING }],
      filters: [{ key: 'dept', label: 'Department', value: p => text(p.dept) || 'None' }, { key: 'owner', label: 'Owner', value: p => person(p.owner) }],
      views: [{ label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={p => ({ id: text(p.id), title: text(p.name), ref: text(p.kind), status: stage(p), tone: TONE[stage(p)] || 'nu', lines: [['Owner', person(p.owner)], ['Department', text(p.dept)], ['Steps', String(steps(p).length)], ['Service time', time(p)]] })} /> }],
      flow: PROCESS_FLOW, flowStage: p => p.status === WAITING ? text(p.waitingFor) : stage(p) === 'Review due' ? 'Yearly review' : written(p) ? 'Documented' : 'Draft',
      ...(staff ? { createLabel: 'Add process', onCreate: () => undefined, form: {
        title: 'Add process', submit: 'Save', flowNote: PROCESS_FLOW.join(' → '), sections: [{ legend: 'Process', fields }], hint: (v: Values) => <p className="fnote">{linesOf(v.steps).length ? `${linesOf(v.steps).length} step(s). ` : ''}The owner checks it first, then the Strategy office.</p>,
        onSubmit: (v: Values) => save('processes', { ...v, action: 'create' }, 'Process sent'), onDraft: (v: Values) => save('processes', { ...v, action: 'create', draft: true }, 'Draft saved'),
      } } : {}),
      edit: { title: 'Edit process', submit: 'Save changes', values: p => ({ name: text(p.name), kind: text(p.kind), owner: person(p.owner), department: text(p.dept), steps: steps(p).join('\n'), targetTime: num(p.targetTime) ? text(p.targetTime) : '', unit: text(p.timeUnit) }), onSave: (p, v) => save('processes', { ...v, action: 'update', id: p.id, draft: OPEN.includes(text(p.status)) }, 'Process saved') },
      canEdit: p => staff && p.status !== WAITING,
      onDelete: act('delete', 'Process deleted'), canDelete: p => !staff ? false : OPEN.includes(text(p.status)) && !written(p) || 'A documented process stays on record.',
      actions: [
        ...page.approvals<Rec>('processes', p => p),
        { label: 'Send for review', tone: 'primary', show: p => staff && OPEN.includes(text(p.status)), run: act('send', 'Sent for review') },
        { label: 'Review', tone: 'primary', show: p => p.status === 'Documented' && mine(p), ask: { title: 'Yearly review', submit: 'Save review', fields: [{ name: 'note', label: 'What did you check?', kind: 'textarea', required: true, wide: true }, { name: 'improved', label: 'Was it improved?', kind: 'select', options: ['Yes', 'No'], required: true }] }, run: act('review', 'Review saved') },
        { label: 'Record time', show: p => num(p.targetTime) > 0 && mine(p), ask: { title: 'Record the time it takes now', submit: 'Save time', fields: p => [{ name: 'nowTime', label: `Time now (${text(p.timeUnit)})`, kind: 'number', required: true }] }, run: act('time', 'Time saved') },
        { label: 'Upload map', show: mine, ask: { title: 'Upload map', submit: 'Upload', fields: [{ name: 'files', label: 'Map', kind: 'file', required: true, wide: true }] }, run: act('map', 'Map added') },
        { label: 'Link KPI', show: () => staff && page.kpis.all.length > 0, ask: { title: 'Link KPI', submit: 'Link KPI', initial: p => ({ kpi: page.kpis.label(p.kpiId) }), fields: [{ name: 'kpi', label: 'KPI', kind: 'select', options: page.kpis.all, required: true, wide: true }] }, run: (p, v = {}) => save('processes', { action: 'kpi', id: p.id, kpiId: page.kpis.id(v.kpi) }, 'KPI linked') },
      ],
      ...page.extras<Rec>(),
      more: p => facts([
        ...steps(p).map((step, i): [string, unknown] => [`Step ${i + 1}`, step]), ['Linked KPI', page.kpis.label(p.kpiId) || 'Not linked'], ['Map file', page.filesOf(p.id).map(f => text(f.name)).join(', ') || 'Not added'], ['Time measured', p.timedOn ? dayText(p.timedOn) : ''],
        ...((Array.isArray(p.reviews) ? p.reviews : []) as Rec[]).slice(-4).map((r): [string, unknown] => ['Review', `${stampText(r.date)} · ${text(r.by)}: ${text(r.note)}${r.improved ? ' · improved' : ''}`]), ['Waits for', page.waitsFor(p)], ['Returned because', OPEN.includes(text(p.status)) ? p.returnReason : ''], ...page.trail(p.id),
      ]),
    };
  }, [page, data, today, year, save, staff, isMe, people, person]);

  return <ProtoV2 label="Processes and services"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
