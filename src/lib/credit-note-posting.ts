import { rows, num, str, findAccountByCode, postJournalEntry, GL_DEFAULTS, type SqlJsDatabase } from '@/lib/finance-store';
import { isFinancePostingLocked } from '@/lib/finance-close';
import { assertVATUnlocked, ensureVATStore, readVATMeta, vatAudit } from '@/lib/vat-metadata';
import { upsert } from '@/lib/db';
import { canProcessPurchase } from '@/lib/finance-purchase-posting';

type Actor = { username: string; name?: string; role?: string; dept?: string };
type Row = Record<string, unknown>;
const money = (value: number) => Math.round(value * 100) / 100;

/** Credit notes that reduce what the customer owes. Drafts and cancelled notes never count. */
export const POSTED_CREDIT_STATUSES = ['Posted', 'Applied'];

export function postedCreditsByInvoice(db: SqlJsDatabase): Map<string, number> {
  const map = new Map<string, number>();
  for (const note of rows<Row>(db, 'credit_notes')) {
    if (!POSTED_CREDIT_STATUSES.includes(str(note.status))) continue;
    const key = str(note.invoiceId);
    map.set(key, money((map.get(key) || 0) + num(note.amount)));
  }
  return map;
}

export function creditedFor(db: SqlJsDatabase, invoiceId: string): number {
  return postedCreditsByInvoice(db).get(invoiceId) || 0;
}

function receiptsFor(db: SqlJsDatabase, invoiceId: string): number {
  return money(rows<Row>(db, 'receipt_allocations').filter(a => str(a.invoiceId) === invoiceId).reduce((s, a) => s + num(a.amount), 0));
}

export function canPostCreditNote(actor: Actor | null | undefined) {
  return canProcessPurchase(actor);
}

/**
 * Posts a draft credit note against its invoice. Caller owns the SQL transaction.
 * Reverses revenue and output VAT in proportion to the invoice lines, reduces the
 * receivable, and records the negative VAT rows the VAT workpaper expects
 * (reference = credit number, or credit number/n for each tax group).
 */
