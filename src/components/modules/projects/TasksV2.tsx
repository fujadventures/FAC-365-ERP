'use client';

import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { FormField, FormSection, PageConfig, Tone } from '@/components/proto-v2/types';
import { useERP } from '@/context/ERPContext';
import { normalizeAccess } from '@/lib/access-policy';
import { apiJson } from '@/lib/api-client';
import type { ProjectTaskUpdate } from '@/lib/project-workspace';
import type { ProjectTask } from '@/types';
import {
  act, addDays, BoardView, dayText, daysBetween, HOME, iso, mondayOf, MonthView, plural, PRIORITIES, stampText, sum, todayIso, useProjects,
  type CardFace, type Rec, type Values,
} from './shared';

/* Projects · Tasks (06-Projects--tasks.html), over /api/projects/workspace. "My tasks" and Board are views of the same list. */

type Task = ProjectTask & { deliverableId?: string; isDeleted?: number };
interface Data { tasks: Task[]; updates: (ProjectTaskUpdate & { version?: number })[]; timesheets: Rec[]; bookings: Rec[]; deliverables: Rec[] }
const EMPTY: Data = { tasks: [], updates: [], timesheets: [], bookings: [], deliverables: [] };
const load = async (): Promise<Data> => {
  const [tasks, workspace, time, deliverables] = await Promise.all([
    apiJson<Task[]>('/api/data?table=project_tasks'), apiJson<{ taskUpdates: Data['updates'] }>('/api/projects/workspace'),
    apiJson<{ timesheets: Rec[]; bookings: Rec[] }>('/api/projects/timesheets'), apiJson<{ deliverables: Rec[] }>('/api/projects/deliverables'),
  ]);
  return { tasks, updates: workspace.taskUpdates || [], timesheets: time.timesheets, bookings: time.bookings, deliverables: deliverables.deliverables };
};

