'use client';

import { useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { pickedFiles } from '@/components/proto-v2/PageV2';
import Icon from '@/components/proto-v2/icons';
import { Board, Card, Lines, Nothing, Ring } from '@/components/proto-v2/desk';
import type { FormSection, PageConfig, Tone } from '@/components/proto-v2/types';
import { ORG_DEPARTMENTS } from '@/lib/org-rules';
import { closesDirective, daysTo, directiveFace, directiveOpen, EVERYBODY, isFor, isManager, isMe, listOf, MANAGERS, paperFace, signsPapers, text, worksOnDirective, type OfficeRow } from '@/lib/office-rules';
import type { AdvancedLetter } from '@/types';
import { AskWindow, AutoStrip, codeTop, go, ListTab, openIn, OpenTab, Paper, shortCode, useAdmin, useSay, type Ask } from './shared';
import { count, documentsOf, dueText, dueTone, historyOf, initials, monday, percent, shift, short, sixMonths, stepsOf, useOffice, type Office } from './useOffice';

/* What the management asked for, what is decided, and what everybody must read. */

const HOME = { label: 'Administration', href: '/administration' };
const TONE: Record<string, Tone> = { New: 'nu', 'In progress': 'in', Late: 'cr', 'Waiting for closing': 'at', Closed: 'ok', Cancelled: 'nu' };
const deptName = (office: Office, who: unknown) => office.deptOf(who) || 'No department';
const seen = (r: OfficeRow) => stepsOf(r)[0]?.at?.slice(0, 10) || text(r.createdAt).slice(0, 10);
export const quiet = (r: OfficeRow, today: string) => directiveOpen(r) && (daysTo(seen(r), today) ?? 0) <= -7;
const onTimeOf = (list: OfficeRow[]) => { const done = list.filter(r => text(r.status) === 'Closed'); return { done, onTime: done.filter(r => (text(r.doneAt) || text(r.closedAt)) <= text(r.due)) }; };

export const directiveSections = (office: Office): FormSection[] => [{ legend: 'Directive', fields: [
  { name: 'title', label: 'What must be done', required: true, wide: true }, { name: 'owner', label: 'Who does it', kind: 'select', required: true, options: office.names }, { name: 'due', label: 'Until', kind: 'date', required: true },
  { name: 'priority', label: 'Priority', kind: 'select', options: ['Low', 'Medium', 'High', 'Urgent'], required: true },
  ...(isManager(office.me) ? [] : [{ name: 'asker', label: 'Asked by', kind: 'select' as const, required: true, options: office.people.filter(isManager).map(p => office.labelOf(p.username)) }]),
  { name: 'note', label: 'Details', kind: 'textarea', wide: true }, { name: 'files', label: 'Files', kind: 'file', wide: true },
] }];
export const addDirective = (office: Office, v: Record<string, string>) => office.act('directive.add', { ...v, owner: office.userOf(v.owner), ...(v.asker ? { asker: office.userOf(v.asker) } : {}), files: pickedFiles(v.files) }, 'Directive given');

function useDirectives() {
  const office = useOffice(), { letters, meetings } = useAdmin();
  const face = (r: OfficeRow) => directiveFace(r, office.today);
  const from = (r: OfficeRow) => { const [kind, id] = text(r.source).split(/:(.*)/); if (kind === 'letter') { const l = letters.find(x => x.id === id || x.letterNo === id); return l ? `Letter ${shortCode(l.letterNo)}` : 'A letter'; } if (kind === 'meeting') { const m = meetings.find(x => x.id === id); return m ? `Meeting ${m.refNo || short(m.date)}` : 'A meeting'; } return text(r.source) || 'Direct order'; };
  const config = (rows: OfficeRow[]): PageConfig<OfficeRow> => ({
    title: 'Directives', purpose: 'Administration · asked, done, closed', crumb: 'Directives', home: HOME, icon: 'flag', idOf: r => r.id, detailRef: r => r.code, detailTitle: r => text(r.title), statusOf: face, statusTone: TONE, emptyText: 'No directives yet', listTitle: 'All directives', listSub: 'With the date, the last update and who asked', dateOf: r => text(r.due),
    searchText: r => [r.code, r.title, office.nameOf(r.owner), office.nameOf(r.asker), deptName(office, r.owner), from(r), face(r)].join(' '),
    columns: [{ key: 'code', label: 'Code', kind: 'ref' }, { key: 'title', label: 'Directive', clamp: true }, { key: 'owner', label: 'Who does it', kind: 'person', value: r => office.nameOf(r.owner) }, { key: 'asker', label: 'Asked by', value: r => office.nameOf(r.asker) }, { key: 'due', label: 'Until', kind: 'date', value: r => text(r.due) }, { key: 'progress', label: 'Done', value: r => `${Number(r.progress) || 0}%` }, { key: 'last', label: 'Last update', value: r => short(seen(r)) }, { key: 'status', label: 'Status', kind: 'status', value: face }],
    kpis: () => { const open = rows.filter(directiveOpen), late = rows.filter(r => face(r) === 'Late'), week = shift(monday(office.today), 6), { done, onTime } = onTimeOf(rows), year = done.filter(r => text(r.closedAt).startsWith(office.today.slice(0, 4))); return [
      { label: 'Open', value: String(open.length), note: `In ${count(new Set(open.map(r => deptName(office, r.owner))).size, 'department')}`, tone: 'at', icon: 'flag', tab: 'Open' }, { label: 'Late', value: String(late.length), note: 'Past the date', tone: late.length ? 'cr' : 'ok', icon: 'alert', tab: 'Late' }, { label: 'Due this week', value: String(open.filter(r => text(r.due) >= office.today && text(r.due) <= week).length), note: `${open.filter(r => text(r.due) === office.today).length} today`, tone: 'at', icon: 'clock' },
      { label: `Finished · ${office.today.slice(0, 4)}`, value: String(year.length), note: 'Closed by who asked', tone: 'ok', icon: 'check', tab: 'Closed' }, { label: 'On time', value: done.length ? `${percent(onTime.length, done.length)}%` : '—', note: done.length ? 'Target 90%' : 'Nothing finished yet', tone: 'ok', icon: 'chart' }, { label: 'No update', value: String(rows.filter(r => quiet(r, office.today)).length), note: 'More than 7 days', tone: 'cr', icon: 'bell', tab: 'No update' },
    ]; },
    tabs: [{ label: 'Open', match: directiveOpen }, { label: 'Late', match: r => face(r) === 'Late' }, { label: 'To close', match: r => face(r) === 'Waiting for closing' }, { label: 'For me', match: r => directiveOpen(r) && worksOnDirective(r, office.me) }, { label: 'No update', match: r => quiet(r, office.today) }, { label: 'Closed', match: r => face(r) === 'Closed' }],
    filters: [{ key: 'dept', label: 'Department', value: r => deptName(office, r.owner) }, { key: 'asker', label: 'Asked by', value: r => office.nameOf(r.asker) }, { key: 'from', label: 'Came from', value: r => from(r).split(' ')[0] === 'Letter' ? 'Letter' : from(r).split(' ')[0] === 'Meeting' ? 'Meeting' : 'Direct order' }],
    flow: ['New', 'In progress', 'Waiting for closing', 'Closed'], flowStage: r => (face(r) === 'Late' ? Number(r.progress) ? 'In progress' : 'New' : face(r)),
    detailTop: r => codeTop(r.code, text(r.title), 'directives', r.id), more: r => [['Came from', from(r)], ['Priority', text(r.priority) || '—'], ['Time left', directiveOpen(r) ? dueText(r.due, office.today) : '—'], ['Details', text(r.note) || '—'], ['Result', text(r.result) || '—']],
    history: historyOf, documents: r => documentsOf(office, r.id),
    actions: [
      { label: 'Close the directive', tone: 'primary', show: r => face(r) === 'Waiting for closing' && closesDirective(r, office.me), run: r => office.act('directive.close', { id: r.id }, 'Directive closed') },
      { label: 'Not finished yet', show: r => ['Waiting for closing', 'Closed'].includes(face(r)) && closesDirective(r, office.me), ask: { title: 'Open it again', submit: 'Open again', fields: [{ name: 'reason', label: 'What is still missing', kind: 'textarea', required: true, wide: true }] }, run: (r, v) => office.act('directive.reopen', { id: r.id, ...v }, 'Open again') },
      { label: 'Finished', tone: 'primary', show: r => directiveOpen(r) && worksOnDirective(r, office.me), ask: { title: 'Finish the directive', submit: 'Finished', note: 'The person who asked closes it.', fields: [{ name: 'note', label: 'What was done', kind: 'textarea', required: true, wide: true }, { name: 'files', label: 'Proof', kind: 'file', wide: true }] }, run: (r, v) => office.act('directive.done', { id: r.id, note: v!.note, files: pickedFiles(v!.files) }, 'Finished') },
      { label: 'Report progress', show: r => directiveOpen(r) && worksOnDirective(r, office.me), ask: { title: 'Report progress', submit: 'Save', fields: [{ name: 'progress', label: 'Done, from 0 to 95', kind: 'number', required: true }, { name: 'note', label: 'What happened', kind: 'textarea', wide: true }], initial: r => ({ progress: String(Number(r.progress) || 0) }) }, run: (r, v) => office.act('directive.progress', { id: r.id, ...v }, 'Progress saved') },
      { label: 'Remind', show: r => directiveOpen(r) && !worksOnDirective(r, office.me) && (closesDirective(r, office.me) || office.office), run: r => office.act('directive.remind', { id: r.id }, 'Reminder sent') },
      { label: 'New date', show: r => directiveOpen(r) && closesDirective(r, office.me), ask: { title: 'New date', submit: 'Save', fields: [{ name: 'due', label: 'Until', kind: 'date', required: true }], initial: r => ({ due: text(r.due) }) }, run: (r, v) => office.act('directive.extend', { id: r.id, ...v }, 'Date changed') },
      { label: 'Cancel directive', tone: 'danger', show: r => directiveOpen(r) && closesDirective(r, office.me), ask: { title: 'Cancel the directive', submit: 'Cancel directive', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true }] }, run: (r, v) => office.act('directive.cancel', { id: r.id, ...v }, 'Directive cancelled') },
    ],
    createLabel: 'New directive', createPreset: { priority: 'Medium', due: shift(office.today, 7) }, ...(isManager(office.me) || office.office ? { onCreate: () => {}, form: { title: 'New directive', sections: directiveSections(office), submit: 'Give the directive', flowNote: 'The person is told at once, and reminded before the date', onSubmit: (v: Record<string, string>) => addDirective(office, v) } } : {}),
  });
  const cards = (list: OfficeRow[], label: string) => list.filter(r => face(r) === label).map(r => ({ key: r.id, code: shortCode(r.code), title: text(r.title), text: `${office.nameOf(r.owner)} · ${from(r)}`, mark: initials(office.nameOf(r.owner)), share: directiveOpen(r) ? Number(r.progress) || 0 : undefined, pill: directiveOpen(r) ? dueText(r.due, office.today) : label === 'Closed' ? short(r.closedAt) : isMe(office.me, r.asker) ? 'Close it' : 'Finished', tone: directiveOpen(r) ? dueTone(r.due, office.today) : (label === 'Closed' ? 'ok' : 'at') as Tone, run: () => openIn('directives', r.id) }));
  const board = (list: OfficeRow[]) => <Board max={2} columns={[['New', 'Nothing new'], ['In progress', 'Nobody is working on one'], ['Late', 'Nothing is late'], ['Waiting for closing', 'Nothing to close'], ['Closed', 'Finished ones come here']].map(([label, empty]) => ({ label, tone: TONE[label], empty, cards: cards(list, label) }))} />;
  return { office, face, from, config, board };
}
const trendOf = (rows: OfficeRow[], today: string) => { const { done, onTime } = onTimeOf(rows); return { Open: { spark: sixMonths(rows.map(r => text(r.createdAt)), today) }, [`Finished · ${today.slice(0, 4)}`]: { spark: sixMonths(done.map(r => r.closedAt), today) }, ...(done.length ? { 'On time': { share: percent(onTime.length, done.length) ?? 0 } } : {}) }; };

