'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { useERP } from '@/context/ERPContext';
import { navigateTo } from '@/lib/erp-routes';
import {
  chainOf, day, departmentOf, fieldsOf, levelText, num, requestDoneOn, requestDue, requestFace, requestLate, requestOnTime, requestOpen, requestStage, text, WHO, type Rec,
} from '@/lib/org-rules';
import { useRouteSegment } from '@/lib/use-module-view';
import { labelsOf } from '../marketing/useMarketing';
import { addDays, average, BoardView, dayText, daysBetween, goto, plural, type Values } from '../projects/shared';
import GuideBox from '@/components/ui/GuideBox';
import { decisionActions, facts, HOME, listOf, useOrganization } from './useOrganization';

/* Organization · Requests (01-Organization--requests.html). Older requests stay in the list and open in the screen that owns them. */

const TONE: Record<string, Tone> = { 'Waiting approval': 'at', 'In progress': 'in', 'Waiting for requester': 'at', Late: 'cr', Done: 'ok', Rejected: 'cr', Withdrawn: 'nu', Draft: 'nu' };
const REASON: FormField = { name: 'reason', label: 'Reason', kind: 'textarea', required: true };
const answersOf = (value: unknown): Record<string, string> => { try { return typeof value === 'string' ? JSON.parse(value || '{}') : (value as Record<string, string>) || {}; } catch { return {}; } };

