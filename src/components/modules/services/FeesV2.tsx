'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { balanceOf, day, feeRule, gap, invoiceStage, num, PAY_WAYS, permitRef, text, type Rec } from '@/lib/services-rules';
import { openMail } from '../events/useEvents';
import { percent, REASON } from '../marketing/useMarketing';
import { average, CardsView, dayText, money, plural, sum, type Values } from '../projects/shared';
import { feeSchedule } from './parts';
import { HOME, useServices } from './useServices';

/* Services · Fees & Payments (16-Services--fees.html). Finance owns every invoice; this page asks, reminds and shows. */

const TONE: Record<string, Tone> = { 'With Finance': 'nu', Sent: 'at', 'Part paid': 'at', Overdue: 'cr', Paid: 'ok', Refunded: 'nu', Cancelled: 'nu' };

export default function FeesV2() {
  const page = useServices();
  const { data, today, year, save, person } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const stage = (i: Rec) => invoiceStage(i, today);
    const at = (...stages: string[]) => (i: Rec) => stages.includes(stage(i));
    const open = at('Sent', 'Part paid', 'Overdue');
    const act = (action: string) => (i: Rec, v?: Values) => save('fees', { ...v, action, id: i.id });
    const permitOf = (i: Rec) => i.for === 'permit' ? page.permitOf(i.refId) : undefined;
    const forText = (i: Rec) => { const permit = permitOf(i); return permit ? permitRef(permit) : text(i.ref); };
    const reminders = (i: Rec) => data.reminders.filter(r => r.invoiceId === i.id).sort((a, b) => text(b.date).localeCompare(text(a.date)));
    const proof = (i: Rec) => i.proof as Rec | undefined;
    return {
      title: 'Fees & Payments', purpose: 'Services · permit fees and fines, paid online in one go; every invoice is a customer invoice in Finance', crumb: 'Fees & Payments', home: HOME, icon: 'receipt', titleFirst: true, onRefresh: page.reload,
      idOf: i => text(i.id), detailRef: i => text(i.invoiceNo) || 'Draft in Finance', detailTitle: i => `${text(i.title)} · ${text(i.payer)}`, statusOf: stage, statusTone: TONE, dateOf: i => day(i.date), searchText: i => [i.title, i.invoiceNo, i.payer, forText(i)].map(text).join(' '), listTitle: 'Invoices', emptyText: 'No invoice yet. Issue invoice on an approved permit starts one.',
      columns: [
        { key: 'title', label: 'Invoice', clamp: true }, { key: 'invoiceNo', label: 'Invoice no.', kind: 'ref', value: i => text(i.invoiceNo) || 'Draft' }, { key: 'payer', label: 'Payer', clamp: true }, { key: 'for', label: 'For', kind: 'ref', value: forText }, { key: 'totalAmount', label: 'Amount', kind: 'money' },
        { key: 'dueDate', label: 'Due', kind: 'date', value: i => day(i.dueDate) ? dayText(i.dueDate) : '—' }, { key: 'paidBy', label: 'Paid by', value: i => text(i.paidBy) || '—' }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const paid = list.filter(i => at('Paid')(i) && day(i.paidOn).startsWith(year));
        const collected = sum(list.filter(i => at('Paid', 'Part paid', 'Overdue')(i) && day(i.date).startsWith(year)), i => num(i.paidAmount));
        const owing = list.filter(open);
        const late = list.filter(at('Overdue'));
        const online = paid.filter(i => /online|card/i.test(text(i.paidBy))).length;
        const refunds = list.filter(at('Refunded'));
        const days = paid.map(i => gap(day(i.date), day(i.paidOn))).filter(Number.isFinite);
        const asked = list.filter(i => i.refundAsked && !i.refundedAt).length;
        return [
          { label: `Collected · ${year}`, value: money(collected), note: plural(paid.length, 'paid invoice'), tone: collected ? 'ok' : 'nu', icon: 'coins', tab: 'Paid' },
          { label: 'Outstanding', value: money(sum(owing, balanceOf)), note: owing.length ? plural(owing.length, 'invoice') : 'Nothing open', tone: owing.length ? 'at' : 'ok', icon: 'receipt', tab: 'Sent' },
          { label: 'Overdue', value: money(sum(late, balanceOf)), note: late.length ? plural(late.length, 'invoice') : 'None', tone: late.length ? 'cr' : 'ok', icon: 'alert', tab: 'Overdue' },
          { label: 'Paid online', value: percent(online, paid.length), note: paid.length ? 'By card or online' : 'No payment yet', tone: paid.length ? 'in' : 'nu', icon: 'globe' },
          { label: 'Average days to pay', value: days.length ? String(Math.round(average(days) * 10) / 10) : '—', note: days.length ? 'From invoice to receipt' : 'No payment yet', tone: days.length ? 'in' : 'nu', icon: 'clock' },
          { label: 'Refunds', value: String(refunds.length), note: asked ? `${asked} with Finance` : refunds.length ? money(sum(refunds, i => num(i.totalAmount))) : 'None', tone: asked ? 'at' : 'nu', icon: 'undo', tab: 'Refunded' },
        ];
      },
      tabs: ['Sent', 'Overdue', 'Paid', 'Refunded'].map(label => ({ label, match: label === 'Sent' ? at('Sent', 'Part paid') : at(label) })), filters: [{ key: 'payer', label: 'Payer', value: i => text(i.payer) }],
      views: [{ label: 'Cards', render: (list, openRow) => <CardsView rows={list} open={openRow} face={i => ({ id: text(i.id), title: text(i.payer), ref: text(i.invoiceNo) || 'Draft', status: stage(i), tone: TONE[stage(i)], lines: [['For', text(i.title)], ['Amount', money(num(i.totalAmount))], ['Due', dayText(i.dueDate)]] })} /> }],
      flow: ['Sent', 'Paid', 'Posted in Finance'], flowStage: i => at('Paid', 'Refunded')(i) ? 'Posted in Finance' : open(i) ? 'Sent' : '',
      extraButtons: [feeSchedule(page)],
      actions: [
        { label: 'Send reminder', tone: 'primary', show: i => open(i) && !!text(i.email), run: async i => {
          const mail = await openMail([text(i.email)], `Invoice ${text(i.invoiceNo)} from Fujairah Adventures Centre`, `Dear ${text(i.payer)},\n\nInvoice ${text(i.invoiceNo)} for ${text(i.title)} is not paid yet. ${money(balanceOf(i))} is open and was due on ${dayText(i.dueDate)}. If you have already paid, please send us the payment slip.\n\nFujairah Adventures Centre, Services`);
          return mail.error ? mail : save('fees', { action: 'remind', id: i.id });
        } },
        { label: 'Record payment', show: open, ask: { title: 'Record payment', submit: 'Send to Finance', note: 'Finance checks the bank or the cash and records the receipt. The invoice then becomes Paid here.', initial: i => ({ amount: text(balanceOf(i)), date: today }), fields: [{ name: 'method', label: 'Way of payment', kind: 'select', options: PAY_WAYS, required: true }, { name: 'reference', label: 'Payment reference', required: true }, { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true }, { name: 'date', label: 'Payment day', kind: 'date', required: true }, { name: 'files', label: 'Payment slip', kind: 'file' }] }, run: act('payment') },
        { label: 'Refund', tone: 'danger', show: i => at('Paid')(i) && !i.refundAsked, ask: { title: 'Ask for a refund', submit: 'Send to Finance', note: 'Finance decides and makes the credit note. A permit stops when its fee is refunded.', fields: REASON }, run: act('refund') },
      ],
      ...page.extras<Rec>(),
      more: i => {
        const permit = permitOf(i);
        const own = permit && feeRule(data.rules, permit.type, permit.category);
        const sent = proof(i);
        const list: [string, unknown][] = [
          ['Posted to Finance', at('With Finance')(i) ? 'Draft in Receivables. Finance sends it to the payer.' : at('Cancelled')(i) ? 'Cancelled in Finance' : i.receiptNo ? `Receipt ${text(i.receiptNo)}, ${dayText(i.paidOn)}` : 'Posted when Finance records the receipt'],
          ['Fee rule', i.for === 'fine' ? 'Fine from a site check, amount set in Destinations' : own ? `${text(own.type)}${own.category ? ` ${text(own.category)}` : ''}: ${money(num(own.amount))}, ${text(own.vat)}` : 'No rule saved. The fee was entered at approval.'],
          ['Fee before VAT', `${money(num(i.amount))} · ${text(i.vat)}`], ['Paid so far', num(i.paidAmount) ? money(num(i.paidAmount)) : ''], ['Payment told to Finance', sent && open(i) ? `${money(num(sent.amount))} · ${text(sent.method)} · ${text(sent.reference)} · ${dayText(sent.date)}` : ''],
          ['Reminders', open(i) ? reminders(i).map(r => dayText(r.date)).join(', ') || 'None sent' : ''], ['Refund', i.refundedAt ? `${text(i.refundReference)} · credit note ${text(i.creditNo)}` : i.refundAsked ? `With Finance: ${text(i.refundReason)}` : i.refundAnswer], ['Asked by', person(i.createdBy)],
        ];
        return list.filter(([, value]) => text(value)).map(([label, value]): [string, string] => [label, text(value)]);
      },
    };
  }, [page, data, today, year, save, person]);

  return <ProtoV2 label="Fees and payments"><PageV2 config={config} rows={data.invoices} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
