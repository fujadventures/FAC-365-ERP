'use client';

import { useEffect, useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { pickedFiles } from '@/components/proto-v2/PageV2';
import Icon from '@/components/proto-v2/icons';
import { Bar, Board, Card, Lines, Nothing, Ring, Steps } from '@/components/proto-v2/desk';
import type { FormSection, PageConfig, Tone } from '@/components/proto-v2/types';
import { clashWith, daysTo, freeTimes, isMe, listOf, minutesOf, text, type OfficeRow } from '@/lib/office-rules';
import type { AdminActionItem, AdminMeeting } from '@/types';
import { AskWindow, AutoStrip, bookAsk, codeTop, go, ListTab, nowText, openIn, OpenTab, RoomDay, roomAsk, timeField, uid, useAdmin, useSay, type Ask } from './shared';
import { count, dueText, dueTone, historyOf, initials, monday, percent, shift, short, sixMonths, useOffice } from './useOffice';

/* Meetings, their record, the actions, the committees and the rooms. */

const TONE: Record<string, Tone> = { Planned: 'nu', 'Agenda sent': 'in', 'Minutes to write': 'at', 'Minutes review': 'at', Closed: 'ok', Cancelled: 'cr' };
const FACE: Record<string, string> = { Scheduled: 'Planned', Confirmed: 'Agenda sent', 'In Progress': 'Agenda sent', Completed: 'Minutes to write', 'Minutes Pending': 'Minutes to write', Submitted: 'Minutes review' };
export const meetingFace = (m: AdminMeeting) => FACE[m.status] ?? m.status;
const HOME = { label: 'Administration', href: '/administration' };
const openAction = (a: AdminActionItem) => !['Completed', 'Cancelled'].includes(a.status);
const decisionsOf = (m: AdminMeeting) => m.mom?.decisions ?? [];
const HELD = ['Completed', 'Minutes Pending', 'Submitted', 'Closed'];

export function useMeetingWork() {
  const { meetings, setMeetings, actions, setActions, isAdmin, isManager, currentUser, onMinutes } = useAdmin();
  const office = useOffice();
  const who = currentUser?.name || currentUser?.username || '';
  const update = (m: AdminMeeting, patch: Partial<AdminMeeting>, action: string) => setMeetings(prev => prev.map(x => (x.id === m.id ? { ...x, ...patch, history: [{ action, user: who, date: nowText() }, ...(x.history ?? [])] } : x)));
  const actionsOf = (m: AdminMeeting) => actions.filter(a => a.meetingId === m.id);
  const late = (a: AdminActionItem) => openAction(a) && !!a.dueDate && a.dueDate.slice(0, 10) < office.today;
  const writes = (m: AdminMeeting) => isAdmin || isMe(currentUser, m.organizer) || isMe(currentUser, m.chairperson);
  const writeMinutes = (m: AdminMeeting) => { if (['Scheduled', 'Confirmed', 'In Progress', 'Completed'].includes(m.status)) update(m, { status: 'Minutes Pending' }, 'Minutes started'); onMinutes(m.id); };
  const approve = (m: AdminMeeting) => update(m, { status: 'Closed', ...(m.mom ? { mom: { ...m.mom, status: 'Finalized', reviewedBy: who, reviewedAt: nowText() } } : {}) }, 'Minutes approved and meeting closed');
  const back = (m: AdminMeeting, reason: string) => update(m, { status: 'Minutes Pending', ...(m.mom ? { mom: { ...m.mom, status: 'Returned for Correction', reviewComment: reason, reviewedBy: who, reviewedAt: nowText() } } : {}) }, `Minutes returned: ${reason}`);
  /** A meeting that takes the room or stands twice in the diary is refused before it is saved. */
  const clash = (v: { room: string; date: string; time: string; end: string }, id?: string): string => {
    const from = minutesOf(v.time), to = minutesOf(v.end) ?? (from ?? 0) + 60;
    if (from === null) return 'Enter the start time.';
    if (to <= from) return 'The end is before the start.';
    if (v.date < office.today && !id) return 'This day is in the past.';
    const taken = v.room ? clashWith(office.slots, { id, room: v.room, date: v.date, from, to }) : null;
    return taken ? `${v.room} is taken at this time. Choose another time or room.` : '';
  };
  const setAction = (a: AdminActionItem, patch: Partial<AdminActionItem>) => setActions(prev => prev.map(x => (x.id === a.id ? { ...x, ...patch } : x)));
  return { meetings, setMeetings, actions, setActions, setAction, isAdmin, isManager, currentUser, who, update, actionsOf, late, writes, writeMinutes, approve, back, clash, office };
}

/** The form of a meeting: rooms, people and committees come from the registers. */
export function useMeetingForm() {
  const w = useMeetingWork(), { office } = w;
  const committees = office.records.committee.filter(c => text(c.status) !== 'Ended');
  const rooms = office.records.room.filter(r => r.open !== false).map(r => text(r.name));
  const sections: FormSection[] = [{ legend: 'Meeting', fields: [
    { name: 'title', label: 'Title', required: true, wide: true }, { name: 'date', label: 'Date', kind: 'date', required: true }, timeField('time', 'From'), timeField('end', 'To'),
    { name: 'room', label: 'Room', ...(rooms.length ? { kind: 'select' as const, options: [...rooms, 'Outside the centre', 'Online'] } : {}), required: true }, { name: 'link', label: 'Online link' },
    { name: 'committee', label: 'Committee', kind: 'select', options: [...new Set(committees.map(c => text(c.name)))] }, { name: 'chair', label: 'Chair', kind: 'select', options: office.names },
    { name: 'people', label: 'People', kind: 'select', multiple: true, options: office.names, wide: true, required: true }, { name: 'guests', label: 'Guests from outside', wide: true },
    { name: 'repeat', label: 'Repeat', kind: 'select', options: ['None', 'Weekly', 'Biweekly', 'Monthly'] }, { name: 'confidential', label: 'Confidential', kind: 'select', options: ['No', 'Yes'] },
    { name: 'agenda', label: 'Agenda, one point on each line', kind: 'textarea', required: true, wide: true }, { name: 'files', label: 'Papers', kind: 'file', wide: true },
  ] }];
  const make = (v: Record<string, string>): Partial<AdminMeeting> => {
    const c = committees.find(x => text(x.name) === v.committee);
    const points = (v.agenda || '').split('\n').map(x => x.replace(/^\s*(\d+[.)]|[-•])\s*/, '').trim()).filter(Boolean);
    return {
      title: v.title.trim(), date: v.date, time: v.time, endTime: v.end, location: v.room, onlineLink: v.link?.trim() || undefined, meetingType: v.room === 'Online' ? 'Online' : v.guests?.trim() ? 'External' : 'Internal',
      committeeId: c?.id, chairperson: v.chair ? office.handleOf(v.chair) : c ? office.nameOf(c.chair) : undefined, participants: listOf(v.people).map(office.handleOf), externalParticipants: (v.guests || '').split(/[,;\n]/).map(x => x.trim()).filter(Boolean),
      recurrence: (v.repeat || 'None') as AdminMeeting['recurrence'], confidential: v.confidential === 'Yes', agenda: v.agenda, agendaItems: points.map((topic, i) => ({ id: `AG-${i + 1}-${uid()}`, no: i + 1, topic, presentedBy: '', discussion: '' })),
    };
  };
  const add = (v: Record<string, string>) => {
    const bad = w.clash({ room: ['Online', 'Outside the centre'].includes(v.room) ? '' : v.room, date: v.date, time: v.time, end: v.end });
    if (bad) return { error: bad };
    const step = v.repeat === 'Weekly' ? 7 : v.repeat === 'Biweekly' ? 14 : 0;
    const days = step ? Array.from({ length: 4 }, (_, i) => shift(v.date, i * step)) : v.repeat === 'Monthly' ? Array.from({ length: 4 }, (_, i) => { const d = new Date(v.date + 'T00:00:00Z'); const m = d.getUTCMonth() + i; const last = new Date(Date.UTC(d.getUTCFullYear(), m + 1, 0)).getUTCDate(); return new Date(Date.UTC(d.getUTCFullYear(), m, Math.min(d.getUTCDate(), last))).toISOString().slice(0, 10); }) : [v.date];
    const free = days.filter((date, i) => i === 0 || !w.clash({ room: v.room, date, time: v.time, end: v.end }));
    const files = pickedFiles(v.files).map(f => ({ name: f.name, size: f.size, type: f.data.slice(5, f.data.indexOf(';')), url: f.data }));
    w.setMeetings(prev => [...free.map(date => ({ id: 'MTG-' + uid() + uid(), organizer: w.who, attachments: files, status: 'Scheduled', attendance: [], reminderSent: false, createdBy: w.who, createdAt: nowText(), history: [{ action: 'Planned', user: w.who, date: nowText() }], ...make(v), date }) as unknown as AdminMeeting), ...prev]);
    return { message: free.length > 1 ? `${free.length} meetings planned${free.length < days.length ? `, ${days.length - free.length} left out because the room is taken` : ''}` : 'Meeting planned' };
  };
  const valuesOf = (m: AdminMeeting) => ({ title: m.title, date: m.date, time: (m.time || '').slice(0, 5), end: (m.endTime || '').slice(0, 5), room: m.location, link: m.onlineLink || '', committee: text(committees.find(c => c.id === m.committeeId)?.name), chair: m.chairperson ? office.labelOf(m.chairperson) : '', people: (m.participants ?? []).map(office.labelOf).join(', '), guests: (m.externalParticipants ?? []).join(', '), repeat: m.recurrence || 'None', confidential: m.confidential ? 'Yes' : 'No', agenda: m.agenda });
  const change = (m: AdminMeeting, v: Record<string, string>) => {
    const moved = v.date !== m.date || v.time !== (m.time || '').slice(0, 5) || v.room !== m.location || v.end !== (m.endTime || '').slice(0, 5);
    const bad = moved ? w.clash({ room: ['Online', 'Outside the centre'].includes(v.room) ? '' : v.room, date: v.date, time: v.time, end: v.end }, m.id) : '';
    if (bad) return { error: bad };
    const next = make(v);
    w.update(m, { ...next, agendaItems: v.agenda === m.agenda && m.agendaItems?.length ? m.agendaItems : next.agendaItems, attachments: [...(m.attachments ?? []), ...pickedFiles(v.files).map(f => ({ name: f.name, size: f.size, type: f.data.slice(5, f.data.indexOf(';')), url: f.data }))] }, moved ? 'Moved' : 'Changed');
    return { message: 'Saved' };
  };
  return { sections, add, change, valuesOf, preset: { date: office.today, time: '09:00', end: '10:00', repeat: 'None', confidential: 'No' } };
}

