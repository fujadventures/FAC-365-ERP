'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { useERP } from '@/context/ERPContext';
import { navigateTo } from '@/lib/erp-routes';
import {
  chainOf, day, fieldsOf, levelText, num, requestDoneOn, requestDue, requestFace, requestLate, requestOnTime, requestOpen, requestStage, text, WHO, type Rec,
} from '@/lib/org-rules';
import { useRouteSegment } from '@/lib/use-module-view';
import { labelsOf } from '../marketing/useMarketing';
import { addDays, average, BoardView, dayText, daysBetween, goto, plural, type Values } from '../projects/shared';
import { decisionActions, facts, HOME, listOf, useOrganization } from './useOrganization';

/* Organization · Requests (01-Organization--requests.html). Older requests stay in the list and open in the screen that owns them. */

const TONE: Record<string, Tone> = { 'Waiting approval': 'at', 'In progress': 'in', 'Waiting for requester': 'at', Late: 'cr', Done: 'ok', Rejected: 'cr', Withdrawn: 'nu', Draft: 'nu' };
const REASON: FormField = { name: 'reason', label: 'Reason', kind: 'textarea', required: true };
const fileCount = (value: unknown) => { try { const list = JSON.parse(text(value) || '[]'); return Array.isArray(list) ? list.length : 0; } catch { return 0; } };
const PRIORITY = ['Low', 'Medium', 'High', 'Urgent'];
/** The day `n` working days (Monday to Friday) after `from`. */
const workDaysFrom = (from: string, n: number) => { const d = new Date(`${from}T00:00:00`); let left = Math.max(0, n); while (left > 0) { d.setDate(d.getDate() + 1); if (d.getDay() !== 0 && d.getDay() !== 6) left--; } return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const answersOf = (value: unknown): Record<string, string> => { try { return typeof value === 'string' ? JSON.parse(value || '{}') : (value as Record<string, string>) || {}; } catch { return {}; } };

export default function RequestsV2() {
  const page = useOrganization('requests');
  const { focusRequestId, setFocusRequestId } = useERP();
  const { params } = useRouteSegment('requests');
  const wanted = params.get('service') || '';
  const fresh = params.has('new') || !!wanted;
  const { data, today, save, person, people, isMe, waitsFor } = page;
  const rows = useMemo(() => listOf(data.requests), [data]);
  const services = useMemo(() => listOf(data.services).filter(s => s.who !== WHO[1] || page.manager || page.org), [data, page.manager, page.org]);
  const names = useMemo(() => labelsOf(services.map(s => ({ ...s, ref: s.dept })), s => text(s.name)), [services]);

  const config = useMemo<PageConfig<Rec>>(() => {
    const face = (r: Rec) => requestFace(r, today);
    const at = (...stages: string[]) => (r: Rec) => stages.includes(face(r));
    const own = (r: Rec) => isMe(r.submittedBy);
    const newer = (r: Rec) => !!r.serviceId;
    const heads = (r: Rec) => page.org || (page.manager && r.toDept === data.dept);
    const works = (r: Rec) => newer(r) && (heads(r) || isMe(r.assignedTo));
    const running = (r: Rec) => newer(r) && requestStage(r) === 'In progress';
    const due = (r: Rec) => !requestDue(r) ? '—' : requestLate(r, today) ? `${dayText(requestDue(r))} · ${plural(daysBetween(requestDue(r), today), 'day')} late` : dayText(requestDue(r));
    const service = (label: unknown) => services.find(s => s.id === names.id(label));
    const act = (action: string, message?: string) => (r: Rec, v: Values = {}) => save('requests', { ...v, action, id: r.id }, message);
    const team = (r: Rec): string[] => people.all.filter(name => data.people.find(user => user.id === people.id(name))?.dept === r.toDept);
    const byDept = services.reduce<Record<string, Rec[]>>((groups, s) => { (groups[text(s.dept) || 'Other'] ||= []).push(s); return groups; }, {});
    const request: FormField[] = [
      {
        name: 'service', label: 'Service', kind: 'select', options: names.all, required: true, wide: true, render: ({ id, value, onChange }) => {
          const chosen = service(value);
          return <>
            <select id={id} value={value} onChange={e => onChange(e.target.value)}>
              <option value="">Choose what you need…</option>
              {Object.entries(byDept).sort(([a], [b]) => a.localeCompare(b)).map(([dept, list]) => <optgroup key={dept} label={dept}>{list.map(s => <option key={text(s.id)} value={names.label(s.id)}>{text(s.name)}</option>)}</optgroup>)}
            </select>
            {chosen ? <small className="sf-hint"><i />Goes to {text(chosen.dept)}</small> : null}
          </>;
        },
      },
      { name: 'title', label: 'Title', required: true },
      {
        name: 'needed', label: 'Needed by', kind: 'date', required: true, render: ({ id, value, onChange, values }) => {
          const s = service(values.service);
          const level = s && levelText(s) !== 'Not set' ? workDaysFrom(today, num(s.level)) : '';
          return <>
            <input id={id} type="date" min={today} value={value} onChange={e => onChange(e.target.value)} />
            <span className="sf-chips">{([['Tomorrow', 1], ['In 3 days', 3], ['Next week', 5]] as [string, number][]).map(([label, n]) => <button key={n} type="button" className="sf-chip" onClick={() => onChange(workDaysFrom(today, n))}>{label}</button>)}</span>
            {level && value && value < level ? <small className="sf-warn">{`${text(s?.name)} usually takes ${levelText(s!).toLowerCase()}, so the team works to about ${dayText(level)}. Explain your date in the details.`}</small> : null}
          </>;
        },
      },
      {
        name: 'priority', label: 'Priority', render: ({ value, onChange }) => (
          <span className="sf-seg" role="group" aria-label="Priority">{PRIORITY.map(p => <button key={p} type="button" className={p.toLowerCase()} aria-pressed={(value || 'Medium') === p} onClick={() => onChange(p)}>{p}</button>)}</span>
        ),
      },
    ];
    const details: FormField[] = [
      {
        name: 'answers', label: 'What this service asks', wide: true, render: ({ id, value, onChange, values }) => {
          const list = fieldsOf(service(values.service) || {}).filter(name => name !== 'Details');
          const given = answersOf(value);
          return list.length ? <div className="fg">{list.map((name, i) => <div className="ff" key={name}><label htmlFor={`${id}-${i}`}>{name}</label><input id={`${id}-${i}`} value={given[name] || ''} onChange={e => onChange(JSON.stringify({ ...given, [name]: e.target.value }))} /></div>)}</div>
            : <small id={id} className="muted">{values.service ? 'Nothing more. The details below are enough.' : 'Choose a service first.'}</small>;
        },
      },
      {
        name: 'details', label: 'Details', kind: 'textarea', required: true, wide: true, render: ({ id, value, onChange }) => <>
          <textarea id={id} rows={5} maxLength={3000} placeholder="Explain what you need, why, and any deadline the team should know." value={value} onChange={e => onChange(e.target.value)} />
          <span className="sf-foot"><span>Say what you need, why, and by when.</span><span>{value.length} / 3000</span></span>
        </>,
      },
      { name: 'files', label: 'Files', kind: 'file', wide: true },
    ];
    const side = (v: Values) => {
      const s = service(v.service);
      const chain = s ? chainOf(s.approval) : [];
      const pr = v.priority || 'Medium';
      const due = !s ? '' : levelText(s) === 'Not set' ? (v.needed ? dayText(v.needed) : '') : `${levelText(s)} (about ${dayText(workDaysFrom(today, num(s.level)))})`;
      const route: [string, string, boolean?][] = [['You', 'Send the request', true], ...chain.map(step => [step, 'Approves it'] as [string, string]), [s ? (text(s.doneBy) ? person(s.doneBy) : `${text(s.dept)} team`) : 'The team', 'Does the work'], ['You', 'Rate the result']];
      const checks: [string, boolean][] = [['Service', !!s], ['Title', !!text(v.title).trim()], ['Needed by', !!v.needed], ['Details', !!text(v.details).trim()]];
      const ready = checks.filter(([, ok]) => ok).length;
      return <>
        <div className="sf-card">
          <p className="sf-t">Summary</p>
          <div className={`sf-title${text(v.title).trim() ? '' : ' empty'}`}>{text(v.title).trim() || 'Untitled request'}</div>
          <div className="sf-pills">{s ? <span className="sf-pill">{text(s.dept)}</span> : null}<span className={`sf-pill ${pr.toLowerCase()}`}>{pr}</span></div>
          <dl className="sf-facts">
            <div><dt>Service</dt><dd>{s ? text(s.name) : 'Not chosen'}</dd></div>
            <div><dt>Needed by</dt><dd>{v.needed ? dayText(v.needed) : 'Not set'}</dd></div>
            <div><dt>Due</dt><dd>{due || '—'}</dd></div>
            <div><dt>Files</dt><dd>{fileCount(v.files)}</dd></div>
          </dl>
        </div>
        <div className="sf-card">
          <p className="sf-t">Approval route</p>
          <ol className="sf-route">{route.map(([who, what, done], i) => <li key={i}><span className="sf-rail"><span className={`sf-n${done ? ' done' : ''}`}>{i + 1}</span>{i < route.length - 1 ? <span className="sf-line" /> : null}</span><span className="sf-step"><b>{who}</b><span>{what}</span></span></li>)}</ol>
          {s && !chain.length ? <small className="muted">No approval needed.</small> : null}
        </div>
        <div className="sf-card">
          <div className="sf-ready"><p className="sf-t">Ready to send</p><span>{ready} / 4</span></div>
          <div className="sf-bar" role="progressbar" aria-label="Ready to send" aria-valuemin={0} aria-valuemax={4} aria-valuenow={ready}><span style={{ width: `${ready * 25}%` }} /></div>
          <ul className="sf-checks">{checks.map(([label, ok]) => <li key={label} className={ok ? 'ok' : ''}><span className="sf-ck"><svg aria-hidden="true" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg></span>{label}</li>)}</ul>
        </div>
      </>;
    };
    const pack = (v: Values): Rec => ({ ...v, service: names.id(v.service), answers: answersOf(v.answers) });
    const guard = (v: Values, action: string, more: Rec = {}, message?: string) => service(v.service)?.link ? { error: 'This service has its own form. Use the button above.' } : save('requests', { ...pack(v), ...more, action }, message);
    return {
      title: 'Requests', purpose: 'Organization · requests between departments, each from a catalogue service with its own approval and due date', crumb: 'Requests', home: HOME, icon: 'inbox', titleFirst: true, onRefresh: page.reload,
      idOf: r => text(r.id), detailRef: r => text(r.id), detailTitle: r => text(r.title), statusOf: face, statusTone: TONE, dateOf: r => day(r.sentAt) || day(r.date) || day(r.submittedDate) || day(r.createdAt), searchText: r => [r.id, r.title, r.serviceName, r.category, r.fromDept, r.toDept, person(r.submittedBy), r.description].map(text).join(' '),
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
      start: fresh ? { key: `new-${wanted}-${params.get('new') || ''}`, form: { service: names.label(wanted) }, done: () => navigateTo('/requests', true) } : focusRequestId ? { key: focusRequestId, id: rows.find(r => r.id === focusRequestId || text(r.notes) === `LINKED_LETTER:${focusRequestId}`)?.id as string | undefined, done: () => setFocusRequestId('') } : undefined,
      form: {
        title: 'New request', submit: 'Send request', flowNote: 'Submitted → Approval → Assigned → In progress → Done → Rated', sections: [{ legend: 'Request', fields: request }, { legend: 'Details', fields: details }], side, onValue: name => name === 'service' ? { answers: '' } : ({} as Record<string, string>),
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
        title: 'Edit request', submit: 'Save', values: r => ({ service: names.label(r.serviceId), title: text(r.title), needed: day(r.needed), answers: JSON.stringify(r.answers || {}), details: text(r.description), priority: text(r.priority) || 'Medium', files: '' }),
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
  }, [page, data, rows, today, save, person, people, isMe, waitsFor, services, names, fresh, wanted, params, focusRequestId, setFocusRequestId]);

  return <ProtoV2 label="Requests"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
