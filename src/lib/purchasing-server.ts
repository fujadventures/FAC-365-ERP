import type { Database as SqlJsDatabase } from 'sql.js';
import { canApproveDepartmentWorkflow, hasOrganizationAccess, normalizeAccess, type AccessActor } from '@/lib/access-policy';
import { findProfile, itemGrantsFor, pickApprover } from '@/lib/approval-engine';
import { queryAll } from '@/lib/db';
import { isFinanceStaff } from '@/lib/finance-access';
import { purchaseCodec } from '@/lib/finance-datasets';
import { arrivedOf, canApprovePurchase, canProcessPurchase, orderedOf } from '@/lib/finance-purchase-posting';
import { readWorkflow, type WorkflowRecord } from '@/lib/finance-workflow-storage';
import { parseData } from '@/lib/marketing-server';
import { isClosed, needsLpo, REQUEST_TYPES, splitWith, stageOf, type Hold, type Purchase, type Quote, type Way } from '@/lib/purchasing-rules';
import type { GoodsReceipt, PurchaseRequest } from '@/types';

/* The three registers and the LPO documents as one list, and what each person may do with a row. */

type Row = Record<string, unknown>;
export type Me = AccessActor & { username: string; name?: string };
const text = (value: unknown) => String(value ?? '').trim();
const num = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;
const two = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const list = <T,>(value: unknown): T[] => Array.isArray(value) ? value as T[] : [];
const same = (a: unknown, b: unknown) => !!normalizeAccess(a) && normalizeAccess(a) === normalizeAccess(b);
export const isPerson = (me: Me, who: unknown) => same(me.username, who) || same(me.name, who);

/** A purchase with the stored record behind it. */
export interface Found { row: Purchase; record: Row; lpoRow?: Row }

/** The parts of any record that a delivery needs, in the shape of a department purchase. */
export function asPurchase(row: Pick<Purchase, 'id' | 'title' | 'dept' | 'ordered' | 'amount' | 'receipts'>): PurchaseRequest {
  return { id: row.id, itemName: row.title, description: '', quantity: row.ordered, estimatedCost: two(row.amount / row.ordered), totalCost: row.amount, department: row.dept, priority: 'Medium', status: 'Ordered', requestedBy: '', requestedDate: '', approvedBy: '', approvedDate: '', attachments: [], notes: '', receipts: row.receipts };
}

function lpoOf(record: Row, lpoRow: Row | undefined): Purchase['lpo'] {
  const blob = parseData(lpoRow?.data);
  const number = text(record.lpoNumber || blob.lpoNumber || lpoRow?.lpoNo);
  if (!number) return null;
  return {
    id: text(lpoRow?.id), number, date: text(record.lpoDate || record.lpoCreatedDate || lpoRow?.date || blob.date).slice(0, 10), total: num(lpoRow?.amount ?? record.lpoTotal),
    signed: !!text(blob.attachmentData || record.lpoAttachment), fileName: text(blob.attachmentName || record.lpoAttachmentName), sentTo: text(blob.lpoSentTo || record.lpoSentTo), sentAt: text(blob.lpoSentAt || record.lpoSentAt),
    deliveryDate: text(lpoRow?.deliveryDate || record.deliveryDate), status: text(lpoRow?.status),
  };
}

