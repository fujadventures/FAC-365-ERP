'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { BUDGET_CHAIN, budgetLines, costKind, costStage, day, FINANCE, HEAD, invoiceStage, invoiceTotal, LINES, NEW_MONEY, num, owingOf, PAY_METHODS, refundable, WAITING, type Rec } from '@/lib/training-rules';
import { esc, htmlTable, openMail, PanelButtons, printPage, useAsk } from '../events/useEvents';
import { percent, REASON, text } from '../marketing/useMarketing';
import { Bars, CardsView, dayText, Facts, money, Panel, plural, short, sum, type Values } from '../projects/shared';
import { suggest } from '../assets/parts';
import { payFields } from './parts';
import { HOME, useTraining } from './useTraining';

/* Training · Fees & Budget (14-Training--fees.html). Finance reads this page too, to decide a budget transfer. */

const TONE: Record<string, Tone> = { Unpaid: 'at', 'Part paid': 'at', Paid: 'ok', Overdue: 'cr', Approved: 'ok', Pending: 'in', Returned: 'at', Rejected: 'cr', Cancelled: 'nu', Refunded: 'nu', Closed: 'nu', [WAITING]: 'at', 'Paid back': 'ok', Withdrawn: 'nu' };
const FEE = 'Outside fee';
const REFUND = 'Refund';
const NO_COURSE = 'Not for one course';
interface Row { id: string; kind: string; item: string; ref: string; who: string; amount: number; paid: number; due: string; stage: string; raw: Rec }