export function FollowUp() {
  const { office, config, board, face } = useDirectives();
  const rows = office.records.directive;
  const close = rows.filter(r => face(r) === 'Waiting for closing' && closesDirective(r, office.me));
  const late = rows.filter(r => face(r) === 'Late').sort((a, b) => text(a.due).localeCompare(text(b.due)));
  const panels = (
    <div className="dk-g">
      <Card icon="kanban" span="s12" title="Follow-up board" sub="One list for letters, meetings and direct orders. Only the person who asked can close it">{board(rows)}</Card>
      <Card icon="alert" span="s6" title="Late now" sub="The person and who asked were told">{late.length ? <Lines items={late.slice(0, 4).map(r => ({ key: r.id, mark: initials(office.nameOf(r.owner)), title: text(r.title), text: `${office.nameOf(r.owner)} · ${deptName(office, r.owner)}`, pill: dueText(r.due, office.today), pillTone: 'cr', run: () => openIn('directives', r.id) }))} /> : <Nothing icon="check" title="Nothing is late" text="The ERP reminds each person before the date." />}</Card>
      <Card icon="check" span="s6" title="Finished, waiting for you" sub="Look at the result, then close it">{close.length ? <Lines items={close.slice(0, 4).map(r => ({ key: r.id, icon: 'flag', title: text(r.title), text: text(r.result) || office.nameOf(r.owner), run: () => openIn('directives', r.id), action: 'Close', primary: true, onAction: () => void office.act('directive.close', { id: r.id }) }))} /> : <Nothing icon="flag" title="Nothing to close" text="When a person finishes a directive that you gave, it comes here with the proof." />}</Card>
    </div>
  );
  return <ListTab view="directives" panels={panels} strip={<AutoStrip keys={['directive-remind']} />} trend={trendOf(rows, office.today)}><ProtoV2 label="Directives"><PageV2 config={config(rows)} rows={rows} loading={office.loading} error={office.error} /></ProtoV2></ListTab>;
}

