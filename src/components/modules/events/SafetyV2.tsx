'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { applyBy, eventStage, incidentOpen, LEAD_DAYS, lateToApply, leadDays, LEVELS, num, permitStage, riskLevel, riskScore, riskStage, type Rec } from '@/lib/events-rules';
import { agoDays, percent, REASON, text } from '../marketing/useMarketing';
import { Bars, dayText, Facts, iso, Panel, plural, type Values } from '../projects/shared';
import { HOME, useEvents } from './useEvents';

/* Events · Safety, Permits & Risk (10-Events--safety.html). Permits, risks and incidents in one register. */

const TONE: Record<string, Tone> = { 'Not started': 'nu', Applied: 'in', 'Waiting authority': 'at', Approved: 'ok', 'Open risk': 'cr', Controlled: 'ok', Rejected: 'cr', 'Open incident': 'cr', 'Closed incident': 'nu' };
type Kind = 'Permit' | 'Risk' | 'Incident';
interface Row { id: string; kind: Kind; raw: Rec }

export default function SafetyV2() {
  const page = useEvents();
  const { data, today, year, save, events, eventOf, eventName, mayChange, person } = page;
  const rows = useMemo<Row[]>(() => {
    const of = (list: Rec[], kind: Kind) => list.map(raw => ({ id: text(raw.id), kind, raw }));
    const due = (r: Row) => iso(r.raw.neededBy || r.raw.targetDate || r.raw.reportedDate) || '9';
    return [...of(data.permits, 'Permit'), ...of(data.risks, 'Risk'), ...of(data.incidents, 'Incident')].sort((a, b) => due(a).localeCompare(due(b)));
  }, [data.permits, data.risks, data.incidents]);

  const config = useMemo<PageConfig<Row>>(() => {
    const stage = (r: Row) => r.kind === 'Permit' ? permitStage(r.raw) : r.kind === 'Risk' ? riskStage(r.raw) : incidentOpen(r.raw) ? 'Open incident' : 'Closed incident';
    const name = (r: Row) => text(r.kind === 'Permit' ? r.raw.permitType : r.kind === 'Risk' ? r.raw.description : r.raw.type) || r.kind;
    const owner = (r: Row) => r.kind === 'Permit' ? text(r.raw.issuingAuthority) || '—' : person(r.kind === 'Risk' ? r.raw.owner : r.raw.responsiblePerson || r.raw.reportedBy);
    const due = (r: Row) => iso(r.kind === 'Permit' ? r.raw.neededBy : r.kind === 'Risk' ? r.raw.targetDate : r.raw.reportedDate);
    const score = (r: Row) => r.kind !== 'Risk' || !riskScore(r.raw) ? r.kind === 'Incident' ? text(r.raw.severity) || '—' : '—' : r.raw.likelihood && r.raw.impact ? `${text(r.raw.likelihood)} × ${text(r.raw.impact)} = ${riskScore(r.raw)}` : String(riskScore(r.raw));
    const control = (r: Row) => text(r.kind === 'Permit' ? r.raw.conditions : r.kind === 'Risk' ? r.raw.preventiveControls : r.raw.correctiveActions);
    const may = (r: Row) => mayChange(r.raw, r.raw.owner, r.raw.responsibleEmployee, r.raw.responsiblePerson);
    const late = (r: Row) => r.kind === 'Permit' && lateToApply(r.raw, eventOf(r.raw.eventId), today);
    const levels = LEVELS;
    const fields: FormField[] = [
      { name: 'type', label: 'Type', kind: 'select', options: ['Permit', 'Risk'], required: true }, { name: 'event', label: 'Event', kind: 'select', options: page.eventLabels(), required: true }, { name: 'name', label: 'Name', required: true },
      { name: 'owner', label: 'Authority or owner', kind: 'select', optionsOf: v => v.type === 'Risk' ? page.leads : [...new Set([...Object.keys(LEAD_DAYS), ...data.permits.map(p => text(p.issuingAuthority)), 'Insurance company', 'Other authority'])].filter(Boolean), required: true },
      { name: 'likelihood', label: 'Likelihood', kind: 'select', optionsOf: v => v.type === 'Permit' ? [] : levels }, { name: 'impact', label: 'Impact', kind: 'select', optionsOf: v => v.type === 'Permit' ? [] : levels },
      { name: 'control', label: 'Control', kind: 'textarea', wide: true }, { name: 'due', label: 'Due', kind: 'date', required: true }, { name: 'files', label: 'Document', kind: 'file', wide: true },
    ];
    const hint = (v: Values) => {
      if (v.type === 'Risk') { const n = riskScore({ likelihood: v.likelihood, impact: v.impact }); return n ? <p className="fnote">Risk score {n}: {riskLevel(n)}.{n >= 6 ? ' The event cannot go live until this risk has a control.' : ''}</p> : <p className="fnote">A risk needs a likelihood and an impact.</p>; }
      if (!v.owner || !v.due) return null;
      const by = applyBy({ issuingAuthority: v.owner, neededBy: v.due });
      return <p className="fnote">{v.owner} needs {leadDays(v.owner)} days, so apply by {dayText(by)}.{by < today ? ' That day has passed.' : ''}</p>;
    };
    const act = (action: string, message: string) => (r: Row, v?: Values) => save('safety', { action, id: r.id, ...v }, message);
    const recorded = [...data.incidents].sort((a, b) => iso(b.reportedDate).localeCompare(iso(a.reportedDate)));
    return {
      title: 'Safety, Permits & Risk', purpose: 'Events · what must be approved and controlled before an event opens', crumb: 'Safety, Permits & Risk', home: HOME, icon: 'shield', titleFirst: true, onRefresh: page.reload,
      idOf: r => r.id, detailRef: r => text(r.raw.permitNo || r.raw.riskNo || r.raw.incidentNo || r.id), detailTitle: name, statusOf: stage, statusTone: TONE, dateOf: due,
      searchText: r => [name(r), r.kind, owner(r), eventName(r.raw), control(r)].join(' '), listTitle: 'Permits and risks', emptyText: 'Nothing recorded yet. Start with Add permit or risk.',
      columns: [
        { key: 'name', label: 'Item', value: name }, { key: 'kind', label: 'Type' }, { key: 'event', label: 'Event', value: r => eventName(r.raw) }, { key: 'owner', label: 'Authority or owner', value: owner }, { key: 'score', label: 'Risk score', value: score },
        { key: 'due', label: 'Due', kind: 'date', value: r => dayText(due(r)) }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const permits = list.filter(r => r.kind === 'Permit');
        const approved = permits.filter(r => stage(r) === 'Approved').length;
        const slow = permits.filter(late);
        const risks = list.filter(r => stage(r) === 'Open risk');
        const high = risks.filter(r => riskScore(r.raw) >= 6).length;
        const accidents = list.filter(r => r.kind === 'Incident' && due(r).startsWith(year));
        const running = data.events.filter(e => ['Approved', 'Live', 'Completed'].includes(eventStage(e)));
        const briefed = running.filter(e => data.briefings.some(b => b.eventId === e.id)).length;
        const waiting = permits.filter(r => ['Applied', 'Waiting authority'].includes(stage(r)));
        return [
          { label: 'Permits approved', value: `${approved} / ${permits.length}`, note: !permits.length ? 'None recorded yet' : approved === permits.length ? 'All approved' : `${permits.length - approved} still to get`, tone: !permits.length ? 'nu' : approved === permits.length ? 'ok' : 'at', icon: 'shield', tab: 'Approved' },
          { label: 'Late to apply', value: String(slow.length), note: slow[0] ? `${eventName(slow[0].raw)} · lead time ${leadDays(slow[0].raw.issuingAuthority)} days` : 'None late', tone: slow.length ? 'cr' : 'ok', icon: 'clock', tab: 'Not started' },
          { label: 'Open risks', value: String(risks.length), note: `${high} high`, tone: high ? 'cr' : risks.length ? 'at' : 'ok', icon: 'alert', tab: 'Open risk' },
          { label: `Incidents · ${year}`, value: String(accidents.length), note: accidents.length ? `${accidents.filter(r => incidentOpen(r.raw)).length} open · ${accidents.filter(r => r.raw.severity === 'High').length} high` : 'None recorded', tone: accidents.some(r => incidentOpen(r.raw)) ? 'cr' : 'ok', icon: 'flag', tab: 'Incidents' },
          { label: 'Safety briefings done', value: percent(briefed, running.length), note: running.length ? `${briefed} of ${plural(running.length, 'event')}` : 'No approved event', tone: !running.length ? 'nu' : briefed === running.length ? 'ok' : 'at', icon: 'users' },
          { label: 'Waiting authority', value: String(waiting.length), note: waiting[0] ? `${owner(waiting[0])} · ${plural(agoDays(waiting[0].raw.applicationDate, today), 'day')}` : 'None waiting', tone: waiting.length ? 'at' : 'ok', icon: 'bank', tab: 'Waiting authority' },
        ];
      },
      tabs: [...['Not started', 'Applied', 'Waiting authority', 'Approved', 'Open risk', 'Controlled', 'Rejected'].map(label => ({ label, match: (r: Row) => stage(r) === label })), { label: 'Incidents', match: r => r.kind === 'Incident' }],
      filters: [{ key: 'kind', label: 'Type', value: r => r.kind }, { key: 'event', label: 'Event', value: r => eventName(r.raw) }],
      note: <><b>An event cannot go live</b> until every permit is approved and every high risk has a control. Apply dates are worked out back from each authority’s lead time.</>,
      panels: () => {
        const risks = rows.filter(r => r.kind === 'Risk');
        const count = (level: string) => risks.filter(r => riskLevel(riskScore(r.raw)) === level).length;
        const most = Math.max(1, ...levels.map(count));
        return <>
          <Panel title="Authority lead times" sub="Apply at least this many days before" icon="bank"><Facts items={Object.entries(LEAD_DAYS).map(([authority, days]) => [authority, `${days} days`])} /></Panel>
          <Panel title="Risks by level" sub="Open and controlled · all events" icon="chart" empty={!risks.length && 'No risks recorded yet.'}>
            <Bars items={([['High', '6–9', 'cr'], ['Medium', '3–5', 'at'], ['Low', '1–2', 'ok']] as const).map(([level, range, tone]) => ({ key: level, label: `${level} (${range})`, share: count(level) / most, text: String(count(level)), tone }))} />
          </Panel>
        </>;
      },
      flow: ['Not started', 'Applied', 'Waiting authority', 'Approved'], flowStage: r => r.kind === 'Permit' ? stage(r) : '',
      extraButtons: [
        { label: 'Safety briefing', icon: 'users', form: { title: 'Safety briefing', submit: 'Save briefing', onSubmit: v => save('safety', { action: 'briefing', ...v, eventId: events.id(v.event) }, 'Briefing saved'), sections: [{ legend: 'Briefing', fields: [{ name: 'event', label: 'Event', kind: 'select', options: page.eventLabels(['Approved', 'Live']), required: true }, { name: 'date', label: 'Date', kind: 'date', required: true }, { name: 'people', label: 'People briefed', kind: 'number', required: true }, { name: 'topics', label: 'Topics', kind: 'textarea', required: true, wide: true }] }] } },
        { label: 'Incident log', icon: 'flag', form: {
          title: 'Incident log', submit: 'Add incident', onSubmit: v => save('safety', { action: 'incident', ...v, eventId: events.id(v.event) }, 'Incident recorded'),
          sections: [{ legend: 'New incident', fields: [{ name: 'event', label: 'Event', kind: 'select', options: page.eventLabels(['Approved', 'Live', 'Completed']), required: true }, { name: 'date', label: 'Date', kind: 'date', required: true }, { name: 'type', label: 'Kind of incident', required: true }, { name: 'severity', label: 'Severity', kind: 'select', options: levels, required: true }, { name: 'person', label: 'Who follows it up', kind: 'select', options: page.leads }, { name: 'description', label: 'What happened', kind: 'textarea', required: true, wide: true }, { name: 'files', label: 'Photos or report', kind: 'file', wide: true }] }],
          hint: () => <p className="fnote">{recorded.length ? `Recorded so far: ${recorded.slice(0, 4).map(i => `${text(i.type)} (${dayText(i.reportedDate)}, ${incidentOpen(i) ? 'open' : 'closed'})`).join('; ')}. All of them are under the Incidents tab.` : 'No incident recorded yet.'}</p>,
        } },
      ],
      createLabel: 'Add permit or risk', onCreate: () => undefined,
      form: { title: 'Add permit or risk', submit: 'Save', sections: [{ legend: 'Permit or risk', fields }], flowNote: 'Not started → Applied → Waiting authority → Approved', hint, onSubmit: v => save('safety', { action: 'create', ...v, eventId: events.id(v.event) }, `${v.type} saved`) },
      edit: { title: 'Edit', submit: 'Save changes', sections: [{ legend: 'Permit or risk', fields: fields.map(f => f.name === 'type' ? { ...f, optionsOf: v => [v.type] } : f.name === 'event' ? { ...f, optionsOf: v => [v.event] } : f) }],
        values: r => ({ type: r.kind, event: events.label(r.raw.eventId), name: name(r), owner: r.kind === 'Risk' ? owner(r).replace('—', '') : text(r.raw.issuingAuthority), likelihood: text(r.raw.likelihood), impact: text(r.raw.impact), control: control(r), due: due(r), files: '' }), onSave: (r, v) => save('safety', { action: 'update', id: r.id, ...v }, 'Saved') },
      canEdit: r => r.kind !== 'Incident' && stage(r) !== 'Approved' && may(r), canDelete: r => r.kind === 'Incident' || !may(r) ? false : ['Not started', 'Open risk'].includes(stage(r)) || (r.kind === 'Permit' ? 'Only a permit that is not applied for can be deleted.' : 'A controlled risk stays in the register.'),
      onDelete: r => save('safety', { action: 'delete', id: r.id }, `${r.kind} deleted`),
      actions: [
        { label: 'Applied', tone: 'primary', show: r => ['Not started', 'Rejected'].includes(stage(r)) && may(r), ask: { title: 'Applied to the authority', submit: 'Save', initial: () => ({ date: today }), fields: [{ name: 'date', label: 'Applied on', kind: 'date', required: true }, { name: 'reference', label: 'Application no.' }, { name: 'files', label: 'Application', kind: 'file' }] }, run: act('apply', 'Application saved') },
        { label: 'Waiting authority', show: r => stage(r) === 'Applied' && may(r), run: act('waiting', 'Waiting for the authority') },
        { label: 'Permit received', tone: 'primary', show: r => ['Applied', 'Waiting authority'].includes(stage(r)) && may(r), ask: { title: 'Permit received', submit: 'Save permit', fields: [{ name: 'reference', label: 'Permit no.' }, { name: 'expiry', label: 'Valid until', kind: 'date' }, { name: 'files', label: 'Approved permit', kind: 'file', required: true }] }, run: act('granted', 'Permit approved') },
        { label: 'Refused by the authority', tone: 'danger', show: r => ['Applied', 'Waiting authority'].includes(stage(r)) && may(r), ask: { title: 'Refused by the authority', submit: 'Save', fields: REASON }, run: act('refused', 'Saved as rejected') },
        { label: 'Mark controlled', tone: 'primary', show: r => stage(r) === 'Open risk' && may(r), ask: { title: 'The control in place', submit: 'Save', initial: r => ({ control: control(r) }), fields: [{ name: 'control', label: 'Control', kind: 'textarea', required: true }] }, run: act('control', 'Risk controlled') },
        { label: 'Open again', show: r => stage(r) === 'Controlled' && may(r), run: act('reopen', 'Open risk again') },
        { label: 'Close incident', tone: 'primary', show: r => stage(r) === 'Open incident' && may(r), ask: { title: 'Close incident', submit: 'Close incident', fields: [{ name: 'actions', label: 'What was done', kind: 'textarea', required: true }] }, run: act('close', 'Incident closed') },
      ],
      ...page.extras() as unknown as Partial<PageConfig<Row>>,
      more: r => [
        ...(r.kind === 'Permit' ? [['Lead time', `${leadDays(r.raw.issuingAuthority)} days`], ['Apply by', `${dayText(applyBy(r.raw, eventOf(r.raw.eventId)))}${late(r) ? ' · late' : ''}`], ...(r.raw.applicationDate ? [['Applied on', [dayText(r.raw.applicationDate), r.raw.applicationRef].map(text).filter(Boolean).join(' · ')]] : []), ...(r.raw.permitReference || r.raw.expiryDate ? [['Permit', [r.raw.permitReference, r.raw.expiryDate && `valid until ${dayText(r.raw.expiryDate)}`].map(text).filter(Boolean).join(' · ')]] : [])] as [string, string][] : []),
        ...(r.kind === 'Risk' && num(riskScore(r.raw)) ? [['Level', riskLevel(riskScore(r.raw))] as [string, string]] : []), ...(r.kind === 'Incident' ? [['What happened', text(r.raw.description) || '—'], ['Reported by', person(r.raw.reportedBy)]] as [string, string][] : []),
        [r.kind === 'Incident' ? 'What was done' : 'Control', control(r) || '—'], ...(r.raw.decisionReason && stage(r) === 'Rejected' ? [['Reason given', text(r.raw.decisionReason)] as [string, string]] : []),
      ],
    };
  }, [page, rows, data, today, year, save, events, eventOf, eventName, mayChange, person]);

  return <ProtoV2 label="Safety, permits and risk"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
