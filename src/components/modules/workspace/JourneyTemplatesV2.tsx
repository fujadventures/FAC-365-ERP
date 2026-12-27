'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormSection, PageConfig, Tone } from '@/components/proto-v2/types';
import type { TemplateRow } from '@/lib/workspace-journeys';
import { JOURNEY_FOR, JOURNEY_STARTS, stepName } from '@/lib/workspace-rules';
import { dayText, goto, plural, todayIso, type Values } from '../projects/shared';
import JourneySteps, { emptyStep, readSteps, type Targets } from './JourneySteps';
import { HOME, useWorkspace } from './useWorkspace';

/* My workspace · My Journeys, HR's side (/journeys?templates=1): the guides, and how far people are. */

const EMPTY = { today: todayIso(), items: [] as TemplateRow[], targets: {} as Targets };
const TONE: Record<string, Tone> = { Open: 'ok', Closed: 'nu' };
const RECORDS = '/api/workspace/records';
const stage = (row: TemplateRow) => row.open ? 'Open' : 'Closed';

export default function JourneyTemplatesV2() {
  const page = useWorkspace('journey-templates', EMPTY);
  const { data, send } = page;
  const { today, items, targets } = data;

  const config = useMemo<PageConfig<TemplateRow>>(() => {
    const people = items.flatMap(row => row.people);
    const running = (row: TemplateRow) => row.people.filter(one => one.status !== 'Done');
    const late = people.filter(one => one.status === 'Overdue step');
    const labels = (kind: string, target: string) => targets[kind]?.find(one => one.id === target)?.label || '';
    const who = (row: TemplateRow) => running(row).map((one, i) => ({ one, name: stepName(i, one.name) }));
    const sections: FormSection[] = [
      { legend: 'Journey', fields: [
        { name: 'title', label: 'Title', required: true, wide: true }, { name: 'audience', label: 'For', kind: 'select', options: JOURNEY_FOR, required: true }, { name: 'start', label: 'Starts', kind: 'select', options: JOURNEY_STARTS, required: true },
        { name: 'about', label: 'About', kind: 'textarea', wide: true },
      ] },
      { legend: 'Steps', fields: [{ name: 'steps', label: 'What the person does, in order', required: true, wide: true, render: field => <JourneySteps {...field} targets={targets} /> }] },
    ];
    const save = (v: Values, id: string, message: string) => send(RECORDS, 'POST', { action: 'template-save', id, title: v.title, audience: v.audience, start: v.start, about: v.about, steps: readSteps(v.steps) }, message);
    return {
      title: 'Journey templates', purpose: 'My Workspace · HR writes the journeys here. A change is for the next person; a journey that has started keeps its steps', crumb: 'Journey templates', home: HOME, icon: 'route', titleFirst: true, onRefresh: page.reload,
      idOf: row => row.id, detailRef: row => row.audience, detailTitle: row => row.title, statusOf: stage, statusTone: TONE, dateOf: row => row.updated.slice(0, 10), searchText: row => [row.title, row.audience, row.about, ...row.steps.map(step => step.title), ...row.people.map(one => one.name)].join(' '),
      listTitle: 'Templates', emptyText: 'No journey yet. Write the first one, for example for new staff.',
      columns: [
        { key: 'title', label: 'Journey', clamp: true }, { key: 'audience', label: 'For' }, { key: 'start', label: 'Starts', clamp: true }, { key: 'steps', label: 'Steps', kind: 'num', value: row => String(row.steps.length) },
        { key: 'running', label: 'Running', kind: 'num', value: row => String(running(row).length) }, { key: 'late', label: 'Late', kind: 'num', value: row => String(row.people.filter(one => one.status === 'Overdue step').length) }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: () => [
        { label: 'Journey templates', value: String(items.length), note: 'Written by HR', tone: 'in', icon: 'book' },
        { label: 'Open', value: String(items.filter(row => row.open).length), note: 'Ready to start', tone: 'ok', icon: 'check', tab: 'Open' },
        { label: 'Start by themselves', value: String(items.filter(row => row.open && row.start !== JOURNEY_STARTS[0]).length), note: 'Checked every day', tone: 'in', icon: 'refresh' },
        { label: 'Running now', value: String(items.reduce((sum, row) => sum + running(row).length, 0)), note: 'Journeys of all staff', tone: 'in', icon: 'users' },
        { label: 'With a late step', value: String(late.length), note: late.length ? 'Each person got a message' : 'None late', tone: late.length ? 'cr' : 'ok', icon: 'alert' },
        { label: 'Done', value: String(people.filter(one => one.status === 'Done').length), note: 'All steps finished', tone: 'ok', icon: 'award' },
      ],
      tabs: ['Open', 'Closed'].map(label => ({ label, match: (row: TemplateRow) => stage(row) === label })),
      filters: [{ key: 'audience', label: 'For', value: row => row.audience }],
      extraButtons: [{ label: 'My Journeys', icon: 'route', run: () => goto('/journeys') }],
      createLabel: 'Write a journey', onCreate: () => undefined, createPreset: { audience: JOURNEY_FOR[0], start: JOURNEY_STARTS[0], steps: JSON.stringify([emptyStep()]) },
      form: { title: 'Write a journey', submit: 'Save', sections, onSubmit: v => save(v, '', 'Journey saved. It is open now.') },
      edit: { title: 'Edit journey', submit: 'Save changes', sections, values: row => ({ title: row.title, audience: row.audience, start: row.start, about: row.about, steps: JSON.stringify(row.steps.map(step => ({ ...step, days: step.days === null ? '' : String(step.days) }))) }), onSave: (row, v) => save(v, row.id, 'Journey saved') },
      onDelete: row => send(RECORDS, 'POST', { action: 'template-delete', id: row.id }, 'Journey deleted'), canDelete: row => row.people.length ? 'Somebody has used this journey. Close it instead.' : true,
      actions: [
        { label: 'Close it', show: row => row.open, run: row => send(RECORDS, 'POST', { action: 'template-open', id: row.id, open: false }, 'Closed. Running journeys go on.') },
        { label: 'Open it again', tone: 'primary', show: row => !row.open, run: row => send(RECORDS, 'POST', { action: 'template-open', id: row.id, open: true }, 'The journey is open') },
        { label: 'Stop for a person', tone: 'danger', show: row => running(row).length > 0, ask: { title: 'Stop for a person', submit: 'Stop it', fields: row => [{ name: 'who', label: 'Person', kind: 'select', options: who(row).map(item => item.name), required: true }], note: 'The journey leaves their list.' },
          run: (row, v) => { const found = who(row).find(item => item.name === v?.who)?.one; return found ? send(RECORDS, 'POST', { action: 'journey-stop', id: found.id, person: found.username }, 'The journey is stopped') : { error: 'Choose a person from the list.' }; } },
      ],
      more: row => ([
        ...row.steps.map((step, i): [string, string] => [stepName(i, step.title), [step.kind, labels(step.kind, step.target), step.days === null ? '' : step.days ? `after ${plural(step.days, 'day')}` : 'on the first day', step.required ? '' : 'can be skipped'].filter(Boolean).join(' · ')]),
        ...row.people.map((one): [string, string] => [one.name, [one.status, `${one.done} of ${one.total} done`, one.due ? `due ${dayText(one.due)}` : ''].filter(Boolean).join(' · ')]),
        ['About', row.about], ['Last change', row.updated ? `${dayText(row.updated.slice(0, 10))} · ${row.by}` : ''],
      ] as [string, string][]).filter(entry => !!entry[1]),
    };
  }, [page.reload, send, items, targets]);

  return <ProtoV2 label="Journey templates"><PageV2 config={config} rows={items} loading={page.loading} error={page.error || undefined} key={today} /></ProtoV2>;
}
