'use client';

import { useMemo, useState } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { BUDGET_CHAIN, day, FINANCE, LINE_CATEGORY, LINES, num, text, UNPLANNED, WAITING, type LineMoney, type Rec } from '@/lib/services-rules';
import { PanelButtons, useAsk, Window } from '../events/useEvents';
import { percent, REASON } from '../marketing/useMarketing';
import { dayText, Facts, money, Panel, short, sum, type Values } from '../projects/shared';
import { HOME, useServices } from './useServices';

/* Services · My Budget (16-Services--my-budget.html). */

const TONE: Record<string, Tone> = { 'On track': 'ok', 'Near limit': 'at', 'Over budget': 'cr' };
const STEPS = ['Department head', 'Finance review', 'GM approval'];

export default function MyBudgetV2() {
  const page = useServices();
  const { ask, node } = useAsk();
  const [past, setPast] = useState(false);
  const { data, today, year, save, head, staff, isMe, decides } = page;

  const config = useMemo<PageConfig<LineMoney>>(() => {
    const changesOf = (l: LineMoney) => data.budgetChanges.filter(c => c.from === l.line || c.to === l.line);
    const latest = (l: LineMoney) => [...changesOf(l)].reverse()[0];
    const waiting = (l: LineMoney) => changesOf(l).find(c => c.status === WAITING && decides(text(c.waitingFor), c.createdBy, ...(Array.isArray(c.signed) ? c.signed : [])));
    const fields = (to?: string): FormField[] => [
      { name: 'from', label: 'From line', kind: 'select', options: [UNPLANNED, ...LINES].filter(line => line !== to), required: true }, ...(to ? [] : [{ name: 'to', label: 'To line', kind: 'select', optionsOf: v => LINES.filter(line => line !== v.from), required: true } as FormField]),
      { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true }, { name: 'needBy', label: 'Needed by', kind: 'date' }, { name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true }, { name: 'files', label: 'Supporting documents', kind: 'file', wide: true },
    ];
    const room = Math.max(0, data.financeBudget - sum(data.lines, l => l.approved));
    const hint = (v: Values) => {
      const free = v.from === UNPLANNED ? room : Math.max(0, data.lines.find(l => l.line === v.from)?.free || 0);
      return <p className="fnote">{data.financeBudget ? `Finance has given ${money(data.financeBudget)} for ${year}. ${money(room)} is not on a line yet.` : `Finance has not set a budget for Services for ${year} yet.`}{v.from ? ` Free on this line: ${money(free)}.` : ''}{v.from && num(v.amount) > free ? ' This is more than what is free.' : ''}</p>;
    };
    const act = (action: string, message?: string) => (l: LineMoney, v?: Values) => save('budget', { ...v, action, id: waiting(l)?.id }, message);
    const base = page.extras<Rec>();
    const costs = (l: LineMoney) => data.costs.filter(c => c.line === l.line && day(c.date).startsWith(year));
    const purchases = (l: LineMoney) => data.purchases.filter(p => p.line === l.line && day(p.date).startsWith(year));
    const related = (l: LineMoney) => [...changesOf(l), ...costs(l), ...purchases(l)];
    const refunds = data.invoices.filter(i => i.refundAsked && !i.refundedAt);
    const refundText = (i: Rec) => `${text(i.invoiceNo)} · ${text(i.payer)}, ${money(num(i.totalAmount))}`;
    const open = data.budgetChanges.filter(c => [WAITING, 'Returned'].includes(text(c.status)));
    const mine = open.filter(c => isMe(c.createdBy));
    const label = (c: Rec) => `${text(c.id)} · ${text(c.from)} to ${text(c.to)}, ${money(num(c.amount))}`;
    return {
      title: 'My Budget', purpose: `Services · approved budget, commitments and spend for ${year}`, crumb: 'My Budget', home: HOME, icon: 'wallet', titleFirst: true, onRefresh: page.reload,
      idOf: l => l.id, detailRef: () => `Budget ${year}`, detailTitle: l => l.line, statusOf: l => l.status, statusTone: TONE, dateOf: () => undefined, searchText: l => `${l.line} ${LINE_CATEGORY[l.line]}`, listTitle: 'My Budget', emptyText: 'No budget line yet.',
      columns: [
        { key: 'line', label: 'Budget line' }, { key: 'category', label: 'Category', value: l => LINE_CATEGORY[l.line] }, { key: 'approved', label: 'Approved', kind: 'money' }, { key: 'committed', label: 'Committed', kind: 'money' }, { key: 'spent', label: 'Spent', kind: 'money' },
        { key: 'used', label: 'Used', kind: 'progress', value: l => `${Math.round(l.used * 100)}%` }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const [approved, committed, spent] = [sum(list, l => l.approved), sum(list, l => l.committed), sum(list, l => l.spent)];
        const pending = data.budgetChanges.filter(c => c.status === WAITING);
        const over = list.filter(l => l.status === 'Over budget');
        return [
          { label: 'Approved', value: short(approved), note: data.financeBudget ? `${money(data.financeBudget)} from Finance` : 'No budget from Finance yet', tone: approved ? 'in' : 'nu', icon: 'wallet' },
          { label: 'Committed', value: short(committed), note: 'Approved, not paid yet', tone: committed ? 'at' : 'nu', icon: 'lock' },
          { label: 'Spent', value: short(spent), note: approved ? `${percent(spent, approved)} of approved` : 'No budget yet', tone: approved && spent > approved ? 'cr' : 'ok', icon: 'coins' },
          { label: 'Available', value: short(approved - committed - spent), note: approved ? `${percent(Math.max(0, approved - committed - spent), approved)} left` : 'No budget yet', tone: approved - committed - spent < 0 ? 'cr' : approved ? 'ok' : 'nu', icon: 'chart' },
          { label: 'Transfers pending', value: String(pending.length), note: pending.length ? money(sum(pending, c => num(c.amount))) : 'None', tone: pending.length ? 'at' : 'nu', icon: 'refresh' },
          { label: 'Lines over budget', value: String(over.length), note: over.map(l => l.line).join(', ') || 'All within budget', tone: over.length ? 'cr' : 'ok', icon: 'alert', tab: 'Over budget' },
        ];
      },
      tabs: Object.keys(TONE).map(name => ({ label: name, match: (l: LineMoney) => l.status === name })), filters: [{ key: 'status', label: 'Status', value: l => l.status }, { key: 'category', label: 'Category', value: l => LINE_CATEGORY[l.line] }],
      panelColumns: 1,
      ...(open.length || refunds.length ? { panels: () => <>{refunds.length ? <Panel title="Refunds waiting for Finance" sub="Asked for on the Fees page" icon="undo"><>
        <Facts items={refunds.map(i => [refundText(i), text(i.refundReason)])} />
        <PanelButtons items={refunds.filter(i => decides(FINANCE, i.refundBy)).slice(0, 4).flatMap(i => [
          { label: `Refund ${text(i.invoiceNo)} is paid`, icon: 'check' as const, run: () => ask({ title: `Refund ${text(i.invoiceNo)}`, submit: 'Confirm refund', note: `${refundText(i)}. Pay the money back first. This makes a draft credit note in Finance.`, fields: [{ name: 'reference', label: 'Refund reference', required: true }], onSave: v => save('fees', { ...v, action: 'approve', id: i.id }) }) },
          { label: `Refuse ${text(i.invoiceNo)}`, icon: 'x' as const, run: () => ask({ title: `Refuse refund ${text(i.invoiceNo)}`, submit: 'Refuse', fields: REASON, onSave: v => save('fees', { ...v, action: 'reject', id: i.id }) }) },
        ])} />
      </></Panel> : null}{open.length ? <Panel title="Open budget transfers" sub="Asked for and not applied yet" icon="coins"><>
        <Facts items={open.map(c => [label(c), c.status === 'Returned' ? `Returned: ${text(c.decisionReason)}` : `Waiting for ${page.seatName(c.waitingFor)}`])} />
        <PanelButtons items={[
          ...mine.filter(c => c.status === 'Returned').slice(0, 3).map(c => ({ label: `Change ${text(c.id)} and send again`, run: () => ask({ title: `Change ${text(c.id)}`, submit: 'Send again', fields: fields(), initial: { from: text(c.from), to: text(c.to), amount: text(c.amount), needBy: day(c.needBy), reason: text(c.reason) }, onSave: v => save('budget', { ...v, action: 'resend', id: c.id }) }) })),
          ...(mine.length ? [{ label: 'Take a request back', icon: 'undo' as const, run: () => ask({ title: 'Take a request back', submit: 'Take back', fields: [{ name: 'change', label: 'Request', kind: 'select', options: mine.map(label), required: true }], onSave: v => save('budget', { action: 'withdraw', id: v.change.split(' · ')[0] }, 'Request taken back') }) }] : []),
        ]} />
      </></Panel> : null}</> } : {}),
      flow: ['Requested', ...STEPS, 'Applied'], flowStage: l => { const c = latest(l); return !c ? '' : c.status === 'Applied' ? 'Applied' : c.status === WAITING ? STEPS[BUDGET_CHAIN.indexOf(text(c.waitingFor))] : 'Requested'; },
      extraButtons: [{ label: 'Budget history', icon: 'history', ...(data.budgetChanges.length || data.costs.length ? {} : { disabledReason: 'No transfer or cost is recorded yet.' }), run: () => { setPast(true); return {}; } }],
      ...(staff ? { createLabel: 'Request budget transfer', onCreate: () => undefined, form: { title: 'Request budget transfer', submit: 'Send for approval', flowNote: `Requested → ${STEPS.join(' → ')} → Applied`, sections: [{ legend: 'Transfer', fields: fields() }], hint, onSubmit: (v: Values) => save('budget', { ...v, action: 'request' }) } } : {}),
      actions: [
        { label: 'Approve', tone: 'primary', show: l => !!waiting(l), run: act('approve') }, { label: 'Return', show: l => !!waiting(l), ask: { title: 'Return for changes', submit: 'Return', fields: REASON }, run: act('return', 'Returned') }, { label: 'Reject', tone: 'danger', show: l => !!waiting(l), ask: { title: 'Reject transfer', submit: 'Reject', fields: REASON }, run: act('reject', 'Rejected') },
        { label: 'Ask for money', show: () => staff, ask: { title: 'Ask for money on this line', submit: 'Send for approval', fields: l => fields(l.line) }, run: (l, v) => save('budget', { ...v, action: 'request', to: l.line }) },
        { label: 'Record a cost', show: () => head, ask: { title: 'Record a cost', submit: 'Save cost', note: 'For small costs that are not a purchase request.', initial: () => ({ date: today }), fields: [{ name: 'description', label: 'What was paid?', required: true }, { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true }, { name: 'receiptNo', label: 'Receipt number', required: true }, { name: 'date', label: 'Date', kind: 'date', required: true }, { name: 'files', label: 'Receipt', kind: 'file' }] }, run: (l, v) => save('budget', { ...v, action: 'cost', line: l.line }) },
        { label: 'Ask for a purchase', show: () => head, ask: { title: 'Ask for a purchase', submit: 'Send to Finance', note: 'The money is kept on this line until Finance pays or refuses.', fields: [{ name: 'description', label: 'What is needed?', required: true }, { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true }, { name: 'reason', label: 'Reason', kind: 'textarea', required: true }, { name: 'files', label: 'Quotation', kind: 'file' }] }, run: (l, v) => save('budget', { ...v, action: 'purchase', line: l.line }) },
      ],
      documents: l => related(l).flatMap(r => base.documents(r)), history: l => [l.id, ...related(l).map(r => text(r.id))].flatMap(id => base.history({ id })),
      more: l => [
        ['Free', money(l.free)], ...(waiting(l) ? [['Waiting for you', label(waiting(l)!)] as [string, string]] : []),
        ...purchases(l).slice(-6).map((p): [string, string] => [`${text(p.id)} ${text(p.description)}`, `${money(num(p.paidAmount) || num(p.amount))} · ${text(p.finance)}`]),
        ...costs(l).slice(-6).map((c): [string, string] => [text(c.description), `${money(num(c.amount))} · ${dayText(c.date)} · receipt ${text(c.receiptNo)}`]), ...changesOf(l).slice(-4).map((c): [string, string] => [text(c.id), `${text(c.from)} to ${text(c.to)}, ${money(num(c.amount))} · ${text(c.status)}`]),
      ],
    };
  }, [page, data, today, year, save, head, staff, isMe, decides, ask]);

  return (
    <ProtoV2 label="Services budget">
      <PageV2 config={config} rows={data.lines} loading={page.loading} error={page.error || undefined} />
      {past ? <Window title="Budget history" wide onClose={() => setPast(false)}>
        <Facts items={[
          ...[...data.budgetChanges].reverse().map((c): [string, string] => [`${text(c.id)} · ${text(c.from)} to ${text(c.to)}`, `${money(num(c.amount))} · ${text(c.status)}${c.decidedAt ? ` ${dayText(c.decidedAt)}` : ''} · ${page.person(c.createdBy)}`]),
          ...[...data.costs].sort((a, b) => day(b.date).localeCompare(day(a.date))).map((c): [string, string] => [`${text(c.receiptNo)} · ${text(c.description)}`, `${money(num(c.amount))} · ${text(c.line)} · ${dayText(c.date)}`]),
        ]} />
      </Window> : null}
      {node}
    </ProtoV2>
  );
}
