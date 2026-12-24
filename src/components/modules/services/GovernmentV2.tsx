'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { answeredOn, AUTHORITIES, day, gap, HEAD, letterText, requestStage, shiftDays, text, type Rec } from '@/lib/services-rules';
import { percent } from '../marketing/useMarketing';
import { average, BoardView, dayText, plural, type Values } from '../projects/shared';
import { HOME, useServices } from './useServices';

/* Services · Government Requests (16-Services--government.html). The reply letter lives in Administration. */

const TONE: Record<string, Tone> = { Received: 'at', 'In progress': 'in', 'Waiting sign-off': 'at', Late: 'cr', Answered: 'ok' };

export default function GovernmentV2() {
  const page = useServices();
  const { data, today, year, save, people } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const letterOf = (r: Rec) => (r.letter as Rec | null) || undefined;
    const stage = (r: Rec) => requestStage(r, letterOf(r), today);
    const at = (...stages: string[]) => (r: Rec) => stages.includes(stage(r));
    const act = (action: string) => (r: Rec, v?: Values) => save('government', { ...v, action, id: r.id });
    const subject = (r: Rec) => text(r.subject) || text(r.requestType) || 'Request';
    const open = (r: Rec) => !at('Answered')(r);
    const answered = (r: Rec) => day(answeredOn(r, letterOf(r)));
    const canLetter = (r: Rec) => open(r) && (!letterOf(r) || ['Rejected', 'Archived'].includes(text(letterOf(r)!.status)));
    const fields: FormField[] = [
      { name: 'entity', label: 'Authority', kind: 'select', options: AUTHORITIES, required: true }, { name: 'subject', label: 'Subject', required: true }, { name: 'incomingNo', label: 'Incoming letter no.', required: true }, { name: 'received', label: 'Received', kind: 'date' },
      { name: 'due', label: 'Due', kind: 'date', required: true }, { name: 'assignedTo', label: 'Owner', kind: 'select', options: people, required: true }, { name: 'dataFrom', label: 'Data needed from' }, { name: 'description', label: 'Details', kind: 'textarea', wide: true }, { name: 'files', label: 'Letter in', kind: 'file', wide: true },
    ];
    return {
      title: 'Government Requests', purpose: 'Services · requests from government bodies, with owner, due date and the reply letter sent through Administration', crumb: 'Government Requests', home: HOME, icon: 'scale', titleFirst: true, onRefresh: page.reload,
      idOf: r => text(r.id), detailTitle: subject, statusOf: stage, statusTone: TONE, dateOf: r => day(r.submittedDate), searchText: r => [subject(r), r.id, r.entity, r.assignedTo, r.incomingNo, letterOf(r)?.letterNo].map(text).join(' '), listTitle: 'Requests', emptyText: 'No request yet. Start with Log request.',
      columns: [
        { key: 'subject', label: 'Request', value: subject, clamp: true }, { key: 'id', label: 'Ref', kind: 'ref' }, { key: 'entity', label: 'Authority' }, { key: 'submittedDate', label: 'Received', kind: 'date', value: r => dayText(r.submittedDate) }, { key: 'due', label: 'Due', kind: 'date', value: r => day(r.due) ? dayText(r.due) : '—' },
        { key: 'assignedTo', label: 'Owner', kind: 'person', value: r => text(r.assignedTo) || '—' }, { key: 'letter', label: 'Reply letter', value: r => letterText(letterOf(r)) }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const waiting = list.filter(open);
        const late = list.filter(at('Late'));
        const week = waiting.filter(r => day(r.due) >= today && day(r.due) <= shiftDays(today, 7)).length;
        const done = list.filter(r => at('Answered')(r) && answered(r).startsWith(year));
        const timed = done.filter(r => day(r.due));
        const good = timed.filter(r => answered(r) <= day(r.due)).length;
        const days = done.map(r => gap(day(r.submittedDate), answered(r))).filter(Number.isFinite);
        const bodies = [...new Set(list.map(r => text(r.entity)).filter(Boolean))];
        return [
          { label: 'Open', value: String(waiting.length), note: waiting.length ? `${waiting.filter(at('Waiting sign-off')).length} waiting for a signature` : 'Nothing open', tone: waiting.length ? 'in' : 'ok', icon: 'inbox' },
          { label: 'Late', value: String(late.length), note: [...new Set(late.map(r => text(r.entity)))].slice(0, 2).join(', ') || 'None', tone: late.length ? 'cr' : 'ok', icon: 'alert', tab: 'Late' },
          { label: 'Due this week', value: String(week), note: week ? 'In 7 days' : 'None in 7 days', tone: week ? 'at' : 'ok', icon: 'cal' },
          { label: `Answered on time · ${year}`, value: percent(good, timed.length), note: 'Target 95%', tone: !timed.length ? 'nu' : good / timed.length >= 0.95 ? 'ok' : 'at', icon: 'check', tab: 'Answered' },
          { label: 'Average days', value: days.length ? String(Math.round(average(days) * 10) / 10) : '—', note: days.length ? 'From letter in to answer' : 'No answer yet', tone: days.length ? 'in' : 'nu', icon: 'clock' },
          { label: 'Authorities', value: String(bodies.length), note: bodies.slice(0, 3).join(', ') || 'None yet', tone: 'nu', icon: 'bank' },
        ];
      },
      tabs: ['Received', 'In progress', 'Waiting sign-off', 'Late', 'Answered'].map(label => ({ label, match: at(label) })), filters: [{ key: 'authority', label: 'Authority', value: r => text(r.entity) }, { key: 'owner', label: 'Owner', value: r => text(r.assignedTo) || 'No owner' }],
      views: [{ label: 'Board', render: (list, openRow) => <BoardView rows={list} open={openRow} stages={Object.keys(TONE)} stageOf={stage} face={r => ({ id: text(r.id), title: subject(r), ref: text(r.id), status: stage(r), tone: TONE[stage(r)], lines: [['Authority', text(r.entity)], ['Due', day(r.due) ? dayText(r.due) : '—'], ['Owner', text(r.assignedTo) || '—']] })} /> }],
      flow: ['Received', 'Owner', 'Reply drafted', 'General Manager', 'Sent'], flowStage: r => at('Answered')(r) ? 'Sent' : at('Waiting sign-off')(r) ? 'General Manager' : letterOf(r) ? 'Reply drafted' : r.assignedTo ? 'Owner' : 'Received',
      createLabel: 'Log request', onCreate: () => undefined,
      form: { title: 'Log request', submit: 'Save', flowNote: 'Received → Owner → Reply drafted → General Manager → Sent', sections: [{ legend: 'Request', fields }], onSubmit: v => save('government', { ...v, action: 'create' }) },
      edit: { title: 'Edit request', submit: 'Save changes', values: r => ({ entity: AUTHORITIES.includes(text(r.entity)) ? text(r.entity) : '', subject: subject(r), incomingNo: text(r.incomingNo), received: day(r.submittedDate), due: day(r.due), assignedTo: text(r.assignedTo), dataFrom: text(r.dataFrom), description: text(r.description), files: '' }), onSave: (r, v) => save('government', { ...v, action: 'update', id: r.id }) },
      canEdit: r => page.staff && open(r), onDelete: r => save('government', { action: 'delete', id: r.id }, 'Request deleted'),
      canDelete: r => !open(r) || r.letterId ? 'A request with a reply stays in the register.' : page.mayChange(r) || `Only the person who logged it or the ${page.seatName(HEAD)} can delete it.`,
      actions: [
        { label: 'Assign', show: open, ask: { title: 'Assign', submit: 'Assign', initial: r => ({ assignedTo: text(r.assignedTo) }), fields: [{ name: 'assignedTo', label: 'Owner', kind: 'select', options: people, required: true }] }, run: act('assign') },
        { label: 'Draft reply letter', tone: 'primary', show: canLetter, ask: { title: 'Draft reply letter', submit: 'Make the draft', note: 'The letter opens as a draft in Administration, Outgoing. It is signed and sent there.', fields: [{ name: 'recipient', label: 'Name of the person the letter goes to', required: true }, { name: 'message', label: 'Reply', kind: 'textarea', required: true }] }, run: act('letter') },
        { label: 'Mark answered', show: open, ask: { title: 'Mark answered', submit: 'Mark answered', note: 'Use this only when the answer did not go as a letter from Administration.', initial: () => ({ date: today }), fields: [{ name: 'how', label: 'How was it answered?', kind: 'select', options: ['Letter outside the ERP', 'Email', 'Phone', 'Meeting'], required: true }, { name: 'date', label: 'Date', kind: 'date', required: true }, { name: 'response', label: 'Answer', kind: 'textarea', required: true }] }, run: act('answered') },
      ],
      ...page.extras<Rec>(),
      more: r => {
        const list: [string, unknown][] = [
          ['Letter in', text(r.incomingNo) ? `${text(r.incomingNo)} · ${plural(data.files.filter(f => f.recordId === r.id).length, 'file')}` : 'Not recorded'], ['Data from', r.dataFrom || 'Not needed'], ['Details', r.description],
          ['Answered', at('Answered')(r) ? [answered(r) ? dayText(answered(r)) : '', r.how].map(text).filter(Boolean).join(' · ') : ''], ['Answer', r.response],
        ];
        return list.filter(([, value]) => text(value)).map(([label, value]): [string, string] => [label, text(value)]);
      },
    };
  }, [page, data, today, year, save, people]);

  return <ProtoV2 label="Government requests"><PageV2 config={config} rows={data.government} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
