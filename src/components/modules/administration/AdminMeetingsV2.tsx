'use client';

import { Fragment, useMemo, type Dispatch, type SetStateAction } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import Icon from '@/components/proto-v2/icons';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { AdminActionItem, AdminMeeting } from '@/types';
import type { AdminOutgoingUser } from './AdminOutgoingPage';

/*
 * Administration · Meetings in the approved prototype layout
 * (design-mockups/prototype-v2/15-Administration--meetings-new.html).
 * Rows are the real server meetings; action items are the real server action
 * list. The ERP statuses are shown as the prototype's stages. New and Edit
 * open the existing meeting form; minutes stay in the existing minutes view.
 */

const MEETING_TONE: Record<string, Tone> = {
  Planned: 'nu', 'Agenda sent': 'in', 'Minutes to write': 'at', 'Minutes review': 'at', Closed: 'ok', Cancelled: 'cr',
};

const stageOf = (m: AdminMeeting): string => {
  switch (m.status) {
    case 'Scheduled': return 'Planned';
    case 'Confirmed':
    case 'In Progress': return 'Agenda sent';
    case 'Completed':
    case 'Minutes Pending': return 'Minutes to write';
    case 'Submitted': return 'Minutes review';
    case 'Closed': return 'Closed';
    case 'Cancelled': return 'Cancelled';
    default: return m.status;
  }
};

const stamp = () => new Date().toISOString().slice(0, 16).replace('T', ' ');

