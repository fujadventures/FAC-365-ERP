'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, PageForm, Tone } from '@/components/proto-v2/types';
import type { JourneyRow, StepView } from '@/lib/workspace-journeys';
import { weekStart } from '@/lib/workspace-rules';
import { addDays, dayText, goto, plural, todayIso } from '../projects/shared';
import { HOME, useWorkspace } from './useWorkspace';

/* My workspace · My Journeys (02-My-workspace--journeys.html). HR writes the guides; the person follows their own. */

interface Guide { id: string; title: string; audience: string; about: string; steps: number }
const EMPTY = { today: todayIso(), hr: false, items: [] as JourneyRow[], templates: [] as Guide[], people: [] as { username: string; label: string }[] };
const TONE: Record<string, Tone> = { 'Overdue step': 'cr', 'In progress': 'in', 'Not started': 'nu', Done: 'ok' };
const RECORDS = '/api/workspace/records';
const ME = 'Myself';
const left = (step: StepView) => !step.doneOn && !step.skipped;
const stateText = (step: StepView) => step.doneOn ? step.on ? `Done · ${dayText(step.on)}` : 'Done' : step.skipped ? 'Skipped' : [step.late ? 'Late' : 'Open', step.due ? `due ${dayText(step.due)}` : '', step.auto ? 'ticks itself' : '', step.required ? '' : 'can be skipped'].filter(Boolean).join(' · ');

