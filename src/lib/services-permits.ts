import { saveRow, textFields, amountField, type FieldRule } from '@/lib/marketing-server';
import { clean, dateField, putRow, refuse, type Row } from '@/lib/project-records';
import { issueDocumentNumber } from '@/lib/document-number';
import { aed, askInvoice, DECIDE, decide, done, freeOperator, idOf, invoiceOf, INVOICE_STAMPS, mayChange, mustHead, mustStaff, newCode, newId, permitsOf, placesOf, reasonOf, record, removeRow, row, unknown, wholeField, words, type Handler } from '@/lib/services-base';
import {
  CATEGORIES, day, documentsFor, FINANCE, HEAD, invoiceLive, invoiceStage, isLong, linesOf, missingDocuments, NOTICE_DAYS, noticeStage, num, PAY_WAYS, PERMIT_TYPES, permitRef, permitStage, permitTitle, plain, text, VAT_CHOICES,
} from '@/lib/services-rules';
import { alertPeople, alertSeat, invoiceRows, nextSvcNumber, operatorRows, saveSvcFiles, saveSvcRecord, staffNames, svcRecords, type ServicesCommand } from '@/lib/services-server';

/* Permits and the money they bring. */

const PERMITS = 'permits';
const FACE: Record<string, FieldRule> = {
  company: { label: 'company' }, tradeLicense: { label: 'trade licence number', limit: 80 }, contact: { label: 'contact person' }, mobile: { label: 'mobile number', limit: 40 }, email: { label: 'email', limit: 160 },
  type: { label: 'type', options: PERMIT_TYPES }, category: { label: 'category', options: CATEGORIES }, subject: { label: 'short description', optional: true, limit: 120 }, notes: { label: 'note', optional: true, limit: 2000 },
};
function permitInput(cmd: ServicesCommand, draft: boolean): Row {
  const next = textFields(cmd.body, FACE, draft);
  if (next.email && !/^\S+@\S+\.\S+$/.test(next.email)) refuse('Enter a valid email.');
  if (draft && !next.company) refuse('Enter the company.');
  const sites = placesOf(cmd.body.sites);
  const [startDate, expiryDate] = [dateField(cmd.body.startDate, 'first day', !draft), dateField(cmd.body.expiryDate, 'last day', !draft)];
  if (!draft && !sites.length) refuse('Enter the sites.');
  if (startDate && expiryDate && expiryDate < startDate) refuse('The last day is before the first day.');
  if (!draft && expiryDate < cmd.today) refuse('The last day has passed.');
  const papers = words(cmd.body.papers).filter(name => documentsFor(svcRecords(cmd.db, 'fee-rule'), next.type).includes(name));
  return { ...next, sites, startDate, expiryDate, papers };
}

/** Gives the permit its number and its certificate code. A renewal closes the permit it replaces. */
function issue(cmd: ServicesCommand, permit: Row, patch: Row = {}): string {
  const all = permitsOf(cmd);
  const permitNo = nextSvcNumber(cmd.db, all.map(item => item.permitNo), `PMT-${cmd.today.slice(0, 4)}-`, 3);
  const invoice = invoiceOf(cmd, permit.invoiceId);
  saveRow(cmd.db, PERMITS, text(permit.id), { ...patch, status: 'Issued', permitNo, issuedDate: cmd.today, issuedAt: cmd.now, issuedBy: cmd.actorName, code: newCode(), revenue: num(patch.fee ?? permit.fee), invoice: text(invoice?.invoiceNo), paymentDate: text(invoice?.paidOn), updatedAt: cmd.now });
  if (permit.renewalOf) saveRow(cmd.db, PERMITS, text(permit.renewalOf), { status: 'Renewed', renewedBy: permit.id, renewedByNo: permitNo, updatedAt: cmd.now });
  alertPeople(cmd, [permit.createdBy], 'Permit issued', `${permitNo}: ${permit.company}`);
  return permitNo;
}

