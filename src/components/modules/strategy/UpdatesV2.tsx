'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { frequencyOf, hasTarget, periodLabel, periodOf, PROGRESS, READING, REMINDER_PLAN, sentOnTime, shiftDays, shiftPeriod, STRATEGY, text, unitText, UPDATE_OPEN, type Update } from '@/lib/strategy-rules';
import { CardsView, dayText, plural, stampText, type Values } from '../projects/shared';
import { facts, HOME, share, useStrategy } from './useStrategy';

/* Strategy · Updates & Readings (13-Strategy--readings.html). */

const TONE: Record<string, Tone> = { Due: 'at', Late: 'cr', Submitted: 'in', Approved: 'ok', Returned: 'cr' };
const ORDER = ['Late', 'Returned', 'Due', 'Submitted', 'Approved'];
const TARGET = 0.95;

export default function UpdatesV2() {
  const page = useStrategy();
  const { data, today, save, staff, isMe, person } = page;
  const rows = useMemo(() => [...page.updates].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || b.period.localeCompare(a.period) || a.name.localeCompare(b.name)), [page.updates]);

  const config = useMemo<PageConfig<Update>>(() => {
    const files = (u: Update) => data.files.filter(f => f.recordId === u.id).length;
    const evidence = (u: Update) => u.auto ? 'ERP data' : files(u) ? plural(files(u), 'file') : u.readingId || u.at ? 'Not attached' : '—';
    const label = (u: Update) => periodLabel(u.period, u.frequency);
    const due = (u: Update) => u.due ? dayText(u.due) : '—';
    const mine = (u: Update) => isMe(u.owner);
    const mayDecide = (u: Update) => u.status === 'Submitted' && page.holds(STRATEGY, u.by);
    // What this account may send a figure for: a KPI by its name, an initiative by its code and name.
    const sources = [
      ...data.kpis.filter(k => !k.autoSource && hasTarget(k) && k.status !== 'retired' && (staff || isMe(k.owner))).map(k => ({ id: text(k.id), label: text(k.name), frequency: frequencyOf(k), unit: text(k.unit) })),
      ...data.initiatives.filter(i => i.status === 'In progress' && (staff || isMe(i.lead))).map(i => ({ id: text(i.id), label: `${text(i.id)} · ${text(i.name)}`, frequency: 'Monthly', unit: '% done' })),
    ];
    const pick = (name: string) => sources.find(s => s.label === name);
    const periods = (frequency: string) => Array.from({ length: 4 }, (_, i) => periodLabel(shiftPeriod(periodOf(today, frequency), -i, frequency), frequency));
    const answers = (unit: string): FormField[] => [{ name: 'value', label: unit ? `Actual value (${unit})` : 'Actual value', kind: 'number', required: true }, { name: 'note', label: 'What happened and why', kind: 'textarea', required: true, wide: true }, { name: 'next', label: 'Next steps (optional)', kind: 'textarea', wide: true }, { name: 'files', label: 'Evidence', kind: 'file', wide: true }];
    const base = page.extras<Update>(u => u.id);
    return {
      title: 'Updates & Readings', purpose: 'Strategy · what each owner must report this period, with automatic reminders and evidence', crumb: 'Updates & Readings', home: HOME, icon: 'edit', titleFirst: true, onRefresh: page.reload,
      idOf: u => u.id, detailRef: u => `${u.kind} · ${label(u)}`, detailTitle: u => u.name, statusOf: u => u.status, statusTone: TONE, dateOf: () => undefined, searchText: u => `${u.name} ${u.owner} ${label(u)}`, listTitle: 'Updates', emptyText: 'Nothing is due. A line appears here when a KPI has an approved target or an initiative has started.',
      columns: [
        { key: 'name', label: 'What', clamp: true }, { key: 'kind', label: 'Kind' }, { key: 'owner', label: 'Owner', kind: 'person', value: u => person(u.owner) }, { key: 'period', label: 'Period', value: label }, { key: 'due', label: 'Due', kind: 'date', value: due },
        { key: 'reminders', label: 'Reminders', value: u => u.auto ? 'None · automatic' : u.reminders ? `${u.reminders} sent${u.managerTold ? ' · manager told' : ''}` : 'Not yet' }, { key: 'evidence', label: 'Evidence', value: evidence }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const open = list.filter(u => u.status === 'Due').length;
        const late = list.filter(u => u.status === 'Late');
        const sent = list.filter(u => !u.auto && u.at);
        const timely = sent.filter(sentOnTime).length;
        const wait = list.filter(mayDecide).length;
        const all = list.filter(u => u.status === 'Submitted').length;
        const proven = sent.filter(files).length;
        return [
          { label: 'Due this period', value: String(open), note: open ? 'Not sent yet' : 'Nothing due', tone: open ? 'at' : 'ok', icon: 'cal', tab: 'Due' },
          { label: 'Late', value: String(late.length), note: late.some(u => u.managerTold) ? 'Manager told' : late.length ? 'Manager is told after 3 days' : 'None', tone: late.length ? 'cr' : 'ok', icon: 'alert', tab: 'Late' },
          { label: 'Submitted on time', value: share(timely, sent.length), note: `Target ${TARGET * 100}%`, tone: !sent.length ? 'nu' : timely / sent.length >= TARGET ? 'ok' : 'at', icon: 'clock' },
          { label: page.office ? 'Waiting my approval' : 'Waiting for review', value: String(page.office ? wait : all), note: page.office && all > wait ? `${all - wait} sent by you` : 'Strategy review', tone: (page.office ? wait : all) ? 'at' : 'ok', icon: 'checks', tab: 'Submitted' },
          { label: 'Automatic', value: String(new Set(list.filter(u => u.auto).map(u => u.sourceId)).size), note: 'No typing needed', tone: 'in', icon: 'cpu' },
          { label: 'With evidence', value: share(proven, sent.length), note: sent.length ? `${proven} of ${sent.length} sent` : 'Nothing sent yet', tone: !sent.length ? 'nu' : proven === sent.length ? 'ok' : 'cr', icon: 'clip' },
        ];
      },
      tabs: [...['Due', 'Late', 'Submitted', 'Approved'].map(name => ({ label: name, match: (u: Update) => u.status === name || (name === 'Due' && u.status === 'Returned') })), { label: 'Mine', match: mine }],
      filters: [{ key: 'kind', label: 'Kind', value: u => u.kind, options: [READING, PROGRESS] }, { key: 'owner', label: 'Owner', value: u => person(u.owner) }, { key: 'period', label: 'Period', value: label }],
      views: [{ label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={u => ({ id: u.id, title: u.name, ref: `${u.kind} · ${label(u)}`, status: u.status, tone: TONE[u.status], lines: [['Owner', person(u.owner)], ['Due', due(u)], ['Value', unitText(u.value, u.unit)], ['Evidence', evidence(u)]] })} /> }],
      flow: ['Due', 'Submitted', STRATEGY, 'Approved'], flowStage: u => u.status === 'Approved' ? 'Approved' : u.status === 'Submitted' ? STRATEGY : 'Due',
      extraButtons: staff ? [{ label: 'Send reminders now', icon: 'bell', run: () => save('updates', { action: 'remind-all' }) }] : [],
      ...(sources.length ? { createLabel: 'Enter reading', onCreate: () => undefined, form: {
        title: 'Enter reading', submit: 'Submit', flowNote: 'Due → Submitted → Strategy review → Approved', onValue: (name: string): Values => name === 'source' ? { period: '' } : {},
        sections: [{ legend: 'Update', fields: [{ name: 'source', label: 'KPI or initiative', kind: 'select' as const, options: sources.map(s => s.label), required: true, wide: true }, { name: 'period', label: 'Period', kind: 'select' as const, optionsOf: (v: Values) => pick(v.source) ? periods(pick(v.source)!.frequency) : [], required: true }, ...answers('').map(f => f.name === 'files' ? { ...f, required: true } : f)] }],
        hint: (v: Values) => <p className="fnote">{pick(v.source) ? `Enter the value in ${pick(v.source)!.unit}. The figure counts after the Strategy review.` : 'A typed figure always needs a file that proves it.'}</p>,
        onSubmit: (v: Values) => save('updates', { ...v, action: 'submit', sourceId: pick(v.source)?.id }, 'Sent for review'),
      } } : {}),
      actions: [
        { label: 'Approve', tone: 'primary', show: mayDecide, ask: { title: 'Approve', submit: 'Approve', fields: [{ name: 'reason', label: 'Note (optional)', kind: 'textarea' }] }, run: (u, v) => save('updates', { ...v, action: 'approve', id: u.id }, 'Approved') },
        { label: 'Return', show: mayDecide, ask: { title: 'Return for changes', submit: 'Return', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] }, run: (u, v) => save('updates', { ...v, action: 'return', id: u.id }, 'Returned') },
        { label: 'Enter value', tone: 'primary', show: u => !u.auto && UPDATE_OPEN.includes(u.status) && (staff || mine(u)), ask: { title: 'Enter value', submit: 'Submit', note: 'A typed figure needs a file that proves it.', initial: u => ({ value: u.value === null ? '' : String(u.value), note: u.note, next: u.next }), fields: u => answers(u.kind === PROGRESS ? '% done' : u.unit).map(f => f.name === 'files' ? { ...f, required: !files(u) } : f) }, run: (u, v) => save('updates', { ...v, action: 'submit', sourceId: u.sourceId, period: u.period }, 'Sent for review') },
        { label: 'Remind', show: u => staff && !u.auto && UPDATE_OPEN.includes(u.status) && !mine(u), run: u => save('updates', { action: 'remind', id: u.id }) },
      ],
      bulkActions: page.office ? [{ label: 'Approve', icon: 'check', applies: mayDecide, run: async list => { let count = 0; for (const u of list) { const done = await save('updates', { action: 'approve', id: u.id }); if (done.error) return { error: `${count} approved. ${u.name}: ${done.error}` }; count++; } return { message: `${count} approved` }; } }] : [],
      ...base,
      onAttach: (u, list) => u.status === 'Approved' ? { error: 'An approved figure and its evidence no longer change.' } : base.onAttach(u, list),
      more: u => facts([
        ['Value', u.value === null ? 'Not sent yet' : u.kind === PROGRESS ? `${u.value}% done` : unitText(u.value, u.unit)], ['Reminder plan', u.auto ? 'None · automatic' : REMINDER_PLAN[u.kind]], ['Goal', page.goalName(u.goalId)], ['Comment', u.note], ['Next steps', u.next], ['Sent by', u.at ? `${person(u.by)}, ${stampText(u.at)}` : ''],
        ['Reviewed', u.reviewedBy ? `${person(u.reviewedBy)}${u.reviewNote ? `: ${u.reviewNote}` : ''}` : ''], ['Manager is told', u.status === 'Due' ? dayText(shiftDays(u.due, 3)) : ''],
        ...data.reminders.filter(r => r.updateId === u.id).map((r): [string, unknown] => ['Reminder', `${stampText(r.createdAt)} · ${({ before: 'before the due date', day: 'on the due date', late: 'late, manager told', manual: 'sent by hand' } as Record<string, string>)[text(r.stage)]}`]),
      ]),
    };
  }, [page, data, today, save, staff, isMe, person]);

  return <ProtoV2 label="Updates and readings"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
