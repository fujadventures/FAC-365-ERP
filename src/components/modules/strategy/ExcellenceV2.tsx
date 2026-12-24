'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { openGaps, selfScore } from '@/lib/strategy-pack';
import { actionLate, day, EXCELLENCE_FLOW, GEM_NOTE, GEM_PILLARS, gapsOf, num, STRATEGY, text, WAITING, type Rec } from '@/lib/strategy-rules';
import { CardsView, dayText, MonthView, plural, stampText, type Values } from '../projects/shared';
import { facts, HOME, share, useStrategy } from './useStrategy';

/* Strategy · Excellence (GEM) (13-Strategy--excellence.html). */

const READY = 'Ready for review';
const TONE: Record<string, Tone> = { 'Not started': 'nu', 'In progress': 'in', [READY]: 'at', Done: 'ok' };

export default function ExcellenceV2() {
  const page = useStrategy();
  const { data, today, year, save, staff, isMe, people, person } = page;
  const rows = data.criteria;

  const config = useMemo<PageConfig<Rec>>(() => {
    const idOf = (c: Rec) => text(c.key);
    const stage = (c: Rec) => c.status === WAITING ? READY : text(c.status);
    const scored = (c: Rec) => c.score !== undefined && c.score !== null;
    const proof = (c: Rec) => data.evidence.filter(e => e.criterion === c.key);
    const mine = (c: Rec) => staff || isMe(c.lead);
    const open = (c: Rec) => ['Not started', 'In progress'].includes(text(c.status));
    const bare = (c: Rec) => gapsOf(c).filter(g => !data.actions.some(a => a.fromType === 'gap' && a.fromId === g.id && a.status !== 'Closed'));
    const act = (action: string, message?: string) => (c: Rec, v?: Values) => save('excellence', { ...v, action, id: c.key }, message);
    const canSend = rows.filter(c => open(c) && mine(c));
    const proofFields: FormField[] = [{ name: 'title', label: 'Title', required: true, wide: true }, { name: 'shows', label: 'What it shows', kind: 'textarea', required: true, wide: true }, { name: 'files', label: 'File', kind: 'file', required: true, wide: true }];
    const base = page.extras<Rec>(idOf);
    const plans = [...data.assessments].sort((a, b) => day(a.date).localeCompare(day(b.date)));
    const next = plans.find(p => day(p.date) >= today);
    return {
      title: 'Excellence (GEM)', purpose: 'Strategy · self-assessment against the UAE Government Excellence Model, with evidence and improvement actions', crumb: 'Excellence (GEM)', home: HOME, icon: 'award', titleFirst: true, onRefresh: page.reload,
      note: <span><b>The model has three pillars:</b> vision realisation, distinctive value and enablers. {GEM_NOTE}</span>,
      idOf, detailRef: c => `${text(c.id)} · ${text(c.year)}`, detailTitle: c => text(c.name), statusOf: stage, statusTone: TONE, dateOf: () => undefined, searchText: c => [c.name, c.pillar, c.lead].map(text).join(' '), listTitle: 'Criteria',
      columns: [
        { key: 'name', label: 'Criterion' }, { key: 'pillar', label: 'Pillar' }, { key: 'lead', label: 'Lead', kind: 'person', value: c => person(c.lead) }, { key: 'score', label: 'Self score', kind: 'progress', value: c => scored(c) ? String(num(c.score)) : '—' }, { key: 'lastScore', label: 'Last year', kind: 'num', value: c => c.lastScore === null ? '—' : `${num(c.lastScore)}%` },
        { key: 'evidence', label: 'Evidence', kind: 'num', value: c => String(proof(c).length) }, { key: 'gaps', label: 'Gaps', kind: 'num', value: c => String(gapsOf(c).length) }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const score = selfScore(list);
        const before = selfScore(list.map(c => ({ score: c.lastScore })));
        const gaps = list.flatMap(gapsOf).length;
        const undone = openGaps(list, data.actions);
        const acted = gaps - undone.filter(g => !g.action).length;
        const ready = list.filter(c => [READY, 'Done'].includes(stage(c))).length;
        const files = list.flatMap(proof).length;
        return [
          { label: 'Overall self score', value: score === null ? '—' : `${score}%`, note: score === null ? 'Not scored yet' : before === null ? 'No score last year' : `${score - before >= 0 ? '+' : ''}${score - before} points`, tone: score === null ? 'nu' : before !== null && score < before ? 'at' : 'ok', icon: 'award' },
          { label: 'Evidence files', value: String(files), note: `For ${year}`, tone: files ? 'in' : 'nu', icon: 'clip' },
          { label: 'Gaps found', value: String(gaps), note: gaps ? `${undone.length} still open` : 'None written yet', tone: undone.length ? 'at' : gaps ? 'ok' : 'nu', icon: 'search' },
          { label: 'Gaps with an action', value: share(acted, gaps), note: gaps ? `${acted} of ${gaps}` : 'No gap yet', tone: !gaps ? 'nu' : acted === gaps ? 'ok' : 'at', icon: 'checks' },
          { label: 'Next assessment', value: next ? dayText(next.date) : '—', note: next ? text(next.title) : 'Not planned yet', tone: next ? 'in' : 'nu', icon: 'cal' },
          { label: 'Criteria ready', value: `${ready} / ${list.length}`, note: 'Sent for review or done', tone: ready === list.length && ready ? 'ok' : 'at', icon: 'check', tab: READY },
        ];
      },
      tabs: [...GEM_PILLARS.map(label => ({ label, match: (c: Rec) => c.pillar === label })), { label: READY, match: c => [READY, 'Done'].includes(stage(c)) }],
      filters: [{ key: 'pillar', label: 'Pillar', value: c => text(c.pillar) }, { key: 'lead', label: 'Lead', value: c => person(c.lead) }],
      views: [
        { label: 'Cards', render: (list, show) => <CardsView rows={list} open={show} face={c => ({ id: idOf(c), title: text(c.name), ref: text(c.pillar), status: stage(c), tone: TONE[stage(c)], ...(scored(c) ? { progress: num(c.score) } : {}), lines: [['Lead', person(c.lead)], ['Last year', c.lastScore === null ? '—' : `${num(c.lastScore)}%`], ['Evidence', plural(proof(c).length, 'file')], ['Gaps', String(gapsOf(c).length)]] })} /> },
        { label: 'Calendar', render: () => <><MonthView items={[...plans.map(p => ({ id: text(p.id), date: day(p.date), title: text(p.title), tone: 'in' as Tone })), ...data.actions.filter(a => a.fromType === 'gap' && a.status !== 'Closed').map(a => ({ id: text(a.id), date: day(a.due), title: text(a.title), tone: (actionLate(a, today) ? 'cr' : 'at') as Tone }))]} /><p className="muted">{plans.length ? plans.map(p => `${text(p.title)}: ${dayText(p.date)}${p.assessor ? `, ${text(p.assessor)}` : ''}`).join(' · ') : 'No assessment is planned yet.'}</p></> },
      ],
      flow: EXCELLENCE_FLOW, flowStage: c => c.status === WAITING ? STRATEGY : c.status === 'Done' ? 'Done' : scored(c) ? 'Self score' : proof(c).length ? 'Evidence' : 'Not started',
      extraButtons: [
        { label: 'Assessment calendar', icon: 'cal', view: 'Calendar' },
        ...(staff ? [{ label: 'Plan assessment', icon: 'plus' as const, form: { title: 'Plan assessment', submit: 'Save', sections: [{ legend: 'Assessment', fields: [{ name: 'title', label: 'Title', required: true, wide: true }, { name: 'date', label: 'Date', kind: 'date' as const, required: true }, { name: 'assessor', label: 'Assessor (optional)' }] }], onSubmit: (v: Values) => save('excellence', { ...v, action: 'plan' }, 'Assessment planned') } }] : []),
        ...(staff && next ? [{ label: 'Remove assessment', icon: 'trash' as const, form: { title: 'Remove planned assessment', submit: 'Remove', sections: [{ legend: 'Assessment', fields: [{ name: 'plan', label: 'Assessment', kind: 'select' as const, options: plans.filter(p => day(p.date) >= today).map(p => `${text(p.title)} · ${dayText(p.date)}`), required: true, wide: true }] }], onSubmit: (v: Values) => save('excellence', { action: 'unplan', id: plans.find(p => `${text(p.title)} · ${dayText(p.date)}` === v.plan)?.id }, 'Assessment removed') } }] : []),
      ],
      ...(canSend.length ? { createLabel: 'Add evidence', onCreate: () => undefined, form: { title: 'Add evidence', submit: 'Save', flowNote: EXCELLENCE_FLOW.join(' → '), sections: [{ legend: 'Evidence', fields: [{ name: 'criterion', label: 'Criterion', kind: 'select' as const, options: canSend.map(c => text(c.name)), required: true, wide: true }, ...proofFields] }], onSubmit: (v: Values) => save('excellence', { ...v, action: 'evidence' }, 'Evidence added') } } : {}),
      edit: { title: 'Edit criterion', submit: 'Save changes', sections: [{ legend: 'Criterion', fields: [{ name: 'lead', label: 'Lead', kind: 'select', options: people, required: true }, { name: 'note', label: 'Note', kind: 'textarea', wide: true }] }], values: c => ({ lead: c.lead ? person(c.lead) : '', note: text(c.note) }), onSave: (c, v) => save('excellence', { ...v, action: 'lead', id: c.key }, 'Criterion saved') },
      canEdit: () => staff,
      actions: [
        ...page.approvals<Rec>('excellence', c => c, false).map(a => ({ ...a, run: (c: Rec, v?: Values) => save('excellence', { ...v, action: a.label.toLowerCase(), id: c.key }, a.label === 'Approve' ? 'Approved' : 'Returned') })),
        { label: 'Add evidence', tone: 'primary', show: c => open(c) && mine(c), ask: { title: 'Add evidence', submit: 'Save', fields: proofFields }, run: (c, v) => save('excellence', { ...v, action: 'evidence', criterion: c.key }, 'Evidence added') },
        { label: 'Score', show: c => open(c) && mine(c), ask: { title: 'Self score', submit: 'Save score', initial: c => ({ score: scored(c) ? text(c.score) : '', gaps: gapsOf(c).map(g => text(g.text)).join('\n') }), fields: [{ name: 'score', label: 'Self score (%)', kind: 'number', required: true }, { name: 'gaps', label: 'Gaps, one on each line', kind: 'textarea', wide: true }] }, run: act('score', 'Score saved') },
        { label: 'Add improvement action', show: c => mine(c) && bare(c).length > 0, ask: { title: 'Add improvement action', submit: 'Add action', fields: c => [{ name: 'gapId', label: 'Gap', kind: 'select', options: bare(c).map(g => text(g.text)), required: true, wide: true }, { name: 'actionTitle', label: 'What will be done?', required: true, wide: true }, { name: 'actionOwner', label: 'Owner', kind: 'select', options: people, required: true }, { name: 'actionDue', label: 'Due date', kind: 'date', required: true }] }, run: act('action', 'Action added') },
        { label: 'Send for review', tone: 'primary', show: c => open(c) && mine(c) && scored(c) && proof(c).length > 0, run: act('send', 'Sent for review') },
        { label: 'Remove evidence', tone: 'danger', show: c => open(c) && proof(c).some(e => staff || isMe(e.createdBy)), ask: { title: 'Remove evidence', submit: 'Remove', note: 'The file goes with it. This cannot be undone.', fields: c => [{ name: 'proof', label: 'Evidence', kind: 'select', options: proof(c).filter(e => staff || isMe(e.createdBy)).map(e => text(e.title)), required: true, wide: true }] }, run: (c, v = {}) => save('excellence', { action: 'remove-evidence', id: proof(c).find(e => text(e.title) === v.proof)?.id }, 'Evidence removed') },
      ],
      ...base,
      // The files sit on each evidence record; the drawer shows them together under their criterion.
      documents: c => [...proof(c).flatMap(e => page.extras<Rec>().documents(e).map(f => ({ ...f, meta: `${text(e.title)} · ${f.meta}` }))), ...base.documents(c)],
      more: c => facts([
        ['Pillar', c.pillar], ['Note', c.note], ['Scored', c.scoredAt ? `${stampText(c.scoredAt)} · ${text(c.scoredBy)}` : ''], ...proof(c).map((e): [string, unknown] => ['Evidence', `${text(e.title)} · ${text(e.shows)}`]),
        ...gapsOf(c).map((g): [string, unknown] => { const a = data.actions.find(item => item.fromType === 'gap' && item.fromId === g.id); return ['Gap', `${text(g.text)} · ${a ? `${text(a.id)} ${text(a.title)}, ${a.status === 'Closed' ? 'done' : `by ${dayText(a.due)}`}` : 'no action yet'}`]; }),
        ['Waits for', page.waitsFor(c)], ['Returned because', open(c) ? c.returnReason : ''], ...page.trail(c.key),
      ]),
    };
  }, [page, data, rows, today, year, save, staff, isMe, people, person]);

  return <ProtoV2 label="Excellence"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