function build(way: Way, record: Row, lpoRow: Row | undefined, today: string): Purchase {
  const id = text(record.id), status = text(record.status) || 'Draft';
  const items = way === 'requisition' ? list<Row>(record.items).map(i => ({ name: text(i.name), qty: num(i.qty), unitPrice: num(i.unitPrice) }))
    : way === 'purchase' ? [{ name: text(record.itemName), qty: num(record.quantity) || 1, unitPrice: num(record.estimatedCost) }] : [];
  const receipts = list<GoodsReceipt>(record.receipts), goodsClosed = !!record.goodsClosed;
  const ordered = way === 'purchase' ? orderedOf(record as never) : two(items.reduce((sum, i) => sum + i.qty, 0)) || num(record.quantity) || 1;
  const afterGoods = way === 'requisition' && ['Goods Received', 'Invoice Submitted', 'Invoice Verified', 'Paid', 'Closed', 'Completed'].includes(status);
  const arrived = way === 'purchase' ? arrivedOf(record as never) : receipts.length ? two(receipts.reduce((sum, r) => sum + num(r.quantity), 0)) : afterGoods ? ordered : 0;
  const quotes = list<Quote>(record.quotations).map(({ attachmentData, ...q }) => ({ ...q, price: num(q.price), deliveryDays: num(q.deliveryDays), fileId: q.fileId || (attachmentData ? 'old' : undefined) }));
  const requester = text(way === 'request' ? record.submittedBy : way === 'purchase' ? record.requestedBy : record.requester);
  const lpo = lpoOf(record, lpoRow);
  const stage = stageOf(way, status, { type: record.type, allArrived: arrived > 0 && (goodsClosed || arrived >= ordered) });
  const budget = (record.budgetChoice || {}) as Row;
  const paper = (name: unknown, doc: string, by: unknown, at: unknown) => ({ doc, name: text(name) || 'File', meta: [text(by), text(at).slice(0, 10)].filter(Boolean).join(' · ') });
  const due = lpo?.deliveryDate || text(record.requiredDate);
  return {
    key: `${way}:${id}`, way, id, number: text(record.facRef) || id, title: text(record.title || record.itemName || record.justification) || items.map(i => i.name).filter(Boolean).join(', ') || id,
    note: text(record.description || record.purpose || record.justification || record.notes), type: way === 'request' ? REQUEST_TYPES.find(t => t.id === record.type)?.label || 'Other finance request' : 'Purchase',
    dept: text(record.dept || record.department || record.submittedDept), requester, requesterName: text(record.requesterName || record.submittedName) || requester, date: text(record.date || record.requestedDate || record.lpoDate).slice(0, 10),
    requiredDate: text(record.requiredDate).slice(0, 10), priority: text(record.priority) || 'Medium',
    amount: num(way === 'purchase' ? record.totalCost : way === 'request' ? record.estimatedAmount : record.totalEstimated || record.estimatedAmount) || two(items.reduce((sum, i) => sum + i.qty * i.unitPrice, 0)),
    status, stage, hold: (record.hold as Hold) || null, assignedTo: text(record.assignedTo), assignedToName: text(record.assignedToName || record.assignedTo),
    supplier: text(record.supplier || record.selectedVendor || record.vendorName || quotes.find(q => q.selected)?.vendor || lpoRow?.supplier), items, quotes, reason: text(record.singleSourceJustification), budget: [text(budget.description), text(budget.department)].filter(Boolean).join(' · ') || text(record.budgetId), lpo,
    ordered, arrived, goodsClosed, receipts, late: stage === 'Ordered' && /^\d{4}-\d\d-\d\d/.test(due) && due.slice(0, 10) < today, split: '',
    papers: [
      ...list<Row>(record.attachments).flatMap((file, i) => file?.data ? [paper(file.name, `att-${i}`, '', '')] : []),
      ...list<Row>(record.papers).map(file => paper(file.name, text(file.id), file.by, file.at)),
      ...quotes.flatMap(q => q.fileId ? [paper(q.attachmentName, q.fileId === 'old' ? `quote-${q.id}` : q.fileId, `Quotation, ${q.vendor}`, '')] : []),
      ...receipts.flatMap(r => list<{ id: string; name: string }>(r.files).map(file => paper(file.name, file.id, 'Delivery note', r.date))),
      ...(lpo?.signed ? [paper(lpo.fileName || 'Signed LPO', 'lpo', 'Signed LPO', '')] : []),
      ...(text(record.invoiceAttachment).startsWith('data:') ? [paper(record.invoiceAttachmentName, 'invoice', 'Supplier invoice', '')] : []),
    ],
    comments: list<Row>(record.comments).map(c => ({ who: text(c.userName || c.user), when: text(c.date), text: text(c.text) })),
    history: list<Row>(record.history).map(h => ({ title: text(h.action), meta: [text(h.userName || h.user), text(h.date).slice(0, 16).replace('T', ' '), text(h.details) === 'Saved on the server' ? '' : text(h.details)].filter(Boolean).join(' · ') })),
    version: num(record._version), can: [],
  };
}

