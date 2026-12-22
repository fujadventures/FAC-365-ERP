'use client';

import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { useERP } from '@/context/ERPContext';
import { inDepartment, normalizeAccess } from '@/lib/access-policy';
import { apiJson } from '@/lib/api-client';
import type { ProjectCapacity } from '@/lib/project-workspace';
import type { ProjectTask } from '@/types';
import { addDays, average, Bars, dayText, goto, HeatView, HOME, iso, mondayOf, monthName, Panel, plural, sum, todayIso, useProjects, type Values } from './shared';

/*
 * Projects · Resources & Timesheets (06-Projects--resources.html).
 * One row per person: weekly bookings and timesheets from /api/projects/timesheets.
 * The working week is 40 hours unless another figure is saved for the person.
 */

interface Booking { id: string; projectId: string; person: string; from: string; to: string; hours: number; role: string }
interface Sheet { id: string; ref: string; projectId: string; taskId: string; person: string; weekStart: string; hours: number; description: string; status: string; reason: string; approvedAt: string }
interface Data { timesheets: Sheet[]; bookings: Booking[]; tasks: ProjectTask[]; capacity: ProjectCapacity[] }
interface Person { id: string; name: string; role: string; week: number; onLeave: boolean; employeeId: string; bookings: Booking[]; sheets: Sheet[] }
const EMPTY: Data = { timesheets: [], bookings: [], tasks: [], capacity: [] };
const load = async (): Promise<Data> => {
  const [time, tasks, workspace] = await Promise.all([
    apiJson<{ timesheets: Sheet[]; bookings: Booking[] }>('/api/projects/timesheets'), apiJson<ProjectTask[]>('/api/data?table=project_tasks'), apiJson<{ capacity: ProjectCapacity[] }>('/api/projects/workspace'),
  ]);
  return { ...time, tasks, capacity: workspace.capacity || [] };
};

const WEEK = 40;
const TONE: Record<string, Tone> = { 'Over booked': 'cr', 'Fully booked': 'at', Available: 'ok' };
const WEEKS_AHEAD = 8;
const tidy = (n: number) => String(Math.round(n * 100) / 100);

