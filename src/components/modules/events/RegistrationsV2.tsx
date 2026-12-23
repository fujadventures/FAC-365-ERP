'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import Icon from '@/components/proto-v2/icons';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { capacityOf, checkedIn, eventStage, guestStage, isRunning, lastDay, noRoom, num, partyOf, PAYMENTS, placesTaken, TICKETS, unpaid, type Rec } from '@/lib/events-rules';
import { generateQRDataURL } from '@/lib/qr';
import { labelsOf, percent, REASON, text } from '../marketing/useMarketing';
import { addDays, Bars, dayText, Facts, iso, mondayOf, money, Panel, plural, short, sum, type Saved, type Values } from '../projects/shared';
import { esc, eventDates, HOME, openMail, PanelButtons, printPage, useAsk, useEvents, Window, type EventsPage } from './useEvents';

/* Events · Registrations & Check-in (10-Events--registrations.html). The ticket number is what the QR code holds. */

const TONE: Record<string, Tone> = { Registered: 'in', Waitlist: 'at', 'Checked in': 'ok', Cancelled: 'cr', 'No-show': 'nu' };
const signed = (g: Rec) => g.waiver === true || g.waiver === 1 || /^(yes|true|1)$/i.test(text(g.waiver));

/** Tickets or badges, four on a page, each with its QR code. */
async function printCards(guests: Rec[], event: Rec | undefined, title: string) {
  const cards = await Promise.all(guests.map(async g => `<div class="card"><b>${esc(g.fullName)}</b><div>${esc(event?.title)}</div><img alt="" src="${esc(await generateQRDataURL(text(g.registrationNo), 260))}"><div>${esc(g.registrationNo)}</div><div>${esc(`${text(g.ticket || g.category)} · ${plural(partyOf(g), 'person').replace('persons', 'people')}`)}</div><div>${esc([event ? eventDates(event) : '', event?.venue].filter(Boolean).join(' · '))}</div></div>`));
  printPage(title, `<div class="cards">${cards.join('')}</div>`);
}

