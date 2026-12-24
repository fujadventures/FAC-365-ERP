'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import {
  actionsOf, AUTO_SOURCES, AUTOMATIC, autoSourceOf, BY_OWNER, FREQUENCIES, frequencyOf, hasTarget, KINDS, KPI_STATES, MEASURES, missesYear, num, offTarget, periodLabel, periodOf, PILLARS, shiftPeriod, SOURCES, targetText, text, UNITS, unitText, WAITING, whatIf, type Rec,
} from '@/lib/strategy-rules';
import { CardsView, dayText, plural, stampText, type Values } from '../projects/shared';
import { facts, HOME, share, useStrategy } from './useStrategy';

/* Strategy · KPIs & Scorecard (13-Strategy--kpis.html). */

const TONE: Record<string, Tone> = { 'On target': 'ok', 'Slightly off': 'at', 'Off target': 'cr', 'No reading': 'nu' };

export default function ScorecardV2() {
  const page = useStrategy();
  const { data, today, save, staff, faces, people, person, goals } = page;
  // The KPIs with a target or a goal come first; the rest of the official catalogue waits for one.
  const rows = useMemo(() => data.kpis.filter(k => k.status !== 'retired').sort((a, b) => Number(hasTarget(b)) - Number(hasTarget(a)) || Number(!!b.goalId) - Number(!!a.goalId) || text(a.name).localeCompare(text(b.name))), [data.kpis]);

  const config = useMemo<PageConfig<Rec>>(() => {
    const face = (k: Rec) => faces.get(text(k.id))!;
    const stage = (k: Rec) => face(k).status;
    const waiting = (k: Rec) => data.targets.find(t => t.kpiId === k.id && t.status === WAITING);
    const { bare } = offTarget(rows, faces, data.actions);
    const late = (k: Rec) => bare.includes(k);
    const last = (k: Rec) => periodOf(today, frequencyOf(k));
    const goalOf = (k: Rec) => page.goalName(k.goalId);
    const pillar = (k: Rec) => text(data.goals.find(g => g.id === k.goalId)?.pillar) || 'Not linked to a goal';
    const isAuto = (v: Values) => v.source === AUTOMATIC;
    const autoOf = (v: Values) => AUTO_SOURCES.find(s => s.label === v.autoSource);
    const fields = (withTarget: boolean): FormField[] => [
      { name: 'name', label: 'Name', required: true, wide: true }, { name: 'goalId', label: 'Goal', kind: 'select', options: goals.all, required: true, wide: true }, { name: 'kind', label: 'Kind', kind: 'select', options: KINDS, required: true }, { name: 'owner', label: 'Owner', kind: 'select', options: people, required: true },
      { name: 'source', label: 'Source', kind: 'select', options: SOURCES, required: true }, { name: 'autoSource', label: 'ERP figure, when automatic', kind: 'select', optionsOf: v => isAuto(v) ? AUTO_SOURCES.map(s => s.label) : [] },
      { name: 'unit', label: 'Unit', kind: 'select', options: UNITS, required: true }, { name: 'frequency', label: 'Frequency', kind: 'select', options: FREQUENCIES, required: true }, { name: 'measure', label: 'How a year is counted', kind: 'select', options: Object.values(MEASURES), required: true }, { name: 'higher', label: 'Higher is better', kind: 'select', options: ['Yes', 'No'], required: true },
      ...(withTarget ? [{ name: 'target', label: 'Target for the year', kind: 'number' as const, required: true }] : []), { name: 'formula', label: 'Formula', kind: 'textarea', wide: true },
    ];
    const fill = (name: string, v: Values): Values => {
      const source = autoOf(v);
      if (name === 'source' && !isAuto(v)) return { autoSource: '' };
      return name === 'autoSource' && source ? { unit: source.unit, measure: MEASURES[source.measure], higher: source.higher ? 'Yes' : 'No', formula: source.formula } : {};
    };
    const body = (v: Values, action: string, extra: Rec = {}) => ({ ...v, action, goalId: goals.id(v.goalId), ...extra });
    const lineOf = (k: Rec): [string, string][] => [['Actual', unitText(face(k).actual, k.unit)], ['Target', targetText(k)], ['Year-end forecast', unitText(face(k).forecast, k.unit)], ['Trend', face(k).trend], ['Owner', person(k.owner)]];
    const card = (k: Rec) => ({ id: text(k.id), title: text(k.name), ref: [text(k.goalId), text(k.kind)].filter(Boolean).join(' · '), status: stage(k), tone: TONE[stage(k)], ...(face(k).reached === null ? {} : { progress: Math.min(100, face(k).reached!) }), lines: lineOf(k) });
    const tryAnswer = (k: Rec, v: Values): string => { const result = whatIf(k, face(k), Math.max(-90, Math.min(200, Number(v.percent) || 0))); return result ? `The year would end at ${unitText(result.forecast, k.unit)}, ${result.reached}% of the target ${targetText(k)}.` : 'This KPI needs a target and at least one approved reading first.'; };
    const picks = rows.filter(k => hasTarget(k) && face(k).actual !== null).map(k => text(k.name));
    return {
      title: 'KPIs & Scorecard', purpose: 'Strategy · the scorecard: every KPI with target, actual, where the number comes from and where it will end the year', crumb: 'KPIs & Scorecard', home: HOME, icon: 'chart', titleFirst: true, onRefresh: page.reload,
      note: <span><b>Most KPIs should fill themselves from ERP data</b> (visitors, bookings, incidents, surveys). Owners only type a number when there is no source, and must attach evidence.</span>,
      idOf: k => text(k.id), detailRef: k => text(k.jdRef) ? `Official KPI · ${text(k.jdRef)}` : text(k.kind) || 'KPI', detailTitle: k => text(k.name), statusOf: stage, statusTone: TONE, dateOf: () => undefined, searchText: k => [k.name, k.owner, k.unitName, k.goalId, k.jdRef].map(text).join(' '), listTitle: 'KPIs', emptyText: 'No KPI yet.',
      columns: [
        { key: 'name', label: 'KPI', clamp: true }, { key: 'goalId', label: 'Goal', kind: 'ref' }, { key: 'kind', label: 'Kind' }, { key: 'owner', label: 'Owner', kind: 'person', value: k => person(k.owner) }, { key: 'target', label: 'Target', kind: 'num', value: targetText },
        { key: 'actual', label: 'Actual', kind: 'num', value: k => unitText(face(k).actual, k.unit) }, { key: 'forecast', label: 'Year-end forecast', kind: 'num', value: k => unitText(face(k).forecast, k.unit) }, { key: 'trend', label: 'Trend', value: k => face(k).trend }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const set = list.filter(hasTarget);
        const read = set.filter(k => stage(k) !== KPI_STATES[3]);
        const on = read.filter(k => stage(k) === KPI_STATES[0]).length;
        const off = read.filter(k => stage(k) === KPI_STATES[2]);
        const miss = set.filter(k => missesYear(k, face(k))).length;
        const auto = list.filter(k => k.autoSource).length;
        const none = set.filter(k => !data.readings.some(r => r.kpiId === k.id && r.status === 'approved' && periodOf(r.period, frequencyOf(k)) >= shiftPeriod(last(k), -1, frequencyOf(k))) && !(k.autoSource && face(k).lastPeriod)).length;
        const bareHere = off.filter(late).length;
        return [
          { label: 'KPIs', value: String(list.length), note: `${set.length} with a target`, tone: 'in', icon: 'chart' },
          { label: 'On target', value: share(on, read.length), note: read.length ? `${on} of ${read.length} with a reading` : 'No reading yet', tone: !read.length ? 'nu' : on / read.length >= 0.75 ? 'ok' : 'at', icon: 'check', tab: 'On target' },
          { label: 'Off target', value: String(off.length), note: off.length ? bareHere ? `${bareHere} without an action` : 'Each has an action' : 'None', tone: bareHere ? 'cr' : off.length ? 'at' : 'ok', icon: 'alert', tab: 'Off target' },
          { label: 'No reading this period', value: String(none), note: none ? 'Remind the owner' : set.length ? 'All in' : 'No target set yet', tone: none ? 'at' : 'ok', icon: 'clock', tab: 'No reading' },
          { label: 'Filled automatically', value: String(auto), note: 'From ERP data', tone: auto ? 'ok' : 'nu', icon: 'cpu', tab: 'Automatic' },
          { label: 'Forecast to miss year-end', value: String(miss), note: miss ? 'At the pace of today' : 'None', tone: miss ? 'cr' : 'ok', icon: 'target', tab: 'Will miss' },
        ];
      },
      tabs: [...KPI_STATES.map(label => ({ label, match: (k: Rec) => stage(k) === label })), ...KINDS.map(label => ({ label, match: (k: Rec) => k.kind === label })), { label: 'Automatic', match: k => !!k.autoSource }, { label: 'Will miss', match: k => missesYear(k, face(k)) }, { label: 'Target waiting', match: k => !!waiting(k) }],
      filters: [{ key: 'goal', label: 'Goal', value: k => goalOf(k) || 'No goal' }, { key: 'owner', label: 'Owner', value: k => person(k.owner) }, { key: 'frequency', label: 'Frequency', value: frequencyOf }],
      views: [
        { label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={card} /> },
        { label: 'Scorecard', render: (list, open) => <>{[...PILLARS, 'Not linked to a goal'].map(name => ({ name, own: list.filter(k => pillar(k) === name) })).filter(group => group.own.length).map(group => (
          <section key={group.name} style={{ marginBlockEnd: 18 }}><h3 style={{ margin: '4px 0 10px' }}>{group.name} <span className="muted">· {plural(group.own.length, 'KPI')}</span></h3><CardsView rows={group.own.slice(0, 60)} open={open} face={card} />{group.own.length > 60 ? <p className="muted">{group.own.length - 60} more. Use the filters or the table to see them.</p> : null}</section>
        ))}</> },
      ],
      flow: ['Defined', 'Target approved', 'Readings', 'Year-end result'], flowStage: k => face(k).actual !== null && hasTarget(k) ? 'Readings' : hasTarget(k) ? 'Target approved' : 'Defined',
      extraButtons: [
        ...(picks.length ? [{ label: 'What-if', icon: 'sparkle' as const, preset: { percent: '10' }, form: { title: 'What if the pace changes?', submit: 'Close', sections: [{ legend: 'What-if', fields: [{ name: 'kpi', label: 'KPI', kind: 'select', options: picks, required: true, wide: true }, { name: 'percent', label: 'Change of the pace for the rest of the year (%)', kind: 'number', required: true }] as FormField[] }], hint: (v: Values) => { const k = rows.find(item => text(item.name) === v.kpi); return <p className="fnote">{k ? tryAnswer(k, v) : 'Choose a KPI to see the answer here. Nothing is saved.'}</p>; }, onSubmit: () => ({}) } }] : [{ label: 'What-if', icon: 'sparkle' as const, disabledReason: 'It needs a KPI with a target and an approved reading.' }]),
        { label: 'Balanced scorecard view', icon: 'grid' as const, view: 'Scorecard' },
      ],
      ...(staff ? { createLabel: 'New KPI', onCreate: () => undefined, form: {
        title: 'New KPI', submit: 'Save KPI', flowNote: 'Defined → Target approved → Readings → Year-end result', sections: [{ legend: 'KPI', fields: fields(true) }], onValue: fill,
        hint: (v: Values) => <p className="fnote">{isAuto(v) ? autoOf(v) ? `Filled from ${autoOf(v)!.from}. Nobody types it.` : 'Choose which ERP figure fills it.' : v.higher === 'No' ? 'Zero is allowed as a target when lower is better.' : 'The target counts after another Strategy officer or the General Manager approves it.'}</p>,
        onSubmit: (v: Values) => save('scorecard', body(v, 'create'), 'KPI saved'),
      } } : {}),
      edit: { title: 'Edit KPI', submit: 'Save changes', sections: [{ legend: 'KPI', fields: fields(false) }], values: k => ({ name: text(k.name), goalId: goals.label(k.goalId), kind: text(k.kind), owner: people.includes(person(k.owner)) ? person(k.owner) : '', source: k.autoSource ? AUTOMATIC : BY_OWNER, autoSource: autoSourceOf(k)?.label || '', unit: UNITS.includes(text(k.unit)) ? text(k.unit) : '', frequency: frequencyOf(k), measure: MEASURES[text(k.measure) || 'latest'], higher: k.direction === 'lower' ? 'No' : 'Yes', formula: text(k.formula) }), onSave: (k, v) => save('scorecard', body(v, 'update', { id: k.id }), 'KPI saved') },
      canEdit: () => staff,
      onDelete: k => save('scorecard', { action: 'delete', id: k.id }, 'KPI deleted'), canDelete: k => !staff ? false : k.jdRef ? 'This KPI comes from the approved job cards and stays.' : hasTarget(k) || data.readings.some(r => r.kpiId === k.id) ? 'A KPI with a target or readings stays on record. Stop it instead.' : true,
      actions: [
        ...['approve', 'return', 'reject'].map((action, at) => ({ label: ['Approve target', 'Return target', 'Reject target'][at], tone: (['primary', undefined, 'danger'] as const)[at], show: (k: Rec) => page.mayDecide(waiting(k)), ask: { title: ['Approve target', 'Return target', 'Reject target'][at], submit: ['Approve', 'Return', 'Reject'][at], fields: [{ name: 'reason', label: at ? 'Reason' : 'Note (optional)', kind: 'textarea' as const, required: at > 0 }] }, run: (k: Rec, v?: Values) => save('scorecard', { ...v, action, id: waiting(k)?.id }, 'Decision saved') })),
        { label: 'Enter reading', tone: 'primary', show: k => !k.autoSource && hasTarget(k) && !data.readings.some(r => r.kpiId === k.id && periodOf(r.period, frequencyOf(k)) === last(k) && ['submitted', 'approved'].includes(text(r.status))), ask: { title: 'Enter reading', submit: 'Submit', note: 'The figure counts after the Strategy review.', initial: k => ({ period: periodLabel(last(k), frequencyOf(k)) }), fields: k => [{ name: 'period', label: 'Period', kind: 'select', options: [0, 1, 2, 3].map(back => periodLabel(shiftPeriod(last(k), -back, frequencyOf(k)), frequencyOf(k))), required: true }, { name: 'value', label: `Actual value (${text(k.unit)})`, kind: 'number', required: true }, { name: 'note', label: 'What happened and why', kind: 'textarea', required: true, wide: true }, { name: 'next', label: 'Next steps (optional)', kind: 'textarea', wide: true }, { name: 'files', label: 'Evidence', kind: 'file', required: true, wide: true }] }, run: (k, v) => save('updates', { ...v, action: 'submit', sourceId: k.id }, 'Reading sent') },
        { label: 'Change target', show: k => staff && !waiting(k), ask: { title: 'Change target', submit: 'Send for approval', note: 'The old target stays until this one is approved.', fields: k => [{ name: 'target', label: `New target (${text(k.unit) || 'set the unit first'})`, kind: 'number', required: true }, { name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true }] }, run: (k, v) => save('scorecard', { ...v, action: 'target', id: k.id }, 'Target sent') },
        { label: 'Run what-if', show: k => whatIf(k, face(k), 0) !== null, ask: { title: 'What if the pace changes?', submit: 'Work it out', note: 'Nothing is saved.', initial: () => ({ percent: '10' }), fields: [{ name: 'percent', label: 'Change of the pace for the rest of the year (%)', kind: 'number', required: true }] }, run: (k, v = {}) => ({ message: tryAnswer(k, v) }) },
        { label: 'Add action', show: k => staff && stage(k) === KPI_STATES[2], ask: { title: 'Add corrective action', submit: 'Add action', fields: [{ name: 'actionTitle', label: 'What will be done?', required: true, wide: true }, { name: 'actionOwner', label: 'Owner', kind: 'select', options: people, required: true }, { name: 'actionDue', label: 'Due date', kind: 'date', required: true }] }, run: (k, v) => save('risks', { ...v, action: 'add-action', fromType: 'kpi', fromId: k.id }, 'Action added') },
        { label: 'Stop using', tone: 'danger', show: k => staff, ask: { title: 'Stop using this KPI', submit: 'Stop using', note: 'Its history stays on record.', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] }, run: (k, v) => save('scorecard', { ...v, action: 'retire', id: k.id }, 'KPI stopped') },
      ],
      ...page.extras<Rec>(),
      more: k => {
        const ask = waiting(k);
        const f = face(k);
        return facts([
          ['Goal', goalOf(k) || 'Not linked yet'], ['Data source', k.autoSource ? `${AUTOMATIC} · ${autoSourceOf(k)?.from}` : BY_OWNER], ['Formula', k.formula || 'Not written yet'], ['Frequency', frequencyOf(k)], ['How a year is counted', MEASURES[text(k.measure) || 'latest']], ['Higher is better', k.direction === 'lower' ? 'No' : 'Yes'], ['Unit', k.unitName],
          ['Result against target', f.reached === null ? '' : `${f.reached}%`], ...f.points.slice(-6).map((p): [string, unknown] => [periodLabel(p.period, frequencyOf(k)), unitText(p.value, k.unit)]), ['New target waiting', ask ? `${unitText(num(ask.to), k.unit)}: ${text(ask.reason)} (${page.waitsFor(ask)})` : ''],
          ...data.targets.filter(t => t.kpiId === k.id && t.status !== WAITING).slice(-4).map((t): [string, unknown] => ['Target change', `${t.from === null ? 'First' : unitText(num(t.from), k.unit)} to ${unitText(num(t.to), k.unit)} · ${text(t.status)} · ${stampText(t.decidedAt || t.createdAt)}`]),
          ...actionsOf(data.actions, 'kpi', k.id).map((a): [string, unknown] => ['Corrective action', `${text(a.id)} ${text(a.title)} · ${text(a.status)} · by ${dayText(a.due)}`]),
        ]);
      },
    };
  }, [page, data, rows, today, save, staff, faces, people, person, goals]);

  return <ProtoV2 label="KPIs and scorecard"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
