'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { openOutOfOffice } from '@/lib/approval-ui';
import { CHAIN, eventStage, num, purchaseChain, quotesOf, requestStage, type Rec } from '@/lib/events-rules';
import { gapText, REASON, text } from '../marketing/useMarketing';
import { average, dayText, daysBetween, goto, iso, money, plural, short, stampText, sum, type Saved } from '../projects/shared';
import { eventDates, HOME, useEvents } from './useEvents';

/*
 * Events · My Approvals (10-Events--approvals.html): one inbox over events,
 * proposals, purchases, budgets and cash advances. Each decision goes to that
 * record's own route, which checks the seat again.
 */

interface Item {
  id: string; recordId: string; ref: string; title: string; type: 'Purchase' | 'Event' | 'Proposal' | 'Budget' | 'Cash advance'; eventId: string; by: string; amount: number; since: string; seat: string; owners: unknown[]; /** Nobody may decide their own record here, administrators included. */ strict?: boolean;
  /** What Approve, Return and Reject send. Without `approve` the decision is made on another page. */
  approve?: () => Promise<Saved>; back?: (reason: string) => Promise<Saved>; reject?: (reason: string) => Promise<Saved>; approveLabel?: string; open?: { label: string; href: string };
  status: 'Waiting' | 'With others' | 'Approved' | 'Returned' | 'Rejected'; blocks: boolean; decidedAt: string; decidedBy: string; reason: string; chain: string; facts: [string, string][];
}
const TONE: Record<string, Tone> = { Waiting: 'at', 'With others': 'in', Approved: 'ok', Returned: 'nu', Rejected: 'cr' };
const chainText = (chain: string[], at: string) => chain.map(seat => chain.indexOf(seat) < chain.indexOf(at) ? `${seat} approved` : seat === at ? `${seat} (waiting)` : seat).join(' → ');
const SEATS: Record<string, string> = { Event: 'Marketing Manager', 'Finance desk': 'Finance Manager' };
const seatName = (seat: string) => SEATS[seat] || seat;
const word = (value: unknown): Item['status'] => /reject/i.test(text(value)) ? 'Rejected' : /return|revis/i.test(text(value)) ? 'Returned' : 'Approved';