/** The manager's own list, on the desk. */
export function MyDirectives() {
  const { office, config, board, face } = useDirectives();
  const rows = office.records.directive.filter(r => isMe(office.me, r.asker) || worksOnDirective(r, office.me));
  const asked = rows.filter(r => isMe(office.me, r.asker) && text(r.status) !== 'Cancelled'), done = asked.filter(r => face(r) === 'Closed');
  const mine = rows.filter(r => directiveOpen(r) && worksOnDirective(r, office.me));
  const people = Object.entries(asked.filter(directiveOpen).reduce<Record<string, OfficeRow[]>>((m, r) => { (m[text(r.owner)] ??= []).push(r); return m; }, {})).sort((a, b) => b[1].length - a[1].length);
  const panels = (
    <div className="dk-g">
      <Card icon="target" span="s4" title="What I asked for" sub="All the directives I gave">
        <div className="dk-r" style={{ flexWrap: 'nowrap', gap: 14 }}><Ring big share={percent(done.length, asked.length) ?? 0}>{asked.length ? `${percent(done.length, asked.length)}%` : '—'}</Ring><div><b>{done.length} of {asked.length} finished</b><br /><small>{asked.filter(r => face(r) === 'Late').length} late · {asked.filter(r => face(r) === 'Waiting for closing').length} to close</small></div></div>
        {people.length ? <Lines items={people.slice(0, 4).map(([who, list]) => ({ key: who, mark: initials(office.nameOf(who)), title: office.nameOf(who), text: count(list.length, 'open directive'), pill: list.some(r => face(r) === 'Late') ? 'Late' : 'On time', pillTone: list.some(r => face(r) === 'Late') ? 'cr' : 'ok' }))} /> : <Nothing icon="flag" title="You have not asked for anything yet" text="Give a directive with a person and a date. The ERP follows it for you." />}
        {people.length && people.length < 4 ? <><b style={{ fontSize: 14 }}>Due first</b><Lines items={asked.filter(directiveOpen).sort((a, b) => text(a.due).localeCompare(text(b.due))).slice(0, 5 - people.length).map(r => ({ key: r.id, icon: 'flag', title: text(r.title), text: `${office.nameOf(r.owner)} · ${Number(r.progress) || 0}%`, pill: dueText(r.due, office.today), pillTone: dueTone(r.due, office.today), run: () => openIn('my-directives', r.id) }))} /></> : null}
      </Card>
      <Card icon="kanban" span="s8" title="Where they are" sub="What I asked for, and what was asked from me">{board(rows)}</Card>
      {mine.length ? <Card icon="user" span="s12" title="Asked from me" sub="Report the progress, or say that it is finished"><Lines items={mine.slice(0, 6).map(r => ({ key: r.id, mark: initials(office.nameOf(r.asker)), title: text(r.title), text: `Asked by ${office.nameOf(r.asker)}`, pill: dueText(r.due, office.today), pillTone: dueTone(r.due, office.today), run: () => openIn('my-directives', r.id) }))} /></Card> : null}
    </div>
  );
  return <ListTab view="my-directives" panels={panels} trend={trendOf(rows, office.today)}><ProtoV2 label="My directives"><PageV2 config={{ ...config(rows), title: 'My directives', listTitle: 'My directives' }} rows={rows} loading={office.loading} error={office.error} /></ProtoV2></ListTab>;
}

