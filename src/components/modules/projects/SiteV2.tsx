'use client';

import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { apiJson } from '@/lib/api-client';
import { downloadReportTable } from '@/lib/report-export';
import { addDays, average, Bars, CardsView, dayText, daysBetween, Facts, HOME, iso, monthName, Panel, plural, todayIso, useProjects, type Values } from './shared';

/*
 * Projects · Site & Quality (06-Projects--site.html), over /api/projects/site.
 * The design's Map view needs coordinates, which site records do not hold yet.
 */

interface Site {
  id: string; projectId: string; type: string; title: string; location: string; description: string; due: string; assignee: string; result: string; status: string;
  workers: string; weather: string; workDone: string; deliveries: string; visitors: string; raisedBy: string; createdBy: string; createdDate: string; fixedDate: string; closedDate: string; fixedBy?: string;
}
const EMPTY: Site[] = [];
const load = () => apiJson<{ records: Site[] }>('/api/projects/site').then(r => r.records);

const TYPES = ['Daily log', 'Snag', 'Question to designer', 'Inspection', 'Safety inspection'];
const TONE: Record<string, Tone> = { Open: 'in', Assigned: 'at', Fixed: 'at', Closed: 'ok', Overdue: 'cr' };
const LOG: [keyof Site & string, string][] = [['workers', 'Workers'], ['weather', 'Weather'], ['workDone', 'Work done'], ['deliveries', 'Deliveries'], ['visitors', 'Visitors']];
const REASON: FormField[] = [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }];

