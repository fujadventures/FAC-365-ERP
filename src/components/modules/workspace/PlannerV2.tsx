'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { useERP } from '@/context/ERPContext';
import { canOpen } from '@/lib/can-open';
import { isTaskManager, TASK_PRIORITIES, TASK_RECURRENCES, actorOf } from '@/lib/my-tasks';
import { useRouteSegment } from '@/lib/use-module-view';
import { navigateTo } from '@/lib/erp-routes';
import type { FeedItem } from '@/lib/workspace-server';
import { workCounts, workStage } from '@/lib/workspace-rules';
import { BoardView, dayText, daysBetween, goto, Panel, plural, stampText, Steps, todayIso, type Values } from '../projects/shared';
import { HOME, useTaskReminders, useWorkspace } from './useWorkspace';

/* My workspace · My Tasks (02-My-workspace--planner.html). Every line stays in its own register; only My Tasks lines change here. */

interface Meeting { id: string; title: string; time: string; location: string }
const EMPTY = { today: todayIso(), items: [] as FeedItem[], meetings: [] as Meeting[] };
const TONE: Record<string, Tone> = { Overdue: 'cr', 'Due today': 'at', 'To do': 'nu', 'In progress': 'in', Waiting: 'at', Done: 'ok' };
const STAGES = ['Overdue', 'Due today', 'To do', 'In progress', 'Waiting', 'Done'];
const FIELDS: FormField[] = [
  { name: 'title', label: 'Task', required: true, wide: true }, { name: 'dueDate', label: 'Due', kind: 'date', required: true },
  { name: 'priority', label: 'Priority', kind: 'select', options: TASK_PRIORITIES, required: true }, { name: 'recurrence', label: 'Repeat', kind: 'select', options: TASK_RECURRENCES }, { name: 'description', label: 'Notes', kind: 'textarea', wide: true },
];
const longDay = (date: string) => new Date(date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });

export default function PlannerV2() {
  const page = useWorkspace('planner', EMPTY);
  useTaskReminders();
  const { currentUser } = useERP();
  const { params } = useRouteSegment('planner');
  const fresh = params.has('new');
  const { data, send } = page;
  const { today, items, meetings } = data;

  const config = useMemo<PageConfig<FeedItem>>(() => {
    const manager = !!currentUser && isTaskManager(actorOf(currentUser));
    const stage = (t: FeedItem) => workStage(t, today);
    const open = (t: FeedItem) => t.state !== 'Done';
    const at = (label: string) => (t: FeedItem) => stage(t) === label;
    const reach = (t: FeedItem) => !t.task && canOpen(currentUser, t.url);
    const url = (t: FeedItem) => '/api/my-tasks/' + encodeURIComponent(t.id);
    const change = (body: Values, message: string) => (t: FeedItem) => send(url(t), 'PATCH', body, message);
    const when = (t: FeedItem) => !t.due ? '—' : at('Due today')(t) ? 'Today' : at('Overdue')(t) ? `${dayText(t.due)} · ${plural(daysBetween(t.due, today), 'day')} late` : dayText(t.due);
    const counts = workCounts(items, today);
    const now = items.filter(at('Due today'));
    return {
      title: 'My Tasks', purpose: 'My workspace · everything waiting for me from every department in one list, earliest due first, plus my own to-dos', crumb: 'My Tasks', home: HOME, icon: 'check', titleFirst: true, onRefresh: page.reload,
      idOf: t => t.id, detailRef: t => t.ref || t.from, detailTitle: t => t.title, statusOf: stage, statusTone: TONE, dateOf: t => t.due || t.doneOn, searchText: t => [t.title, t.from, t.ref, t.asked, t.notes, t.more].join(' '),
      listTitle: 'Tasks', emptyText: 'Nothing waits for you. Add your own task to plan your day.',
      columns: [
        { key: 'title', label: 'Task', clamp: true }, { key: 'from', label: 'From' }, { key: 'ref', label: 'Ref', kind: 'ref', value: t => t.ref || '—' }, { key: 'due', label: 'Due', value: when }, { key: 'priority', label: 'Priority', value: t => t.priority || '—' }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: () => [
        { label: 'Open', value: String(counts.open), note: counts.open ? 'From all departments' : 'Nothing open', tone: 'ok', icon: 'check' },
        { label: 'Due today', value: String(counts.dueToday), note: counts.dueToday ? 'Finish before you leave' : 'None', tone: counts.dueToday ? 'at' : 'ok', icon: 'cal', tab: 'Due today' },
        { label: 'Overdue', value: String(counts.overdue), note: counts.overdue ? 'Past the due date' : 'None', tone: counts.overdue ? 'cr' : 'ok', icon: 'clock', tab: 'Overdue' },
        { label: 'Approvals waiting', value: String(counts.approvals), note: counts.approvals ? 'Your decision' : 'None', tone: counts.approvals ? 'at' : 'ok', icon: 'inbox' },
        { label: 'Done this week', value: String(counts.doneThisWeek), note: 'Since Monday', tone: 'ok', icon: 'star', tab: 'Done' },
        { label: 'My own to-dos', value: String(counts.own), note: counts.own ? 'Written by you' : 'None', tone: 'ok', icon: 'edit' },
      ],
      panels: () => <Panel title={`Today · ${longDay(today)}`} sub="Meetings, and what is due today" icon="cal" empty={!meetings.length && !now.length && 'No meeting and nothing due today.'}>
        <Steps items={[...meetings.map(m => ({ key: m.id, date: m.time || 'Today', text: [m.title, m.location].filter(Boolean).join(' · '), tone: 'in' as Tone })), ...now.map(t => ({ key: t.id, date: 'Due today', text: t.title, tone: 'at' as Tone }))]} />
      </Panel>, panelColumns: 1,
      tabs: STAGES.map(label => ({ label, match: at(label) })),
      filters: [{ key: 'from', label: 'From', value: t => t.from }, { key: 'priority', label: 'Priority', value: t => t.priority }],
      views: [{ label: 'Board', render: (list, openRow) => <BoardView rows={list} open={openRow} stages={STAGES} stageOf={stage} face={t => ({ id: t.id, title: t.title, ref: t.ref, status: stage(t), tone: TONE[stage(t)], lines: [['From', t.from], ['Due', when(t)]] })} /> }],
      flow: ['To do', 'In progress', 'Done'], flowStage: t => t.state === 'Waiting' ? 'In progress' : t.state,
      extraButtons: [{ label: manager ? 'Daily report, notes and team' : 'Daily report and notes', icon: 'edit', run: () => goto('/planner?legacy=1') }],
      createLabel: 'Add my own task', onCreate: () => undefined, createPreset: { priority: 'Medium', recurrence: 'None', dueDate: today },
      start: fresh ? { key: 'new', form: { priority: 'Medium', recurrence: 'None', dueDate: today }, done: () => navigateTo('/planner', true) } : undefined,
      form: { title: 'Add my own task', submit: 'Add task', sections: [{ legend: 'Task', fields: FIELDS }], onSubmit: v => send('/api/my-tasks', 'POST', { ...v, recurrence: v.recurrence || 'None' }, 'Task added') },
      edit: { title: 'Edit task', submit: 'Save changes', values: t => ({ title: t.title, dueDate: t.due, priority: t.priority, recurrence: t.recurrence || 'None', description: t.notes }), onSave: (t, v) => send(url(t), 'PATCH', { ...v, recurrence: v.recurrence || 'None' }, 'Task saved') },
      canEdit: t => t.own && open(t), onDelete: t => send(url(t), 'DELETE', {}, 'Task deleted'), canDelete: t => t.own ? true : t.task ? 'Only the person who gave the task can delete it.' : false,
      actions: [
        { label: 'Open to finish it', tone: 'primary', show: t => open(t) && reach(t), run: t => goto(t.url) },
        { label: 'Open the record', show: t => !open(t) && reach(t), run: t => goto(t.url) },
        { label: 'Start', show: t => t.task && t.state === 'To do', run: change({ status: 'In Progress' }, 'Started') },
        { label: 'Mark done', tone: 'primary', show: t => t.task && open(t), run: change({ status: 'Completed' }, 'Done') },
        { label: 'Put on hold', show: t => t.task && ['To do', 'In progress'].includes(t.state), run: change({ status: 'On Hold' }, 'On hold') },
        { label: 'Continue', show: t => t.task && t.state === 'Waiting', run: change({ status: 'In Progress' }, 'Started') },
        { label: 'Open again', show: t => t.task && !open(t), run: change({ status: 'In Progress' }, 'Open again') },
        { label: 'Ask for more time', show: t => t.task && !t.own && open(t) && t.extension !== 'Pending', ask: { title: 'Ask for more time', submit: 'Send', fields: [{ name: 'requestedDue', label: 'New due date', kind: 'date', required: true }, { name: 'reason', label: 'Reason', kind: 'textarea', required: true }] }, run: (t, v = {}) => send(url(t), 'PATCH', { ...v, action: 'request-extension' }, 'Sent to your manager') },
      ],
      history: t => (t.history || []).map(h => ({ title: h.title, meta: `${h.by} · ${stampText(h.at)}` })), comments: t => (t.comments || []).map(c => ({ who: c.who, when: stampText(c.at), text: c.text })),
      onComment: (t, words) => t.task ? send(`${url(t)}/comments`, 'POST', { text: words }, 'Comment posted') : { error: 'Write the comment on the record itself.' },
      more: t => ([
        ['What to do', t.more], ['Asked by', t.asked], ['Notes', t.notes], ['Repeat', t.recurrence === 'None' ? '' : t.recurrence], ['More time', t.extension], ['Done', t.doneOn ? dayText(t.doneOn) : ''],
        ['Where to finish it', open(t) && !t.task && !reach(t) ? 'Your account cannot open this page. Ask the department.' : ''],
      ] as [string, string | undefined][]).filter((entry): entry is [string, string] => !!entry[1]),
    };
  }, [page.reload, send, currentUser, today, items, meetings, fresh]);

  return <ProtoV2 label="My Tasks"><PageV2 config={config} rows={items} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