/* ── By department ─────────────────────────────────────────────────────── */

export function ByDepartment() {
  const { office, face } = useDirectives(), { letters, meetings, actions } = useAdmin();
  const live = letters.filter(l => l.direction === 'Incoming' && !l.archivedAt && !['Sent', 'Completed', 'Archived', 'Closed'].includes(text(l.status)));
  const [pick, setPick] = useState('');
  const inDept = (name: string, who: unknown) => { const d = office.deptOf(who); return d === name || ORG_DEPARTMENTS.some(o => o.name === name && [o.name, o.module, ...(o.aliases ?? [])].map(x => text(x).toLowerCase()).includes(d.toLowerCase())); };
  const lines = ORG_DEPARTMENTS.map(d => {
    const own = office.records.directive.filter(r => inDept(d.name, r.owner)), acts = actions.filter(a => !['Completed', 'Cancelled'].includes(a.status) && inDept(d.name, a.assignee));
    const replies = live.filter(l => (text(l.respDept) ? [d.name, d.module, ...(d.aliases ?? [])].map(x => text(x).toLowerCase()).includes(text(l.respDept).toLowerCase()) : inDept(d.name, l.assignTo)));
    const { done, onTime } = onTimeOf(own);
    const lateD = own.filter(r => face(r) === 'Late').length, lateA = acts.filter(a => a.dueDate && a.dueDate.slice(0, 10) < office.today).length, lateR = replies.filter(l => l.dueDate && l.dueDate.slice(0, 10) < office.today).length;
    return { name: d.name, own, acts, replies, open: own.filter(directiveOpen).length, lateD, lateA, lateR, late: lateD + lateA + lateR, all: own.filter(directiveOpen).length + acts.length + replies.length, share: done.length ? percent(onTime.length, done.length) : null, done: done.length };
  });
  const busy = [...lines].sort((a, b) => b.late - a.late || b.all - a.all), one = lines.find(l => l.name === pick) ?? busy[0];
  const total = (key: 'open' | 'late' | 'all' | 'done') => lines.reduce((n, l) => n + l[key], 0);
  const cell = (l: (typeof lines)[number], n: number, late: number) => <button type="button" className={late ? late >= 3 ? 'c2' : 'c1' : n >= 5 ? 'l3' : n >= 2 ? 'l2' : n ? 'l1' : ''} aria-label={`${l.name}: ${n}, ${late} late`} onClick={() => setPick(l.name)}>{late ? `${n} · ${late} late` : n || '—'}</button>;
  const { done, onTime } = onTimeOf(office.records.directive);
  const waiting = [
    ...one.own.filter(directiveOpen).map(r => ({ key: r.id, icon: 'flag' as const, title: text(r.title), text: `Directive · ${office.nameOf(r.owner)}`, due: text(r.due), run: () => openIn('directives', r.id) })),
    ...one.replies.map(l => ({ key: l.id, icon: 'inbox' as const, title: l.subject, text: `Letter from ${l.senderName || '—'}`, due: text(l.dueDate).slice(0, 10), run: () => openIn('incoming', l.id) })),
    ...one.acts.map(a => ({ key: a.id, icon: 'checks' as const, title: a.description, text: `Action · ${meetings.find(m => m.id === a.meetingId)?.title || office.nameOf(a.assignee)}`, due: a.dueDate.slice(0, 10), run: () => openIn('actions', a.id) })),
  ].sort((a, b) => (a.due || '9').localeCompare(b.due || '9'));
  return (
    <OpenTab view="by-department" kpis={[
      { label: 'Departments', value: String(lines.length), note: `${lines.filter(l => l.all).length} have open work`, tone: 'in', icon: 'grid' }, { label: 'Open work', value: String(total('all')), note: 'Directives, letters and actions', tone: 'at', icon: 'list' }, { label: 'Late', value: String(total('late')), note: 'Past the date', tone: total('late') ? 'cr' : 'ok', icon: 'alert' },
      { label: 'Finished', value: String(total('done')), note: 'Directives', tone: 'ok', icon: 'check' }, { label: 'On time', value: done.length ? `${percent(onTime.length, done.length)}%` : '—', note: done.length ? 'Target 90%' : 'Nothing finished yet', tone: 'ok', icon: 'clock' }, { label: 'Needs help', value: busy[0]?.late ? busy[0].name : 'Nobody', note: busy[0]?.late ? `${busy[0].late} late` : 'No department is late', tone: busy[0]?.late ? 'cr' : 'ok', icon: 'users' },
    ]} trend={done.length ? { 'On time': { share: percent(onTime.length, done.length) ?? 0 } } : {}}>
      <div className="dk-g">
        <Card icon="grid" span="s8" title="Open work in every department" sub="The darker, the more work. Red means that something is late. Click to see it">
          <div className="dk-heat" style={{ '--n': 4 } as React.CSSProperties}><b />{['Directives', 'Letters to answer', 'Meeting actions', 'On time'].map(h => <span key={h} className="hh">{h}</span>)}
            {busy.map(l => <div key={l.name} style={{ display: 'contents' }}><b style={l.name === one.name ? { color: 'var(--ocean)' } : undefined}>{l.name}</b>{cell(l, l.open, l.lateD)}{cell(l, l.replies.length, l.lateR)}{cell(l, l.acts.length, l.lateA)}<button type="button" aria-label={`${l.name}: on time ${l.share ?? 'no record'}`} onClick={() => setPick(l.name)}>{l.share === null ? '—' : `${l.share}%`}</button></div>)}
          </div>
        </Card>
        <Card icon="list" span="s4" title={one.name} sub={`${count(waiting.length, 'open thing', 'open things')}, the closest date first`}>
          {waiting.length ? <Lines items={waiting.slice(0, 11).map(({ due, ...w }) => ({ ...w, pill: dueText(due, office.today), pillTone: dueTone(due, office.today) }))} /> : <Nothing icon="check" title="No open work" text="This department has nothing from Administration to do." />}
          {isManager(office.me) || office.office ? <div className="dk-r" style={{ marginTop: 'auto' }}><span className="sp" /><button type="button" className="btn btn-primary btn-xs" onClick={() => go('directives', { add: '1' })}><Icon name="flag" />New directive</button></div> : null}
        </Card>
      </div>
    </OpenTab>
  );
}

