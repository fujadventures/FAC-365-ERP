'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { approvalSeat, capacityOf, CHAIN, EVENT_KINDS, eventStage, isRunning, lastDay, liveBlockers, num, permitStage, placesTaken, usedShare, type Rec } from '@/lib/events-rules';
import { eventReadiness, type PartId } from '@/lib/event-readiness';
import { useRouteSegment } from '@/lib/use-module-view';
import { REASON, text } from '../marketing/useMarketing';
import { addDays, Bars, BoardView, dayText, daysBetween, goto, iso, money, MonthView, Panel, plural, short, Steps, sum, type CardFace, type Saved, type Values } from '../projects/shared';
import ReadyBox from './ReadyBox';
import { eventDates, HOME, stars, useEvents } from './useEvents';

/* Events · All Events (10-Events--all-events.html), over /api/events/events and the approval routes. */

const STAGES = ['Proposal', 'In approval', 'Approved', 'Live', 'Completed', 'Cancelled'];
const TONE: Record<string, Tone> = { Proposal: 'nu', 'In approval': 'at', Approved: 'in', Live: 'ok', Completed: 'ok', Cancelled: 'cr' };
const LATER = 'To be decided';
const BLANK = 'Blank';
/** Where each part of "Ready for the day" is finished. */
const PART_PAGE: Record<PartId, (id: string) => string> = {
  approval: () => '/events/approvals', budget: () => '/events/budget', venue: () => '/events/venues', permits: () => '/events/safety', safety: id => `/events/workspace?event=${id}`, team: id => `/events/workspace?event=${id}`,
};

