import { randomUUID } from 'node:crypto';
import type { Database as SqlJsDatabase } from 'sql.js';
import { saveAssetRecord } from '@/lib/asset-server';
import { queryAll, queryById } from '@/lib/db';
import { purchaseCodec } from '@/lib/finance-datasets';
import { arrivedOf, billKey, billKeyOf, financePurchaseInvoicePrefix, orderedOf, valueOf } from '@/lib/finance-purchase-posting';
import { checkedFiles, clean, dateField, refuse } from '@/lib/project-records';
import type { GoodsReceipt, PurchaseRequest } from '@/types';

/*
 * What arrived from a purchase, and which supplier bill may follow. A bill can
 * be entered for the pieces that arrived; the rest of the money stays reserved.
 */

type Row = Record<string, unknown>;
const MAX_DRAFTS = 50;
const two = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const aed = (value: number) => 'AED ' + value.toLocaleString('en', { maximumFractionDigits: 2 });

/** Delivery notes and supplier bills. The files are read only through the Finance routes. */
export function saveFinanceFiles(db: SqlJsDatabase, files: { name: string; bytes: Uint8Array }[], recordId: string, by: string): { id: string; name: string }[] {
  return files.map(({ name, bytes }) => {
    const id = randomUUID();
    db.run('INSERT INTO finance_files (id, recordId, name, size, uploadedBy, uploadedAt, content) VALUES (?,?,?,?,?,?,?)', [id, recordId, name, bytes.length, by, new Date().toISOString(), bytes]);
    return { id, name };
  });
}

/** Bills of a purchase that are not cancelled. */
function billsOf(db: SqlJsDatabase, purchaseId: string) {
  const bills = queryAll(db, 'supplier_invoices').filter(row => row.status !== 'Cancelled' && billKey(billKeyOf(row.reference)).purchaseId === purchaseId);
  const parts = bills.filter(row => billKeyOf(row.reference) !== purchaseId);
  return { last: bills.find(row => billKeyOf(row.reference) === purchaseId), parts, open: parts.filter(row => ['Draft', 'Submitted'].includes(String(row.status))) };
}
const NOT_READY = 'Select a received purchase with an open commitment and no supplier invoice.';
const openFirst = 'Post or cancel the open part bill of this purchase first.';

export type Billable = { reference: string; limit: number | null; arrived: number; ordered: number; amount: number };
/** The bill that may be entered now, or why none may. `limit` is before VAT; null when everything arrived (the budget decides then). */
export function billable(db: SqlJsDatabase, purchaseId: string): Billable | string {
  const stored = queryById(db, 'purchase_requests', purchaseId);
  const commitment = queryById(db, 'finance_purchase_postings', 'purchase:' + purchaseId);
  if (!stored || stored.isDeleted || commitment?.action !== 'Commitment' || commitment.actualInvoiceId) return NOT_READY;
  const purchase = purchaseCodec.fromRow(stored);
  const { last, parts, open } = billsOf(db, purchaseId);
  const arrived = arrivedOf(purchase), ordered = orderedOf(purchase);
  if (last || !arrived || !['Ordered', 'Received'].includes(purchase.status)) return NOT_READY;
  const left = two(valueOf(purchase, arrived) - parts.reduce((sum, row) => sum + Number(row.subtotal || 0), 0));
  if (purchase.status === 'Received') {
    if (open.length) return openFirst;
    const limit = arrived < ordered ? left : null;
    if (limit !== null && limit <= 0) return NOT_READY;
    return { reference: financePurchaseInvoicePrefix + purchaseId, limit, arrived, ordered, amount: limit ?? Number(commitment.amount || 0) };
  }
  if (left <= 0) return 'Everything that arrived already has a bill.';
  const used = queryAll(db, 'supplier_invoices').map(row => billKey(billKeyOf(row.reference))).filter(key => key.purchaseId === purchaseId).map(key => key.part);
  return { reference: `${financePurchaseInvoicePrefix}${purchaseId}#${Math.max(0, ...used) + 1}`, limit: left, arrived, ordered, amount: left };
}
export const overLimit = (bill: Billable, subtotal: number) => bill.limit !== null && subtotal > bill.limit + 0.005
  ? `${bill.arrived} of ${bill.ordered} arrived. This bill can be up to ${aed(bill.limit)} before VAT.` : '';

