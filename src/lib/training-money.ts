import { randomUUID } from 'node:crypto';
import { queryById } from '@/lib/db';
import { hasOrganizationAccess, isSystemAdministrator } from '@/lib/access-policy';
import { purchaseCodec } from '@/lib/finance-datasets';
import { amountField, refuseOwnDecision, saveRow, tableRows, textFields } from '@/lib/marketing-server';
import { clean, dateField, isActor, putRow, refuse, type Row } from '@/lib/project-records';
import { BUDGET_CHAIN, budgetLines, FINANCE, HEAD, LINES, NEW_MONEY, num, OPEN_ENROLMENT, owingOf, PAY_METHODS, refundable, round2, text, VAT, WAITING } from '@/lib/training-rules';
import { alertPeople, alertSeat, costRows, DEPARTMENT, financeBudget, headSeat, saveTrainingFiles, saveTrainingRecord, trainingRecords, type TrainingCommand } from '@/lib/training-server';
import { aed, afterInvoice, courseOf, done, idOf, invoicesOf, makeInvoice, newId, nextNo, personOf, reasonOf, record, row, stamped, unknown, type Handler } from '@/lib/training-flow';
import type { PurchaseRequest } from '@/types';

/* Training's money: invoices to outside trainees, costs that Finance buys, and the budget lines. */

const MONEY = ['training_records', 'training_invoices', 'training_payments', 'training_enrollments', 'training_batches'];
const COSTS = ['training_expenses', 'training_budgets', 'purchase_requests'];
const SPLIT = [...LINES];
const linesNow = (cmd: TrainingCommand) => budgetLines(tableRows(cmd.db, 'training_budgets'), costRows(cmd.db), cmd.today.slice(0, 4));

/** The purchase request Finance orders and pays; the paid invoice comes back to the budget line. */
function sendToFinance(cmd: TrainingCommand, cost: Row): string {
  const id = 'PR-' + randomUUID();
  const purchase: PurchaseRequest = {
    id, itemName: text(cost.description).slice(0, 300), description: [text(cost.vendor), text(cost.notes)].filter(Boolean).join(' · '), quantity: 1, estimatedCost: num(cost.amount), totalCost: num(cost.amount), department: DEPARTMENT, priority: 'Medium', status: 'Pending Manager Approval',
    requestedBy: cmd.actorName, requestedDate: cmd.today, approvedBy: '', approvedDate: '', attachments: [], notes: `Training cost ${text(cost.ref)}, ${text(cost.category)}`,
  };
  putRow(cmd.db, 'purchase_requests', purchaseCodec.toRow(purchase) as Row);
  return id;
}

const decided = (cmd: TrainingCommand) => cmd.action === 'approve' ? 'Approved' : cmd.action === 'return' ? 'Returned' : 'Rejected';

function decideCost(cmd: TrainingCommand, cost: Row) {
  if (cost.status !== 'Pending') refuse('This cost does not wait for a decision.', 409);
  if (!cmd.seats.includes(HEAD)) refuse(`This waits for the ${HEAD}.`, 403);
  refuseOwnDecision(cmd, [cost.createdBy]);
  const decision = decided(cmd);
  const reason = decision === 'Approved' ? clean(cmd.body.reason, 500) : reasonOf(cmd);
  const patch: Row = { status: decision, decisionReason: reason, decidedAt: cmd.now, approvedBy: decision === 'Approved' ? cmd.actorName : '' };
  if (decision === 'Approved') {
    const line = linesNow(cmd).find(item => item.line === cost.category);
    if (!line || line.free < num(cost.amount)) refuse(`${text(cost.category)} has ${aed(Math.max(0, line?.free || 0))} left. Ask for a budget transfer first.`, 409);
    patch.purchaseId = sendToFinance(cmd, cost);
  }
  saveRow(cmd.db, 'training_expenses', text(cost.id), patch);
  alertPeople(cmd, [cost.createdBy], `Cost ${decision.toLowerCase()}`, `${text(cost.ref)} · ${text(cost.description)}${reason ? `: ${reason}` : ''}`);
  return done(text(cost.id), `${cost.ref} · ${cost.description} · ${decision.toLowerCase()}${reason ? `: ${reason}` : ''}`, COSTS, { message: decision === 'Approved' ? 'Approved and sent to Finance' : decision });
}