const STAGES = ['To do', 'In progress', 'In review', 'Blocked', 'Done'];
const TONE: Record<string, Tone> = { 'To do': 'nu', 'In progress': 'in', 'In review': 'at', Blocked: 'cr', Done: 'ok' };
const REASON: FormField[] = [{ name: 'text', label: 'Reason', kind: 'textarea', required: true }];
const uuid = () => {
  const hex = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20)}`;
};
const linksOf = (t: Task): { taskId: string; type: string }[] => {
  const raw: unknown = t.dependencies;
  try { const list = typeof raw === 'string' ? JSON.parse(raw) : raw; return Array.isArray(list) ? list : []; } catch { return []; }
};

export default function TasksV2({ mine = false }: { mine?: boolean }) {
  const { employees, currentUser } = useERP();
  const page = useProjects(load, EMPTY);
  const { data, projects, projectLabel, openLabels, projectId, person, people, save, isMe, runs } = page;
  const today = todayIso();

  const rows = useMemo(() => {
    const visible = new Set(projects.map(p => p.id));
    return data.tasks.filter(t => !t.isDeleted && visible.has(t.projectId));
  }, [data.tasks, projects]);

  const config = useMemo<PageConfig<Task>>(() => {
    const updates = new Map(data.updates.map(u => [u.taskId, u]));
    const byId = new Map(rows.map(t => [t.id, t]));
    const nameOf = (t: Task) => t.task || t.title || t.id;
    const stage = (t: Task) => ['Done', 'Completed'].includes(t.status) ? 'Done' : updates.get(t.id)?.blocker ? 'Blocked'
      : ['Under Review', 'In Review'].includes(t.status) ? 'In review' : ['In Progress', 'Delayed'].includes(t.status) ? 'In progress' : 'To do';
    const open = (t: Task) => stage(t) !== 'Done';
    const own = (t: Task) => isMe(t.assignee);
    const progress = (t: Task) => stage(t) === 'Done' ? 100 : Number(t.progress) || 0;
    const late = (t: Task) => open(t) && !!t.dueDate && iso(t.dueDate) < today;
    const monday = mondayOf(today);
    const sunday = addDays(monday, 6);
    const run = (t: Task, action: string, message: string, extra: Rec = {}) => save('workspace', { kind: 'task', id: t.id, action, ...extra }, message);
    const taskLabels = (project: string, except = '') => rows.filter(t => t.projectId === project && t.id !== except).map(nameOf);
    const taskByLabel = (project: string, label: string) => rows.find(t => t.projectId === project && nameOf(t) === label);
    const deliverables = (project: string) => data.deliverables.filter(d => d.projectId === project).map(d => String(d.title));
    const me = person(currentUser?.username);

    const assignment = (v: Values, prior?: Task): Rec => {
      const project = projectId(v.project);
      const self = isMe(v.assignee) || v.assignee === me;
      const employee = (employees || []).find(e => e.name === v.assignee && normalizeAccess(e.status || 'active') === 'active');
      return {
        kind: 'assignment', id: prior?.id || 'TSK-' + uuid(), ...(prior ? { edit: true, version: Number(prior.assignmentVersion || 0) } : {}),
        name: v.task, projectId: project, description: v.description, priority: v.priority, startDate: v.startDate, dueDate: v.dueDate, estimatedHrs: v.estimatedHrs || 0,
        parentTaskId: prior?.parentTaskId || '', deliverableId: data.deliverables.find(d => d.projectId === project && d.title === v.deliverable)?.id || '',
        assign: !!v.assignee && !self, assignSelf: self, assigneeId: self ? '' : employee?.id || '', addToTeam: !!v.assignee && !self,
      };
    };
    /** The task first, then what waits on it: the predecessor and the files. */
    const store = async (v: Values, prior?: Task) => {
      const body = assignment(v, prior);
      const saved = await act('workspace', body);
      if (saved.error) return { error: saved.error };
      const id = String(body.id);
      const before = prior ? linksOf(prior).map(link => link.taskId) : [];
      const wanted = v.dependsOn ? taskByLabel(String(body.projectId), v.dependsOn)?.id : '';
      const next = v.dependsOn === (before[0] && byId.get(before[0]) ? nameOf(byId.get(before[0])!) : '') ? before : wanted ? [wanted] : [];
      const problems: string[] = [];
      if (next.join() !== before.join()) problems.push((await act('workspace', { kind: 'task', id, action: 'dependencies', dependencies: next })).error || '');
      if (v.files && v.files !== '[]') problems.push((await act('records', { action: 'attach', recordId: id, projectId: body.projectId, files: v.files })).error || '');
      await page.reload();
      const problem = problems.find(Boolean);
      return { message: problem ? `Task saved, but: ${problem}` : prior ? 'Task saved' : 'Task created' };
    };
    const sections: FormSection[] = [{ legend: 'Task', fields: [
      { name: 'task', label: 'Title', required: true, wide: true },
      { name: 'project', label: 'Project', kind: 'select', options: openLabels, required: true },
      { name: 'deliverable', label: 'Deliverable', kind: 'select', optionsOf: v => deliverables(projectId(v.project)) },
      { name: 'assignee', label: 'Assignee', kind: 'select', options: [...new Set([me, ...people])].filter(name => name !== '—'), required: true },
      { name: 'priority', label: 'Priority', kind: 'select', options: PRIORITIES, required: true },
      { name: 'startDate', label: 'Start date', kind: 'date', required: true },
      { name: 'dueDate', label: 'Due date', kind: 'date', required: true },
      { name: 'estimatedHrs', label: 'Estimated hours', kind: 'number' },
      { name: 'dependsOn', label: 'Depends on', kind: 'select', optionsOf: v => taskLabels(projectId(v.project)).filter(label => label !== v.task) },
      { name: 'description', label: 'Description', kind: 'textarea', wide: true },
      { name: 'files', label: 'Files', kind: 'file', wide: true },
    ] }];
    const TIME: FormField[] = [
      { name: 'hours', label: 'Hours (up to 24)', kind: 'number', required: true },
      { name: 'text', label: 'What you did', kind: 'textarea', required: true, wide: true },
    ];
    const canLog = (t: Task) => own(t) && ['To do', 'In progress', 'Blocked'].includes(stage(t));
    const face = (t: Task): CardFace => ({ id: t.id, title: nameOf(t), status: stage(t), tone: TONE[stage(t)], progress: progress(t),
      lines: [['Project', projectLabel(t.projectId)], ['Assignee', person(t.assignee)], ['Due', dayText(t.dueDate)]] });
    const notes = page.extras<Task>(t => t.id, t => t.projectId);
    const working = (t: Task) => own(t) || runs(t.projectId);

    return {
      title: 'Tasks',
      purpose: 'Projects · all tasks with who, when and what they wait for. "My tasks" and Board are views of the same list',
      crumb: 'Tasks', home: HOME, icon: 'check', titleFirst: true,
      idOf: t => t.id, detailRef: t => projectLabel(t.projectId), detailTitle: nameOf, statusOf: t => t.status, stageOf: stage, statusTone: TONE,
      dateOf: t => iso(t.dueDate), searchText: t => [nameOf(t), projectLabel(t.projectId), person(t.assignee), stage(t), t.description].join(' '),
      emptyText: 'No tasks yet. Add the first one with New task.', onRefresh: page.reload, firstTab: mine ? 'My tasks' : undefined,
      columns: [
        { key: 'task', label: 'Task', value: nameOf }, { key: 'projectId', label: 'Project', value: t => projectLabel(t.projectId) },
        { key: 'assignee', label: 'Assignee', kind: 'person', value: t => person(t.assignee) }, { key: 'dueDate', label: 'Due', kind: 'date' },
        { key: 'progress', label: 'Progress', kind: 'progress', value: t => `${progress(t)}%` }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const active = list.filter(open);
        const due = active.filter(t => iso(t.dueDate) >= monday && iso(t.dueDate) <= sunday);
        const overdue = active.filter(late).sort((a, b) => iso(a.dueDate).localeCompare(iso(b.dueDate)));
        const blocked = active.filter(t => stage(t) === 'Blocked');
        const ids = new Set(list.map(t => t.id));
        const hours = sum(data.updates.filter(u => ids.has(u.taskId)).flatMap(u => u.timeEntries || []).filter(e => iso(e.date) >= monday && iso(e.date) <= sunday), e => Number(e.hours))
          + sum(data.timesheets.filter(s => iso(s.weekStart) === monday && s.status !== 'Rejected'), s => Number(s.hours));
        const planned = sum(data.bookings.filter(b => iso(b.from) <= sunday && iso(b.to) >= monday), b => Number(b.hours));
        const finished = (from: string) => list.filter(t => iso(updates.get(t.id)?.completedAt).startsWith(from)).length;
        const done = finished(today.slice(0, 7));
        const change = done - finished(addDays(today.slice(0, 7) + '-01', -1).slice(0, 7));
        return [
          { label: 'Open tasks', value: String(active.length), note: `Across ${plural(new Set(active.map(t => t.projectId)).size, 'project')}`, tone: 'in', icon: 'check', tab: 'All' },
          { label: 'Due this week', value: String(due.length), note: due.filter(own).length ? `${due.filter(own).length} are mine` : 'None are mine', tone: due.length ? 'at' : 'ok', icon: 'cal' },
          { label: 'Overdue', value: String(overdue.length), note: overdue[0] ? `Oldest ${plural(daysBetween(iso(overdue[0].dueDate), today), 'day')}` : 'Nothing late', tone: overdue.length ? 'cr' : 'ok', icon: 'alert' },
          { label: 'Blocked', value: String(blocked.length), note: blocked[0] ? nameOf(blocked[0]) : 'Nothing blocked', tone: blocked.length ? 'cr' : 'ok', icon: 'lock', tab: 'Blocked' },
          { label: 'Hours logged this week', value: String(Math.round(hours * 10) / 10), note: planned ? `Of ${Math.round(planned)} planned` : 'No bookings this week', tone: 'nu', icon: 'clock' },
          { label: 'Done this month', value: String(done), note: change ? `${change > 0 ? '+' : ''}${change} vs last month` : 'Same as last month', tone: 'ok', icon: 'checks', tab: 'Done' },
        ];
      },
      tabs: [{ label: 'My tasks', match: own }, ...STAGES.map(label => ({ label, match: (t: Task) => stage(t) === label }))],
      filters: [
        { key: 'project', label: 'Project', value: t => projectLabel(t.projectId) },
        { key: 'assignee', label: 'Assignee', value: t => person(t.assignee) },
        { key: 'due', label: 'Due', value: t => !open(t) ? 'Done' : !t.dueDate ? 'No date' : late(t) ? 'Overdue' : iso(t.dueDate) <= sunday ? 'This week' : iso(t.dueDate) <= addDays(sunday, 7) ? 'Next week' : 'Later' },
      ],
      views: [
        { label: 'Board', render: (list, show) => <BoardView rows={list} open={show} stages={STAGES} stageOf={stage} face={face} /> },
        { label: 'Calendar', render: (list, show) => <MonthView items={list.filter(t => t.dueDate).map(t => ({ id: t.id, date: iso(t.dueDate), title: nameOf(t), tone: late(t) ? 'cr' : TONE[stage(t)], open: () => show(t) }))} /> },
      ],
      flow: ['To do', 'In progress', 'In review', 'Done'],
      flowStage: t => stage(t) === 'Blocked' ? Number(t.progress) ? 'In progress' : 'To do' : stage(t),
      createLabel: 'New task', onCreate: () => undefined,
      extraButtons: [{ label: 'Log time', icon: 'clock', disabledReason: rows.some(canLog) ? undefined : 'You have no open tasks to log time on.', form: {
        title: 'Log time', submit: 'Log time',
        sections: [{ legend: 'My time today', fields: [{ name: 'on', label: 'Task', kind: 'select', required: true, wide: true, options: rows.filter(canLog).map(t => `${nameOf(t)} · ${projectLabel(t.projectId)}`) }, ...TIME] }],
        onSubmit: v => {
          const task = rows.filter(canLog).find(t => `${nameOf(t)} · ${projectLabel(t.projectId)}` === v.on);
          return task ? run(task, 'time', 'Time logged', { hours: v.hours, text: v.text }) : { error: 'Choose one of your open tasks.' };
        },
      } }],
      form: { title: 'New task', sections, submit: 'Create task', flowNote: 'To do → In progress → In review → Done', onSubmit: v => store(v) },
      edit: {
        title: 'Edit task', submit: 'Save changes', sections,
        values: t => {
          const first = linksOf(t)[0];
          return { task: nameOf(t), project: projectLabel(t.projectId), deliverable: String(data.deliverables.find(d => d.id === t.deliverableId)?.title || ''), assignee: t.assignee ? person(t.assignee) : '', priority: t.priority || '',
            startDate: iso(t.startDate), dueDate: iso(t.dueDate), estimatedHrs: t.estimatedHrs ? String(t.estimatedHrs) : '', dependsOn: first && byId.get(first.taskId) ? nameOf(byId.get(first.taskId)!) : '', description: t.description || '' };
        },
        onSave: (t, v) => projectId(v.project) === t.projectId ? store(v, t) : { error: 'A task stays in its project. Create a new task in the other project.' },
      },
      canEdit: t => open(t) && runs(t.projectId),
      canDelete: t => runs(t.projectId) && (Number(t.progress) || Number(t.actualHrs) ? 'Work is recorded on this task, so it stays in the history.' : true),
      onDelete: t => save('workspace', { kind: 'task-remove', id: t.id }, 'Task deleted'),
      actions: [
        { label: 'Start', tone: 'primary', show: t => stage(t) === 'To do' && working(t), run: t => run(t, 'start', 'Task started') },
        { label: 'Update progress', show: t => stage(t) === 'In progress' && working(t),
          ask: { title: 'Update progress', submit: 'Save progress', initial: t => ({ progress: String(Number(t.progress) || 0) }), fields: [{ name: 'progress', label: 'Progress (%)', kind: 'number', required: true }, { name: 'text', label: 'What changed', kind: 'textarea' }] },
          run: (t, v) => run(t, 'progress', 'Progress saved', { progress: Number(v?.progress), text: v?.text }) },
        { label: 'Log time', show: canLog, ask: { title: 'Log time', submit: 'Log time', fields: TIME }, run: (t, v) => run(t, 'time', 'Time logged', { hours: v?.hours, text: v?.text }) },
        { label: 'Mark blocked', show: t => ['To do', 'In progress'].includes(stage(t)) && working(t) && !!t.assignee, ask: { title: 'What is blocking it?', submit: 'Mark blocked', fields: REASON }, run: (t, v) => run(t, 'block', 'Marked as blocked', { text: v?.text }) },
        { label: 'Clear blocker', tone: 'primary', show: t => stage(t) === 'Blocked' && working(t), run: t => run(t, 'clear-blocker', 'Blocker cleared') },
        { label: 'Mark done', tone: 'primary', show: t => stage(t) === 'In progress' && working(t), run: t => run(t, 'progress', 'Sent for review', { progress: 100 }) },
        { label: 'Approve', tone: 'primary', show: t => stage(t) === 'In review' && runs(t.projectId), run: t => run(t, 'approve', 'Task done') },
        { label: 'Return', show: t => stage(t) === 'In review' && runs(t.projectId), ask: { title: 'Return for rework', submit: 'Return', fields: REASON }, run: (t, v) => run(t, 'return', 'Returned for rework', { text: v?.text }) },
      ],
      documents: notes.documents, onAttach: notes.onAttach,
      comments: t => [...(updates.get(t.id)?.comments || []).map(c => ({ who: person(c.user), when: stampText(c.date), text: c.text })), ...notes.comments(t)],
      onComment: (t, text) => run(t, 'comment', 'Comment posted', { text }),
      history: t => [
        ...(updates.get(t.id)?.dailyUpdates || []).map(u => ({ title: u.text, meta: stampText(u.date), at: u.date })),
        ...(updates.get(t.id)?.timeEntries || []).map(e => ({ title: `${e.hours} h · ${e.note}`, meta: `${person(e.user)} · ${stampText(e.date)}`, at: e.date })),
      ].sort((a, b) => b.at.localeCompare(a.at)).map(({ title, meta }) => ({ title, meta })).concat(notes.history(t)),
      more: t => [
        ['Priority', t.priority || '—'], ['Start', dayText(t.startDate)], ['Estimated hours', t.estimatedHrs ? String(t.estimatedHrs) : '—'], ['Hours logged', String(Number(t.actualHrs) || 0)],
        ['Deliverable', String(data.deliverables.find(d => d.id === t.deliverableId)?.title || '—')],
        ['Waits for', linksOf(t).map(link => byId.get(link.taskId)).filter((x): x is Task => !!x).map(x => `${nameOf(x)} (${stage(x)})`).join(', ') || 'Nothing'],
        ...(updates.get(t.id)?.blocker ? [['Blocked by', updates.get(t.id)!.blocker] as [string, string]] : []), ['Description', t.description || '—'],
      ],
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, rows, employees, currentUser, today, mine]);

  return <ProtoV2 label="Tasks"><PageV2 key={mine ? 'mine' : 'all'} config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