export async function readPurchases(db: SqlJsDatabase, today: string): Promise<Found[]> {
  const [requests, requisitions] = [await readWorkflow('requests'), await readWorkflow('procurement')];
  const lpos = queryAll(db, 'lpos').filter(row => !Number(row.isDeleted || 0)) as Row[];
  const byRequest = new Map(lpos.map(row => [text(parseData(row.data).requestId), row])), byNumber = new Map(lpos.map(row => [normalizeAccess(row.lpoNo), row]));
  const used = new Set<Row>();
  const add = (way: Way) => (record: Row): Found => {
    const lpoRow = byRequest.get(text(record.id)) || (record.lpoNumber ? byNumber.get(normalizeAccess(record.lpoNumber)) : undefined);
    if (lpoRow) used.add(lpoRow);
    return { row: build(way, record, lpoRow, today), record, lpoRow };
  };
  const purchases = (queryAll(db, 'purchase_requests') as Row[]).filter(row => !Number(row.isDeleted || 0) && purchaseCodec.owns?.(row) !== false).map(row => ({ ...purchaseCodec.fromRow(row), facRef: text(row.facRef) }) as unknown as Row);
  const found = [...requests.map(add('request')), ...requisitions.map(add('requisition')), ...purchases.map(add('purchase'))];
  // An LPO whose request is not here is still an LPO.
  for (const lpoRow of lpos.filter(row => !used.has(row))) {
    const row = build('order', { id: lpoRow.id, title: lpoRow.desc, dept: lpoRow.dept, date: lpoRow.date, estimatedAmount: lpoRow.amount, status: lpoRow.status, supplier: lpoRow.supplier, requester: lpoRow.reqBy }, lpoRow, today);
    found.push({ record: {}, lpoRow, row: { ...row, amount: num(lpoRow.amount), number: text(lpoRow.lpoNo) || row.id, stage: text(lpoRow.paymentStatus) === 'Paid' ? 'Finished' : /cancel|void/i.test(text(lpoRow.status)) ? 'Cancelled' : /reject/i.test(text(lpoRow.status)) ? 'Rejected' : 'Ordered', late: false } });
  }
  return found.sort((a, b) => b.row.date.localeCompare(a.row.date));
}

/** This person and everybody they cover for now. */
export async function standsFor(me: Me): Promise<Me[]> {
  const profiles: Me[] = [];
  await pickApprover(me, profile => { profiles.push(profile); return false; }, [], 'reading');
  return profiles;
}
/** The people who gave this one decision to this person on the Approvals page. */
export async function givenTo(me: Me, key: string): Promise<Me[]> {
  const id = key.slice(key.indexOf(':') + 1), grants = (await itemGrantsFor(me.username)).filter(grant => /^(Procurement|Finance)\|/.test(grant.key) && grant.key.endsWith('|' + id));
  return (await Promise.all(grants.map(grant => findProfile(grant.from)))).filter(profile => !!profile) as Me[];
}
/** Who gives the manager's yes for this row. The posting routes check it again. */
export const decides = (who: Me, row: Purchase) => hasOrganizationAccess(who) || (normalizeAccess(who.role) === 'manager' && (normalizeAccess(who.dept) === 'finance' || (row.way !== 'request' && canApproveDepartmentWorkflow(who, { dept: row.dept }))));

/** Before the goods or the bill, a purchase can still be stopped. */
const CANCEL_UNTIL = ['New', 'Quotations', 'With Finance', 'With the manager', 'Ready to order', 'Ordered', 'Returned'];