/** Training's own manager signs first when there is one, and nobody is asked to sign a transfer they raised. */
const chainFor = (cmd: TrainingCommand) => {
  const ownHead = cmd.accounts.some(user => headSeat(user) && !hasOrganizationAccess(user));
  return BUDGET_CHAIN.filter(seat => seat !== HEAD || (ownHead && !headSeat(cmd.user)));
};
function decideTransfer(cmd: TrainingCommand, item: Row) {
  if (item.status !== WAITING) refuse('This is no longer waiting for a decision.', 409);
  const id = text(item.id);
  const seat = text(item.waitingFor);
  const signed = (Array.isArray(item.signed) ? item.signed : []) as string[];
  if (!cmd.seats.includes(seat)) refuse(`This waits for the ${seat}.`, 403);
  if (signed.includes(cmd.username) && !isSystemAdministrator(cmd.user)) refuse('You already approved an earlier step. Another approver must decide this one.', 403);
  refuseOwnDecision(cmd, [item.createdBy]);
  const decision = decided(cmd);
  const reason = decision === 'Approved' ? clean(cmd.body.reason, 500) : reasonOf(cmd);
  const title = `${item.ref} · ${item.from} to ${item.to} · ${aed(item.amount)}`;
  const save = (patch: Row) => saveTrainingRecord(cmd.db, 'transfer', id, patch, cmd.now);
  if (decision === 'Approved') {
    if (seat !== HEAD) checkMoney(cmd, item);
    const chain = item.chain as string[];
    const next = chain[chain.indexOf(seat) + 1];
    if (next) { save({ waitingFor: next, waitingSince: cmd.now, signed: [...signed, cmd.username] }); alertSeat(cmd, next, 'Budget transfer waits for you', title); return done(id, `${title} · ${seat} approved`, ['training_records'], { message: `Approved. The ${next} is next.` }); }
    const year = text(item.year);
    for (const [line, change] of [[item.from, -num(item.amount)], [item.to, num(item.amount)]] as const) {
      if (line === NEW_MONEY) continue;
      const held = tableRows(cmd.db, 'training_budgets').find(row => row.line === line && text(row.fiscalYear) === year);
      saveRow(cmd.db, 'training_budgets', text(held?.id) || newId('TBUD'), { line, fiscalYear: year, planned: round2(num(held?.planned) + change), updatedDate: cmd.now, ...(held ? {} : { createdBy: item.createdBy, createdDate: cmd.now }) });
    }
  }
  save({ status: decision === 'Approved' ? 'Applied' : decision, waitingFor: '', decidedAt: cmd.now, decisionReason: reason, signed: [...signed, cmd.username] });
  alertPeople(cmd, [item.createdBy], `Budget transfer ${decision.toLowerCase()}`, `${title}${reason ? `: ${reason}` : ''}`);
  return done(id, `${title} · ${seat}: ${decision}${reason ? `, ${reason}` : ''}`, ['training_records', 'training_budgets']);
}
/* ── Money that goes back ──────────────────────────────────────────────── */

