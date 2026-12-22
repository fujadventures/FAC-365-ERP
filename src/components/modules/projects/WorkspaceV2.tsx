'use client';

import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { apiJson } from '@/lib/api-client';
import { computeCpm } from '@/lib/project-cpm';
import { plannedPct, projectHealth, projectMetrics } from '@/lib/project-health';
import { parseProjectJson, type ProjectTaskUpdate, type SharedProjectDocument } from '@/lib/project-workspace';
import { downloadReportTable } from '@/lib/report-export';
import type { ProjectTask } from '@/types';
import { milestoneStage, plannedOf, slipOf, type Milestone } from './MilestonesV2';
import {
  addDays, BoardView, CLOSE_FIELDS, CLOSE_NOTE, closeBody, CLOSED, dayText, Facts, goto, HOME, iso, mayClose, money, Panel, plural, short, Steps, TimelineView, todayIso, toneOfRatio,
  useProjects, type CardFace, type Prj, type Rec, type Values,
} from './shared';

/*
 * Projects · Project Workspace (06-Projects--workspace.html): one project on one
 * page, chosen with ?project=. The rows are its deliverables, from
 * /api/projects/deliverables. The approval chain, governance and older records of
 * the project stay on the full project record, linked from "Team and files".
 */

interface Deliverable { id: string; projectId: string; title: string; milestoneId: string; owner: string; due: string; criteria: string; progress: number; status: string; acceptedBy?: string; acceptedDate?: string; returnReason?: string }
interface Data { deliverables: Deliverable[]; milestones: Milestone[]; tasks: ProjectTask[]; costs: Rec[]; documents: SharedProjectDocument[]; updates: ProjectTaskUpdate[]; settings: Rec }
const EMPTY: Data = { deliverables: [], milestones: [], tasks: [], costs: [], documents: [], updates: [], settings: {} };
const load = async (): Promise<Data> => {
  const [deliverables, milestones, tasks, costs, workspace, settings] = await Promise.all([
    apiJson<{ deliverables: Deliverable[] }>('/api/projects/deliverables'), apiJson<{ milestones: Milestone[] }>('/api/projects/milestones'), apiJson<ProjectTask[]>('/api/data?table=project_tasks'),
    apiJson<{ costs: Rec[] }>('/api/projects/costs'), apiJson<{ documents: SharedProjectDocument[]; taskUpdates: ProjectTaskUpdate[] }>('/api/projects/workspace'), apiJson<Rec>('/api/projects/settings'),
  ]);
  return { deliverables: deliverables.deliverables, milestones: milestones.milestones, tasks, costs: costs.costs, documents: workspace.documents || [], updates: workspace.taskUpdates || [], settings };
};

const STAGES = ['Not started', 'In progress', 'For review', 'Accepted'];
const TONE: Record<string, Tone> = { 'Not started': 'nu', 'In progress': 'in', 'For review': 'at', Accepted: 'ok', Late: 'cr' };
const STEP_TONE: Record<string, Tone> = { Done: 'ok', Late: 'cr', 'Due soon': 'at', Upcoming: 'nu' };