/* ── Decisions and circulars ───────────────────────────────────────────── */

const PAPER_TONE: Record<string, Tone> = { Draft: 'nu', Signature: 'at', 'In force': 'ok', 'Starts later': 'in', Ended: 'nu', Replaced: 'nu' };
const esc = (v: string) => v.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] as string);
const lines = (body: string) => body.split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
/** A decision or circular as it looks on the letterhead. */
export const paperLetter = (r: Partial<OfficeRow>): AdvancedLetter => {
  const ar = /[\u0600-\u06FF]/.test(text(r.title) + text(r.body));
  return { id: text(r.id) || 'paper', letterNo: text(r.code), date: text(r.from) || text(r.createdAt).slice(0, 10), subject: text(r.title), body: `<p align="center"><b>${esc(ar ? { Circular: 'تعميم', Decision: 'قرار إداري', 'Committee decision': 'قرار تشكيل لجنة' }[text(r.type)] ?? '' : text(r.type))}</b></p><p align="center"><b>${esc(text(r.title))}</b></p>${lines(text(r.body))}`, tags: ['lang:' + (ar ? 'Arabic' : 'English')], signatures: [], status: 'Draft', ...(text(r.signedByName) ? { signatoryName: text(r.signedByName) } : {}) } as unknown as AdvancedLetter;
};
export function usePapers() {
  const office = useOffice();
  const forWhom = (r: OfficeRow) => listOf(r.audience).map(a => office.people.find(p => p.username === a)?.name ?? a).join(', ');
  const readers = (r: OfficeRow) => office.people.filter(p => isFor(r.audience, p) && p.username !== text(r.signedBy));
  const readBy = (r: OfficeRow) => { const all = readers(r).map(p => p.username); return office.reads.filter(x => x.recordId === r.id && all.includes(x.username)); };
  return { office, face: (r: OfficeRow) => paperFace(r, office.today), forWhom, readers, readBy, iRead: (r: OfficeRow) => office.reads.some(x => x.recordId === r.id && x.username === office.me.username) };
}
export function PapersTab({ kind }: { kind: 'circulars' | 'decisions' }) {
  const { office, face, forWhom, readers, readBy, iRead } = usePapers(), { say, toast } = useSay();
  const circular = kind === 'circulars';
  const rows = useMemo(() => office.records.paper.filter(r => (text(r.type) === 'Circular') === circular), [office.records.paper, circular]);
  const [at, setAt] = useState('');
  const [ask, setAsk] = useState<Ask | null>(null);
  const live = rows.filter(r => ['In force', 'Starts later'].includes(face(r)));
  const one = rows.find(r => r.id === at) ?? rows.find(r => face(r) === 'Signature') ?? live[0] ?? rows[0];
  const audience = [EVERYBODY, MANAGERS, ...ORG_DEPARTMENTS.map(d => d.name), ...office.names];
  const committees = office.records.committee.filter(c => text(c.status) !== 'Ended');
  const sections: FormSection[] = [{ legend: circular ? 'Circular' : 'Decision', fields: [
    ...(circular ? [] : [{ name: 'type', label: 'Kind', kind: 'select' as const, options: ['Decision', 'Committee decision'], required: true }, ...(committees.length ? [{ name: 'committee', label: 'Committee', kind: 'select' as const, options: committees.map(c => text(c.name)) }] : [])]),
    { name: 'title', label: 'Subject', required: true, wide: true }, { name: 'audience', label: 'For', kind: 'select', multiple: true, options: audience, required: true, wide: true }, { name: 'from', label: 'From', kind: 'date', required: true }, { name: 'until', label: 'Until', kind: 'date' },
    { name: 'replaces', label: 'Replaces', kind: 'select', options: rows.filter(r => face(r) === 'In force').map(r => `${r.code} · ${text(r.title)}`), wide: true }, { name: 'body', label: 'Text', kind: 'textarea', required: true, wide: true }, { name: 'files', label: 'Files', kind: 'file', wide: true },
  ] }];
  const body = (v: Record<string, string>) => ({ ...v, type: circular ? 'Circular' : v.type, audience: listOf(v.audience).map(a => (office.names.includes(a) ? office.userOf(a) : a)), committeeId: committees.find(c => text(c.name) === v.committee)?.id, replaces: rows.find(r => v.replaces?.startsWith(r.code + ' ·'))?.id ?? '', files: pickedFiles(v.files) });
  const readShare = live.length ? percent(live.reduce((n, r) => n + readBy(r).length, 0), live.reduce((n, r) => n + readers(r).length, 0)) : null;
  const missing = live.reduce((n, r) => n + readers(r).length - readBy(r).length, 0);
  const month = office.today.slice(0, 7);
  const config: PageConfig<OfficeRow> = {
    title: circular ? 'Circulars' : 'Decisions', purpose: 'Administration · signed, sent, read', crumb: circular ? 'Circulars' : 'Decisions', home: HOME, icon: circular ? 'mega' : 'shield', idOf: r => r.id, detailRef: r => r.code, detailTitle: r => text(r.title), statusOf: face, statusTone: PAPER_TONE, emptyText: circular ? 'No circulars yet' : 'No decisions yet', listTitle: circular ? 'All circulars' : 'All decisions', dateOf: r => text(r.from),
    searchText: r => [r.code, r.title, r.type, forWhom(r), face(r), r.body].join(' '),
    columns: [{ key: 'code', label: 'Code', kind: 'ref' }, { key: 'title', label: 'Subject', clamp: true }, ...(circular ? [] : [{ key: 'type', label: 'Kind' }]), { key: 'audience', label: 'For', clamp: true, value: forWhom }, { key: 'signedBy', label: 'Signed by', kind: 'person' as const, value: r => text(r.signedByName) || '—' }, { key: 'from', label: 'From', kind: 'date' as const, value: r => text(r.from) }, { key: 'read', label: 'Read', value: r => (text(r.signedAt) ? `${readBy(r).length} of ${readers(r).length}` : '—') }, { key: 'status', label: 'Status', kind: 'status', value: face }],
    kpis: () => [
      { label: 'In force', value: String(live.length), note: 'Valid today or soon', tone: 'ok', icon: circular ? 'mega' : 'shield', tab: 'In force' }, { label: 'Waiting to sign', value: String(rows.filter(r => face(r) === 'Signature').length), note: 'General Manager', tone: 'at', icon: 'edit', tab: 'Signature' }, { label: 'Issued this month', value: String(rows.filter(r => text(r.signedAt).startsWith(month)).length), note: 'Sent to staff', tone: 'ok', icon: 'send' },
      { label: 'Read by staff', value: readShare === null ? '—' : `${readShare}%`, note: readShare === null ? 'Nothing in force yet' : 'Of the ones in force', tone: 'ok', icon: 'eye' }, { label: 'Not read', value: String(missing), note: 'People to remind', tone: missing ? 'at' : 'ok', icon: 'bell' }, { label: 'Ending soon', value: String(live.filter(r => { const n = text(r.until) ? daysTo(r.until, office.today) : null; return n !== null && n <= 30; }).length), note: 'In 30 days', tone: 'at', icon: 'clock' },
    ],
    tabs: [{ label: 'Draft', match: r => face(r) === 'Draft' }, { label: 'Signature', match: r => face(r) === 'Signature' }, { label: 'In force', match: r => ['In force', 'Starts later'].includes(face(r)) }, { label: 'To read', match: r => face(r) === 'In force' && isFor(r.audience, office.me) && !iRead(r) }, { label: 'Ended or replaced', match: r => ['Ended', 'Replaced'].includes(face(r)) }],
    filters: [{ key: 'for', label: 'For', value: r => listOf(r.audience).map(a => office.people.find(p => p.username === a)?.name ?? a) }], flow: ['Draft', 'Signature', 'In force'], flowStage: r => (face(r) === 'Starts later' ? 'In force' : face(r)),
    detailTop: r => <div className="dk-b">{codeTop(r.code, text(r.type), kind, r.id)}{text(r.returned) ? <div className="dk-tip cr"><b><Icon name="undo" size={16} />Returned for correction</b>{text(r.returned)}</div> : null}<Paper letter={paperLetter(r)} height={360} /></div>,
    more: r => [['For', forWhom(r)], ['Until', text(r.until) ? short(r.until) : 'No end'], ['Replaces', office.records.paper.find(p => p.id === r.replaces)?.code ?? '—'], ['Not read yet', text(r.signedAt) ? readers(r).filter(p => !readBy(r).some(x => x.username === p.username)).map(p => p.name).slice(0, 12).join(', ') || 'Everybody has read it' : '—']], history: historyOf, documents: r => documentsOf(office, r.id),
    actions: [
      { label: 'I have read it', tone: 'primary', show: r => face(r) === 'In force' && isFor(r.audience, office.me) && !iRead(r), run: r => office.act('paper.read', { id: r.id }, 'Thank you') }, { label: 'Send for signature', tone: 'primary', show: r => face(r) === 'Draft' && office.office, run: r => office.act('paper.send', { id: r.id }, 'Sent for signature') },
      { label: 'Sign', tone: 'primary', show: r => face(r) === 'Signature' && signsPapers(office.me), run: r => office.act('paper.sign', { id: r.id }, 'Signed and sent') }, { label: 'Return', show: r => face(r) === 'Signature' && signsPapers(office.me), ask: { title: 'Return it', submit: 'Return', fields: [{ name: 'reason', label: 'What must change', kind: 'textarea', required: true, wide: true }] }, run: (r, v) => office.act('paper.back', { id: r.id, ...v }, 'Returned') },
      { label: 'Remind the others', show: r => face(r) === 'In force' && office.office && readBy(r).length < readers(r).length, run: r => office.act('paper.remind', { id: r.id }, 'Reminder sent') }, { label: 'End it', tone: 'danger', show: r => face(r) === 'In force' && office.head, ask: { title: 'End it today', submit: 'End it', fields: [{ name: 'reason', label: 'Reason', required: true, wide: true }] }, run: (r, v) => office.act('paper.end', { id: r.id, ...v }, 'Ended') },
    ],
    createLabel: circular ? 'New circular' : 'New decision', createPreset: { type: 'Decision', from: office.today, ...(circular ? { audience: EVERYBODY } : {}) },
    ...(office.office ? { onCreate: () => {}, form: { title: circular ? 'New circular' : 'New decision', sections, submit: 'Save on the letterhead', flowNote: 'Then the General Manager signs it', onSubmit: async (v: Record<string, string>) => { const r = await office.act('paper.save', body(v), 'Saved. Send it for signature when it is ready'); if (r.id) setAt(r.id); return r; } }, canEdit: (r: OfficeRow) => face(r) === 'Draft', edit: { title: 'Change it', submit: 'Save', sections, values: (r: OfficeRow) => ({ type: text(r.type), title: text(r.title), body: text(r.body), audience: listOf(r.audience).map(a => (office.people.some(p => p.username === a) ? office.labelOf(a) : a)).join(', '), from: text(r.from), until: text(r.until), committee: text(committees.find(c => c.id === r.committeeId)?.name), replaces: '' }), onSave: (r: OfficeRow, v: Record<string, string>) => office.act('paper.save', { id: r.id, ...body(v) }) } } : {}),
  };
  const people = one ? readers(one) : [], read = one ? readBy(one) : [];
  const depts = Object.entries(people.reduce<Record<string, [number, number]>>((m, p) => { const k = p.dept || 'No department'; m[k] ??= [0, 0]; m[k][1]++; if (read.some(x => x.username === p.username)) m[k][0]++; return m; }, {})).sort((a, b) => a[1][0] / a[1][1] - b[1][0] / b[1][1]).slice(0, 7);
  const old = one && office.records.paper.find(p => p.id === one.replaces), newer = one && office.records.paper.find(p => p.id === one.replacedBy);
  const panels = one ? (
    <div className="dk-g">
      <Card icon={circular ? 'mega' : 'shield'} span="s8" title={text(one.title)} sub={`${one.code} · for ${forWhom(one)}`} side={<span className={`pill ${PAPER_TONE[face(one)] ?? 'nu'}`}>{face(one)}</span>}>
        <div className="dk-2" style={{ gridTemplateColumns: 'minmax(0,5fr) minmax(0,6fr)', height: '100%' }}>
          <div className="dk-pw m"><Paper letter={paperLetter(one)} height={420} /></div>
          <div className="dk-b sp">
            <div className="dk-t in" style={{ alignItems: 'flex-start' }}><div><small>What people see</small><b style={{ fontSize: 16 }}>{text(one.title)}</b><small style={{ whiteSpace: 'pre-line', marginTop: 6 }}>{text(one.body).slice(0, 420)}{text(one.body).length > 420 ? '…' : ''}</small></div></div>
            {old ? <div className="dk-t nu"><div><small>Replaces</small><b>{old.code} · {text(old.title)}</b></div><span className="pill nu">{face(old)}</span></div> : null}{newer ? <div className="dk-t at"><div><small>Replaced by</small><b>{newer.code} · {text(newer.title)}</b></div></div> : null}
            <div className="dk-3">{[['From', short(one.from)], ['Until', text(one.until) ? short(one.until) : 'No end'], ['Signed', text(one.signedAt) ? short(one.signedAt) : 'Not yet']].map(([k, x]) => <div key={k} className="dk-t nu"><div><small>{k}</small><b>{x}</b></div></div>)}</div>
            <div className="dk-r"><button type="button" className="btn btn-secondary" onClick={() => openIn(kind, one.id)}>Open</button><span className="sp" />
              {face(one) === 'Draft' && office.office ? <button type="button" className="btn btn-primary" onClick={() => void office.act('paper.send', { id: one.id }, 'Sent for signature').then(say)}><Icon name="send" />Send for signature</button> : null}
              {face(one) === 'Signature' && signsPapers(office.me) ? <button type="button" className="btn btn-primary" onClick={() => void office.act('paper.sign', { id: one.id }, 'Signed and sent').then(say)}><Icon name="edit" />Sign</button> : null}
              {face(one) === 'In force' && isFor(one.audience, office.me) && !iRead(one) ? <button type="button" className="btn btn-primary" onClick={() => void office.act('paper.read', { id: one.id }, 'Thank you').then(say)}>I have read it</button> : null}</div>
          </div>
        </div>
      </Card>
      <Card icon="eye" span="s4" title="Who has read it" sub={text(one.signedAt) ? `${read.length} of ${count(people.length, 'person', 'people')}` : `It goes to ${count(people.length, 'person', 'people')} after the signature`}>
        <div className="dk-r" style={{ flexWrap: 'nowrap', gap: 14 }}><Ring big share={percent(read.length, people.length) ?? 0}>{text(one.signedAt) && people.length ? `${percent(read.length, people.length)}%` : '—'}</Ring><div><b>{count(people.length - read.length, 'person', 'people')} left</b><br /><small>The ERP reminds them every 2 days</small></div></div>
        {depts.map(([k, [a, b]]) => <div key={k} className="dk-r"><small style={{ flex: 1 }}>{k}</small><b style={{ fontSize: 14 }}>{a} of {b}</b></div>)}
        {office.office && face(one) === 'In force' && read.length < people.length ? <div className="dk-r" style={{ marginTop: 'auto' }}><span className="sp" /><button type="button" className="btn btn-primary btn-xs" onClick={() => void office.act('paper.remind', { id: one.id }, 'Reminder sent').then(say)}><Icon name="bell" />Remind {people.length - read.length}</button></div> : null}
      </Card>
      {rows.length > 1 ? <Card icon="layers" span="s12" title="Look at another one" sub="The newest first"><div className="dk-r">{rows.slice(0, 10).map(r => <button key={r.id} type="button" aria-pressed={r.id === one.id} className={`dk-ch${r.id === one.id ? ' on' : ''}`} onClick={() => setAt(r.id)}>{shortCode(r.code)} · {text(r.title).slice(0, 44)}</button>)}</div></Card> : null}
      {ask ? <AskWindow ask={ask} close={() => setAsk(null)} /> : null}{toast}
    </div>
  ) : <div className="dk-g"><Card icon={circular ? 'mega' : 'shield'} span="s8" title={circular ? 'The first circular' : 'The first decision'} sub="On the Fujairah Adventures letterhead"><Nothing icon={circular ? 'mega' : 'shield'} title={circular ? 'No circular yet' : 'No decision yet'} text={circular ? 'Write it once. The General Manager signs it, everybody gets it, and you see who has read it.' : 'Write it once. The General Manager signs it, and the people it is for are told.'} /></Card><Card icon="route" span="s4" title="How it works" sub="Four steps, no paper"><Lines items={[['Write', 'It gets its own code'], ['Sign', 'By the General Manager'], ['Send', 'To staff, managers, departments or names'], ['Read', 'Each person confirms, the ERP reminds']].map(([title, t], i) => ({ key: title, mark: String(i + 1), title, text: t }))} /></Card></div>;
  return <ListTab view={kind} panels={panels} strip={circular ? <AutoStrip keys={['circular-remind']} /> : undefined} trend={{ 'Issued this month': { spark: sixMonths(rows.map(r => r.signedAt), office.today) }, ...(readShare === null ? {} : { 'Read by staff': { share: readShare } }) }}><ProtoV2 label={circular ? 'Circulars' : 'Decisions'}><PageV2 config={config} rows={rows} loading={office.loading} error={office.error} /></ProtoV2></ListTab>;
}
