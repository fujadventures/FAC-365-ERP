'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { ANSWERS, answered, CHECKLISTS, checkItems, findingsOf, inspectionOpen, inspectionStage, num, shiftDays, workDone, type Rec } from '@/lib/destination-rules';
import { percent, text } from '../marketing/useMarketing';
import { average, dayText, iso, MonthView, plural, type Values } from '../projects/shared';
import { HOME, useDestination } from './useDestination';

/* Destinations · Site Inspections (11-Destinations--inspections.html). */

const TONE: Record<string, Tone> = { Scheduled: 'nu', 'In progress': 'in', Overdue: 'cr', 'Actions needed': 'at', Failed: 'cr', Passed: 'ok', 'Actions closed': 'ok' };

export default function InspectionsV2() {
  const page = useDestination();
  const { data, today, save, sites, supervisor, isMe, me } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const stage = (i: Rec) => inspectionStage(i, today);
    const hasPhoto = (i: Rec) => page.filesOf(i.id).length > 0;
    const may = (i: Rec) => inspectionOpen(i) && page.mayChange(i, i.inspector);
    const found = (i: Rec) => findingsOf(i).length;
    const failed = (i: Rec) => findingsOf(i).some(f => f.answer === 'Failed');
    const jobs = (i: Rec) => data.works.filter(w => w.inspectionId === i.id);
    const itemsOf = (name: string) => (data.checklists.find(c => c.name === name)?.items as string[] | undefined) || CHECKLISTS[name] || [];
    const finish = (action: string, message: string) => (i: Rec, v?: Values) => save('inspections', { action, id: i.id, ...v }, message);
    const proof = (i: Rec): FormField[] => [{ name: 'files', label: hasPhoto(i) ? 'More photos' : 'Photos', kind: 'file', required: !hasPhoto(i) }];
    const DUE: FormField = { name: 'due', label: 'Repair before', kind: 'date', required: true };
    const inspectors = [...new Set([me, ...page.team])].filter(Boolean);
    return {
      title: 'Site Inspections', purpose: 'Destinations · planned checks of every site, with a score, photos and follow-up', crumb: 'Site Inspections', home: HOME, icon: 'check', titleFirst: true, onRefresh: page.reload,
      idOf: i => text(i.id), detailRef: i => text(i.inspectionNo || i.id), detailTitle: i => `${page.siteName(i)} · ${text(i.inspectionType)}`, statusOf: stage, statusTone: TONE, dateOf: i => iso(i.inspectionDate),
      searchText: i => [i.destName, i.inspectionNo, i.inspectionType, i.inspector].map(text).join(' '), listTitle: 'Inspections', emptyText: 'No inspection yet. Start with Start inspection.',
      columns: [
        { key: 'site', label: 'Site', value: page.siteName }, { key: 'inspectionNo', label: 'Inspection', kind: 'ref' }, { key: 'inspectionType', label: 'Checklist' }, { key: 'inspector', label: 'Inspector', kind: 'person' }, { key: 'date', label: 'Date', kind: 'date', value: i => dayText(i.inspectionDate) },
        { key: 'score', label: 'Score', value: i => i.finishedAt ? `${num(i.score)}%` : '—' }, { key: 'findings', label: 'Findings', kind: 'num', value: i => i.finishedAt || i.status === 'In progress' ? String(found(i)) : '—' }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const open = list.filter(inspectionOpen);
        const week = open.filter(i => iso(i.inspectionDate) >= today && iso(i.inspectionDate) <= shiftDays(today, 6));
        const late = open.filter(i => iso(i.inspectionDate) < today);
        const done = list.filter(i => i.finishedAt && iso(i.finishedAt) > shiftDays(today, -30));
        const failures = list.filter(i => i.status === 'Failed');
        const follow = data.works.filter(w => w.inspectionId && !['Checked', 'Rejected', 'Cancelled'].includes(text(w.status)));
        const finished = list.filter(i => i.finishedAt);
        const photos = finished.filter(hasPhoto).length;
        const score = average(done.map(i => num(i.score)));
        return [
          { label: 'Due this week', value: String(week.length), note: week.slice(0, 2).map(page.siteName).join(', ') || 'None planned', tone: week.length ? 'in' : 'nu', icon: 'cal' },
          { label: 'Average score', value: done.length ? `${Math.round(score)}%` : '—', note: 'Last 30 days', tone: !done.length ? 'nu' : score >= 90 ? 'ok' : 'at', icon: 'star' },
          { label: 'Failed', value: String(failures.length), note: failures.slice(0, 2).map(page.siteName).join(', ') || 'None', tone: failures.length ? 'cr' : 'ok', icon: 'x', tab: 'Failed' },
          { label: 'Overdue', value: String(late.length), note: late.slice(0, 2).map(page.siteName).join(', ') || 'None late', tone: late.length ? 'cr' : 'ok', icon: 'clock', tab: 'Overdue' },
          { label: 'Actions open', value: String(follow.length), note: `${follow.filter(w => w.closesSite === true).length} safety`, tone: follow.length ? 'at' : 'ok', icon: 'tool', tab: 'Actions needed' },
          { label: 'Photo proof', value: percent(photos, finished.length), note: finished.length ? `${photos} of ${finished.length} finished` : 'None finished yet', tone: !finished.length ? 'nu' : photos === finished.length ? 'ok' : 'at', icon: 'image' },
        ];
      },
      tabs: ['Scheduled', 'In progress', 'Overdue', 'Actions needed', 'Failed', 'Passed'].map(label => ({ label, match: (i: Rec) => stage(i) === label || (label === 'Passed' && stage(i) === 'Actions closed') })),
      filters: [{ key: 'site', label: 'Site', value: page.siteName }, { key: 'checklist', label: 'Checklist', value: i => text(i.inspectionType) }],
      views: [{ label: 'Calendar', render: (rows, open) => <MonthView items={rows.map(i => ({ id: text(i.id), date: iso(i.inspectionDate), title: `${page.siteName(i)}: ${text(i.inspectionType)}`, tone: TONE[stage(i)] || 'nu', open: () => open(i) }))} /> }],
      flow: ['Scheduled', 'In progress', 'Passed or actions', 'Actions closed'], flowStage: i => i.status === 'Actions closed' ? 'Actions closed' : i.finishedAt ? 'Passed or actions' : text(i.status),
      extraButtons: [{ label: 'Checklist templates', icon: 'list', ...(supervisor ? {} : { disabledReason: 'Only a supervisor can change a checklist.' }), form: {
        title: 'Checklist templates', submit: 'Save checklist', sections: [{ legend: 'Checklist', fields: [{ name: 'name', label: 'Checklist', kind: 'select', options: Object.keys(CHECKLISTS), required: true }, { name: 'items', label: 'Checks, one per line', kind: 'textarea', required: true, wide: true }] }],
        onValue: (name, v): Values => name === 'name' ? { items: itemsOf(v.name).join('\n') } : {}, hint: () => <p className="fnote">New inspections use the new list. Inspections already planned keep theirs.</p>,
        onSubmit: v => save('inspections', { action: 'checklist', name: v.name, items: v.items }, 'Checklist saved'),
      } }],
      createLabel: 'Start inspection', onCreate: () => undefined,
      form: {
        title: 'Start inspection', submit: 'Start checklist', flowNote: 'Scheduled → In progress → Passed or actions → Actions closed',
        sections: [{ legend: 'Inspection', fields: [{ name: 'site', label: 'Site', kind: 'select', options: data.sites.map(s => sites.label(s.id)), required: true }, { name: 'checklist', label: 'Checklist', kind: 'select', options: Object.keys(CHECKLISTS), required: true }, { name: 'date', label: 'Date', kind: 'date', required: true }, { name: 'inspector', label: 'Inspector', kind: 'select', options: inspectors, required: true }, { name: 'files', label: 'Photos', kind: 'file', wide: true }, { name: 'findings', label: 'Findings', kind: 'textarea', wide: true }] }],
        hint: v => v.checklist ? <p className="fnote">{plural(itemsOf(v.checklist).length, 'check')}: {itemsOf(v.checklist).join('; ')}.</p> : null,
        onSubmit: v => save('inspections', { ...v, action: 'create', destId: sites.id(v.site) }),
      },
      canDelete: i => may(i), onDelete: i => save('inspections', { action: 'delete', id: i.id }, 'Inspection deleted'),
      actions: [
        { label: 'Answer checklist', tone: 'primary', show: may, ask: {
          title: 'Answer checklist', submit: 'Save answers', note: 'You can save part of it and come back.',
          fields: i => [...checkItems(i).map((item, n): FormField => ({ name: `a${n}`, label: item.text, kind: 'select', options: ANSWERS })), { name: 'findings', label: 'Findings', kind: 'textarea' }, { name: 'files', label: 'Photos', kind: 'file' }],
          initial: i => ({ ...Object.fromEntries(checkItems(i).map((item, n) => [`a${n}`, text(item.answer)])), findings: text(i.observations) }),
        }, run: (i, v) => save('inspections', { action: 'answer', id: i.id, answers: checkItems(i).map((item, n) => ({ answer: v?.[`a${n}`], note: item.note })), findings: v?.findings, files: v?.files }, 'Answers saved') },
        { label: 'Pass', tone: 'primary', show: i => may(i) && answered(i) && !found(i), ask: { title: 'Pass inspection', submit: 'Pass', fields: proof }, run: finish('pass', 'Inspection passed') },
        { label: 'Raise actions', tone: 'primary', show: i => may(i) && answered(i) && found(i) > 0, ask: { title: 'Raise actions', submit: 'Raise actions', note: 'Each finding becomes a job in Maintenance.', fields: i => [DUE, ...proof(i)], initial: () => ({ due: shiftDays(today, 7) }) }, run: finish('actions', 'Jobs sent to Maintenance') },
        { label: 'Fail and close site', tone: 'danger', show: i => may(i) && answered(i) && failed(i), ask: { title: 'Fail and close site', submit: 'Fail and close site', note: 'The site closes now and stays closed until the work is done and it is reopened.', fields: i => [DUE, ...proof(i)], initial: () => ({ due: shiftDays(today, 7) }) }, run: finish('fail', 'Inspection failed and site closed') },
        { label: 'Change date', show: may, ask: { title: 'Change date or inspector', submit: 'Save', initial: i => ({ date: iso(i.inspectionDate), inspector: text(i.inspector) }), fields: i => [{ name: 'date', label: 'Date', kind: 'date', required: true }, { name: 'inspector', label: 'Inspector', kind: 'select', options: [...new Set([text(i.inspector), ...inspectors])], required: true }] }, run: finish('move', 'Date changed') },
      ],
      ...page.extras(),
      more: i => [
        ['Checks', checkItems(i).map(item => `${item.text}: ${item.answer || 'not answered'}`).join('; ') || '—'], ['Findings', text(i.observations) || '—'], ...(isMe(i.inspector) && inspectionOpen(i) ? [['Next step', answered(i) ? 'All checks are answered. Finish the inspection.' : 'Answer the checklist'] as [string, string]] : []),
        ...jobs(i).map((w): [string, string] => [`Job ${text(w.workOrderNo)}`, `${text(w.scopeOfWork)} · ${text(w.status)}${workDone(w) ? '' : ` · before ${dayText(w.scheduledEnd)}`}`]),
      ],
    };
  }, [page, data, today, save, sites, supervisor, isMe, me]);

  const rows = useMemo(() => [...data.inspections].sort((a, b) => Number(inspectionOpen(b)) - Number(inspectionOpen(a)) || (inspectionOpen(a) ? iso(a.inspectionDate).localeCompare(iso(b.inspectionDate)) : iso(b.inspectionDate).localeCompare(iso(a.inspectionDate)))), [data.inspections]);
  return <ProtoV2 label="Site inspections"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
