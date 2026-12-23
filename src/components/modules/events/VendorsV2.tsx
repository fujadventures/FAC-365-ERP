'use client';

import { useMemo, useState } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { cheapest, eventStage, num, purchaseChain, quotesOf, SERVICES, type Rec } from '@/lib/events-rules';
import { agoDays, labelsOf, percent, REASON, text } from '../marketing/useMarketing';
import { average, Bars, dayText, Facts, goto, iso, money, Panel, plural, short, sum, type Saved, type Values } from '../projects/shared';
import { HOME, PanelButtons, useAsk, useEvents, Window } from './useEvents';

/*
 * Events · Vendors & Purchasing (10-Events--vendors.html). Quotes and approval
 * are kept here; the LPO, the invoice and the payment belong to Finance, so an
 * approved purchase is sent on through Event Finance.
 */

const TONE: Record<string, Tone> = { 'Quotes requested': 'nu', 'Waiting approval': 'at', 'LPO issued': 'in', Invoiced: 'in', Settled: 'ok', Rejected: 'cr' };
const finance = (id: unknown) => goto(`/events/budget?event=${encodeURIComponent(text(id))}&finance=1`);
const markOf = (r: Rec) => (num(r.onTime) + num(r.quality) + num(r.value)) / 3;
const same = (a: unknown, b: unknown) => text(a).toLowerCase() === text(b).toLowerCase();

function Compare({ row, onClose, ratingOf }: { row: Rec; onClose: () => void; ratingOf: (vendor: string) => string }) {
  const quotes = [...quotesOf(row)].sort((a, b) => a.amount - b.amount);
  return (
    <Window title={`Quotes · ${text(row.item)}`} onClose={onClose} wide>
      <div className="tw"><table className="t">
        <thead><tr><th>Vendor</th><th className="r">Amount</th><th className="r">Above the cheapest</th><th>Rating</th><th>Choice</th></tr></thead>
        <tbody>{quotes.map(q => <tr key={q.vendor}><td className="b">{q.vendor}</td><td className="r">{money(q.amount)}</td><td className="r">{q.amount > quotes[0].amount ? `+${percent(q.amount - quotes[0].amount, quotes[0].amount)}` : 'Cheapest'}</td><td>{ratingOf(q.vendor)}</td><td>{q.vendor === row.chosen ? <span className="pill ok">Chosen</span> : '—'}</td></tr>)}</tbody>
      </table></div>
      {quotes.length < 3 ? <p className="fnote">{plural(3 - quotes.length, 'more quote')} needed for the 3-quote rule.</p> : null}
      {text(row.why) ? <p className="fnote">Why this vendor: {text(row.why)}</p> : null}
    </Window>
  );
}

