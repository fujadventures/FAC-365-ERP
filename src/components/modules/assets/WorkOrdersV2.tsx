'use client';

import { useMemo, useState } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { partLabel } from '@/lib/asset-care-rules';
import { CAUSES, list, partsTotal, REMEDIES, SYMPTOMS, type UsedPart, CONDITIONS, daysFrom, downtimeOf, FAULT, groupOf, JOB_TYPES, jobCost, jobDone, jobLate, jobOpen, jobStage, jobType, num, PRIORITIES, priorityOf, REPAIR_LIMIT, replaceNotRepair, text, type Row } from '@/lib/asset-rules';
import { useAsk } from '../events/useEvents';
import { REASON } from '../marketing/useMarketing';
import { average, Bars, BoardView, dayText, goto, money, Panel, plural, stampText, sum, type Saved, type Values } from '../projects/shared';
import DamageWindow, { damageAsk } from './DamageWindow';
import { pickAsset, suggest } from './parts';
import PartsWindow from './PartsWindow';
import { HOME, outText, useAssets } from './useAssets';

/* Assets · Faults & Work Orders (07-Assets--work-orders.html). */

const TONE: Record<string, Tone> = { [FAULT]: 'cr', Open: 'at', Assigned: 'in', 'Waiting for parts': 'at', 'In progress': 'in', Done: 'ok', Closed: 'nu', Rejected: 'nu' };
const RANK: Record<string, number> = { [PRIORITIES[3]]: 0, High: 1, Medium: 2, Low: 3 };

