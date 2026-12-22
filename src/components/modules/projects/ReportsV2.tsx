'use client';

import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { apiJson } from '@/lib/api-client';
import { projectHealth, projectMetrics } from '@/lib/project-health';
import type { ProjectTaskUpdate } from '@/lib/project-workspace';
import { downloadReportTable, type ReportCell } from '@/lib/report-export';
import type { ProjectTask } from '@/types';
import { changeStage, costImpact, timeImpact, type Change } from './ChangesV2';
import { criticalIds, milestoneStage, plannedOf, slipOf, type Milestone } from './MilestonesV2';
import {
  addDays, average, Bars, CardsView, CLOSE_FIELDS, CLOSE_NOTE, closeBody, dayText, daysBetween, HOME, iso, mayClose, mondayOf, monthName, Panel, plural, stampText, Steps, sum, todayIso, useProjects,
  type Rec, type Values,
} from './shared';

/*
 * Projects · Reports (06-Projects--reports.html). Each report is built from live
 * records when it is run; /api/projects/reports keeps its owner, schedule, format
 * and last run. Nothing is emailed: a scheduled report shows "Due" until it is run.
 */

interface Saved { id: string; name?: string; source?: string; owner?: string; schedule?: string; format?: string; lastRun?: string; lastRunBy?: string; createdBy?: string }
interface Row extends Saved { name: string; source: string; about: string; category: string; schedule: string; format: string }
interface Activity { id: string; projectId: string; user: string; action: string; details: string; date: string }
interface Booking { person: string; projectId: string; from: string; to: string; hours: number }
interface Data { reports: Saved[]; tasks: ProjectTask[]; costs: Rec[]; milestones: Milestone[]; changes: Change[]; activity: Activity[]; bookings: Booking[]; updates: ProjectTaskUpdate[]; settings: Rec }
const EMPTY: Data = { reports: [], tasks: [], costs: [], milestones: [], changes: [], activity: [], bookings: [], updates: [], settings: {} };
const load = async (): Promise<Data> => {
  const table = <T,>(name: string) => apiJson<T[]>('/api/data?table=' + name);
  const [reports, tasks, costs, milestones, changes, activity, time, workspace, settings] = await Promise.all([
    apiJson<{ reports: Saved[] }>('/api/projects/reports'), table<ProjectTask>('project_tasks'), apiJson<{ costs: Rec[] }>('/api/projects/costs'), apiJson<{ milestones: Milestone[] }>('/api/projects/milestones'),
    table<Change>('project_change_requests'), table<Activity>('project_activity'), apiJson<{ bookings: Booking[] }>('/api/projects/timesheets'), apiJson<{ taskUpdates: ProjectTaskUpdate[] }>('/api/projects/workspace'), apiJson<Rec>('/api/projects/settings'),
  ]);
  return { reports: reports.reports, tasks, costs: costs.costs, milestones: milestones.milestones, changes, activity, bookings: time.bookings, updates: workspace.taskUpdates || [], settings };
};

const SCHEDULES = ['On demand', 'Weekly', 'Monthly', 'Quarterly'];
const FORMATS = ['PDF', 'Excel'];
const TONE: Record<string, Tone> = { Ready: 'ok', Due: 'at' };
const EVERY: Record<string, number> = { Weekly: 7, Monthly: 31, Quarterly: 92 };
/** The design's standing reports. */
const STANDING: Row[] = [
  { id: 'portfolio-status', name: 'Monthly portfolio status', source: 'Portfolio status', about: 'Health, money and milestones of every project', category: 'Portfolio', schedule: 'Monthly', format: 'PDF' },
  { id: 'resource-load', name: 'Resource load', source: 'Resource load', about: 'Who is over booked next 8 weeks', category: 'Portfolio', schedule: 'Weekly', format: 'Excel' },
  { id: 'earned-value', name: 'Earned value report', source: 'Earned value', about: 'PV, EV, AC, CPI, SPI and forecast per project', category: 'Money', schedule: 'Weekly', format: 'Excel' },
  { id: 'milestone-slippage', name: 'Milestone slippage', source: 'Milestone slippage', about: 'Baseline vs forecast dates', category: 'Schedule', schedule: 'Weekly', format: 'PDF' },
  { id: 'overdue-tasks', name: 'Overdue tasks', source: 'Overdue tasks', about: 'Open tasks past their due date and who owns them', category: 'Schedule', schedule: 'Weekly', format: 'Excel' },
  { id: 'closeout', name: 'Closeout and lessons learned', source: 'Closeout', about: 'Final cost, handover and lessons learned of closed projects', category: 'Closeout', schedule: 'On demand', format: 'PDF' },
  { id: 'change-log', name: 'Change log', source: 'Change log', about: 'Every change request and its decision', category: 'Audit', schedule: 'Monthly', format: 'Excel' },
  { id: 'activity-trail', name: 'Activity and audit trail', source: 'Activity trail', about: 'Who changed what and when', category: 'Audit', schedule: 'On demand', format: 'Excel' },
];