export default function VendorsV2() {
  const page = useEvents();
  const { data, today, year, save, money: finances, events, eventOf, eventName, mayChange, coordinates, decides, person, moneyOf } = page;
  const { ask, node } = useAsk();
  const [compared, setCompared] = useState<Rec | null>(null);
  const rows = useMemo(() => [...data.purchases].sort((a, b) => text(b.createdAt).localeCompare(text(a.createdAt))), [data.purchases]);

  const config = useMemo<PageConfig<Rec>>(() => {
    const vendorNames = [...new Set([...data.vendors.map(v => text(v.name)), ...data.purchases.map(p => text(p.chosen))].filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const ratings = (vendor: string) => data.ratings.filter(r => same(r.vendor, vendor));
    const score = (vendor: string) => ratings(vendor).length ? average(ratings(vendor).map(markOf)) : num(data.vendors.find(v => same(v.name, vendor))?.performanceRating);
    const ratingOf = (vendor: string) => score(vendor) ? `${score(vendor).toFixed(1)} / 5` : 'Not rated';
    const rowTitle = (p: Rec) => text(p.item);
    const mine = (p: Rec) => !p.direct && ['Draft', 'Returned'].includes(text(p.stored)) && mayChange(p);
    const quoteText = (p: Rec) => p.direct ? '—' : `${quotesOf(p).length} of 3`;
    const best = (p: Rec) => { const low = cheapest(p); return !low || !text(p.chosen) ? '—' : num(p.amount) <= low.amount ? 'Yes' : `No · ${low.vendor}, ${money(low.amount)}`; };
    const mayDecide = (p: Rec) => p.stored === 'Waiting approval' && decides(text(p.waitingFor), p.createdBy);
    const fields: FormField[] = [
      { name: 'event', label: 'Event', kind: 'select', options: page.eventLabels(), required: true, wide: true }, { name: 'item', label: 'Item', required: true }, { name: 'service', label: 'Service', kind: 'select', options: SERVICES, required: true },
      ...[1, 2, 3].flatMap((n): FormField[] => [{ name: `vendor${n}`, label: `Quote ${n}: vendor`, required: n === 1 }, { name: `amount${n}`, label: `Quote ${n}: amount (AED)`, kind: 'money', required: n === 1 }]),
      { name: 'chosen', label: 'Chosen vendor', kind: 'select', optionsOf: v => [1, 2, 3].map(n => text(v[`vendor${n}`])).filter(Boolean), required: true }, { name: 'why', label: 'Why this vendor', kind: 'textarea', wide: true }, { name: 'files', label: 'Quotes (files)', kind: 'file', required: true, wide: true },
    ];
    const body = (v: Values): Rec => { const { event, ...rest } = v; return { ...rest, eventId: events.id(event) }; };
    const sendToFinance = (p: Rec, v?: Values): Promise<Saved> => finances({
      action: 'requestLpo', eventId: p.eventId, amount: text(p.amount), supplier: p.chosen, category: p.service, description: p.item, deliveryDate: v?.deliveryDate || '', vat: v?.vat || '',
      justification: text(p.why) || 'Cheapest of the quotes received', notes: `Quotes ${text(p.id)}: ${quotesOf(p).map(q => `${q.vendor} ${money(q.amount)}`).join(', ')}`,
    }, 'Sent to Finance for the LPO');
    const values = (p: Rec): Values => ({ event: events.label(p.eventId), item: text(p.item), service: text(p.service), chosen: text(p.chosen), why: text(p.why), files: '', ...Object.fromEntries(quotesOf(p).flatMap((q, i) => [[`vendor${i + 1}`, q.vendor], [`amount${i + 1}`, String(q.amount)]])) });
    const quoted = labelsOf(rows.filter(p => quotesOf(p).length), rowTitle);
    return {
      title: 'Vendors & Purchasing', purpose: 'Events · quotes, approvals and orders for every event', crumb: 'Vendors & Purchasing', home: HOME, icon: 'cart', titleFirst: true, onRefresh: page.reload,
      idOf: p => text(p.id), detailRef: p => text(p.ref || p.id), detailTitle: rowTitle, statusOf: p => text(p.status), statusTone: TONE, dateOf: p => iso(p.createdAt),
      searchText: p => [p.item, p.ref, p.chosen, p.service, p.lpo, p.requestNo, eventName(p)].join(' '), listTitle: 'Purchases', emptyText: 'No purchases yet. Start with New purchase request.',
      columns: [
        { key: 'item', label: 'Item' }, { key: 'ref', label: 'Reference', kind: 'ref' }, { key: 'event', label: 'Event', value: eventName }, { key: 'chosen', label: 'Vendor', value: p => text(p.chosen) || '—' }, { key: 'quotes', label: 'Quotes', value: quoteText },
        { key: 'amount', label: 'Amount', kind: 'money' }, { key: 'step', label: 'Stage' }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const open = list.filter(p => !['Settled', 'Rejected'].includes(text(p.status)));
        const wait = list.filter(p => p.status === 'Waiting approval').sort((a, b) => text(a.waitingSince).localeCompare(text(b.waitingSince)));
        const sent = list.filter(p => !p.direct && !['Draft', 'Returned'].includes(text(p.stored)));
        const full = sent.filter(p => quotesOf(p).length >= 3).length;
        const bills = list.filter(p => p.status === 'Invoiced');
        const bought = list.filter(p => quotesOf(p).length > 1 && ['LPO issued', 'Invoiced', 'Settled'].includes(text(p.status)) && iso(p.createdAt).startsWith(year));
        const saved = sum(bought, p => Math.max(...quotesOf(p).map(q => q.amount)) - num(p.amount));
        const over = list.filter(p => ['LPO issued', 'Invoiced', 'Settled'].includes(text(p.status)) && eventStage(eventOf(p.eventId) || {}) === 'Completed' && text(p.chosen));
        const used = [...new Set(over.map(p => text(p.chosen)))];
        const rated = used.filter(name => ratings(name).length).length;
        return [
          { label: 'Open purchases', value: String(open.length), note: short(sum(open, p => num(p.amount))), tone: open.length ? 'in' : 'nu', icon: 'cart' },
          { label: 'Waiting approval', value: String(wait.length), note: wait[0] ? `${text(wait[0].item)} · ${plural(agoDays(wait[0].waitingSince || wait[0].createdAt, today), 'day')}` : 'Nothing waiting', tone: wait.length ? 'at' : 'ok', icon: 'clock', tab: 'Waiting approval' },
          { label: '3-quote rule met', value: percent(full, sent.length), note: !sent.length ? 'No request sent yet' : full === sent.length ? 'Every purchase' : `${plural(sent.length - full, 'purchase')} short of quotes`, tone: !sent.length ? 'nu' : full === sent.length ? 'ok' : 'at', icon: 'scale' },
          { label: 'Invoices to settle', value: short(sum(bills, p => num(p.amount))), note: plural(bills.length, 'invoice'), tone: bills.length ? 'at' : 'ok', icon: 'receipt', tab: 'Invoiced' },
          { label: 'Saved by quotes', value: short(saved), note: 'This year · vs highest quote', tone: saved ? 'ok' : 'nu', icon: 'percent' },
          { label: 'Vendors rated', value: percent(rated, used.length), note: used.length ? `${rated} of ${used.length} after the event` : 'After each event', tone: !used.length ? 'nu' : rated === used.length ? 'ok' : 'at', icon: 'star' },
        ];
      },
      tabs: Object.keys(TONE).map(label => ({ label, match: p => p.status === label })),
      filters: [{ key: 'event', label: 'Event', value: eventName }, { key: 'vendor', label: 'Vendor', value: p => text(p.chosen) }],
      panelColumns: 3,
      panels: () => {
        const top = vendorNames.filter(name => score(name)).sort((a, b) => score(b) - score(a)).slice(0, 5);
        const fairs = page.eventLabels(['Proposal', 'In approval', 'Approved', 'Live']);
        const shown = eventOf(data.booths[data.booths.length - 1]?.eventId) || eventOf(events.id(fairs[0]));
        const booths = data.booths.filter(b => b.eventId === shown?.id).sort((a, b) => text(a.number).localeCompare(text(b.number), undefined, { numeric: true }));
        const boothNames = labelsOf(data.booths, b => `${text(b.number)} · ${text(b.vendor)} · ${eventName(b)}`);
        const spend = SERVICES.map(name => ({ name, n: sum(data.purchases.filter(p => p.service === name && ['LPO issued', 'Invoiced', 'Settled'].includes(text(p.status)) && iso(p.createdAt).startsWith(year)), p => num(p.amount)) })).filter(x => x.n).sort((a, b) => b.n - a.n);
        return <>
          <Panel title="Top vendors · rating after events" sub="On time, quality, value" icon="star" empty={!top.length && 'No vendor is rated yet. Use Rate vendor after an event.'}>
            <Facts items={top.map(name => [name, `${score(name).toFixed(1)} · ${plural(ratings(name).length, 'rating')}`])} />
          </Panel>
          <Panel title={`Exhibitor booths${shown ? ` · ${text(shown.title)}` : ''}`} sub={booths.length ? `${plural(booths.length, 'booth')} · ${money(sum(booths, b => num(b.fee)))} in fees` : 'Who has which booth'} icon="layers">
            {booths.length ? <Facts items={booths.slice(0, 8).map(b => [`${text(b.number)}${text(b.size) ? ` · ${text(b.size)}` : ''}`, `${text(b.vendor)}${num(b.fee) ? ` · ${money(num(b.fee))}` : ''}`])} /> : <p className="muted">No booths yet.</p>}
            <PanelButtons items={[
              ...(fairs.length ? [{ label: 'Add booth', run: () => ask({ title: 'Add booth', submit: 'Add booth', initial: shown ? { event: events.label(shown.id) } : {}, fields: [{ name: 'event', label: 'Event', kind: 'select', options: fairs, required: true }, { name: 'number', label: 'Booth number', required: true }, { name: 'vendor', label: 'Exhibitor', required: true }, { name: 'size', label: 'Size, for example 3 × 3 m' }, { name: 'fee', label: 'Fee (AED)', kind: 'money' }], onSave: v => save('purchases', { action: 'booth', ...v, eventId: events.id(v.event) }, 'Booth added') }) }] : []),
              ...(data.booths.length ? [{ label: 'Free a booth', run: () => ask({ title: 'Free a booth', submit: 'Free booth', fields: [{ name: 'booth', label: 'Booth', kind: 'select', options: boothNames.all, required: true }], onSave: v => save('purchases', { action: 'booth-remove', id: boothNames.id(v.booth) }, 'Booth is free') }) }] : []),
            ]} />
          </Panel>
          <Panel title={`Spend by service · ${year}`} sub="Orders issued" icon="chart" empty={!spend.length && `No orders in ${year} yet.`}>
            <Bars items={spend.map(x => ({ label: x.name, share: x.n / spend[0].n, text: short(x.n), tone: 'in' }))} />
          </Panel>
        </>;
      },
      flow: ['Request', 'Quotes', 'Approval', 'LPO', 'Invoice', 'Settled'], flowStage: p => ({ 'Quotes requested': 'Quotes', 'Waiting approval': p.step === 'Finance raises the LPO' || p.step === 'Send to Finance' ? 'LPO' : 'Approval', 'LPO issued': 'LPO', Invoiced: 'Invoice', Settled: 'Settled' })[text(p.status)] || '',
      extraButtons: [
        { label: 'Compare quotes', icon: 'scale', disabledReason: quoted.all.length ? undefined : 'No quotes yet', form: { title: 'Compare quotes', submit: 'Compare', sections: [{ legend: 'Purchase', fields: [{ name: 'item', label: 'Purchase', kind: 'select', options: quoted.all, required: true, wide: true }] }], onSubmit: v => { setCompared(rows.find(p => p.id === quoted.id(v.item)) || null); } } },
        { label: 'Rate vendor', icon: 'star', disabledReason: vendorNames.length ? undefined : 'No vendors yet', form: {
          title: 'Rate vendor', submit: 'Save rating', onSubmit: v => save('purchases', { action: 'rate', ...v, eventId: events.id(v.event) }, 'Rating saved'),
          sections: [{ legend: 'Rating (1 is poor, 5 is excellent)', fields: [{ name: 'vendor', label: 'Vendor', kind: 'select', options: vendorNames, required: true }, { name: 'event', label: 'Event', kind: 'select', options: page.eventLabels(['Live', 'Completed']) }, ...[['onTime', 'On time'], ['quality', 'Quality'], ['value', 'Value for money']].map(([name, label]): FormField => ({ name, label, kind: 'select', options: ['1', '2', '3', '4', '5'], required: true })), { name: 'note', label: 'Note', kind: 'textarea', wide: true }] }],
        } },
      ],
      createLabel: 'New purchase request', onCreate: () => undefined,
      form: {
        title: 'New purchase request', submit: 'Send for approval', sections: [{ legend: 'Purchase', fields }], flowNote: 'Request → Quotes → Approval → LPO → Invoice → Settled',
        onSubmit: v => save('purchases', { action: 'create', ...body(v) }, 'Sent for approval'), onDraft: v => save('purchases', { action: 'draft', ...body(v) }, 'Saved as draft'),
        hint: v => {
          const quotes = [1, 2, 3].map(n => ({ vendor: text(v[`vendor${n}`]), amount: num(v[`amount${n}`]) })).filter(q => q.vendor && q.amount);
          const pick = quotes.find(q => q.vendor === v.chosen);
          const m = moneyOf(events.id(v.event));
          const words = [
            v.event && (m?.released ? `${money(Math.max(0, m.lpoFree - m.open))} left for LPOs in this event.` : 'The budget of this event is not released yet, so only a draft can be saved.'),
            pick && quotes.length < 3 && 'Fewer than 3 quotes: write the reason.', pick && pick.amount > Math.min(...quotes.map(q => q.amount)) && 'This is not the cheapest quote: write the reason.', pick && `Approval: ${purchaseChain(pick.amount, data.settings).join(' → ')}.`,
          ].filter(Boolean);
          return words.length ? <p className="fnote">{words.join(' ')}</p> : null;
        },
      },
      edit: { title: 'Edit purchase request', submit: 'Save changes', sections: [{ legend: 'Purchase', fields: fields.map(f => ({ ...f, required: ['event', 'item'].includes(f.name) })) }], values, onSave: (p, v) => save('purchases', { action: 'update', id: p.id, ...body(v) }, 'Purchase saved') },
      canEdit: mine, canDelete: p => !mine(p) ? false : p.stored === 'Draft' || 'Only a draft can be deleted.', onDelete: p => save('purchases', { action: 'delete', id: p.id }, 'Purchase deleted'),
      actions: [
        { label: 'Send for approval', tone: 'primary', show: mine, run: p => save('purchases', { action: 'submit', id: p.id }, 'Sent for approval') },
        { label: 'Approve', tone: 'primary', show: mayDecide, run: p => save('purchases', { action: 'approve', id: p.id }, 'Approved') },
        { label: 'Return', show: mayDecide, ask: { title: 'Return for changes', submit: 'Return', fields: REASON }, run: (p, v) => save('purchases', { action: 'return', id: p.id, reason: v?.reason }, 'Returned') },
        { label: 'Reject', tone: 'danger', show: mayDecide, ask: { title: 'Reject purchase', submit: 'Reject', fields: REASON }, run: (p, v) => save('purchases', { action: 'reject', id: p.id, reason: v?.reason }, 'Rejected') },
        { label: 'Send to Finance', tone: 'primary', show: p => p.stored === 'Approved' && !p.sent && coordinates(eventOf(p.eventId)), ask: { title: 'Send to Finance for the LPO', submit: 'Send', note: 'Finance receives the vendor, the amount and the quotes, and raises the LPO.', fields: [{ name: 'deliveryDate', label: 'Needed by', kind: 'date' }, { name: 'vat', label: 'VAT inside the amount (AED)', kind: 'money' }] }, run: sendToFinance },
        { label: 'Compare quotes', show: p => quotesOf(p).length > 0, run: p => setCompared(p) },
        { label: 'Open event finance', show: p => !!p.sent, run: p => finance(p.eventId) },
      ],
      ...page.extras(),
      more: p => [
        ['Vendor rating', text(p.chosen) ? ratingOf(text(p.chosen)) : '—'], ['Cheapest quote', best(p)], ['Service', text(p.service) || '—'], ...quotesOf(p).map((q, i): [string, string] => [`Quote ${i + 1}`, `${q.vendor} · ${money(q.amount)}`]),
        ['Why this vendor', text(p.why) || '—'], ...(p.requestNo ? [['Finance request', text(p.requestNo)] as [string, string]] : []), ...(p.lpo ? [['LPO', text(p.lpo)] as [string, string]] : []),
        ...(p.stored === 'Approved' && !p.sent && !coordinates(eventOf(p.eventId)) ? [['Next step', `${person(eventOf(p.eventId)?.eventManager)} sends it to Finance`] as [string, string]] : []),
        ...(p.decisionReason ? [['Reason given', text(p.decisionReason)] as [string, string]] : []), ['Requested by', `${person(p.createdBy)} · ${dayText(p.createdAt)}`],
      ],
    };
  }, [page, rows, data, today, year, save, finances, events, eventOf, eventName, mayChange, coordinates, decides, person, moneyOf, ask]);

  return <ProtoV2 label="Vendors and purchasing"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} />{compared ? <Compare row={compared} onClose={() => setCompared(null)} ratingOf={vendor => { const list = data.ratings.filter(r => same(r.vendor, vendor)); return list.length ? `${average(list.map(markOf)).toFixed(1)} / 5` : 'Not rated'; }} /> : null}{node}</ProtoV2>;
}