/* ── Meetings ──────────────────────────────────────────────────────────── */

export function MeetingsTab() {
  const w = useMeetingWork(), form = useMeetingForm(), { office } = w, { say, toast } = useSay();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [minutes, setMinutes] = useState(60);
  const rows = useMemo(() => [...w.meetings].sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`)), [w.meetings]);
  const next = [...rows].reverse().find(m => m.date >= office.today && ['Scheduled', 'Confirmed', 'In Progress'].includes(m.status));
  const committee = (m: AdminMeeting) => text(office.records.committee.find(c => c.id === m.committeeId)?.name);
  const week = monday(office.today), weekEnd = shift(week, 6);
  const live = (m: AdminMeeting) => m.status !== 'Cancelled';
  const writtenAt = (m: AdminMeeting) => m.mom?.submittedAt || (m.history ?? []).find(h => /minute|submitted/i.test(h.action))?.date;
  const written = rows.filter(m => ['Submitted', 'Closed'].includes(m.status) && m.date && writtenAt(m));
  const onTime = written.filter(m => Date.parse(writtenAt(m)!.slice(0, 10)) - Date.parse(m.date) <= 2 * 864e5);
  const openRooms = office.records.room.filter(r => r.open !== false);
  const busy = openRooms.filter(r => office.slots.some(s => s.date === office.today && s.room.toLowerCase() === text(r.name).toLowerCase()));
  /* The first free time of each working day, in the first room that has it. */
  const best = Array.from({ length: 7 }, (_, i) => shift(office.today, i + 1)).filter(d => ![0, 6].includes(new Date(d + 'T00:00:00Z').getUTCDay())).flatMap(date => openRooms.map(r => ({ room: text(r.name), date, time: freeTimes(office.slots, text(r.name), date, minutes).find(t => t >= '09:00') ?? '' })).filter(b => b.time).sort((a, b) => a.time.localeCompare(b.time)).slice(0, 1)).slice(0, 4);
  const actionWords = (m: AdminMeeting) => { const all = w.actionsOf(m), open = all.filter(openAction).length; return all.length ? `${open} of ${all.length}` : '—'; };
  const config: PageConfig<AdminMeeting> = {
    title: 'Meetings', purpose: 'Administration · plan, record, follow', crumb: 'Meetings', home: HOME, icon: 'users', idOf: m => m.id, detailTitle: m => m.title, detailRef: m => m.refNo || m.id, dateOf: m => m.date,
    statusOf: meetingFace, statusTone: TONE, emptyText: 'No meetings yet', listTitle: 'Meetings', searchText: m => [m.refNo, m.title, m.location, m.organizer, m.date, meetingFace(m), committee(m), ...(m.participants ?? [])].join(' '),
    columns: [
      { key: 'ref', label: 'Code', kind: 'ref', value: m => m.refNo || m.id }, { key: 'title', label: 'Meeting', clamp: true }, { key: 'when', label: 'When', value: m => `${short(m.date)}${m.time ? ' · ' + m.time.slice(0, 5) : ''}` }, { key: 'location', label: 'Room', value: m => m.location || '—' },
      { key: 'organizer', label: 'Organiser', kind: 'person', value: m => m.organizer || '—' }, { key: 'people', label: 'People', kind: 'num', value: m => String((m.participants ?? []).length + (m.externalParticipants ?? []).length) }, { key: 'decisions', label: 'Decisions', kind: 'num', value: m => String(decisionsOf(m).length) }, { key: 'actions', label: 'Open actions', value: actionWords }, { key: 'status', label: 'Status', kind: 'status', value: meetingFace },
    ],
    kpis: list => { const open = w.actions.filter(openAction); return [
      { label: 'This week', value: String(list.filter(m => live(m) && m.date >= week && m.date <= weekEnd).length), note: `${list.filter(m => live(m) && m.date === office.today).length} today`, tone: 'ok', icon: 'cal' },
      { label: 'Minutes to approve', value: String(list.filter(m => m.status === 'Submitted').length), note: 'Waiting for a manager', tone: 'at', icon: 'checks', tab: 'Minutes review' },
      { label: 'Open actions', value: String(open.length), note: 'From the minutes', tone: 'at', icon: 'list' }, { label: 'Late actions', value: String(open.filter(w.late).length), note: 'Past their date', tone: open.some(w.late) ? 'cr' : 'ok', icon: 'alert' },
      { label: 'Rooms free today', value: openRooms.length ? `${openRooms.length - busy.length} of ${openRooms.length}` : '—', note: openRooms.length ? busy.length ? `Used: ${busy.slice(0, 2).map(r => text(r.name)).join(', ')}` : 'Every room is free' : 'No rooms on record yet', tone: 'ok', icon: 'grid' },
      { label: 'Minutes on time', value: written.length ? `${percent(onTime.length, written.length)}%` : '—', note: written.length ? 'Within 2 days' : `${list.filter(m => meetingFace(m) === 'Minutes to write').length} still to write`, tone: 'ok', icon: 'clock' },
    ]; },
    tabs: ['Planned', 'Agenda sent', 'Minutes to write', 'Minutes review', 'Closed', 'Cancelled'].map(label => ({ label, match: (m: AdminMeeting) => meetingFace(m) === label })),
    filters: [{ key: 'room', label: 'Room', value: m => m.location || '—' }, { key: 'org', label: 'Organiser', value: m => m.organizer || '—' }, { key: 'com', label: 'Committee', value: m => committee(m) || '—' }],
    views: [{ label: 'Board', render: (list, open) => <Board max={5} columns={['Planned', 'Agenda sent', 'Minutes to write', 'Minutes review', 'Closed'].map(label => ({ label, tone: TONE[label], empty: 'Nothing here', cards: list.filter(m => meetingFace(m) === label).map(m => ({ key: m.id, code: m.refNo || '—', title: m.title, text: `${short(m.date)} · ${(m.time || '').slice(0, 5)} · ${m.location || '—'}`, mark: initials(m.organizer), pill: count((m.participants ?? []).length, 'person', 'people'), tone: 'nu' as Tone, run: () => open(m) })) }))} /> }],
    detailTop: m => <div className="dk-b">{m.refNo ? codeTop(m.refNo, m.title, 'meetings', m.id) : null}<div className="dk-r"><button type="button" className="btn btn-secondary btn-xs" onClick={() => go('meeting-record', { meeting: m.id })}><Icon name="file" />Open the record</button>{m.onlineLink && /^https?:\/\//.test(m.onlineLink) ? <a className="btn btn-secondary btn-xs" href={m.onlineLink} target="_blank" rel="noreferrer">Join online</a> : null}</div></div>,
    flow: ['Planned', 'Agenda sent', 'Minutes to write', 'Minutes review', 'Closed'],
    actions: [
      { label: 'Send agenda', tone: 'primary', show: m => w.writes(m) && meetingFace(m) === 'Planned', run: m => { w.update(m, { status: 'Confirmed', reminderSent: true }, 'Agenda sent'); return { message: 'Agenda sent' }; } },
      { label: 'Write minutes', tone: 'primary', show: m => w.writes(m) && ['Confirmed', 'In Progress', 'Completed', 'Minutes Pending'].includes(m.status), run: m => w.writeMinutes(m) },
      { label: 'Approve minutes', tone: 'primary', show: m => w.isManager && m.status === 'Submitted', run: m => { w.approve(m); return { message: 'Minutes approved' }; } },
      { label: 'Return minutes', show: m => w.isManager && m.status === 'Submitted', ask: { title: 'Return the minutes', submit: 'Return', fields: [{ name: 'reason', label: 'What must change', kind: 'textarea', required: true, wide: true }] }, run: (m, v) => { w.back(m, v!.reason); return { message: 'Minutes returned' }; } },
      { label: 'Cancel meeting', tone: 'danger', show: m => w.writes(m) && !['Closed', 'Cancelled', 'Submitted'].includes(m.status), ask: { title: 'Cancel the meeting', submit: 'Cancel meeting', fields: [{ name: 'reason', label: 'Reason', required: true, wide: true }] }, run: (m, v) => { w.update(m, { status: 'Cancelled' }, `Cancelled: ${v!.reason}`); return { message: 'Meeting cancelled' }; } },
    ],
    history: m => (m.history ?? []).map(h => ({ title: `${h.action}${h.user ? ' · ' + h.user : ''}`, meta: h.date })), documents: m => (m.attachments ?? []).map(a => ({ name: a.name, meta: 'Meeting paper', href: a.url })),
    more: m => [['Ends', m.endTime || '—'], ['Committee', committee(m) || '—'], ['Chair', m.chairperson ? office.nameOf(m.chairperson) : '—'], ['People', (m.participants ?? []).map(office.nameOf).join(', ') || '—'], ['Guests', (m.externalParticipants ?? []).join(', ') || '—'], ['Agenda', (m.agenda || '—').slice(0, 600)], ['Minutes', (m.minutes || m.mom?.summary || '—').slice(0, 600)]],
    canDelete: m => (m.status !== 'Scheduled' ? 'Held meetings keep their minutes and actions on file' : w.writes(m) ? true : 'Only the organiser can delete this meeting'), onDelete: m => w.setMeetings(prev => prev.filter(x => x.id !== m.id)),
    canEdit: m => w.writes(m) && ['Scheduled', 'Confirmed', 'In Progress'].includes(m.status), edit: { title: 'Change the meeting', submit: 'Save', sections: form.sections, values: form.valuesOf, onSave: form.change },
    createLabel: 'New meeting', createPreset: form.preset, onCreate: () => {}, form: { title: 'New meeting', sections: form.sections, submit: 'Plan the meeting', flowNote: 'The ERP checks the room and tells everybody', onSubmit: form.add },
  };
  const ready = (m: AdminMeeting): [string, boolean][] => [['Agenda', !!m.agenda], ['Papers', !!m.attachments?.length], ['People told', m.status !== 'Scheduled'], ['Room', !!m.location]];
  const past = next ? w.actions.filter(a => openAction(a) && rows.some(m => m.id === a.meetingId && m.id !== next.id && (next.committeeId ? m.committeeId === next.committeeId : m.title === next.title))) : [];
  const panels = (
    <div className="dk-g">
      <Card icon="clock" span="s5" title="Next meeting" sub={next ? `${dueText(next.date, office.today)} at ${(next.time || '').slice(0, 5)}` : 'What to bring and what is still open'}>
        {next ? <>
          <div className="dk-t in" style={{ alignItems: 'flex-start' }}><div style={{ flex: 1 }}><b style={{ fontSize: 16 }}>{next.title}</b><small>{next.location || '—'} · {count((next.participants ?? []).length, 'person', 'people')} · {next.organizer}</small>
            <div className="dk-r" style={{ margin: '11px 0' }}>{ready(next).map(([k, ok]) => <span key={k} className={`pill ${ok ? 'ok' : 'at'}`}>{ok ? '' : 'No '}{ok ? k : k.toLowerCase()}</span>)}{past.length ? <span className="pill cr">{count(past.length, 'open action')} from before</span> : null}</div>
            <div className="dk-r"><button type="button" className="btn btn-secondary btn-xs" onClick={() => openIn('meetings', next.id)}>Open</button>{w.writes(next) ? next.status === 'Scheduled' ? <button type="button" className="btn btn-primary btn-xs" onClick={() => { w.update(next, { status: 'Confirmed', reminderSent: true }, 'Agenda sent'); say({ message: 'Agenda sent' }); }}><Icon name="send" />Send agenda</button> : <button type="button" className="btn btn-primary btn-xs" onClick={() => w.writeMinutes(next)}><Icon name="edit" />Write minutes</button> : null}</div></div></div>
        </> : <Nothing icon="cal" title="No meeting is planned" text="The next meeting is shown here with its agenda, papers and open actions." />}
        <div className="dk-r" style={{ marginTop: 'auto' }}><b style={{ fontSize: 14 }}>Best free time</b><span className="sp" /><div className="dk-seg" role="group" aria-label="How long">{[30, 60, 90].map(n => <button key={n} type="button" className={minutes === n ? 'on' : ''} aria-pressed={minutes === n} onClick={() => setMinutes(n)}>{n} min</button>)}</div></div>
        <div className="dk-r">{best.length ? best.map(b => <button key={b.room + b.date} type="button" className="dk-ch" title={b.room} onClick={() => setAsk(bookAsk(office, say, { room: b.room, date: b.date, time: b.time }))}>{short(b.date)}, {b.time}</button>) : <small>{openRooms.length ? 'No free time in the next five days' : 'Add the rooms first, then the ERP finds the free times'}</small>}</div>
      </Card>
      <Card icon="grid" span="s7" title="Rooms today" sub="Click a free hour to book it. The ERP stops double booking" spread>
        <RoomDay date={office.today} onBook={(room, time) => setAsk(bookAsk(office, say, { room, time }))} />
        <div className="dk-r"><span className="pill in">Meeting</span><span className="pill at">Visitor</span><span className="pill ok">Booking</span><span className="sp" />{office.office ? <button type="button" className="btn btn-secondary btn-xs" onClick={() => (openRooms.length ? go('rooms') : setAsk(roomAsk(office, say)))}>{openRooms.length ? 'All rooms' : 'Add a room'}</button> : null}</div>
      </Card>
      {ask ? <AskWindow ask={ask} close={() => setAsk(null)} /> : null}{toast}
    </div>
  );
  return <ListTab view="meetings" panels={panels} strip={<AutoStrip keys={['action-remind']} />} buttons={[{ label: 'Book a room', icon: 'grid', run: () => setAsk(bookAsk(office, say)) }]} trend={{ 'This week': { spark: sixMonths(rows.filter(live).map(m => m.date), office.today) }, ...(written.length ? { 'Minutes on time': { share: percent(onTime.length, written.length) ?? 0 } } : {}) }}><ProtoV2 label="Meetings"><PageV2 config={config} rows={rows} /></ProtoV2></ListTab>;
}

/* ── The record of one meeting ─────────────────────────────────────────── */

export function MeetingRecord() {
  const w = useMeetingWork(), { office } = w, { say, toast } = useSay();
  const [ask, setAsk] = useState<Ask | null>(null);
  const rows = useMemo(() => [...w.meetings].filter(m => m.status !== 'Cancelled').sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`)), [w.meetings]);
  const wanted = typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('meeting') || '';
  const m = rows.find(x => x.id === wanted) ?? rows.find(x => HELD.includes(x.status)) ?? rows[0];
  if (!m) return <OpenTab view="meeting-record"><div className="dk-g"><Card icon="file" title="No meeting on record yet" span="s12"><Nothing icon="cal" title="Plan the first meeting" text="Its agenda, attendance, minutes, decisions and actions are kept together here." action="New meeting" run={() => go('meetings', { add: '1' })} /></Card></div></OpenTab>;
  const face = meetingFace(m), all = w.actionsOf(m), open = all.filter(openAction), decided = decisionsOf(m), points = m.agendaItems?.length ? m.agendaItems.map((a, i) => ({ id: a.id || String(i), title: a.topic || `Point ${i + 1}`, text: (a.discussion || a.objective || '').replace(/<[^>]+>/g, ' ') })) : (m.agenda || '').split('\n').filter(x => x.trim()).map((title, i) => ({ id: String(i), title: title.trim(), text: '' }));
  const came = (m.attendance ?? []).filter(a => ['Present', 'Late'].includes(a.status)), next = [...rows].reverse().find(x => x.date > m.date && (m.committeeId ? x.committeeId === m.committeeId : x.title === m.title));
  const at = { Planned: 0, 'Agenda sent': 1, 'Minutes to write': 2, 'Minutes review': 3, Closed: 4 }[face] ?? 0;
  const loose = { decisions: decided.filter(d => !points.some(p => p.id === d.agendaId)), actions: all.filter(a => !points.some(p => p.id === a.agendaId)) };
  const toDirective = (a: { text: string; who?: string; due?: string }) => setAsk({ title: 'Follow it up as a directive', submit: 'Give the directive', fields: [{ name: 'title', label: 'What must be done', required: true, value: a.text }, { name: 'owner', label: 'Who does it', kind: 'select', required: true, options: office.names, value: a.who ? office.labelOf(a.who) : '' }, { name: 'due', label: 'Until', kind: 'date', required: true, value: a.due && a.due >= office.today ? a.due.slice(0, 10) : shift(office.today, 7) }, ...(w.isManager ? [] : [{ name: 'asker', label: 'Asked by', kind: 'select' as const, required: true, options: office.people.filter(p => ['Manager', 'Admin', 'Super Admin'].includes(p.role)).map(p => office.labelOf(p.username)) }])], run: async v => { const r = await office.act('directive.add', { ...v, owner: office.userOf(v.owner), ...(v.asker ? { asker: office.userOf(v.asker) } : {}), source: `meeting:${m.id}` }, 'Directive given'); if (!r.error) say(r); return r; } });
  const Point = ({ n, title, note, ds, as }: { n: string; title: string; note?: string; ds: typeof decided; as: AdminActionItem[] }) => (
    <article className="dk-pt"><i>{n}</i><div className="dk-b" style={{ gap: 9 }}><div><b>{title}</b>{note ? <p>{note}</p> : null}</div>
      {ds.length || as.length ? <div className="dk-2">{ds.map((d, i) => <div key={i} className="dk-t in"><div><small>Decision</small><b>{d.text}</b></div><button type="button" className="btn btn-secondary btn-xs" onClick={() => toDirective({ text: d.text })}>Follow up</button></div>)}{as.map(a => <div key={a.id} className={`dk-t ${w.late(a) ? 'cr' : openAction(a) ? 'at' : 'ok'}`}><div><small>{office.nameOf(a.assignee)} · {short(a.dueDate)}</small><b>{a.description}</b></div><span className={`pill ${w.late(a) ? 'cr' : openAction(a) ? dueTone(a.dueDate, office.today) : 'ok'}`}>{openAction(a) ? dueText(a.dueDate, office.today) : a.status}</span></div>)}</div> : null}</div></article>);
  return (
    <OpenTab view="meeting-record" buttons={[{ label: 'Print', icon: 'printer', run: () => window.print() }]} kpis={[
      { label: 'Came', value: m.attendance?.length ? `${came.length} of ${m.attendance.length}` : '—', note: m.attendance?.length ? `${m.attendance.length - came.length} did not come` : 'Written with the minutes', tone: 'ok', icon: 'users' }, { label: 'Agenda points', value: String(points.length), note: 'On the agenda', tone: 'ok', icon: 'list' }, { label: 'Decisions', value: String(decided.length), note: 'In the minutes', tone: 'in', icon: 'shield' },
      { label: 'Actions open', value: all.length ? `${open.length} of ${all.length}` : '0', note: open.some(w.late) ? `${open.filter(w.late).length} late` : 'None late', tone: open.some(w.late) ? 'cr' : 'ok', icon: 'alert' }, { label: 'Papers', value: String(m.attachments?.length ?? 0), note: 'Files of the meeting', tone: 'at', icon: 'clip' }, { label: 'Next meeting', value: next ? short(next.date) : '—', note: next ? (next.time || '').slice(0, 5) : 'Not planned yet', tone: 'ok', icon: 'cal' },
    ]} trend={{ ...(m.attendance?.length ? { Came: { share: percent(came.length, m.attendance.length) ?? 0 } } : {}), ...(all.length ? { 'Actions open': { share: percent(all.length - open.length, all.length) ?? 0 } } : {}) }}>
      <section className="pn dk-tools" style={{ padding: '13px 16px', gap: 9 }}>
        <div style={{ flex: '1 1 260px', minWidth: 0 }}><b style={{ fontSize: 17 }}>{m.title}</b><br /><small>{m.refNo || 'The code comes with the minutes'} · {short(m.date)}, {(m.time || '').slice(0, 5)}{m.endTime ? ` to ${m.endTime.slice(0, 5)}` : ''} · {m.location || '—'} · {m.organizer}</small></div>
        <select className="dk-in" style={{ width: 'min(100%,290px)' }} aria-label="Meeting" value={m.id} onChange={e => go('meeting-record', { meeting: e.target.value })}>{rows.slice(0, 120).map(x => <option key={x.id} value={x.id}>{x.date} · {x.title}</option>)}</select>
        <span className={`pill ${TONE[face] ?? 'nu'}`}>{face}</span>
        {w.isManager && m.status === 'Submitted' ? <><button type="button" className="btn btn-secondary" onClick={() => setAsk({ title: 'Return the minutes', submit: 'Return', fields: [{ name: 'reason', label: 'What must change', kind: 'textarea', required: true }], run: async v => { w.back(m, v.reason); say({ message: 'Minutes returned' }); return {}; } })}>Return</button><button type="button" className="btn btn-primary" onClick={() => { w.approve(m); say({ message: 'Minutes approved' }); }}><Icon name="check" />Approve minutes</button></> : w.writes(m) && !['Submitted', 'Closed'].includes(m.status) ? <button type="button" className="btn btn-primary" onClick={() => w.writeMinutes(m)}><Icon name="edit" />Write minutes</button> : null}
      </section>
      <section className="pn" style={{ padding: '17px 12px' }}><Steps items={['Planned', 'Agenda sent', 'Minutes to write', 'Minutes review', 'Closed'].map((label, i) => ({ label, text: i === 0 ? short(m.createdAt || m.date) : i === 4 && face === 'Closed' ? 'Approved' : i === at ? 'Now' : '', state: face === 'Closed' || i < at ? 'd' as const : i === at ? 'c' as const : '' as const }))} /></section>
      <div className="dk-g">
        <Card icon="file" span="s8" title="What was said and decided" sub="Agenda point by point, with its decisions and actions">
          {m.mom?.summary || m.minutes ? <div className="dk-tip in"><b><Icon name="info" size={16} />In short</b>{(m.mom?.summary || m.minutes || '').replace(/<[^>]+>/g, ' ')}</div> : null}
          {points.map((p, i) => <Point key={p.id} n={String(i + 1)} title={p.title} note={p.text} ds={decided.filter(d => d.agendaId === p.id)} as={all.filter(a => a.agendaId === p.id)} />)}
          {loose.decisions.length || loose.actions.length ? <Point n="+" title="For the whole meeting" ds={loose.decisions} as={loose.actions} /> : null}
          {!points.length && !decided.length && !all.length ? <Nothing icon="edit" title="Nothing is written yet" text="Write the minutes: the points, who came, what was decided and who does what." action={w.writes(m) ? 'Write minutes' : undefined} run={() => w.writeMinutes(m)} /> : null}
        </Card>
        <div className="dk-col s4">
          <Card icon="users" title="Attendance" span="">{m.attendance?.length || m.participants?.length ? <Lines items={(m.attendance?.length ? m.attendance : m.participants.map(name => ({ name, status: '' }))).slice(0, 9).map(a => ({ key: a.name, mark: initials(office.nameOf(a.name)), title: office.nameOf(a.name), text: isMe({ name: office.nameOf(a.name) }, office.nameOf(m.chairperson)) ? 'Chair' : office.deptOf(a.name) || 'Member', pill: a.status ? ({ Present: 'Came', Late: 'Came late', Absent: 'Did not come', Apologies: 'Apology' }[a.status] ?? a.status) : 'Invited', pillTone: ({ Present: 'ok', Late: 'at', Absent: 'cr', Apologies: 'at' }[a.status] ?? 'nu') as Tone }))} /> : <Nothing icon="users" title="Nobody is invited yet" text="Add the people in the meeting form." />}</Card>
          <Card icon="clip" title="Papers" span="">{m.attachments?.length ? <Lines items={m.attachments.map(a => ({ key: a.name, icon: 'file', title: a.name, text: a.size ? `${Math.round(a.size / 1024)} KB` : 'File', action: 'Open', onAction: () => { const link = document.createElement('a'); link.href = a.url ?? ''; link.download = a.name; link.click(); } }))} /> : <Nothing icon="clip" title="No papers" text="Files added to the meeting are kept with its record." />}</Card>
          <Card icon="history" title="Steps" span=""><ul className="dk-tl">{(m.history ?? []).slice(0, 8).map((h, i) => <li key={i}><b>{h.action}</b><small>{h.user} · {h.date}</small></li>)}{face === 'Closed' ? null : <li className="w"><b>{face}</b><small>{face === 'Minutes review' ? 'A manager approves the minutes' : m.organizer}</small></li>}</ul></Card>
        </div>
      </div>
      {ask ? <AskWindow ask={ask} close={() => setAsk(null)} /> : null}{toast}
    </OpenTab>
  );
}