export default function ReportsV2() {
  const page = useProjects(load, EMPTY);
  const { data, projects, projectLabel, projectId, person, people, save, isMe, manager, runs } = page;
  const today = todayIso();
  const year = today.slice(0, 4);

  const rows = useMemo<Row[]>(() => [
    ...STANDING.map(r => ({ ...r, ...data.reports.find(s => s.id === r.id), name: r.name, source: r.source })),
    ...data.reports.filter(s => s.id.startsWith('RPT-')).map(s => {
      const base = STANDING.find(r => r.source === s.source) || STANDING[0];
      return { ...base, ...s, id: s.id, name: s.name || base.name, source: base.source, schedule: s.schedule || base.schedule, format: s.format || base.format };
    }),
  ], [data.reports]);

  const config = useMemo<PageConfig<Row>>(() => {
    const visible = new Set(projects.map(p => p.id));
    const metrics = new Map(projects.map(p => [p.id, projectMetrics(p, data.tasks, data.costs, today)]));
    const health = (id: string) => { const p = projects.find(x => x.id === id)!; return projectHealth(p, metrics.get(id)!, Number(data.settings.atRiskPct) || 10, today); };
    const milestones = data.milestones.filter(m => visible.has(m.projectId));
    const changes = data.changes.filter(c => visible.has(c.projectId));
    const activity = data.activity.filter(a => visible.has(a.projectId)).sort((a, b) => b.date.localeCompare(a.date));
    const closed = projects.filter(p => p.status === 'Completed');
    const thisYear = closed.filter(p => iso(p.actualEndDate).startsWith(year));
    const finalCost = (p: (typeof projects)[number]) => Number(p.actualFinalCost ?? p.actualBudget ?? 0) || 0;
    const onBudget = thisYear.filter(p => finalCost(p) <= metrics.get(p.id)!.bac);
    const planEnd = (p: (typeof projects)[number]) => iso(p.baselineEndDate || p.endDate);
    const onTime = thisYear.filter(p => iso(p.actualEndDate) <= planEnd(p));
    const lateDays = average(thisYear.map(p => daysBetween(planEnd(p), iso(p.actualEndDate))).filter(Number.isFinite));
    const open = (t: ProjectTask) => !['Done', 'Completed', 'Cancelled'].includes(t.status);
    const stage = (r: Row) => EVERY[r.schedule] && (!r.lastRun || daysBetween(iso(r.lastRun), today) >= EVERY[r.schedule]) ? 'Due' : 'Ready';
    const critical = criticalIds(milestones);

    const build = (source: string): { headers: string[]; rows: ReportCell[][] } => {
      switch (source) {
        case 'Resource load': {
          const weeks = Array.from({ length: 8 }, (_, i) => addDays(mondayOf(today), i * 7));
          const booked = data.bookings.filter(b => visible.has(b.projectId));
          return { headers: ['Person', ...weeks.map(w => dayText(w, false))], rows: [...new Set(booked.map(b => b.person))].map(who => [person(who), ...weeks.map(w => sum(booked.filter(b => b.person === who && iso(b.from) <= addDays(w, 6) && iso(b.to) >= w), b => Number(b.hours)))]) };
        }
        case 'Earned value': return { headers: ['Project', 'Budget', 'PV', 'EV', 'AC', 'CPI', 'SPI', 'Forecast at finish'], rows: projects.map(p => { const m = metrics.get(p.id)!; return [p.name, m.bac, m.pv, m.ev, m.ac, m.ac ? m.cpi : '', m.pv ? m.spi : '', m.ac ? m.eac : '']; }) };
        case 'Milestone slippage': return { headers: ['Milestone', 'Project', 'Baseline', 'Forecast', 'Slip (days)', 'Critical', 'Status'], rows: milestones.map(m => [m.name, projectLabel(m.projectId), dayText(m.baselineDate), dayText(plannedOf(m)), slipOf(m), critical.has(m.id) ? 'Yes' : 'No', milestoneStage(m, today)]) };
        case 'Overdue tasks': return { headers: ['Task', 'Project', 'Assignee', 'Due', 'Days late', 'Progress'], rows: data.tasks.filter(t => visible.has(t.projectId) && open(t) && t.dueDate && iso(t.dueDate) < today).map(t => [t.task || t.title, projectLabel(t.projectId), person(t.assignee), dayText(t.dueDate), daysBetween(iso(t.dueDate), today), `${Number(t.progress) || 0}%`]) };
        case 'Closeout': return { headers: ['Project', 'Closed', 'Budget', 'Final cost', 'Accepted', 'Lessons learned'], rows: closed.map(p => [p.name, dayText(p.actualEndDate), metrics.get(p.id)!.bac, finalCost(p), String(p.acceptanceEvidence || ''), String(p.lessonsLearned || '')]) };
        case 'Change log': return { headers: ['Change', 'Project', 'Type', 'Cost impact', 'Days', 'Raised by', 'Status'], rows: changes.map(c => [String((c as unknown as Rec).title || c.id), projectLabel(c.projectId), String((c as unknown as Rec).type || ''), costImpact(c), timeImpact(c), person((c as unknown as Rec).requestedBy), changeStage(c)]) };
        case 'Activity trail': return { headers: ['When', 'Project', 'Who', 'What', 'Details'], rows: activity.map(a => [stampText(a.date), projectLabel(a.projectId), person(a.user), a.action, a.details || '']) };
        default: return { headers: ['Project', 'Manager', 'Health', 'Progress', 'Budget', 'Paid', 'Next milestone', 'Finish'], rows: projects.map(p => { const m = metrics.get(p.id)!; const next = milestones.filter(x => x.projectId === p.id && x.status !== 'Done').sort((a, b) => plannedOf(a).localeCompare(plannedOf(b)))[0]; return [p.name, person(p.pm), health(p.id), `${m.progress}%`, m.bac, m.ac, next ? `${next.name} · ${dayText(plannedOf(next))}` : '', dayText(p.endDate)]; }) };
      }
    };
    const download = async (r: Row) => {
      const table = build(r.source);
      if (!table.rows.length) return { error: `There is nothing to report yet for ${r.name}.` };
      try {
        await downloadReportTable({ title: r.name, subtitle: `${r.about} · ${dayText(today)}`, orientation: 'landscape', ...table }, r.format === 'Excel' ? 'xlsx' : 'pdf', 'Projects');
        return { message: `${r.format} downloaded` };
      } catch { return { error: 'The report could not be created. Please try again.' }; }
    };
    const runNow = async (r: Row) => { const made = await download(r); return 'error' in made ? made : save('reports', { action: 'run', id: r.id }, 'Report run and downloaded'); };
    const mayChange = (r: Row) => manager || (r.id.startsWith('RPT-') && (isMe(r.createdBy) || isMe(r.owner)));
    const settings: FormField[] = [
      { name: 'owner', label: 'Owner', kind: 'select', options: people }, { name: 'schedule', label: 'Schedule', kind: 'select', options: SCHEDULES, required: true }, { name: 'format', label: 'Format', kind: 'select', options: FORMATS, required: true },
    ];
    const closable = projects.filter(p => mayClose(p) && runs(p.id));

    return {
      title: 'Reports', purpose: 'Projects · portfolio reports, closeout reports with lessons learned, and the full activity trail',
      crumb: 'Reports', home: HOME, icon: 'chart', titleFirst: true,
      idOf: r => r.id, detailRef: r => r.id.startsWith('RPT-') ? r.id : r.category, detailTitle: r => r.name, statusOf: stage, statusTone: TONE, dateOf: () => undefined,
      searchText: r => [r.name, r.about, r.category, person(r.owner), r.schedule, r.format].join(' '),
      listTitle: 'Reports', onRefresh: page.reload,
      columns: [
        { key: 'name', label: 'Report' }, { key: 'about', label: 'About' }, { key: 'owner', label: 'Owner', kind: 'person', value: r => r.owner ? person(r.owner) : 'Projects' }, { key: 'lastRun', label: 'Last run', kind: 'date', value: r => dayText(r.lastRun) },
        { key: 'schedule', label: 'Schedule' }, { key: 'format', label: 'Format' }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const lessons = projects.filter(p => String(p.lessonsLearned || '').trim()).length;
        const scheduled = list.filter(r => EVERY[r.schedule]);
        const due = scheduled.filter(r => stage(r) === 'Due').length;
        const events = activity.filter(a => a.date.startsWith(today.slice(0, 7))).length;
        return [
          { label: `Projects closed · ${year}`, value: String(thisYear.length), note: thisYear.length ? `${thisYear.filter(p => p.lessonsLearned).length} with closeout report` : 'None closed yet', tone: 'ok', icon: 'check', tab: 'Closeout' },
          { label: 'On budget at close', value: thisYear.length ? `${onBudget.length} of ${thisYear.length}` : '—', note: thisYear.length ? 'Final cost against budget' : 'No closed project yet', tone: !thisYear.length ? 'nu' : onBudget.length === thisYear.length ? 'ok' : 'at', icon: 'coins' },
          { label: 'On time at close', value: thisYear.length ? `${onTime.length} of ${thisYear.length}` : '—', note: !thisYear.length ? 'No closed project yet' : lateDays > 0 ? `Average ${plural(Math.round(lateDays), 'day')} late` : 'None late on average', tone: !thisYear.length ? 'nu' : onTime.length === thisYear.length ? 'ok' : 'at', icon: 'clock' },
          { label: 'Lessons learned', value: String(lessons), note: 'Searchable for new projects', tone: 'in', icon: 'book' },
          { label: 'Scheduled reports', value: String(scheduled.length), note: due ? `${due} due to run` : 'All up to date', tone: due ? 'at' : 'ok', icon: 'cal' },
          { label: `Audit events · ${monthName()}`, value: String(events), note: 'Every change kept', tone: 'nu', icon: 'history', tab: 'Audit' },
        ];
      },
      tabs: ['Portfolio', 'Money', 'Schedule', 'Closeout', 'Audit'].map(label => ({ label, match: r => r.category === label })),
      filters: [{ key: 'owner', label: 'Owner', value: r => r.owner ? person(r.owner) : 'Projects' }, { key: 'schedule', label: 'Schedule', value: r => r.schedule }],
      panels: () => {
        const taskIds = new Set(data.tasks.filter(t => visible.has(t.projectId) && !open(t)).map(t => t.id));
        const done = data.updates.filter(u => taskIds.has(u.taskId) && u.completedAt).map(u => iso(u.completedAt).slice(0, 7));
        const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(Date.UTC(Number(year), Number(today.slice(5, 7)) - 6 + i, 1)); return { key: d.toISOString().slice(0, 7), label: d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }) }; })
          .map(m => ({ ...m, n: done.filter(x => x === m.key).length }));
        const most = Math.max(...months.map(m => m.n));
        const mean = average(months.map(m => m.n));
        return <>
          <Panel title="Tasks done per month" sub="Last 6 months" icon="chart" empty={!most && 'No task has been finished in the last 6 months.'}>
            <Bars items={months.map(m => ({ key: m.key, label: m.label, share: m.n / most, text: String(m.n), tone: m.n < mean * 0.75 ? 'at' : 'ok' }))} />
          </Panel>
          <Panel title="Latest activity" sub="Audit trail" icon="history" empty={!activity.length && 'No activity yet.'}>
            <Steps items={activity.slice(0, 6).map(a => ({ key: a.id, date: stampText(a.date).replace(/ \d{4},/, ''), tone: /reject|block|escalat|delet/i.test(a.action) ? 'cr' : /approv|accept|done|complete|close/i.test(a.action) ? 'ok' : 'in', text: `${person(a.user)} · ${a.action}${a.details ? ` · ${a.details.slice(0, 70)}` : ''}` }))} />
          </Panel>
        </>;
      },
      views: [{ label: 'Cards', render: (list, show) => <CardsView rows={list} open={show} face={r => ({ id: r.id, title: r.name, ref: r.category, status: stage(r), tone: TONE[stage(r)], lines: [['Schedule', r.schedule], ['Format', r.format], ['Last run', dayText(r.lastRun)], ['Owner', r.owner ? person(r.owner) : 'Projects']] })} /> }],
      createLabel: 'New report', onCreate: () => undefined,
      extraButtons: [{ label: 'Close a project', icon: 'checks', disabledReason: closable.length ? undefined : 'No running project of yours can be closed now.', form: {
        title: 'Close a project', submit: 'Send for closure', sections: [{ legend: 'Closeout', fields: [{ name: 'project', label: 'Project', kind: 'select', options: closable.map(p => projectLabel(p.id)), required: true, wide: true }, ...CLOSE_FIELDS] }],
        hint: () => <p className="fnote">{CLOSE_NOTE}</p>,
        onSubmit: (v: Values) => { const p = closable.find(x => x.id === projectId(v.project)); return p ? save('review', closeBody(p, v), 'Sent for closure') : { error: 'Choose a project.' }; },
      } }],
      form: { title: 'New report', submit: 'Submit', sections: [{ legend: 'Details', fields: [{ name: 'name', label: 'Report', required: true, wide: true }, { name: 'source', label: 'About', kind: 'select', options: STANDING.map(r => r.source), required: true }, ...settings] }],
        hint: () => <p className="fnote">The last run is filled in when the report is run. Reports are downloaded, not emailed.</p>, onSubmit: v => save('reports', { action: 'create', name: v.name, source: v.source, owner: v.owner, schedule: v.schedule, format: v.format }, 'Report added') },
      edit: { title: 'Edit report', submit: 'Save changes', sections: [{ legend: 'Details', fields: settings }], values: r => ({ owner: r.owner ? person(r.owner) : '', schedule: r.schedule, format: r.format }), onSave: (r, v) => save('reports', { action: 'update', id: r.id, ...v }, 'Report saved') },
      canEdit: mayChange, canDelete: r => r.id.startsWith('RPT-') ? mayChange(r) : 'A standing report cannot be deleted.', onDelete: r => save('reports', { action: 'delete', id: r.id }, 'Report deleted'),
      downloadRow: download,
      actions: [
        { label: 'Run now', tone: 'primary', run: runNow },
        { label: 'Schedule', show: mayChange, ask: { title: 'Schedule', submit: 'Save schedule', initial: r => ({ schedule: r.schedule }), fields: [settings[1]] }, run: (r, v) => save('reports', { action: 'update', id: r.id, schedule: v?.schedule }, 'Schedule saved') },
        { label: 'Download', run: download },
      ],
      ...page.extras<Row>(r => r.id, () => ''),
      more: r => [['Built from', r.source], ['Last run by', r.lastRunBy ? person(r.lastRunBy) : 'Not run yet']],
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, today]);

  return <ProtoV2 label="Projects reports"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
