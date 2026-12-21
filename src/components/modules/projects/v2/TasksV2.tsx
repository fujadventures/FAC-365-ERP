'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import Icon from '@/components/proto-v2/icons';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { apiFetch } from '@/lib/api-client';
import { projectWorkspaceUrl } from '@/components/projects/ProjectWorkspacePanels';
import { addWorkingDays, isWorkingDay } from '@/lib/working-days';
import type { CheckLine } from '@/lib/task-checklist';
import { HOME, dayText, isMe, notesFrom, useProjectsV2 } from './shared';

/*
 * Projects · Tasks in the approved design (06-Projects--tasks.html). "My tasks"
 * and Board are views of the same list. Work is recorded through the existing
 * task workspace actions (start, log time, block, mark done, review), which
 * keep the predecessor rule: a task cannot start before the tasks it waits on.
 */

type TaskRow = {
  id: string; projectId: string; project: string; title: string; assignee: string; assigneeUsername?: string;
  startDate?: string; dueDate?: string; progress: number; status: string; stage: string; estimatedHrs: number; actualHrs: number;
  dependsOn: string[]; blocker: string; weekHours: number; remainingHours?: number; expectedFinish?: string;
  canManage: boolean; canReview: boolean; mine: boolean;
};

const TONE: Record<string, Tone> = { 'To do': 'nu', 'In progress': 'in', 'In review': 'at', Blocked: 'cr', Done: 'ok' };
const FLOW = ['To do', 'In progress', 'In review', 'Done'];
const WS = projectWorkspaceUrl;