export default function WorkOrdersV2({ start }: { start?: PageConfig<Row>['start'] } = {}) {
  const page = useAssets();
  const { data, today, now, save, asset, staff } = page;
  const { ask, node } = useAsk();
  const [open, setOpen] = useState<'' | 'parts' | 'damage'>('');

  const config = useMemo<PageConfig<Row>>(() => {
    const month = today.slice(0, 7);
    const monthStart = Date.parse(`${month}-01T00:00:00+04:00`);
    const stage = jobStage;
    const started = (j: Row) => text(j.createdAt) || text(j.requestedDate);
    const nameOf = (j: Row) => page.nameOf(j.assetId, j.assetName);
    const refOf = (j: Row) => text(j.ref) || text(j.woNo) || text(j.id);
    const approval = (j: Row) => page.approvalOf(j.id);
    /** Above the limit and not approved: it cannot start. */
    const held = (j: Row) => num(j.estimatedCost) > REPAIR_LIMIT && approval(j)?.status !== 'Approved';
    const working = (j: Row) => staff && jobOpen(j) && stage(j) !== FAULT;
    const act = (action: string, message: string) => (j: Row, v?: Values) => save('work-orders', { action, id: j.id, ...v }, message);
    const used = (j: Row) => list<UsedPart>(j.partsUsed);
    const usedText = (part: UsedPart) => `${part.qty} ${part.unit.toLowerCase()} · ${part.name}`;
    const lineLabel = (part: UsedPart, i: number) => `${i + 1}. ${usedText(part)}`;
    const onShelf = data.parts.filter(part => part.status !== 'Stopped' && num(part.qty) > 0);
    const shelfLabel = (part: Row) => `${partLabel(part)} · ${num(part.qty)} left`;
    const damageOf = (j: Row) => data.damages.find(item => item.jobId === j.id);
    const repair = (j: Row) => jobType(j) === JOB_TYPES[0];
    /** The causes of earlier repairs of the same asset, so a pattern is seen before the work starts. */
    const before = (j: Row) => data.jobs.filter(other => other.id !== j.id && other.assetId === j.assetId && repair(other) && jobDone(other) && text(other.cause));
    const covered = (result: Saved): Saved => result.error || !result.data?.covered ? result : { message: text(result.data.covered) };
    const who: FormField = { name: 'assignedTo', label: 'Assign to', kind: 'select', options: [...page.people, 'Contractor'] };
    const WORK: FormField[] = [
      { name: 'type', label: 'Type', kind: 'select', options: JOB_TYPES, required: true }, { name: 'priority', label: 'Priority', kind: 'select', options: PRIORITIES, required: true }, { ...who, required: true }, { name: 'estimatedCost', label: 'Estimated cost (AED)', kind: 'money' },
      { name: 'problem', label: 'Problem', kind: 'textarea', required: true, wide: true }, { name: 'photos', label: 'Photos', kind: 'file', wide: true },
    ];
    const picker: FormField = { name: 'assetId', label: 'Asset', required: true, wide: true, render: pickAsset(page.usable) };
    const coverHint = (v: Values) => { const cover = page.coverOf(asset(v.assetId)); return <>{cover ? <p className="rnote ok"><span>Covered: claim, do not pay. {text(cover.provider)} covers it until {dayText(cover.endDate)}.</span></p> : null}{num(v.estimatedCost) > REPAIR_LIMIT ? <p className="fnote">A repair above {money(REPAIR_LIMIT)} waits for an approval first.</p> : null}</>; };
    const cover = (j: Row) => { const found = page.coverOf(asset(j.assetId)); return j.coverText ? `Covered · ${text(j.coverText).split(' · ').pop()}` : found && jobOpen(j) ? `Covered · ${text(found.provider)}` : 'Not covered'; };
    const repeats = () => {
      const faults = new Map<string, Row[]>();
      data.jobs.filter(j => jobType(j) !== JOB_TYPES[1] && stage(j) !== 'Rejected' && daysFrom(started(j), today) <= 30).forEach(j => faults.set(text(j.assetId), [...(faults.get(text(j.assetId)) || []), j]));
      return [...faults].filter(([, jobs]) => jobs.length > 1).sort((a, b) => b[1].length - a[1].length);
    };
    const down = () => {
      const groups = new Map<string, number>();
      data.jobs.forEach(j => { const row = asset(j.assetId); const hours = stage(j) === 'Rejected' ? 0 : downtimeOf(j, now, monthStart); if (row && hours) groups.set(groupOf(row), (groups.get(groupOf(row)) || 0) + hours); });
      return [...groups].sort((a, b) => b[1] - a[1]);
    };
    const face = (j: Row) => ({ id: text(j.id), title: text(j.title) || 'Work order', ref: refOf(j), lines: [['Asset', nameOf(j)], ['Priority', priorityOf(j)], ['Assigned', text(j.assignedTo) || 'Nobody yet'], ['Out', outText(downtimeOf(j, now))]] as [string, string][], status: stage(j), tone: TONE[stage(j)] || 'nu' });
    const boardStage = (j: Row) => stage(j) === 'Assigned' ? 'Open' : stage(j) === 'Closed' ? 'Done' : stage(j);
    return {
      title: 'Faults & Work Orders', purpose: 'Assets · anyone reports a fault by scanning the QR; the team turns it into a work order and tracks downtime', crumb: 'Faults & Work Orders', home: HOME, icon: 'tool', titleFirst: true, onRefresh: page.reload, ...(start ? { start } : {}),
      idOf: j => text(j.id), detailRef: refOf, detailTitle: j => text(j.title) || nameOf(j), statusOf: stage, statusTone: TONE, dateOf: j => started(j).slice(0, 10), listTitle: 'Faults and work orders', emptyText: 'No fault or work order yet.',
      searchText: j => [j.title, refOf(j), nameOf(j), j.assetTag, j.assignedTo, j.description].map(text).join(' '),
      columns: [
        { key: 'title', label: 'Job', clamp: true }, { key: 'ref', label: 'Work order', kind: 'ref', value: refOf }, { key: 'asset', label: 'Asset', value: nameOf, clamp: true }, { key: 'priority', label: 'Priority', value: priorityOf }, { key: 'assignedTo', label: 'Assigned to', kind: 'person', value: j => text(j.assignedTo) || '—' },
        { key: 'down', label: 'Downtime', value: j => outText(downtimeOf(j, now)) }, { key: 'cover', label: 'Warranty', value: cover }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const faults = list.filter(j => stage(j) === FAULT);
        const open = list.filter(j => jobOpen(j) && stage(j) !== FAULT);
        const urgent = open.filter(j => RANK[priorityOf(j)] < 2).length;
        const late = open.filter(j => jobLate(j, today)).length;
        const fixed = list.filter(j => jobDone(j) && text(j.doneAt) && jobType(j) !== JOB_TYPES[1] && daysFrom(j.doneAt, today) <= 90).map(j => (Date.parse(text(j.doneAt)) - Date.parse(started(j))) / 86400000);
        const out = down();
        const parts = list.filter(j => stage(j) === 'Waiting for parts');
        const longest = Math.max(0, ...parts.map(j => daysFrom(j.updatedAt || started(j), today)));
        const again = repeats().filter(([, jobs]) => jobs.length > 2).length;
        return [
          { label: 'New fault reports', value: String(faults.length), note: `${faults.filter(j => started(j).slice(0, 10) === today).length} today`, tone: faults.length ? 'cr' : 'ok', icon: 'alert', tab: FAULT },
          { label: 'Open work orders', value: String(open.length), note: `${urgent} high or urgent${late ? ` · ${late} late` : ''}`, tone: late ? 'cr' : urgent ? 'at' : open.length ? 'in' : 'ok', icon: 'tool' },
          { label: 'Time to fix', value: fixed.length ? `${average(fixed).toFixed(1)} days` : '—', note: fixed.length ? 'Average · target 3 days' : 'No repair finished in 90 days', tone: !fixed.length ? 'nu' : average(fixed) <= 3 ? 'ok' : 'at', icon: 'clock' },
          { label: 'Downtime this month', value: outText(sum(out, x => x[1])), note: out.slice(0, 2).map(([name, hours]) => `${name} ${outText(hours)}`).join(' · ') || 'Nothing is out of use', tone: out.length ? 'at' : 'ok', icon: 'cal' },
          { label: 'Waiting for parts', value: String(parts.length), note: parts.length ? `Longest ${plural(longest, 'day')}` : 'None', tone: parts.length ? 'at' : 'ok', icon: 'box', tab: 'Waiting for parts' },
          { label: 'Repeat faults', value: String(again), note: 'Same asset 3 times in 30 days', tone: again ? 'cr' : 'ok', icon: 'refresh' },
        ];
      },
      panels: () => {
        const again = repeats().slice(0, 5);
        const out = down();
        return <>
          <Panel title="Repeat faults · last 30 days" sub="Think about replacing" icon="refresh" empty={!again.length && 'No asset failed twice in 30 days.'}><Bars items={again.map(([id, jobs]) => { const row = asset(id); const cost = sum(jobs, jobCost); return { key: id, label: page.nameOf(id), share: jobs.length / again[0][1].length, text: `${plural(jobs.length, 'fault')}${cost ? ` · ${money(cost)}` : ''}${jobs.find(j => j.cause) ? ` · ${text(jobs.find(j => j.cause)!.cause)}` : ''}${row && replaceNotRepair(row, num(row.repairsTotal)) ? ' · replace' : ''}`, tone: jobs.length > 2 ? 'cr' : 'at' }; })} /></Panel>
          <Panel title={`Downtime by category · ${new Date(`${month}-01`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })}`} sub="Days out of use" icon="chart" empty={!out.length && 'Nothing was out of use this month.'}><Bars items={out.map(([name, hours]) => ({ label: name, share: hours / out[0][1], text: outText(hours), tone: 'at' }))} /></Panel>
        </>;
      },
      tabs: [FAULT, 'Open', 'Waiting for parts', 'In progress', 'Done', ...(data.jobs.some(j => stage(j) === 'Rejected') ? ['Rejected'] : [])].map(label => ({ label, match: (j: Row) => boardStage(j) === label })),
      filters: [{ key: 'priority', label: 'Priority', value: priorityOf, options: PRIORITIES }, { key: 'who', label: 'Assigned to', value: j => text(j.assignedTo) }, { key: 'asset', label: 'Asset', value: nameOf }, { key: 'cause', label: 'Cause', value: j => text(j.cause), options: CAUSES }, { key: 'late', label: 'Finish by', value: j => jobLate(j, today) ? 'Late' : '', options: ['Late'] }],
      views: [{ label: 'Board', render: (rows, open) => <BoardView rows={rows} open={open} stages={[FAULT, 'Open', 'Waiting for parts', 'In progress', 'Done']} stageOf={boardStage} face={face} /> }],
      flow: [FAULT, 'Open', 'Assigned', 'In progress', 'Done', 'Closed'], flowStage: j => stage(j) === 'Waiting for parts' ? 'In progress' : stage(j),
      extraButtons: [{ label: 'Spare parts', icon: 'box', run: () => setOpen('parts') }, { label: 'Damage records', icon: 'shield', run: () => setOpen('damage') }, { label: 'Report a fault', icon: 'alert', form: {
        title: 'Report a fault', submit: 'Send report', flowNote: 'Fault reported → Open → Assigned → In progress → Done → Closed',
        sections: [{ legend: 'Fault', fields: [{ ...picker }, { name: 'problem', label: 'What is wrong', kind: 'textarea', required: true, wide: true }, { name: 'unsafe', label: 'Is it unsafe to use?', kind: 'select', options: ['No', 'Yes'], required: true }, { name: 'photos', label: 'Photos (up to 3)', kind: 'file', wide: true }] }],
        hint: v => v.unsafe === 'Yes' ? <p className="fnote">It is taken out of use now and stays out until it is repaired.</p> : null, onSubmit: async v => { const r = await save('work-orders', { action: 'report', ...v }); return r.error ? r : { message: `${text(r.data?.ref)} sent to the Assets team` }; },
      } }],
      createLabel: 'Raise work order', onCreate: staff ? () => undefined : undefined,
      form: { title: 'Raise work order', submit: 'Raise work order', flowNote: 'Fault reported → Open → Assigned → In progress → Done → Closed', sections: [{ legend: 'Work order', fields: [picker, ...WORK.slice(0, 4), { name: 'out', label: 'Take it out of use until it is done?', kind: 'select', options: ['No', 'Yes'], required: true }, ...WORK.slice(4)] }], hint: coverHint, onSubmit: async v => covered(await save('work-orders', { action: 'raise', ...v }, 'Work order raised')) },
      edit: { title: 'Edit work order', submit: 'Save', sections: [{ legend: 'Work order', fields: WORK.map(f => f.name === 'assignedTo' ? { ...f, required: false } : f) }], values: j => ({ type: jobType(j), priority: priorityOf(j), assignedTo: text(j.assignedTo), estimatedCost: text(j.estimatedCost), problem: text(j.description) || text(j.title) }), onSave: (j, v) => save('work-orders', { action: 'edit', id: j.id, ...v }, 'Saved') },
      canEdit: working,
      actions: [
        { label: 'Accept fault', tone: 'primary', show: j => staff && stage(j) === FAULT, ask: { title: 'Accept fault', submit: 'Accept', initial: j => ({ priority: priorityOf(j) }), note: `A cost above ${money(REPAIR_LIMIT)} goes for approval first.`, fields: [{ name: 'priority', label: 'Priority', kind: 'select', options: PRIORITIES, required: true }, who, { name: 'estimatedCost', label: 'Estimated cost (AED)', kind: 'money' }] }, run: act('accept', 'Fault accepted') },
        { label: 'Reject fault', tone: 'danger', show: j => staff && stage(j) === FAULT, ask: { title: 'Reject fault', submit: 'Reject', note: 'The person who reported it sees your reason.', fields: REASON }, run: act('reject', 'Fault rejected') },
        { label: 'Assign', show: j => working(j) && !held(j), ask: { title: 'Assign', submit: 'Assign', initial: j => ({ assignedTo: text(j.assignedTo) }), fields: [{ ...who, required: true }] }, run: act('assign', 'Assigned') },
        { label: 'Start', show: j => working(j) && !held(j) && stage(j) !== 'In progress', run: j => act('start', 'Started')(j) },
        { label: 'Waiting for parts', show: j => working(j) && !held(j) && stage(j) !== 'Waiting for parts', ask: { title: 'Waiting for parts', submit: 'Save', fields: [{ name: 'part', label: 'Which part', required: true, render: suggest(data.parts.filter(part => part.status !== 'Stopped').map(partLabel)) }, { name: 'due', label: 'Expected on', kind: 'date' }] }, run: act('parts', 'Waiting for parts') },
        { label: 'Use a part', show: j => working(j) && !held(j) && onShelf.length > 0, ask: { title: 'Use a part from stock', submit: 'Use part', note: 'It leaves the stock now and its cost goes on this work order.', fields: [{ name: 'part', label: 'Part', kind: 'select', options: onShelf.map(shelfLabel), required: true }, { name: 'qty', label: 'How many', kind: 'number', required: true }], initial: () => ({ qty: '1' }) }, run: (j, v) => save('work-orders', { action: 'use-part', id: j.id, partId: onShelf.find(part => shelfLabel(part) === v?.part)?.id, qty: v?.qty }, 'Part used') },
        { label: 'Put a part back', show: j => working(j) && !held(j) && used(j).length > 0, ask: { title: 'Put a part back in stock', submit: 'Put back', fields: j => [{ name: 'line', label: 'Part', kind: 'select', options: used(j).map(lineLabel), required: true }, { name: 'qty', label: 'How many', kind: 'number', required: true }], initial: j => ({ line: used(j).length === 1 ? lineLabel(used(j)[0], 0) : '', qty: used(j).length === 1 ? String(used(j)[0].qty) : '' }) }, run: (j, v) => save('work-orders', { action: 'put-back', id: j.id, moveId: used(j).find((part, i) => lineLabel(part, i) === v?.line)?.moveId, qty: v?.qty }, 'Part put back') },
        { label: 'Record damage', show: j => staff && stage(j) !== 'Rejected' && stage(j) !== FAULT && repair(j) && !damageOf(j), run: j => ask(damageAsk(page, { job: j })) },
        { label: 'Mark done', tone: 'primary', show: j => working(j) && !held(j), ask: { title: 'Mark done', submit: 'Mark done', initial: j => ({ cost: used(j).length ? '' : text(j.estimatedCost), condition: 'Good' }), fields: j => [...(repair(j) ? [{ name: 'symptom', label: 'What was seen', kind: 'select', options: SYMPTOMS, required: true }, { name: 'cause', label: 'Cause', kind: 'select', options: CAUSES, required: true }, { name: 'remedy', label: 'Repair', kind: 'select', options: REMEDIES, required: true }] as FormField[] : []), { name: 'resolution', label: 'What was done', kind: 'textarea', required: true }, { name: 'cost', label: used(j).length ? `Other costs (AED), besides ${money(partsTotal(used(j)))} for parts from stock` : 'Final cost (AED)', kind: 'money' }, { name: 'condition', label: 'Condition now', kind: 'select', options: CONDITIONS, required: true }, { name: 'photos', label: 'Photos', kind: 'file' }] }, run: act('done', 'Job done') },
        { label: 'Close', tone: 'primary', show: j => staff && stage(j) === 'Done', run: j => act('close', 'Closed')(j) },
        { label: 'File a claim', show: j => staff && !!j.coverId && !j.claimId, run: () => goto('/assets/warranties') },
      ],
      ...page.extras(),
      more: j => {
        const waits = approval(j);
        return [
          ['Problem', text(j.description) || text(j.title)], ['Type', jobType(j)], ['Reported by', `${page.person(j.requestedBy)} · ${started(j).length > 10 ? stampText(started(j)) : dayText(started(j))}`], ['Finish by', j.dueDate ? `${dayText(j.dueDate)}${jobLate(j, today) ? ` · ${plural(daysFrom(j.dueDate, today), 'day')} late` : ''}` : '—'], ['Cost', jobCost(j) ? money(jobCost(j)) : num(j.estimatedCost) ? `${money(num(j.estimatedCost))} estimated` : '—'],
          ...(held(j) ? [['Approval', waits?.status === 'Waiting' ? `Waiting for ${waits.stage === 'Supervisor' ? page.person(waits.currentApprover) : 'the Assets manager'}. It cannot start before that.` : `${text(waits?.status) || 'Not asked'}. Edit the job to ask again.`] as [string, string]] : []),
          ...(j.partsNote && jobOpen(j) ? [['Part', `${text(j.partsNote)}${j.partsDue ? ` · expected ${dayText(j.partsDue)}` : ''}`] as [string, string]] : []), ...(used(j).length ? [['Parts from stock', `${used(j).map(usedText).join(', ')} · ${money(partsTotal(used(j)))}`] as [string, string]] : []), ...(j.cause ? [['Cause', [j.symptom, j.cause, j.remedy].map(text).filter(Boolean).join(', ')] as [string, string]] : []), ...(j.resolution ? [['What was done', text(j.resolution)] as [string, string]] : []),
          ...(jobOpen(j) && before(j).length ? [['Seen before on this asset', before(j).slice(-3).map(other => `${text(other.cause)} (${dayText(other.completedDate)})`).join(', ')] as [string, string]] : []), ...(damageOf(j) ? [['Damage record', `${text(damageOf(j)!.ref)} · ${text(damageOf(j)!.status)}`] as [string, string]] : []),
        ];
      },
    };
  }, [page, data, today, now, save, asset, staff, ask, start]);

  const rows = useMemo(() => [...data.jobs].sort((a, b) => Number(jobOpen(b)) - Number(jobOpen(a)) || Number(jobStage(b) === FAULT) - Number(jobStage(a) === FAULT) || (jobOpen(a) ? RANK[priorityOf(a)] - RANK[priorityOf(b)] : 0) || text(b.createdAt).localeCompare(text(a.createdAt))), [data.jobs]);
  return <ProtoV2 label="Asset work orders"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} />{open === 'parts' ? <PartsWindow page={page} ask={ask} onClose={() => setOpen('')} /> : open === 'damage' ? <DamageWindow page={page} ask={ask} onClose={() => setOpen('')} /> : null}{node}</ProtoV2>;
}
