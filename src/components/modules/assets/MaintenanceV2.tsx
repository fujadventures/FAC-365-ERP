'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { APPLIES, daysFrom, isSafety, planAssets, JOB_TYPES, jobDone, jobStage, jobType, list, NOT_CHECKED, num, plusDays, STARTERS, text, TRIGGERS, triggerOf, unitOf, worstDue, type Row } from '@/lib/asset-rules';
import { percent, REASON } from '../marketing/useMarketing';
import { Bars, dayText, MonthView, Panel, plural, Steps, sum, type Values } from '../projects/shared';
import { pickAsset } from './parts';
import { leftText } from './RegisterV2';
import { HOME, useAssets, type Service } from './useAssets';

/* Assets · Maintenance Plans (07-Assets--maintenance.html). */

const TONE: Record<string, Tone> = { 'Due soon': 'at', Overdue: 'cr', 'On track': 'ok', Paused: 'nu' };
const KIND: Record<string, string> = { days: 'By date', 'engine hours': 'By engine hours', km: 'By km', uses: 'By uses' };

export default function MaintenanceV2({ start }: { start?: PageConfig<Row>['start'] } = {}) {
  const page = useAssets();
  const { data, today, save, staff, running } = page;

  const config = useMemo<PageConfig<Row>>(() => {
    const services = new Map(data.plans.map(plan => [plan, page.servicesOf(plan)]));
    const worst = (p: Row) => worstDue(services.get(p) || []) as Service | undefined;
    const stage = (p: Row) => p.status === 'Paused' ? 'Paused' : worst(p)?.state || 'On track';
    const applies = (p: Row) => p.appliesTo === APPLIES[0] || !p.appliesTo ? page.nameOf(p.assetId) : `${text(p.appliesTo)} · ${(services.get(p) || []).length}`;
    const next = (p: Row) => { const due = worst(p); if (!due) return 'No asset'; return due.next ? dayText(due.next) : (services.get(p) || []).length > 1 ? `${text(due.asset.name)} ${leftText(due)}` : leftText(due); };
    const act = (action: string, message: string) => (p: Row, v?: Values) => save('maintenance', { action, id: p.id, ...v }, message);
    const fields: FormField[] = [
      { name: 'name', label: 'Plan name', required: true }, { name: 'appliesTo', label: 'Applies to', kind: 'select', options: APPLIES, required: true }, { name: 'assetId', label: 'Asset (when it is for one asset)', wide: true, render: pickAsset(page.usable) }, { name: 'trigger', label: 'Trigger', kind: 'select', options: TRIGGERS, required: true },
      { name: 'interval', label: 'Every', kind: 'number', required: true }, { name: 'warnBefore', label: 'Warn before', kind: 'number' }, { name: 'assignedTo', label: 'Assign to', kind: 'select', options: page.people }, { name: 'lastDone', label: 'Last done on', kind: 'date' },
      { name: 'checklist', label: 'Checklist, one line each', kind: 'textarea', required: true, wide: true },
    ];
    const starter = (v: Values) => { const found = STARTERS.find(s => s.name === v.template); const checks = page.checklists.find(c => c.id === found?.checklist); return found && checks ? { ...found, days: checks.days, items: checks.items } : null; };
    const planned = data.jobs.filter(j => jobType(j) === JOB_TYPES[1] && jobStage(j) !== 'Rejected');
    const coming = running.filter(s => s.state !== 'On track' || (s.next && s.left <= 14)).sort((a, b) => Number(b.state === 'Overdue') - Number(a.state === 'Overdue') || a.left - b.left);
    return {
      title: 'Maintenance Plans', purpose: 'Assets · planned care by date, engine hours, km or number of uses — work orders are made automatically', crumb: 'Maintenance Plans', home: HOME, icon: 'cal', titleFirst: true, onRefresh: page.reload, ...(start ? { start } : {}),
      idOf: p => text(p.id), detailRef: p => text(p.ref) || text(p.id), detailTitle: p => text(p.name), statusOf: stage, statusTone: TONE, dateOf: p => worst(p)?.next || '', listTitle: 'Maintenance plans', emptyText: 'No plan yet. Start with New plan.',
      searchText: p => [p.name, p.ref, applies(p), p.assignedTo].map(text).join(' '),
      columns: [
        { key: 'name', label: 'Plan' }, { key: 'ref', label: 'Ref', kind: 'ref', value: p => text(p.ref) || '—' }, { key: 'appliesTo', label: 'Applies to', value: applies }, { key: 'trigger', label: 'Trigger', value: p => `Every ${num(p.interval).toLocaleString('en-US')} ${unitOf(p)}` },
        { key: 'lastDone', label: 'Last done', kind: 'date', value: p => p.lastDone ? dayText(p.lastDone) : 'Not yet' }, { key: 'next', label: 'Next due', value: next }, { key: 'assignedTo', label: 'Assigned to', kind: 'person', value: p => text(p.assignedTo) || '—' }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: all => {
        const active = all.filter(p => stage(p) !== 'Paused');
        const done = planned.filter(j => jobDone(j) && j.dueDate && j.completedDate && daysFrom(j.completedDate, today) <= 365);
        const intime = done.filter(j => text(j.completedDate).slice(0, 10) <= text(j.dueDate).slice(0, 10)).length;
        const week = running.filter(s => s.state !== 'Overdue' && (s.next ? s.left <= 7 : s.state === 'Due soon'));
        const late = running.filter(s => s.state === 'Overdue');
        const month = planned.filter(j => j.source === 'maintenance plan' && text(j.createdAt).startsWith(today.slice(0, 7))).length;
        const care = data.jobs.filter(j => jobStage(j) !== 'Rejected' && daysFrom(j.createdAt || j.requestedDate, today) <= 365);
        const share = care.length ? Math.round(care.filter(j => jobType(j) === JOB_TYPES[1]).length / care.length * 100) : 0;
        return [
          { label: 'Done on time', value: percent(intime, done.length), note: done.length ? 'Target 95%' : 'No planned job finished yet', tone: !done.length ? 'nu' : intime / done.length >= 0.95 ? 'ok' : 'at', icon: 'check' },
          { label: 'Due in 7 days', value: String(week.length), note: `${week.filter(s => !s.next).length} by hours, km or uses`, tone: week.length ? 'at' : 'ok', icon: 'cal', tab: 'Due soon' },
          { label: 'Overdue', value: String(late.length), note: late.length ? `${late.filter(s => isSafety(s.asset)).length} life-safety` : 'None late', tone: late.length ? 'cr' : 'ok', icon: 'alert', tab: 'Overdue' },
          { label: 'Plans running', value: String(active.length), note: `Cover ${plural(new Set(running.map(s => s.asset.id)).size, 'asset')}`, tone: active.length ? 'in' : 'nu', icon: 'layers' },
          { label: 'Made automatically', value: String(month), note: 'Work orders this month', tone: 'nu', icon: 'tool' },
          { label: 'Planned vs repair', value: care.length ? `${share} / ${100 - share}` : '—', note: '% of work · goal 70 / 30', tone: !care.length ? 'nu' : share >= 70 ? 'ok' : 'at', icon: 'scale' },
        ];
      },
      panels: all => {
        const kinds = Object.entries(KIND).map(([unit, label]) => ({ label, n: all.filter(p => unitOf(p) === unit).length }));
        const most = Math.max(1, ...kinds.map(k => k.n));
        return <>
          <Panel title="Due in the next 14 days" sub="From all plans" icon="cal" empty={!coming.length && 'Nothing is due in the next 14 days.'}><Steps items={coming.slice(0, 6).map(s => ({ key: `${text(s.plan.id)}${text(s.asset.id)}`, date: s.next ? dayText(s.next, false) : leftText(s), text: `${text(s.plan.name)} · ${text(s.asset.name)}`, tone: TONE[s.state] }))} /></Panel>
          <Panel title="Plans by trigger" sub="Number of plans" icon="chart" empty={!sum(kinds, k => k.n) && 'No plan yet.'}><Bars items={kinds.map(k => ({ label: k.label, share: k.n / most, text: String(k.n), tone: 'in' }))} /></Panel>
        </>;
      },
      tabs: Object.keys(TONE).map(label => ({ label, match: (p: Row) => stage(p) === label })),
      filters: [{ key: 'applies', label: 'Applies to', value: p => text(p.appliesTo) || APPLIES[0] }, { key: 'who', label: 'Assigned to', value: p => text(p.assignedTo) }],
      views: [{ label: 'Calendar view', render: (rows, open) => {
        // A plan by date repeats, so the coming year shows every turn; plans by hours, km or uses have no date.
        const items = rows.filter(p => unitOf(p) === 'days' && p.status !== 'Paused').flatMap(p => (services.get(p) || []).flatMap(s => Array.from({ length: Math.min(24, Math.ceil(365 / Math.max(1, num(p.interval)))) }, (_, i) => ({ id: `${text(p.id)}${text(s.asset.id)}${i}`, date: plusDays(s.next, i * num(p.interval)), title: `${text(p.name)}: ${text(s.asset.name)}`, tone: i ? 'nu' as Tone : TONE[s.state], open: () => open(p) }))));
        return <><MonthView items={items} />{rows.some(p => unitOf(p) !== 'days') ? <p className="fnote">Plans by engine hours, km or uses have no fixed date. They are in the table.</p> : null}</>;
      } }],
      flow: ['Planned', 'Due', 'Work order made', 'Done'], flowStage: p => (services.get(p) || []).some(s => s.link?.openWorkOrderId) ? 'Work order made' : stage(p) === 'On track' || stage(p) === 'Paused' ? 'Planned' : 'Due',
      createLabel: 'New plan', onCreate: staff ? () => undefined : undefined,
      form: {
        title: 'New plan', submit: 'Save plan', flowNote: 'Planned → Due → Work order made → Done', sections: [{ legend: 'Plan', fields: [{ name: 'template', label: 'Start from a ready plan or a checklist', kind: 'select', options: [...STARTERS.map(s => s.name), ...page.checklists.map(c => c.name)], wide: true }, ...fields, { name: 'checked', label: 'Checked against the maker’s manual', kind: 'select', options: ['Yes', NOT_CHECKED], required: true }] }],
        onValue: (name, v): Values => name === 'template' && starter(v) ? { name: starter(v)!.name, appliesTo: starter(v)!.appliesTo, trigger: TRIGGERS[0], interval: String(starter(v)!.days), warnBefore: '14', checklist: starter(v)!.items.join('\n') } : name === 'template' ? { checklist: page.checklists.find(c => c.name === v.template)?.items.join('\n') || v.checklist || '' } : {},
        hint: v => <>{starter(v) ? <p className="rnote at"><span>A ready plan for {plural(planAssets({ appliesTo: starter(v)!.appliesTo }, data.assets).length, 'asset')}. The {starter(v)!.days} days are only a first suggestion. Change them to what the maker’s manual says.</span></p> : null}{v.checked === NOT_CHECKED ? <p className="fnote">The plan is saved but paused: no work order is made until somebody checks the manual and presses Resume.</p> : null}{v.trigger ? <p className="fnote">{v.trigger === TRIGGERS[0] ? 'Every and Warn before are in days.' : `Every and Warn before are in ${v.trigger.replace('Every N ', '')}. The count starts from the reading today.`} When it is due, a work order is made by itself.</p> : null}</>, onSubmit: v => save('maintenance', { ...v, action: 'save' }, 'Plan saved'),
      },
      edit: { title: 'Edit plan', submit: 'Save plan', sections: [{ legend: 'Plan', fields: fields }], values: p => ({ name: text(p.name), appliesTo: text(p.appliesTo) || APPLIES[0], assetId: text(p.assetId), trigger: triggerOf(p), interval: text(p.interval), warnBefore: text(p.warnBefore), assignedTo: text(p.assignedTo), lastDone: text(p.lastDone).slice(0, 10), checklist: list<string>(p.checklist).join('\n') }), onSave: (p, v) => save('maintenance', { ...v, action: 'save', id: p.id }, 'Plan saved') },
      canEdit: () => staff,
      actions: [
        { label: 'Make work order now', tone: 'primary', show: p => staff && p.status !== 'Paused', run: async p => { const r = await act('make', '')(p); return r.error ? r : { message: `${plural(num(r.data?.count), 'work order')} made` }; } },
        { label: 'Pause', show: p => staff && p.status !== 'Paused', ask: { title: 'Pause plan', submit: 'Pause', note: 'No work order is made while it is paused.', fields: REASON }, run: act('pause', 'Plan paused') },
        { label: 'Resume', tone: 'primary', show: p => staff && p.status === 'Paused' && p.makerChecked !== NOT_CHECKED, run: p => act('resume', 'Plan running')(p) },
        { label: 'Manual checked: start', tone: 'primary', show: p => staff && p.status === 'Paused' && p.makerChecked === NOT_CHECKED, ask: { title: 'Start the plan', submit: 'Start', note: 'Start it only when the days and the checklist agree with the maker’s manual. Use Edit to change them.', fields: [{ name: 'reason', label: 'Which manual or who checked it', required: true }] }, run: act('resume', 'Plan running') },
      ],
      ...page.extras(),
      more: p => [
        ...(p.makerChecked ? [['Maker’s manual', p.makerChecked === NOT_CHECKED ? 'Not checked yet, so the plan is paused' : 'Checked'] as [string, string]] : []), ['Checklist', list<string>(p.checklist).join('; ') || '—'], ['Warn before', `${num(p.warnBefore).toLocaleString('en-US')} ${unitOf(p)}`],
        ...(services.get(p) || []).slice(0, 12).map((s): [string, string] => [text(s.asset.name), `${s.state} · ${s.next ? dayText(s.next) : leftText(s)}${s.link?.openWorkOrderId ? ' · work order open' : ''}`]), ...((services.get(p) || []).length > 12 ? [['More', `${(services.get(p) || []).length - 12} other assets`] as [string, string]] : []),
      ],
    };
  }, [page, data, today, save, staff, running, start]);

  return <ProtoV2 label="Maintenance plans"><PageV2 config={config} rows={data.plans} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
