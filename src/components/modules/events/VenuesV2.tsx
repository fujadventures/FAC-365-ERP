'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { bookedDays, bookingCost, bookingFrom, bookingOpen, bookingStage, bookingTo, capacityOf, clashOf, num, venueOwner, venueStage, VENUE_OWNERS, type Rec } from '@/lib/events-rules';
import { labelsOf, REASON, text } from '../marketing/useMarketing';
import { addDays, CardsView, dayText, daysBetween, iso, money, MonthView, plural, short, sum, type CardFace, type Saved, type Values } from '../projects/shared';
import { datesText, HOME, useEvents } from './useEvents';

/* Events · Venues & Bookings (10-Events--venues.html). A venue that is already taken cannot be booked again. */

const TONE: Record<string, Tone> = { Available: 'ok', Booked: 'in', Requested: 'at', Closed: 'cr' };
const BOOKING: Record<string, Tone> = { Requested: 'at', Booked: 'in', Used: 'ok' };

/** Older venues keep their facilities as a JSON list. */
const facilitiesOf = (v: Rec): string => {
  try { const list = JSON.parse(text(v.facilities)); if (Array.isArray(list)) return list.join(', '); } catch { /* plain words */ }
  return text(v.facilities);
};

export default function VenuesV2() {
  const page = useEvents();
  const { data, today, month, save, events, eventOf, mayChange, manager, isMe, person } = page;
  const rows = useMemo(() => [...data.venues].sort((a, b) => text(a.name).localeCompare(text(b.name))), [data.venues]);

  const config = useMemo<PageConfig<Rec>>(() => {
    const venues = labelsOf(data.venues.map(v => ({ ...v, ref: v.venueNo })), v => text(v.name));
    const stage = (v: Rec) => venueStage(v, data.bookings, today);
    const of = (v: Rec) => data.bookings.filter(b => b.venueId === v.id && bookingOpen(b)).sort((a, b) => bookingFrom(a).localeCompare(bookingFrom(b)));
    const coming = (v: Rec) => of(v).filter(b => bookingTo(b) >= today);
    const titleOf = (b: Rec) => text(eventOf(b.eventId)?.title || b.eventTitle) || 'Event';
    const line = (b: Rec) => `${titleOf(b)} · ${datesText(b.startDate, b.endDate)}`;
    const nextOf = (v: Rec) => coming(v)[0] ? line(coming(v)[0]) : '—';
    const days = (v: Rec) => bookedDays(v.id, data.bookings, today, 90);
    const bookingLabels = (v: Rec, wanted: string[]) => labelsOf(coming(v).filter(b => wanted.includes(bookingStage(b, today))).map(b => ({ ...b, ref: b.bookingNo })), line);
    const mayEdit = (v: Rec) => mayChange(v);
    const openVenues = data.venues.filter(v => stage(v) !== 'Closed').map(v => venues.label(v.id));
    const fields: FormField[] = [
      { name: 'name', label: 'Venue', required: true, wide: true }, { name: 'owner', label: 'Owner', kind: 'select', options: VENUE_OWNERS, required: true }, { name: 'capacity', label: 'Capacity', kind: 'number', required: true }, { name: 'facilities', label: 'Facilities', wide: true },
      { name: 'contact', label: 'Contact' }, { name: 'cost', label: 'Cost per day (AED)', kind: 'money' }, { name: 'address', label: 'Place', wide: true },
    ];
    const book = async (v: Values): Promise<Saved> => {
      const r = await save('venues', { action: 'book', venueId: venues.id(v.venue), eventId: events.id(v.event), from: v.from, to: v.to, setup: v.setup, notes: v.notes });
      if (r.error) return r;
      if (r.data?.refused) return { error: text(r.data.refused) };
      return { message: `${r.data?.direct ? 'Booked' : 'Requested. Confirm it here when the owner replies'}${r.data?.small ? '. This venue is smaller than the event capacity' : ''}` };
    };
    const face = (v: Rec): CardFace => ({ id: text(v.id), title: text(v.name), ref: venueOwner(v), status: stage(v), tone: TONE[stage(v)], lines: [['Capacity', num(v.maxCapacity).toLocaleString('en-US')], ['Facilities', facilitiesOf(v) || '—'], ['Next booking', nextOf(v)]] });
    return {
      title: 'Venues & Bookings', purpose: 'Events · where events happen and who has the place on which days', crumb: 'Venues & Bookings', home: HOME, icon: 'pin', titleFirst: true, onRefresh: page.reload,
      idOf: v => text(v.id), detailRef: v => text(v.venueNo || v.id), detailTitle: v => text(v.name), statusOf: stage, statusTone: TONE, dateOf: () => undefined,
      searchText: v => [v.name, venueOwner(v), v.facilities, v.address, v.contactPerson].join(' '), listTitle: 'Venues', emptyText: 'No venues yet. Start with Add venue.',
      columns: [
        { key: 'name', label: 'Venue' }, { key: 'owner', label: 'Owner', value: venueOwner }, { key: 'capacity', label: 'Capacity', kind: 'num', value: v => num(v.maxCapacity).toLocaleString('en-US') }, { key: 'facilities', label: 'Facilities', value: v => facilitiesOf(v) || '—' },
        { key: 'next', label: 'Next booking', value: nextOf }, { key: 'days', label: 'Booked days · 90', kind: 'num', value: v => String(days(v)) }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const own = list.filter(v => venueOwner(v) === 'FAC').length;
        const near = (n: number) => list.flatMap(coming).filter(b => bookingFrom(b) <= addDays(today, n));
        const soon = near(30);
        const waiting = list.flatMap(coming).filter(b => bookingStage(b, today) === 'Requested');
        const owners = [...new Set(waiting.map(b => venueOwner(list.find(v => v.id === b.venueId) || {})))];
        const clashes = data.clashes.filter(c => iso(c.at).startsWith(month)).length;
        const outside = near(60).filter(b => venueOwner(list.find(v => v.id === b.venueId) || {}) !== 'FAC');
        const [top] = [...list].sort((a, b) => days(b) - days(a));
        return [
          { label: 'Venues', value: String(list.length), note: `${own} owned by FAC`, tone: 'in', icon: 'pin' },
          { label: 'Booked next 30 days', value: String(soon.length), note: soon.length ? plural(sum(list, v => bookedDays(v.id, data.bookings, today, 30)), 'booked day') : 'No booking', tone: soon.length ? 'ok' : 'nu', icon: 'cal' },
          { label: 'Waiting owner reply', value: String(waiting.length), note: owners.join(' and ') || 'None waiting', tone: waiting.length ? 'at' : 'ok', icon: 'clock', tab: 'Requested' },
          { label: 'Clashes stopped', value: String(clashes), note: 'This month', tone: clashes ? 'at' : 'ok', icon: 'shield' },
          { label: 'Venue cost next 60 days', value: short(sum(outside, b => bookingCost(b, list.find(v => v.id === b.venueId)))), note: 'Outside venues only', tone: 'nu', icon: 'wallet' },
          { label: 'Most used', value: top && days(top) ? text(top.name) : '—', note: top && days(top) ? `${plural(days(top), 'day')} in 90` : 'Nothing booked yet', tone: 'in', icon: 'star' },
        ];
      },
      tabs: Object.keys(TONE).map(label => ({ label, match: v => stage(v) === label })),
      filters: [{ key: 'owner', label: 'Owner', value: venueOwner }],
      views: [
        { label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={face} /> },
        { label: 'Calendar', render: (list, open) => <MonthView items={list.flatMap(v => of(v).flatMap(b => Array.from({ length: Math.min(60, Math.max(1, daysBetween(bookingFrom(b), bookingTo(b)) + 1)) }, (_, i) => ({ id: `${b.id}-${i}`, date: addDays(bookingFrom(b), i), title: `${text(v.name)}: ${titleOf(b)}`, tone: BOOKING[bookingStage(b, today)] || 'nu', open: () => open(v) }))))} /> },
      ],
      flow: ['Requested', 'Owner confirmed', 'Booked', 'Used'], flowStage: v => { const b = coming(v)[0]; return !b ? '' : bookingStage(b, today) === 'Requested' ? 'Requested' : 'Booked'; },
      extraButtons: [{ label: 'Add venue', icon: 'plus', form: { title: 'Add venue', submit: 'Add venue', sections: [{ legend: 'Venue', fields }], onSubmit: v => save('venues', { action: 'create', ...v }, 'Venue added') } }],
      createLabel: 'Book a venue', onCreate: () => undefined,
      form: {
        title: 'Book a venue', submit: 'Check dates and book',
        sections: [{ legend: 'Booking', fields: [{ name: 'venue', label: 'Venue', kind: 'select', options: openVenues, required: true }, { name: 'event', label: 'Event', kind: 'select', options: page.eventLabels(), required: true }, { name: 'from', label: 'From', kind: 'date', required: true }, { name: 'to', label: 'To', kind: 'date', required: true }, { name: 'setup', label: 'Set-up from', kind: 'date' }, { name: 'notes', label: 'Notes', kind: 'textarea', wide: true }] }],
        flowNote: 'Requested → Owner confirmed → Booked → Used. A venue owned by FAC is booked at once.', onSubmit: book,
        onValue: (name, v): Values => { const e = name === 'event' ? eventOf(events.id(v.event)) : undefined; return e ? { from: v.from || iso(e.startDate), to: v.to || iso(e.endDate) || iso(e.startDate) } : {}; },
        hint: v => {
          const venue = data.venues.find(x => x.id === venues.id(v.venue));
          if (!venue || !v.from || !v.to) return null;
          const clash = clashOf(data.bookings, text(venue.id), v.setup || v.from, v.to);
          const event = eventOf(events.id(v.event));
          const small = event && num(venue.maxCapacity) && num(venue.maxCapacity) < capacityOf(event, data.settings);
          return <p className="fnote">{clash ? `Not free: ${line(clash)}.` : `Free on these days. Cost: ${money(bookingCost({ startDate: v.from, endDate: v.to, setupStart: v.setup }, venue))}.`}{small ? ` It holds ${num(venue.maxCapacity)} people, fewer than the event capacity.` : ''}</p>;
        },
      },
      edit: { title: 'Edit venue', submit: 'Save changes', sections: [{ legend: 'Venue', fields }], values: v => ({ name: text(v.name), owner: venueOwner(v), capacity: num(v.maxCapacity) ? text(v.maxCapacity) : '', facilities: facilitiesOf(v), contact: text(v.contactPerson), cost: text(v.rentalCost), address: text(v.address) }), onSave: (v, values) => save('venues', { action: 'update', id: v.id, ...values }, 'Venue saved') },
      canEdit: mayEdit, canDelete: v => mayEdit(v) ? !data.bookings.some(b => b.venueId === v.id) || 'This venue has bookings. Close it instead.' : false, onDelete: v => save('venues', { action: 'delete', id: v.id }, 'Venue deleted'),
      actions: [
        { label: 'Owner confirmed', tone: 'primary', show: v => bookingLabels(v, ['Requested']).all.length > 0, ask: { title: 'The owner confirmed', submit: 'Save', initial: v => { const all = bookingLabels(v, ['Requested']).all; return all.length === 1 ? { booking: all[0] } : {} as Values; }, fields: v => [{ name: 'booking', label: 'Booking', kind: 'select', options: bookingLabels(v, ['Requested']).all, required: true }, { name: 'by', label: 'Who confirmed', required: true }, { name: 'reference', label: 'Letter or reference no.' }, { name: 'files', label: 'Letter', kind: 'file' }] },
          run: (v, values) => save('venues', { action: 'confirm', bookingId: bookingLabels(v, ['Requested']).id(values?.booking), by: values?.by, reference: values?.reference, files: values?.files }, 'Booking confirmed') },
        { label: 'Cancel a booking', show: v => coming(v).some(b => manager || isMe(b.createdBy) || mayChange(b)), ask: { title: 'Cancel a booking', submit: 'Cancel booking', fields: v => [{ name: 'booking', label: 'Booking', kind: 'select', options: bookingLabels(v, ['Requested', 'Booked']).all, required: true }, ...REASON] },
          run: (v, values) => save('venues', { action: 'release', bookingId: bookingLabels(v, ['Requested', 'Booked']).id(values?.booking), reason: values?.reason }, 'Booking cancelled. The days are free again') },
        { label: 'Close venue', tone: 'danger', show: v => stage(v) !== 'Closed' && mayEdit(v), ask: { title: 'Close this venue', submit: 'Close venue', fields: REASON, note: 'A closed venue stays in the list but cannot be booked.' }, run: (v, values) => save('venues', { action: 'close', id: v.id, reason: values?.reason }, 'Venue closed') },
        { label: 'Open again', tone: 'primary', show: v => stage(v) === 'Closed' && mayEdit(v), run: v => save('venues', { action: 'open', id: v.id }, 'Venue open again') },
      ],
      ...page.extras(),
      more: v => [
        ['Contact', text(v.contactPerson) || '—'], ['Cost per day', money(num(v.rentalCost))], ['Place', text(v.address) || '—'], ...(stage(v) === 'Closed' && v.closedReason ? [['Closed because', text(v.closedReason)] as [string, string]] : []),
        ...coming(v).slice(0, 6).map((b): [string, string] => [bookingStage(b, today), `${line(b)}${b.setupStart ? ` · set-up from ${dayText(b.setupStart, false)}` : ''}${b.ownerConfirmedBy ? ` · confirmed by ${text(b.ownerConfirmedBy)}` : ''} · by ${person(b.createdBy)}`]),
      ],
    };
  }, [page, data, today, month, save, events, eventOf, mayChange, manager, isMe, person]);

  return <ProtoV2 label="Venues and bookings"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