export function postCreditNote(db: SqlJsDatabase, noteId: string, actor: Actor) {
  if (!canPostCreditNote(actor)) throw new Error('Only a Finance manager can post a credit note.');
  const note = rows<Row>(db, 'credit_notes').find(n => str(n.id) === noteId);
  if (!note) throw new Error('Credit note not found.');
  if (str(note.status) !== 'Draft') throw new Error('Only a draft credit note can be posted.');
  if (str(note.createdBy) === actor.username) throw new Error('A second Finance manager must post a credit note you raised.');
  const invoice = rows<Row>(db, 'customer_invoices').find(i => str(i.id) === str(note.invoiceId));
  if (!invoice) throw new Error('Link the credit note to the customer invoice it corrects.');
  if (str(invoice.customerId) !== str(note.customerId)) throw new Error('The credit note and invoice must belong to the same customer.');
  if (!['Sent', 'Partial', 'Overdue'].includes(str(invoice.status))) throw new Error('Only a posted invoice with an open balance can be credited.');
  if (str(invoice.currency || 'AED') !== 'AED') throw new Error('Foreign-currency credit notes need an evidenced AED conversion first.');
  const amount = money(num(note.amount));
  const total = money(num(invoice.totalAmount));
  const open = money(total - receiptsFor(db, str(invoice.id)) - creditedFor(db, str(invoice.id)));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a credit amount above zero.');
  if (amount > open + 0.001) throw new Error('The credit is more than the invoice balance still open (' + open.toFixed(2) + ').');
  const date = str(note.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Give the credit note a valid date.');
  if (isFinancePostingLocked(db, date)) throw new Error('The credit note date is in a locked period.');
  assertVATUnlocked(db, date);

  const ar = findAccountByCode(db, GL_DEFAULTS.ar), vat = findAccountByCode(db, GL_DEFAULTS.vatOutput);
  const original = rows<Row>(db, 'journal_entries').find(j => j.reference === 'AR-' + str(invoice.invoiceNo) && j.status === 'Posted');
  if (!ar || !original) throw new Error('The invoice journal or receivables account is missing; reconcile before crediting.');
  const accounts = rows<Row>(db, 'chart_of_accounts');
  const lines = rows<Row>(db, 'invoice_lines').filter(l => str(l.invoiceId) === str(invoice.id));
  if (!lines.length) throw new Error('The invoice has no lines to credit.');

  // Split the credit by line, in proportion to each line's share of the invoice.
  const ratio = amount / total;
  type Part = { revenueId: string; net: number; tax: number; rate: number; taxCode: string; emirate: string };
  const parts: Part[] = lines.map(line => {
    const rate = line.vatRate == null ? 5 : Number(line.vatRate);
    const net = money(num(line.quantity) * num(line.unitPrice));
    const tax = money(net * rate / 100);
    const meta = readVATMeta(db, 'SOURCE:customer_invoices:' + str(line.id));
    const revenue = accounts.find(a => (a.id === line.accountId || a.code === line.accountId || (!line.accountId && a.code === GL_DEFAULTS.salesRevenue)) && a.type === 'Revenue');
    if (!revenue) throw new Error('The revenue account on an invoice line is missing.');
    return { revenueId: str(revenue.id), net: money(net * ratio), tax: money(tax * ratio), rate, taxCode: str(meta.taxCode || (rate === 0 ? 'ZERO' : 'STANDARD')), emirate: str(meta.emirate) };
  });
  const drift = money(amount - parts.reduce((s, p) => s + p.net + p.tax, 0));
  if (drift) parts[parts.length - 1].net = money(parts[parts.length - 1].net + drift);
  const taxTotal = money(parts.reduce((s, p) => s + p.tax, 0));
  if (taxTotal && !vat) throw new Error('Configure the output VAT account before crediting.');

  const journal: { accountId: string; debit: number; credit: number; description: string }[] = [];
  for (const part of parts) journal.push({ accountId: part.revenueId, debit: part.net, credit: 0, description: 'Credit note ' + str(note.creditNo) });
  if (taxTotal) journal.push({ accountId: str(vat!.id), debit: taxTotal, credit: 0, description: 'Output VAT reversed' });
  journal.push({ accountId: str(ar.id), debit: 0, credit: amount, description: 'Receivable reduced' });
  const reference = str(note.creditNo || note.id);
  const journalId = postJournalEntry(db, { date, reference: 'CREDIT-' + reference, description: 'Credit note ' + reference + ' on ' + str(invoice.invoiceNo) + ': ' + str(note.reason), lines: journal, createdBy: actor.username, prefix: 'JE-CN' });
  if (!journalId) throw new Error('The credit note journal could not be posted.');

  // One negative VAT row for each tax group.
  ensureVATStore(db);
  const groups = new Map<string, Part>();
  for (const part of parts) {
    const key = part.taxCode + '|' + part.rate + '|' + part.emirate;
    const prior = groups.get(key);
    groups.set(key, prior ? { ...prior, net: money(prior.net + part.net), tax: money(prior.tax + part.tax) } : { ...part });
  }
  const customer = rows<Row>(db, 'customers').find(c => str(c.id) === str(note.customerId));
  const list = [...groups.values()];
  list.forEach((group, index) => {
    const id = 'VAT-CN-' + str(note.id) + '-' + (index + 1);
    const ref = list.length === 1 ? reference : reference + '/' + (index + 1);
    if (!upsert(db, 'vat_transactions', { id, date, type: 'Sale', reference: ref, customerSupplier: str(customer?.name), taxableAmount: -group.net, vatRate: group.rate, vatAmount: -group.tax, totalAmount: -money(group.net + group.tax), journalEntryId: journalId }))
      throw new Error('The credit note VAT entry could not be saved.');
    const meta = { taxCode: group.taxCode, taxDate: date, emirate: group.emirate, recoverablePercent: 0, evidenceReference: reference, reason: 'Credit note on ' + str(invoice.invoiceNo) + ': ' + str(note.reason), adjustment: 0, reviewedBy: actor.username, reviewedAt: new Date().toISOString(), version: 1 };
    if (!upsert(db, 'vat_metadata', { id, data: JSON.stringify(meta) })) throw new Error('The credit note VAT evidence could not be saved.');
  });
  vatAudit(db, actor.username, 'post-credit-note', reference, JSON.stringify({ invoice: str(invoice.invoiceNo), amount, tax: taxTotal, journalId }));

  db.run('UPDATE credit_notes SET status=? WHERE id=?', ['Posted', noteId]);
  const remaining = money(open - amount);
  if (remaining <= 0.001) db.run('UPDATE customer_invoices SET status=?,updatedAt=? WHERE id=?', ['Paid', new Date().toISOString(), str(invoice.id)]);
  return { journalId, remaining, tax: taxTotal };
}

export function cancelDraftCreditNote(db: SqlJsDatabase, noteId: string, actor: Actor) {
  const note = rows<Row>(db, 'credit_notes').find(n => str(n.id) === noteId);
  if (!note) throw new Error('Credit note not found.');
  if (str(note.status) !== 'Draft') throw new Error('Only a draft credit note can be cancelled. Posted notes stay on the ledger.');
  if (str(note.createdBy) !== actor.username && !canPostCreditNote(actor)) throw new Error('Only the person who raised it or a Finance manager can cancel this draft.');
  db.run('UPDATE credit_notes SET status=? WHERE id=?', ['Cancelled', noteId]);
}