/** `mine` is My workspace · My Requests (02-My-workspace--my-requests.html): the same records and buttons, only what this person sent. */
export default function RequestsV2({ mine = false }: { mine?: boolean }) {
  const page = useOrganization('requests');
  const { focusRequestId, setFocusRequestId } = useERP();
  const { params } = useRouteSegment('requests');
  const wanted = params.get('service') || '';
  const fresh = params.has('new') || !!wanted;
  const { data, today, save, person, people, isMe, waitsFor } = page;
  const rows = useMemo(() => listOf(data.requests).filter(r => !mine || isMe(r.submittedBy)), [data, mine, isMe]);
  const services = useMemo(() => listOf(data.services).filter(s => s.who !== WHO[1] || page.manager || page.org), [data, page.manager, page.org]);
  const names = useMemo(() => labelsOf(services.map(s => ({ ...s, ref: s.dept })), s => text(s.name)), [services]);

  const config = useMemo<PageConfig<Rec>>(() => {
    const face = (r: Rec) => requestFace(r, today);
    const at = (...stages: string[]) => (r: Rec) => stages.includes(face(r));
    const own = (r: Rec) => isMe(r.submittedBy);
    const newer = (r: Rec) => !!r.serviceId;
    const sentOn = (r: Rec) => day(r.sentAt) || day(r.date) || day(r.submittedDate) || day(r.createdAt);
    const heads = (r: Rec) => page.org || (page.manager && r.toDept === data.dept);
    const works = (r: Rec) => newer(r) && (heads(r) || isMe(r.assignedTo));
    const running = (r: Rec) => newer(r) && requestStage(r) === 'In progress';
    const due = (r: Rec) => !requestDue(r) ? '—' : requestLate(r, today) ? `${dayText(requestDue(r))} · ${plural(daysBetween(requestDue(r), today), 'day')} late` : dayText(requestDue(r));
    const service = (label: unknown) => services.find(s => s.id === names.id(label));
    const act = (action: string, message?: string) => (r: Rec, v: Values = {}) => save('requests', { ...v, action, id: r.id }, message);
    const team = (r: Rec): string[] => people.all.filter(name => data.people.find(user => user.id === people.id(name))?.dept === r.toDept);
    const fields: FormField[] = [
      { name: 'service', label: 'Service', kind: 'select', options: names.all, required: true, wide: true }, { name: 'title', label: 'Title', required: true }, { name: 'needed', label: 'Needed by', kind: 'date', required: true },
      { name: 'tried', label: 'Guides from IT', bare: true, render: ({ value, onChange, values }) => departmentOf(service(values.service)?.dept)?.module === 'it' ? <GuideBox title={values.title || ''} value={value} onChange={onChange} /> : null },
      {
        name: 'answers', label: 'What this service asks', wide: true, render: ({ id, value, onChange, values }) => {
          const list = fieldsOf(service(values.service) || {}).filter(name => name !== 'Details');
          const given = answersOf(value);
          return list.length ? <div className="fg">{list.map((name, i) => <div className="ff" key={name}><label htmlFor={`${id}-${i}`}>{name}</label><input id={`${id}-${i}`} value={given[name] || ''} onChange={e => onChange(JSON.stringify({ ...given, [name]: e.target.value }))} /></div>)}</div>
            : <small id={id} className="muted">{values.service ? 'Nothing more. The details below are enough.' : 'Choose a service first.'}</small>;
        },
      },
      { name: 'details', label: 'Details', kind: 'textarea', required: true, wide: true }, { name: 'files', label: 'Files', kind: 'file', wide: true },
    ];
    const pack = ({ tried, ...v }: Values): Rec => ({ ...v, ...(tried && departmentOf(service(v.service)?.dept)?.module === 'it' ? { details: `${v.details || ''}\n\nGuides tried: ${tried}`.trim() } : {}), service: names.id(v.service), answers: answersOf(v.answers) });
    const guard = (v: Values, action: string, more: Rec = {}, message?: string) => service(v.service)?.link ? { error: 'This service has its own form. Use the button above.' } : save('requests', { ...pack(v), ...more, action }, message);
    const full: PageConfig<Rec> = {
      title: 'Requests', purpose: 'Organization · requests between departments, each from a catalogue service with its own approval and due date', crumb: 'Requests', home: HOME, icon: 'inbox', titleFirst: true, onRefresh: page.reload,
      idOf: r => text(r.id), detailRef: r => text(r.id), detailTitle: r => text(r.title), statusOf: face, statusTone: TONE, dateOf: sentOn, searchText: r => [r.id, r.title, r.serviceName, r.category, r.fromDept, r.toDept, person(r.submittedBy), r.description].map(text).join(' '),
      listTitle: 'Requests', emptyText: 'No requests yet. Start with New request.',
      columns: [
        { key: 'title', label: 'Request', clamp: true }, { key: 'id', label: 'Ref', kind: 'ref' }, { key: 'service', label: 'Service', value: r => text(r.serviceName) || text(r.category) || '—' }, { key: 'fromDept', label: 'From', value: r => text(r.fromDept) || '—' }, { key: 'toDept', label: 'To', value: r => text(r.toDept) || '—' },
        { key: 'assignedTo', label: 'Assigned', kind: 'person', value: r => r.assignedTo ? person(r.assignedTo) : '—' }, { key: 'due', label: 'Due', value: due }, { key: 'status', label: 'Status', kind: 'status', value: face },
      ],
      kpis: list => {
        const from = addDays(today, -30);
        const late = list.filter(r => requestLate(r, today)).length;
        const done = list.filter(r => requestDoneOn(r) >= from).map(requestOnTime).filter((value): value is boolean => value !== null);
        const share = done.length ? done.filter(Boolean).length / done.length : null;
        const waits = list.filter(at('Waiting for requester')).length;
        const ratings = list.map(r => num(r.rating)).filter(Boolean);
        const recent = list.filter(r => requestStage(r) !== 'Draft' && (day(r.sentAt) || day(r.date) || day(r.submittedDate)) >= from);
        const counts = [...new Set(recent.map(r => text(r.toDept)))].map(dept => ({ dept, n: recent.filter(r => r.toDept === dept).length })).sort((a, b) => b.n - a.n)[0];
        const open = list.filter(requestOpen).length;
        return [
          { label: 'Open', value: String(open), note: open ? 'Not finished yet' : 'Nothing open', tone: 'ok', icon: 'inbox' },
          { label: 'Late', value: String(late), note: late ? 'Past the due date' : 'None', tone: late ? 'cr' : 'ok', icon: 'clock', tab: 'Late' },
          { label: 'Done on time · 30 days', value: share === null ? '—' : `${Math.round(share * 100)}%`, note: share === null ? 'Nothing finished yet' : `${done.filter(Boolean).length} of ${done.length}`, tone: share === null ? 'nu' : share >= 0.9 ? 'ok' : 'at', icon: 'check', tab: 'Done' },
          { label: 'Waiting for requester', value: String(waits), note: waits ? 'Clock paused' : 'None', tone: waits ? 'at' : 'ok', icon: 'msg' },
          { label: 'Average rating', value: ratings.length ? `${average(ratings).toFixed(1)} / 5` : '—', note: ratings.length ? plural(ratings.length, 'rating') : 'Not rated yet', tone: ratings.length ? 'ok' : 'nu', icon: 'star' },
          { label: 'Busiest', value: counts?.dept || '—', note: counts ? `${counts.n} in 30 days` : 'None in 30 days', tone: counts ? 'ok' : 'nu', icon: 'truck' },
        ];
      },
      tabs: [{ label: 'Mine', match: r => own(r) || isMe(r.assignedTo) }, { label: 'Waiting approval', match: r => requestStage(r) === 'Waiting approval' }, { label: 'In progress', match: at('In progress', 'Waiting for requester') }, { label: 'Late', match: at('Late') }, { label: 'Done', match: at('Done') }],
      filters: [{ key: 'from', label: 'From', value: r => text(r.fromDept) }, { key: 'to', label: 'To', value: r => text(r.toDept) }, { key: 'service', label: 'Service', value: r => text(r.serviceName) || text(r.category) }],
      views: [{ label: 'Board', render: (list, open) => <BoardView rows={list} open={open} stages={['Waiting approval', 'In progress', 'Waiting for requester', 'Late', 'Done']} stageOf={face} face={r => ({ id: text(r.id), title: text(r.title), status: face(r), tone: TONE[face(r)], lines: [['Service', text(r.serviceName) || text(r.category) || '—'], ['To', text(r.toDept) || '—'], ['Assigned', r.assignedTo ? person(r.assignedTo) : '—'], ['Due', due(r)]] })} /> }],
      flow: r => newer(r) ? ['Submitted', 'Approval', 'Assigned', 'In progress', 'Done', 'Rated'] : [], flowStage: r => r.rating ? 'Rated' : ({ Draft: 'Submitted', 'Waiting approval': 'Approval', 'Waiting for requester': 'In progress', Done: 'Done', 'In progress': r.assignedTo ? 'In progress' : 'Assigned' } as Record<string, string>)[requestStage(r)] || requestStage(r),
      extraButtons: [{ label: 'Service catalogue', icon: 'grid', run: () => goto('/services-catalogue') }], createLabel: 'New request', onCreate: () => undefined,
      start: fresh ? { key: `new-${wanted}-${params.get('new') || ''}`, form: { service: names.label(wanted), ...(params.get('tried') ? { tried: params.get('tried')!.slice(0, 500) } : {}) }, done: () => navigateTo(mine ? '/requests?mine=1' : '/requests', true) } : focusRequestId ? { key: focusRequestId, id: rows.find(r => r.id === focusRequestId || text(r.notes) === `LINKED_LETTER:${focusRequestId}`)?.id as string | undefined, done: () => setFocusRequestId('') } : undefined,
      form: {
        title: 'New request', submit: 'Send request', flowNote: 'Submitted → Approval → Assigned → In progress → Done → Rated', sections: [{ legend: 'Request', fields }], onValue: name => name === 'service' ? { answers: '' } : ({} as Record<string, string>),
        hint: v => {
          const s = service(v.service);
          if (!s) return null;
          if (s.link) return <p className="rnote in"><span>{text(s.name)} has its own form. <button type="button" className="btn btn-secondary btn-xs" onClick={() => goto(text(s.link))}>Open its form</button></span></p>;
          const chain = chainOf(s.approval);
          return <p className="fnote">{`${text(s.dept)} does this. ${levelText(s) === 'Not set' ? 'The due date is the day you need it.' : `Service level: ${levelText(s).toLowerCase()}.`} ${chain.length ? `Approval: ${chain.join(' → ')}.` : 'No approval needed.'}`}</p>;
        },
        onSubmit: v => guard(v, 'send', {}, 'Request sent'), onDraft: v => guard(v, 'save', {}, 'Saved as draft'),
      },
      edit: {
        title: 'Edit request', submit: 'Save', values: r => ({ service: names.label(r.serviceId), title: text(r.title), needed: day(r.needed), answers: JSON.stringify(r.answers || {}), details: text(r.description), files: '' }),
        onSave: (r, v) => guard(v, r.status === 'Draft' ? 'save' : 'send', { id: r.id }, r.status === 'Draft' ? 'Draft saved' : 'Sent again'),
      },
      canEdit: r => newer(r) && own(r) && (['Draft', 'Returned for Correction'].includes(text(r.status)) || (requestStage(r) === 'Waiting approval' && !listOf(r.steps).some(step => step.result === 'Approved' && text(step.at) >= text(r.sentAt)))),
      onDelete: r => save('requests', { action: 'delete', id: r.id }, 'Draft deleted'), canDelete: r => newer(r) && r.status === 'Draft' && own(r) ? true : own(r) && newer(r) ? 'Only a draft can be deleted. Withdraw the request instead.' : false,
      actions: [
        { label: 'Send request', tone: 'primary', show: r => newer(r) && own(r) && ['Draft', 'Returned for Correction'].includes(text(r.status)), run: r => save('requests', { action: 'send', id: r.id, service: r.serviceId, title: r.title, needed: day(r.needed), details: r.description, answers: r.answers || {} }, 'Request sent') },
        { label: 'Withdraw', tone: 'danger', show: r => newer(r) && own(r) && requestOpen(r), ask: { title: 'Withdraw', submit: 'Withdraw', fields: [REASON] }, run: act('withdraw', 'Withdrawn') },
        { label: 'Assign', show: r => running(r) && heads(r), ask: { title: 'Assign', submit: 'Assign', fields: r => [{ name: 'person', label: 'Who does this?', kind: 'select', options: team(r), required: true }], initial: r => ({ person: people.label(r.assignedTo) }) }, run: (r, v = {}) => save('requests', { action: 'assign', id: r.id, person: people.id(v.person) }, `Assigned to ${v.person}`) },
        { label: 'Take it', tone: 'primary', show: r => running(r) && !r.assignedTo && !heads(r) && r.toDept === data.dept, run: r => save('requests', { action: 'assign', id: r.id, person: page.username }, 'It is yours now') },
        { label: 'Ask the requester', show: r => running(r) && works(r), ask: { title: 'Ask the requester', submit: 'Send question', note: 'The clock stands still until the answer comes.', fields: [{ name: 'reason', label: 'Question', kind: 'textarea', required: true }] }, run: act('ask', 'Question sent') },
        { label: 'Answer', tone: 'primary', show: r => newer(r) && r.status === 'On Hold' && (own(r) || heads(r)), ask: { title: 'Answer', submit: 'Send answer', fields: r => [{ name: 'reason', label: text(listOf(r.waits).at(-1)?.question) || 'Answer', kind: 'textarea', required: true }, { name: 'files', label: 'Files', kind: 'file' }] }, run: act('answer', 'Answer sent') },
        { label: 'Mark done', tone: 'primary', show: r => running(r) && !!r.assignedTo && works(r), ask: { title: 'Mark done', submit: 'Mark done', fields: [{ name: 'reason', label: 'What was done', kind: 'textarea' }, { name: 'files', label: 'Files', kind: 'file' }] }, run: act('done', 'Done. The requester can rate it') },
        { label: 'Rate', tone: 'primary', show: r => newer(r) && own(r) && requestStage(r) === 'Done', ask: { title: 'Rate', submit: 'Save rating', fields: [{ name: 'rating', label: 'Rating', kind: 'select', options: ['5', '4', '3', '2', '1'], required: true }, { name: 'note', label: 'Comment', kind: 'textarea' }], initial: r => ({ rating: text(r.rating), note: text(r.ratingNote) }) }, run: act('rate', 'Thank you') },
        { label: 'Open its own screen', tone: 'primary', show: r => !newer(r), run: r => goto(r.owner === 'letters' ? '/administration/outgoing' : `/requests?legacy=1&open=${encodeURIComponent(text(r.id))}`) },
        ...decisionActions<Rec>(r => newer(r) && !!waitsFor(r.id)?.mine, (r, action, reason) => save('requests', { action, id: r.id, reason }, action === 'approve' ? 'Approved' : action === 'return' ? 'Returned' : 'Rejected')),
      ],
      ...(({ history, onComment, onAttach, ...rest }) => ({
        ...rest, history,
        onComment: (r: Rec, words: string) => newer(r) ? onComment(r, words) : { error: 'Write on this older request in its own screen.' }, onAttach: (r: Rec, files: string) => newer(r) ? onAttach(r, files) : { error: 'Add files to this older request in its own screen.' },
      }))(page.extras<Rec>('requests')),
      more: r => {
        const wait = waitsFor(r.id);
        return facts([
          ['Asked by', person(r.submittedBy)], ['Needed by', day(r.needed) ? dayText(r.needed) : ''], ['Details', r.description], ...Object.entries(answersOf(r.answers)).map(([key, value]): [string, unknown] => [key, value]), ['Waits for', wait ? `${wait.step}: ${wait.holders}` : ''],
          ...listOf(r.steps).map((step): [string, unknown] => [text(step.step), `${text(step.result)} · ${text(step.name)}${step.reason ? ` · ${text(step.reason)}` : ''}`]), ...listOf(r.waits).map((w): [string, unknown] => ['Question', `${text(w.question)}${w.answer ? ` · ${text(w.answer)}` : ' · no answer yet'}`]),
          ['Done', r.doneAt ? `${dayText(r.doneAt)}${r.resolution ? ` · ${text(r.resolution)}` : ''}` : ''], ['Rating', num(r.rating) ? `${num(r.rating)} of 5${r.ratingNote ? ` · ${text(r.ratingNote)}` : ''}` : requestStage(r) === 'Done' ? 'Not rated yet' : ''], ['Handled in', newer(r) ? '' : r.owner === 'letters' ? 'Administration' : r.owner === 'finance' ? 'Finance' : 'The older request screen'],
        ]);
      },
    };
    if (!mine) return full;
    const toMe = (r: Rec) => requestStage(r) === 'Waiting for requester';
    const withWhom = (r: Rec) => !requestOpen(r) ? '—' : toMe(r) ? 'Me' : waitsFor(r.id)?.holders || (r.assignedTo ? person(r.assignedTo) : text(r.toDept)) || '—';
    const unrated = (r: Rec) => newer(r) && requestStage(r) === 'Done' && !r.rating;
    return {
      ...full, title: 'My Requests', purpose: 'My workspace · every request I sent, where it is right now and when it is due', crumb: 'My Requests', home: { label: 'My workspace', href: '/' }, icon: 'send', emptyText: 'You sent no request yet. Start with New request.',
      columns: [
        { key: 'title', label: 'Request', clamp: true }, { key: 'id', label: 'Ref', kind: 'ref' }, { key: 'service', label: 'Service', value: r => text(r.serviceName) || text(r.category) || '—' }, { key: 'toDept', label: 'To', value: r => text(r.toDept) || '—' },
        { key: 'sent', label: 'Sent', value: r => dayText(sentOn(r)) }, { key: 'now', label: 'Now with', value: withWhom }, { key: 'due', label: 'Due', value: due }, { key: 'status', label: 'Status', kind: 'status', value: face },
      ],
      kpis: list => {
        const open = list.filter(requestOpen).length;
        const waits = list.filter(toMe).length;
        const late = list.filter(r => requestLate(r, today)).length;
        const done = list.filter(r => requestStage(r) === 'Done' && requestDoneOn(r) >= addDays(today, -30));
        const times = done.filter(r => sentOn(r)).map(r => Math.max(0, daysBetween(sentOn(r), requestDoneOn(r))));
        const rate = list.filter(unrated).length;
        return [
          { label: 'Open', value: String(open), note: open ? 'Not finished yet' : 'Nothing open', tone: 'ok', icon: 'inbox' },
          { label: 'Waiting for me', value: String(waits), note: waits ? 'Your answer is needed' : 'None', tone: waits ? 'at' : 'ok', icon: 'msg', tab: 'Waiting for me' },
          { label: 'Late', value: String(late), note: late ? 'Past the due date' : 'None', tone: late ? 'cr' : 'ok', icon: 'clock' },
          { label: 'Done · 30 days', value: String(done.length), note: done.length ? 'Finished requests' : 'Nothing finished yet', tone: 'ok', icon: 'check', tab: 'Done' },
          { label: 'Average time', value: times.length ? `${average(times).toFixed(1)} days` : '—', note: times.length ? 'From sent to done' : 'Nothing finished yet', tone: times.length ? 'ok' : 'nu', icon: 'clock' },
          { label: 'Not rated yet', value: String(rate), note: rate ? 'Tell us how it went' : 'None', tone: rate ? 'at' : 'ok', icon: 'star' },
        ];
      },
      tabs: [{ label: 'Waiting for me', match: toMe }, { label: 'With my manager', match: r => requestStage(r) === 'Waiting approval' }, { label: 'With department', match: r => requestStage(r) === 'In progress' }, { label: 'Done', match: at('Done') }],
      filters: full.filters?.filter(f => f.key !== 'from'),
    };
  }, [mine, page, data, rows, today, save, person, people, isMe, waitsFor, services, names, fresh, wanted, params, focusRequestId, setFocusRequestId]);

  return <ProtoV2 label={mine ? 'My Requests' : 'Requests'}><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
