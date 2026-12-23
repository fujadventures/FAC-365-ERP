'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { contractorName, HEAD, IN_HOUSE, inspectionOpen, lineFor, lineOf, num, shiftDays, urgentWork, WORK_STAGES, WORK_TYPES, workDone, workLate, workOpen, workRunning, type Rec } from '@/lib/destination-rules';
import { PanelButtons, useAsk } from '../events/useEvents';
import { percent, REASON, text } from '../marketing/useMarketing';
import { BoardView, dayText, daysBetween, Facts, iso, money, MonthView, Panel, plural, Steps, sum, type CardFace, type Values } from '../projects/shared';
import { HOME, useDestination } from './useDestination';

/* Destinations · Maintenance & Works (11-Destinations--maintenance.html). */

const TONE: Record<string, Tone> = { Requested: 'at', Approved: 'in', 'In progress': 'in', 'Waiting materials': 'at', Completed: 'ok', Checked: 'ok', Returned: 'nu', Rejected: 'cr' };

/** What the job costs now: the paid invoice, then the final, approved or estimated cost. */
const cost = (w: Rec) => num(w.paidAmount) || (workDone(w) ? num(w.actualCost) : 0) || num(w.approvedCost) || num(w.estimatedCost);

export default function MaintenanceV2() {
  const page = useDestination();
  const { ask, node } = useAsk();
  const { data, today, year, save, sites, siteOf, supervisor, decides, person } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const status = (w: Rec) => text(w.status);
    const column = (w: Rec) => status(w) === 'Checked' ? 'Completed' : status(w) === 'Returned' ? 'Requested' : status(w);
    const may = (w: Rec) => page.mayChange(w, w.assignedTo);
    const names = data.contractors.map(c => text(c.name));
    const options = [IN_HOUSE, ...names];
    const act = (action: string, message: string) => (w: Rec, v?: Values) => save('maintenance', { action, id: w.id, ...v }, message);
    const free = (w: Rec) => lineOf(data.lines, text(w.line), w.destId)?.free ?? 0;
    const finished = (list: Rec[]) => list.filter(w => workDone(w) && iso(w.actualEnd) && iso(w.scheduledEnd));
    const inTime = (list: Rec[]) => list.filter(w => iso(w.actualEnd) <= iso(w.scheduledEnd)).length;
    const fields: FormField[] = [
      { name: 'job', label: 'Job', required: true }, { name: 'type', label: 'Type', kind: 'select', options: WORK_TYPES, required: true }, { name: 'contractor', label: 'Contractor', kind: 'select', options }, { name: 'due', label: 'Due', kind: 'date', required: true },
      { name: 'cost', label: 'Estimated cost (AED)', kind: 'money' }, { name: 'closesSite', label: 'Closes the site', kind: 'select', options: ['No', 'Yes'] }, { name: 'files', label: 'Photos', kind: 'file', wide: true }, { name: 'details', label: 'Details', kind: 'textarea', required: true, wide: true },
    ];
    const contractorFields: FormField[] = [{ name: 'name', label: 'Contractor', required: true }, { name: 'service', label: 'Service', required: true }, { name: 'endsOn', label: 'Contract ends', kind: 'date' }, { name: 'phone', label: 'Phone' }, { name: 'email', label: 'Email' }];
    const face = (w: Rec): CardFace => ({ id: text(w.id), title: text(w.scopeOfWork), status: status(w), tone: TONE[status(w)] || 'nu', lines: [['Site', page.siteName(w)], ['Contractor', contractorName(w)], ['Due', dayText(w.scheduledEnd)], ['Cost', money(cost(w))]] });
    return {
      title: 'Maintenance & Works', purpose: 'Destinations · repairs and improvements at the sites, from request to checked work', crumb: 'Maintenance & Works', home: HOME, icon: 'tool', titleFirst: true, onRefresh: page.reload,
      idOf: w => text(w.id), detailRef: w => text(w.workOrderNo || w.id), detailTitle: w => text(w.scopeOfWork), statusOf: status, statusTone: TONE, dateOf: w => iso(w.scheduledEnd),
      searchText: w => [w.scopeOfWork, w.workOrderNo, w.destName, w.assignedTo, w.maintenanceType, w.technicalNotes].map(text).join(' '), listTitle: 'Work', emptyText: 'No work yet. Start with Request work.',
      columns: [
        { key: 'scopeOfWork', label: 'Job' }, { key: 'workOrderNo', label: 'Reference', kind: 'ref' }, { key: 'site', label: 'Site', value: page.siteName }, { key: 'maintenanceType', label: 'Type' }, { key: 'contractor', label: 'Contractor', value: contractorName },
        { key: 'due', label: 'Due', kind: 'date', value: w => dayText(w.scheduledEnd) }, { key: 'cost', label: 'Cost', kind: 'money' }, { key: 'status', label: 'Status', kind: 'status', value: status },
      ],
      kpis: list => {
        const open = list.filter(workOpen);
        const late = open.filter(w => workLate(w, today));
        const closing = list.filter(w => w.closesSite === true && workRunning(w));
        const lines = data.lines.filter(l => ['Site maintenance', 'Heritage repairs'].includes(l.line));
        const [spent, budget] = [sum(lines, l => l.spent), sum(lines, l => l.approved)];
        const ending = data.contractors.filter(c => iso(c.endsOn) && iso(c.endsOn) <= shiftDays(today, 60));
        const done = finished(list.filter(w => contractorName(w) !== IN_HOUSE));
        return [
          { label: 'Open jobs', value: String(open.length), note: `${list.filter(w => status(w) === 'Requested').length} waiting for approval`, tone: open.length ? 'in' : 'ok', icon: 'tool' },
          { label: 'Overdue', value: String(late.length), note: late[0] ? text(late[0].scopeOfWork) : 'None late', tone: late.length ? 'cr' : 'ok', icon: 'clock' },
          { label: 'Site closed by work', value: String(new Set(closing.map(w => w.destId)).size), note: [...new Set(closing.map(page.siteName))].join(', ') || 'None', tone: closing.length ? 'cr' : 'ok', icon: 'lock' },
          { label: 'Spend this year', value: money(spent), note: budget ? `${percent(spent, budget)} of works budget` : `No works budget for ${year}`, tone: !budget ? 'nu' : spent > budget ? 'cr' : 'ok', icon: 'coins' },
          { label: 'Contracts ending', value: String(ending.length), note: ending.slice(0, 2).map(c => text(c.name)).join(', ') || 'None in 60 days', tone: ending.length ? 'at' : 'ok', icon: 'file' },
          { label: 'Contractor on time', value: percent(inTime(done), done.length), note: 'Target 90%', tone: !done.length ? 'nu' : inTime(done) / done.length >= 0.9 ? 'ok' : 'at', icon: 'star' },
        ];
      },
      tabs: WORK_STAGES.map(label => ({ label, match: (w: Rec) => column(w) === label })),
      filters: [{ key: 'site', label: 'Site', value: page.siteName }, { key: 'type', label: 'Type', value: w => text(w.maintenanceType) }, { key: 'contractor', label: 'Contractor', value: contractorName }],
      panels: () => {
        const until = shiftDays(today, 30);
        const next = [...data.works.filter(w => workOpen(w) && iso(w.scheduledEnd) <= until).map(w => ({ key: text(w.id), date: iso(w.scheduledEnd), text: `${text(w.scopeOfWork)} · ${page.siteName(w)}`, tone: (workLate(w, today) ? 'cr' : 'in') as Tone })),
          ...data.inspections.filter(i => inspectionOpen(i) && iso(i.inspectionDate) <= until).map(i => ({ key: text(i.id), date: iso(i.inspectionDate), text: `Inspection ${text(i.inspectionType)} · ${page.siteName(i)}`, tone: (iso(i.inspectionDate) < today ? 'cr' : 'nu') as Tone })),
          ...data.items.filter(i => i.type !== 'Stock' && iso(i.nextService) && iso(i.nextService) <= until).map(i => ({ key: text(i.id), date: iso(i.nextService), text: `Check ${text(i.name)} · ${page.siteName(i)}`, tone: (iso(i.nextService) < today ? 'cr' : 'nu') as Tone }))].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 7);
        const about = (c: Rec) => {
          const done = finished(data.works.filter(w => w.assignedTo === c.name));
          const days = iso(c.endsOn) ? daysBetween(today, iso(c.endsOn)) : null;
          return [done.length ? `${inTime(done)} of ${done.length} on time` : 'No finished job yet', days === null ? 'no end date' : days < 0 ? `ended ${dayText(c.endsOn)}` : `ends ${dayText(c.endsOn)}${days <= 60 ? ' · review' : ''}`].join(' · ');
        };
        return <>
          <Panel title="Contractors" sub="Active contracts and how they perform" icon="users"><>
            {data.contractors.length ? <Facts items={data.contractors.map(c => [`${text(c.name)} · ${text(c.service)}`, about(c)])} /> : <p className="fnote">No contractor yet. Add them with Contractors.</p>}
            <PanelButtons items={supervisor && data.contractors.length ? [{ label: 'Remove a contractor', icon: 'trash', run: () => ask({ title: 'Remove a contractor', submit: 'Remove', note: 'Finished jobs keep the name.', fields: [{ name: 'name', label: 'Contractor', kind: 'select', options: names, required: true }], onSave: v => save('maintenance', { action: 'contractor-remove', id: data.contractors.find(c => c.name === v.name)?.id }, 'Contractor removed') }) }] : []} />
          </></Panel>
          <Panel title="Next 30 days" sub="Planned work, checks and inspections" icon="cal" empty={!next.length && 'Nothing planned in the next 30 days.'}><Steps items={next.map(n => ({ ...n, date: dayText(n.date, false) }))} /></Panel>
        </>;
      },
      views: [
        { label: 'Board', render: (rows, open) => <BoardView rows={rows.filter(w => WORK_STAGES.includes(column(w)))} open={open} stages={WORK_STAGES} stageOf={column} face={face} /> },
        { label: 'Calendar', render: (rows, open) => <MonthView items={rows.filter(w => iso(w.scheduledEnd)).map(w => ({ id: text(w.id), date: iso(w.scheduledEnd), title: `${text(w.scopeOfWork)}, ${page.siteName(w)}`, tone: workLate(w, today) ? 'cr' as const : TONE[status(w)] || 'nu', open: () => open(w) }))} /> },
      ],
      flow: ['Requested', 'Approved', 'In progress', 'Completed', 'Checked'], flowStage: w => status(w) === 'Waiting materials' ? 'In progress' : status(w),
      extraButtons: [{ label: 'Contractors', icon: 'users', ...(supervisor ? {} : { disabledReason: 'Only a supervisor can add a contractor.' }), form: {
        title: 'Contractors', submit: 'Save contractor', sections: [{ legend: 'Contractor', fields: contractorFields }], hint: () => <p className="fnote">Use the same name again to change a contractor.</p>,
        onSubmit: v => save('maintenance', { ...v, action: 'contractor' }, 'Contractor saved'),
      } }],
      createLabel: 'Request work', onCreate: () => undefined,
      form: {
        title: 'Request work', submit: 'Send for approval', flowNote: 'Requested → Approved → In progress → Completed → Checked', sections: [{ legend: 'Work', fields: [{ name: 'site', label: 'Site', kind: 'select', options: data.sites.map(s => sites.label(s.id)), required: true }, ...fields] }],
        hint: v => {
          const site = v.site ? siteOf(sites.id(v.site)) : undefined;
          if (!site || !num(v.cost)) return v.closesSite === 'Yes' ? <p className="fnote">The site closes when the job is approved.</p> : null;
          const left = lineOf(data.lines, lineFor(site), site.id)?.free ?? 0;
          return <p className="fnote">{lineFor(site)} has {money(Math.max(0, left))} left.{num(v.cost) > left ? ' This job needs a budget change before it can be approved.' : ''}{v.closesSite === 'Yes' ? ' The site closes when the job is approved.' : ''}</p>;
        },
        onSubmit: v => save('maintenance', { ...v, action: 'create', destId: sites.id(v.site) }, 'Sent for approval'),
      },
      edit: { title: 'Edit request', submit: 'Save changes', sections: [{ legend: 'Work', fields }], values: w => ({ job: text(w.scopeOfWork), type: text(w.maintenanceType), contractor: text(w.assignedTo), due: iso(w.scheduledEnd), cost: num(w.estimatedCost) ? text(w.estimatedCost) : '', closesSite: w.closesSite === true ? 'Yes' : 'No', details: text(w.technicalNotes), files: '' }), onSave: (w, v) => save('maintenance', { action: 'update', id: w.id, ...v }, status(w) === 'Returned' ? 'Sent again' : 'Request saved') },
      canEdit: w => ['Requested', 'Returned'].includes(status(w)) && page.mayChange(w), canDelete: w => page.mayChange(w) ? ['Requested', 'Returned', 'Rejected'].includes(status(w)) || 'An approved job cannot be deleted.' : false, onDelete: w => save('maintenance', { action: 'delete', id: w.id }, 'Request deleted'),
      actions: [
        { label: 'Approve', tone: 'primary', show: w => status(w) === 'Requested' && decides(HEAD, w.createdBy), ask: { title: 'Approve work', submit: 'Approve', initial: w => ({ cost: text(num(w.estimatedCost)) }), fields: [{ name: 'cost', label: 'Approved cost (AED)', kind: 'money' }] }, run: act('approve', 'Work approved') },
        { label: 'Return', show: w => status(w) === 'Requested' && decides(HEAD, w.createdBy), ask: { title: 'Return for changes', submit: 'Return', fields: REASON }, run: act('return', 'Returned') },
        { label: 'Reject', tone: 'danger', show: w => status(w) === 'Requested' && decides(HEAD, w.createdBy), ask: { title: 'Reject work', submit: 'Reject', fields: REASON }, run: act('reject', 'Rejected') },
        { label: 'Assign contractor', show: w => supervisor && workOpen(w) && !w.purchaseId, ask: { title: 'Assign contractor', submit: 'Assign', initial: w => ({ contractor: text(w.assignedTo) }), fields: [{ name: 'contractor', label: 'Contractor', kind: 'select', options, required: true }] }, run: act('assign', 'Contractor assigned') },
        { label: 'Send to Finance for LPO', show: w => supervisor && workRunning(w) && !w.purchaseId && contractorName(w) !== IN_HOUSE && num(w.approvedCost) > 0, run: act('lpo', 'Sent to Finance') },
        { label: 'Start work', tone: 'primary', show: w => may(w) && ['Approved', 'Waiting materials'].includes(status(w)), run: act('start', 'Work started') },
        { label: 'Waiting materials', show: w => may(w) && status(w) === 'In progress', run: act('wait', 'Waiting for materials') },
        { label: 'Mark complete', tone: 'primary', show: w => may(w) && workRunning(w), ask: { title: 'Mark complete', submit: 'Mark complete', initial: w => ({ cost: text(num(w.approvedCost)), date: today }), fields: [{ name: 'cost', label: 'Final cost (AED)', kind: 'money' }, { name: 'date', label: 'Finished on', kind: 'date', required: true }, { name: 'note', label: 'What was done?', kind: 'textarea', required: true }, { name: 'files', label: 'Photos', kind: 'file' }] }, run: act('complete', 'Work completed') },
        { label: 'Work is checked', tone: 'primary', show: w => supervisor && status(w) === 'Completed', run: act('check', 'Work checked') },
      ],
      ...page.extras(),
      more: w => [
        ['Details', text(w.technicalNotes) || '—'], ['Budget line', `${text(w.line)} · ${money(Math.max(0, free(w)))} left`], ['Asked by', person(w.createdBy)], ['Closes the site', w.closesSite === true ? 'Yes' : 'No'], ...(urgentWork(w) ? [['Safety work', 'May be approved before its budget line has money'] as [string, string]] : []),
        ...(w.approvedAt ? [['Approved', `${money(num(w.approvedCost))} · ${person(w.supervisorApproval)}`] as [string, string]] : []), ...(w.finance ? [['Finance', text(w.finance)] as [string, string]] : []), ...(w.decisionReason ? [['Reason given', text(w.decisionReason)] as [string, string]] : []),
        ...(workDone(w) ? [['Finished', `${dayText(w.actualEnd)}${iso(w.actualEnd) > iso(w.scheduledEnd) ? ` · ${plural(daysBetween(iso(w.scheduledEnd), iso(w.actualEnd)), 'day')} late` : ' · on time'}`], ['Report', text(w.completionReport) || '—']] as [string, string][] : []),
        ...(w.inspectionId ? [['From inspection', text(data.inspections.find(i => i.id === w.inspectionId)?.inspectionNo) || '—'] as [string, string]] : []),
      ],
    };
  }, [page, data, today, year, save, sites, siteOf, supervisor, decides, person, ask]);

  const rows = useMemo(() => [...data.works].sort((a, b) => Number(workOpen(b)) - Number(workOpen(a)) || iso(a.scheduledEnd).localeCompare(iso(b.scheduledEnd))).map(w => ({ ...w, cost: cost(w) })), [data.works]);
  return <ProtoV2 label="Maintenance and works"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} />{node}</ProtoV2>;
}