export default function ApprovalsV2() {
  const page = useEvents();
  const { data, today, save, sign, money: finances, decides, person, isMe, eventOf, eventName, staff } = page;

  const rows = useMemo<Item[]>(() => {
    const near = (id: unknown) => { const e = eventOf(id); const days = e && iso(e.startDate) ? daysBetween(today, iso(e.startDate)) : 99; return days >= 0 && days <= 7; };
    const list: Item[] = [];
    const wait = (item: Omit<Item, 'id' | 'status' | 'blocks' | 'decidedAt' | 'decidedBy' | 'reason'>) => list.push({
      ...item, id: `${item.type}:${item.recordId}`, status: decides(item.seat, ...item.owners) && !(item.strict && item.owners.some(isMe)) ? 'Waiting' : 'With others', blocks: near(item.eventId), decidedAt: '', decidedBy: '', reason: '',
    });
    const done = (item: Pick<Item, 'recordId' | 'ref' | 'title' | 'type' | 'eventId' | 'by' | 'amount' | 'since' | 'status' | 'decidedAt' | 'decidedBy' | 'reason' | 'chain'>) => list.push({ ...item, id: `done:${item.type}:${item.recordId}:${item.decidedAt}`, seat: '', owners: [], blocks: false, facts: [] });
    const financeHref = (id: unknown) => staff ? `/events/budget?event=${encodeURIComponent(text(id))}&finance=1` : `/finance/event-finance?legacy&event=${encodeURIComponent(text(id))}`;

    data.events.filter(e => eventStage(e) === 'In approval').forEach(e => {
      const atFinance = e.approvalStage === 'Finance Review';
      if (atFinance && data.releases.some(r => r.eventId === e.id && r.status === 'Pending')) return; // Shown as the budget the Main Manager releases.
      const decide = (decision: string, message: string) => (reason = '') => sign('approve', { table: 'events', id: e.id, decision, comments: reason, eventId: e.id, eventTitle: e.title }, message);
      const seat = atFinance ? 'Finance desk' : 'Event';
      wait({
        recordId: text(e.id), ref: text(e.eventNo || e.id), title: `${text(e.title)} event`, type: 'Event', eventId: text(e.id), by: text(e.createdBy || e.eventManager), amount: num(e.budget), since: text(e.submittedAt || e.updatedDate || e.createdDate), seat, owners: atFinance ? [] : [e.createdBy, e.owner], strict: true,
        chain: chainText(CHAIN, seatName(seat)), facts: [['Dates', eventDates(e)], ['Venue', text(e.venue) || '—'], ['Lead', person(e.eventManager)], ['Purpose', text(e.objectives || e.description) || '—']],
        ...(atFinance ? { open: { label: 'Prepare the budget', href: financeHref(e.id) } } : { approve: decide('Approved', 'Event approved. Finance prepares the budget'), back: decide('Returned for Revision', 'Returned'), reject: decide('Rejected', 'Rejected') }),
      });
    });
    data.requests.filter(r => staff && ['Submitted', 'Under review'].includes(requestStage(r))).forEach(r => {
      const decide = (decision: string, message: string) => (reason = '') => sign('approve', { table: 'event_requests', id: r.id, decision, comments: reason, eventTitle: r.title }, message);
      wait({
        recordId: text(r.id), ref: text(r.requestNo || r.id), title: text(r.title), type: 'Proposal', eventId: '', by: text(r.requestedBy || r.createdBy), amount: num(r.estimatedBudget), since: text(r.submittedAt || r.createdDate), seat: 'Marketing Manager', owners: [r.createdBy, r.requestedBy], strict: true, chain: 'Marketing Manager (waiting)',
        approve: decide('Approved', 'Proposal approved'), back: decide('Returned for Revision', 'Returned'), reject: decide('Rejected', 'Rejected'), facts: [['Department', text(r.dept) || '—'], ['Proposed date', dayText(r.preferredDate)], ['People', text(r.expectedAttendees) || '—'], ['Purpose', text(r.description) || '—']],
      });
    });
    data.purchases.filter(p => !p.direct && p.stored === 'Waiting approval').forEach(p => {
      const send = (action: string, message: string) => (reason = '') => save('purchases', { action, id: p.id, reason }, message);
      const chain = Array.isArray(p.chain) && p.chain.length ? p.chain as string[] : purchaseChain(num(p.amount), data.settings);
      wait({
        recordId: text(p.id), ref: text(p.ref || p.id), title: `${text(p.item)} · ${eventName(p)}`, type: 'Purchase', eventId: text(p.eventId), by: text(p.createdBy), amount: num(p.amount), since: text(p.waitingSince || p.createdAt), seat: text(p.waitingFor) || 'Marketing Manager', owners: [p.createdBy, ...(Array.isArray(p.signed) ? p.signed : [])], chain: chainText(chain, text(p.waitingFor)),
        approve: send('approve', 'Approved'), back: send('return', 'Returned'), reject: send('reject', 'Rejected'), facts: [['Vendor', text(p.chosen) || '—'], ['Quotes', quotesOf(p).map(q => `${q.vendor} ${money(q.amount)}`).join('; ') || '—'], ['Why this vendor', text(p.why) || '—']],
      });
    });
    data.budgetRequests.forEach(b => {
      if (b.status === 'Waiting approval') {
        const send = (action: string, message: string) => (reason = '') => save('budget', { action, id: b.id, reason }, message);
        wait({ recordId: text(b.id), ref: text(b.ref || b.id), title: `Extra budget · ${eventName(b)}`, type: 'Budget', eventId: text(b.eventId), by: text(b.createdBy), amount: num(b.amount), since: text(b.waitingSince), seat: text(b.waitingFor) || 'Marketing Manager', owners: [b.createdBy], chain: chainText(CHAIN, 'Marketing Manager'),
          approve: send('approve', 'Approved. Finance prepares the new budget'), back: send('return', 'Returned'), reject: send('reject', 'Rejected'), facts: [['Used for', text(b.split) || '—'], ['Reason', text(b.reason) || '—']] });
      } else if (b.status === 'Approved' && !data.releases.some(r => r.eventId === b.eventId && text(r.createdDate) > text(b.decidedAt))) {
        wait({ recordId: text(b.id), ref: text(b.ref || b.id), title: `Extra budget · ${eventName(b)}`, type: 'Budget', eventId: text(b.eventId), by: text(b.createdBy), amount: num(b.amount), since: text(b.decidedAt), seat: 'Finance desk', owners: [], chain: chainText(CHAIN, 'Finance Manager'), open: { label: 'Prepare the budget', href: financeHref(b.eventId) }, facts: [['Used for', text(b.split) || '—'], ['Reason', text(b.reason) || '—']] });
      }
    });
    data.releases.forEach(r => {
      const item = { recordId: text(r.id), ref: `${text(eventOf(r.eventId)?.eventNo) || text(r.eventId)} · v${text(r.no) || '1'}`, title: `Budget · ${eventName(r)}`, type: 'Budget' as const, eventId: text(r.eventId), by: text(r.createdBy), amount: num(r.amount), since: text(r.createdDate) };
      if (r.status === 'Pending') wait({ ...item, seat: 'Main Manager', owners: [r.createdBy], chain: chainText(CHAIN, 'Main Manager'), approveLabel: 'Release budget',
        approve: () => finances({ action: 'releaseAllocation', eventId: r.eventId }, 'Budget released'), back: reason => finances({ action: 'returnAllocation', eventId: r.eventId, reason }, 'Returned to Finance'),
        facts: [['For LPOs', money(num(r.lpo))], ['For cash advances', money(num(r.advance))], ['Finance note', text(r.remarks) || '—']] });
      else if (r.reviewDate) done({ ...item, status: word(r.status), decidedAt: text(r.reviewDate), decidedBy: person(r.reviewedBy), reason: text(r.reason), chain: 'Main Manager' });
    });
    data.advances.forEach(a => {
      const item = { recordId: text(a.id), ref: text(a.ref), title: `Cash advance · ${eventName(a)}`, type: 'Cash advance' as const, eventId: text(a.eventId), by: text(a.requester), amount: num(a.amount), since: text(a.date) };
      const send = (action: string, message: string) => (reason = '') => finances({ action, eventId: a.eventId, advanceId: a.id, reason }, message);
      const chain = ['Finance Manager', 'Main Manager'];
      if (['Requested', 'Verified'].includes(text(a.status))) {
        const first = a.status === 'Requested';
        wait({ ...item, seat: first ? 'Finance desk' : 'Main Manager', owners: [a.requester], strict: true, chain: chainText(chain, first ? 'Finance Manager' : 'Main Manager'), approveLabel: first ? 'Verify' : 'Approve', approve: first ? send('verify', 'Verified. The Main Manager approves next') : send('approve', 'Advance approved'), reject: send('rejectAdvance', 'Rejected'), facts: [['Purpose', text(a.purpose) || '—']] });
      } else if (a.decisionDate) done({ ...item, status: word(a.status), decidedAt: text(a.decisionDate), decidedBy: person(a.decisionBy), reason: text(a.reason), chain: 'Finance Manager → Main Manager' });
    });
    // The newest decision of each event, proposal, purchase and budget request.
    const open = new Set(list.filter(r => !r.decidedAt).map(r => r.recordId));
    const seen = new Set<string>();
    const past = [
      ...data.decisions.map(d => ({ recordId: text(d.refId), eventId: text(d.eventId), title: text(d.title), type: (text(d.type) || 'Purchase') as Item['type'], amount: num(d.amount), by: text(d.requester), stage: text(d.stage), decision: d.decision, at: text(d.date), who: text(d.actor), reason: text(d.reason) })),
      ...data.approvals.filter(a => a.eventId && eventOf(a.eventId)).map(a => { const e = eventOf(a.eventId)!; return { recordId: text(a.eventId), eventId: text(a.eventId), title: `${text(e.title)} event`, type: 'Event' as const, amount: num(e.budget), by: text(e.createdBy), stage: 'Marketing Manager', decision: a.decision, at: text(a.timestamp), who: text(a.approver), reason: text(a.comments) }; }),
      ...data.requests.filter(r => staff && r.reviewedDate).map(r => ({ recordId: text(r.id), eventId: text(r.convertedEventId), title: text(r.title), type: 'Proposal' as const, amount: num(r.estimatedBudget), by: text(r.requestedBy), stage: 'Marketing Manager', decision: r.decision, at: text(r.reviewedDate), who: text(r.reviewedBy), reason: text(r.comments) })),
    ].sort((a, b) => b.at.localeCompare(a.at));
    past.forEach(p => {
      if (open.has(p.recordId) || seen.has(p.recordId)) return;
      seen.add(p.recordId);
      const source: Rec | undefined = data.purchases.find(x => x.id === p.recordId) || data.budgetRequests.find(x => x.id === p.recordId) || data.requests.find(x => x.id === p.recordId) || eventOf(p.recordId);
      done({ ...p, ref: text(source?.ref || source?.requestNo || source?.eventNo || p.recordId), since: text(source?.submittedAt || source?.createdAt), status: word(p.decision), decidedAt: p.at, decidedBy: person(p.who), chain: p.stage });
    });
    return list.sort((a, b) => Number(!!a.decidedAt) - Number(!!b.decidedAt) || (a.decidedAt ? b.decidedAt.localeCompare(a.decidedAt) : Number(b.blocks) - Number(a.blocks) || a.since.localeCompare(b.since)));
  }, [data, today, save, sign, finances, decides, person, isMe, eventOf, eventName, staff]);

  const config = useMemo<PageConfig<Item>>(() => {
    const mine = (r: Item) => r.status === 'Waiting';
    const open = (r: Item) => !r.decidedAt;
    const waited = (r: Item) => !open(r) ? '—' : `${r.since ? gapText(r.since) : '—'}${r.blocks ? ' · event within 7 days' : ''}`;
    const others = rows.some(r => r.status === 'With others');
    return {
      title: 'My Approvals', purpose: 'Events · events, purchases, budgets and cash advances waiting for a decision', crumb: 'My Approvals', home: HOME, icon: 'checks', titleFirst: true, onRefresh: page.reload,
      idOf: r => r.id, detailRef: r => r.ref, detailTitle: r => r.title, statusOf: r => r.status, statusTone: TONE, dateOf: r => iso(r.decidedAt || r.since),
      searchText: r => [r.title, r.ref, r.type, person(r.by), eventName({ eventId: r.eventId })].join(' '), listTitle: 'Waiting for my decision', emptyText: 'Nothing is waiting for a decision.',
      columns: [
        { key: 'title', label: 'Request' }, { key: 'ref', label: 'Ref', kind: 'ref' }, { key: 'type', label: 'Type' }, { key: 'event', label: 'Event', value: r => r.eventId ? eventName({ eventId: r.eventId }) : '—' }, { key: 'by', label: 'From', kind: 'person', value: r => person(r.by) },
        { key: 'amount', label: 'Amount', kind: 'money' }, { key: 'waiting', label: 'Waiting', value: waited }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const me = list.filter(mine);
        const first = [...me].filter(r => r.since).sort((a, b) => a.since.localeCompare(b.since))[0];
        const blocking = me.filter(r => r.blocks);
        const events = me.filter(r => r.type === 'Event');
        const week = list.filter(r => r.decidedAt && daysBetween(iso(r.decidedAt), today) < 7);
        const hours = week.filter(r => r.since).map(r => (Date.parse(r.decidedAt) - Date.parse(r.since)) / 3600000).filter(n => Number.isFinite(n) && n >= 0);
        const back = list.filter(r => r.status === 'Returned');
        return [
          { label: 'Waiting on me', value: String(me.length), note: first ? `Oldest ${gapText(first.since)}` : 'Nothing waiting', tone: me.length ? 'at' : 'ok', icon: 'inbox', tab: 'Waiting' },
          { label: 'Blocking a task', value: String(blocking.length), note: blocking[0] ? `${blocking[0].title}, event within 7 days` : 'No event is held up', tone: blocking.length ? 'cr' : 'ok', icon: 'alert' },
          { label: 'Value waiting', value: short(sum(me, r => r.amount)), note: plural(me.length, 'request'), tone: 'nu', icon: 'coins' },
          { label: 'Events to approve', value: String(events.length), note: events.slice(0, 2).map(r => r.title.replace(/ event$/, '')).join(', ') || 'None', tone: events.length ? 'at' : 'ok', icon: 'cal' },
          { label: 'Decided this week', value: String(week.length), note: hours.length ? `Average ${average(hours) < 48 ? plural(Math.max(1, Math.round(average(hours))), 'hour') : `${Math.round(average(hours) / 24)} days`}` : 'None yet', tone: week.length ? 'ok' : 'nu', icon: 'check' },
          { label: 'Returned', value: String(back.length), note: back[0]?.title || 'None returned', tone: back.length ? 'at' : 'nu', icon: 'undo', tab: 'Returned' },
        ];
      },
      tabs: ['Waiting', ...(others ? ['With others'] : []), 'Approved', 'Returned', 'Rejected'].map(label => ({ label, match: (r: Item) => r.status === label })),
      filters: [{ key: 'type', label: 'Type', value: r => r.type }, { key: 'event', label: 'Event', value: r => r.eventId ? eventName({ eventId: r.eventId }) : '' }],
      note: <><b>Approval chain for events:</b> {CHAIN.join(' → ')}. Items that block an event within 7 days are at the top.</>,
      flow: ['Submitted', ...CHAIN, 'Approved'], flowStage: r => r.status === 'Approved' ? 'Approved' : open(r) ? seatName(r.seat) : 'Submitted',
      extraButtons: [{ label: 'Out of office', icon: 'users', run: () => openOutOfOffice() }],
      actions: [
        { label: 'Verify', tone: 'primary', show: r => mine(r) && r.approveLabel === 'Verify', run: r => r.approve?.() },
        { label: 'Release budget', tone: 'primary', show: r => mine(r) && r.approveLabel === 'Release budget', run: r => r.approve?.() },
        { label: 'Approve', tone: 'primary', show: r => mine(r) && !!r.approve && (!r.approveLabel || r.approveLabel === 'Approve'), run: r => r.approve?.() },
        { label: 'Prepare the budget', tone: 'primary', show: r => mine(r) && !!r.open, run: r => { if (r.open) goto(r.open.href); } },
        { label: 'Return', show: r => mine(r) && !!r.back, ask: { title: 'Return for changes', submit: 'Return', fields: REASON }, run: (r, v) => r.back?.(v?.reason || '') },
        { label: 'Reject', tone: 'danger', show: r => mine(r) && !!r.reject, ask: { title: 'Reject', submit: 'Reject', fields: REASON }, run: (r, v) => r.reject?.(v?.reason || '') },
        { label: 'Open event', show: r => staff && !!r.eventId, run: r => goto(`/events/workspace?event=${encodeURIComponent(r.eventId)}`) },
      ],
      documents: r => page.extras().documents({ id: r.recordId }),
      history: r => page.extras().history({ id: r.recordId }),
      more: r => [
        ['Approval chain', r.chain || '—'], ...r.facts, ...(r.status === 'With others' ? [['Waiting for', seatName(r.seat)] as [string, string]] : []),
        ...(r.decidedAt ? [['Decided by', `${r.decidedBy} · ${stampText(r.decidedAt)}`] as [string, string]] : []), ...(r.reason ? [['Reason given', r.reason] as [string, string]] : []),
      ],
    };
  }, [page, rows, today, person, eventName, staff]);

  return <ProtoV2 label="Events approvals"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