const refundTitle = (item: Row) => `${text(item.ref)} · ${text(item.who)} · ${aed(item.amount)}`;
/** The Training Manager agrees when there is one; the Finance Manager pays the money back and writes down how. */
function decideRefund(cmd: TrainingCommand, item: Row) {
  if (item.status !== WAITING) refuse('This is no longer waiting for a decision.', 409);
  const id = text(item.id);
  const seat = text(item.waitingFor);
  const signed = (Array.isArray(item.signed) ? item.signed : []) as string[];
  if (!cmd.seats.includes(seat)) refuse(`This waits for the ${seat}.`, 403);
  if (signed.includes(cmd.username) && !isSystemAdministrator(cmd.user)) refuse('You already approved an earlier step. Another approver must decide this one.', 403);
  refuseOwnDecision(cmd, [item.createdBy]);
  const decision = decided(cmd);
  const title = refundTitle(item);
  const save = (patch: Row) => saveTrainingRecord(cmd.db, 'refund', id, patch, cmd.now);
  if (decision !== 'Approved') {
    const reason = reasonOf(cmd);
    save({ status: 'Rejected', waitingFor: '', decisionReason: reason, decidedAt: cmd.now, decidedBy: cmd.actorName });
    alertPeople(cmd, [item.createdBy], 'Refund rejected', `${title}: ${reason}`);
    return done(id, `${title} · rejected by the ${seat}: ${reason}`, MONEY, { message: 'Rejected' });
  }
  if (seat !== FINANCE) {
    save({ waitingFor: FINANCE, waitingSince: cmd.now, signed: [...signed, cmd.username] });
    alertSeat(cmd, FINANCE, 'Refund to pay back', title);
    return done(id, `${title} · ${seat} approved`, MONEY, { message: `Approved. The ${FINANCE} pays it back.` });
  }
  const invoice = row(cmd, 'training_invoices', text(item.invoiceId), 'Invoice');
  if (num(item.amount) > round2(num(invoice.paid) - num(invoice.refunded))) refuse('More than was paid on this invoice.', 409);
  const { method, reference } = textFields(cmd.body, { method: { label: 'payment method', options: PAY_METHODS }, reference: { label: 'payment reference', limit: 80 } });
  const date = dateField(cmd.body.date, 'date', true);
  if (date > cmd.today) refuse('The date is in the future.');
  if (date < text(item.date)) refuse('The date is before the refund was asked for.');
  save({ status: 'Paid back', waitingFor: '', method, reference, paidOn: date, paidBy: cmd.actorName, decidedAt: cmd.now, signed: [...signed, cmd.username] });
  saveTrainingFiles(cmd, cmd.body.files, id);
  const refunded = round2(num(invoice.refunded) + num(item.amount));
  const left = refunded >= num(invoice.paid);
  // With all the money back, or the person gone, nothing more is asked for on this invoice.
  saveRow(cmd.db, 'training_invoices', text(invoice.id), { refunded, ...(left ? { closed: true, outstanding: 0 } : {}), updatedDate: cmd.now });
  afterInvoice(cmd, { ...invoice, refunded });
  alertPeople(cmd, [item.createdBy], 'Refund paid back', `${title} · ${reference}`);
  return done(id, `${title} · paid back by ${method.toLowerCase()} (${reference})`, MONEY, { message: 'Paid back' });
}

/** New money must exist in Finance; money moved between lines must be free on the first one. */
function checkMoney(cmd: TrainingCommand, item: Row) {
  const lines = linesNow(cmd);
  if (item.from !== NEW_MONEY) {
    const free = lines.find(line => line.line === item.from)?.free || 0;
    if (free < num(item.amount)) refuse(`${text(item.from)} has ${aed(Math.max(0, free))} free.`, 409);
    return;
  }
  const planned = lines.reduce((sum, line) => sum + line.approved, 0);
  const given = financeBudget(cmd.db, cmd.today.slice(0, 4));
  if (planned + num(item.amount) > given) refuse(`Finance has given Training ${aed(given)} and ${aed(planned)} is already on the lines. Add to the department budget in Finance first.`, 409);
}