export const permits: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = [PERMITS];
  const save = (key: string, patch: Row) => saveRow(db, PERMITS, key, { ...patch, updatedAt: cmd.now });
  const nextKey = () => nextSvcNumber(db, permitsOf(cmd).map(item => item.id), `PRM-${cmd.today.slice(0, 4)}-`, 3);
  const tellTeam = (key: string, permit: Row) => alertPeople(cmd, staffNames(cmd.accounts), 'New permit application', `${key}: ${permit.company}, ${permit.type}`);
  if (action === 'create' || action === 'draft') {
    mustStaff(cmd);
    const next = permitInput(cmd, action === 'draft');
    const operator = freeOperator(cmd, next);
    const key = nextKey();
    const sent = action === 'create' ? { status: 'Applied', sentAt: cmd.now } : { status: 'Draft' };
    save(key, { ...next, ...sent, operatorId: operator?.id || '', submittedDate: cmd.today, createdBy: cmd.username, createdAt: cmd.now });
    if (!saveSvcFiles(cmd, body.files, key) && action === 'create') refuse('Attach the documents.');
    if (action === 'create') tellTeam(key, next);
    return done(key, `${next.company}: ${next.type || 'permit'}${action === 'draft' ? ' · draft' : ''}`, stamps, { message: action === 'draft' ? 'Draft saved' : `${key} is waiting for the document check` });
  }
  const key = idOf(cmd);
  const permit = row(cmd, PERMITS, key, 'Permit');
  const stage = permitStage(permit, cmd.today, cmd.settings.grace);
  const title = `${permitRef(permit)} ${permit.company}`;
  const must = (stages: string[], words1: string) => { if (!stages.includes(stage)) refuse(words1, 409); };
  const invoice = () => invoiceOf(cmd, permit.invoiceId);

  if (action === 'update' || action === 'send') {
    mustStaff(cmd);
    must(['Draft', 'Applied'], 'Only an application that is not checked yet can be changed.');
    const sending = action === 'send' || stage === 'Applied';
    const next = permitInput(cmd, !sending);
    const operator = freeOperator(cmd, next);
    saveSvcFiles(cmd, body.files, key);
    if (sending && !db.exec('SELECT 1 FROM services_files WHERE recordId = ? LIMIT 1', [key]).length) refuse('Attach the documents.');
    // The clock of a returned application starts again when it comes back complete.
    save(key, { ...next, operatorId: operator?.id || '', ...(sending ? { status: 'Applied', returnReason: '', ...(stage === 'Draft' || permit.returnReason ? { sentAt: cmd.now, submittedDate: cmd.today } : {}) } : {}) });
    if (sending && stage === 'Draft') tellTeam(key, next);
    return done(key, `${title} · ${action === 'send' ? 'sent' : permit.returnReason ? 'corrected and sent again' : 'changed'}`, stamps, { message: sending && (stage === 'Draft' || permit.returnReason) ? 'Sent for the document check' : 'Permit saved' });
  }
  if (action === 'delete') {
    must(['Draft', 'Applied'], 'A permit that was checked stays in the register.');
    mayChange(cmd, permit);
    removeRow(cmd, PERMITS, key);
    return done(key, `Deleted: ${title}`, stamps);
  }
  if (action === 'check') {
    mustStaff(cmd);
    must(['Applied'], 'The documents of this permit are already checked.');
    freeOperator(cmd, permit);
    const papers = words(body.papers);
    const missing = missingDocuments({ ...permit, papers }, svcRecords(db, 'fee-rule'));
    if (missing.length) refuse(`Still missing: ${missing.join(', ')}. Return the application for documents.`, 409);
    save(key, { papers, status: 'Under review', returnReason: '', checkedAt: cmd.now, checkedBy: cmd.actorName, waitingSince: cmd.now });
    alertSeat(cmd, HEAD, 'Permit waiting for you', title, [permit.createdBy]);
    return done(key, `${title} · documents checked`, stamps, { message: 'Documents are complete. The manager decides now.' });
  }
  if (action === 'return' && stage === 'Applied') {
    mustStaff(cmd);
    const reason = reasonOf(cmd);
    save(key, { returnReason: reason, returnedAt: cmd.now });
    alertPeople(cmd, [permit.createdBy], 'Application returned for documents', `${title}: ${reason}`);
    return done(key, `${title} · returned: ${reason}`, stamps, { message: 'Returned for documents' });
  }
  if (DECIDE.includes(action)) {
    must(action === 'reject' ? ['Applied', 'Under review', 'Waiting payment'] : ['Under review'], 'This permit is not waiting for a decision.');
    if (action === 'reject' && invoiceLive(invoice())) refuse('Finance must cancel the invoice first.', 409);
    const { decision, reason, text: words1 } = decide(cmd, HEAD, 'Permit', title, [permit.createdBy]);
    if (decision === 'Returned') save(key, { status: 'Applied', returnReason: reason, returnedAt: cmd.now });
    if (decision === 'Rejected') save(key, { status: 'Rejected', rejectReason: reason, decidedAt: cmd.now, decidedBy: cmd.actorName });
    if (decision !== 'Approved') return done(key, `${title} · ${words1}`, stamps, { message: `Permit ${decision.toLowerCase()}` });
    freeOperator(cmd, permit);
    if (day(permit.expiryDate) < cmd.today) refuse('The last day has passed. Return the application instead.', 409);
    const fee = amountField(body.fee, 'fee');
    const { vat } = textFields(body, { vat: { label: 'VAT treatment', options: VAT_CHOICES } });
    const patch = { fee, vat, approvedAt: cmd.now, approvedBy: cmd.actorName, decidedBy: cmd.actorName };
    if (!fee) { const no = issue(cmd, permit, patch); return done(key, `${title} · approved without a fee · ${no}`, stamps, { message: `Approved without a fee. ${no} is issued.` }); }
    save(key, { ...patch, status: 'Waiting payment' });
    return done(key, `${title} · approved · fee ${aed(fee)}, ${vat}`, stamps, { message: 'Approved. Ask Finance for the invoice now.' });
  }
  const notRefunded = () => { const bill = invoice(); if (bill && invoiceStage(bill, cmd.today) === 'Refunded') refuse('The fee of this permit was refunded, so it stays stopped. Make a new permit.', 409); };
  if (action === 'invoice') {
    mustStaff(cmd);
    must(['Waiting payment'], 'Only an approved permit gets an invoice.');
    const invoiceId = askInvoice(cmd, { for: 'permit', refId: key, ref: key, title: `${permitTitle(permit)}${permit.renewalOf ? ' renewal' : ''}`, payer: text(permit.company), email: text(permit.email), phone: text(permit.mobile), operatorId: text(permit.operatorId), amount: num(permit.fee), vat: text(permit.vat), before: permit.invoiceId });
    save(key, { invoiceId });
    return done(key, `${title} · invoice asked, ${aed(permit.fee)}`, [...stamps, ...INVOICE_STAMPS], { message: 'The draft invoice is in Finance, Receivables.' });
  }
  if (action === 'issue') {
    mustStaff(cmd);
    must(['Waiting payment'], 'Only an approved permit can be issued.');
    const bill = invoice();
    if (!bill || !invoiceLive(bill)) return refuse('Ask Finance for the invoice first.', 409);
    if (invoiceStage(bill, cmd.today) !== 'Paid') refuse(num(bill.paidAmount) ? `Only ${aed(bill.paidAmount)} of ${aed(bill.totalAmount)} is paid.` : 'The invoice is not paid yet. Finance records the payment.', 409);
    if (day(permit.expiryDate) < cmd.today) refuse('The last day of this permit has passed.', 409);
    freeOperator(cmd, permit);
    const no = issue(cmd, permit);
    return done(key, `${title} · issued as ${no}`, stamps, { message: `${no} is issued. The certificate is ready to print.` });
  }
  if (action === 'suspend') {
    mustHead(cmd, 'suspend a permit');
    must(['Issued', 'Renewal due'], 'Only a permit that is running can be suspended.');
    const reason = reasonOf(cmd);
    save(key, { status: 'Suspended', suspendReason: reason, suspendedAt: cmd.now });
    return done(key, `${title} · suspended: ${reason}`, stamps, { message: 'Suspended. The certificate shows it at once.' });
  }
  if (action === 'lift') {
    mustHead(cmd, 'end a suspension');
    must(['Suspended'], 'This permit is not suspended.');
    notRefunded();
    save(key, { status: 'Issued', suspendReason: '', liftedAt: cmd.now });
    return done(key, `${title} · suspension ended: ${reasonOf(cmd)}`, stamps, { message: 'The permit is valid again' });
  }
  if (action === 'renew') {
    mustStaff(cmd);
    must(['Issued', 'Renewal due', 'Expired'], stage === 'Renewed' ? 'This permit is already renewed.' : 'Only an issued permit can be renewed.');
    const open = permitsOf(cmd).find(item => item.renewalOf === key && permitStage(item, cmd.today) !== 'Rejected');
    if (open) refuse(`${open.id} is already the renewal of this permit.`, 409);
    freeOperator(cmd, permit);
    const next = permitInput(cmd, false);
    if (plain(next.company) !== plain(permit.company)) refuse('A renewal stays with the same company. Make a new permit for another one.');
    if (day(next.expiryDate) <= day(permit.expiryDate)) refuse('The new last day must be after the present one.');
    const id = nextKey();
    save(id, { ...next, status: 'Applied', renewalOf: key, renewalOfNo: permitRef(permit), operatorId: permit.operatorId || operatorRows(db).find(item => plain(item.name) === plain(permit.company))?.id || '', submittedDate: cmd.today, sentAt: cmd.now, createdBy: cmd.username, createdAt: cmd.now });
    if (!saveSvcFiles(cmd, body.files, id)) refuse('Attach the documents.');
    return done(id, `${title} · renewal asked until ${next.expiryDate}`, stamps, { message: `${id} is the renewal. It waits for the document check.` });
  }
  if (action === 'notice') {
    mustStaff(cmd);
    if (!isLong(permit) || !['Renewal due', 'Expired'].includes(stage)) refuse('This permit does not need a renewal notice now.', 409);
    const days = noticeStage(permit, cmd.today) || NOTICE_DAYS[NOTICE_DAYS.length - 1];
    const id = `SNT:${key}:${day(permit.expiryDate)}:${days}`;
    saveSvcRecord(db, 'notice', id, { permitId: key, days, until: day(permit.expiryDate), sentAt: cmd.now, sentBy: cmd.actorName }, cmd.now);
    return done(key, `${title} · renewal notice written, ends ${day(permit.expiryDate)}`, [], { message: 'Renewal notice kept' });
  }
  if (action === 'certificate') {
    mustStaff(cmd);
    if (!['Issued', 'Renewal due', 'Expired', 'Suspended', 'Renewed'].includes(stage)) refuse('Only an issued permit has a certificate.', 409);
    notRefunded();
    const code = text(permit.code) || newCode();
    if (!permit.code) save(key, { code });
    return done(key, `${title} · certificate opened`, stamps, { code, message: 'Certificate ready' });
  }
  return unknown();
};

