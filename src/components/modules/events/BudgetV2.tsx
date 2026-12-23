'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { checkedIn, deliverablesOf, eventStage, forecastOf, isRunning, moneyStatus, num, partyOf, placesTaken, SPLIT, SPONSOR_TIERS, usedShare, type EventMoney, type Rec } from '@/lib/events-rules';
import { labelsOf, percent, text } from '../marketing/useMarketing';
import { Bars, dayText, goto, iso, money, Panel, plural, short, Steps, sum } from '../projects/shared';
import { eventDates, HOME, PanelButtons, useAsk, useEvents } from './useEvents';

/*
 * Events · Budget & Sponsors (10-Events--budget.html). Every figure comes from
 * Finance's own event ledger; allocations, advances, bills and LPOs are handled
 * in Event Finance, which this page opens for one event.
 */

const TONE: Record<string, Tone> = { 'On track': 'ok', Watch: 'at', 'Over budget': 'cr', Closed: 'nu' };
const NONE: EventMoney = { eventId: '', budget: 0, allocated: false, released: false, waitingRelease: false, closed: false, spent: 0, committed: 0, reserved: 0, available: 0, lpoFree: 0, open: 0, blockers: [] };

export default function BudgetV2() {
  const page = useEvents();
  const { data, today, year, save, events, eventOf, moneyOf, runs, mayChange, person } = page;
  const { ask, node } = useAsk();
  const rows = useMemo(() => data.events.filter(e => eventStage(e) !== 'Cancelled').sort((a, b) => iso(b.startDate).localeCompare(iso(a.startDate))), [data.events]);

  const config = useMemo<PageConfig<Rec>>(() => {
    const m = (e: Rec) => moneyOf(e.id) || NONE;
    const stage = (e: Rec) => moneyStatus(m(e));
    const deals = (e: Rec) => data.sponsorships.filter(s => s.eventId === e.id);
    const guests = (e: Rec) => data.attendees.filter(g => g.eventId === e.id);
    const sponsors = (e: Rec) => sum(deals(e), s => num(s.cashContribution));
    const tickets = (e: Rec) => sum(guests(e), g => num(g.paidAmount));
    const came = (e: Rec) => sum(guests(e).filter(checkedIn), partyOf) || placesTaken(guests(e));
    const each = (e: Rec) => came(e) && m(e).spent ? m(e).spent / came(e) : 0;
    const forecast = (e: Rec) => {
      const x = m(e);
      if (x.closed) return `Final ${short(x.spent)}`;
      if (!x.budget) return forecastOf(x) ? `${short(forecastOf(x))} · no budget` : '—';
      const over = forecastOf(x) / x.budget - 1;
      return `${short(forecastOf(x))} · ${over > 0 ? `${Math.max(1, Math.round(over * 100))}% over` : 'on budget'}`;
    };
    const waiting = (e: Rec) => data.budgetRequests.find(r => r.eventId === e.id && r.status === 'Waiting approval');
    const where = (e: Rec) => waiting(e) ? 'Marketing Manager' : m(e).waitingRelease ? 'Main Manager' : m(e).released ? 'Allocated' : e.approvalStage === 'Finance Review' ? 'Finance Manager' : '';
    const dealName = (s: Rec) => `${text(s.sponsorName)} · ${events.label(s.eventId)}`;
    const running = page.eventLabels(['Approved', 'Live']).filter(label => runs(eventOf(events.id(label))));
    const requestFields: PageConfig<Rec>['form'] = {
      title: 'Request budget', submit: 'Send for approval', flowNote: 'Requested → Marketing Manager → Finance Manager → Main Manager → Allocated',
      sections: [{ legend: 'Budget', fields: [{ name: 'event', label: 'Event', kind: 'select', options: running, required: true, wide: true }, { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true }, { name: 'split', label: 'Split', kind: 'select', options: SPLIT, required: true }, { name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true }] }],
      hint: v => { const x = moneyOf(events.id(v.event)); return x ? <p className="fnote">Budget now {money(x.budget)}, {money(Math.max(0, x.available))} still free.</p> : running.length ? null : <p className="fnote">Extra budget is for an approved event that you run. The first budget is approved with the event itself.</p>; },
      onSubmit: v => save('budget', { action: 'request', ...v, eventId: events.id(v.event) }, 'Budget request sent'),
    };
    const promised = data.sponsorships.flatMap(s => deliverablesOf(s).map((d, index) => ({ ...d, index, deal: s })));
    return {
      title: 'Budget & Sponsors', purpose: 'Events · what each event may spend, has spent and brings in', crumb: 'Budget & Sponsors', home: HOME, icon: 'wallet', titleFirst: true, onRefresh: page.reload,
      idOf: e => text(e.id), detailRef: e => text(e.eventNo || e.id), detailTitle: e => text(e.title), statusOf: stage, statusTone: TONE, dateOf: e => iso(e.startDate),
      searchText: e => [e.title, e.eventNo, ...deals(e).map(s => s.sponsorName)].join(' '), listTitle: 'Budget by event', emptyText: 'No events yet.',
      columns: [
        { key: 'title', label: 'Event' }, { key: 'budget', label: 'Budget', kind: 'money', value: e => money(m(e).budget) }, { key: 'committed', label: 'Committed', kind: 'money', value: e => money(m(e).committed) }, { key: 'spent', label: 'Spent', kind: 'money', value: e => money(m(e).spent) },
        { key: 'sponsors', label: 'Sponsors', kind: 'money', value: e => money(sponsors(e)) }, { key: 'tickets', label: 'Tickets', kind: 'money', value: e => money(tickets(e)) }, { key: 'used', label: 'Used', kind: 'progress', value: e => `${Math.round(usedShare(m(e)) * 100)}%` },
        { key: 'forecast', label: 'Forecast', value: forecast }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const now = list.filter(e => iso(e.startDate).startsWith(year));
        const [budget, spent] = [sum(now, e => m(e).budget), sum(now, e => m(e).spent)];
        const over = list.filter(e => !m(e).closed && stage(e) === 'Over budget');
        const cash = sum(now, sponsors);
        const pending = data.sponsorships.filter(s => num(s.proposedContribution) > num(s.cashContribution)).length;
        const sold = sum(now, tickets);
        const counted = now.filter(each);
        const people = sum(counted, came);
        return [
          { label: 'Total budget', value: short(budget), note: `${year} events`, tone: 'in', icon: 'wallet' },
          { label: 'Spent so far', value: short(spent), note: budget ? `${percent(spent, budget)} of budget` : 'No budget yet', tone: spent > budget ? 'cr' : 'ok', icon: 'coins' },
          { label: 'Forecast over', value: plural(over.length, 'event'), note: over.slice(0, 2).map(e => text(e.title)).join(', ') || 'None over budget', tone: over.length ? 'cr' : 'ok', icon: 'alert', tab: 'Over budget' },
          { label: 'Sponsor income', value: short(cash), note: data.sponsorships.length ? `${plural(new Set(data.sponsorships.map(s => s.sponsorId)).size, 'sponsor')} · ${pending} pending` : 'No sponsor yet', tone: cash ? 'ok' : 'nu', icon: 'award' },
          { label: 'Ticket income', value: short(sold), note: year, tone: sold ? 'ok' : 'nu', icon: 'ticket' },
          { label: 'Cost per person', value: people ? money(sum(counted, e => m(e).spent) / people) : '—', note: people ? `Average of ${plural(counted.length, 'event')}` : 'Needs guests and spending', tone: 'nu', icon: 'user' },
        ];
      },
      tabs: Object.keys(TONE).map(label => ({ label, match: e => stage(e) === label })),
      filters: [{ key: 'event', label: 'Event', value: e => text(e.title) }],
      panels: () => {
        const list = [...promised].sort((a, b) => Number(!!a.done) - Number(!!b.done) || text(a.due).localeCompare(text(b.due))).slice(0, 8);
        const names = labelsOf(promised.map((p, i) => ({ id: String(i), ref: String(i + 1) })), r => { const p = promised[Number(r.id)]; return `${text(p.deal.sponsorName)}: ${p.text}${p.done ? ' (done)' : ''}`; });
        const owing = labelsOf(data.sponsorships.filter(s => num(s.proposedContribution) > num(s.cashContribution)), dealName);
        const removable = labelsOf(data.sponsorships.filter(s => !num(s.cashContribution) && mayChange(s)), dealName);
        const top = rows.filter(e => m(e).spent || m(e).budget).sort((a, b) => m(b).spent - m(a).spent).slice(0, 5);
        const most = Math.max(1, ...top.map(e => m(e).spent));
        return <>
          <Panel title="Sponsor deliverables" sub="What we promised sponsors" icon="award">
            {list.length ? <Steps items={list.map((p, i) => ({ key: String(i), date: p.done ? 'Done' : p.due ? dayText(p.due, false) : 'No date', text: `${text(p.deal.sponsorName)} · ${p.text}`, tone: p.done ? 'ok' : p.due && p.due < today ? 'cr' : 'at' }))} /> : <p className="muted">{data.sponsorships.length ? 'No promises written down.' : 'No sponsors yet. Start with Add sponsor.'}</p>}
            <PanelButtons items={[
              ...(names.all.length ? [{ label: 'Update a promise', run: () => ask({ title: 'Update a promise', submit: 'Change', note: 'An open promise is marked done. A done one is opened again.', fields: [{ name: 'item', label: 'Promise', kind: 'select' as const, options: names.all, required: true }], onSave: v => { const p = promised[Number(names.id(v.item))]; return save('budget', { action: 'deliverable', sponsorshipId: p.deal.id, index: p.index }, 'Promise changed'); } }) }] : []),
              ...(owing.all.length ? [{ label: 'Money received', run: () => ask({ title: 'Sponsor money received', submit: 'Save', note: 'This records the income for the event. Finance posts it from the receipt.', fields: [{ name: 'deal', label: 'Sponsor', kind: 'select' as const, options: owing.all, required: true }, { name: 'amount', label: 'Amount (AED)', kind: 'money' as const, required: true }, { name: 'receiptNo', label: 'Receipt no.' }], onSave: v => save('budget', { action: 'received', sponsorshipId: owing.id(v.deal), amount: v.amount, receiptNo: v.receiptNo }, 'Payment saved') }) }] : []),
              ...(removable.all.length ? [{ label: 'Remove a sponsor', run: () => ask({ title: 'Remove a sponsor', submit: 'Remove', note: 'Only a sponsor who has not paid yet can be removed.', fields: [{ name: 'deal', label: 'Sponsor', kind: 'select' as const, options: removable.all, required: true }], onSave: v => save('budget', { action: 'sponsor-remove', sponsorshipId: removable.id(v.deal) }, 'Sponsor removed') }) }] : []),
            ]} />
          </Panel>
          <Panel title="Budget vs spend · top events" sub="Spent of the budget" icon="chart" empty={!top.length && 'No event has a budget or spending yet.'}>
            <Bars items={top.map(e => ({ key: text(e.id), label: text(e.title), share: m(e).spent / most, text: `${short(m(e).spent)} of ${short(m(e).budget)}`, tone: TONE[stage(e)] }))} />
          </Panel>
        </>;
      },
      flow: ['Requested', 'Marketing Manager', 'Finance Manager', 'Main Manager', 'Allocated'], flowStage: where,
      extraButtons: [{ label: 'Add sponsor', icon: 'award', form: {
        title: 'Add sponsor', submit: 'Add sponsor', onSubmit: v => save('budget', { action: 'sponsor', ...v, eventId: events.id(v.event) }, 'Sponsor added'),
        sections: [{ legend: 'Sponsor', fields: [{ name: 'event', label: 'Event', kind: 'select', options: page.eventLabels(), required: true }, { name: 'name', label: 'Sponsor', required: true }, { name: 'tier', label: 'Level', kind: 'select', options: SPONSOR_TIERS, required: true }, { name: 'cash', label: 'Cash promised (AED)', kind: 'money' }, { name: 'inKind', label: 'Goods or services, value (AED)', kind: 'money' }, { name: 'contact', label: 'Contact person' }, { name: 'email', label: 'Email' }, { name: 'due', label: 'Promises due', kind: 'date' }, { name: 'deliverables', label: 'What we promise (one on each line)', kind: 'textarea', wide: true }, { name: 'files', label: 'Agreement', kind: 'file', wide: true }] }],
      } }],
      createLabel: 'Request budget', onCreate: () => undefined, form: requestFields,
      actions: [
        { label: 'Open event finance', tone: 'primary', run: e => goto(`/events/budget?event=${encodeURIComponent(text(e.id))}&finance=1`) },
        { label: 'Request more budget', show: e => isRunning(e) && runs(e) && !waiting(e) && !m(e).closed, ask: { title: 'Request more budget', submit: 'Send for approval', fields: [{ name: 'amount', label: 'Amount (AED)', kind: 'money', required: true }, { name: 'split', label: 'Split', kind: 'select', options: SPLIT, required: true }, { name: 'reason', label: 'Reason', kind: 'textarea', required: true }] }, run: (e, v) => save('budget', { action: 'request', eventId: e.id, ...v }, 'Budget request sent') },
        { label: 'Open workspace', run: e => goto(`/events/workspace?event=${encodeURIComponent(text(e.id))}`) },
      ],
      ...page.extras(),
      more: e => [
        ['Dates', eventDates(e)], ['Free', money(Math.max(0, m(e).available))], ['Asked for, not decided', money(m(e).open + m(e).reserved)], ['Cost per person', each(e) ? money(each(e)) : '—'],
        ['Sponsor details', deals(e).map(s => `${text(s.sponsorName)} · ${text(s.tier)} · ${short(num(s.proposedContribution))}${num(s.inKindContribution) ? ` + ${short(num(s.inKindContribution))} in goods` : ''} · ${short(num(s.cashContribution))} received`).join('; ') || 'None'],
        ...data.budgetRequests.filter(r => r.eventId === e.id).slice(0, 4).map((r): [string, string] => [`Request ${text(r.ref)}`, `${money(num(r.amount))} · ${text(r.status)} · ${text(r.reason)} · ${person(r.createdBy)}`]),
        ...(m(e).blockers.length && !m(e).closed ? [['Before it can close', m(e).blockers.join('; ')] as [string, string]] : []),
      ],
    };
  }, [page, rows, data, today, year, save, events, eventOf, moneyOf, runs, mayChange, person, ask]);

  return <ProtoV2 label="Budget and sponsors"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} />{node}</ProtoV2>;
}