export const budget: Handler = cmd => {
  const { action, body, db } = cmd;
  if (action === 'invoice') {
    const person = personOf(cmd, body.studentId);
    if (person.kind !== 'Outside') refuse('Only outside trainees pay a fee.');
    const course = courseOf(cmd);
    const open = tableRows(db, 'training_enrollments').find(item => item.studentId === person.id && item.courseId === course.id && !['Cancelled', 'Rejected'].includes(text(item.status)));
    if (open && invoicesOf(cmd, open.id).length) refuse(`${person.name} already has an invoice for ${text(course.name)}.`, 409);
    const invoice = makeInvoice(cmd, { person, course, enrolmentId: text(open?.id), amount: amountField(body.amount, 'amount'), discount: amountField(body.discount, 'discount', { optional: true, max: 100 }), vat: VAT.includes(text(body.vat)) ? num(body.vat) : refuse('Choose the VAT.'), due: dateField(body.due, 'due date', true) });
    return done(text(invoice.id), `${invoice.invoiceNo} · ${person.name} · ${aed(invoice.amount)}`, MONEY, { message: `Invoice ${text(invoice.invoiceNo)} made` });
  }
  if (action === 'pay' || action === 'sent' || action === 'remind' || action === 'cancel-invoice' || action === 'refund') {
    const invoice = row(cmd, 'training_invoices', idOf(cmd), 'Invoice');
    const id = text(invoice.id);
    const owing = owingOf(invoice);
    if (invoice.status === 'Cancelled') refuse('This invoice is cancelled.', 409);
    if (action === 'sent' || action === 'remind') { if (action === 'remind' && !owing) refuse('This invoice is paid.', 409); saveRow(db, 'training_invoices', id, action === 'sent' ? { sentAt: cmd.now } : { remindedAt: cmd.now }); return done(id, `${invoice.invoiceNo} · ${action === 'sent' ? 'email opened' : 'reminder opened'}`, MONEY); }
    if (action === 'cancel-invoice') {
      if (num(invoice.paid)) refuse('Money was already received on this invoice.', 409);
      const reason = reasonOf(cmd);
      const waiting = text(invoice.enrollmentId) ? queryById(db, 'training_enrollments', text(invoice.enrollmentId)) : null;
      if (waiting && waiting.status === 'Manager approved') refuse('The enrolment waits for this payment. Cancel the enrolment instead.', 409);
      if (text(invoice.bookingId) && tableRows(db, 'training_enrollments').some(item => item.invoiceId === id && OPEN_ENROLMENT.includes(text(item.status)))) refuse('This invoice belongs to a group that is booked. Cancel the group instead.', 409);
      saveRow(db, 'training_invoices', id, { status: 'Cancelled', outstanding: 0, cancelReason: reason, updatedDate: cmd.now });
      return done(id, `${invoice.invoiceNo} · cancelled: ${reason}`, MONEY);
    }
    if (action === 'refund') {
      const amount = amountField(body.amount, 'amount') || refuse('Enter the amount.');
      const free = refundable(invoice, trainingRecords(db, 'refund'));
      if (amount > free) refuse(free ? `Only ${aed(free)} can go back on this invoice.` : 'Nothing can go back on this invoice.', 409);
      const reason = reasonOf(cmd);
      const ref = nextNo(cmd, trainingRecords(db, 'refund').map(item => item.ref), `TREF-${cmd.today.slice(2, 4)}-`);
      const chain = chainFor(cmd).filter(seat => seat === HEAD || seat === FINANCE);
      const key = newId('REF');
      saveTrainingRecord(db, 'refund', key, { ref, invoiceId: id, invoiceNo: invoice.invoiceNo, who: invoice.studentName, courseName: invoice.courseName, amount, reason, date: cmd.today, status: WAITING, waitingFor: chain[0], waitingSince: cmd.now, signed: [], createdBy: cmd.username }, cmd.now);
      saveTrainingFiles(cmd, body.files, key);
      alertSeat(cmd, chain[0], chain[0] === FINANCE ? 'Refund to pay back' : 'Refund waits for you', `${ref} · ${text(invoice.studentName)} · ${aed(amount)}`);
      return done(key, `${ref} · ${text(invoice.studentName)} · ${aed(amount)} on ${text(invoice.invoiceNo)}: ${reason}`, MONEY, { message: `Sent to the ${chain[0]}` });
    }
    if (!owing) refuse(invoice.closed ? 'Nothing more is asked for on this invoice.' : 'This invoice is already paid.', 409);
    const amount = amountField(body.amount, 'amount') || refuse('Enter the amount.');
    if (amount > owing) refuse(`Only ${aed(owing)} is open on this invoice.`);
    const { method, reference } = textFields(body, { method: { label: 'payment method', options: PAY_METHODS }, reference: { label: 'receipt number', limit: 80 } });
    const date = dateField(body.date, 'payment date', true);
    if (date > cmd.today) refuse('The payment date is in the future.');
    if (tableRows(db, 'training_payments').some(item => item.reference === reference && item.method === method)) refuse('A payment with this receipt number is already recorded.', 409);
    const payment = newId('PAY');
    saveRow(db, 'training_payments', payment, { invoiceId: id, amount, method, date, reference, status: 'Completed', ...stamped(cmd) });
    saveTrainingFiles(cmd, body.files, id);
    const paid = round2(num(invoice.paid) + amount);
    const left = round2(num(invoice.amount) - paid);
    saveRow(db, 'training_invoices', id, { paid, outstanding: left, status: left > 0 ? 'Part paid' : 'Paid', updatedDate: cmd.now });
    if (text(invoice.enrollmentId)) saveRow(db, 'training_enrollments', text(invoice.enrollmentId), { total: num(invoice.amount), paid, outstanding: left, paymentStatus: left > 0 ? 'Part paid' : 'Paid' });
    const status = afterInvoice(cmd, { ...invoice, paid });
    const seat = left > 0 ? `${aed(left)} still open` : status === 'Enrolled' ? 'Paid. The trainee is enrolled.' : status === 'Waitlisted' ? 'Paid. The class is full, so the trainee is on the waiting list.' : 'Paid';
    return done(id, `${invoice.invoiceNo} · ${aed(amount)} received (${reference})`, MONEY, { message: seat });
  }
  const costInput = () => {
    const words = textFields(body, { item: { label: 'item', limit: 200 }, line: { label: 'budget line', options: SPLIT }, supplier: { label: 'supplier', limit: 200 }, notes: { label: 'notes', optional: true, limit: 1000 } });
    const course = clean(body.courseId, 140) ? courseOf(cmd) : null;
    const date = dateField(body.date, 'date', true);
    if (date.slice(0, 4) !== cmd.today.slice(0, 4)) refuse('Choose a day in this year.');
    return { description: words.item, category: words.line, vendor: words.supplier, notes: words.notes, amount: amountField(body.amount, 'amount') || refuse('Enter the amount.'), date, courseId: course?.id || '', courseName: course?.name || '' };
  };
  if (action === 'cost') {
    const input = costInput();
    const id = newId('EXP');
    const ref = nextNo(cmd, tableRows(db, 'training_expenses').map(item => item.ref), `TEXP-${cmd.today.slice(2, 4)}-`);
    saveRow(db, 'training_expenses', id, { ...input, ref, status: 'Pending', ...stamped(cmd) });
    saveTrainingFiles(cmd, body.files, id);
    alertSeat(cmd, HEAD, 'Training cost waits for you', `${ref} · ${input.description} · ${aed(input.amount)}`);
    return done(id, `${ref} · ${input.description} · ${aed(input.amount)}`, COSTS, { message: 'Sent for approval' });
  }
  if (action === 'resend-cost' || action === 'cancel-cost') {
    const cost = row(cmd, 'training_expenses', idOf(cmd), 'Cost');
    if (!isActor(cmd, cost.createdBy)) refuse('Only the person who asked can change this.', 403);
    if (action === 'cancel-cost') { if (!['Pending', 'Returned'].includes(text(cost.status))) refuse('This cost is already decided.', 409); saveRow(db, 'training_expenses', text(cost.id), { status: 'Cancelled' }); return done(text(cost.id), `${cost.ref} · cancelled`, COSTS); }
    if (cost.status !== 'Returned') refuse('Only a returned cost can be sent again.', 409);
    const input = costInput();
    saveRow(db, 'training_expenses', text(cost.id), { ...input, status: 'Pending', decisionReason: '', updatedDate: cmd.now });
    saveTrainingFiles(cmd, body.files, text(cost.id));
    alertSeat(cmd, HEAD, 'Training cost waits for you', `${text(cost.ref)} · ${input.description} · ${aed(input.amount)}`);
    return done(text(cost.id), `${cost.ref} · sent again`, COSTS);
  }
  const transferInput = (): Row => {
    const words = textFields(body, { from: { label: 'line the money comes from', options: [NEW_MONEY, ...LINES] }, to: { label: 'line the money goes to', options: LINES }, reason: { label: 'reason', limit: 1000 } });
    if (words.from === words.to) refuse('Choose two different lines.');
    return { ...words, amount: amountField(body.amount, 'amount') || refuse('Enter the amount.') };
  };
  if (action === 'transfer' || action === 'resend-transfer') {
    const before = action === 'resend-transfer' ? record(cmd, 'transfer', idOf(cmd), 'Transfer') : null;
    if (before && (before.status !== 'Returned' || !isActor(cmd, before.createdBy))) refuse('Only its owner can send a returned request again.', 409);
    const input = transferInput();
    if (input.from !== NEW_MONEY) checkMoney(cmd, input);
    const id = text(before?.id) || newId('TRF');
    const ref = text(before?.ref) || nextNo(cmd, trainingRecords(db, 'transfer').map(item => item.ref), `TBT-${cmd.today.slice(2, 4)}-`);
    const chain = chainFor(cmd);
    saveTrainingRecord(db, 'transfer', id, { ...input, ref, year: cmd.today.slice(0, 4), status: WAITING, chain, waitingFor: chain[0], waitingSince: cmd.now, signed: [], decisionReason: '', createdBy: cmd.username }, cmd.now);
    saveTrainingFiles(cmd, body.files, id);
    alertSeat(cmd, chain[0], 'Budget transfer waits for you', `${ref} · ${input.from} to ${input.to} · ${aed(input.amount)}`);
    return done(id, `${ref} · ${input.from} to ${input.to} · ${aed(input.amount)}`, ['training_records'], { message: `Sent to the ${chain[0] || FINANCE}` });
  }
  if (action === 'withdraw-refund') {
    const item = record(cmd, 'refund', idOf(cmd), 'Refund');
    if (!isActor(cmd, item.createdBy)) refuse('Only the person who asked can take this back.', 403);
    if (item.status !== WAITING) refuse('This request is already decided.', 409);
    saveTrainingRecord(db, 'refund', text(item.id), { status: 'Withdrawn', waitingFor: '' }, cmd.now);
    return done(text(item.id), `${refundTitle(item)} · taken back`, MONEY);
  }
  if (action === 'withdraw') {
    const item = record(cmd, 'transfer', idOf(cmd), 'Transfer');
    if (!isActor(cmd, item.createdBy)) refuse('Only the person who asked can take this back.', 403);
    if (![WAITING, 'Returned'].includes(text(item.status))) refuse('This request is already decided.', 409);
    saveTrainingRecord(db, 'transfer', text(item.id), { status: 'Withdrawn', waitingFor: '' }, cmd.now);
    return done(text(item.id), `${item.ref} · taken back`, ['training_records']);
  }
  if (!['approve', 'return', 'reject'].includes(action)) return unknown();
  const id = idOf(cmd);
  const transfer = trainingRecords(db, 'transfer').find(item => item.id === id);
  const refund = trainingRecords(db, 'refund').find(item => item.id === id);
  if (refund) return decideRefund(cmd, refund);
  return transfer ? decideTransfer(cmd, transfer) : decideCost(cmd, row(cmd, 'training_expenses', id, 'Cost'));
};
