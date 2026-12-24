import { rows, num, str, newId, today, findAccountByCode, postingLedgers, postJournalEntry, GL_DEFAULTS, type SqlJsDatabase } from '@/lib/finance-store';
import { isFinancePostingLocked } from '@/lib/finance-close';
import { settleFines } from '@/lib/destination-fines';

/** Caller owns the SQL transaction. Failures must roll back receipt, allocation and journal together. */
export function allocateCustomerReceipt(db: SqlJsDatabase, receiptId: string, invoiceId: string, amount: number, user: string, allocationId = newId('ALLOC')) {
  const receipt = rows<Record<string, unknown>>(db, 'receipts').find(r => r.id === receiptId);
  const invoice = rows<Record<string, unknown>>(db, 'customer_invoices').find(r => r.id === invoiceId);
  if (!receipt || !invoice) throw new Error('Receipt or invoice not found.');
  if (receipt.customerId !== invoice.customerId) throw new Error('Receipt and invoice must belong to the same customer.');
  if (str(receipt.currency || 'AED') !== str(invoice.currency || 'AED')) throw new Error('Receipt and invoice currencies must match.');
  const allocations = rows<Record<string, unknown>>(db, 'receipt_allocations');
  const prior = allocations.find(a => a.id === allocationId);
  if (prior) {
    if (prior.receiptId !== receiptId || prior.invoiceId !== invoiceId || num(prior.amount) !== amount) throw new Error('This allocation was already saved with different details.');
    return str(invoice.status);
  }
  if (!['Sent', 'Partial', 'Overdue'].includes(str(invoice.status))) throw new Error('Only posted, unpaid invoices can receive allocations.');
  const allocated = allocations.filter(a => a.receiptId === receiptId).reduce((s, a) => s + num(a.amount), 0);
  const paid = allocations.filter(a => a.invoiceId === invoiceId).reduce((s, a) => s + num(a.amount), 0);
  if (!Number.isFinite(amount) || amount <= 0 || amount > num(receipt.amount) - allocated + 0.001 || amount > num(invoice.totalAmount) - paid + 0.001) throw new Error('Allocation exceeds the available receipt or invoice balance.');
  const date = str(receipt.date) || today();
  if (isFinancePostingLocked(db, date)) throw new Error('Posting date is in a locked fiscal period.');
  const ar = findAccountByCode(db, GL_DEFAULTS.ar);
  let cashId = '';
  if (receipt.bankAccountId) {
    const bank = rows<Record<string, unknown>>(db, 'bank_accounts').find(b => b.id === receipt.bankAccountId);
    const account = postingLedgers(db).find(a => a.id === bank?.glAccountId || a.code === bank?.glAccountId);
    if (!bank || Number(bank.isActive) !== 1 || !account || account.type !== 'Asset' || Number(account.isActive) !== 1) throw new Error('Link an active bank account to an active asset ledger account.');
    cashId = str(account.id);
  } else if (receipt.paymentMethod === 'Cash') cashId = str(findAccountByCode(db, GL_DEFAULTS.cash)?.id);
  else throw new Error('Select the receipt bank account before allocating a non-cash receipt.');
  if (!cashId || !ar) throw new Error('Configure the cash/bank and receivables ledger accounts before allocating.');
  const journal = postJournalEntry(db, { date, reference: `RCPT-${receiptId}`, description: `Receipt allocated to ${str(invoice.invoiceNo)}`, lines: [
    { accountId: cashId, debit: amount, credit: 0, description: 'Receipt' },
    { accountId: str(ar.id), debit: 0, credit: amount, description: 'Receivable settlement' },
  ], createdBy: user, prefix: 'JE-RCPT' });
  if (!journal) throw new Error('The receipt journal could not be posted. Nothing was allocated.');
  db.run('INSERT INTO receipt_allocations (id,receiptId,invoiceId,amount) VALUES (?,?,?,?)', [allocationId, receiptId, invoiceId, amount]);
  const status = paid + amount >= num(invoice.totalAmount) - 0.001 ? 'Paid' : 'Partial';
  db.run('UPDATE receipts SET allocatedAmount=?,status=? WHERE id=?', [allocated + amount, allocated + amount >= num(receipt.amount) - 0.001 ? 'Allocated' : 'Partially Allocated', receiptId]);
  db.run('UPDATE customer_invoices SET status=?,updatedAt=? WHERE id=?', [status, new Date().toISOString(), invoiceId]);
  // A Destinations fine that was invoiced is paid by this receipt.
  if (status === 'Paid') settleFines(db, invoiceId);
  return status;
}