export default function AllEventsV2() {
  const page = useEvents();
  const { segment, params } = useRouteSegment('events');
  const calendarFirst = segment === 'calendar' || params.get('view') === 'calendar'; // The dashboard's Calendar link and the old address.
  const { data, today, year, save, sign, person, runs, coordinates, moneyOf, events } = page;
  const rows = useMemo(() => [...data.events].sort((a, b) => iso(b.startDate).localeCompare(iso(a.startDate))), [data.events]);

  const config = useMemo<PageConfig<Rec>>(() => {
    const guests = (e: Rec) => data.attendees.filter(row => row.eventId === e.id);
    const taken = (e: Rec) => placesTaken(guests(e));
    const permits = (e: Rec) => data.permits.filter(row => row.eventId === e.id);
    const replies = (e: Rec) => data.feedback.filter(row => row.eventId === e.id && num(row.rating));
    const used = (e: Rec) => { const m = moneyOf(e.id); return m ? Math.round(usedShare(m) * 100) : 0; };
    const seat = (e: Rec) => approvalSeat(e, !!moneyOf(e.id)?.waitingRelease);
    const sentAt = (e: Rec) => text(data.history.find(h => h.recordId === e.id && /submit/i.test(text(h.action)))?.date || e.updatedDate);
    const chain = (e: Rec) => {
      const stage = eventStage(e);
      if (stage === 'Cancelled') return `Cancelled${text(e.cancelReason) ? ` · ${text(e.cancelReason)}` : ''}`;
      if (stage === 'Proposal') return e.approvalStatus === 'Returned for Revision' ? 'Returned for changes' : 'Not submitted';
      if (stage !== 'In approval') return `${CHAIN.join(' → ')} · done`;
      const at = CHAIN.indexOf(seat(e));
      return CHAIN.map((name, i) => i < at ? `${name} (done)` : i === at ? `${name} (waiting ${plural(Math.max(0, daysBetween(iso(sentAt(e)), today)), 'day')})` : name).join(' → ');
    };
    const daysTo = (e: Rec) => !e.startDate || eventStage(e) === 'Cancelled' ? '—' : eventStage(e) === 'Completed' ? 'Done' : iso(e.startDate) > today ? String(daysBetween(today, iso(e.startDate))) : lastDay(e) >= today ? 'On now' : 'Date passed';
    const places = (e: Rec) => { const n = taken(e); return n || isRunning(e) ? `${n} / ${capacityOf(e, data.settings)}` : '—'; };
    const venues = [...data.venues.filter(v => ['', 'active', 'available'].includes(text(v.status).toLowerCase())).map(v => text(v.name)), LATER];

    const fields = (edit: boolean): FormField[] => [
      { name: 'title', label: 'Event name', required: true, wide: true }, { name: 'type', label: 'Type', kind: 'select', options: EVENT_KINDS, required: true }, { name: 'venue', label: 'Venue', kind: 'select', options: venues, required: true },
      { name: 'startDate', label: 'Start date', kind: 'date', required: true }, { name: 'endDate', label: 'End date', kind: 'date', required: true }, { name: 'capacity', label: 'Capacity', kind: 'number', required: true },
      { name: 'eventManager', label: 'Lead', kind: 'select', options: page.leads, required: !edit || page.leads.length > 0 },
    ];
    const moneyFields: FormField[] = [{ name: 'budget', label: 'Budget (AED)', kind: 'money', required: true }, { name: 'ticketPrice', label: 'Ticket price (AED)', kind: 'money' }, { name: 'sponsors', label: 'Expected sponsors (AED)', kind: 'money' }];
    const purpose: FormField = { name: 'purpose', label: 'Purpose', kind: 'textarea', required: true, wide: true };
    const body = (v: Values): Rec => { const { template, ...rest } = v; return { ...rest, templateId: template && template !== BLANK ? events.id(template) : '' }; };
    const submit = (id: unknown) => sign('submit', { id }, 'Sent to the Marketing Manager');
    const create = async (v: Values): Promise<Saved> => {
      const made = await save('events', { action: 'create', ...body(v) });
      if (made.error) return made;
      const sent = await submit(made.data?.id);
      // The event exists by now, so a second press must not make another one.
      return sent.error ? { message: `Saved as a proposal, but it was not sent: ${sent.error}` } : { message: 'Saved and sent to the Marketing Manager' };
    };
    const valuesOf = (e: Rec): Values => ({
      title: text(e.title), type: text(e.type), venue: text(e.venue) || LATER, startDate: iso(e.startDate), endDate: iso(e.endDate) || iso(e.startDate), capacity: num(e.maxCapacity || e.expectedCapacity) ? text(e.maxCapacity || e.expectedCapacity) : '',
      eventManager: text(e.eventManager) ? person(e.eventManager) : '', budget: text(e.budget), ticketPrice: num(e.ticketPrice) ? text(e.ticketPrice) : '', sponsors: num(e.sponsorshipIncome) ? text(e.sponsorshipIncome) : '', purpose: text(e.objectives || e.description),
    });
    const face = (e: Rec): CardFace => ({ id: text(e.id), title: text(e.title), ref: text(e.eventNo), status: eventStage(e), tone: TONE[eventStage(e)], progress: used(e), lines: [['Date', eventDates(e)], ['Venue', text(e.venue) || '—'], ['Registered', places(e)]] });
    return {
      title: 'All Events', purpose: 'Events · every event from proposal to its post-event report', crumb: 'All Events', home: HOME, icon: 'cal', titleFirst: true, onRefresh: page.reload,
      idOf: e => text(e.id), detailRef: e => text(e.eventNo || e.id), detailTitle: e => text(e.title), statusOf: eventStage, statusTone: TONE, dateOf: e => iso(e.startDate),
      searchText: e => [e.title, e.eventNo, e.type, e.venue, person(e.eventManager), eventStage(e)].join(' '), listTitle: 'Events', emptyText: 'No events yet. Start with New event.',
      columns: [
        { key: 'title', label: 'Event' }, { key: 'eventNo', label: 'Code', kind: 'ref' }, { key: 'type', label: 'Type' }, { key: 'venue', label: 'Venue' }, { key: 'startDate', label: 'Date', value: eventDates },
        { key: 'registered', label: 'Registered', value: places }, { key: 'used', label: 'Budget used', kind: 'progress', value: e => `${used(e)}%` }, { key: 'lead', label: 'Lead', kind: 'person', value: e => person(e.eventManager) }, { key: 'status', label: 'Status', kind: 'status', value: eventStage },
      ],
      kpis: list => {
        const coming = list.filter(e => !['Completed', 'Cancelled'].includes(eventStage(e)) && iso(e.startDate) >= today).sort((a, b) => iso(a.startDate).localeCompare(iso(b.startDate)));
        const open = list.filter(e => isRunning(e) && lastDay(e) >= today);
        const seats = sum(open, taken);
        const waiting = list.filter(e => eventStage(e) === 'In approval').sort((a, b) => sentAt(a).localeCompare(sentAt(b)));
        const funds = list.flatMap(e => moneyOf(e.id) ?? []).filter(m => m.allocated);
        const [budget, spent] = [sum(funds, m => m.budget), sum(funds, m => m.spent + m.committed)];
        const missing = coming.map(e => ({ e, n: permits(e).filter(p => permitStage(p) !== 'Approved').length })).filter(x => x.n).sort((a, b) => b.n - a.n);
        const rated = list.filter(e => replies(e).length).sort((a, b) => lastDay(b).localeCompare(lastDay(a))).slice(0, 5);
        const score = stars(rated.flatMap(replies));
        return [
          { label: 'Upcoming events', value: String(coming.length), note: coming[0] ? `Next: ${text(coming[0].title)} ${iso(coming[0].startDate) === today ? 'today' : `in ${plural(daysBetween(today, iso(coming[0].startDate)), 'day')}`}` : 'Nothing planned yet', tone: coming.length ? 'in' : 'nu', icon: 'cal' },
          { label: 'Registrations', value: seats.toLocaleString('en-US'), note: open.length ? `${Math.round(seats / Math.max(1, sum(open, e => capacityOf(e, data.settings))) * 100)}% of capacity` : 'No event is open', tone: seats ? 'ok' : 'nu', icon: 'users' },
          { label: 'Waiting approval', value: String(waiting.length), note: waiting[0] ? `Oldest ${iso(sentAt(waiting[0])) >= today ? 'since today' : plural(daysBetween(iso(sentAt(waiting[0])), today), 'day')}, with the ${seat(waiting[0])}` : 'Nothing waiting', tone: waiting.length ? 'at' : 'ok', icon: 'clock', tab: 'In approval' },
          { label: 'Budget used', value: budget ? `${Math.round(spent / budget * 100)}%` : '—', note: budget ? `${short(spent)} of ${short(budget)}` : 'No budget released yet', tone: !budget ? 'nu' : spent > budget ? 'cr' : 'in', icon: 'wallet' },
          { label: 'Permits missing', value: String(sum(missing, x => x.n)), note: missing[0] ? `${text(missing[0].e.title)} needs ${missing[0].n}` : 'None missing', tone: missing.length ? 'cr' : 'ok', icon: 'shield' },
          { label: 'Satisfaction', value: score ? `${score.toFixed(1)} / 5` : '—', note: rated.length ? `Last ${plural(rated.length, 'event')}` : 'No survey replies yet', tone: !score ? 'nu' : score >= 4 ? 'ok' : 'at', icon: 'star' },
        ];
      },
      tabs: STAGES.map(label => ({ label, match: e => eventStage(e) === label })),
      filters: [{ key: 'type', label: 'Type', value: e => text(e.type) }, { key: 'venue', label: 'Venue', value: e => text(e.venue) }, { key: 'lead', label: 'Lead', value: e => person(e.eventManager) }],
      panels: () => {
        const until = addDays(today, 45);
        const near = (date: string) => date >= today && date <= until;
        const open = data.events.filter(e => !['Completed', 'Cancelled'].includes(eventStage(e)));
        const steps = open.flatMap(e => [
          ...(near(iso(e.startDate)) ? [{ key: `e${e.id}`, at: iso(e.startDate), what: 'event day', tone: 'ok' as Tone }] : []),
          ...permits(e).filter(p => permitStage(p) !== 'Approved' && near(iso(p.neededBy))).map(p => ({ key: text(p.id), at: iso(p.neededBy), what: `${text(p.permitType)} due`, tone: 'cr' as Tone })),
          ...data.milestones.filter(m => m.eventId === e.id && near(iso(m.dueDate)) && !/complete|done/i.test(text(m.status)) && iso(m.dueDate) !== iso(e.startDate)).map(m => ({ key: text(m.id), at: iso(m.dueDate), what: text(m.title).toLowerCase(), tone: 'at' as Tone })),
        ].map(step => ({ ...step, text: `${text(e.title)} · ${step.what}` }))).sort((a, b) => a.at.localeCompare(b.at)).slice(0, 8);
        const kinds = new Map<string, number>();
        data.events.filter(e => iso(e.startDate).startsWith(year) && eventStage(e) !== 'Cancelled').forEach(e => { const kind = text(e.type) || 'No type'; kinds.set(kind, (kinds.get(kind) || 0) + 1); });
        const byKind = [...kinds].sort((a, b) => b[1] - a[1]);
        return <>
          <Panel title="Next 45 days" sub="Event dates and key deadlines" icon="cal" empty={!steps.length && 'Nothing is due in the next 45 days.'}><Steps items={steps.map(s => ({ key: s.key, date: dayText(s.at, false), text: s.text, tone: s.tone }))} /></Panel>
          <Panel title={`Events by type · ${year}`} sub="Number of events" icon="chart" empty={!byKind.length && `No events in ${year} yet.`}><Bars items={byKind.map(([label, n]) => ({ label, share: n / byKind[0][1], text: String(n), tone: 'in' }))} /></Panel>
        </>;
      },
      viewOrder: ['Table', 'Calendar', 'Board'], ...(calendarFirst ? { firstView: 'Calendar' } : {}),
      views: [
        { label: 'Calendar', render: (list, open) => <MonthView items={list.filter(e => e.startDate).flatMap(e => Array.from({ length: Math.min(31, Math.max(1, daysBetween(iso(e.startDate), lastDay(e)) + 1)) }, (_, i) => ({ id: `${e.id}-${i}`, date: addDays(iso(e.startDate), i), title: text(e.title), tone: TONE[eventStage(e)], open: () => open(e) })))} /> },
        { label: 'Board', render: (list, open) => <BoardView rows={list} open={open} stages={STAGES} stageOf={eventStage} face={face} /> },
      ],
      flow: ['Proposal', ...CHAIN, 'Approved', 'Live', 'Post-event report'], flowStage: e => ({ 'In approval': seat(e), Completed: 'Post-event report' })[eventStage(e)] || eventStage(e),
      extraButtons: [{ label: 'Duplicate past event', icon: 'layers', form: {
        title: 'Duplicate past event', submit: 'Copy event',
        sections: [{ legend: 'Copy', fields: [{ name: 'template', label: 'Event to copy', kind: 'select', options: events.all, required: true, wide: true }, { name: 'title', label: 'New event name', required: true }, { name: 'startDate', label: 'New start date', kind: 'date', required: true }] }],
        hint: () => <p className="fnote">Tasks, permits, risks, programme and tickets are copied, and every date moves with the start date. Guests, bookings and money are not copied.</p>,
        onSubmit: v => save('events', { action: 'duplicate', ...body(v) }, 'Copied as a new proposal'),
      } }],
      createLabel: 'New event', onCreate: () => undefined,
      form: {
        title: 'New event', submit: 'Save and submit for approval',
        sections: [{ legend: 'Event', fields: fields(false) }, { legend: 'Money', fields: moneyFields }, { legend: 'Plan', fields: [{ name: 'template', label: 'Start from template', kind: 'select', options: [BLANK, ...events.all] }, purpose] }],
        onValue: (name, v) => {
          const from = name === 'template' && data.events.find(e => e.id === events.id(v.template));
          if (!from) return {};
          const past = valuesOf(from);
          return Object.fromEntries(['type', 'venue', 'capacity', 'eventManager', 'budget', 'ticketPrice', 'sponsors', 'purpose'].filter(key => !v[key] && past[key]).map(key => [key, past[key]]));
        },
        flowNote: ['Proposal', ...CHAIN, 'Approved', 'Live', 'Post-event report'].join(' → '),
        onSubmit: create, onDraft: v => save('events', { action: 'draft', ...body(v) }, 'Saved as a proposal'),
      },
      edit: { title: 'Edit event', submit: 'Save changes', sections: [{ legend: 'Event', fields: fields(true) }, { legend: 'Money', fields: moneyFields }, { legend: 'Plan', fields: [purpose] }], values: valuesOf, onSave: (e, v) => save('events', { action: 'update', id: e.id, ...v }, 'Event saved') },
      canEdit: e => runs(e) && ['Proposal', 'Approved', 'Live'].includes(eventStage(e)),
      canDelete: e => !runs(e) ? false : eventStage(e) === 'Proposal' || 'Only a proposal can be deleted. Cancel the event instead.', onDelete: e => save('events', { action: 'delete', id: e.id }, 'Event deleted'),
      actions: [
        { label: 'Submit for approval', tone: 'primary', show: e => eventStage(e) === 'Proposal' && runs(e), run: e => submit(e.id) },
        { label: 'Open in My Approvals', tone: 'primary', show: e => eventStage(e) === 'In approval' && page.decides(seat(e) === 'Marketing Manager' ? 'Event' : seat(e), e.createdBy, e.eventManager), run: () => goto('/events/approvals') },
        { label: 'Go live', tone: 'primary', show: e => eventStage(e) === 'Approved' && runs(e), run: e => save('events', { action: 'go-live', id: e.id }, 'The event is live') },
        { label: 'Complete event', tone: 'primary', show: e => isRunning(e) && iso(e.startDate) <= today && coordinates(e), run: e => save('events', { action: 'complete', id: e.id }, 'Completed. The post-event report is due in 7 days') },
        { label: 'Open workspace', run: e => goto(`/events/workspace?event=${encodeURIComponent(text(e.id))}`) },
        { label: 'Event finance', show: e => !!moneyOf(e.id)?.allocated || eventStage(e) === 'In approval', run: e => goto(`/events/budget?event=${encodeURIComponent(text(e.id))}&finance=1`) },
        { label: 'Take back', show: e => eventStage(e) === 'In approval' && e.approvalStage === 'Marketing Review' && runs(e), run: e => sign('withdraw', { id: e.id }, 'Taken back. You can change it now') },
        { label: 'Cancel event', tone: 'danger', show: e => !['Completed', 'Cancelled'].includes(eventStage(e)) && runs(e), ask: { title: 'Cancel this event', submit: 'Cancel event', fields: REASON, note: 'Its open venue bookings are released. Money already committed is closed in Event Finance.' }, run: (e, v) => save('events', { action: 'cancel', id: e.id, reason: v?.reason }, 'Event cancelled') },
      ],
      ...page.extras(),
      documents: e => [...page.extras().documents(e), ...data.documents.filter(d => d.eventId === e.id).map(d => ({ name: text(d.title || d.name || d.fileName) || 'Document', meta: `${text(d.category || d.type) || 'Older record'} · ${dayText(d.createdDate || d.uploadedDate)}` }))],
      // Only the event team has the tasks, permits and weather in this page; without them the number would be wrong.
      detailTop: e => !page.staff || !['Proposal', 'In approval', 'Approved', 'Live'].includes(eventStage(e)) ? null : (
        <ReadyBox ready={eventReadiness(e, { ...data, money: moneyOf(e.id) })} seat={seat(e)} budget={money(moneyOf(e.id)?.budget || 0)} person={person} go={part => goto(PART_PAGE[part](encodeURIComponent(text(e.id))))} />
      ),
      more: e => {
        const [all, score, stops] = [permits(e), stars(replies(e)), liveBlockers(e.id, data.permits, data.risks)];
        return [
          ['Approval chain', chain(e)], ['Days to go', daysTo(e)], ['Permits', all.length ? `${all.filter(p => permitStage(p) === 'Approved').length} of ${all.length} approved` : 'None recorded'],
          ...(eventStage(e) === 'Approved' ? [['Before going live', stops.join('. ') || 'Ready'] as [string, string]] : []), ['Satisfaction', score ? `${score.toFixed(1)} / 5 · ${plural(replies(e).length, 'reply').replace('replys', 'replies')}` : '—'],
          ['Budget', money(moneyOf(e.id)?.budget || num(e.budget))], ['Ticket price', num(e.ticketPrice) ? money(num(e.ticketPrice)) : 'Free'], ['Expected sponsors', num(e.sponsorshipIncome) ? money(num(e.sponsorshipIncome)) : '—'], ['Purpose', text(e.objectives || e.description) || '—'],
        ];
      },
    };
  }, [page, data, today, year, save, sign, person, runs, coordinates, moneyOf, events, calendarFirst]);

  return <ProtoV2 label="All events"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