export default function ResourcesV2() {
  const { employees } = useERP();
  const page = useProjects(load, EMPTY);
  const { data, projects, projectLabel, openLabels, projectId, person, people, save, isMe, manager, runs } = page;
  const today = todayIso();
  const monday = mondayOf(today);

  const rows = useMemo<Person[]>(() => {
    const key = (who: unknown) => normalizeAccess(person(who));
    const list = new Map<string, Person>();
    const add = (name: string) => {
      const id = normalizeAccess(name);
      if (!id || name === '—' || list.has(id)) return;
      const employee = (employees || []).find(e => normalizeAccess(e.name) === id);
      list.set(id, { id, name, role: employee?.role || '—', week: data.capacity.find(c => c.id === employee?.id)?.hours ?? WEEK, onLeave: normalizeAccess(employee?.status).includes('leave'), employeeId: employee?.id || '',
        bookings: data.bookings.filter(b => key(b.person) === id), sheets: data.timesheets.filter(s => key(s.person) === id) });
    };
    (employees || []).filter(e => ['active', 'on leave'].includes(normalizeAccess(e.status || 'active')) && inDepartment(e, 'Projects', 'Project Management')).forEach(e => add(e.name));
    projects.forEach(p => add(person(p.pm)));
    const open = new Set(projects.map(p => p.id));
    data.tasks.filter(t => open.has(t.projectId) && t.assignee).forEach(t => add(person(t.assignee)));
    data.bookings.forEach(b => add(person(b.person)));
    data.timesheets.forEach(s => add(person(s.person)));
    return [...list.values()].sort((a, b) => a.name.localeCompare(b.name));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, employees]);

  const config = useMemo<PageConfig<Person>>(() => {
    const weeks = Array.from({ length: WEEKS_AHEAD }, (_, i) => addDays(monday, i * 7));
    const bookedIn = (p: Person, week: string) => sum(p.bookings.filter(b => iso(b.from) <= addDays(week, 6) && iso(b.to) >= week), b => Number(b.hours));
    const pct = (p: Person, week = monday) => p.week ? Math.round(bookedIn(p, week) / p.week * 100) : 0;
    const status = (p: Person) => pct(p) > 100 ? 'Over booked' : pct(p) === 100 ? 'Fully booked' : 'Available';
    const thisWeek = (p: Person) => p.sheets.filter(s => iso(s.weekStart) === monday && s.status !== 'Rejected');
    const waiting = (p: Person) => p.sheets.filter(s => s.status === 'Submitted');
    const sheetText = (p: Person) => waiting(p).length ? 'Submitted' : thisWeek(p).some(s => s.status === 'Draft') ? 'Draft' : thisWeek(p).length ? 'Approved' : p.sheets.some(s => s.status === 'Rejected') ? 'Returned' : 'Not started';
    const nextFree = (p: Person) => { for (let i = 0; i < 52; i += 1) { const week = addDays(monday, i * 7); if (bookedIn(p, week) < p.week) return i ? dayText(week) : 'Now'; } return 'After a year'; };
    const projectNames = (p: Person) => [...new Set(p.bookings.filter(b => iso(b.to) >= today).map(b => projectLabel(b.projectId)))].join(', ') || '—';
    const mine = openLabels.filter(label => runs(projectId(label)));
    const taskName = (id: string) => { const t = data.tasks.find(x => x.id === id); return t ? t.task || t.title : 'task'; };
    const tasksOf = (project: string) => data.tasks.filter(t => t.projectId === project && !(t as { isDeleted?: number }).isDeleted);
    /** Two tasks of one project may share a name; the id tells them apart. */
    const taskLabel = (t: ProjectTask) => {
      const name = t.task || t.title;
      return tasksOf(t.projectId).filter(x => (x.task || x.title) === name).length > 1 ? `${name} (${t.id.slice(-6)})` : name;
    };
    const sheetLabel = (s: Sheet) => `${dayText(s.weekStart, false)} · ${taskName(s.taskId)} · ${Number(s.hours)} h`;
    const bookingLabel = (b: Booking) => `${projectLabel(b.projectId)} · ${Number(b.hours)} h a week · to ${dayText(b.to)}`;
    const pick = <X extends { id: string }>(list: X[], label: (x: X) => string, chosen?: string) => (list.find(x => label(x) === chosen) || (list.length === 1 ? list[0] : undefined))?.id;
    const decidable = (p: Person) => isMe(p.name) ? [] : waiting(p).filter(s => runs(s.projectId));
    const rebookable = (p: Person) => p.bookings.filter(b => iso(b.to) >= today && runs(b.projectId));
    const choose = (name: string, label: string, options: string[]): FormField => ({ name, label, kind: 'select', options, required: true });
    const time: FormField[] = [
      choose('project', 'Project', openLabels),
      { name: 'task', label: 'Task', kind: 'select', required: true, optionsOf: v => tasksOf(projectId(v.project)).map(taskLabel) },
      { name: 'weekStart', label: 'Week', kind: 'date', required: true }, { name: 'hours', label: 'Hours in the week', kind: 'number', required: true },
      { name: 'description', label: 'What you did', kind: 'textarea', wide: true },
    ];
    const log = (v: Values, submit: boolean) => {
      const project = projectId(v.project);
      const task = tasksOf(project).find(t => taskLabel(t) === v.task);
      if (!project || !task || !v.weekStart) return { error: 'Choose the project, its task and the week first.' };
      return save('timesheets', { action: 'create', submit, projectId: project, taskId: task.id, weekStart: mondayOf(v.weekStart), hours: v.hours, description: v.description }, submit ? 'Timesheet submitted' : 'Saved as draft');
    };
    const allWaiting = rows.flatMap(decidable);

    return {
      title: 'Resources & Timesheets',
      purpose: 'Projects · who works on what, how full each person is, and weekly timesheets that feed project cost',
      crumb: 'Resources & Timesheets', home: HOME, icon: 'users', titleFirst: true,
      idOf: p => p.id, detailRef: p => p.role, detailTitle: p => p.name, statusOf: status, statusTone: TONE,
      searchText: p => [p.name, p.role, projectNames(p), status(p)].join(' '),
      listTitle: 'People', emptyText: 'No one is on a project yet. Start with Book a person.', onRefresh: page.reload,
      columns: [
        { key: 'name', label: 'Person', kind: 'person' }, { key: 'role', label: 'Role' }, { key: 'projects', label: 'Projects', value: projectNames }, { key: 'booked', label: 'Booked', kind: 'progress', value: p => `${pct(p)}%` },
        { key: 'hours', label: 'Hours this week', kind: 'num', value: p => `${tidy(sum(thisWeek(p), s => Number(s.hours)))} / ${p.week}` }, { key: 'sheet', label: 'Timesheet', value: sheetText },
        { key: 'free', label: 'Next free', value: nextFree }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const over = list.filter(p => status(p) === 'Over booked');
        const here = list.filter(p => !p.onLeave);
        const free = sum(here, p => p.week ? Math.max(0, 1 - bookedIn(p, monday) / p.week) : 0);
        const submitted = list.flatMap(waiting);
        const approved = sum(list.flatMap(p => p.sheets).filter(s => s.status === 'Approved' && iso(s.weekStart).startsWith(today.slice(0, 7))), s => Number(s.hours));
        return [
          { label: 'Team', value: String(list.length), note: list.length - here.length ? `${list.length - here.length} on leave` : 'No one on leave', tone: 'in', icon: 'users', tab: 'All' },
          { label: 'Over booked', value: String(over.length), note: over[0]?.name || 'No one over 100%', tone: over.length ? 'cr' : 'ok', icon: 'alert', tab: 'Over booked' },
          { label: 'Free capacity', value: `${tidy(free)} people`, note: 'This week', tone: 'ok', icon: 'user', tab: 'Available' },
          { label: 'Hours this week', value: tidy(sum(list.flatMap(thisWeek), s => Number(s.hours))), note: `Of ${sum(here, p => p.week)} available`, tone: 'nu', icon: 'clock' },
          { label: 'Timesheets to approve', value: String(submitted.length), note: submitted.length ? `${tidy(sum(submitted, s => Number(s.hours)))} hours waiting` : 'Nothing waiting', tone: submitted.length ? 'at' : 'ok', icon: 'inbox', tab: 'Submitted' },
          // The ERP has no hourly rates for projects, so hours are shown rather than an invented cost.
          { label: `Labour cost · ${monthName()}`, value: '—', note: `${tidy(approved)} approved hours, no hourly rates set`, tone: 'nu', icon: 'coins' },
        ];
      },
      tabs: [{ label: 'Over booked', match: p => status(p) === 'Over booked' }, { label: 'Available', match: p => status(p) === 'Available' }, { label: 'Submitted', match: p => waiting(p).length > 0 }],
      filters: [{ key: 'role', label: 'Role', value: p => p.role }, { key: 'project', label: 'Project', value: p => projectNames(p) }],
      notes: rows.filter(p => status(p) === 'Over booked').slice(0, 2).map(p => ({ tone: 'at' as Tone, text: `${p.name} is booked at ${pct(p)}% this week. Next free: ${nextFree(p)}. Move some work with Rebook.` })),
      panels: list => {
        const load = list.map(p => ({ p, mean: Math.round(average(weeks.map(week => pct(p, week)))) })).filter(x => x.mean > 0).sort((a, b) => b.mean - a.mean).slice(0, 6);
        const hours = new Map<string, number>();
        list.flatMap(thisWeek).filter(s => ['Submitted', 'Approved'].includes(s.status)).forEach(s => hours.set(projectLabel(s.projectId), (hours.get(projectLabel(s.projectId)) || 0) + Number(s.hours)));
        const ranked = [...hours].sort((a, b) => b[1] - a[1]).slice(0, 6);
        return <>
          <Panel title="Booked next 8 weeks" sub="Over 100% means too much work" icon="chart" empty={!load.length && 'No bookings in the next 8 weeks.'}>
            <Bars items={load.map(({ p, mean }) => ({ key: p.id, label: p.name, share: mean / 100, text: `${mean}%`, tone: mean > 100 ? 'cr' : mean >= 90 ? 'at' : 'ok' }))} />
          </Panel>
          <Panel title="Hours by project · this week" sub="Approved and submitted hours" icon="clock" empty={!ranked.length && 'No hours submitted this week yet.'}>
            <Bars items={ranked.map(([label, n]) => ({ label, share: n / ranked[0][1], text: `${tidy(n)} h`, tone: 'in' }))} />
          </Panel>
        </>;
      },
      views: [{ label: 'Heatmap', render: (list, open) => <HeatView columns={weeks.map(week => dayText(week, false))} rows={list.map(p => ({ id: p.id, label: p.name, cells: weeks.map(week => {
        const n = pct(p, week);
        return { text: `${n}%`, tone: n > 100 ? 'cr' : n >= 90 ? 'at' : n > 0 ? 'ok' : '', title: `${p.name}, week of ${dayText(week)}: ${tidy(bookedIn(p, week))} of ${p.week} hours`, open: () => open(p) };
      }) }))} /> }],
      flow: ['Draft', 'Submitted', 'Approved'], flowStage: sheetText,
      createLabel: 'Book a person', onCreate: () => undefined,
      extraButtons: [
        { label: 'Approve timesheets', icon: 'checks', disabledReason: allWaiting.length ? undefined : 'No timesheet is waiting for you.', run: () => goto('/projects/approvals') },
        { label: 'Log my time', icon: 'clock', preset: { weekStart: monday }, form: {
          title: 'Log my time', submit: 'Submit timesheet', sections: [{ legend: 'My week', fields: time }], flowNote: 'Draft → Submitted → Project manager → Approved',
          hint: v => v.weekStart ? <p className="fnote">Week of {dayText(mondayOf(v.weekStart))}, Monday to Sunday.</p> : null, onSubmit: v => log(v, true), onDraft: v => log(v, false),
        } },
      ],
      form: { title: 'Book a person', submit: 'Book', sections: [{ legend: 'Booking', fields: [
        choose('person', 'Person', [...new Set([...people, ...rows.map(p => p.name)])].sort((a, b) => a.localeCompare(b))), choose('project', 'Project', mine), { name: 'from', label: 'From', kind: 'date', required: true }, { name: 'to', label: 'To', kind: 'date', required: true },
        { name: 'hours', label: 'Hours per week', kind: 'number', required: true }, { name: 'role', label: 'Role on project' },
      ] }],
      hint: v => {
        const p = rows.find(x => x.name === v.person);
        if (!mine.length) return <p className="fnote">Only a project manager can book people.</p>;
        return p && v.from && Number(v.hours) ? <p className="fnote">{p.name} would be booked at {Math.round((bookedIn(p, mondayOf(v.from)) + Number(v.hours)) / (p.week || WEEK) * 100)}% in the first week.</p> : null;
      },
      onSubmit: v => save('timesheets', { action: 'book', projectId: projectId(v.project), person: v.person, from: v.from, to: v.to, hours: v.hours, role: v.role }, 'Person booked') },
      edit: { title: 'Edit working week', submit: 'Save', sections: [{ legend: 'Working week', fields: [{ name: 'hours', label: 'Hours available each week', kind: 'number', required: true }] }], values: p => ({ hours: String(p.week) }),
        onSave: (p, v) => save('workspace', { kind: 'capacity', id: p.employeeId, version: data.capacity.find(c => c.id === p.employeeId)?.version || 0, record: { hours: v.hours } }, 'Working week saved') },
      canEdit: p => manager && !!p.employeeId,
      actions: [
        { label: 'Submit timesheet', tone: 'primary', show: p => isMe(p.name) && p.sheets.some(s => ['Draft', 'Rejected'].includes(s.status)), ask: { title: 'Submit timesheet', submit: 'Submit', fields: p => [choose('sheet', 'Timesheet', p.sheets.filter(s => ['Draft', 'Rejected'].includes(s.status)).map(sheetLabel)), { name: 'hours', label: 'Correct the hours (optional)', kind: 'number' }] },
          run: async (p, v) => {
            const id = pick(p.sheets.filter(s => ['Draft', 'Rejected'].includes(s.status)), sheetLabel, v?.sheet);
            if (v?.hours) { const fixed = await save('timesheets', { action: 'update', id, hours: v.hours }); if (fixed.error) return fixed; }
            return save('timesheets', { action: 'submit', id }, 'Timesheet submitted');
          } },
        { label: 'Approve timesheet', tone: 'primary', show: p => decidable(p).length > 0, ask: { title: 'Approve timesheet', submit: 'Approve', initial: p => ({ sheet: sheetLabel(decidable(p)[0]) }), fields: p => [choose('sheet', 'Timesheet', decidable(p).map(sheetLabel))] },
          run: (p, v) => save('timesheets', { action: 'approve', id: pick(decidable(p), sheetLabel, v?.sheet) }, 'Timesheet approved') },
        { label: 'Return', show: p => decidable(p).length > 0, ask: { title: 'Return timesheet', submit: 'Return', initial: p => ({ sheet: sheetLabel(decidable(p)[0]) }), fields: p => [choose('sheet', 'Timesheet', decidable(p).map(sheetLabel)), { name: 'reason', label: 'Reason', kind: 'textarea', required: true }] },
          run: (p, v) => save('timesheets', { action: 'reject', id: pick(decidable(p), sheetLabel, v?.sheet), reason: v?.reason }, 'Timesheet returned') },
        { label: 'Rebook', show: p => rebookable(p).length > 0, ask: { title: 'Rebook', submit: 'Save booking', note: 'Enter the new dates and hours for the chosen booking. 0 hours removes it.',
          initial: p => { const b = rebookable(p)[0]; return { booking: bookingLabel(b), from: iso(b.from), to: iso(b.to), hours: String(b.hours) }; },
          fields: p => [choose('booking', 'Booking', rebookable(p).map(bookingLabel)), { name: 'from', label: 'From', kind: 'date', required: true }, { name: 'to', label: 'To', kind: 'date', required: true }, { name: 'hours', label: 'Hours per week', kind: 'number', required: true }] },
          run: (p, v) => {
            const id = pick(rebookable(p), bookingLabel, v?.booking);
            return Number(v?.hours) === 0 ? save('timesheets', { action: 'unbook', id }, 'Booking removed') : save('timesheets', { action: 'rebook', id, from: v?.from, to: v?.to, hours: v?.hours }, 'Booking changed');
          } },
      ],
      more: p => [
        ...p.bookings.filter(b => iso(b.to) >= today).map((b): [string, string] => [`Booked · ${projectLabel(b.projectId)}`, `${Number(b.hours)} h a week, ${dayText(b.from)} to ${dayText(b.to)}${b.role ? ` · ${b.role}` : ''}`]),
        ...p.sheets.slice(0, 6).map((s): [string, string] => [`Week of ${dayText(s.weekStart)}`, `${Number(s.hours)} h on ${taskName(s.taskId)} · ${s.status === 'Rejected' ? `Returned: ${s.reason || ''}` : s.status}`]),
        ...(p.sheets.length ? [] : [['Timesheets', manager || isMe(p.name) ? 'None yet' : 'Only the person and their managers see hours'] as [string, string]]),
        ['Working week', plural(p.week, 'hour')],
      ],
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, rows, today]);

  return <ProtoV2 label="Resources & Timesheets"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