export function sees(me: Me, stands: Me[], row: Purchase): boolean {
  return isFinanceStaff(me) || isPerson(me, row.requester) || same(me.username, row.assignedTo) || stands.some(who => decides(who, row));
}
export function actionsFor(me: Me, stands: Me[], { row, record }: Found): string[] {
  const finance = isFinanceStaff(me), org = hasOrganizationAccess(me), own = isPerson(me, row.requester), other = !own || org, { way, status, stage } = row;
  const manager = other && stands.some(who => decides(who, row) && (way !== 'purchase' || canApprovePurchase(who)) && !(who.username !== me.username && isPerson(who, row.requester)));
  const processor = stands.some(canProcessPurchase), apart = (who: unknown) => org || !isPerson(me, who);
  const hasLpo = !!row.lpo?.id && row.lpo.status !== 'Cancelled';
  if (way === 'order') return finance && hasLpo && stage === 'Ordered' ? ['sign', ...(row.lpo?.signed ? ['email'] : [])] : [];
  if (stage === 'Cancelled') return ['comment'];
  const can = ['comment'], add = (ok: boolean, ...names: string[]) => { if (ok) can.push(...names); };
  if (row.hold) { add(finance || manager || isPerson(me, row.hold.by), 'release'); add(finance && hasLpo, 'sign'); return can; }
  if (isClosed(stage)) return can;
  const waiting = stage === 'With the manager', writes = own || finance;
  add(writes, 'attach');
  add(finance, 'assign');
  add(writes && (way === 'request' ? ['Draft', 'Returned for Correction', 'Returned by Manager'].includes(status) : way === 'requisition' ? ['Draft', 'Quotations Pending'].includes(status) : status === 'Draft' && own), 'edit', 'send');
  add(writes && way === 'requisition' && status === 'Draft', 'quotes');
  add(way === 'requisition' ? writes && ['Draft', 'Quotations Pending'].includes(status) : finance && (way === 'request' ? needsLpo(record.type) && ['With Finance', 'Ready to order'].includes(stage) : ['New', 'With the manager', 'Ready to order'].includes(stage)), 'quote');
  add(way === 'request' && finance && other && status === 'Assigned' && apart(record.managerApprovedBy), 'review');
  add(way === 'request' && finance && status === 'Under Finance Review', 'forward', 'return', 'reject');
  add(waiting && manager, 'reject', ...(way !== 'request' || apart(record.financeReviewedBy) ? ['approve'] : []), ...(way === 'request' ? ['return'] : []));
  add(way === 'requisition' && finance && status === 'Finance Review', 'reject');
  add(way === 'requisition' && finance && other && status === 'Finance Review' && apart(record.mgrApprovedBy), 'return', 'lpo');
  add(way === 'request' && finance && status === 'Approved' && needsLpo(record.type), 'lpo');
  add(way === 'purchase' && processor && status === 'Approved', 'lpo', 'order');
  add(finance && hasLpo, 'sign');
  add(finance && hasLpo && !!row.lpo?.signed, 'email');
  add(stage === 'Ordered' && (way === 'purchase' ? processor : finance), 'receive');
  add((finance || manager) && CANCEL_UNTIL.includes(stage), 'hold');
  add(way !== 'purchase' && CANCEL_UNTIL.includes(stage) && !row.receipts.length && (row.lpo ? canProcessPurchase(me) : writes || manager), 'cancel');
  return can;
}

/** Fills in the split hint for everybody who checks the money. */
export function markSplits(rows: Purchase[], limit: number) {
  const open = rows.filter(row => row.way !== 'order' && !['Rejected', 'Cancelled'].includes(row.stage) && (row.way !== 'request' || !['Supplier invoice', 'Petty cash', 'Payment request'].includes(row.type)));
  for (const row of open) {
    const near = splitWith(row, open, limit);
    if (near.length) row.split = `${near.length + 1} purchases together AED ${Math.round(near.reduce((sum, r) => sum + r.amount, row.amount)).toLocaleString('en')}: ${near.map(r => r.number).join(', ')}`;
  }
}
