'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { useERP } from '@/context/ERPContext';
import { canOpen } from '@/lib/can-open';
import type { CalendarRow } from '@/lib/workspace-calendar';
import { isClash, OWN_KINDS, TEAM_AWAY } from '@/lib/workspace-rules';
import { addDays, dayText, goto, MonthView, Panel, plural, Steps, todayIso, type Values } from '../projects/shared';
import { HOME, useWorkspace } from './useWorkspace';

/* My workspace · My Calendar (02-My-workspace--calendar.html). Read from the registers; only the person's own entries change here. */

const EMPTY = { today: todayIso(), week: { from: todayIso(), to: todayIso() }, linked: true, items: [] as CalendarRow[], freeHours: 0, workHours: 0 };
const TONE: Record<string, Tone> = { Clash: 'cr', Today: 'at', Upcoming: 'in', Past: 'nu' };
const TIMES = Array.from({ length: 34 }, (_, i) => `${String(6 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
const RECORDS = '/api/workspace/records';
const FIELDS: FormField[] = [
  { name: 'title', label: 'Title', required: true, wide: true }, { name: 'kind', label: 'Kind', kind: 'select', options: OWN_KINDS, required: true, wide: true },
  { name: 'from', label: 'First day', kind: 'date', required: true }, { name: 'to', label: 'Last day', kind: 'date' },
  { name: 'start', label: 'Start time', kind: 'select', options: TIMES }, { name: 'end', label: 'End time', kind: 'select', options: TIMES },
  { name: 'place', label: 'Where' }, { name: 'people', label: 'With' }, { name: 'notes', label: 'Notes', kind: 'textarea', wide: true },
];
const weekday = (date: string) => new Date(date).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
const hoursText = (row: CalendarRow) => row.start ? `${row.start}–${row.end}` : 'All day';

export default function CalendarV2() {
  const page = useWorkspace('calendar', EMPTY);
  const { currentUser } = useERP();
  const { data, send } = page;
  const { today, week, linked, items, freeHours, workHours } = data;

  const config = useMemo<PageConfig<CalendarRow>>(() => {
    const during = (from: string, to: string) => (row: CalendarRow) => row.from <= to && row.to >= from;
    const mine = items.filter(row => row.kind !== TEAM_AWAY);
    const on = mine.filter(during(today, today));
    const thisWeek = mine.filter(during(week.from, week.to));
    const away = items.filter(row => row.kind === TEAM_AWAY);
    const awayNow = new Set(away.filter(during(week.from, week.to)).map(row => row.title));
    const clashes = mine.filter(row => row.status === 'Clash');
    const training = mine.filter(row => row.kind === 'Training' && row.to >= today);
    const when = (row: CalendarRow) => row.from === row.to ? `${row.from === today ? 'Today' : dayText(row.from)} · ${hoursText(row)}` : `${dayText(row.from)} → ${dayText(row.to)}${row.start ? ` · ${hoursText(row)}` : ''}`;
    const reach = (row: CalendarRow) => !!row.url && canOpen(currentUser, row.url);
    const save = (body: Values & { action: string }, message: string) => send(RECORDS, 'POST', body, message);
    const next = Array.from({ length: 7 }, (_, i) => addDays(today, i)).flatMap(date => items.filter(during(date, date)).map(row => ({ date, row })));
    return {
      title: 'My Calendar', purpose: 'My workspace · meetings, training, site visits, leave and team absences in one calendar, with clashes shown', crumb: 'My Calendar', home: HOME, icon: 'cal', titleFirst: true, onRefresh: page.reload,
      idOf: row => row.id, detailRef: row => row.kind, detailTitle: row => row.title, statusOf: row => row.status, statusTone: TONE, dateOf: row => row.from, searchText: row => [row.title, row.kind, row.place, row.people, row.notes].join(' '),
      listTitle: 'Calendar items', emptyText: 'Nothing in your calendar yet. Add your own entry to plan your week.',
      note: linked ? undefined : 'Your account is not linked to an employee record, so your leave and training are missing here. Ask HR to add your work email to your record.',
      columns: [
        { key: 'title', label: 'Item', clamp: true }, { key: 'kind', label: 'Kind' }, { key: 'when', label: 'When', value: when }, { key: 'place', label: 'Where', value: row => row.place || '—' },
        { key: 'people', label: 'With', clamp: true, value: row => row.people || '—' }, { key: 'status', label: 'Status', kind: 'status', value: row => row.status },
      ],
      kpis: () => [
        { label: 'Today', value: String(on.length), note: on.length ? [...on].sort((a, b) => a.start.localeCompare(b.start)).find(row => row.start)?.start || 'All day' : 'Nothing today', tone: 'ok', icon: 'cal', tab: 'Today' },
        { label: 'This week', value: String(thisWeek.length), note: 'Monday to Sunday', tone: 'ok', icon: 'grid' },
        { label: 'Clashes', value: String(clashes.length), note: clashes.length ? 'Two items at the same time' : 'None', tone: clashes.length ? 'cr' : 'ok', icon: 'alert', tab: 'Clash' },
        { label: 'Team away this week', value: String(awayNow.size), note: awayNow.size ? 'On approved leave' : 'Everybody is here', tone: awayNow.size ? 'at' : 'ok', icon: 'users' },
        { label: 'Training booked', value: String(training.length), note: training.length ? `Next: ${dayText(training[0].from < today ? today : training[0].from)}` : 'None', tone: 'ok', icon: 'star' },
        { label: 'Free hours this week', value: String(freeHours), note: workHours ? `of ${workHours} working hours left` : 'No working day left', tone: workHours && freeHours < workHours / 4 ? 'at' : 'ok', icon: 'clock' },
      ],
      panels: () => <Panel title="Next 7 days" sub="Your items, and colleagues who are away" icon="cal" empty={!next.length && 'Nothing in the next 7 days.'}>
        <Steps items={next.slice(0, 12).map(({ date, row }) => ({ key: date + row.id, date: date === today ? 'Today' : `${weekday(date)} ${dayText(date, false)}`, text: [row.start || 'All day', row.title, row.kind].join(' · '), tone: row.status === 'Clash' ? 'cr' : row.kind === TEAM_AWAY ? 'nu' : TONE[row.status] }))} />
      </Panel>, panelColumns: 1,
      tabs: ['Today', 'Upcoming', 'Clash'].map(label => ({ label, match: (row: CalendarRow) => row.kind !== TEAM_AWAY && (label === 'Today' ? row.from <= today && row.to >= today : label === 'Upcoming' ? row.from > today : row.status === label) })),
      filters: [{ key: 'kind', label: 'Kind', value: row => row.kind }],
      views: [{ label: 'Month', render: (list, open) => <MonthView items={list.flatMap(row => {
        const days = Math.min(120, Math.round((Date.parse(row.to) - Date.parse(row.from)) / 86400000));
        return Array.from({ length: days + 1 }, (_, i) => ({ id: `${row.id}:${i}`, date: addDays(row.from, i), title: `${row.start ? row.start + ' ' : ''}${row.title}${row.kind === TEAM_AWAY ? ' · away' : ''}`, tone: row.kind === TEAM_AWAY ? 'nu' as Tone : TONE[row.status], open: () => open(row) }));
      })} /> }],
      extraButtons: [{ label: 'Sync with Outlook', icon: 'refresh', disabledReason: 'Outlook is not connected to the ERP yet. IT must connect Microsoft 365 first.' }],
      createLabel: 'Add to calendar', onCreate: () => undefined, createPreset: { kind: OWN_KINDS[0], from: today, to: today },
      form: {
        title: 'Add to calendar', submit: 'Add', sections: [{ legend: 'Entry', fields: FIELDS }],
        onValue: (name, v): Values => name === 'from' && (!v.to || v.to < v.from) ? { to: v.from } : name === 'start' && v.start && (!v.end || v.end <= v.start) ? { end: TIMES[Math.min(TIMES.indexOf(v.start) + 2, TIMES.length - 1)] } : {},
        hint: v => {
          const hit = !v.from ? [] : mine.filter(row => isClash(row, { id: '', kind: v.kind, title: v.title, from: v.from, to: v.to || v.from, start: v.start || '', end: v.end || '' }));
          return hit.length ? <p className="rnote at" role="status"><span>This clashes with <b>{hit.slice(0, 3).map(row => row.title).join(', ')}</b>. You can still add it.</span></p> : <p className="rnote in"><span>{'Only you see your own entries. Leave the times empty for a whole day.'}</span></p>;
        },
        onSubmit: v => save({ ...v, action: 'entry-add' }, 'Added to your calendar'),
      },
      edit: { title: 'Edit entry', submit: 'Save changes', values: row => ({ title: row.title, kind: row.kind, from: row.from, to: row.to, start: row.start, end: row.end, place: row.place, people: row.people, notes: row.notes }), onSave: (row, v) => save({ ...v, id: row.id, action: 'entry-edit' }, 'Entry saved') },
      canEdit: row => row.own, onDelete: row => save({ id: row.id, action: 'entry-delete' }, 'Entry deleted'), canDelete: row => row.own,
      actions: [{ label: 'Open the record', tone: 'primary', show: reach, run: row => goto(row.url) }],
      more: row => ([
        ['Clashes with', row.clashes.join(', ')], ['Notes', row.notes], ['End time', row.assumed ? 'Not written in the meeting. One hour is assumed.' : ''], ['Days', row.from === row.to ? '' : plural(Math.round((Date.parse(row.to) - Date.parse(row.from)) / 86400000) + 1, 'day')],
      ] as [string, string][]).filter(entry => !!entry[1]),
    };
  }, [page.reload, send, currentUser, today, week, linked, items, freeHours, workHours]);

  return <ProtoV2 label="My Calendar"><PageV2 config={config} rows={items} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
