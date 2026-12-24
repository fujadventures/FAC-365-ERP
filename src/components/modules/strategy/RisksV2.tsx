'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { ACTION, actionLate, actionsOf, day, dubaiDate, num, offTarget, RISK, RISK_FLOW, riskLevel, riskScore, shiftDays, text, type Rec } from '@/lib/strategy-rules';
import { dayText, HeatView, plural, stampText, type Values } from '../projects/shared';
import { facts, HOME, share, useStrategy } from './useStrategy';

/* Strategy · Risks & Actions (13-Strategy--risks.html). Risks and corrective actions share one list, as in the design. */

const TONE: Record<string, Tone> = { Open: 'at', Treating: 'in', Escalated: 'cr', Closed: 'ok' };
const SCALE = ['1', '2', '3', '4', '5'];
const LIKELY = ['Rare', 'Unlikely', 'Possible', 'Likely', 'Almost certain'];
const HEAT: Record<string, Tone> = { High: 'cr', Medium: 'at', Low: 'ok' };

export default function RisksV2() {
  const page = useStrategy();
  const { data, today, save, staff, isMe, people, person, goals, faces } = page;
  const rows = useMemo(() => [
    ...data.risks.map((r): Rec => ({ ...r, isRisk: true, title: r.name })).sort((a, b) => Number(a.status === 'Closed') - Number(b.status === 'Closed') || riskScore(b) - riskScore(a)),
    ...[...data.actions].sort((a, b) => Number(a.status === 'Closed') - Number(b.status === 'Closed') || day(a.due).localeCompare(day(b.due))),
  ], [data.risks, data.actions]);

  const config = useMemo<PageConfig<Rec>>(() => {
    const isRisk = (r: Rec) => !!r.isRisk;
    const mine = (r: Rec) => staff || isMe(r.owner);
    const open = (r: Rec) => r.status !== 'Closed';
    const late = (r: Rec) => !isRisk(r) && actionLate(r, today);
    const score = (r: Rec) => isRisk(r) ? `${riskScore(r)} · ${riskLevel(riskScore(r))}` : '—';
    const due = (r: Rec) => !open(r) ? 'Done' : isRisk(r) ? r.reviewDate ? `Review ${dayText(r.reviewDate)}` : 'No review date' : `${dayText(r.due)}${late(r) ? ' · late' : ''}`;
    const quarter = `${today.slice(0, 5)}${String(Math.floor((Number(today.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, '0')}-01`;
    const { off, bare } = offTarget(data.kpis.filter(k => k.status !== 'retired'), faces, data.actions);
    const riskFields: FormField[] = [
      { name: 'name', label: 'Title', required: true, wide: true }, { name: 'goalId', label: 'Goal', kind: 'select', options: goals.all, required: true, wide: true }, { name: 'likelihood', label: 'Likelihood (1–5)', kind: 'select', options: SCALE, required: true }, { name: 'impact', label: 'Impact (1–5)', kind: 'select', options: SCALE, required: true },
      { name: 'mitigation', label: 'Treatment', kind: 'textarea', required: true, wide: true }, { name: 'owner', label: 'Owner', kind: 'select', options: people, required: true }, { name: 'reviewDate', label: 'Review date', kind: 'date', required: true },
    ];
    const actionFields: FormField[] = [{ name: 'actionTitle', label: 'What will be done?', required: true, wide: true }, { name: 'actionOwner', label: 'Owner', kind: 'select', options: people, required: true }, { name: 'actionDue', label: 'Due date', kind: 'date', required: true }];
    const act = (action: string, message?: string) => (r: Rec, v?: Values) => save('risks', { ...v, action, id: r.id }, message);
    const body = (v: Values, action: string, extra: Rec = {}) => ({ ...v, action, goalId: goals.id(v.goalId), ...extra });
    const hint = (v: Values) => { const n = num(v.likelihood) * num(v.impact); return <p className="fnote">{n ? `Score ${n} · ${riskLevel(n)}. A high score is 12 or more.` : 'The score is likelihood × impact.'}</p>; };
    return {
      title: 'Risks & Actions', purpose: 'Strategy · risks to the goals and the actions taken when a KPI is off target', crumb: 'Risks & Actions', home: HOME, icon: 'alert', titleFirst: true, onRefresh: page.reload,
      note: <span><b>Every KPI that is off target must have a corrective action</b> with an owner and a due date. {bare.length ? `Without an action now: ${bare.slice(0, 4).map(k => `"${text(k.name)}"`).join(', ')}${bare.length > 4 ? ` and ${bare.length - 4} more` : ''}.` : off.length ? 'All of them have one now.' : 'No KPI is off target now.'}</span>,
      idOf: r => text(r.id), detailTitle: r => text(r.title), statusOf: r => text(r.status), statusTone: TONE, dateOf: () => undefined, searchText: r => [r.title, r.id, r.owner, r.mitigation, r.fromText].map(text).join(' '), listTitle: 'Risks and actions', emptyText: 'No risk or action yet.',
      columns: [
        { key: 'title', label: 'Risk or action', clamp: true }, { key: 'id', label: 'Ref', kind: 'ref' }, { key: 'kind', label: 'Kind', value: r => isRisk(r) ? RISK : ACTION }, { key: 'goalId', label: 'Goal', kind: 'ref' }, { key: 'score', label: 'Score', value: score },
        { key: 'owner', label: 'Owner', kind: 'person', value: r => person(r.owner) }, { key: 'due', label: 'Due', value: due }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const risks = list.filter(r => isRisk(r) && open(r));
        const high = risks.filter(r => riskLevel(riskScore(r)) === 'High').length;
        const up = risks.filter(r => r.status === 'Escalated').length;
        const work = list.filter(r => !isRisk(r) && open(r));
        const over = work.filter(late).length;
        const seen = risks.filter(r => day(r.reviewedOn) >= quarter || dubaiDate(r.createdAt) >= quarter).length;
        return [
          { label: 'Open risks', value: String(risks.length), note: `${high} high`, tone: high ? 'at' : 'in', icon: 'shield', tab: RISK },
          { label: 'Escalated', value: String(up), note: up ? 'To General Manager' : 'None', tone: up ? 'cr' : 'ok', icon: 'arrow', tab: 'Escalated' },
          { label: 'Actions open', value: String(work.length), note: 'Corrective actions', tone: 'in', icon: 'checks', tab: ACTION },
          { label: 'Actions overdue', value: String(over), note: over ? 'Past the due date' : 'None', tone: over ? 'cr' : 'ok', icon: 'clock', tab: 'Overdue' },
          { label: 'Off-target KPIs with an action', value: `${off.length - bare.length} / ${off.length}`, note: off.length ? 'Every one needs an action' : 'No KPI is off target', tone: bare.length ? 'cr' : 'ok', icon: 'target' },
          { label: 'Reviewed this quarter', value: share(seen, risks.length), note: risks.length ? `${seen} of ${plural(risks.length, 'open risk')}` : 'No open risk', tone: !risks.length ? 'nu' : seen === risks.length ? 'ok' : 'at', icon: 'refresh' },
        ];
      },
      tabs: [{ label: RISK, match: isRisk }, { label: ACTION, match: r => !isRisk(r) }, ...['Escalated', 'Treating', 'Closed'].map(label => ({ label, match: (r: Rec) => r.status === label })), { label: 'Overdue', match: late }],
      filters: [{ key: 'goal', label: 'Goal', value: r => page.goalName(r.goalId) || 'No goal' }, { key: 'owner', label: 'Owner', value: r => person(r.owner) }],
      views: [{ label: 'Heat map', render: (list, show) => {
        const risks = list.filter(r => isRisk(r) && open(r));
        const at = (l: number, i: number) => risks.filter(r => num(r.probability) === l && num(r.impact) === i);
        return <>
          <HeatView columns={SCALE.map(n => `Impact ${n}`)} rows={[5, 4, 3, 2, 1].map(l => ({ id: String(l), label: `${l} · ${LIKELY[l - 1]}`, cells: [1, 2, 3, 4, 5].map(i => { const here = at(l, i); return { text: here.map(r => text(r.id)).join(', ') || String(l * i), tone: here.length ? HEAT[riskLevel(l * i)] : '' as const, title: here.map(r => `${text(r.id)} ${text(r.title)}`).join('\n') || `Score ${l * i}, no risk here`, ...(here.length === 1 ? { open: () => show(here[0]) } : {}) }; }) }))} />
          <p className="muted">Open risks only: {risks.length}. A coloured box holds risks, and its codes are listed in it. An empty box shows its score.</p>
        </>;
      } }],
      flow: r => isRisk(r) ? RISK_FLOW : ['Open', 'Treating', 'Closed'], flowStage: r => r.status === 'Closed' ? 'Closed' : isRisk(r) && Array.isArray(r.reviews) && r.reviews.length && r.status !== 'Escalated' ? 'Reviewed' : r.status === 'Escalated' ? 'Treating' : text(r.status),
      extraButtons: [
        { label: 'Heat map', icon: 'grid', view: 'Heat map' },
        ...(staff && bare.length ? [{ label: 'Add action for a KPI', icon: 'checks' as const, form: { title: 'Add corrective action', submit: 'Add action', sections: [{ legend: 'Action', fields: [{ name: 'kpi', label: 'KPI off target', kind: 'select' as const, options: bare.map(k => text(k.name)), required: true, wide: true }, ...actionFields] }], onSubmit: (v: Values) => save('risks', { ...v, action: 'add-action', fromType: 'kpi', fromId: bare.find(k => text(k.name) === v.kpi)?.id }, 'Action added') } }] : []),
      ],
      ...(staff ? { createLabel: 'Add risk', onCreate: () => undefined, form: { title: 'Add risk', submit: 'Save', flowNote: 'Open → Treating → Reviewed → Closed', sections: [{ legend: 'Risk', fields: riskFields }], hint, onSubmit: (v: Values) => save('risks', body(v, 'create'), 'Risk saved') } } : {}),
      edit: { title: 'Edit risk', submit: 'Save changes', values: r => ({ name: text(r.name), goalId: goals.label(r.goalId), likelihood: text(r.probability), impact: text(r.impact), mitigation: text(r.mitigation), owner: person(r.owner), reviewDate: day(r.reviewDate) }), onSave: (r, v) => save('risks', body(v, 'update', { id: r.id }), 'Risk saved') },
      canEdit: r => staff && isRisk(r) && open(r),
      onDelete: act('delete', 'Deleted'), canDelete: r => !staff ? false : r.status === 'Open' && !(Array.isArray(r.reviews) && r.reviews.length) && !actionsOf(data.actions, 'risk', r.id).length || 'Work on this has started, so it stays on record. Close it instead.',
      actions: [
        { label: 'Record decision', tone: 'primary', show: r => isRisk(r) && r.status === 'Escalated' && page.isGm, ask: { title: 'Record your decision', submit: 'Save decision', fields: [{ name: 'reason', label: 'Decision', kind: 'textarea', required: true, wide: true }] }, run: act('answer', 'Decision saved') },
        { label: 'Add action', tone: 'primary', show: r => isRisk(r) && open(r) && mine(r), ask: { title: 'Add action', submit: 'Add action', fields: actionFields }, run: (r, v) => save('risks', { ...v, action: 'add-action', fromType: 'risk', fromId: r.id }, 'Action added') },
        { label: 'Review', show: r => isRisk(r) && open(r) && mine(r), ask: { title: 'Review risk', submit: 'Save review', initial: r => ({ likelihood: text(r.probability), impact: text(r.impact), reviewDate: shiftDays(today, 90) }), fields: [{ name: 'likelihood', label: 'Likelihood (1–5)', kind: 'select', options: SCALE, required: true }, { name: 'impact', label: 'Impact (1–5)', kind: 'select', options: SCALE, required: true }, { name: 'note', label: 'What you found', kind: 'textarea', required: true, wide: true }, { name: 'reviewDate', label: 'Next review date', kind: 'date', required: true }] }, run: act('review', 'Review saved') },
        { label: 'Escalate', tone: 'danger', show: r => isRisk(r) && open(r) && r.status !== 'Escalated' && mine(r), ask: { title: 'Escalate to the General Manager', submit: 'Escalate', fields: [{ name: 'reason', label: 'What do you need decided?', kind: 'textarea', required: true, wide: true }] }, run: act('escalate') },
        { label: 'Start work', tone: 'primary', show: r => !isRisk(r) && r.status === 'Open' && mine(r), run: act('start', 'Work started') },
        { label: 'Mark done', tone: 'primary', show: r => !isRisk(r) && open(r) && mine(r), ask: { title: 'Mark done', submit: 'Mark done', fields: [{ name: 'reason', label: 'What was done?', kind: 'textarea', required: true, wide: true }, { name: 'files', label: 'Evidence', kind: 'file', wide: true }] }, run: act('close', 'Action closed') },
        { label: 'Change action', show: r => !isRisk(r) && open(r) && staff, ask: { title: 'Change action', submit: 'Save changes', initial: r => ({ actionTitle: text(r.title), actionOwner: person(r.owner), actionDue: day(r.due) }), fields: [...actionFields, { name: 'reason', label: 'Reason, when the due date moves', kind: 'textarea', wide: true }] }, run: act('update', 'Action saved') },
        { label: 'Open again', show: r => !isRisk(r) && !open(r) && staff, ask: { title: 'Open again', submit: 'Open again', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] }, run: act('reopen', 'Action opened') },
        { label: 'Close', tone: 'danger', show: r => isRisk(r) && open(r) && staff, ask: { title: 'Close risk', submit: 'Close risk', note: 'Its actions must be closed first.', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] }, run: act('close', 'Risk closed') },
      ],
      ...page.extras<Rec>(),
      more: r => isRisk(r) ? facts([
        ['Goal', page.goalName(r.goalId)], ['Likelihood × impact', `${num(r.probability)} × ${num(r.impact)}`], ['Treatment', r.mitigation], ['Raised from', r.raisedFrom || 'Risk register'], ['Last review', r.reviewedOn ? dayText(r.reviewedOn) : 'Not yet'],
        ['Escalated', r.escalatedAt ? `${stampText(r.escalatedAt)} · ${text(r.escalateReason)}` : ''], ['General Manager decided', r.gmDecidedAt ? `${stampText(r.gmDecidedAt)} · ${text(r.gmDecision)}` : ''],
        ...actionsOf(data.actions, 'risk', r.id).map((a): [string, unknown] => ['Action', `${text(a.id)} ${text(a.title)} · ${person(a.owner)} · ${a.status === 'Closed' ? 'done' : `by ${dayText(a.due)}`}`]),
        ...((Array.isArray(r.reviews) ? r.reviews : []) as Rec[]).slice(-4).map((v): [string, unknown] => ['Review', `${stampText(v.date)} · ${num(v.from)} to ${num(v.to)} · ${text(v.note)}`]), ['Closed', r.closedAt ? `${stampText(r.closedAt)} · ${text(r.closeReason)}` : ''],
      ]) : facts([
        ['Goal', page.goalName(r.goalId)], ['Raised from', r.fromText], ['Started', r.startedAt ? stampText(r.startedAt) : ''], ...((Array.isArray(r.moved) ? r.moved : []) as Rec[]).map((m): [string, unknown] => ['Due date moved', `${dayText(m.from)} to ${dayText(m.to)} · ${text(m.reason)}`]),
        ['Opened again', r.reopenReason], ['Done', r.closedAt ? `${stampText(r.closedAt)} · ${text(r.result)}` : ''],
      ]),
    };
  }, [page, data, today, save, staff, isMe, people, person, goals, faces]);

  return <ProtoV2 label="Risks and actions"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