export const fees: Handler = cmd => {
  const { action, body, db } = cmd;
  if (action === 'rule') {
    mustHead(cmd, 'change the fee schedule');
    const next = textFields(body, { type: { label: 'type', options: PERMIT_TYPES }, category: { label: 'category', options: CATEGORIES, optional: true }, vat: { label: 'VAT treatment', options: VAT_CHOICES } });
    const amount = amountField(body.amount, 'fee');
    const documents = linesOf(clean(body.documents, 2000)).map(item => item.replace(/,/g, ' ')).slice(0, 20);
    const id = `fee:${next.type}:${next.category}`;
    saveSvcRecord(db, 'fee-rule', id, { ...next, amount, ...(documents.length && !next.category ? { documents } : {}), by: cmd.actorName, at: cmd.now }, cmd.now);
    return done(id, `${next.type}${next.category ? ` ${next.category}` : ''}: ${aed(amount)}, ${next.vat}`, [], { message: 'Fee schedule saved' });
  }
  if (action === 'grace') {
    mustHead(cmd, 'change the grace period');
    const grace = wholeField(body.grace, 'number of days', { max: 90 });
    saveSvcRecord(db, 'settings', 'settings', { grace }, cmd.now);
    return done('settings', `Grace period ${grace} days`, [], { message: grace ? `A permit now expires ${grace} days after its last day` : 'A permit expires after its last day' });
  }
  const key = idOf(cmd);
  const invoice = invoiceRows(db).find(item => item.id === key) || refuse('Invoice not found.', 404);
  const stage = invoiceStage(invoice, cmd.today);
  const title = `${invoice.invoiceNo || invoice.ref} ${invoice.payer}`;
  const keep = (patch: Row) => saveSvcRecord(db, 'invoice', key, patch, cmd.now);
  if (action === 'remind') {
    mustStaff(cmd);
    if (!['Sent', 'Part paid', 'Overdue'].includes(stage)) refuse('Only an unpaid invoice needs a reminder.', 409);
    saveSvcRecord(db, 'reminder', newId('SRM'), { invoiceId: key, by: cmd.actorName, date: cmd.today }, cmd.now);
    return done(key, `${title} · reminder written`, [], { message: 'Reminder kept' });
  }
  if (action === 'payment') {
    mustStaff(cmd);
    if (!['Sent', 'Part paid', 'Overdue'].includes(stage)) refuse(stage === 'With Finance' ? 'Finance has not sent this invoice yet.' : 'This invoice is not waiting for money.', 409);
    const next = textFields(body, { method: { label: 'way of payment', options: PAY_WAYS }, reference: { label: 'payment reference', limit: 120 } });
    const amount = amountField(body.amount, 'amount') || refuse('Enter the amount.');
    const date = dateField(body.date, 'payment day', true);
    if (date > cmd.today) refuse('The payment day is in the future.');
    keep({ proof: { ...next, amount, date, by: cmd.actorName, at: cmd.now } });
    saveSvcFiles(cmd, body.files, key);
    alertSeat(cmd, FINANCE, 'Payment to record', `${title}: ${aed(amount)}, ${next.method}, ${next.reference}`);
    return done(key, `${title} · payment told to Finance: ${aed(amount)}, ${next.method}, ${next.reference}`, [], { message: 'Finance has the proof. The invoice becomes Paid when Finance records the receipt.' });
  }
  if (action === 'refund') {
    mustStaff(cmd);
    if (stage !== 'Paid') refuse('Only a paid invoice can be refunded.', 409);
    if (record(cmd, 'invoice', key, 'Invoice').refundAsked) refuse('A refund is already asked for.', 409);
    const reason = reasonOf(cmd);
    keep({ refundAsked: true, refundReason: reason, refundAt: cmd.now, refundBy: cmd.username });
    alertSeat(cmd, FINANCE, 'Refund waiting for you', `${title}, ${aed(invoice.totalAmount)}: ${reason}`);
    return done(key, `${title} · refund asked: ${reason}`, [], { message: 'Sent to Finance' });
  }
  if (action === 'approve' || action === 'reject') {
    if (!invoice.refundAsked || invoice.refundedAt) refuse('No refund is waiting for this invoice.', 409);
    if (action === 'reject') {
      const { text: words1 } = decide(cmd, FINANCE, 'Refund', title, [invoice.refundBy]);
      keep({ refundAsked: false, refundAnswer: words1 });
      return done(key, `${title} · refund ${words1}`, [], { message: 'Refund refused' });
    }
    const next = textFields(body, { reference: { label: 'refund reference', limit: 120 } });
    decide(cmd, FINANCE, 'Refund', title, [invoice.refundBy]);
    const id = newId('CN');
    const creditNo = issueDocumentNumber(db, 'CN', cmd.today, 'credit-note:' + id);
    const source = row(cmd, 'customer_invoices', key, 'Invoice');
    putRow(db, 'credit_notes', { id, creditNo, customerId: source.customerId, invoiceId: key, date: cmd.today, amount: num(source.totalAmount), reason: text(invoice.refundReason), status: 'Draft', createdBy: cmd.username, createdAt: cmd.now });
    keep({ refundedAt: cmd.now, refundReference: next.reference, creditNo });
    // The fine is unpaid again, so Destinations can cancel it, or it is invoiced once more.
    if (invoice.for === 'fine') { const fine = row(cmd, 'fines', text(invoice.refId), 'Fine'); saveRow(db, 'fines', text(fine.id), { status: fine.status === 'Paid' ? 'Confirmed' : fine.status, invoiceId: '', paymentStatus: 'Refunded', paidAmount: 0, paymentDate: '', receiptNo: '', updatedDate: cmd.now }); }
    // A permit is valid only while its fee is paid.
    if (invoice.for === 'permit') { const permit = row(cmd, 'permits', text(invoice.refId), 'Permit'); if (['Issued', 'Renewal due'].includes(permitStage(permit, cmd.today))) saveRow(db, 'permits', text(permit.id), { status: 'Suspended', suspendReason: 'The fee was refunded', suspendedAt: cmd.now }); }
    return done(key, `${title} · refunded, ${next.reference}, credit note ${creditNo}`, ['credit_notes', 'fines', 'permits'], { message: `Refund kept. Credit note ${creditNo} is a draft in Finance.` });
  }
  return unknown();
};