export default function BudgetV2() {
  const page = useTraining();
  const { ask, say, node } = useAsk();
  const { data, today, year, save, isMe, staff, courses, guests } = page;

  const rows = useMemo<Row[]>(() => [
    ...data.invoices.map((i): Row => ({ id: text(i.id), kind: FEE, item: `${text(i.courseName)} fee`, ref: text(i.invoiceNo), who: text(i.studentName), amount: num(i.amount), paid: num(i.paid), due: day(i.dueDate), stage: invoiceStage(i, today), raw: i })),
    ...data.costs.map((c): Row => ({ id: text(c.id), kind: costKind(c.category), item: text(c.description), ref: text(c.ref), who: text(c.vendor), amount: num(c.amount), paid: num(c.paidAmount), due: '', stage: costStage(c), raw: c })),
    ...data.refunds.map((r): Row => ({ id: text(r.id), kind: REFUND, item: `Money back · ${text(r.courseName)}`, ref: text(r.ref), who: text(r.who), amount: num(r.amount), paid: r.status === 'Paid back' ? num(r.amount) : 0, due: '', stage: text(r.status), raw: r })),
  ], [data.invoices, data.costs, data.refunds, today]);

  const config = useMemo<PageConfig<Row>>(() => {
    const lines = budgetLines(data.budgets, data.costs, year);
    const [approved, spent, committed] = [sum(lines, l => l.approved), sum(lines, l => l.spent), sum(lines, l => l.committed)];
    const fee = (r: Row) => r.kind === FEE;
    const back = (r: Row) => r.kind === REFUND;
    // A refund passes the Training Manager only when there was one, and not when they asked for it themselves.
    const signed = (r: Row) => (Array.isArray(r.raw.signed) ? r.raw.signed : []).map(text);
    const headStep = (r: Row) => r.raw.waitingFor === HEAD || signed(r).length > (r.stage === 'Paid back' ? 1 : 0);
    const returnable = (r: Row) => fee(r) ? refundable(r.raw, data.refunds) : 0;
    const open = (r: Row) => fee(r) && owingOf(r.raw) > 0;
    const income = sum(data.payments.filter(p => day(p.date).startsWith(year)), p => num(p.amount)) - sum(data.refunds.filter(r => r.status === 'Paid back' && day(r.paidOn).startsWith(year)), r => num(r.amount));
    const payments = (r: Row) => data.payments.filter(p => p.invoiceId === r.id);
    const payment: FormField[] = [{ name: 'amount', label: 'Amount received (AED)', kind: 'money', required: true }, { name: 'method', label: 'Payment method', kind: 'select', options: PAY_METHODS, required: true }, { name: 'reference', label: 'Receipt number', required: true }, { name: 'date', label: 'Payment date', kind: 'date', required: true }, { name: 'files', label: 'Receipt', kind: 'file' }];
    const label = (r: Row) => `${r.ref} · ${r.who} · ${money(owingOf(r.raw))} open`;
    const unpaid = rows.filter(open);
    const cost: FormField[] = [
      { name: 'item', label: 'Item', required: true }, { name: 'line', label: 'Budget line', kind: 'select', options: LINES, required: true }, { name: 'supplier', label: 'Supplier', required: true, render: suggest(data.suppliers.map(s => text(s.name))) }, { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true }, { name: 'date', label: 'Date', kind: 'date', required: true },
      { name: 'course', label: 'Course', kind: 'select', options: [NO_COURSE, ...data.courses.filter(c => c.status !== 'Archived').map(c => courses.label(c.id))] }, { name: 'notes', label: 'Notes', kind: 'textarea', wide: true }, { name: 'files', label: 'Quote or invoice', kind: 'file', wide: true },
    ];
    const costBody = (v: Values) => ({ ...v, courseId: v.course === NO_COURSE ? '' : courses.id(v.course) });
    const transfer: FormField[] = [{ name: 'from', label: 'From', kind: 'select', options: [NEW_MONEY, ...LINES], required: true }, { name: 'to', label: 'To', kind: 'select', options: LINES, required: true }, { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true }, { name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true }, { name: 'files', label: 'Document', kind: 'file', wide: true }];
    const free = (line: string) => lines.find(l => l.line === line)?.free || 0;
    const spare = Math.max(0, data.financeBudget - approved);
    const outstanding = data.transfers.filter(t => [WAITING, 'Returned'].includes(text(t.status)));
    const chain = BUDGET_CHAIN.map(seat => page.seatName(seat)).filter((seat, i, all) => all.indexOf(seat) === i);
    const decide = (t: Rec, action: string, title: string, need = false) => () => ask({ title: `${title} ${text(t.ref)}`, submit: title, note: `${text(t.from)} to ${text(t.to)}, ${money(num(t.amount))}. ${text(t.reason)}`, fields: need ? REASON : [{ name: 'reason', label: 'Note', kind: 'textarea' }], onSave: v => save('budget', { ...v, action, id: t.id }) });
    const mail = async (r: Row, remind: boolean) => {
      const to = text(r.raw.email) || text(page.guest(r.raw.studentId)?.email);
      if (!to) return { error: `No email is saved for ${r.who}.` };
      const opened = await openMail([to], `${remind ? 'Reminder: invoice' : 'Invoice'} ${r.ref} · ${text(r.raw.courseName)}`, `Dear ${r.who},\n\n${remind ? 'This invoice is still open.' : 'Here is your invoice.'}\n\nInvoice: ${r.ref}\nCourse: ${text(r.raw.courseName)}\nAmount: ${money(r.amount)}\nPaid: ${money(r.paid)}\nTo pay: ${money(owingOf(r.raw))}\nDue: ${dayText(r.due)}\n\nPlease give the invoice number with your payment.\n\nFujairah Adventures Centre · Training`);
      return opened.error ? opened : save('budget', { action: remind ? 'remind' : 'sent', id: r.id }, 'Your mail app is open. Press Send there.');
    };
    const print = (r: Row) => printPage(`Invoice ${r.ref}`, `<h1>Invoice ${esc(r.ref)}</h1><p>Fujairah Adventures Centre · Training</p><p>To: ${esc(r.who)}${num(r.raw.people) ? ` · ${num(r.raw.people)} students` : ''}${text(page.guest(r.raw.studentId)?.company) ? `, ${esc(page.guest(r.raw.studentId)?.company)}` : ''}<br>Issued ${esc(dayText(r.raw.issueDate))} · Due ${esc(dayText(r.due))}</p>${htmlTable(['Course', 'Fee', 'Discount', 'Before VAT', `VAT ${num(r.raw.vat)}%`, 'Total'], [[text(r.raw.courseName), money(num(r.raw.fee)), `${num(r.raw.discount)}%`, money(num(r.raw.net)), money(num(r.raw.tax)), money(r.amount)]])}<p><br>Paid ${esc(money(r.paid))} · To pay <b>${esc(money(owingOf(r.raw)))}</b>${num(r.raw.refunded) ? ` · Paid back ${esc(money(num(r.raw.refunded)))}` : ''}</p>`);
    return {
      title: 'Fees & Budget', purpose: 'Training · fees from outside trainees, trainer and equipment costs, and the training budget for the year', crumb: 'Fees & Budget', home: HOME, icon: 'wallet', titleFirst: true, onRefresh: page.reload,
      idOf: r => r.id, detailRef: r => r.ref, detailTitle: r => r.item, statusOf: r => r.stage, statusTone: TONE, dateOf: r => fee(r) ? text(r.raw.issueDate) : text(r.raw.date), searchText: r => `${r.item} ${r.ref} ${r.who} ${r.kind}`,
      listTitle: 'Fees and costs', emptyText: 'No fee and no cost yet.',
      columns: [
        { key: 'item', label: 'Item' }, { key: 'ref', label: 'Ref', kind: 'ref' }, { key: 'kind', label: 'Kind' }, { key: 'who', label: 'Trainee / supplier' }, { key: 'amount', label: 'Amount', kind: 'money', value: r => text(r.amount) }, { key: 'paid', label: 'Paid', kind: 'money', value: r => text(r.paid) },
        { key: 'due', label: 'Due', kind: 'date', value: r => r.due ? dayText(r.due) : '—' }, { key: 'status', label: 'Status', kind: 'status', value: r => r.stage, tone: r => TONE[r.stage] },
      ],
      kpis: () => {
        const late = unpaid.filter(r => r.stage === 'Overdue');
        const payers = new Set(data.payments.filter(p => day(p.date).startsWith(year)).map(p => data.invoices.find(i => i.id === p.invoiceId)).map(i => i?.bookingId || i?.studentId)).size;
        return [
          { label: `Budget · ${year}`, value: approved ? short(approved) : '—', note: approved ? `${short(spent)} spent` : data.financeBudget ? `${short(data.financeBudget)} from Finance, not on lines yet` : 'No budget from Finance yet', tone: approved ? 'in' : 'nu', icon: 'wallet' },
          { label: `Fee income · ${year}`, value: money(income), note: plural(payers, 'payer'), tone: income ? 'ok' : 'nu', icon: 'coins', tab: FEE },
          { label: 'Unpaid fees', value: money(sum(unpaid, r => owingOf(r.raw))), note: plural(unpaid.length, 'invoice'), tone: unpaid.length ? 'at' : 'ok', icon: 'receipt' },
          { label: 'Overdue', value: money(sum(late, r => owingOf(r.raw))), note: late.length ? plural(late.length, 'invoice') : 'Nothing is late', tone: late.length ? 'cr' : 'ok', icon: 'alert', tab: 'Overdue' },
          { label: 'Cost per trainee hour', value: data.hoursYear && spent ? `AED ${(spent / data.hoursYear).toFixed(2)}` : '—', note: data.hoursYear ? `${Math.round(data.hoursYear).toLocaleString('en-US')} hours in ${year}` : 'No training hours yet', tone: 'nu', icon: 'clock' },
          { label: 'Net cost after fees', value: money(spent - income), note: spent ? 'Paid costs less fees' : 'Nothing spent yet', tone: spent > income ? 'in' : 'ok', icon: 'chart' },
        ];
      },
      tabs: [FEE, 'Trainer cost', 'Equipment', REFUND].map(kind => ({ label: kind === REFUND ? 'Refunds' : kind, match: (r: Row) => r.kind === kind })).concat([{ label: 'Overdue', match: r => r.stage === 'Overdue' }]),
      views: [{ label: 'Cards', render: (rows, open) => <CardsView rows={rows} open={open} face={r => ({ id: r.id, title: r.item, ref: r.ref, status: r.stage, tone: TONE[r.stage], lines: [['Trainee / supplier', r.who || '—'], ['Amount', money(r.amount)], ['Paid', money(r.paid)], ['Due', r.due ? dayText(r.due) : '—']] })} /> }],
      filters: [{ key: 'kind', label: 'Kind', value: r => r.kind, options: [FEE, REFUND, 'Trainer cost', 'Equipment', 'Other cost'] }],
      panelColumns: outstanding.length ? 3 : 2,
      panels: () => <>
        <Panel title={`Budget by line · ${year}`} sub="Paid and promised, of the budget" icon="wallet" empty={!approved && !spent && !committed && (data.financeBudget ? 'The budget is not on lines yet. Press Request budget transfer.' : `Finance has not set a Training budget for ${year} yet.`)}><Bars items={lines.map(l => ({ key: l.line, label: l.line, share: l.used, text: `${short(l.spent + l.committed)} of ${short(l.approved)}`, tone: l.used > 1 || (!l.approved && l.spent + l.committed > 0) ? 'cr' : l.used >= 0.9 ? 'at' : 'ok' }))} /></Panel>
        <Panel title="Budget used" sub="Spent against budget" icon="chart" empty={!approved && 'Shown as soon as the lines have money.'}><Facts items={[['Budget', money(approved)], ['Paid', `${money(spent)} · ${percent(spent, approved)}`], ['Approved, not paid yet', money(committed)], ['Free', money(approved - spent - committed)], ...(data.financeBudget ? [['From Finance, not on a line', money(spare)] as [string, string]] : [])]} /></Panel>
        {outstanding.length ? <Panel title="Open budget transfers" sub="Asked for and not applied yet" icon="coins"><>
          <Facts items={outstanding.map(t => [`${text(t.ref)} · ${text(t.from)} to ${text(t.to)} · ${money(num(t.amount))}`, t.status === 'Returned' ? `Returned: ${text(t.decisionReason)}` : `Waiting for the ${page.seatName(t.waitingFor)}`])} />
          <PanelButtons items={outstanding.slice(0, 4).flatMap(t => [
            ...(t.status === WAITING && page.decides(text(t.waitingFor), t.createdBy) ? [{ label: `Approve ${text(t.ref)}`, run: decide(t, 'approve', 'Approve') }, { label: `Return ${text(t.ref)}`, run: decide(t, 'return', 'Return', true) }, { label: `Reject ${text(t.ref)}`, run: decide(t, 'reject', 'Reject', true) }] : []),
            ...(t.status === 'Returned' && isMe(t.createdBy) ? [{ label: `Change ${text(t.ref)} and send again`, run: () => ask({ title: `Change ${text(t.ref)}`, submit: 'Send again', fields: transfer, initial: { from: text(t.from), to: text(t.to), amount: text(t.amount), reason: text(t.reason) }, onSave: v => save('budget', { ...v, action: 'resend-transfer', id: t.id }) }) }] : []),
            ...(isMe(t.createdBy) ? [{ label: `Take ${text(t.ref)} back`, run: () => { void save('budget', { action: 'withdraw', id: t.id }, 'Request taken back').then(r => say(r.error || 'Request taken back')); } }] : []),
          ])} />
        </></Panel> : null}
      </>,
      flow: r => fee(r) ? ['Created', 'Sent', 'Part paid', 'Paid'] : r.kind === REFUND ? [...(headStep(r) ? [HEAD] : []), FINANCE, 'Paid back'] : ['Pending', 'Approved', 'Paid'], flowStage: r => back(r) && r.stage === WAITING ? text(r.raw.waitingFor) : !fee(r) ? r.stage : r.stage === 'Cancelled' ? '' : r.stage === 'Paid' ? 'Paid' : r.paid ? 'Part paid' : r.raw.sentAt ? 'Sent' : 'Created',
      ...(staff ? {
        extraButtons: [
          { label: 'Record payment', icon: 'coins', form: { title: 'Record payment', submit: 'Save payment', sections: [{ legend: 'Payment', fields: [{ name: 'invoice', label: 'Invoice', kind: 'select', options: unpaid.map(label), required: true, wide: true }, ...payment] }], hint: () => <p className="fnote">{unpaid.length ? 'A part payment is fine: the rest stays open. The trainee gets the seat when the invoice is paid.' : 'No invoice is open now.'}</p>, onSubmit: v => save('budget', { ...v, action: 'pay', id: unpaid.find(r => label(r) === v.invoice)?.id }) } },
          { label: 'Request budget transfer', icon: 'arrow', form: { title: 'Request budget transfer', submit: 'Send for approval', flowNote: ['Requested', ...chain, 'Applied'].join(' → '), sections: [{ legend: 'Transfer', fields: transfer }], hint: v => <p className="fnote">{v.from === NEW_MONEY || !v.from ? data.financeBudget ? `Finance has given Training ${money(data.financeBudget)} for ${year}; ${money(spare)} is not on a line yet.` : `Finance has not set a Training budget for ${year} yet.` : `${v.from} has ${money(Math.max(0, free(v.from)))} free.`}</p>, onSubmit: v => save('budget', { ...v, action: 'transfer' }) } },
          { label: 'Add a cost', icon: 'receipt', form: { title: 'Add a cost', submit: 'Send for approval', flowNote: `Pending → ${page.seatName(HEAD)} → Finance buys → Paid`, sections: [{ legend: 'Cost', fields: cost }], hint: v => <p className="fnote">{v.line ? `${v.line} has ${money(Math.max(0, free(v.line)))} free.` : 'An approved cost goes to Finance as a purchase request.'}</p>, onSubmit: v => save('budget', { ...costBody(v), action: 'cost' }) } },
        ],
        createLabel: 'Create invoice', onCreate: () => undefined,
        form: {
          title: 'Create invoice', submit: 'Create invoice', flowNote: 'Created → Sent → Part paid → Paid', sections: [{ legend: 'Invoice', fields: [{ name: 'who', label: 'Trainee', kind: 'select', options: guests.all, required: true }, { name: 'course', label: 'Course', kind: 'select', options: page.published.map(c => courses.label(c.id)), required: true }, { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true }, ...payFields(today)] }],
          onValue: (name, v) => (name === 'course' ? { amount: text(num(page.course(courses.id(v.course))?.price) || '') } : {}) as Values,
          hint: v => { const t = invoiceTotal(num(v.amount), num(v.discount), num(v.vat)); return <p className="fnote">{num(v.amount) ? `Total with VAT: ${money(t.total)}.` : 'Only outside trainees pay. Enrolling one on the Enrolments page makes the invoice by itself.'}</p>; },
          onSubmit: v => save('budget', { ...v, action: 'invoice', studentId: guests.id(v.who), courseId: courses.id(v.course) }),
        },
      } : {}),
      actions: [
        { label: 'Record payment', tone: 'primary', show: r => staff && open(r), ask: { title: 'Record payment', submit: 'Save payment', fields: payment, initial: r => ({ amount: text(owingOf(r.raw)), date: today }) }, run: (r, v) => save('budget', { ...v, action: 'pay', id: r.id }) },
        { label: 'Send invoice', show: r => staff && open(r), run: r => mail(r, false) }, { label: 'Send reminder', show: r => staff && open(r) && !!r.raw.sentAt, run: r => mail(r, true) },
        { label: 'Print invoice', show: r => fee(r) && r.stage !== 'Cancelled', run: print },
        { label: 'Return money', show: r => staff && returnable(r) > 0, ask: { title: 'Return money', submit: 'Send for approval', note: 'Finance pays the money back and writes down how. The invoice keeps its history.', fields: [{ name: 'amount', label: 'Amount to return (AED)', kind: 'money', required: true }, ...REASON, { name: 'files', label: 'Paper', kind: 'file' }], initial: r => ({ amount: text(returnable(r)) }) }, run: (r, v) => save('budget', { ...v, action: 'refund', id: r.id }) },
        { label: 'Approve refund', tone: 'primary', show: r => back(r) && r.stage === WAITING && r.raw.waitingFor !== FINANCE && page.decides(text(r.raw.waitingFor), r.raw.createdBy), ask: { title: 'Approve refund', submit: 'Approve', fields: [{ name: 'reason', label: 'Note', kind: 'textarea' }] }, run: (r, v) => save('budget', { ...v, action: 'approve', id: r.id }) },
        { label: 'Pay back', tone: 'primary', show: r => back(r) && r.stage === WAITING && r.raw.waitingFor === FINANCE && page.decides(FINANCE, r.raw.createdBy), ask: { title: 'Pay back', submit: 'Save as paid back', note: 'Pay the money first, then write here how it was paid.', fields: [{ name: 'method', label: 'Payment method', kind: 'select', options: PAY_METHODS, required: true }, { name: 'reference', label: 'Payment reference', required: true }, { name: 'date', label: 'Date', kind: 'date', required: true }, { name: 'files', label: 'Proof', kind: 'file' }], initial: () => ({ date: today }) }, run: (r, v) => save('budget', { ...v, action: 'approve', id: r.id }) },
        { label: 'Reject refund', tone: 'danger', show: r => back(r) && r.stage === WAITING && page.decides(text(r.raw.waitingFor), r.raw.createdBy), ask: { title: 'Reject refund', submit: 'Reject', fields: REASON }, run: (r, v) => save('budget', { ...v, action: 'reject', id: r.id }) },
        { label: 'Take refund back', show: r => back(r) && r.stage === WAITING && isMe(r.raw.createdBy), run: r => save('budget', { action: 'withdraw-refund', id: r.id }, 'Request taken back') },
        { label: 'Cancel invoice', tone: 'danger', show: r => staff && open(r) && !r.paid, ask: { title: 'Cancel invoice', submit: 'Cancel invoice', fields: REASON }, run: (r, v) => save('budget', { ...v, action: 'cancel-invoice', id: r.id }, 'Invoice cancelled') },
        ...([['Approve', 'approve', 'primary'], ['Return', 'return', undefined], ['Reject', 'reject', 'danger']] as const).map(([name, action, tone]) => ({ label: name, ...(tone ? { tone } : {}), show: (r: Row) => r.stage === 'Pending' && page.decides(HEAD, r.raw.createdBy), ask: { title: `${name} cost`, submit: name, fields: action === 'approve' ? [{ name: 'reason', label: 'Note', kind: 'textarea' } as FormField] : REASON }, run: (r: Row, v?: Values) => save('budget', { ...v, action, id: r.id }) })),
        { label: 'Change and send again', tone: 'primary', show: r => r.stage === 'Returned' && isMe(r.raw.createdBy), ask: { title: 'Change cost', submit: 'Send again', fields: cost, initial: r => ({ item: r.item, line: text(r.raw.category), supplier: r.who, amount: text(r.amount), date: day(r.raw.date), course: courses.label(r.raw.courseId) || NO_COURSE, notes: text(r.raw.notes) }) }, run: (r, v = {}) => save('budget', { ...costBody(v), action: 'resend-cost', id: r.id }) },
        { label: 'Cancel cost', tone: 'danger', show: r => ['Pending', 'Returned'].includes(r.stage) && isMe(r.raw.createdBy), run: r => save('budget', { action: 'cancel-cost', id: r.id }, 'Cost cancelled') },
      ],
      ...page.extras() as unknown as Partial<PageConfig<Row>>,
      more: r => fee(r) ? [
        ['Payment method', payments(r).map(p => `${money(num(p.amount))} · ${text(p.method)} · ${text(p.reference)} · ${dayText(p.date)}`).join(' · ') || 'Nothing paid yet'], ['Fee', `${money(num(r.raw.fee))}${num(r.raw.discount) ? ` less ${num(r.raw.discount)}%` : ''} · VAT ${num(r.raw.vat)}%`], ['Still to pay', money(owingOf(r.raw))],
        ...(num(r.raw.people) ? [['Students', String(num(r.raw.people))] as [string, string]] : []), ...(num(r.raw.refunded) ? [['Paid back', money(num(r.raw.refunded))] as [string, string]] : []),
        ...data.refunds.filter(x => x.invoiceId === r.id && x.status === WAITING).map((x): [string, string] => [`Refund ${text(x.ref)}`, `${money(num(x.amount))} waits for the ${page.seatName(x.waitingFor)}`]),
        ...(r.raw.sentAt ? [['Email opened', dayText(r.raw.sentAt)] as [string, string]] : []), ...(r.raw.remindedAt ? [['Last reminder', dayText(r.raw.remindedAt)] as [string, string]] : []), ...(text(r.raw.cancelReason) ? [['Cancelled', text(r.raw.cancelReason)] as [string, string]] : []),
      ] : back(r) ? [
        ...(headStep(r) && signed(r).length ? [[`Approved by the ${HEAD}`, data.names[signed(r)[0]] || signed(r)[0]] as [string, string]] : []),
        ['Invoice', text(r.raw.invoiceNo)], ['Reason', text(r.raw.reason)], ['Asked by', page.person(r.raw.createdBy)], ['Asked on', dayText(r.raw.date)], ...(r.stage === WAITING ? [['Waiting for', `the ${page.seatName(r.raw.waitingFor)}`] as [string, string]] : []),
        ...(r.stage === 'Paid back' ? [['Paid back', `${text(r.raw.method)} · ${text(r.raw.reference)} · ${dayText(r.raw.paidOn)} · ${text(r.raw.paidBy)}`] as [string, string]] : []), ...(text(r.raw.decisionReason) ? [['Rejected', text(r.raw.decisionReason)] as [string, string]] : []),
      ] : [
        ['Budget line', text(r.raw.category)], ['Course', courses.label(r.raw.courseId) || NO_COURSE], ['Asked by', page.person(r.raw.createdBy)], ...(text(r.raw.finance) ? [['Finance', text(r.raw.finance)] as [string, string]] : []), ...(r.stage === 'Pending' ? [['Waiting for', `the ${page.seatName(HEAD)}`] as [string, string]] : []),
        ...(text(r.raw.decisionReason) ? [['Reason', text(r.raw.decisionReason)] as [string, string]] : []), ...(text(r.raw.notes) ? [['Notes', text(r.raw.notes)] as [string, string]] : []),
      ],
    };
  }, [page, rows, data, today, year, save, isMe, staff, courses, guests, ask, say]);

  return <ProtoV2 label="Fees and budget"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} />{node}</ProtoV2>;
}