export default function WorkspaceV2({ projectId: wanted }: { projectId: string }) {
  const page = useProjects(load, EMPTY);
  const { data, projects, projectLabel, projectId, person, people, save, isMe, runs } = page;
  const today = todayIso();
  // Without ?project= open the running project that finishes first, then any other open one.
  const project = useMemo<Prj | undefined>(() => projects.find(p => p.id === wanted) || (wanted ? undefined
    : [...projects].filter(p => !CLOSED.includes(p.status)).sort((a, b) => Number(b.workflowStage === 'in-progress') - Number(a.workflowStage === 'in-progress') || (iso(a.endDate) || '9').localeCompare(iso(b.endDate) || '9'))[0] || projects[0]),
  [projects, wanted]);
  const id = project?.id || '';
  const rows = useMemo(() => data.deliverables.filter(d => d.projectId === id), [data.deliverables, id]);

  const config = useMemo<PageConfig<Deliverable>>(() => {
    const milestones = data.milestones.filter(m => m.projectId === id).sort((a, b) => iso(a.baselineDate || plannedOf(a)).localeCompare(iso(b.baselineDate || plannedOf(b))));
    const tasks = data.tasks.filter(t => t.projectId === id && !(t as { isDeleted?: number }).isDeleted);
    const costs = data.costs.filter(c => c.projectId === id);
    const m = projectMetrics(project || {}, data.tasks, data.costs, today);
    const health = project ? projectHealth(project, m, Number(data.settings.atRiskPct) || 10, today) : 'Planning';
    const started = !!project && !['In approval', 'Planning'].includes(health);
    const milestoneName = (key: string) => milestones.find(x => x.id === key)?.name || '—';
    const milestoneId = (name: string) => milestones.find(x => x.name === name)?.id || '';
    const stage = (d: Deliverable) => d.status !== 'Accepted' && !!d.due && iso(d.due) < today ? 'Late' : d.status;
    const lead = !!project && runs(id);
    const open = !!project && !CLOSED.includes(project.status);
    const working = (d: Deliverable) => open && (lead || isMe(d.owner));
    const last = milestones.reduce<Milestone | undefined>((far, x) => !far || plannedOf(x) > plannedOf(far) ? x : far, undefined);
    const slip = last ? slipOf(last) : 0;
    const finish = iso(project?.endDate);
    const team = [...new Set([project?.pm, ...(Array.isArray(project?.team) ? project.team : String(project?.team || '').split(',')), ...tasks.map(t => t.assignee), ...rows.map(d => d.owner)]
      .map(who => String(who || '').trim()).filter(Boolean).map(person))];
    const files = [...new Map([...page.projectFiles(id), ...data.documents.filter(d => d.projectId === id)].map(f => [f.id, f])).values()].sort((a, b) => String(b.uploadedAt).localeCompare(String(a.uploadedAt)));
    const latest = (word: RegExp, type = '') => files.find(f => (type && (f as { type?: string }).type === type) || word.test(f.name));
    const fileText = (file?: { name: string; uploadedAt: string }) => file ? `${file.name} · ${dayText(file.uploadedAt, false)}` : 'None yet';
    const linked = tasks.map(t => ({ ...t, dependencies: parseProjectJson(t.dependencies as unknown, []) as ProjectTask['dependencies'] }));
    const hasLinks = linked.some(t => (t.dependencies || []).length);
    const cpm = hasLinks ? computeCpm(linked) : null;
    const chain = cpm ? linked.filter(t => !['Done', 'Completed'].includes(t.status)).map(t => ({ t, spare: Math.round(cpm.byId.get(t.id)?.slack ?? 0) })).sort((a, b) => a.spare - b.spare).slice(0, 6) : [];
    const blocked = data.updates.map(u => ({ u, t: tasks.find(t => t.id === u.taskId) })).filter(x => x.t && x.u.blocker && !['Done', 'Completed'].includes(x.t.status));
    const facts: string[] = [];
    if (started && plannedPct(m) - m.progress >= 5) facts.push(`${project!.name} is ${m.progress}% done but should be ${plannedPct(m)}%.`);
    milestones.filter(x => x.status !== 'Done' && slipOf(x) > 0).slice(0, 2).forEach(x => facts.push(`${x.name} is forecast ${plural(slipOf(x), 'day')} after its baseline.`));
    blocked.slice(0, 1).forEach(({ t, u }) => facts.push(`${t!.task || t!.title} is blocked: ${u.blocker}.`));

    const fields: FormField[] = [
      { name: 'title', label: 'Title', required: true, wide: true }, { name: 'milestone', label: 'Milestone', kind: 'select', options: milestones.map(x => x.name), required: true },
      { name: 'owner', label: 'Owner', kind: 'select', options: people, required: true }, { name: 'due', label: 'Due date', kind: 'date', required: true },
      { name: 'criteria', label: 'Acceptance criteria', kind: 'textarea', required: true, wide: true },
    ];
    const body = (v: Values): Rec => ({ title: v.title, milestoneId: milestoneId(v.milestone), owner: v.owner, due: v.due, criteria: v.criteria });
    const face = (d: Deliverable): CardFace => ({ id: d.id, title: d.title, ref: d.id, status: stage(d), tone: TONE[stage(d)], progress: Number(d.progress) || 0, lines: [['Milestone', milestoneName(d.milestoneId)], ['Owner', person(d.owner)], ['Due', dayText(d.due)]] });
    const print = () => void downloadReportTable({
      title: `Status report ${project?.name || ''}`, subtitle: `${project?.projectNumber || project?.code || id} · ${health} · ${dayText(today)}`, headers: ['Deliverable', 'Milestone', 'Owner', 'Due', 'Progress', 'Status'],
      meta: [{ label: 'Project manager', value: person(project?.pm) }, { label: 'Dates', value: `${dayText(project?.startDate)} to ${dayText(finish)}` }],
      summary: [{ label: 'Progress', value: `${m.progress}% (plan ${plannedPct(m)}%)` }, { label: 'Budget', value: money(m.bac) }, { label: 'Actual cost', value: money(m.ac) }, { label: 'Forecast at finish', value: m.ac > 0 ? money(m.eac) : 'No cost recorded yet' }],
      rows: rows.map(d => [d.title, milestoneName(d.milestoneId), person(d.owner), dayText(d.due), `${Number(d.progress) || 0}%`, stage(d)]),
      notes: [...milestones.map(x => `${x.name}: ${milestoneStage(x, today)}, ${dayText(plannedOf(x))}${slipOf(x) > 0 ? ` (${plural(slipOf(x), 'day')} late)` : ''}`), ...facts],
      signatures: ['Project manager', 'Sponsor'],
    }, 'pdf', 'Projects').catch(() => undefined);

    return {
      title: 'Project Workspace',
      purpose: project ? `${project.name} (${project.projectNumber || project.code || project.id}) · everything about one project on one page: plan, money, team, files` : 'Everything about one project on one page: plan, money, team, files',
      crumb: 'Project Workspace', home: HOME, icon: 'folder', titleFirst: true, panelColumns: 3,
      idOf: d => d.id, detailRef: d => d.id, detailTitle: d => d.title, statusOf: d => d.status, stageOf: stage, statusTone: TONE, dateOf: d => iso(d.due),
      searchText: d => [d.title, d.id, milestoneName(d.milestoneId), person(d.owner), stage(d)].join(' '),
      listTitle: 'Deliverables', onRefresh: page.reload,
      emptyText: !project ? (wanted ? 'This project was not found, or you may not open it.' : 'No project yet. Create one under Projects.') : milestones.length ? 'No deliverables yet. Add the first one with Add deliverable.' : 'Add a milestone under Schedule first, then its deliverables here.',
      columns: [
        { key: 'title', label: 'Deliverable' }, { key: 'milestoneId', label: 'Milestone', value: d => milestoneName(d.milestoneId) }, { key: 'owner', label: 'Owner', kind: 'person', value: d => person(d.owner) },
        { key: 'due', label: 'Due', kind: 'date' }, { key: 'progress', label: 'Progress', kind: 'progress', value: d => `${Number(d.progress) || 0}%` }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: () => {
        const over = m.eac - m.bac;
        const behind = plannedPct(m) - m.progress;
        return [
          { label: 'Progress', value: project ? `${m.progress}%` : '—', note: started ? `Plan says ${plannedPct(m)}% by today` : project ? health : 'No project', tone: !started ? 'nu' : behind >= 10 ? 'cr' : behind > 0 ? 'at' : 'ok', icon: 'chart' },
          { label: 'Planned value (PV)', value: started && m.pv ? short(m.pv) : '—', note: 'Work that should be done', tone: 'in', icon: 'cal' },
          { label: 'Earned value (EV)', value: started && m.bac ? short(m.ev) : '—', note: 'Work really done', tone: started && m.pv ? toneOfRatio(m.spi) : 'nu', icon: 'check' },
          { label: 'Actual cost (AC)', value: m.ac ? short(m.ac) : '—', note: m.ac ? 'Money spent' : 'No payment recorded', tone: m.ac ? toneOfRatio(m.cpi) : 'nu', icon: 'coins' },
          { label: 'Forecast at finish', value: m.ac ? short(m.eac) : '—', note: !m.ac ? 'Needs a first payment' : over > 0 ? `${short(over)} over budget` : 'Within budget', tone: !m.ac ? 'nu' : over > 0 ? 'cr' : 'ok', icon: 'wallet' },
          { label: 'Finish date', value: finish ? dayText(finish) : '—', note: slip > 0 && finish ? `Forecast ${dayText(addDays(finish, slip), false)} · +${plural(slip, 'day')}` : 'On plan', tone: slip > 0 ? 'at' : 'ok', icon: 'flag' },
        ];
      },
      tabs: milestones.map(x => ({ label: x.name, match: d => d.milestoneId === x.id })),
      filters: [{ key: 'owner', label: 'Owner', value: d => person(d.owner) }],
      notes: facts.length ? [{ text: facts.join(' '), tone: 'at' }] : [],
      panels: () => <>
        <Panel title="Milestones" sub="Baseline date and where we are" icon="flag" empty={!milestones.length && 'No milestones yet. Add them under Schedule.'}>
          <Steps items={milestones.map(x => {
            const at = milestoneStage(x, today);
            const days = slipOf(x);
            return { key: x.id, date: dayText(x.baselineDate || plannedOf(x), false), tone: STEP_TONE[at],
              text: [x.name, x.status === 'Done' ? (days > 0 ? `done ${plural(days, 'day')} late` : 'done on time') : days ? `forecast ${dayText(plannedOf(x), false)}` : at === 'Upcoming' ? '' : at.toLowerCase()].filter(Boolean).join(' · ') };
          })} />
        </Panel>
        <Panel title="Critical path" sub="If any of these slip, the finish date slips" icon="route" empty={!chain.length && (hasLinks ? 'Every linked task is done.' : 'Link tasks with "Waits for" under Tasks to see the critical path.')}>
          <Facts items={chain.map(({ t, spare }) => [t.task || t.title, `${plural(spare, 'day')} spare`])} />
        </Panel>
        <Panel title="Team and files" sub={`${team.length} people · ${files.length} files`} icon="users" empty={!project && 'No project chosen.'}>
          <Facts items={[
            ['Project manager', person(project?.pm)], ['Contractor', String(costs.find(c => c.category === 'Contractor' && c.supplier)?.supplier || 'None yet')],
            ['Latest drawing', fileText(latest(/drawing|dwg|layout|plan/i, 'Drawing'))], ['Latest permit', fileText(latest(/permit|noc|licen[cs]e/i))],
            ['More', <span key="more"><a href={'/projects/projects?project=' + encodeURIComponent(id)}>Full project record</a> · <a href={'/projects/documents?project=' + encodeURIComponent(id)}>All files</a></span>],
          ]} />
        </Panel>
      </>,
      views: [
        { label: 'Board', render: (list, show) => <BoardView rows={list} open={show} stages={STAGES} stageOf={d => d.status} face={face} /> },
        { label: 'Timeline', render: (list, show) => <TimelineView legend="Coloured diamond: due date. Dashed line: today." rows={milestones.filter(x => list.some(d => d.milestoneId === x.id)).flatMap(x => [
          { id: x.id, label: x.name, sub: milestoneStage(x, today), tone: 'nu' as Tone, marks: [{ date: plannedOf(x), tone: STEP_TONE[milestoneStage(x, today)], title: `${x.name}: ${dayText(plannedOf(x))}` }] },
          ...list.filter(d => d.milestoneId === x.id).map(d => ({ id: d.id, label: d.title, sub: stage(d), tone: TONE[stage(d)], marks: [{ date: iso(d.due), tone: TONE[stage(d)], title: `${d.title}: ${dayText(d.due)}` }], open: () => show(d) })),
        ])} /> },
      ],
      flow: STAGES, flowStage: d => d.status,
      ...(lead && open && milestones.length ? { createLabel: 'Add deliverable', onCreate: () => undefined } : {}),
      extraButtons: [
        { label: 'Switch project', icon: 'folder', disabledReason: projects.length > 1 ? undefined : 'There is no other project.', preset: { project: projectLabel(id) } as Values, form: {
          title: 'Switch project', submit: 'Open workspace', sections: [{ legend: 'Project', fields: [{ name: 'project', label: 'Project', kind: 'select', required: true, wide: true, options: projects.map(p => projectLabel(p.id)).sort((a, b) => a.localeCompare(b)) }] }],
          onSubmit: v => { goto('/projects/workspace?project=' + encodeURIComponent(projectId(v.project))); return { message: `Opened ${v.project}` }; },
        } },
        { label: 'Print status report', icon: 'printer', run: print, disabledReason: project ? undefined : 'There is no project to print.' },
        ...(project && mayClose(project) && lead ? [{ label: 'Close project', icon: 'checks' as const, preset: { finalDeliverables: project.finalDeliverables || project.deliverables || '' } as Values, form: {
          title: 'Close project', submit: 'Send for closure', sections: [{ legend: 'Closeout', fields: CLOSE_FIELDS }], hint: () => <p className="fnote">{CLOSE_NOTE}</p>,
          onSubmit: (v: Values) => save('review', closeBody(project, v), 'Sent for closure'),
        } }] : []),
        ...(lead && open && milestones.length ? [] : [{ label: 'Add deliverable', icon: 'plus' as const, disabledReason: !project ? 'Create a project first.' : !open ? 'This project is closed.' : !lead ? 'Only the project manager can add deliverables.' : 'Add a milestone under Schedule first.' }]),
      ],
      form: { title: 'Add deliverable', submit: 'Add deliverable', sections: [{ legend: 'Deliverable', fields: [...fields, { name: 'files', label: 'Files', kind: 'file', wide: true }] }], flowNote: 'Not started → In progress → For review → Accepted',
        onSubmit: v => save('deliverables', { action: 'create', projectId: id, ...body(v), files: v.files }, 'Deliverable added') },
      edit: {
        title: 'Edit deliverable', submit: 'Save changes', sections: [{ legend: 'Deliverable', fields }],
        values: d => ({ title: d.title, milestone: milestoneName(d.milestoneId), owner: person(d.owner), due: iso(d.due), criteria: d.criteria || '' }),
        onSave: (d, v) => save('deliverables', { action: 'update', id: d.id, ...body(v), ...(v.owner === person(d.owner) ? { owner: d.owner } : {}) }, 'Deliverable saved'),
      },
      canEdit: d => lead && open && d.status !== 'Accepted',
      actions: [
        { label: 'Update progress', show: d => working(d) && ['Not started', 'In progress'].includes(d.status), ask: { title: 'Update progress', submit: 'Save progress', initial: d => ({ progress: String(Number(d.progress) || 0) }), fields: [{ name: 'progress', label: 'Progress (%)', kind: 'number', required: true }] },
          run: (d, v) => save('deliverables', { action: 'progress', id: d.id, progress: Number(v?.progress) }, 'Progress saved') },
        { label: 'Send for review', tone: 'primary', show: d => working(d) && d.status === 'In progress', run: d => save('deliverables', { action: 'review', id: d.id }, 'Sent for review') },
        { label: 'Accept', tone: 'primary', show: d => open && lead && d.status === 'For review' && !isMe(d.owner), run: d => save('deliverables', { action: 'accept', id: d.id }, 'Deliverable accepted') },
        { label: 'Return', show: d => open && lead && d.status === 'For review', ask: { title: 'Return', submit: 'Return', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] },
          run: (d, v) => save('deliverables', { action: 'return', id: d.id, reason: v?.reason }, 'Deliverable returned') },
      ],
      ...page.extras<Deliverable>(d => d.id, d => d.projectId),
      more: d => [['Acceptance criteria', d.criteria || '—'], ...(d.returnReason && d.status !== 'Accepted' ? [['Returned because', d.returnReason] as [string, string]] : []), ...(d.acceptedBy ? [['Accepted', `${person(d.acceptedBy)} · ${dayText(d.acceptedDate)}`] as [string, string]] : [])],
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, rows, id, today]);

  return <ProtoV2 label="Project Workspace"><PageV2 key={id} config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
