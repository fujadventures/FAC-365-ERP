import { randomBytes, randomUUID } from 'node:crypto';
import { queryById } from '@/lib/db';
import { amountField, refuseOwnDecision, tableRows, unpack } from '@/lib/marketing-server';
import { clean, isActor, refuse, type CommandResult, type Row } from '@/lib/project-records';
import { DEPARTMENT, alertPeople, alertSeat, invoiceRows, operatorRows, saveSvcRecord, svcRecords, violationRows, type ServicesCommand } from '@/lib/services-server';
import { createDraftInvoice, customerFor } from '@/lib/ar-draft';
import { ALL_SITES, FINANCE, HEAD, invoiceLive, needsReview, num, ofOperator, operatorFor, plain, sameHolder, text, VAT } from '@/lib/services-rules';

/* Small helpers every Services handler uses. */

export type Handler = (cmd: ServicesCommand) => CommandResult;
export const done = (target: string, details: string, stamps: string[] = [], body: Row = {}): CommandResult => ({ target, details, stamps, body: { id: target, ...body } });
export const DECIDE = ['approve', 'return', 'reject'];
export const aed = (n: unknown) => 'AED ' + num(n).toLocaleString('en-US');
export const newId = (prefix: string) => `${prefix}-${randomUUID()}`;
/** The random code of a public check page; nobody can guess the next one. */
export const newCode = () => randomBytes(12).toString('hex');
export const idOf = (cmd: ServicesCommand) => clean(cmd.body.id, 140) || refuse('Select a record.');
export const reasonOf = (cmd: ServicesCommand) => clean(cmd.body.reason, 1000) || refuse('Enter the reason.');
export const unknown = () => refuse('Unknown action.');
export const isHead = (cmd: ServicesCommand) => cmd.seats.includes(HEAD);
export const mustStaff = (cmd: ServicesCommand) => { if (!cmd.staff) refuse('Services access is required.', 403); };
export const mustHead = (cmd: ServicesCommand, what: string) => { if (!isHead(cmd)) refuse(`Only the ${HEAD} can ${what}.`, 403); };
export const mayChange = (cmd: ServicesCommand, item: Row, ...people: unknown[]) => {
  if (!isHead(cmd) && ![item.createdBy, ...people].some(who => isActor(cmd, who))) refuse(`Only its owner or the ${HEAD} can change this.`, 403);
};
/** "a, b" from a list where several may be chosen. */
export const words = (value: unknown) => [...new Set(text(value).split(',').map(item => item.trim()).filter(Boolean))].slice(0, 40);
export const placesOf = (value: unknown) => { const list = words(clean(value, 1000)); return list.some(item => plain(item) === plain(ALL_SITES)) ? [ALL_SITES] : list; };
export const wholeField = (value: unknown, label: string, { min = 0, max = 1e6 } = {}) => {
  const n = amountField(value, label, { max, optional: min === 0 });
  return Number.isInteger(n) && n >= min ? n : refuse(`Enter a valid ${label}.`);
};
export const row = (cmd: ServicesCommand, table: string, key: string, name: string): Row => {
  const found = queryById(cmd.db, table, key);
  return found ? unpack(found) : refuse(`${name} not found.`, 404);
};
export const record = (cmd: ServicesCommand, kind: string, key: string, name: string): Row => svcRecords(cmd.db, kind).find(item => item.id === key) || refuse(`${name} not found.`, 404);
export const removeRow = (cmd: ServicesCommand, table: string, key: string) => { cmd.db.run(`DELETE FROM "${table}" WHERE id = ?`, [key]); cmd.db.run('DELETE FROM services_files WHERE recordId = ?', [key]); };

/** The operator with this name. A blocked one may not apply, renew, be approved or get a permit. */
export function freeOperator(cmd: ServicesCommand, item: Row): Row | undefined {
  const operator = operatorFor(item, operatorRows(cmd.db));
  if (operator?.status === 'Blocked') refuse(`${operator.name} is blocked${operator.blockedReason ? `: ${operator.blockedReason}` : ''}. Unblock it first.`, 409);
  return operator;
}