function weekStart(today: string) {
  const d = new Date(`${today}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7; // Monday
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

/** Checklist section in the drawer (approved mock B3). */
function Checklist({ task, onChanged }: { task: TaskRow; onChanged: () => void }) {
  const [lines, setLines] = useState<CheckLine[]>([]);
  const [templates, setTemplates] = useState<{ id: string; name: string }[]>([]);
  const [item, setItem] = useState('');
  const [error, setError] = useState('');
  const editable = (task.mine || task.canManage) && !['Done', 'In review'].includes(task.stage);
  const load = useCallback(async () => {
    const r = await apiFetch('/api/projects/checklist?task=' + encodeURIComponent(task.id)).catch(() => null);
    const d = r && r.ok ? await r.json() : null;
    if (d) { setLines(d.lines); setTemplates(d.templates); }
  }, [task.id]);
  useEffect(() => { void load(); }, [load]);
  const send = async (body: Record<string, unknown>) => {
    setError('');
    const r = await apiFetch('/api/projects/checklist', { method: 'POST', body: JSON.stringify({ taskId: task.id, ...body }) }).catch(() => null);
    const d = r ? await r.json().catch(() => null) : null;
    if (!r || !r.ok) { setError(d?.error || 'Could not save the checklist.'); return; }
    setLines(d.lines); onChanged();
  };
  const done = lines.filter(l => l.result === 'OK' || l.result === 'N/A').length;
  return (
    <section className="pj-sec" aria-label="Checklist">
      <h4>Checklist{lines.length ? ` · ${done} of ${lines.length} done` : ''}</h4>
      {lines.length ? lines.map(l => (
        <div className="pj-ck" key={l.id}>
          <span>{l.item}</span>
          <span className="seg2" role="group" aria-label={`Result for ${l.item}`}>
            {['OK', 'Not OK', 'N/A'].map(r => (
              <span key={r} role="button" tabIndex={editable ? 0 : -1} aria-pressed={l.result === r} aria-disabled={!editable}
                className={l.result === r ? 'on' : ''} onClick={() => editable && void send({ action: 'mark', lineId: l.id, result: l.result === r ? '' : r })}
                onKeyDown={e => { if (editable && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); void send({ action: 'mark', lineId: l.id, result: l.result === r ? '' : r }); } }}>{r}</span>
            ))}
          </span>
        </div>
      )) : <p className="muted">No checklist on this task.</p>}
      {editable ? (
        <div className="pj-add">
          <input aria-label="New checklist line" placeholder="Add a checklist line" value={item} onChange={e => setItem(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && item.trim()) { void send({ action: 'add', item }); setItem(''); } }} />
          <button className="btn btn-secondary btn-xs" disabled={!item.trim()} onClick={() => { void send({ action: 'add', item }); setItem(''); }}><Icon name="plus" size={15} />Add</button>
          {templates.length ? (
            <select aria-label="Start from a checklist template" value="" onChange={e => { if (e.target.value) void send({ action: 'from-template', templateId: e.target.value }); }}>
              <option value="">From template…</option>
              {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          ) : null}
        </div>
      ) : null}
      {error ? <p className="rnote cr"><Icon name="alert" /><span>{error}</span></p> : null}
      <p className="fnote"><Icon name="info" size={15} />A Not OK line keeps the task from being marked done.</p>
    </section>
  );
}

export default function TasksV2({ initialTab, initialView }: { initialTab?: string; initialView?: string }) {
  const { ctx, user, today, projects, tasks, workspace, staff, post, notice, setNotice } = useProjectsV2();
  const holidays = useMemo(() => (workspace?.calendar ?? []).filter(c => /holiday/i.test(c.type)).map(c => c.date.slice(0, 10)), [workspace]);
  const monday = weekStart(today);

  const rows = useMemo<TaskRow[]>(() => {
    const updates = new Map((workspace?.taskUpdates ?? []).map(u => [u.taskId, u]));
    const reviewable = new Set((workspace?.tasks ?? []).filter(t => t.canReview).map(t => t.id));
    const byId = new Map(tasks.map(t => [t.id, t]));
    return tasks.map(t => {
      const p = projects.find(x => x.id === t.projectId);
      const u = updates.get(t.id);
      const done = ['Done', 'Completed'].includes(String(t.status));
      const stage = done ? 'Done' : t.status === 'Under Review' ? 'In review' : u?.blocker ? 'Blocked' : t.status === 'In Progress' || t.status === 'Delayed' || (u?.startedAt) ? 'In progress' : 'To do';
      const deps = (() => { const d = t.dependencies as unknown; try { const l = typeof d === 'string' ? JSON.parse(d) : d; return Array.isArray(l) ? l : []; } catch { return []; } })() as { taskId: string }[];
      const mine = isMe(user, t.assigneeUsername) || isMe(user, t.assignee);
      return {
        id: t.id, projectId: String(t.projectId), project: String(p?.name || t.projectId), title: String(t.title || t.task || t.id),
        assignee: String(t.assignee || ''), assigneeUsername: String(t.assigneeUsername || ''), startDate: String(t.startDate || ''), dueDate: String(t.dueDate || t.endDate || ''),
        progress: done ? 100 : Math.round(Number(u?.progress ?? t.progress ?? 0)), status: String(t.status || ''), stage,
        estimatedHrs: Number(t.estimatedHrs || 0), actualHrs: Number(t.actualHrs || 0),
        dependsOn: deps.map(d => String(byId.get(d.taskId)?.title || byId.get(d.taskId)?.task || d.taskId)),
        blocker: String(u?.blocker || ''), weekHours: (u?.timeEntries ?? []).filter(e => String(e.date).slice(0, 10) >= monday).reduce((s, e) => s + Number(e.hours || 0), 0),
        remainingHours: u?.remainingHours, expectedFinish: u?.expectedFinish,
        canManage: staff || isMe(user, p?.pm), canReview: reviewable.has(t.id), mine,
      };
    });
  }, [tasks, projects, workspace, user, staff, monday]);

  const act = useCallback((t: TaskRow, action: string, extra: Record<string, unknown> = {}, done?: string) =>
    post(WS, { kind: 'task', id: t.id, action, ...extra }, done), [post]);

  const myProjects = useMemo(() => projects.filter(p => staff || isMe(user, p.pm)), [projects, staff, user]);
  const employees = useMemo(() => ((ctx.employees || []) as unknown as { id: string; name: string; status?: string }[]).filter(e => !e.status || /active/i.test(e.status)), [ctx.employees]);

  const config = useMemo<PageConfig<TaskRow>>(() => ({
    title: 'Tasks',
    purpose: 'Projects · all tasks with who, when and what they wait for. "My tasks" and Board are views of the same list',
    crumb: 'Tasks',
    home: HOME,
    reportSection: 'Projects',
    icon: 'check',
    titleFirst: true,
    initialTab, initialView,
    idOf: t => t.id,
    detailRef: t => t.project,
    detailTitle: t => t.title,
    statusOf: t => t.stage,
    statusTone: TONE,
    flow: FLOW,
    flowAt: t => (t.stage === 'Blocked' ? 'In progress' : t.stage),
    searchText: t => [t.title, t.project, t.assignee, t.blocker].join(' '),
    listTitle: 'Tasks',
    emptyText: 'No tasks yet. Project managers add them with New task.',
    dateOf: t => t.dueDate || undefined,
    columns: [
      { key: 'title', label: 'Task' },
      { key: 'project', label: 'Project' },
      { key: 'assignee', label: 'Assignee', kind: 'person', value: t => t.assignee || '—' },
      { key: 'dueDate', label: 'Due', kind: 'date', value: t => dayText(t.dueDate) },
      { key: 'progress', label: 'Progress', kind: 'progress', value: t => `${t.progress}%` },
      { key: 'stage', label: 'Status', kind: 'status' },
    ],
    kpis: list => {
      const open = list.filter(t => t.stage !== 'Done');
      const sunday = addWorkingDays(monday, 4);
      const week = open.filter(t => t.dueDate && t.dueDate >= today && t.dueDate <= sunday);
      const late = open.filter(t => t.dueDate && t.dueDate < today);
      const blocked = list.filter(t => t.stage === 'Blocked');
      const hours = list.reduce((s, t) => s + t.weekHours, 0);
      const month = today.slice(0, 7);
      const doneMonth = list.filter(t => t.stage === 'Done' && String(t.dueDate || '').startsWith(month));
      return [
        { label: 'Open tasks', value: String(open.length), note: `${list.filter(t => t.mine && t.stage !== 'Done').length} are mine`, tone: 'in', icon: 'list' },
        { label: 'Due this week', value: String(week.length), note: week[0] ? week[0].title : 'Nothing due this week', tone: 'nu', icon: 'cal' },
        { label: 'Overdue', value: String(late.length), note: late[0] ? `${late[0].title} · ${dayText(late[0].dueDate)}` : 'Nothing overdue', tone: late.length ? 'cr' : 'ok', icon: 'alert' },
        { label: 'Blocked', value: String(blocked.length), note: blocked[0] ? blocked[0].blocker.slice(0, 60) : 'Nothing blocked', tone: blocked.length ? 'cr' : 'ok', icon: 'lock', tab: 'Blocked' },
        { label: 'Hours logged this week', value: hours ? String(Math.round(hours * 10) / 10) : '—', note: `Since Monday ${dayText(monday)}`, tone: 'nu', icon: 'clock' },
        { label: 'Done this month', value: String(doneMonth.length), note: 'Tasks due this month and done', tone: 'ok', icon: 'check', tab: 'Done' },
      ];
    },
    tabs: [
      { label: 'My tasks', match: t => t.mine },
      ...['To do', 'In progress', 'In review', 'Blocked', 'Done'].map(s => ({ label: s, match: (t: TaskRow) => t.stage === s })),
    ],
    filters: [
      { key: 'project', label: 'Project', value: t => t.project },
      { key: 'assignee', label: 'Assignee', value: t => t.assignee || 'Unassigned' },
      { key: 'due', label: 'Due', value: t => (!t.dueDate ? 'No due date' : t.dueDate < today ? 'Overdue' : t.dueDate <= addWorkingDays(monday, 4) ? 'This week' : 'Later'), options: ['Overdue', 'This week', 'Later', 'No due date'] },
    ],
    views: [
      { label: 'Table' },
      { label: 'Board', render: (list, open) => (
        <div className="kb" style={{ gridTemplateColumns: 'repeat(5, minmax(200px, 1fr))' }}>
          {['To do', 'In progress', 'In review', 'Blocked', 'Done'].map(col => {
            const items = list.filter(t => t.stage === col);
            return (
              <div className="kcol" key={col}>
                <div className="kh"><b>{col}</b><span>{items.length}</span></div>
                {items.map(t => (
                  <div className="kc" key={t.id} role="button" tabIndex={0} onClick={() => open(t)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(t); } }}>
                    <small>{t.project}</small><b>{t.title}</b>
                    <small>{t.assignee || 'Unassigned'} · {t.dueDate ? dayText(t.dueDate) : 'No due date'}</small>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      ) },
      { label: 'Calendar', render: (list, open) => {
        const first = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
        const lead = (first.getUTCDay() + 6) % 7;
        const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
        const cells = Array.from({ length: Math.ceil((lead + days) / 7) * 7 }, (_, i) => i - lead + 1);
        return (
          <div>
            <div className="calh"><b>{first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</b><span className="sp" /><span className="muted">Tasks by due date</span></div>
            <div className="cg">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <div className="cdh" key={d}>{d}</div>)}
              {cells.map((n, i) => {
                const date = n >= 1 && n <= days ? `${today.slice(0, 7)}-${String(n).padStart(2, '0')}` : '';
                const due = date ? list.filter(t => t.dueDate === date) : [];
                return (
                  <div key={i} className={`cday${!date || !isWorkingDay(date, holidays) ? ' mute' : ''}${date === today ? ' today' : ''}`}>
                    <span>{date ? n : ''}</span>
                    {due.slice(0, 3).map(t => <button key={t.id} className={`ce ${TONE[t.stage] || 'nu'}`} onClick={() => open(t)}>{t.title}</button>)}
                    {due.length > 3 ? <small className="muted">+{due.length - 3} more</small> : null}
                  </div>
                );
              })}
            </div>
          </div>
        );
      } },
      { label: 'Timeline', render: (list, open) => {
        const dated = list.filter(t => t.dueDate);
        if (!dated.length) return <div className="empty"><b>No tasks with due dates</b></div>;
        const startOf = (t: TaskRow) => (t.startDate && t.startDate <= t.dueDate! ? t.startDate : t.dueDate!);
        const t0 = Math.min(...dated.map(t => Date.parse(startOf(t))));
        const t1 = Math.max(...dated.map(t => Date.parse(t.dueDate!))) + 86400000;
        const span = Math.max(86400000, t1 - t0);
        const weeks = Array.from({ length: 6 }, (_, i) => dayText(new Date(t0 + (span * i) / 6).toISOString()).replace(/ \d{4}$/, ''));
        return (
          <div className="pj-gw">
            <div className="pj-gh">Task</div><div className="pj-wk">{weeks.map(w => <i key={w}>{w}</i>)}</div>
            {dated.map(t => {
              const left = ((Date.parse(startOf(t)) - t0) / span) * 100;
              const width = Math.max(1.5, ((Date.parse(t.dueDate!) + 86400000 - Date.parse(startOf(t))) / span) * 100);
              const late = t.stage !== 'Done' && t.dueDate! < today;
              return [
                <div key={t.id + 'l'} className="pj-gl" role="button" tabIndex={0} title={t.dependsOn.length ? `Waits on ${t.dependsOn.join(', ')}` : undefined}
                  onClick={() => open(t)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(t); } }}>{t.title}{t.dependsOn.length ? ` · waits on ${t.dependsOn[0]}` : ''}</div>,
                <div key={t.id + 't'} className="pj-gt"><span className={`pj-gb ${late ? 'cr' : t.stage === 'Done' ? 'ok' : ''}`} style={{ left: `${left}%`, width: `${width}%` }}
                  title={`${dayText(startOf(t))} to ${dayText(t.dueDate)}`} onClick={() => open(t)} /></div>,
              ];
            })}
          </div>
        );
      } },
    ],
    more: t => [
      ['Hours', `${t.actualHrs} logged${t.estimatedHrs ? ` of ${t.estimatedHrs} planned` : ''}${t.remainingHours != null ? ` · ${t.remainingHours} still needed` : ''}`],
      ['Depends on', t.dependsOn.join(', ') || '—'],
      ['Blocked because', t.blocker || '—'],
      ['Time logged this week', t.weekHours ? `${t.weekHours} h` : '—'],
      ['Expected finish', t.expectedFinish ? dayText(t.expectedFinish) : '—'],
    ],
    drawerExtra: t => <Checklist task={t} onChanged={() => setNotice(null)} />,
    actions: [
      { label: 'Start', tone: 'primary', show: t => (t.mine || t.canManage) && t.stage === 'To do' && !!t.assignee, run: t => void act(t, 'start', {}, 'Task started') },
      { label: 'Log time', show: t => (t.mine || t.canManage) && ['In progress', 'Blocked', 'To do'].includes(t.stage) && !!t.assignee,
        ask: { title: 'Log time', submit: 'Log time', note: 'Hours feed the project cost once timesheets are approved (Phase 2).',
          fields: [
            { name: 'hours', label: 'Hours', kind: 'number', required: true },
            { name: 'remainingHours', label: 'Hours still needed', kind: 'number' },
            { name: 'progress', label: '% complete (0–99)', kind: 'number' },
            { name: 'expectedFinish', label: 'Expected finish', kind: 'date' },
            { name: 'text', label: 'What was done', kind: 'textarea' },
          ],
          initial: t => ({ progress: t.progress < 100 ? String(t.progress) : '' }) },
        run: (t, v) => void act(t, 'time', { hours: Number(v?.hours), remainingHours: v?.remainingHours ?? '', progress: v?.progress === undefined || v.progress === '' ? '' : Number(v.progress), expectedFinish: v?.expectedFinish || '', text: v?.text || '' }, 'Time logged') },
      { label: 'Mark blocked', show: t => (t.mine || t.canManage) && ['To do', 'In progress'].includes(t.stage),
        ask: { title: 'Mark blocked', submit: 'Mark blocked', fields: [{ name: 'text', label: 'What is blocking it?', kind: 'textarea', required: true }] },
        run: (t, v) => void act(t, 'block', { text: v?.text || '' }, 'Marked blocked') },
      { label: 'Clear blocker', show: t => (t.mine || t.canManage) && t.stage === 'Blocked', run: t => void act(t, 'clear-blocker', {}, 'Blocker cleared') },
      { label: 'Mark done', tone: 'primary', show: t => (t.mine || t.canManage) && t.stage === 'In progress',
        run: t => void act(t, 'progress', { progress: 100, text: 'Marked done' }, 'Sent for review') },
      { label: 'Accept', tone: 'primary', show: t => t.canReview && t.stage === 'In review', run: t => void act(t, 'approve', {}, 'Task accepted') },
      { label: 'Send back', show: t => t.canReview && t.stage === 'In review',
        ask: { title: 'Send back for rework', submit: 'Send back', fields: [{ name: 'text', label: 'What needs rework?', kind: 'textarea', required: true }] },
        run: (t, v) => void act(t, 'return', { text: v?.text || '' }, 'Sent back for rework') },
    ],
    canEdit: () => false,
    canDelete: () => 'Remove tasks from the project workspace.',
    notes: notesFrom(notice),
    createLabel: 'New task',
    ...(myProjects.length ? {
      onCreate: () => {},
      form: {
        title: 'New task',
        submit: 'Save task',
        flowNote: 'Due dates follow the UAE working week: a date on Saturday or Sunday moves to Monday.',
        sections: [{ legend: 'Task', fields: [
          { name: 'title', label: 'Title', required: true, wide: true },
          { name: 'project', label: 'Project', kind: 'select' as const, options: myProjects.map(p => p.name), required: true },
          { name: 'assignee', label: 'Assignee', kind: 'select' as const, options: employees.map(e => e.name) },
          { name: 'priority', label: 'Priority', kind: 'select' as const, options: ['Low', 'Medium', 'High', 'Critical'] },
          { name: 'dueDate', label: 'Due date', kind: 'date' as const },
          { name: 'estimatedHrs', label: 'Estimated hours', kind: 'number' as const },
          { name: 'dependsOn', label: 'Depends on', kind: 'select' as const, options: rows.filter(r => r.stage !== 'Done' && myProjects.some(p => p.id === r.projectId)).map(r => `${r.title} · ${r.project}`) },
          { name: 'description', label: 'Description', kind: 'textarea' as const, wide: true },
        ] }],
        onSubmit: (v: Record<string, string>) => {
          void (async () => {
            const project = myProjects.find(p => p.name === v.project);
            if (!project) { setNotice({ text: 'Pick a project you manage.', tone: 'cr' }); return; }
            const pred = v.dependsOn ? rows.find(r => `${r.title} · ${r.project}` === v.dependsOn) : undefined;
            if (pred && pred.projectId !== project.id) { setNotice({ text: 'Depends on must be a task in the same project.', tone: 'cr' }); return; }
            const emp = employees.find(e => e.name === v.assignee);
            const due = v.dueDate ? addWorkingDays(v.dueDate, 0, holidays) : '';
            const id = 'TSK-' + crypto.randomUUID();
            const made = await post(WS, {
              kind: 'assignment', id, name: v.title, projectId: project.id, assign: !!emp, assigneeId: emp?.id || '', dueDate: due,
              estimatedHrs: Number(v.estimatedHrs || 0), priority: v.priority || '', description: v.description || '', version: 0,
            }, due && due !== v.dueDate ? `Task saved. The due date moved to ${dayText(due)}, the next working day.` : 'Task saved');
            if (made && pred) await post(WS, { kind: 'task', id, action: 'dependencies', dependencies: [pred.id] }, 'Task saved with its dependency');
          })();
        },
      },
    } : {}),
    onRefresh: () => ctx.refreshProjectTasks?.(),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [rows, myProjects, employees, holidays, notice, initialTab, initialView, today, monday]);

  return (
    <ProtoV2 label="Tasks" theme="projects">
      <PageV2 config={config} rows={rows} />
    </ProtoV2>
  );
}
