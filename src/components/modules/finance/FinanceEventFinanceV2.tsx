'use client';

import { useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { EventFinanceDetail, QUEUES, endpoint, useEventFinance, type EventRow } from '@/components/modules/EventFinance';
import { Button } from '@/components/ui/FAC360Buttons';

/*
 * Finance · Event Finance — the approved design for the events list and its
 * Finance queues (awaiting review, budget release, settlement checks,
 * approved budgets, closure, closed), with the same figures from the server.
 * Opening an event shows the event's finance workspace exactly as before
 * (EventFinanceDetail: allocation, LPOs, bills, cash advances, settlement and
 * closure), so every one of its steps and role checks is unchanged. The old
 * list stays at ?legacy.
 */

const money = (n: number) => 'AED ' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const QUEUE_TABS = QUEUES.filter(q => q.id !== 'all');
const TONE: Record<string, Tone> = {
  'Awaiting Finance review': 'at', 'Awaiting budget release': 'at', 'Pending settlement checks': 'cr',
  'Approved budgets': 'ok', 'Awaiting financial closure': 'in', Closed: 'nu', 'Not in a Finance queue': 'nu',
};

export default function FinanceEventFinanceV2() {
  const [selected, setSelected] = useState<EventRow>();
  const { data, error, refresh } = useEventFinance<{ events: EventRow[] }>(endpoint);
  const rows = useMemo(() => data?.events ?? [], [data]);

  const config = useMemo<PageConfig<EventRow>>(() => {
    /* An event can sit in more than one queue; its stage is the first that fits, in desk order. */
    const queueOf = (e: EventRow) => QUEUE_TABS.find(q => q.test(e))?.label ?? 'Not in a Finance queue';
    return {
      title: 'Event Finance',
      purpose: 'Finance · event budgets, LPOs, cash advances and settlement',
      crumb: 'Event Finance',
      home: { label: 'Finance', href: '/finance' },
      icon: 'flag',
      idOf: e => e.id,
      refOf: e => e.title,
      detailTitle: e => e.title,
      statusOf: queueOf,
      stageOf: queueOf,
      statusTone: TONE,
      searchText: e => [e.title, e.coordinator, e.status, queueOf(e)].join(' '),
      emptyText: data ? 'No events found' : error ? 'Events unavailable' : 'Loading events…',
      listTitle: 'All events',
      listSub: 'Click an event, then open its finance workspace',
      columns: [
        { key: 'event', label: 'Event', value: e => e.title },
        { key: 'coordinator', label: 'Coordinator', kind: 'person', value: e => e.coordinator || '—' },
        { key: 'date', label: 'Date', kind: 'date', value: e => e.date || '—' },
        { key: 'budget', label: 'Total budget', kind: 'money', value: e => money(e.totals.budget) },
        { key: 'actual', label: 'Actual spent', kind: 'money', value: e => money(e.totals.actual) },
        { key: 'committed', label: 'LPO committed', kind: 'money', value: e => money(e.totals.committed) },
        { key: 'available', label: 'Available', kind: 'money', value: e => money(e.totals.available) },
        { key: 'owed', label: 'Still owed', kind: 'money', value: e => e.settlement ? money(e.settlement.outstandingLiability) : '—' },
        { key: 'status', label: 'Finance queue', kind: 'status', value: queueOf, tone: e => TONE[queueOf(e)] ?? 'nu' },
      ],
      kpis: list => {
        const sum = (f: (e: EventRow) => number) => list.reduce((s, e) => s + (Number(f(e)) || 0), 0);
        const count = (id: string) => list.filter(QUEUES.find(q => q.id === id)!.test).length;
        const over = list.filter(e => e.totals.available < 0).length;
        return [
          { label: 'Total budget', value: money(sum(e => e.totals.budget)), note: `${list.length} events`, tone: 'nu', icon: 'wallet', tab: 'All' },
          { label: 'Actual spent', value: money(sum(e => e.totals.actual)), note: `LPO committed ${money(sum(e => e.totals.committed))}`, tone: 'in', icon: 'coins', tab: 'All' },
          { label: 'Awaiting Finance review', value: String(count('review')), note: `${count('release')} awaiting budget release`, tone: count('review') ? 'at' : 'ok', icon: 'inbox', tab: 'Awaiting Finance review' },
          { label: 'Settlement checks', value: String(count('settle')), note: `${count('closure')} awaiting closure`, tone: count('settle') ? 'cr' : 'ok', icon: 'alert', tab: 'Pending settlement checks' },
          { label: 'Over budget', value: String(over), note: 'Available balance below zero', tone: over ? 'cr' : 'ok', icon: 'flag', tab: 'All' },
        ];
      },
      /* Tabs are the old Finance queues; an event shows in every queue it fits, as before. */
      tabs: QUEUE_TABS.map(q => ({ label: q.label, match: (e: EventRow) => q.test(e) })),
      chips: ['Coordinator'],
      dateOf: e => e.date || undefined,
      onRefresh: () => refresh(),
      note: 'A commitment is not an expense and an expense is not a payment: budget, actual spend, LPO commitments and advances are separate figures and are never added together.',
      panels: list => {
        const top = [...list].sort((a, b) => b.totals.budget - a.totals.budget).slice(0, 6);
        return (
          <BarsPanel title="Budget used by event" sub="Actual spent as a share of the budget, %" icon="chart"
            items={top.length ? top.map(e => ({ label: e.title, value: e.totals.budget ? Math.round(e.totals.actual / e.totals.budget * 100) : 0, tone: (e.totals.available < 0 ? 'cr' : e.totals.actual / (e.totals.budget || 1) >= 0.9 ? 'at' : 'ok') as Tone })) : [{ label: 'No events yet', value: 0 }]} />
        );
      },
      rowNotes: e => {
        const notes: { text: string; tone?: Tone }[] = [];
        if (e.totals.available < 0) notes.push({ text: `Over budget by ${money(-e.totals.available)}.`, tone: 'cr' });
        if (e.settlement && !e.settlement.closed && e.settlement.blockers.length) notes.push({ text: `Settlement checks: ${e.settlement.blockers.join('; ')}`, tone: 'at' });
        return notes;
      },
      actions: [
        {
          label: 'Open event finance', tone: 'primary',
          show: () => true,
          fields: [],
          run: e => { setSelected(e); },
        },
      ],
      more: e => [
        ['Coordinator', e.coordinator || '—'], ['Event date', e.date || '—'], ['Event status', e.status || '—'],
        ['Approval stage', e.approvalStage || '—'], ['Field work', e.operationalStatus || '—'], ['Budget allocation', e.allocationStatus || 'Not allocated'],
        ['Total budget', money(e.totals.budget)], ['Actual spent', money(e.totals.actual)], ['LPO committed', money(e.totals.committed)],
        ['Reserved for advances', money(e.totals.reserved)], ['Available balance', money(e.totals.available)],
        ...(e.settlement ? [['Payments made', money(e.settlement.paymentsMade)], ['Budget used', `${e.settlement.utilisation.toFixed(1)}%`], ['Still owed', money(e.settlement.outstandingLiability)]] as [string, string][] : []),
      ],
    };
  }, [data, error, refresh]);

  if (selected) return <>
    <Button type="button" variant="outline-premium" size="sm" onClick={() => { setSelected(undefined); refresh(); }}>Back to all events</Button>
    <h2>{selected.title}</h2>
    <EventFinanceDetail key={selected.id} eventId={selected.id} />
  </>;

  return (
    <ProtoV2 label="Finance event finance">
      <PageV2 config={config} rows={rows} error={error || undefined} />
    </ProtoV2>
  );
}
