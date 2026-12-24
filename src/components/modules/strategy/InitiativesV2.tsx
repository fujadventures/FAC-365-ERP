'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { downloadReportTable } from '@/lib/report-export';
import { strategyReport } from '@/lib/strategy-reports';
import { BENEFIT_STATES, benefitsOf, day, FINANCE, GM, INITIATIVE_FLOW, initiativeStage, lastBenefit, num, OPEN, RUNNING, STRATEGY, text, WAITING, type Rec } from '@/lib/strategy-rules';
import { labelsOf } from '../marketing/useMarketing';
import { BoardView, dayText, goto, money, plural, short, stampText, sum, TimelineView, type Saved, type Values } from '../projects/shared';
import { facts, HOME, useStrategy } from './useStrategy';

/* Strategy · Initiatives (13-Strategy--initiatives.html). */

const TONE: Record<string, Tone> = { Draft: 'nu', Proposed: 'nu', Returned: 'at', Rejected: 'cr', Approved: 'in', 'In progress': 'in', 'At risk': 'at', Completed: 'ok', Stopped: 'cr' };
const BOARD = ['Draft', 'Proposed', 'Approved', 'In progress', 'At risk', 'Completed', 'Stopped'];

export default function InitiativesV2() {
  const page = useStrategy();
  const { data, today, year, save, staff, isMe, people, person, goals } = page;
  const rows = data.initiatives;

  const config = useMemo<PageConfig<Rec>>(() => {
    const stage = (i: Rec) => initiativeStage(i, today);
    const used = (i: Rec) => num(i.budget) ? Math.round(num(i.spentNow) / num(i.budget) * 100) : 0;
    const waiting = (i: Rec) => i.status === WAITING ? i : page.changeOf(i.id);
    const running = (i: Rec) => RUNNING.includes(text(i.status));
    const benefit = (i: Rec) => text(lastBenefit(i)?.note) || '—';
    const reported = (i: Rec) => [...RUNNING, 'Completed'].includes(text(i.status));
    const freeProjects = labelsOf(data.projects.filter(p => !rows.some(i => i.projectId === p.id)), p => `${text(p.number)} · ${text(p.name)}`);
    const goalLabels = (i: Rec) => [...new Set([goals.label(i.goalId), ...goals.all])].filter(Boolean);
    const fieldsWith = (goalNames: string[]): FormField[] => [
      { name: 'name', label: 'Name', required: true, wide: true }, { name: 'goalId', label: 'Serves goal', kind: 'select', options: goalNames, required: true, wide: true }, { name: 'lead', label: 'Lead', kind: 'select', options: people, required: true }, { name: 'benefitOwner', label: 'Benefit owner', kind: 'select', options: people, required: true },
      { name: 'startDate', label: 'Start', kind: 'date', required: true }, { name: 'endDate', label: 'End', kind: 'date', required: true }, { name: 'budget', label: 'Budget (AED)', kind: 'money' }, { name: 'benefit', label: 'Expected benefit', kind: 'textarea', required: true, wide: true }, { name: 'description', label: 'Description', kind: 'textarea', wide: true },
    ];
    const body = (v: Values, action: string, extra: Rec = {}) => ({ ...v, action, goalId: goals.id(v.goalId), ...extra });
    const act = (action: string, message?: string) => (i: Rec, v?: Values) => save('initiatives', { ...v, action, id: i.id }, message);
    const report = async (): Promise<Saved> => {
      const made = strategyReport('Initiatives and benefits', data as unknown as Rec);
      if (!made.rows.length) return { error: 'There is no initiative to report yet.' };
      try { await downloadReportTable({ title: 'Initiatives and benefits', subtitle: `Strategy · ${dayText(today)}`, orientation: 'landscape', ...made }, 'pdf', 'Strategy'); return { message: 'Report downloaded' }; }
      catch { return { error: 'The report could not be created. Please try again.' }; }
    };
    const face = (i: Rec) => ({ id: text(i.id), title: text(i.name), ref: text(i.id), status: stage(i), tone: TONE[stage(i)] || 'nu' as Tone, progress: num(i.done), lines: [['Lead', person(i.lead)], ['Budget', num(i.budget) ? `${used(i)}% of ${money(num(i.budget))}` : 'No budget'], ['Goal', text(i.goalId)]] as [string, string][] });
    return {
      title: 'Initiatives', purpose: 'Strategy · the big pieces of work that deliver the goals, with money, progress and the benefit they really bring', crumb: 'Initiatives', home: HOME, icon: 'flag', titleFirst: true, onRefresh: page.reload,
      note: <span><b>Done is not the same as delivered.</b> Each initiative has an expected benefit and a benefit owner, and keeps being measured after the work is finished.</span>,
      idOf: i => text(i.id), detailTitle: i => text(i.name), statusOf: stage, statusTone: TONE, dateOf: () => undefined, searchText: i => [i.name, i.id, i.lead, i.goalId, i.benefit, i.projectNumber].map(text).join(' '), listTitle: 'Initiatives', emptyText: 'No initiative yet.',
      columns: [
        { key: 'name', label: 'Initiative', clamp: true }, { key: 'id', label: 'Code', kind: 'ref' }, { key: 'goalId', label: 'Goal', kind: 'ref' }, { key: 'lead', label: 'Lead', kind: 'person', value: i => person(i.lead) },
        { key: 'used', label: 'Budget used', kind: 'progress', value: i => num(i.budget) ? String(used(i)) : '—' }, { key: 'done', label: 'Done', kind: 'progress', value: i => String(num(i.done)) }, { key: 'benefit', label: 'Benefit so far', value: benefit, clamp: true }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const live = list.filter(running);
        const risk = live.filter(i => stage(i) === 'At risk').length;
        const budget = sum(list.filter(reported), i => num(i.budget));
        const spent = sum(list.filter(reported), i => num(i.spentNow));
        const measured = list.filter(i => reported(i) && lastBenefit(i) && lastBenefit(i)!.state !== BENEFIT_STATES[2]);
        const good = measured.filter(i => lastBenefit(i)!.state === BENEFIT_STATES[0]).length;
        const finished = list.filter(i => i.status === 'Completed' && day(i.completedOn).startsWith(year)).length;
        const linked = list.filter(i => reported(i) && i.projectId).length;
        return [
          { label: 'Initiatives', value: String(list.length), note: `${live.length} running`, tone: 'in', icon: 'flag' },
          { label: 'At risk', value: String(risk), note: risk ? 'Behind time or over budget' : 'None', tone: risk ? 'at' : 'ok', icon: 'alert', tab: 'At risk' },
          { label: 'Budget', value: budget ? short(budget) : '—', note: budget ? `${Math.round(spent / budget * 100)}% used` : 'No approved budget', tone: spent > budget ? 'cr' : 'in', icon: 'wallet' },
          { label: 'Benefits on track', value: measured.length ? `${good} / ${measured.length}` : '—', note: 'Measured, not guessed', tone: !measured.length ? 'nu' : good === measured.length ? 'ok' : 'at', icon: 'target' },
          { label: `Completed · ${year}`, value: String(finished), note: finished ? 'Benefit still measured' : 'None yet', tone: finished ? 'ok' : 'nu', icon: 'check', tab: 'Completed' },
          { label: 'Linked to a project', value: `${linked} / ${list.filter(reported).length}`, note: 'Progress comes from Projects', tone: 'in', icon: 'brief' },
        ];
      },
      tabs: ['Proposed', 'In progress', 'At risk', 'Completed'].map(label => ({ label, match: (i: Rec) => label === 'Proposed' ? ['Draft', 'Proposed', 'Returned'].includes(stage(i)) : label === 'In progress' ? running(i) : stage(i) === label })),
      filters: [{ key: 'goal', label: 'Goal', value: i => page.goalName(i.goalId) || 'None' }, { key: 'lead', label: 'Lead', value: i => person(i.lead) }],
      views: [
        { label: 'Board', render: (list, open) => <BoardView rows={list} open={open} stages={BOARD} stageOf={i => ['Returned', 'Rejected'].includes(stage(i)) ? 'Draft' : stage(i)} face={face} /> },
        { label: 'Timeline', render: (list, open) => <TimelineView rows={list.map(i => ({ id: text(i.id), label: text(i.name), sub: `${text(i.id)} · ${person(i.lead)}`, start: day(i.startDate), end: day(i.endDate), tone: TONE[stage(i)] || 'nu', progress: num(i.done), open: () => open(i) }))} legend="The dark part of a bar is the work done. The dashed line is today." /> },
      ],
      flow: i => INITIATIVE_FLOW.filter(step => ![STRATEGY, FINANCE, GM].includes(step) || !Array.isArray(i.chain) || (i.chain as string[]).includes(step)),
      flowStage: i => i.status === WAITING ? text(i.waitingFor) : i.status === 'Completed' ? 'Benefit review' : running(i) ? 'In progress' : 'Proposed',
      ...(staff ? { extraButtons: [{ label: 'Benefits report', icon: 'download' as const, run: report }], createLabel: 'New initiative', onCreate: () => undefined, form: {
        title: 'New initiative', submit: 'Send for review', flowNote: 'Proposed → Strategy review → Finance → General Manager → In progress → Benefit review', sections: [{ legend: 'Initiative', fields: fieldsWith(goals.all) }],
        hint: (v: Values) => <p className="fnote">{!goals.all.length ? 'An initiative serves an approved goal. Approve a goal first.' : num(v.budget) ? 'Finance checks the budget before the General Manager.' : 'Without a budget, Finance does not need to sign.'}</p>,
        onSubmit: (v: Values) => save('initiatives', body(v, 'create'), 'Initiative sent'), onDraft: (v: Values) => save('initiatives', body(v, 'create', { draft: true }), 'Draft saved'),
      } } : {}),
      edit: { title: 'Edit initiative', submit: 'Save changes', sections: [{ legend: 'Initiative', fields: fieldsWith([...new Set(rows.flatMap(goalLabels))]) }], values: i => ({ name: text(i.name), goalId: goals.label(i.goalId), lead: person(i.lead), benefitOwner: person(i.benefitOwner), startDate: day(i.startDate), endDate: day(i.endDate), budget: num(i.budget) ? text(i.budget) : '', benefit: text(i.benefit), description: text(i.description) }), onSave: (i, v) => save('initiatives', body(v, 'update', { id: i.id, draft: OPEN.includes(text(i.status)) }), 'Initiative saved') },
      canEdit: i => staff && (OPEN.includes(text(i.status)) || running(i)) && !page.changeOf(i.id),
      onDelete: i => save('initiatives', { action: 'delete', id: i.id }, 'Initiative deleted'), canDelete: i => !staff ? false : OPEN.includes(text(i.status)) || 'An approved initiative stays on record. Stop it instead.',
      actions: [
        ...page.approvals<Rec>('initiatives', waiting),
        { label: 'Send for review', tone: 'primary', show: i => staff && OPEN.includes(text(i.status)), run: act('send', 'Initiative sent') },
        { label: 'Create project', tone: 'primary', show: i => staff && running(i) && !i.projectId, ask: { title: 'Create project', submit: 'Create project', note: 'A draft project is made in Projects with this budget and these dates, and linked here.', initial: i => ({ department: page.departments.includes(text(i.department)) ? text(i.department) : '', manager: person(i.lead) }), fields: [{ name: 'department', label: 'Department that runs it', kind: 'select', options: page.departments, required: true }, { name: 'manager', label: 'Project manager', kind: 'select', options: people, required: true }] }, run: act('project') },
        { label: 'Link project', show: i => staff && running(i) && !i.projectId && freeProjects.all.length > 0, ask: { title: 'Link project', submit: 'Link project', fields: [{ name: 'projectId', label: 'Project', kind: 'select', options: freeProjects.all, required: true, wide: true }] }, run: (i, v = {}) => save('initiatives', { action: 'link-project', id: i.id, projectId: freeProjects.id(v.projectId) }, 'Project linked') },
        { label: 'Start work', show: i => i.status === 'Approved' && (staff || isMe(i.lead)), ask: { title: 'Start work', submit: 'Start', note: 'The lead sends an update every month from now on.', fields: [] }, run: act('start', 'Work started') },
        { label: 'Record benefit', tone: 'primary', show: i => reported(i) && (staff || isMe(i.benefitOwner) || isMe(i.lead)), ask: { title: 'Record benefit', submit: 'Save benefit', fields: [{ name: 'note', label: 'Benefit so far', kind: 'textarea', required: true, wide: true }, { name: 'state', label: 'On track to the expected benefit?', kind: 'select', options: BENEFIT_STATES, required: true }, { name: 'amount', label: 'Value of this benefit in AED (optional)', kind: 'money' }, { name: 'files', label: 'Evidence', kind: 'file', wide: true }] }, run: act('benefit', 'Benefit saved') },
        { label: 'Mark completed', show: i => i.status === 'In progress' && num(i.done) >= 100 && (staff || isMe(i.lead)), run: act('complete', 'Initiative completed') },
        { label: 'Open project', show: i => !!i.projectId, run: () => goto('/projects/projects') },
        { label: 'Stop', tone: 'danger', show: i => staff && running(i), ask: { title: 'Stop initiative', submit: 'Stop initiative', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] }, run: act('stop', 'Initiative stopped') },
      ],
      ...page.extras<Rec>(),
      more: i => {
        const change = page.changeOf(i.id);
        const total = sum(benefitsOf(i), b => num(b.amount));
        return facts([
          ['Serves goal', page.goalName(i.goalId)], ['Project in Projects', i.projectNumber ? `${text(i.projectNumber)} · ${text(i.projectName)} · ${text(i.projectStatus)}` : 'Not linked yet'], ['Expected benefit', i.benefit], ['Benefit owner', person(i.benefitOwner)], ['Budget', num(i.budget) ? `${money(num(i.budget))}, ${money(num(i.spentNow))} spent` : 'No budget'],
          ['Period', `${dayText(i.startDate)} to ${dayText(i.endDate)}`], ['Description', i.description], ...benefitsOf(i).slice(-6).reverse().map((b): [string, unknown] => ['Benefit', `${dayText(b.date)} · ${text(b.note)} · ${text(b.state)}${num(b.amount) ? ` · ${money(num(b.amount))}` : ''}`]), ['Measured value', total ? `${money(total)} from ${plural(benefitsOf(i).length, 'record')}` : ''],
          ['Waits for', page.waitsFor(waiting(i))], ['Change asked', change?.words], ['Returned because', OPEN.includes(text(i.status)) ? i.returnReason : ''], ...page.trail(i.id), ['Stopped', i.stoppedAt ? `${stampText(i.stoppedAt)} · ${text(i.stopReason)}` : ''], ['Completed', i.completedOn ? dayText(i.completedOn) : ''],
        ]);
      },
    };
  }, [page, data, rows, today, year, save, staff, isMe, people, person, goals]);

  return <ProtoV2 label="Initiatives"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
