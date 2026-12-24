import { invoiceVATCode } from '@/lib/vat-codes';
import { saveInvoiceVATMeta } from '@/lib/vat-metadata';
import { upsert } from '@/lib/db';
import { newId, nowIso, num, rows, str, today, type SqlJsDatabase } from '@/lib/finance-store';

/*
 * Draft customer invoices and customer cards, for Finance's own routes and for a
 * department that asks Finance to invoice somebody. Finance alone posts the
 * draft, numbers it and records the money. The caller owns the transaction.
 */

export interface DraftLine {
  taxCode?: unknown; recoverablePercent?: unknown; emirate?: unknown; taxDate?: unknown; evidenceReference?: unknown;
  description?: unknown; quantity?: unknown; unitPrice?: unknown; vatRate?: unknown; accountId?: unknown;
}
const cents = (n: number) => Math.round(n * 100) / 100;
const net = (line: DraftLine) => cents(num(line.quantity) * num(line.unitPrice));
const rateOf = (line: DraftLine) => line.vatRate == null ? 5 : Number(line.vatRate);

export function createDraftInvoice(db: SqlJsDatabase, input: { customerId: unknown; date?: unknown; dueDate?: unknown; currency?: unknown; reference?: unknown; notes?: unknown; lines: DraftLine[] }, user: string) {
  input.lines.forEach(line => invoiceVATCode(line.taxCode, line.vatRate ?? 5));
  const subtotal = input.lines.reduce((sum, line) => sum + net(line), 0);
  const vatAmount = input.lines.reduce((sum, line) => sum + Math.round(net(line) * rateOf(line)) / 100, 0);
  const id = newId('INV');
  const now = nowIso();
  const invoice = {
    id, invoiceNo: 'DRAFT-' + id, customerId: String(input.customerId || ''), date: String(input.date || today()), dueDate: String(input.dueDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)), currency: String(input.currency || 'AED'),
    subtotal: cents(subtotal), vatAmount: cents(vatAmount), totalAmount: cents(subtotal + vatAmount), status: 'Draft', reference: String(input.reference || ''), notes: String(input.notes || ''), createdBy: user, createdAt: now, updatedAt: now,
  };
  if (!upsert(db, 'customer_invoices', invoice)) throw new Error('Invoice could not be saved.');
  for (const line of input.lines) {
    const lineId = newId('LIN');
    const vatRate = rateOf(line);
    if (!upsert(db, 'invoice_lines', { id: lineId, invoiceId: id, description: String(line.description || ''), quantity: num(line.quantity), unitPrice: num(line.unitPrice), vatRate, lineTotal: net(line) + Math.round(net(line) * vatRate) / 100, accountId: String(line.accountId || '') })) throw new Error('Invoice line could not be saved.');
    saveInvoiceVATMeta(db, 'customer_invoices', lineId, line as Record<string, unknown>, user);
  }
  return invoice;
}

export function generateCustomerCode(db: SqlJsDatabase): string {
  const max = num(db.exec(`SELECT MAX(CAST(SUBSTR(code, 6) AS INTEGER)) FROM customers WHERE code LIKE 'CUST-%'`)[0]?.values[0]?.[0]);
  return `CUST-${String(max + 1).padStart(4, '0')}`;
}

/** The customer card with this name, or a new one. Only the name decides, so a card Finance already keeps is not changed. */
export function customerFor(db: SqlJsDatabase, person: { name: string; email?: string; phone?: string }): string {
  const plain = (value: unknown) => str(value).trim().toLowerCase().replace(/\s+/g, ' ');
  const known = rows<{ id: string; name: string }>(db, 'customers').find(customer => plain(customer.name) === plain(person.name));
  if (known) return str(known.id);
  const now = nowIso();
  const id = newId('CUST');
  if (!upsert(db, 'customers', { id, code: generateCustomerCode(db), name: person.name, nameAr: '', email: person.email || '', phone: person.phone || '', address: '', trn: '', creditLimit: 0, paymentTerms: '', currency: 'AED', status: 'Active', createdAt: now, updatedAt: now })) throw new Error('Customer could not be saved.');
  return id;
}
