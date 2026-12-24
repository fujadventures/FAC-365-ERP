'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import type { Pack } from '@/lib/strategy-pack';
import { day, decisionsOf, dubaiDate, PACK_DAYS, REVIEW_FLOW, REVIEW_KINDS, text, type Rec } from '@/lib/strategy-rules';
import { dayText, money, MonthView, plural, stampText, type Values } from '../projects/shared';
import { facts, HOME, share, useStrategy } from './useStrategy';

/* Strategy · Strategy Reviews (13-Strategy--reviews.html). */

const TONE: Record<string, Tone> = { Planned: 'in', 'Pack ready': 'at', Held: 'ok', 'Minutes approved': 'ok' };
const TARGET = 0.9;

export default function ReviewsV2() {
  const page = useStrategy();
  const { data, today, year, save, staff, isMe, people, person } = page;
  const rows = useMemo(() => [...data.reviews].sort((a, b) => Number(day(a.date) < today) - Number(day(b.date) < today) || (day(a.date) < today ? day(b.date).localeCompare(day(a.date)) : day(a.date).localeCompare(day(b.date)))), [data.reviews, today]);

  const config = useMemo<PageConfig<Rec>>(() => {
    const actionsFor = (r: Rec) => { const ids = decisionsOf(r).map(d => text(d.id)); return data.actions.filter(a => a.fromType === 'decision' && ids.includes(text(a.fromId))); };
    const openOf = (r: Rec) => actionsFor(r).filter(a => a.status !== 'Closed').length;
    const pack = (r: Rec) => r.pack as Pack | undefined;
    const before = (r: Rec) => ['Planned', 'Pack ready'].includes(text(r.status));
    const mayApprove = (r: Rec) => !!r.minutesWaiting && (page.admin || (!isMe(r.minutesBy) && (page.isGm || isMe(r.chair))));
    const act = (action: string, message?: string) => (r: Rec, v?: Values) => save('reviews', { ...v, action, id: r.id }, message);
    const fields: FormField[] = [
      { name: 'title', label: 'Title', required: true, wide: true }, { name: 'kind', label: 'Kind', kind: 'select', options: REVIEW_KINDS, required: true }, { name: 'date', label: 'Date', kind: 'date', required: true }, { name: 'chair', label: 'Chair', kind: 'select', options: people, required: true }, { name: 'agenda', label: 'What to cover', kind: 'textarea', wide: true },
    ];
    const next = [...data.reviews].filter(r => before(r) && day(r.date) >= today).sort((a, b) => day(a.date).localeCompare(day(b.date)))[0];
    const packLines = (p: Pack): [string, unknown][] => [
      ['Pack', `Made ${stampText(p.madeAt)} by ${p.madeBy === 'System' ? 'the ERP' : p.madeBy}`], ['Progress to 2030', p.progress === null ? 'Not measured yet' : `${p.progress}%`], ['KPIs in the pack', `${p.kpis.on} on target, ${p.kpis.near} slightly off, ${p.kpis.off} off target, ${p.kpis.none} without a reading`],
      ...p.goals.map((g): [string, unknown] => ['Goal', `${g.id} ${g.title} · ${g.progress === null ? '—' : `${g.progress}%`} · ${g.status}`]), ...p.offTarget.map((k): [string, unknown] => ['Off target', `${k.name}: ${k.actual} of ${k.target} · ${k.action}`]),
      ...p.initiatives.map((i): [string, unknown] => ['Initiative', `${i.id} ${i.name} · ${i.done}% · ${i.budget ? `${money(i.spent)} of ${money(i.budget)}` : 'no budget'} · ${i.status}`]), ...p.risks.map((r): [string, unknown] => ['Risk', `${r.id} ${r.name} · ${r.score} ${r.level} · ${r.status}`]), ...p.late.map((a): [string, unknown] => ['Late action', `${a.id} ${a.title} · ${a.owner} · due ${dayText(a.due)}`]),
      ['Excellence score', p.excellence === null ? '' : `${p.excellence}%`], ...p.decisions.map((d): [string, unknown] => ['Earlier decision', `${d.meeting}: ${d.text}`]),
    ];
    return {
      title: 'Strategy Reviews', purpose: 'Strategy · quarterly and board reviews with a pack made from live data, decisions and follow-up actions', crumb: 'Strategy Reviews', home: HOME, icon: 'cal', titleFirst: true, onRefresh: page.reload,
      idOf: r => text(r.id), detailRef: r => text(r.kind), detailTitle: r => text(r.title), statusOf: r => text(r.status), statusTone: TONE, dateOf: () => undefined, searchText: r => [r.title, r.kind, r.chair, r.agenda, ...decisionsOf(r).map(d => d.text)].map(text).join(' '), listTitle: 'Reviews', emptyText: 'No review is planned yet.',
      columns: [
        { key: 'title', label: 'Meeting', clamp: true }, { key: 'kind', label: 'Kind' }, { key: 'date', label: 'Date', kind: 'date' }, { key: 'chair', label: 'Chair', kind: 'person', value: r => person(r.chair) },
        { key: 'decisions', label: 'Decisions', kind: 'num', value: r => String(decisionsOf(r).length) }, { key: 'open', label: 'Actions open', kind: 'num', value: r => String(openOf(r)) }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const held = list.filter(r => day(r.date).startsWith(year) && !before(r));
        const made = held.reduce((total, r) => total + decisionsOf(r).length, 0);
        const work = list.flatMap(actionsFor);
        const open = work.filter(a => a.status !== 'Closed').length;
        const due = work.filter(a => a.closedAt || day(a.due) < today);
        const timely = due.filter(a => a.closedAt && dubaiDate(a.closedAt) <= day(a.due)).length;
        const packs = list.map(pack).filter((p): p is Pack => !!p);
        const auto = packs.filter(p => p.madeBy === 'System').length;
        return [
          { label: 'Next review', value: next ? dayText(next.date, false) : '—', note: next ? text(next.title) : 'Nothing planned', tone: next ? 'in' : 'nu', icon: 'cal' },
          { label: `Decisions · ${year}`, value: String(made), note: `In ${plural(held.length, 'meeting')}`, tone: 'in', icon: 'check' },
          { label: 'Actions open', value: String(open), note: open ? 'From decisions' : 'None', tone: open ? 'at' : 'ok', icon: 'checks' },
          { label: 'Actions done on time', value: share(timely, due.length), note: `Target ${TARGET * 100}%`, tone: !due.length ? 'nu' : timely / due.length >= TARGET ? 'ok' : 'cr', icon: 'clock' },
          { label: 'Packs made automatically', value: share(auto, packs.length), note: packs.length ? 'No copy and paste' : `Made ${PACK_DAYS} days before a review`, tone: packs.length ? 'ok' : 'nu', icon: 'cpu' },
          { label: `Board meetings · ${year}`, value: String(held.filter(r => r.kind === 'Board').length), note: 'Held this year', tone: 'in', icon: 'users' },
        ];
      },
      tabs: [...Object.keys(TONE).map(label => ({ label, match: (r: Rec) => r.status === label })), { label: 'Minutes waiting', match: r => !!r.minutesWaiting }],
      filters: [{ key: 'kind', label: 'Kind', value: r => text(r.kind) }],
      views: [{ label: 'Calendar', render: (list, open) => <MonthView items={list.map(r => ({ id: text(r.id), date: day(r.date), title: text(r.title), tone: TONE[text(r.status)] || 'in', open: () => open(r) }))} /> }],
      flow: REVIEW_FLOW, flowStage: r => r.status === 'Minutes approved' && !openOf(r) ? 'Actions closed' : text(r.status),
      ...(staff ? {
        extraButtons: [next ? { label: 'Make pack now', icon: 'refresh' as const, run: () => save('reviews', { action: 'pack', id: next.id }, `Pack made for ${text(next.title)}`) } : { label: 'Make pack now', icon: 'refresh' as const, disabledReason: 'Plan a review first. The pack belongs to a meeting.' }],
        createLabel: 'Plan review', onCreate: () => undefined, form: { title: 'Plan review', submit: 'Submit', flowNote: REVIEW_FLOW.join(' → '), sections: [{ legend: 'Review', fields }], hint: () => <p className="fnote">The pack is made by itself {PACK_DAYS} days before the date.</p>, onSubmit: (v: Values) => save('reviews', { ...v, action: 'create' }, 'Review planned') },
      } : {}),
      edit: { title: 'Edit review', submit: 'Save changes', values: r => ({ title: text(r.title), kind: text(r.kind), date: day(r.date), chair: person(r.chair), agenda: text(r.agenda) }), onSave: (r, v) => save('reviews', { ...v, action: 'update', id: r.id }, 'Review saved') },
      canEdit: r => staff && before(r),
      onDelete: act('delete', 'Review removed'), canDelete: r => !staff ? false : before(r) || 'A meeting that took place stays on record.',
      actions: [
        { label: 'Approve minutes', tone: 'primary', show: mayApprove, ask: { title: 'Approve minutes', submit: 'Approve', fields: [{ name: 'reason', label: 'Note (optional)', kind: 'textarea' }] }, run: act('approve', 'Minutes approved') },
        { label: 'Return minutes', show: mayApprove, ask: { title: 'Return minutes', submit: 'Return', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] }, run: act('return', 'Minutes returned') },
        { label: 'Record decision', tone: 'primary', show: r => staff && day(r.date) <= today && r.status !== 'Minutes approved' && !r.minutesWaiting, ask: { title: 'Record decision', submit: 'Save decision', initial: () => ({ withAction: 'No' }), fields: [{ name: 'text', label: 'Decision', kind: 'textarea', required: true, wide: true }, { name: 'withAction', label: 'Does somebody have to do something?', kind: 'select', options: ['Yes', 'No'], required: true }, { name: 'actionTitle', label: 'If yes, what will be done?', wide: true }, { name: 'actionOwner', label: 'Action owner', kind: 'select', options: people }, { name: 'actionDue', label: 'Action due date', kind: 'date' }] }, run: act('decision') },
        { label: 'Send minutes', show: r => staff && r.status === 'Held' && !r.minutesWaiting, ask: { title: 'Send minutes for approval', submit: 'Send', initial: r => ({ minutes: text(r.minutes) || decisionsOf(r).map((d, i) => `${i + 1}. ${text(d.text)}`).join('\n') }), fields: [{ name: 'minutes', label: 'Minutes', kind: 'textarea', required: true, wide: true }, { name: 'files', label: 'Signed copy (optional)', kind: 'file', wide: true }] }, run: act('minutes') },
        { label: 'Make pack', show: r => staff && before(r), run: act('pack') },
      ],
      ...page.extras<Rec>(),
      more: r => facts([
        ['What to cover', r.agenda], ...decisionsOf(r).map((d): [string, unknown] => { const a = data.actions.find(item => item.id === d.actionId); return ['Key decision', `${text(d.text)}${a ? ` · ${text(a.id)} ${text(a.title)}, ${person(a.owner)}, ${a.status === 'Closed' ? 'done' : `by ${dayText(a.due)}`}` : ''}`]; }),
        ['Minutes', r.minutes], ['Minutes status', r.minutesWaiting ? 'Waiting for the chair' : r.approvedAt ? `Approved by ${text(r.approvedBy)}, ${stampText(r.approvedAt)}` : r.returnReason ? `Returned: ${text(r.returnReason)}` : ''],
        ...(pack(r) ? packLines(pack(r)!) : [['Pack', `Made automatically ${PACK_DAYS} days before`] as [string, unknown]]),
      ]),
    };
  }, [page, data, today, year, save, staff, isMe, people, person]);

  return <ProtoV2 label="Strategy reviews"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