export default function AdminMeetingsV2({
  meetings, setMeetings, actionItems, setActionItems, currentUser, isManager, isAdmin, onNew, onEdit, onMinutes,
}: {
  meetings: AdminMeeting[];
  setMeetings: Dispatch<SetStateAction<AdminMeeting[]>>;
  actionItems: AdminActionItem[];
  setActionItems: Dispatch<SetStateAction<AdminActionItem[]>>;
  currentUser: AdminOutgoingUser | null;
  isManager: boolean;
  isAdmin: boolean;
  onNew: () => void;
  onEdit: (id: string) => void;
  onMinutes: (id: string) => void;
}) {
  const sorted = useMemo(
    () => [...meetings].sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    [meetings],
  );

  const actionsOf = (m: AdminMeeting) => actionItems.filter(a => a.meetingId === m.id && !['Completed', 'Cancelled'].includes(a.status));
  const lateActions = (m: AdminMeeting) => actionsOf(m).filter(a => a.dueDate && Date.parse(a.dueDate) < Date.now());

  const update = (m: AdminMeeting, patch: Partial<AdminMeeting>, action: string) => {
    setMeetings(prev => prev.map(x => (x.id === m.id
      ? {
        ...x,
        ...patch,
        history: [{ action, user: currentUser?.name || currentUser?.username || 'System', date: stamp() }, ...(x.history ?? [])],
      } as AdminMeeting
      : x)));
  };

  const config = useMemo<PageConfig<AdminMeeting>>(() => ({
    title: 'Meetings',
    purpose: 'Administration · plan meetings, share the agenda, record minutes and follow every action to the end',
    crumb: 'Meetings',
    home: { label: 'Administration', href: '/administration' },
    icon: 'users',
    idOf: m => m.id,
    detailTitle: m => m.title,
    statusOf: m => stageOf(m),
    statusTone: MEETING_TONE,
    searchText: m => [m.title, m.location, m.organizer, m.date, m.status, (m.participants ?? []).join(' ')].join(' '),
    emptyText: 'No meetings yet',
    columns: [
      { key: 'ref', label: 'Ref', kind: 'ref', value: m => m.refNo || m.id },
      { key: 'title', label: 'Meeting' },
      { key: 'when', label: 'When', value: m => `${m.date || '—'}${m.time ? ' · ' + m.time.slice(0, 5) : ''}` },
      { key: 'location', label: 'Room', value: m => m.location || '—' },
      { key: 'organizer', label: 'Organiser', kind: 'person', value: m => m.organizer || '—' },
      { key: 'people', label: 'People', kind: 'num', value: m => String((m.participants ?? []).length) },
      { key: 'actions', label: 'Open actions', value: m => {
        const open = actionsOf(m).length;
        const late = lateActions(m).length;
        return open ? `${open} open${late ? ` · ${late} late` : ''}` : '—';
      } },
      { key: 'status', label: 'Status', kind: 'status' },
    ],
    kpis: list => {
      const now = new Date();
      const weekStart = new Date(now);
      weekStart.setDate(now.getDate() - now.getDay());
      const thisWeek = list.filter(m => m.date && Date.parse(m.date) >= weekStart.getTime() && Date.parse(m.date) <= weekStart.getTime() + 7 * 86_400_000);
      const todayMeetings = list.filter(m => m.date === now.toISOString().slice(0, 10) && m.status !== 'Cancelled');
      const minutesToWrite = list.filter(m => ['Completed', 'Minutes Pending'].includes(m.status));
      const minutesReview = list.filter(m => m.status === 'Submitted');
      const open = actionItems.filter(a => !['Completed', 'Cancelled'].includes(a.status));
      const late = open.filter(a => a.dueDate && Date.parse(a.dueDate) < Date.now());
      /* Rooms are the places meetings have used; a room is busy today when a meeting today is in it. */
      const rooms = [...new Set(list.map(m => (m.location || '').trim()).filter(Boolean))];
      const busy = [...new Set(todayMeetings.map(m => (m.location || '').trim()).filter(Boolean))];
      /* Minutes count as on time when they were submitted within 2 days of the meeting. */
      const writtenAt = (m: AdminMeeting) => (m.history ?? []).find(h => /minute/i.test(h.action))?.date;
      const written = list.filter(m => ['Submitted', 'Closed'].includes(m.status) && m.date);
      const onTime = written.filter(m => { const at = writtenAt(m); return !!at && Date.parse(at) - Date.parse(m.date) <= 2 * 86_400_000; });
      return [
        { label: 'This week', value: String(thisWeek.length), note: `${todayMeetings.length} today`, tone: 'ok', icon: 'cal' },
        { label: 'Minutes to approve', value: String(minutesReview.length), note: 'Waiting review', tone: 'at', icon: 'checks' },
        { label: 'Open actions', value: String(open.length), note: 'From the minutes', tone: 'at', icon: 'list' },
        { label: 'Late actions', value: String(late.length), note: 'Past their date', tone: late.length ? 'cr' : 'ok', icon: 'alert' },
        { label: 'Rooms free today', value: rooms.length ? `${rooms.length - busy.length} of ${rooms.length}` : '—', note: rooms.length ? (busy.length ? `Busy: ${busy.slice(0, 2).join(', ')}` : 'Every room is free') : 'No rooms on record yet', tone: rooms.length && busy.length >= rooms.length ? 'at' : 'ok', icon: 'cal' },
        { label: 'Minutes on time', value: written.length ? `${Math.round((onTime.length / written.length) * 100)}%` : '—', note: written.length ? 'Written within 2 days' : `${minutesToWrite.length} still to write`, tone: written.length && onTime.length < written.length ? 'at' : 'ok', icon: 'clock' },
      ];
    },
    /* "Minutes to write" and "Cancelled" were missing, so 22 meetings were in no tab. */
    tabs: ['Planned', 'Agenda sent', 'Minutes to write', 'Minutes review', 'Closed', 'Cancelled'].map(label => ({
      label, match: (m: AdminMeeting) => stageOf(m) === label,
    })),
    chips: ['Room', 'Organiser'],
    extraButtons: [
      { label: 'Room bookings', icon: 'cal', run: () => { window.location.assign('/administration/calendar'); } },
    ],
    panels: () => {
      const open = actionItems.filter(a => !['Completed', 'Cancelled'].includes(a.status))
        .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999')).slice(0, 6);
      const when = (d?: string) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : 'No date');
      return (
        <article className="pn">
          <header className="ph">
            <span className="pic"><Icon name="checks" size={19} /></span>
            <div><h3>Open action items</h3><p>From meeting minutes · owner and date</p></div>
          </header>
          <dl className="dlg rdl">
            {open.length ? open.map(a => (
              <Fragment key={a.id}>
                <dt>{a.description}</dt>
                <dd>{a.assignee || '—'} · {when(a.dueDate)}{a.dueDate && Date.parse(a.dueDate) < Date.now() ? ' · late' : ''}</dd>
              </Fragment>
            )) : <><dt>No open action items</dt><dd>Actions from minutes appear here</dd></>}
          </dl>
        </article>
      );
    },
    flow: ['Planned', 'Agenda sent', 'Minutes to write', 'Minutes review', 'Closed'],
    actions: [
      {
        label: 'Send agenda', tone: 'primary',
        show: m => isAdmin && stageOf(m) === 'Planned',
        run: m => update(m, { status: 'Confirmed', reminderSent: true }, 'Agenda sent'),
      },
      {
        label: 'Write minutes', tone: 'primary',
        show: m => isAdmin && ['Confirmed', 'In Progress', 'Completed', 'Minutes Pending'].includes(m.status),
        run: m => {
          update(m, { status: 'Minutes Pending' }, 'Minutes pending');
          onMinutes(m.id);
        },
      },
      {
        label: 'Approve minutes', tone: 'primary',
        show: m => isManager && m.status === 'Submitted',
        run: m => update(m, { status: 'Closed' }, 'Minutes approved and meeting closed'),
      },
      {
        label: 'Cancel', tone: 'danger',
        show: m => isAdmin && !['Closed', 'Cancelled'].includes(m.status),
        run: m => update(m, { status: 'Cancelled' }, 'Meeting cancelled'),
      },
      { label: 'Edit meeting', run: m => onEdit(m.id) },
    ],
    history: m => (m.history ?? []).map(h => ({ title: `${h.action}${h.user ? ' · ' + h.user : ''}`, meta: h.date })),
    documents: m => (m.attachments ?? []).map(a => ({ name: a.name, meta: 'Attached to the meeting', href: a.url })),
    more: m => [
      ['Ref', m.refNo || m.id],
      ['Date', m.date || '—'],
      ['Time', m.time || '—'],
      ['Room', m.location || '—'],
      ['Organiser', m.organizer || '—'],
      ['People', String((m.participants ?? []).length)],
      ['Attended', `${(m.attendance ?? []).filter(a => a.status === 'Present').length} present`],
      ['Open actions', String(actionsOf(m).length)],
      ['Agenda', (m.agenda || '—').slice(0, 400)],
      ['Minutes', (m.minutes || '—').slice(0, 400)],
    ],
    comments: m => [],
    listTitle: 'Meetings',
    listSub: 'Click a row to open it',
    canDelete: m => (m.status !== 'Scheduled'
      ? 'Held meetings keep their minutes and actions on file'
      : (isAdmin || isManager || [currentUser?.name, currentUser?.username].includes(m.organizer)) ? true : 'Only the organiser can delete this meeting'),
    onDelete: m => setMeetings(prev => prev.filter(x => x.id !== m.id)),
    createLabel: 'New meeting',
    onCreate: () => {},
    form: {
      title: 'New meeting',
      sections: [{
        legend: 'Meeting',
        fields: [
          { name: 'title', label: 'Title', required: true, wide: true },
          { name: 'date', label: 'Date', kind: 'date', required: true },
          { name: 'time', label: 'Time', required: true },
          { name: 'room', label: 'Room', required: true },
          { name: 'attendees', label: 'Attendees', required: true, wide: true },
          { name: 'agenda', label: 'Agenda', kind: 'textarea', required: true, wide: true },
        ],
      }],
      submit: 'Create meeting',
      flowNote: 'Scheduled → Minutes → Actions. Online link, reminders and minutes: open the meeting and choose Edit.',
      onSubmit: v => {
        const m = {
          id: 'MTG-' + Math.random().toString(36).slice(2, 8).toUpperCase(), title: v.title?.trim() || 'Meeting', date: v.date, time: v.time?.trim() || '09:00',
          location: v.room?.trim() || '', organizer: currentUser?.name || currentUser?.username || '',
          participants: (v.attendees || '').split(/[,;\n]/).map(x => x.trim()).filter(Boolean),
          agenda: v.agenda || '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false,
        } as AdminMeeting;
        setMeetings(prev => [m, ...prev]);
      },
    },
  }), [actionItems, currentUser, isAdmin, isManager, onEdit, onMinutes, onNew, setActionItems, setMeetings]);

  return (
    <ProtoV2 label="Meetings">
      <PageV2 config={config} rows={sorted} />
    </ProtoV2>
  );
}