/* ── Actions ───────────────────────────────────────────────────────────── */

const ACTION_TONE: Record<string, Tone> = { Open: 'in', Late: 'cr', Done: 'ok', Cancelled: 'nu' };
export function ActionsTab() {
  const w = useMeetingWork(), { office } = w;
  const face = (a: AdminActionItem) => (a.status === 'Completed' ? 'Done' : a.status === 'Cancelled' ? 'Cancelled' : w.late(a) ? 'Late' : 'Open');
  const rows = useMemo(() => [...w.actions].sort((a, b) => (a.dueDate || '9').localeCompare(b.dueDate || '9')), [w.actions]);
  const meeting = (a: AdminActionItem) => w.meetings.find(m => m.id === a.meetingId);
  const done = rows.filter(a => a.status === 'Completed'), onTime = done.filter(a => !a.dueDate || !a.completedAt || a.completedAt.slice(0, 10) <= a.dueDate.slice(0, 10));
  const mine = (a: AdminActionItem) => isMe(w.currentUser, a.assignee);
  const people = Object.entries(rows.filter(openAction).reduce<Record<string, number>>((m, a) => { const n = office.nameOf(a.assignee); m[n] = (m[n] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const may = (a: AdminActionItem) => w.isAdmin || mine(a) || (!!meeting(a) && w.writes(meeting(a)!));
  const sections: FormSection[] = [{ legend: 'Action', fields: [{ name: 'description', label: 'What must be done', required: true, wide: true }, { name: 'assignee', label: 'Who does it', kind: 'select', options: office.names, required: true }, { name: 'due', label: 'Until', kind: 'date', required: true }, { name: 'priority', label: 'Priority', kind: 'select', options: ['Low', 'Medium', 'High', 'Urgent'], required: true }, { name: 'meeting', label: 'Meeting', kind: 'select', required: true, options: w.meetings.filter(m => m.status !== 'Cancelled').sort((a, b) => b.date.localeCompare(a.date)).slice(0, 80).map(m => `${m.date} · ${m.title}`), wide: true }] }];
  const config: PageConfig<AdminActionItem> = {
    title: 'Actions', purpose: 'Administration · what the meetings gave to do', crumb: 'Actions', home: HOME, icon: 'checks', idOf: a => a.id, detailTitle: a => a.description, statusOf: face, statusTone: ACTION_TONE, emptyText: 'No actions yet', listTitle: 'Actions from meetings',
    searchText: a => [a.id, a.description, office.nameOf(a.assignee), meeting(a)?.title, face(a)].join(' '), dateOf: a => a.dueDate,
    columns: [{ key: 'id', label: 'Ref', kind: 'ref' }, { key: 'description', label: 'Action', clamp: true }, { key: 'meeting', label: 'Meeting', clamp: true, value: a => meeting(a)?.title || '—' }, { key: 'assignee', label: 'Who does it', kind: 'person', value: a => office.nameOf(a.assignee) }, { key: 'dueDate', label: 'Until', kind: 'date' }, { key: 'left', label: 'Time left', value: a => (openAction(a) ? dueText(a.dueDate, office.today) : '—') }, { key: 'priority', label: 'Priority' }, { key: 'status', label: 'Status', kind: 'status', value: face }],
    kpis: list => { const open = list.filter(openAction); return [
      { label: 'Open', value: String(open.length), note: `In ${count(new Set(open.map(a => a.meetingId)).size, 'meeting')}`, tone: 'at', icon: 'list', tab: 'Open' }, { label: 'Late', value: String(open.filter(w.late).length), note: 'Past their date', tone: open.some(w.late) ? 'cr' : 'ok', icon: 'alert', tab: 'Late' }, { label: 'Mine', value: String(open.filter(mine).length), note: 'Given to me', tone: 'in', icon: 'user', tab: 'Mine' },
      { label: 'Due this week', value: String(open.filter(a => a.dueDate >= office.today && a.dueDate <= shift(office.today, 7)).length), note: 'Next 7 days', tone: 'at', icon: 'clock' }, { label: 'Done', value: String(done.length), note: 'Since the start', tone: 'ok', icon: 'check', tab: 'Done' }, { label: 'On time', value: done.length ? `${percent(onTime.length, done.length)}%` : '—', note: done.length ? 'Of the finished ones' : 'Nothing finished yet', tone: 'ok', icon: 'chart' },
    ]; },
    tabs: [...['Open', 'Late', 'Done'].map(label => ({ label, match: (a: AdminActionItem) => (label === 'Open' ? openAction(a) : face(a) === label) })), { label: 'Mine', match: a => openAction(a) && mine(a) }], filters: [{ key: 'who', label: 'Who does it', value: a => office.nameOf(a.assignee) }, { key: 'pr', label: 'Priority', value: a => a.priority }],
    actions: [
      { label: 'Done', tone: 'primary', show: a => openAction(a) && may(a), ask: { title: 'Finish the action', submit: 'Done', fields: [{ name: 'note', label: 'What was done', kind: 'textarea', required: true, wide: true }] }, run: (a, v) => { w.setAction(a, { status: 'Completed', completedAt: nowText(), progress: 100, remarks: v!.note }); return { message: 'Action finished' }; } },
      { label: 'New date', show: a => openAction(a) && (w.isAdmin || w.isManager), ask: { title: 'New date', submit: 'Save', fields: [{ name: 'due', label: 'Until', kind: 'date', required: true }], initial: a => ({ due: a.dueDate }) }, run: (a, v) => { w.setAction(a, { dueDate: v!.due }); return { message: 'Date changed' }; } },
      { label: 'Follow up as a directive', show: a => openAction(a) && w.isManager, run: a => office.act('directive.add', { title: a.description, owner: office.people.find(p => isMe(p, a.assignee))?.username, due: a.dueDate >= office.today ? a.dueDate.slice(0, 10) : shift(office.today, 7), priority: a.priority, source: `meeting:${a.meetingId}` }, 'Directive given') },
      { label: 'Open the record', run: a => go('meeting-record', { meeting: a.meetingId }) },
      { label: 'Open again', show: a => a.status === 'Completed' && (w.isAdmin || w.isManager), run: a => { w.setAction(a, { status: 'In Progress', completedAt: undefined, progress: 80 }); return { message: 'Opened again' }; } },
    ],
    more: a => [['Meeting', meeting(a)?.title || '—'], ['Result', a.remarks || '—'], ['Finished', short(a.completedAt)]],
    createLabel: 'New action', createPreset: { priority: 'Medium', due: shift(office.today, 7) }, ...(w.isAdmin || w.isManager ? { onCreate: () => {}, form: { title: 'New action', sections, submit: 'Save action', onSubmit: (v: Record<string, string>) => { const m = w.meetings.find(x => `${x.date} · ${x.title}` === v.meeting); w.setActions(prev => [{ id: 'ACT-' + uid(), meetingId: m?.id ?? '', description: v.description.trim(), assignee: office.handleOf(v.assignee), dueDate: v.due, priority: v.priority as AdminActionItem['priority'], status: 'Pending', startDate: office.today, progress: 0 }, ...prev]); return { message: 'Action saved' }; } } } : {}),
  };
  const board = (['Late', 'Open', 'Done'] as const).map(label => ({ label, tone: ACTION_TONE[label], empty: { Late: 'Nothing is late', Open: 'Nothing is open', Done: 'Nothing finished yet' }[label], cards: rows.filter(a => face(a) === label).map(a => ({ key: a.id, code: meeting(a)?.refNo || short(meeting(a)?.date), title: a.description, text: meeting(a)?.title, mark: initials(office.nameOf(a.assignee)), pill: openAction(a) ? dueText(a.dueDate, office.today) : 'Done', tone: openAction(a) ? dueTone(a.dueDate, office.today) : 'ok' as Tone, run: () => openIn('actions', a.id) })) }));
  const panels = <div className="dk-g"><Card icon="kanban" span="s8" title="Actions board" sub="The ERP reminds each person the day before"><Board columns={board} max={2} /></Card><Card icon="bars" span="s4" title="Who has the most" sub="Open actions for each person">{people.length ? people.map(([k, n]) => <Bar key={k} label={k} value={String(n)} share={(n / people[0][1]) * 100} tone="in" />) : <Nothing icon="check" title="Everything is done" text="Actions written in the minutes come here by themselves." />}</Card></div>;
  return <ListTab view="actions" panels={panels} trend={{ Done: { spark: sixMonths(done.map(a => a.completedAt), office.today) }, ...(done.length ? { 'On time': { share: percent(onTime.length, done.length) ?? 0 } } : {}) }}><ProtoV2 label="Actions"><PageV2 config={config} rows={rows} /></ProtoV2></ListTab>;
}

/* ── Committees ────────────────────────────────────────────────────────── */

export function CommitteesTab() {
  const w = useMeetingWork(), { office } = w;
  const rows = office.records.committee;
  const face = (c: OfficeRow) => { const left = daysTo(c.until, office.today); return text(c.status) === 'Ended' || (left !== null && left < 0) ? 'Finished' : left !== null && left <= 30 ? 'Term ends soon' : 'Active'; };
  const tone: Record<string, Tone> = { Active: 'ok', 'Term ends soon': 'at', Finished: 'nu' };
  const met = (c: OfficeRow) => w.meetings.filter(m => m.committeeId === c.id && m.status !== 'Cancelled'), acts = (c: OfficeRow) => met(c).flatMap(w.actionsOf);
  const share = (list: AdminMeeting[], who?: string) => { const a = list.flatMap(m => m.attendance ?? []).filter(x => !who || isMe(office.people.find(p => p.username === who), x.name)); return a.length ? percent(a.filter(x => ['Present', 'Late'].includes(x.status)).length, a.length) : null; };
  const next = (c: OfficeRow) => met(c).filter(m => m.date >= office.today).sort((a, b) => a.date.localeCompare(b.date))[0];
  const live = rows.filter(c => face(c) !== 'Finished'), week = [monday(office.today), shift(monday(office.today), 6)];
  const [at, setAt] = useState('');
  const one = live.find(c => c.id === at) ?? live[0];
  const members = (c: OfficeRow) => [text(c.chair), ...listOf(c.members)];
  const latest = live.flatMap(c => met(c).flatMap(m => decisionsOf(m).map(d => ({ c, m, d })))).sort((a, b) => b.m.date.localeCompare(a.m.date)).slice(0, 5);
  const sections: FormSection[] = [{ legend: 'Committee', fields: [{ name: 'name', label: 'Name', required: true, wide: true }, { name: 'purpose', label: 'What it does', kind: 'textarea', wide: true }, { name: 'chair', label: 'Chair', kind: 'select', options: office.names, required: true }, { name: 'every', label: 'Meets', kind: 'select', options: ['Every week', 'Every two weeks', 'Every month', 'Every three months', 'When needed'] }, { name: 'members', label: 'Members', kind: 'select', multiple: true, options: office.names, required: true, wide: true }, { name: 'from', label: 'From', kind: 'date', required: true }, { name: 'until', label: 'Until', kind: 'date' }, { name: 'quorum', label: 'People needed to decide', kind: 'number' }] }];
  const body = (v: Record<string, string>) => ({ ...v, chair: office.userOf(v.chair), members: listOf(v.members).map(office.userOf) });
  const average = share(live.flatMap(met));
  const config: PageConfig<OfficeRow> = {
    title: 'Committees', purpose: 'Administration · who decides together', crumb: 'Committees', home: HOME, icon: 'users', idOf: c => c.id, detailRef: c => c.code, detailTitle: c => text(c.name), statusOf: face, statusTone: tone, emptyText: 'No committees yet', listTitle: 'All committees', searchText: c => [c.code, c.name, office.nameOf(c.chair), ...members(c).map(office.nameOf)].join(' '),
    columns: [{ key: 'code', label: 'Code', kind: 'ref' }, { key: 'name', label: 'Committee' }, { key: 'chair', label: 'Chair', kind: 'person', value: c => office.nameOf(c.chair) }, { key: 'members', label: 'Members', kind: 'num', value: c => String(members(c).length) }, { key: 'every', label: 'Meets', value: c => text(c.every) || '—' }, { key: 'until', label: 'Until', value: c => (text(c.until) ? short(c.until) : 'No end') }, { key: 'meetings', label: 'Meetings', kind: 'num', value: c => String(met(c).length) }, { key: 'actions', label: 'Open actions', kind: 'num', value: c => String(acts(c).filter(openAction).length) }, { key: 'status', label: 'Status', kind: 'status', value: face }],
    kpis: () => { const open = live.flatMap(acts).filter(openAction); return [
      { label: 'Active', value: String(live.length), note: 'Working now', tone: 'ok', icon: 'users', tab: 'Active' }, { label: 'Meet this week', value: String(live.flatMap(met).filter(m => m.date >= week[0] && m.date <= week[1]).length), note: 'Planned meetings', tone: 'ok', icon: 'cal' }, { label: 'Open actions', value: String(open.length), note: 'From their meetings', tone: 'at', icon: 'list' },
      { label: 'Late actions', value: String(open.filter(w.late).length), note: 'Past their date', tone: open.some(w.late) ? 'cr' : 'ok', icon: 'alert' }, { label: 'Attendance', value: average === null ? '—' : `${average}%`, note: average === null ? 'No minutes yet' : 'In all meetings', tone: 'ok', icon: 'chart' }, { label: 'Term ends soon', value: String(rows.filter(c => face(c) === 'Term ends soon').length), note: 'In 30 days', tone: 'at', icon: 'clock', tab: 'Term ends soon' },
    ]; },
    tabs: ['Active', 'Term ends soon', 'Finished'].map(label => ({ label, match: (c: OfficeRow) => face(c) === label })), filters: [{ key: 'chair', label: 'Chair', value: c => office.nameOf(c.chair) }],
    detailTop: c => codeTop(c.code, text(c.name), 'committees', c.id), more: c => [['What it does', text(c.purpose) || '—'], ['Members', members(c).map(office.nameOf).join(', ')], ['People needed to decide', Number(c.quorum) ? String(c.quorum) : '—'], ['Next meeting', short(next(c)?.date)]], history: historyOf,
    actions: [{ label: 'Plan a meeting', tone: 'primary', show: c => face(c) !== 'Finished' && w.isAdmin, run: () => go('meetings', { add: '1' }) }, { label: 'End the committee', tone: 'danger', show: c => face(c) !== 'Finished' && office.head, ask: { title: 'End the committee', submit: 'End it', fields: [{ name: 'reason', label: 'Reason', required: true, wide: true }] }, run: (c, v) => office.act('committee.end', { id: c.id, reason: v!.reason }, 'Committee ended') }],
    createLabel: 'New committee', createPreset: { from: office.today, every: 'Every month' }, ...(office.office ? { onCreate: () => {}, form: { title: 'New committee', sections, submit: 'Save committee', flowNote: 'Every member is told', onSubmit: (v: Record<string, string>) => office.act('committee.save', body(v), 'Committee saved') }, canEdit: (c: OfficeRow) => face(c) !== 'Finished', edit: { title: 'Change the committee', submit: 'Save', values: (c: OfficeRow) => ({ name: text(c.name), purpose: text(c.purpose), chair: office.labelOf(c.chair), every: text(c.every), members: listOf(c.members).map(office.labelOf).join(', '), from: text(c.from), until: text(c.until), quorum: text(c.quorum) }), onSave: (c: OfficeRow, v: Record<string, string>) => office.act('committee.save', { id: c.id, ...body(v) }) } } : {}),
  };
  const panels = live.length ? (
    <div className="dk-g">
      {live.slice(0, 3).map(c => { const open = acts(c).filter(openAction), late = open.filter(w.late).length, n = next(c), a = share(met(c)); return (
        <Card key={c.id} icon="users" span={live.length === 1 ? 's12' : live.length === 2 ? 's6' : 's4'} title={text(c.name)} sub={text(c.every) || 'When needed'}>
          <div className="dk-r" style={{ flexWrap: 'nowrap', gap: 14 }}><Ring share={a ?? 0} big>{a === null ? '—' : `${a}%`}</Ring><div><b>{office.nameOf(c.chair)}</b><br /><small>Chair · {members(c).length} members</small><br /><small>Next: {n ? `${short(n.date)}, ${(n.time || '').slice(0, 5)}` : 'not planned'}</small></div></div>
          <div className="dk-r"><small>{count(open.length, 'open action')}</small>{late ? <span className="pill cr">{late} late</span> : null}<span className="sp" /><button type="button" className="btn btn-secondary btn-xs" onClick={() => setAt(c.id)}>Members</button>{w.isAdmin ? <button type="button" className="btn btn-primary btn-xs" onClick={() => go('meetings', { add: '1' })}>Plan</button> : null}</div>
        </Card>); })}
      <Card icon="users" span="s5" title={`Members of ${text(one.name)}`} sub="How often each one came"><Lines items={members(one).map((m, i) => { const a = share(met(one), m); return { key: m, mark: initials(office.nameOf(m)), title: office.nameOf(m), text: i ? office.deptOf(m) || 'Member' : 'Chair', pill: a === null ? 'No record' : `${a}%`, pillTone: (a === null ? 'nu' : a < 70 ? 'cr' : 'ok') as Tone }; })} /></Card>
      <Card icon="shield" span="s7" title="Last decisions" sub="From the minutes of the committees">{latest.length ? <Lines items={latest.map(({ c, m, d }, i) => ({ key: String(i), icon: 'shield', title: d.text, text: `${text(c.name)} · ${short(m.date)}`, run: () => go('meeting-record', { meeting: m.id }) }))} /> : <Nothing icon="shield" title="No decision yet" text="Decisions in the minutes of a committee are listed here." />}</Card>
    </div>
  ) : <div className="dk-g"><Card icon="users" span="s12" title="Committees" sub="People who decide together"><Nothing icon="users" title="No committee yet" text="Add the committees of the centre with their chair and members. Their meetings, attendance, decisions and actions are then counted by themselves." /></Card></div>;
  return <ListTab view="committees" panels={panels} trend={average === null ? {} : { Attendance: { share: average } }}><ProtoV2 label="Committees"><PageV2 config={config} rows={rows} loading={office.loading} error={office.error} /></ProtoV2></ListTab>;
}

/* ── Rooms (the same page under Meetings and under Calendar) ───────────── */

export function RoomsTab({ view }: { view: 'rooms' | 'room-plan' }) {
  const office = useOffice(), { say, toast } = useSay();
  const [date, setDate] = useState('');
  const [ask, setAsk] = useState<Ask | null>(null);
  const day = date || office.today;
  const rooms = office.records.room, open = rooms.filter(r => r.open !== false);
  const rows = office.records.booking;
  const week = Array.from({ length: 7 }, (_, i) => shift(monday(day), i));
  const hours = (r: OfficeRow, d: string) => office.slots.filter(s => s.date === d && s.room.toLowerCase() === text(r.name).toLowerCase()).reduce((n, s) => n + (s.to - s.from) / 60, 0);
  const used = open.reduce((n, r) => n + week.slice(0, 5).reduce((m, d) => m + hours(r, d), 0), 0), share = open.length ? Math.min(100, Math.round((used / (open.length * 35)) * 100)) : 0;
  const face = (b: OfficeRow) => (text(b.status) === 'Cancelled' ? 'Cancelled' : text(b.date) < office.today ? 'Finished' : 'Booked');
  const tone: Record<string, Tone> = { Booked: 'in', Finished: 'nu', Cancelled: 'cr' };
  const most = [...open].map(r => ({ r, n: week.reduce((m, d) => m + hours(r, d), 0) })).sort((a, b) => b.n - a.n)[0];
  const config: PageConfig<OfficeRow> = {
    title: 'Room bookings', purpose: 'Administration · rooms without double booking', crumb: 'Rooms', home: HOME, icon: 'grid', idOf: b => b.id, detailRef: b => b.code, detailTitle: b => text(b.title), statusOf: face, statusTone: tone, emptyText: 'No room bookings yet', listTitle: 'Room bookings', listSub: 'Meetings and visitors hold their room by themselves', searchText: b => [b.code, b.title, b.room, office.nameOf(b.createdBy)].join(' '), dateOf: b => text(b.date),
    columns: [{ key: 'code', label: 'Code', kind: 'ref' }, { key: 'title', label: 'What for' }, { key: 'room', label: 'Room' }, { key: 'date', label: 'Date', kind: 'date' }, { key: 'time', label: 'Time', value: b => `${text(b.start)} to ${text(b.end)}` }, { key: 'by', label: 'Booked by', kind: 'person', value: b => office.nameOf(b.createdBy) }, { key: 'status', label: 'Status', kind: 'status', value: face }],
    kpis: () => { const today = office.slots.filter(s => s.date === office.today); return [
      { label: 'Rooms', value: String(open.length), note: rooms.length - open.length ? `${rooms.length - open.length} closed` : 'All open', tone: 'ok', icon: 'grid' }, { label: 'Free today', value: open.length ? String(open.filter(r => !hours(r, office.today)).length) : '—', note: 'The whole day', tone: 'ok', icon: 'check' }, { label: 'Used today', value: String(today.length), note: 'Meetings, visits, bookings', tone: 'in', icon: 'cal' },
      { label: 'Used this week', value: open.length ? `${share}%` : '—', note: 'Of the working hours', tone: 'ok', icon: 'chart' }, { label: 'Most used', value: most?.n ? text(most.r.name) : '—', note: most?.n ? `${Math.round(most.n)} hours this week` : 'Nothing booked', tone: 'at', icon: 'star' }, { label: 'Bookings to come', value: String(rows.filter(b => face(b) === 'Booked').length), note: 'From today', tone: 'in', icon: 'clock', tab: 'Booked' },
    ]; },
    tabs: ['Booked', 'Finished', 'Cancelled'].map(label => ({ label, match: (b: OfficeRow) => face(b) === label })), filters: [{ key: 'room', label: 'Room', value: b => text(b.room) }], history: historyOf,
    actions: [{ label: 'Cancel booking', tone: 'danger', show: b => face(b) === 'Booked' && (office.office || isMe(office.me, b.createdBy)), run: b => office.act('booking.cancel', { id: b.id }, 'Booking cancelled') }],
  };
  const panels = (
    <div className="dk-g">
      <Card icon="cal" span="s8" title={day === office.today ? 'Rooms today' : `Rooms on ${short(day)}`} sub="Click a free hour to book it" side={<div className="dk-r"><button type="button" className="btn btn-secondary btn-xs" aria-label="Day before" onClick={() => setDate(shift(day, -1))}><Icon name="left" size={15} /></button><input type="date" className="dk-in" style={{ width: 160 }} aria-label="Day" value={day} onChange={e => e.target.value && setDate(e.target.value)} /><button type="button" className="btn btn-secondary btn-xs" aria-label="Day after" onClick={() => setDate(shift(day, 1))}><Icon name="right" size={15} /></button></div>} spread>
        <RoomDay date={day} onBook={(room, time) => setAsk(bookAsk(office, say, { room, time, date: day }))} />
        <div className="dk-r"><span className="pill in">Meeting</span><span className="pill at">Visitor</span><span className="pill ok">Booking</span></div>
      </Card>
      <Card icon="grid" span="s4" title="The rooms" sub="Seats and what is in them" side={office.office ? <button type="button" className="btn btn-secondary btn-xs" onClick={() => setAsk(roomAsk(office, say))}>Add</button> : undefined}>
        {rooms.length ? <Lines items={rooms.map(r => ({ key: r.id, icon: 'grid', tone: r.open === false ? 'cr' as Tone : 'ok' as Tone, title: text(r.name), text: [Number(r.seats) ? `${r.seats} seats` : '', listOf(r.has).join(', ')].filter(Boolean).join(' · ') || 'Room', ...(office.office ? { run: () => setAsk(roomAsk(office, say, r)), action: r.open === false ? 'Open' : 'Close', onAction: () => void office.act('room.switch', { id: r.id }, r.open === false ? 'Room is open' : 'Room is closed').then(say) } : { pill: r.open === false ? 'Closed' : 'Open', pillTone: (r.open === false ? 'cr' : 'ok') as Tone }) }))} /> : <Nothing icon="grid" title="No rooms yet" text="Add each room once, with its seats." action={office.office ? 'Add a room' : undefined} run={() => setAsk(roomAsk(office, say))} />}
      </Card>
      {open.length ? <Card icon="bars" span="s12" title="How full the week is" sub="Hours in use for each room and day"><div className="dk-heat" style={{ '--n': 7 } as React.CSSProperties}><b />{week.map(d => <span key={d} className="hh">{new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'UTC' })}</span>)}{open.flatMap(r => [<b key={r.id}>{text(r.name)}</b>, ...week.map(d => { const n = hours(r, d); return <button key={r.id + d} type="button" className={n >= 5 ? 'l3' : n >= 2 ? 'l2' : n > 0 ? 'l1' : ''} aria-label={`${text(r.name)}, ${short(d)}: ${Math.round(n * 10) / 10} hours`} onClick={() => setDate(d)}>{n ? `${Math.round(n * 10) / 10} h` : '—'}</button>; })])}</div></Card> : null}
      {ask ? <AskWindow ask={ask} close={() => setAsk(null)} /> : null}{toast}
    </div>
  );
  useEffect(() => { if (new URLSearchParams(window.location.search).get('book') === '1') setAsk(bookAsk(office, say)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  return <ListTab view={view} panels={panels} buttons={[{ label: 'Book a room', icon: 'plus', primary: true, run: () => setAsk(bookAsk(office, say, { date: day })) }]} trend={open.length ? { 'Used this week': { share } } : {}}><ProtoV2 label="Rooms"><PageV2 config={config} rows={rows} loading={office.loading} error={office.error} /></ProtoV2></ListTab>;
}