export default function SiteV2() {
  const page = useProjects(load, EMPTY);
  const { projects, projectLabel, openLabels, projectId, person, people, save, isMe, runs } = page;
  const today = todayIso();
  const month = today.slice(0, 7);

  const config = useMemo<PageConfig<Site>>(() => {
    const live = (r: Site) => r.status !== 'Closed';
    const overdue = (r: Site) => live(r) && r.status !== 'Fixed' && !!r.due && iso(r.due) < today;
    const stage = (r: Site) => overdue(r) ? 'Overdue' : r.status;
    const inspection = (r: Site) => r.type.toLowerCase().includes('inspection');
    const mineOrRuns = (r: Site) => runs(r.projectId) || isMe(r.raisedBy) || isMe(r.createdBy);
    const logs = page.data.filter(r => r.type === 'Daily log').sort((a, b) => b.createdDate.localeCompare(a.createdDate));
    const logLabel = (r: Site) => `${dayText(r.createdDate)} · ${projectLabel(r.projectId)} · ${r.title}`;
    const body = (v: Values) => ({ title: v.title, location: v.location, description: v.description, due: v.due, ...Object.fromEntries(LOG.map(([key]) => [key, v[key]])) });
    const first: FormField[] = [
      { name: 'title', label: 'Title', required: true, wide: true }, { name: 'location', label: 'Location', required: true },
      { name: 'due', label: 'Due date', kind: 'date' }, { name: 'description', label: 'Details', kind: 'textarea', wide: true },
    ];
    const daily: FormField[] = LOG.map(([name, label]) => ({ name, label, kind: name === 'workers' ? 'number' : name === 'workDone' ? 'textarea' : 'text', wide: name === 'workDone' }));
    const print = async (r: Site) => {
      const others = page.data.filter(x => x.projectId === r.projectId && x.type !== 'Daily log' && live(x));
      try {
        await downloadReportTable({
          title: `Daily site report ${iso(r.createdDate)}`, subtitle: projectLabel(r.projectId), orientation: 'portrait', headers: ['Item', 'Details'], aligns: ['left', 'left'],
          meta: [{ label: 'Date', value: dayText(r.createdDate) }, { label: 'Location', value: r.location || '—' }, { label: 'Reported by', value: person(r.raisedBy) }],
          rows: [...LOG.map(([key, label]) => [label, String(r[key] || '—')]), ['Notes', r.description || '—'], ...others.map(x => [`Open ${x.type.toLowerCase()}`, `${x.title} · ${stage(x)}`])],
          signatures: ['Site supervisor', 'Project manager'],
        }, 'pdf', 'Projects');
        return { message: 'Daily report downloaded' };
      } catch { return { error: 'The report could not be created. Please try again.' }; }
    };
    const create = (v: Values) => save('site', { action: 'create', projectId: projectId(v.project), type: v.type, assignee: v.assignee, result: v.result === 'Not checked yet' ? '' : v.result, files: v.files, ...body(v) }, 'Site record saved');

    return {
      title: 'Site & Quality',
      purpose: 'Projects · what happens on site: daily logs, snags, questions to the designer and inspections, with photos from the phone',
      crumb: 'Site & Quality', home: HOME, icon: 'tool', titleFirst: true,
      idOf: r => r.id, detailRef: r => r.id, detailTitle: r => r.title, statusOf: r => r.status, stageOf: stage, statusTone: TONE, dateOf: r => iso(r.createdDate),
      searchText: r => [r.title, r.id, r.type, projectLabel(r.projectId), person(r.raisedBy), r.location, stage(r), r.description].join(' '),
      listTitle: 'Site records', emptyText: 'No site records yet. Start with a daily log or a snag.', onRefresh: page.reload,
      columns: [
        { key: 'title', label: 'Item' }, { key: 'type', label: 'Type' }, { key: 'projectId', label: 'Project', value: r => projectLabel(r.projectId) },
        { key: 'raisedBy', label: 'Raised by', kind: 'person', value: r => person(r.raisedBy) }, { key: 'due', label: 'Due', kind: 'date' }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const snags = list.filter(r => r.type === 'Snag');
        const open = snags.filter(live);
        const questions = list.filter(r => r.type === 'Question to designer' && overdue(r));
        const days = new Set(list.filter(r => r.type === 'Daily log' && r.createdDate.startsWith(month)).map(r => iso(r.createdDate))).size;
        let work = 0;
        for (let day = month + '-01'; day <= today; day = addDays(day, 1)) if (![0, 6].includes(new Date(day).getUTCDay())) work += 1;
        const checked = list.filter(r => inspection(r) && r.result);
        const passed = checked.filter(r => r.result === 'Pass').length;
        const safety = list.filter(r => r.type === 'Safety inspection' && live(r));
        const fixed = snags.filter(r => r.status === 'Closed' && iso(r.closedDate).startsWith(month)).map(r => daysBetween(iso(r.createdDate), iso(r.fixedDate || r.closedDate)));
        return [
          { label: 'Open snags', value: String(open.length), note: open.filter(overdue).length ? `${open.filter(overdue).length} overdue` : 'None overdue', tone: open.some(overdue) ? 'cr' : open.length ? 'at' : 'ok', icon: 'pin', tab: 'Snag' },
          { label: 'Questions overdue', value: String(questions.length), note: questions.length ? 'Designer answer late' : 'All answered in time', tone: questions.length ? 'cr' : 'ok', icon: 'msg', tab: 'Question to designer' },
          { label: `Days logged · ${monthName()}`, value: `${days} of ${work}`, note: days >= work ? 'Every work day' : plural(work - days, 'day') + ' missing', tone: days >= work ? 'ok' : 'at', icon: 'cal', tab: 'Daily log' },
          { label: 'Inspections passed', value: checked.length ? `${Math.round(passed / checked.length * 100)}%` : '—', note: checked.length ? `${passed} of ${checked.length}` : 'None checked yet', tone: !checked.length ? 'nu' : passed === checked.length ? 'ok' : 'at', icon: 'check', tab: 'Inspection' },
          { label: 'Safety issues open', value: String(safety.length), note: safety[0]?.title || 'None open', tone: safety.length ? 'cr' : 'ok', icon: 'shield' },
          { label: 'Average fix time', value: fixed.length ? plural(Math.round(average(fixed)), 'day') : '—', note: fixed.length ? 'Snags closed this month' : 'No snag closed this month', tone: 'nu', icon: 'clock' },
        ];
      },
      tabs: [
        ...['Daily log', 'Snag', 'Question to designer'].map(label => ({ label, match: (r: Site) => r.type === label })),
        { label: 'Inspection', match: inspection }, { label: 'Overdue', match: overdue },
      ],
      filters: [{ key: 'project', label: 'Project', value: r => projectLabel(r.projectId) }, { key: 'by', label: 'Raised by', value: r => person(r.raisedBy) }, { key: 'location', label: 'Location', value: r => r.location }],
      panels: list => {
        const log = logs.find(r => list.includes(r) && iso(r.createdDate) === today) || logs.find(r => list.includes(r));
        const isToday = !!log && iso(log.createdDate) === today;
        const counts = projects.map(p => ({ p, n: list.filter(r => r.projectId === p.id && r.type === 'Snag' && live(r)).length })).filter(x => x.n).sort((a, b) => b.n - a.n).slice(0, 6);
        return <>
          <Panel title={log && !isToday ? `Last site log · ${projectLabel(log.projectId)}` : `Today on site${log ? ` · ${projectLabel(log.projectId)}` : ''}`} sub={log && !isToday ? `${dayText(log.createdDate)}. Nothing logged today yet` : 'From the daily log on the phone'} icon="camera" empty={!log && 'No daily log yet. Add a site record of type Daily log.'}>
            {log ? <Facts items={LOG.map(([key, label]) => [label, String(log[key] || '—')])} /> : null}
          </Panel>
          <Panel title="Open snags by project" sub="Not fixed and checked yet" icon="pin" empty={!counts.length && 'No open snags.'}>
            <Bars items={counts.map(({ p, n }) => ({ key: p.id, label: p.name, share: n / counts[0].n, text: String(n), tone: 'at' }))} />
          </Panel>
        </>;
      },
      views: [{ label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={r => ({ id: r.id, title: r.title, ref: r.id, status: stage(r), tone: TONE[stage(r)] || 'nu',
        lines: [['Type', r.type], ['Project', projectLabel(r.projectId)], ['Location', r.location || '—'], ['Due', dayText(r.due)]] })} /> }],
      flow: ['Raised', 'Assigned', 'Fixed', 'Closed'], flowStage: r => r.status === 'Open' ? 'Raised' : r.status,
      createLabel: 'Add site record', onCreate: () => undefined,
      extraButtons: [
        { label: 'Snag walk on phone', icon: 'camera', preset: { type: 'Snag' } as Values, disabledReason: openLabels.length ? undefined : 'There is no open project.' },
        { label: 'Print daily report', icon: 'printer', disabledReason: logs.length ? undefined : 'There is no daily log to print yet.', preset: { log: logs[0] ? logLabel(logs[0]) : '' } as Values, form: {
          title: 'Print daily report', submit: 'Download PDF', sections: [{ legend: 'Report', fields: [{ name: 'log', label: 'Daily log', kind: 'select', required: true, wide: true, options: logs.slice(0, 60).map(logLabel) }] }],
          onSubmit: v => { const log = logs.find(r => logLabel(r) === v.log); return log ? print(log) : { error: 'Choose a daily log.' }; },
        } },
      ],
      form: {
        title: 'Add site record', submit: 'Save', flowNote: 'Raised → Assigned → Fixed → Checked → Closed',
        sections: [
          { legend: 'Record', fields: [
            { name: 'type', label: 'Type', kind: 'select', options: TYPES, required: true }, { name: 'project', label: 'Project', kind: 'select', options: openLabels, required: true },
            ...first.slice(0, 2), { name: 'assignee', label: 'Assign to', kind: 'select', options: people }, ...first.slice(2),
            { name: 'result', label: 'Inspection result', kind: 'select', options: ['Not checked yet', 'Pass', 'Fail'] }, { name: 'files', label: 'Photos', kind: 'file', wide: true },
          ] },
          { legend: 'Daily log only', fields: daily },
        ],
        onSubmit: create,
      },
      edit: {
        title: 'Edit site record', submit: 'Save changes', sections: [{ legend: 'Record', fields: first }],
        values: r => ({ title: r.title, location: r.location || '', due: iso(r.due), description: r.description || '', ...Object.fromEntries(LOG.map(([key]) => [key, String(r[key] || '')])) }),
        onSave: (r, v) => save('site', { action: 'update', id: r.id, ...body(v) }, 'Site record saved'),
      },
      canEdit: r => live(r) && mineOrRuns(r),
      actions: [
        { label: 'Assign', tone: 'primary', show: r => ['Open', 'Assigned'].includes(r.status) && runs(r.projectId), ask: { title: 'Assign', submit: 'Assign', initial: r => ({ assignee: r.assignee ? person(r.assignee) : '', due: iso(r.due) }),
          fields: [{ name: 'assignee', label: 'Assign to', kind: 'select', options: people, required: true }, { name: 'due', label: 'Due date', kind: 'date', required: true }] }, run: (r, v) => save('site', { action: 'assign', id: r.id, ...v }, 'Assigned') },
        { label: 'Mark fixed', show: r => ['Open', 'Assigned'].includes(r.status) && (mineOrRuns(r) || isMe(r.assignee)), ask: { title: 'Mark fixed', submit: 'Mark fixed', fields: [{ name: 'note', label: 'What was done', kind: 'textarea', required: true }] },
          run: (r, v) => save('site', { action: 'fix', id: r.id, note: v?.note }, 'Marked as fixed') },
        { label: 'Check and close', tone: 'primary', show: r => r.status === 'Fixed' && mineOrRuns(r) && !isMe(r.fixedBy), run: r => save('site', { action: 'close', id: r.id }, 'Checked and closed') },
        { label: 'Reopen', show: r => ['Fixed', 'Closed'].includes(r.status) && r.type !== 'Daily log' && mineOrRuns(r), ask: { title: 'Reopen', submit: 'Reopen', fields: REASON }, run: (r, v) => save('site', { action: 'reopen', id: r.id, reason: v?.reason }, 'Reopened') },
        { label: 'Print report', show: r => r.type === 'Daily log', run: print },
      ],
      ...page.extras<Site>(r => r.id, r => r.projectId),
      more: r => [
        ['Location', r.location || '—'], ['Raised', dayText(r.createdDate)], ['Assigned to', r.assignee ? person(r.assignee) : '—'], ...(r.result ? [['Result', r.result] as [string, string]] : []),
        ...(r.type === 'Daily log' ? LOG.map(([key, label]): [string, string] => [label, String(r[key] || '—')]) : []), ['Details', r.description || '—'],
      ],
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, today]);

  return <ProtoV2 label="Site & Quality"><PageV2 config={config} rows={page.data} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
