'use client';

import { useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { apiJson } from '@/lib/api-client';
import { plannedPct, projectHealth, projectMetrics } from '@/lib/project-health';
import type { ProjectCalendarRecord } from '@/lib/project-workspace';
import type { ProjectTask } from '@/types';
import { milestonesLocked } from '@/lib/project-workflow';
import { CHANGE_FIELDS, changeBody, isLocked } from './ChangesV2';
import {
  addDays, average, Bars, dayText, daysBetween, Facts, HOME, iso, MonthView, Panel, plural, TimelineView, todayIso, useProjects, type Rec, type TimelineRow, type Values,
} from './shared';

/* Projects · Schedule & Milestones (06-Projects--schedule.html), over /api/projects/milestones. */

export interface Milestone {
  id: string; ref: string; projectId: string; name: string; owner: string; baselineDate: string; forecastDate: string; actualDate: string;
  status: string; critical: number; dependsOn: string; paymentLink: string;
}
interface Data { milestones: Milestone[]; calendar: ProjectCalendarRecord[]; tasks: ProjectTask[]; changes: Rec[] }
const EMPTY: Data = { milestones: [], calendar: [], tasks: [], changes: [] };
const load = async (): Promise<Data> => {
  const [milestones, workspace, tasks, changes] = await Promise.all([
    apiJson<{ milestones: Milestone[] }>('/api/projects/milestones'), apiJson<{ calendar: ProjectCalendarRecord[] }>('/api/projects/workspace'),
    apiJson<ProjectTask[]>('/api/data?table=project_tasks'), apiJson<Rec[]>('/api/data?table=project_change_requests'),
  ]);
  return { milestones: milestones.milestones, calendar: workspace.calendar || [], tasks, changes };
};

const TONE: Record<string, Tone> = { Upcoming: 'in', 'Due soon': 'at', Late: 'cr', Done: 'ok' };
const PAYMENTS = ['None', 'Contractor stage payment', 'Grant tranche'];
const SOON = 14;
export const plannedOf = (m: Milestone) => iso(m.actualDate || m.forecastDate || m.baselineDate);
export const slipOf = (m: Milestone) => m.baselineDate && plannedOf(m) ? daysBetween(iso(m.baselineDate), plannedOf(m)) || 0 : 0;
export const milestoneStage = (m: Milestone, today: string) => m.status === 'Done' ? 'Done' : plannedOf(m) < today ? 'Late' : plannedOf(m) <= addDays(today, SOON) ? 'Due soon' : 'Upcoming';
/** The critical path: what each project's last milestone waits on, plus any milestone marked critical. */
export function criticalIds(all: Milestone[]) {
  const byId = new Map(all.map(m => [m.id, m]));
  const ids = new Set(all.filter(m => Number(m.critical)).map(m => m.id));
  new Set(all.map(m => m.projectId)).forEach(project => {
    let at = all.filter(m => m.projectId === project).reduce<Milestone | undefined>((last, m) => !last || plannedOf(m) > plannedOf(last) ? m : last, undefined);
    for (const seen = new Set<string>(); at && !seen.has(at.id); at = byId.get(at.dependsOn)) { seen.add(at.id); ids.add(at.id); }
  });
  return ids;
}
export const newEventId = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');

export default function MilestonesV2({ calendar = false }: { calendar?: boolean }) {
  const page = useProjects(load, EMPTY);
  const { data, projects, projectLabel, openLabels, projectId, person, people, save, isMe, runs } = page;
  const [critOnly, setCritOnly] = useState(false);
  const today = todayIso();
  const year = today.slice(0, 4);
  const critical = useMemo(() => criticalIds(data.milestones), [data.milestones]);
  const rows = useMemo(() => critOnly ? data.milestones.filter(m => critical.has(m.id)) : data.milestones, [data.milestones, critOnly, critical]);

  const config = useMemo<PageConfig<Milestone>>(() => {
    const stage = (m: Milestone) => milestoneStage(m, today);
    const byId = new Map(data.milestones.map(m => [m.id, m]));
    const projectOf = (m: Milestone) => projects.find(p => p.id === m.projectId);
    const visible = new Set(projects.map(p => p.id));
    const events = data.calendar.filter(e => visible.has(e.projectId) && ['Meeting', 'Review'].includes(e.type)).sort((a, b) => a.date.localeCompare(b.date));
    const ahead = events.filter(e => e.date >= today);
    const mayRun = (m: Milestone) => m.status !== 'Done' && runs(m.projectId);
    const unlocked = openLabels.filter(label => projects.some(p => p.id === projectId(label) && !milestonesLocked(p) && runs(p.id)));
    const mineOpen = openLabels.filter(label => runs(projectId(label)));
    const others = (project: string, except = '') => data.milestones.filter(m => m.projectId === project && m.id !== except).map(m => m.name);
    const idOf = (project: string, name: string) => data.milestones.find(m => m.projectId === project && m.name === name)?.id || '';
    const fields = (v: Values, project: string) => ({ name: v.name, owner: v.owner, baselineDate: v.baselineDate, dependsOn: idOf(project, v.dependsOn), paymentLink: v.paymentLink === 'None' ? '' : v.paymentLink });
    const base: FormField[] = [
      { name: 'name', label: 'Title', required: true, wide: true },
      { name: 'project', label: 'Project', kind: 'select', options: unlocked, required: true },
      { name: 'owner', label: 'Owner', kind: 'select', options: people, required: true },
      { name: 'baselineDate', label: 'Baseline date', kind: 'date', required: true },
      { name: 'dependsOn', label: 'Depends on', kind: 'select', optionsOf: v => others(projectId(v.project)).filter(name => name !== v.name) },
      { name: 'paymentLink', label: 'Payment linked', kind: 'select', options: PAYMENTS },
    ];
    const cancel = (e: ProjectCalendarRecord) => save('workspace', { kind: 'calendar', id: e.id, version: e.version, action: 'delete', record: { projectId: e.projectId } });
    const dates = (m: Milestone): TimelineRow['marks'] => [
      ...(m.baselineDate ? [{ date: iso(m.baselineDate), tone: 'nu' as Tone, title: `${m.name}: baseline ${dayText(m.baselineDate)}` }] : []),
      { date: plannedOf(m), tone: TONE[stage(m)], title: `${m.name}: ${m.status === 'Done' ? 'done' : 'forecast'} ${dayText(plannedOf(m))}` },
    ];

    return {
      title: 'Schedule & Milestones',
      purpose: 'Projects · Gantt, calendar and milestones. The baseline is the approved plan; the forecast moves when work slips',
      crumb: 'Schedule & Milestones', home: HOME, icon: 'kanban', titleFirst: true,
      idOf: m => m.id, detailRef: m => m.ref, detailTitle: m => m.name, statusOf: m => m.status, stageOf: stage, statusTone: TONE, dateOf: plannedOf,
      searchText: m => [m.name, m.ref, projectLabel(m.projectId), person(m.owner), stage(m)].join(' '),
      listTitle: 'Milestones', emptyText: critOnly ? 'No milestone is on the critical path yet.' : 'No milestones yet. Add the first one with Add milestone.', onRefresh: page.reload,
      columns: [
        { key: 'name', label: 'Milestone' }, { key: 'projectId', label: 'Project', value: m => projectLabel(m.projectId) }, { key: 'owner', label: 'Owner', kind: 'person', value: m => person(m.owner) },
        { key: 'baselineDate', label: 'Baseline', kind: 'date' }, { key: 'forecastDate', label: 'Forecast', kind: 'date', value: m => dayText(plannedOf(m)) },
        { key: 'slip', label: 'Slip', kind: 'num', value: m => slipOf(m) ? `${slipOf(m) > 0 ? '+' : ''}${plural(slipOf(m), 'day')}` : '0 days' },
        { key: 'critical', label: 'Critical', value: m => critical.has(m.id) ? 'Yes' : 'No' }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const next = list.filter(m => m.status !== 'Done' && plannedOf(m) >= today && plannedOf(m) <= addDays(today, 90));
        const late = list.filter(m => stage(m) === 'Late');
        const slip = average(list.filter(m => m.baselineDate).map(slipOf));
        const done = list.filter(m => m.status === 'Done' && iso(m.actualDate).startsWith(year));
        const hit = done.filter(m => iso(m.actualDate) <= iso(m.baselineDate)).length;
        const moved = data.changes.filter(c => visible.has(String(c.projectId)) && c.status === 'Approved').length;
        return [
          { label: 'Milestones next 90 days', value: String(next.length), note: `${next.filter(m => critical.has(m.id)).length} on critical path`, tone: 'in', icon: 'flag', tab: 'Upcoming' },
          { label: 'Late', value: String(late.length), note: late[0]?.name || 'Nothing late', tone: late.length ? 'cr' : 'ok', icon: 'alert', tab: 'Late' },
          { label: 'Average slip', value: list.length ? `${Math.round(slip)} days` : '—', note: 'Against the approved baseline', tone: slip > 0 ? 'at' : 'ok', icon: 'chart' },
          { label: `Hit on time · ${year}`, value: done.length ? `${Math.round(hit / done.length * 100)}%` : '—', note: done.length ? `${hit} of ${done.length}` : 'None finished yet', tone: !done.length ? 'nu' : hit / done.length >= 0.8 ? 'ok' : 'at', icon: 'check', tab: 'Done' },
          { label: 'Baselines changed', value: String(moved), note: 'Each needs a change request', tone: moved ? 'at' : 'nu', icon: 'layers' },
          { label: 'Review meetings', value: String(ahead.length), note: ahead[0] ? `Next: ${dayText(ahead[0].date)}` : 'None planned', tone: 'nu', icon: 'users' },
        ];
      },
      tabs: Object.keys(TONE).map(label => ({ label, match: m => stage(m) === label })),
      filters: [{ key: 'project', label: 'Project', value: m => projectLabel(m.projectId) }, { key: 'owner', label: 'Owner', value: m => person(m.owner) }],
      notes: critOnly ? [{ text: 'Showing only the critical path: if one of these slips, the finish date slips too.', tone: 'at' }] : [],
      panels: () => {
        const plans = projects.map(p => ({ p, m: projectMetrics(p, data.tasks, [], today) })).filter(({ p, m }) => m.totalDays > 0 && !['In approval', 'Closed'].includes(projectHealth(p, m, 10, today)))
          .sort((a, b) => (a.m.progress - plannedPct(a.m)) - (b.m.progress - plannedPct(b.m))).slice(0, 5);
        const until = addDays(today, 30);
        const soon = [
          ...data.milestones.filter(m => m.status !== 'Done' && plannedOf(m) >= today && plannedOf(m) <= until).map(m => ({ id: m.id, date: plannedOf(m), title: m.name, project: m.projectId, event: undefined as ProjectCalendarRecord | undefined })),
          ...ahead.filter(e => e.date <= until).map(e => ({ id: e.id, date: e.date, title: e.title, project: e.projectId, event: e as ProjectCalendarRecord | undefined })),
        ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 7);
        return <>
          <Panel title="Plan used so far" sub="Time gone vs work done" icon="chart" empty={!plans.length && 'No running project has start and end dates yet.'}>
            <Bars items={plans.map(({ p, m }) => ({ key: p.id, label: p.name, share: plannedPct(m) / 100, text: `${plannedPct(m)}% time · ${m.progress}% work`, tone: plannedPct(m) - m.progress >= 10 ? 'cr' : plannedPct(m) > m.progress ? 'at' : 'ok' }))} />
          </Panel>
          <Panel title="Next 30 days" sub="Milestones and review meetings" icon="cal" empty={!soon.length && 'Nothing planned in the next 30 days.'}>
            <Facts items={soon.map(item => [dayText(item.date), <span key={item.id}>{item.title} · {projectLabel(item.project)}
              {item.event && runs(item.project) ? <> <button type="button" className="btn btn-secondary btn-xs" aria-label={`Cancel ${item.title}`} onClick={() => void cancel(item.event!)}>Cancel meeting</button></> : null}</span>])} />
          </Panel>
        </>;
      },
      firstView: calendar ? 'Calendar' : 'Gantt',
      views: [
        { label: 'Gantt', render: (list, open) => {
          const ids = [...new Set(list.map(m => m.projectId))];
          return <TimelineView legend="Bar: the project, with the work done in dark. Grey diamond: baseline. Coloured diamond: forecast or done. Dashed line: today."
            rows={ids.flatMap((id): TimelineRow[] => {
              const p = projects.find(x => x.id === id);
              const m = p && projectMetrics(p, data.tasks, [], today);
              return [
                { id, label: projectLabel(id), sub: p ? `${dayText(p.startDate, false)} to ${dayText(p.endDate)}` : '', start: iso(p?.startDate), end: iso(p?.endDate), tone: 'in', progress: m?.progress },
                ...list.filter(x => x.projectId === id).map(x => ({ id: x.id, label: x.name, sub: `${stage(x)}${critical.has(x.id) ? ' · critical' : ''}`, tone: TONE[stage(x)], marks: dates(x), open: () => open(x) })),
              ];
            })} />;
        } },
        { label: 'Calendar', render: (list, open) => <MonthView items={[
          ...list.filter(plannedOf).map(m => ({ id: m.id, date: plannedOf(m), title: m.name, tone: TONE[stage(m)], open: () => open(m) })),
          ...data.calendar.filter(e => visible.has(e.projectId)).map(e => ({ id: e.id, date: e.date, title: `${e.type}: ${e.title}`, tone: 'nu' as Tone })),
        ]} /> },
      ],
      flow: ['Planned', 'Baseline approved', 'In progress', 'Done'],
      flowStage: m => m.status === 'Done' ? 'Done' : projectOf(m)?.workflowStage === 'in-progress' ? 'In progress' : projectOf(m) && isLocked(projectOf(m)!) ? 'Baseline approved' : 'Planned',
      createLabel: 'Add milestone', onCreate: () => undefined,
      extraButtons: [
        { label: 'Save new baseline', icon: 'layers', disabledReason: unlocked.length ? undefined : 'Every project you manage has an approved baseline. Raise a change request to move it.', form: {
          title: 'Save new baseline', submit: 'Save baseline', sections: [{ legend: 'Baseline', fields: [{ name: 'project', label: 'Project', kind: 'select', options: unlocked, required: true, wide: true }] }],
          hint: () => <p className="fnote">The forecast dates of this project become its baseline. Once work has started, only an approved change request can move it.</p>,
          onSubmit: v => save('milestones', { action: 'baseline', projectId: projectId(v.project) }, 'New baseline saved'),
        } },
        { label: critOnly ? 'Show all milestones' : 'Show critical path', icon: 'route', run: () => setCritOnly(on => !on) },
        { label: 'Plan a review meeting', icon: 'users', disabledReason: mineOpen.length ? undefined : 'Only a project manager can plan meetings.', form: {
          title: 'Plan a review meeting', submit: 'Save meeting', sections: [{ legend: 'Meeting', fields: [
            { name: 'title', label: 'Title', required: true, wide: true }, { name: 'project', label: 'Project', kind: 'select', options: mineOpen, required: true },
            { name: 'date', label: 'Date', kind: 'date', required: true }, { name: 'description', label: 'Agenda', kind: 'textarea', wide: true },
          ] }],
          onSubmit: v => save('workspace', { kind: 'calendar', id: newEventId(), version: 0, record: { title: v.title, date: v.date, type: 'Review', description: v.description, projectId: projectId(v.project) } }, 'Meeting planned'),
        } },
      ],
      form: { title: 'Add milestone', sections: [{ legend: 'Milestone', fields: base }], submit: 'Add milestone', flowNote: 'Planned → Baseline approved → In progress → Done',
        onSubmit: v => save('milestones', { action: 'create', projectId: projectId(v.project), ...fields(v, projectId(v.project)) }, 'Milestone added') },
      edit: {
        title: 'Edit milestone', submit: 'Save changes', sections: [{ legend: 'Milestone', fields: base.filter(f => f.name !== 'project') }],
        values: m => ({ project: projectLabel(m.projectId), name: m.name, owner: person(m.owner), baselineDate: iso(m.baselineDate), dependsOn: byId.get(m.dependsOn)?.name || '', paymentLink: m.paymentLink || 'None' }),
        onSave: (m, v) => save('milestones', { action: 'update', id: m.id, ...fields(v, m.projectId), ...(v.owner === person(m.owner) ? { owner: m.owner } : {}) }, 'Milestone saved'),
      },
      canEdit: mayRun,
      canDelete: m => mayRun(m) && (projectOf(m) && milestonesLocked(projectOf(m)!) ? 'The baseline is approved. Raise a change request instead.' : true),
      onDelete: m => save('milestones', { action: 'delete', id: m.id }, 'Milestone deleted'),
      actions: [
        { label: 'Update forecast', show: mayRun, ask: { title: 'Update forecast', submit: 'Save forecast', initial: m => ({ forecastDate: plannedOf(m) }), fields: [{ name: 'forecastDate', label: 'New forecast date', kind: 'date', required: true }] },
          run: (m, v) => save('milestones', { action: 'forecast', id: m.id, forecastDate: v?.forecastDate }, 'Forecast updated') },
        { label: 'Raise change request', show: m => m.status !== 'Done' && !!projectOf(m) && milestonesLocked(projectOf(m)!), ask: { title: 'Raise change request', submit: 'Submit change', fields: CHANGE_FIELDS,
          initial: m => ({ type: 'Schedule', title: `Move ${m.name}`, cost: '0', days: String(slipOf(m)) }) },
          run: (m, v = {}) => save('change-request', { action: 'create', projectId: m.projectId, ...changeBody(v) }, 'Change submitted for review') },
        { label: 'Mark done', tone: 'primary', show: m => m.status !== 'Done' && (runs(m.projectId) || isMe(m.owner)), ask: { title: 'Mark done', submit: 'Mark done', initial: () => ({ actualDate: today }), fields: [{ name: 'actualDate', label: 'Finished on', kind: 'date', required: true }] },
          run: (m, v) => save('milestones', { action: 'complete', id: m.id, actualDate: v?.actualDate }, 'Milestone done') },
      ],
      ...page.extras<Milestone>(m => m.id, m => m.projectId),
      more: m => [['Waits for', byId.get(m.dependsOn)?.name || 'Nothing'], ['Payment linked', m.paymentLink || 'None'], ...(m.actualDate ? [['Finished on', dayText(m.actualDate)] as [string, string]] : [])],
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, today, critOnly, critical, calendar]);

  return <ProtoV2 label="Schedule & Milestones"><PageV2 key={calendar ? 'calendar' : 'gantt'} config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