/** The gate: a USB scanner types the ticket number and Enter; the number can be typed too. */
function CheckIn({ page, onClose }: { page: EventsPage; onClose: () => void }) {
  const { data, today, events, save } = page;
  const open = page.eventLabels(['Approved', 'Live']);
  const [event, setEvent] = useState(() => open.find(label => { const e = page.eventOf(events.id(label)); return !!e && iso(e.startDate) <= today && lastDay(e) >= today; }) || open[0] || '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; words: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!busy) input.current?.focus(); }, [busy, event]);
  const guests = data.attendees.filter(g => g.eventId === events.id(event));
  async function scan() {
    const ticketNo = code.trim();
    if (!ticketNo || busy) return;
    setBusy(true); setResult(null);
    const saved = await save('registrations', { action: 'checkin', ticketNo, eventId: events.id(event) });
    setBusy(false); setCode('');
    setResult(saved.error ? { ok: false, words: saved.error } : { ok: true, words: `Welcome ${text(saved.data?.name)}, ${num(saved.data?.people)} ${num(saved.data?.people) === 1 ? 'person' : 'people'}` });
  }
  return (
    <Window title="Check-in mode" onClose={onClose}>
      <form className="fg" onSubmit={e => { e.preventDefault(); void scan(); }}>
        <div className="ff wide"><label htmlFor="ci-event">Event</label><select id="ci-event" value={event} onChange={e => { setEvent(e.target.value); setResult(null); }}>{open.map(label => <option key={label}>{label}</option>)}</select></div>
        <div className="ff wide"><label htmlFor="ci-code">Ticket number</label><input id="ci-code" ref={input} autoComplete="off" value={code} disabled={busy || !event} onChange={e => setCode(e.target.value)} /></div>
        <div className="ff wide"><button type="submit" className="btn btn-primary" disabled={busy || !code.trim()} aria-busy={busy}><Icon name="check" size={16} />{busy ? 'Checking…' : 'Check in'}</button></div>
      </form>
      {result ? <p className={`rnote ${result.ok ? 'ok' : 'cr'}`} role="status"><Icon name={result.ok ? 'check' : 'alert'} /><span>{result.words}</span></p> : null}
      <p className="fnote" style={{ marginTop: 12 }}>{sum(guests.filter(checkedIn), partyOf)} of {placesTaken(guests)} people are in. Scan the QR code with a USB or Bluetooth scanner, or type the number under it.</p>
    </Window>
  );
}

export default function RegistrationsV2() {
  const page = useEvents();
  const { data, today, save, events, eventOf, eventName, runs, person } = page;
  const { ask, node, say } = useAsk();
  const [gate, setGate] = useState(false);
  const rows = useMemo(() => [...data.attendees].sort((a, b) => text(b.createdDate).localeCompare(text(a.createdDate))), [data.attendees]);

  const config = useMemo<PageConfig<Rec>>(() => {
    const stage = (g: Rec) => guestStage(g, eventOf(g.eventId), today);
    const ofEvent = (id: unknown) => data.attendees.filter(g => g.eventId === id);
    const slotsOf = (id: unknown) => data.slots.filter(s => s.eventId === id).sort((a, b) => text(a.name).localeCompare(text(b.name)));
    const slotName = (s: Rec) => `${dayText(s.date, false)} ${text(s.start)}–${text(s.end)}`;
    const typesOf = (id: unknown) => data.ticketTypes.filter(t => t.eventId === id);
    const selling = page.eventLabels(['Approved', 'Live']).filter(label => lastDay(eventOf(events.id(label))!) >= today);
    const open = selling.map(label => eventOf(events.id(label))!);
    const next = [...open].sort((a, b) => iso(a.startDate).localeCompare(iso(b.startDate)))[0];
    const fields: FormField[] = [
      { name: 'event', label: 'Event', kind: 'select', options: selling, required: true, wide: true }, { name: 'name', label: 'Name', required: true }, { name: 'phone', label: 'Phone', required: true }, { name: 'email', label: 'Email' },
      { name: 'ticket', label: 'Ticket', kind: 'select', options: TICKETS, required: true }, { name: 'people', label: 'People', kind: 'number', required: true }, { name: 'slot', label: 'Time slot', kind: 'select', optionsOf: v => slotsOf(events.id(v.event)).map(slotName) },
      { name: 'waiver', label: 'Waiver signed', kind: 'select', options: ['Yes', 'No'], required: true }, { name: 'medical', label: 'Medical notes', kind: 'textarea', wide: true },
    ];
    const body = (v: Values): Rec => { const eventId = events.id(v.event); return { ...v, eventId, slotId: text(slotsOf(eventId).find(s => slotName(s) === v.slot)?.id) }; };
    const mailTicket = (g: Rec) => {
      const e = eventOf(g.eventId);
      if (!text(g.email)) return { error: 'This guest has no email address. Print the ticket instead.' };
      return openMail([text(g.email)], `Your ticket for ${text(e?.title)}`, `Dear ${text(g.fullName)},\n\nYour ticket number is ${text(g.registrationNo)} for ${plural(partyOf(g), 'person').replace('persons', 'people')}.\n${text(e?.title)}, ${e ? eventDates(e) : ''}${text(e?.venue) ? `, ${text(e?.venue)}` : ''}.\nPlease show this number at the gate.\n\nFujairah Adventures Centre`);
    };
    const add = async (v: Values): Promise<Saved> => {
      const made = await save('registrations', { action: 'create', ...body(v) });
      if (made.error) return made;
      const no = text(made.data?.ticketNo);
      return { message: made.data?.waitlist ? `${text(made.data.waitlist)}. ${v.name} is on the waitlist with ticket ${no}` : `Registered with ticket ${no}. Open the row to print or email the QR ticket` };
    };
    const active = (g: Rec) => ['Registered', 'Waitlist'].includes(stage(g));
    return {
      title: 'Registrations & Check-in', purpose: 'Events · guests, tickets, waitlist and the gate', crumb: 'Registrations & Check-in', home: HOME, icon: 'ticket', titleFirst: true, onRefresh: page.reload,
      idOf: g => text(g.id), detailRef: g => text(g.registrationNo), detailTitle: g => text(g.fullName), statusOf: stage, statusTone: TONE, dateOf: g => iso(g.createdDate),
      searchText: g => [g.fullName, g.registrationNo, g.contactNumber, g.email, eventName(g)].join(' '), listTitle: 'Attendees', emptyText: 'No registrations yet. Start with Add registration.',
      columns: [
        { key: 'fullName', label: 'Attendee', kind: 'person' }, { key: 'registrationNo', label: 'Ticket no.', kind: 'ref' }, { key: 'event', label: 'Event', value: eventName }, { key: 'ticket', label: 'Ticket', value: g => text(g.ticket || g.category) || '—' },
        { key: 'people', label: 'People', kind: 'num', value: g => String(partyOf(g)) }, { key: 'paid', label: 'Paid', kind: 'money', value: g => money(num(g.paidAmount)) }, { key: 'createdDate', label: 'Registered', kind: 'date', value: g => dayText(g.createdDate) }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const seats = sum(open, e => placesTaken(ofEvent(e.id)));
        const places = sum(open, e => capacityOf(e, data.settings));
        const wait = list.filter(g => stage(g) === 'Waitlist').length;
        const inToday = list.filter(g => iso(g.checkInTime) === today);
        const past = data.events.filter(e => eventStage(e) !== 'Cancelled' && lastDay(e) && lastDay(e) < today && ofEvent(e.id).length).sort((a, b) => lastDay(b).localeCompare(lastDay(a))).slice(0, 5);
        const came = past.flatMap(e => ofEvent(e.id)).filter(g => ['Checked in', 'No-show'].includes(stage(g)));
        const missed = came.length ? came.filter(g => stage(g) === 'No-show').length / came.length : 0;
        const owing = list.filter(g => stage(g) === 'Registered' && unpaid(g));
        const waivers = list.filter(g => stage(g) === 'Registered' && !signed(g)).length;
        return [
          { label: 'Registered', value: seats.toLocaleString('en-US'), note: places ? `${percent(seats, places)} of capacity` : 'No event is open', tone: seats ? 'in' : 'nu', icon: 'users', tab: 'Registered' },
          { label: 'Waitlist', value: String(wait), note: data.settings.waitlistOn ? 'Move up when a place frees' : 'The waitlist is off', tone: wait ? 'at' : 'nu', icon: 'clock', tab: 'Waitlist' },
          { label: 'Checked in today', value: String(sum(inToday, partyOf)), note: next ? `Next event ${dayText(next.startDate, false)}` : 'No event coming', tone: inToday.length ? 'ok' : 'nu', icon: 'check', tab: 'Checked in' },
          { label: 'No-show rate', value: came.length ? `${Math.round(missed * 100)}%` : '—', note: past.length ? `Last ${plural(past.length, 'event')} · target <10%` : 'Target <10%', tone: !came.length ? 'nu' : missed >= 0.1 ? 'cr' : 'ok', icon: 'user', tab: 'No-show' },
          { label: 'Unpaid', value: String(owing.length), note: owing.length ? `${short(sum(owing, unpaid))} to collect` : 'All paid', tone: owing.length ? 'at' : 'ok', icon: 'wallet' },
          { label: 'Waivers missing', value: String(waivers), note: waivers ? 'Cannot check in without' : 'All signed', tone: waivers ? 'cr' : 'ok', icon: 'file' },
        ];
      },
      tabs: Object.keys(TONE).map(label => ({ label, match: g => stage(g) === label })),
      filters: [{ key: 'event', label: 'Event', value: eventName }, { key: 'ticket', label: 'Ticket', value: g => text(g.ticket || g.category) }],
      note: data.settings.waitlistOn ? <><b>Waitlist moves up on its own:</b> when someone cancels, the next guest who fits gets the place. Tell them by phone or email, because the ERP does not send SMS.</> : <><b>The waitlist is off.</b> A full event takes no more guests. The Marketing Manager can turn it on in Settings.</>,
      panels: () => {
        const id = next?.id;
        const name = next ? text(next.title) : 'next event';
        const mine = !!next && runs(next);
        const guests = id ? ofEvent(id) : [];
        const weeks = Array.from({ length: 5 }, (_, i) => addDays(mondayOf(today), (i - 4) * 7));
        const counts = weeks.map(from => guests.filter(g => iso(g.createdDate) >= from && iso(g.createdDate) < addDays(from, 7)).length);
        const most = Math.max(1, ...counts);
        const slots = id ? slotsOf(id) : [];
        const taken = (list: Rec[]) => placesTaken(list);
        const types = typesOf(id);
        return <>
          <Panel title="Capacity by event" sub="Registered against places" icon="users" empty={!open.length && 'No approved event is open for registration.'}>
            <Bars items={open.slice(0, 6).map(e => { const [n, places] = [taken(ofEvent(e.id)), capacityOf(e, data.settings)]; return { key: text(e.id), label: `${text(e.title)} · ${n} / ${places}`, share: n / places, text: percent(n, places), tone: n >= places ? 'at' : 'ok' }; })} />
          </Panel>
          <Panel title={`Registrations per week · ${name}`} sub="New registrations" icon="chart" empty={!guests.length && 'No registrations yet.'}>
            <Bars items={weeks.map((from, i) => ({ key: from, label: i === 4 ? 'This week' : dayText(from, false), share: counts[i] / most, text: String(counts[i]), tone: 'in' }))} />
          </Panel>
          <Panel title={`Ticket types · ${name}`} sub="Price and places left" icon="ticket" empty={!next && 'Approve an event first.'}>
            {types.length ? <Facts items={types.map(t => { const left = num(t.limit) - taken(guests.filter(g => g.ticket === t.name)); return [`${text(t.name)} · ${num(t.price) ? money(num(t.price)) : 'Free'}`, num(t.limit) ? left > 0 ? `${left} left` : 'Sold out' : 'No limit']; })} /> : <p className="muted">Every ticket costs {num(next?.ticketPrice) ? money(num(next?.ticketPrice)) : 'nothing'} until ticket types are set.</p>}
            {mine ? <PanelButtons items={[{ label: 'Set a ticket type', run: () => ask({ title: `Ticket type · ${name}`, submit: 'Save', note: 'Saving a type again changes its price and limit. Tickets already sold keep their price.', fields: [{ name: 'name', label: 'Ticket', kind: 'select', options: TICKETS, required: true }, { name: 'price', label: 'Price (AED), 0 for free', kind: 'money', required: true }, { name: 'limit', label: 'Number of places (empty for no limit)', kind: 'number' }], onSave: v => save('registrations', { action: 'type', eventId: id, ...v }, 'Ticket type saved') }) }]} /> : null}
          </Panel>
          <Panel title={`Time slots · ${name}`} sub="Places per entry slot, so the gate is not crowded" icon="clock" empty={!next && 'Approve an event first.'}>
            {slots.length ? <Bars items={slots.map(s => { const n = taken(guests.filter(g => g.slotId === s.id)); return { key: text(s.id), label: `${slotName(s)} · ${n} / ${num(s.capacity)}`, share: n / Math.max(1, num(s.capacity)), text: percent(n, num(s.capacity)), tone: n >= num(s.capacity) ? 'at' : 'ok' }; })} /> : <p className="muted">No time slots. Guests can come at any time.</p>}
            {mine ? <PanelButtons items={[{ label: 'Add a time slot', run: () => ask({ title: `Time slot · ${name}`, submit: 'Add', initial: { date: iso(next?.startDate) }, fields: [{ name: 'date', label: 'Day', kind: 'date', required: true }, { name: 'start', label: 'From (HH:MM)', required: true }, { name: 'end', label: 'To (HH:MM)', required: true }, { name: 'capacity', label: 'Places', kind: 'number', required: true }], onSave: v => save('registrations', { action: 'slot', eventId: id, ...v }, 'Time slot added') }) }]} /> : null}
          </Panel>
        </>;
      },
      flow: ['Registered', 'Paid', 'Checked in'], flowStage: g => stage(g) === 'Checked in' ? 'Checked in' : stage(g) !== 'Registered' ? '' : unpaid(g) ? 'Registered' : 'Paid',
      extraButtons: [
        { label: 'Check-in mode (scan QR)', icon: 'qr', run: () => setGate(true), disabledReason: open.length ? undefined : 'No approved event is open' },
        { label: 'Print badges', icon: 'printer', form: { title: 'Print badges', submit: 'Print', sections: [{ legend: 'Badges', fields: [{ name: 'event', label: 'Event', kind: 'select', options: page.eventLabels(['Approved', 'Live']), required: true, wide: true }] }], onSubmit: async v => {
          const e = eventOf(events.id(v.event));
          const guests = ofEvent(e?.id).filter(g => ['Registered', 'Checked in'].includes(stage(g)));
          if (!guests.length) return { error: 'This event has no registered guests yet.' };
          await printCards(guests, e, `Badges · ${v.event}`);
          return { message: `${plural(guests.length, 'badge')} ready to print` };
        } } },
        { label: 'Send reminder', icon: 'send', form: { title: 'Send reminder', submit: 'Open in mail app', sections: [{ legend: 'Reminder', fields: [{ name: 'event', label: 'Event', kind: 'select', options: selling, required: true, wide: true }, { name: 'message', label: 'Message', kind: 'textarea', required: true, wide: true }] }],
          onValue: (field, v): Values => { const e = field === 'event' ? eventOf(events.id(v.event)) : undefined; return e ? { message: `Dear guest,\n\nWe look forward to seeing you at ${text(e.title)}, ${eventDates(e)}${text(e.venue) ? `, ${text(e.venue)}` : ''}. Please bring your ticket number.\n\nFujairah Adventures Centre` } : {}; },
          hint: v => { const list = ofEvent(events.id(v.event)).filter(g => stage(g) === 'Registered'); const last = eventOf(events.id(v.event))?.remindedAt; return v.event ? <p className="fnote">{list.filter(g => text(g.email)).length} of {plural(list.length, 'guest')} have an email address. Your own mail app sends it; the ERP does not send SMS.{last ? ` Last reminder: ${dayText(last)}.` : ''}</p> : null; },
          onSubmit: async v => {
            const eventId = events.id(v.event);
            const to = ofEvent(eventId).filter(g => stage(g) === 'Registered' && text(g.email)).map(g => text(g.email));
            if (!to.length) return { error: 'No registered guest of this event has an email address.' };
            const opened = await openMail(to, `Reminder: ${v.event}`, v.message);
            if (opened.error) return opened;
            const kept = await save('registrations', { action: 'remind', eventId, count: to.length });
            return kept.error ? kept : opened;
          } } },
      ],
      createLabel: 'Add registration', onCreate: () => undefined,
      form: {
        title: 'Add registration', submit: 'Register and get QR ticket', sections: [{ legend: 'Registration', fields }], flowNote: 'Registered → Paid → Checked in', onSubmit: add,
        hint: v => {
          const e = eventOf(events.id(v.event));
          if (!e || !v.ticket || !num(v.people)) return selling.length ? null : <p className="fnote">Registration opens when an event is approved.</p>;
          const guest = { ticket: v.ticket, people: v.people, slotId: body(v).slotId };
          const why = noRoom(guest, ofEvent(e.id), capacityOf(e, data.settings), typesOf(e.id), slotsOf(e.id));
          const price = num(typesOf(e.id).find(t => t.name === v.ticket)?.price ?? e.ticketPrice) * (v.ticket === 'Family' ? 1 : num(v.people));
          return <p className="fnote">{why ? `${why}${data.settings.waitlistOn ? ', so this guest goes on the waitlist' : ''}. ` : ''}To pay: {money(price)}.</p>;
        },
      },
      edit: { title: 'Edit registration', submit: 'Save changes', sections: [{ legend: 'Registration', fields: fields.map(f => f.name === 'event' ? { ...f, optionsOf: v => [v.event] } : f) }],
        values: g => ({ event: events.label(g.eventId), name: text(g.fullName), phone: text(g.contactNumber), email: text(g.email), ticket: text(g.ticket || g.category), people: String(partyOf(g)), slot: (s => s ? slotName(s) : '')(data.slots.find(s => s.id === g.slotId)), waiver: signed(g) ? 'Yes' : 'No', medical: text(g.medical) }),
        onSave: (g, v) => save('registrations', { action: 'update', id: g.id, ...body(v) }, 'Registration saved') },
      canEdit: active,
      actions: [
        { label: 'Check in', tone: 'primary', show: g => stage(g) === 'Registered' && isRunning(eventOf(g.eventId) || {}), run: g => save('registrations', { action: 'checkin', id: g.id }, 'Checked in') },
        { label: 'Take payment', show: g => active(g) && !!unpaid(g), ask: { title: 'Take payment', submit: 'Save payment', note: 'This records the ticket money for the event. Finance posts it from the receipts.', initial: g => ({ amount: String(unpaid(g)) }), fields: g => [{ name: 'method', label: 'Payment method', kind: 'select', options: PAYMENTS.filter(m => m !== 'Free ticket' || runs(eventOf(g.eventId))), required: true }, { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true }, { name: 'receiptNo', label: 'Receipt no.' }] }, run: (g, v) => save('registrations', { action: 'pay', id: g.id, ...v }, 'Payment saved') },
        { label: 'Waiver signed', show: g => active(g) && !signed(g), run: g => save('registrations', { action: 'waiver', id: g.id }, 'Waiver saved') },
        { label: 'Print ticket', show: g => ['Registered', 'Checked in'].includes(stage(g)), run: async g => { await printCards([g], eventOf(g.eventId), `Ticket ${text(g.registrationNo)}`); } },
        { label: 'Email ticket', show: g => stage(g) === 'Registered', run: mailTicket },
        { label: 'Cancel registration', tone: 'danger', show: active, ask: { title: 'Cancel this registration', submit: 'Cancel registration', fields: REASON }, run: async (g, v) => {
          const r = await save('registrations', { action: 'cancel', id: g.id, reason: v?.reason });
          const moved = Array.isArray(r.data?.moved) ? r.data.moved as string[] : [];
          return r.error ? r : { message: moved.length ? `Cancelled. ${moved.join(', ')} moved up from the waitlist, please tell them` : 'Registration cancelled' };
        } },
      ],
      bulkActions: [{ label: 'Print badges', icon: 'printer', applies: g => ['Registered', 'Checked in'].includes(stage(g)), run: async list => {
        const groups = labelsOf(data.events.filter(e => list.some(g => g.eventId === e.id)), e => text(e.title));
        if (groups.all.length > 1) { say('Choose guests of one event to print their badges together.'); return; }
        await printCards(list, eventOf(list[0]?.eventId), 'Badges');
      } }],
      ...page.extras(),
      more: g => [['Phone', text(g.contactNumber) || '—'], ['Email', text(g.email) || '—'], ['Waiver signed', signed(g) ? 'Yes' : 'No'], ['Medical note', text(g.medical) || '—'], ['Still to pay', unpaid(g) ? money(unpaid(g)) : 'Nothing'],
        ...(g.paidMethod ? [['Paid by', [g.paidMethod, g.receiptNo].map(text).filter(Boolean).join(' · ')] as [string, string]] : []), ...(g.slotId ? [['Time slot', (s => s ? slotName(s) : '—')(data.slots.find(s => s.id === g.slotId))] as [string, string]] : []),
        ...(g.cancelReason ? [['Cancelled because', text(g.cancelReason)] as [string, string]] : []), ['Added by', person(g.createdBy)]],
    };
  }, [page, data, today, save, events, eventOf, eventName, runs, person, ask, say]);

  return <ProtoV2 label="Registrations and check-in"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} />{gate ? <CheckIn page={page} onClose={() => setGate(false)} /> : null}{node}</ProtoV2>;
}