export interface ReceiptInput { id: string; quantity: number; date: string; note: string; assets: boolean; last: boolean; files: { name: string; bytes: Uint8Array }[] }
export function readReceipt(input: Row, today: string): ReceiptInput {
  const id = clean(input.operationId, 80) || refuse('The receipt has no number. Refresh and try again.');
  const quantity = Number(input.quantity), date = dateField(input.date, 'day', true);
  if (!Number.isFinite(quantity) || quantity < 0 || two(quantity) !== quantity) refuse('Enter how many arrived.');
  if (date > today) refuse('The day cannot be in the future.');
  return { id, quantity, date, note: clean(input.note, 120), assets: input.assets === true, last: input.last === true, files: checkedFiles(input.files) };
}

/** Checks a receipt against the order. Returns the purchase as it will be, and the part bill that becomes the last one. */
export function planReceipt(db: SqlJsDatabase, purchase: PurchaseRequest, input: ReceiptInput): { status: 'Ordered' | 'Received'; close?: Row } {
  const ordered = orderedOf(purchase), before = arrivedOf(purchase), after = two(before + input.quantity);
  if (after > ordered) refuse(`Only ${two(ordered - before)} still have to arrive.`);
  if (!input.quantity && !input.last) refuse('Enter how many arrived.');
  if (!after) refuse('Nothing has arrived for this order yet.');
  if (input.assets && (!Number.isInteger(input.quantity) || input.quantity > MAX_DRAFTS)) refuse(`Asset drafts can be opened for up to ${MAX_DRAFTS} whole pieces at a time.`);
  if (after < ordered && !input.last) return { status: 'Ordered' };
  if (input.quantity) return { status: 'Received' };
  // Nothing new came. If the last delivery has its bill, no other bill follows.
  const { parts, open } = billsOf(db, purchase.id);
  const lastArrival = (purchase.receipts || []).map(receipt => receipt.at).sort().at(-1) || '';
  const newest = [...parts].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).at(-1);
  if (!newest || String(newest.createdAt) < lastArrival) return { status: 'Received' };
  if (open.length) refuse(openFirst, 409);
  return { status: 'Received', close: newest };
}

/** The money still reserved goes back, and the last part bill becomes the bill that ends the purchase. Call inside a transaction. */
export function closeOnPart(db: SqlJsDatabase, purchaseId: string, bill: Row): number {
  const key = 'purchase:' + purchaseId;
  const main = queryById(db, 'finance_purchase_postings', key), part = queryById(db, 'finance_purchase_postings', 'purchase:' + billKeyOf(bill.reference));
  if (!main || main.actualInvoiceId || !part?.actualInvoiceId) throw new Error('The part bill has no posting.');
  db.run('DELETE FROM finance_purchase_postings WHERE id = ?', [String(part.id)]);
  db.run('UPDATE finance_purchase_postings SET amount = ?, actualInvoiceId = ?, actualInvoiceNo = ?, actualAmount = ?, actualDate = ?, actualBy = ? WHERE id = ?',
    [part.amount, part.actualInvoiceId, part.actualInvoiceNo, part.actualAmount, part.actualDate, part.actualBy, key] as never);
  db.run('UPDATE supplier_invoices SET reference = ? WHERE id = ?', [financePurchaseInvoicePrefix + purchaseId, String(bill.id)]);
  return Number(main.amount || 0);
}

/** Adds the receipt to the purchase and opens a draft in the Asset register for each piece to keep. */
export function addReceipt(db: SqlJsDatabase, purchase: PurchaseRequest, input: ReceiptInput, by: { username: string; name: string }): void {
  const at = new Date().toISOString();
  const assets = input.assets ? input.quantity : 0;
  if (input.quantity) {
    const receipt: GoodsReceipt = { id: input.id, quantity: input.quantity, date: input.date, note: input.note, by: by.name, at, files: input.files.length ? saveFinanceFiles(db, input.files, purchase.id, by.name) : [], assets };
    purchase.receipts = [...purchase.receipts || [], receipt];
  }
  for (let piece = 0; piece < assets; piece++) saveAssetRecord(db, 'asset-draft', 'ADR-' + randomUUID(), {
    name: purchase.itemName, purchaseDate: input.date, purchaseCost: String(valueOf(purchase, 1)), purchaseId: purchase.id,
    notes: [`Purchase ${purchase.id}`, input.note && `delivery note ${input.note}`].filter(Boolean).join(', '), createdBy: by.username,
  }, at);
}
/** Net value of the posted part bills. */
export const partsPosted = (db: SqlJsDatabase, purchaseId: string) => queryAll(db, 'finance_purchase_postings')
  .filter(row => { const key = billKey(String(row.requestId || '')); return key.purchaseId === purchaseId && key.part > 0; })
  .reduce((sum, row) => sum + Number(row.actualAmount || 0), 0);
export const openPartBills = (db: SqlJsDatabase, purchaseId: string) => billsOf(db, purchaseId).open.length ? openFirst : '';