export default function JourneysV2() {
  const page = useWorkspace('journeys', EMPTY);
  const { data, send } = page;
  const { today, hr, items, templates, people } = data;

  const config = useMemo<PageConfig<JourneyRow>>(() => {
    const count = (status: string) => items.filter(row => row.status === status).length;
    const sunday = addDays(weekStart(today), 6);
    const open = items.flatMap(row => row.steps.filter(left));
    const week = open.filter(step => step.due && step.due >= today && step.due <= sunday).length;
    const late = open.filter(step => step.late).length;
    const running = items.filter(row => row.status !== 'Done').length;
    const manual = (row: JourneyRow) => row.steps.filter(step => left(step) && !step.auto);
    const skippable = (row: JourneyRow) => row.steps.filter(step => left(step) && !step.required);
    // A step the ERP saw by itself has nothing to take back.
    const undoable = (row: JourneyRow) => row.steps.filter(step => step.skipped || (!!step.doneOn && !step.auto));
    const linked = (row: JourneyRow) => row.steps.filter(step => !!step.url);
    const act = (row: JourneyRow, step: string | undefined, state: string, message: string) => {
      const found = row.steps.find(item => item.name === step);
      return found ? send(RECORDS, 'POST', { action: 'journey-step', id: row.id, step: found.id, state }, message) : { error: 'Choose a step.' };
    };
    const field = (list: (row: JourneyRow) => StepView[]) => (row: JourneyRow): FormField[] => [{ name: 'step', label: 'Step', kind: 'select', options: list(row).map(step => step.name), required: true }];
    const first = (list: (row: JourneyRow) => StepView[]) => (row: JourneyRow) => ({ step: (list(row).find(step => step.title === row.next) || list(row)[0])?.name || '' });
    const guide = (title?: string) => templates.find(one => one.title === title);
    const idOf = (label?: string) => people.find(person => person.label === label)?.username || '';
    const form: PageForm = {
      title: 'Start a journey', submit: 'Start', sections: [{ legend: 'Journey', fields: [
        { name: 'template', label: 'Journey', kind: 'select', options: templates.map(one => one.title), required: true, wide: true },
        ...(hr ? [{ name: 'person', label: 'For', kind: 'select', options: [ME, ...people.map(person => person.label)], required: true, wide: true } as FormField] : []),
        { name: 'from', label: 'First day', kind: 'date', required: true }, { name: 'helper', label: 'Helper', kind: 'select', options: people.map(person => person.label) },
      ] }],
      hint: v => { const found = guide(v.template); return <p className="rnote in"><span>{found ? <><b>{plural(found.steps, 'step')}</b>{found.about ? ' · ' : ''}<span>{found.about}</span></> : 'The due day of each step is counted from the first day. The helper gets a message.'}</span></p>; },
      onSubmit: v => {
        const [person, helper] = [v.person && v.person !== ME ? idOf(v.person) : '', idOf(v.helper)];
        return send(RECORDS, 'POST', { action: 'journey-start', template: guide(v.template)?.id || '', from: v.from, person, helper }, person ? 'The journey has started. The person gets a message.' : 'Your journey has started');
      },
    };
    return {
      title: 'My Journeys', purpose: 'My Workspace · step-by-step guides for big moments: joining, becoming a manager, coming back from leave. Each step opens the real form', crumb: 'My Journeys', home: HOME, icon: 'route', titleFirst: true, onRefresh: page.reload,
      idOf: row => row.id, detailRef: row => row.audience, detailTitle: row => row.title, statusOf: row => row.status, statusTone: TONE, dateOf: row => row.startedOn, searchText: row => [row.title, row.audience, row.helper, row.about, ...row.steps.map(step => step.title)].join(' '),
      listTitle: 'Journeys', emptyText: templates.length ? 'You have no journey yet. Start one from the list.' : 'You have no journey yet. HR writes the journeys first.',
      columns: [
        { key: 'title', label: 'Journey', clamp: true }, { key: 'audience', label: 'For' }, { key: 'done', label: 'Steps done', kind: 'progress', value: row => `${row.total ? Math.round(row.done / row.total * 100) : 0}%` },
        { key: 'next', label: 'Next step', clamp: true, value: row => row.next || '—' }, { key: 'due', label: 'Due', kind: 'date', value: row => row.due ? dayText(row.due) : '—' },
        { key: 'helper', label: 'Helper', kind: 'person', value: row => row.helper || '—' }, { key: 'status', label: 'Status', kind: 'status', value: row => row.status },
      ],
      kpis: () => [
        { label: 'My journeys', value: String(items.length), note: running ? `${running} still open` : 'None open', tone: 'in', icon: 'route' },
        { label: 'In progress', value: String(count('In progress')), note: 'Some steps done', tone: 'in', icon: 'clock', tab: 'In progress' },
        { label: 'Steps due this week', value: String(week), note: week ? 'Today to Sunday' : 'None', tone: week ? 'at' : 'ok', icon: 'cal' },
        { label: 'Overdue steps', value: String(late), note: late ? 'Do these first' : 'None late', tone: late ? 'cr' : 'ok', icon: 'alert', tab: 'Overdue step' },
        { label: 'Done', value: String(count('Done')), note: 'All steps finished', tone: 'ok', icon: 'check', tab: 'Done' },
        { label: 'Journey templates', value: String(templates.length), note: templates.length ? 'Ready to start' : 'HR has written none yet', tone: templates.length ? 'ok' : 'nu', icon: 'book' },
      ],
      tabs: ['In progress', 'Not started', 'Overdue step', 'Done'].map(label => ({ label, match: (row: JourneyRow) => row.status === label })),
      filters: [{ key: 'audience', label: 'For', value: row => row.audience }],
      extraButtons: [
        ...(hr ? [{ label: 'Write journeys', icon: 'edit' as const, run: () => goto('/journeys?templates=1') }] : []),
        ...(templates.length ? [] : [{ label: 'Start a journey', icon: 'plus' as const, disabledReason: 'HR has not written a journey yet.' }]),
      ],
      ...(templates.length ? { createLabel: 'Start a journey', onCreate: () => undefined, createPreset: { from: today, ...(hr ? { person: ME } : {}), ...(templates.length === 1 ? { template: templates[0].title } : {}) }, form } : {}),
      actions: [
        { label: 'Open the next step', tone: 'primary', show: row => !!row.nextUrl, run: row => goto(row.nextUrl) },
        { label: 'Mark a step as done', show: row => manual(row).length > 0, ask: { title: 'Mark a step as done', submit: 'Mark as done', fields: field(manual), initial: first(manual), note: 'Steps that tick themselves are not in this list.' }, run: (row, v) => act(row, v?.step, 'done', 'Step done') },
        { label: 'Open another step', show: row => linked(row).length > 1, ask: { title: 'Open another step', submit: 'Open', fields: field(linked), initial: first(linked) }, run: (row, v) => { const step = row.steps.find(item => item.name === v?.step); if (!step) return { error: 'Choose a step.' }; goto(step.url); return {}; } },
        { label: 'Skip a step', show: row => skippable(row).length > 0, ask: { title: 'Skip a step', submit: 'Skip', fields: field(skippable), initial: first(skippable), note: 'You can take it back later.' }, run: (row, v) => act(row, v?.step, 'skipped', 'Step skipped') },
        { label: 'Take a step back', show: row => undoable(row).length > 0, ask: { title: 'Take a step back', submit: 'Take back', fields: field(undoable), initial: row => ({ step: undoable(row).at(-1)?.name || '' }), note: 'The step is open again.' }, run: (row, v) => act(row, v?.step, 'open', 'The step is open again') },
        { label: 'Stop this journey', tone: 'danger', show: row => row.mine && row.status !== 'Done', ask: { title: 'Stop this journey?', submit: 'Stop it', fields: [], note: 'It leaves your list. You can start it again from the first step.' }, run: row => send(RECORDS, 'POST', { action: 'journey-stop', id: row.id }, 'The journey is stopped') },
      ],
      more: row => ([
        ['Steps', `${row.done} of ${row.total} done`], ...row.steps.map((step): [string, string] => [step.name, stateText(step)]),
        ['About', row.about], ['First day', dayText(row.startedOn)], ['Started by', row.startedBy === 'ERP' ? 'The ERP, by itself' : row.startedBy],
      ] as [string, string][]).filter(entry => !!entry[1]),
    };
  }, [page.reload, send, today, hr, items, templates, people]);

  return <ProtoV2 label="My Journeys"><PageV2 config={config} rows={items} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