/** Checks that this account may decide and tells the person who asked. */
export function decide(cmd: ServicesCommand, seat: string, type: string, title: string, owners: unknown[], quiet = false): { decision: string; reason: string; text: string } {
  if (!cmd.seats.includes(seat)) refuse(`This waits for ${seat === FINANCE ? 'Finance' : `the ${seat}`}.`, 403);
  refuseOwnDecision(cmd, owners);
  const decision = cmd.action === 'approve' ? 'Approved' : cmd.action === 'return' ? 'Returned' : 'Rejected';
  const reason = decision === 'Approved' ? clean(cmd.body.reason, 1000) : reasonOf(cmd);
  if (!quiet) alertPeople(cmd, owners, `${type} ${decision.toLowerCase()}`, [title, reason].filter(Boolean).join(': '));
  return { decision, reason, text: `${decision}${reason ? `: ${reason}` : ''}` };
}

export const invoiceOf = (cmd: ServicesCommand, id: unknown) => id ? invoiceRows(cmd.db).find(item => item.id === id) : undefined;
/** Asks Finance to invoice a payer: a draft in Receivables and a note of what it is for. */
export function askInvoice(cmd: ServicesCommand, ask: { for: 'permit' | 'fine'; refId: string; ref: string; title: string; payer: string; email?: string; phone?: string; operatorId?: string; amount: number; vat: string; before?: unknown }): string {
  if (invoiceLive(invoiceOf(cmd, ask.before))) refuse('Finance already has an invoice for this.', 409);
  const vat = VAT[ask.vat] || refuse('Choose the VAT treatment.');
  const customerId = customerFor(cmd.db, { name: ask.payer, email: ask.email, phone: ask.phone });
  const invoice = createDraftInvoice(cmd.db, {
    customerId, date: cmd.today, reference: `SVC-${ask.ref}`, notes: `Asked for by Services: ${ask.title}`,
    lines: [{ description: `${ask.title} · ${ask.ref}`, quantity: 1, unitPrice: ask.amount, vatRate: vat.rate, taxCode: vat.code, ...(vat.code === 'STANDARD' ? { emirate: 'Fujairah' } : {}) }],
  }, cmd.username);
  saveSvcRecord(cmd.db, 'invoice', invoice.id, { for: ask.for, refId: ask.refId, ref: ask.ref, title: ask.title, payer: ask.payer, email: ask.email || '', operatorId: ask.operatorId || '', amount: ask.amount, vat: ask.vat, total: invoice.totalAmount, askedAt: cmd.now, createdBy: cmd.username }, cmd.now);
  alertSeat(cmd, FINANCE, 'Invoice to send', `${DEPARTMENT}, ${ask.payer}: ${ask.title}, ${aed(invoice.totalAmount)}. The draft is in Receivables.`);
  return invoice.id;
}
export const INVOICE_STAMPS = ['customer_invoices', 'invoice_lines', 'customers'];

/** Opens a suspension review when a holder has two standing serious violations. One open review at a time. */
export function reviewIfNeeded(cmd: ServicesCommand, permit: Row): string {
  const own = violationRows(cmd.db).filter(item => sameHolder(item, permit));
  return needsReview(own, cmd.today) ? openReview(cmd, permit, `${own.filter(item => item.severity === 'Serious' && item.status !== 'Cancelled').length} serious violations in 12 months`) : '';
}
export { sameHolder };
export function openReview(cmd: ServicesCommand, permit: Row, why: string): string {
  const open = svcRecords(cmd.db, 'review').find(item => item.status === 'Open' && item.permitId === permit.id);
  if (open) return text(open.id);
  const key = newId('SREV');
  saveSvcRecord(cmd.db, 'review', key, { permitId: permit.id, holder: permit.company, operatorId: permit.operatorId || '', why, status: 'Open', since: cmd.now, createdBy: cmd.username }, cmd.now);
  alertSeat(cmd, HEAD, 'Suspension review waiting for you', `${permit.company}: ${why}`);
  return key;
}
export const permitsOf = (cmd: ServicesCommand) => tableRows(cmd.db, 'permits');
export const ownRows = (rows: Row[], operator: Row) => rows.filter(item => ofOperator(item, operator));
