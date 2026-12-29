import type { GoodsReceipt } from '@/types';

/*
 * Purchasing: three ways to buy (a Finance request, a requisition, a department
 * purchase) shown as one list. The server and the page read the same rules here.
 */

export const requestTransitions:Record<string,string[]>={
 Draft:['Draft','Assigned'],Submitted:['Assigned'],Assigned:['Under Finance Review'],
 'Under Finance Review':['Returned for Correction','Pending Manager Approval','Rejected'],
 'Returned for Correction':['Assigned'],'Returned by Manager':['Assigned'],
 'Pending Manager Approval':['Approved','Returned by Manager','Rejected'],
 Approved:['LPO Created','Invoice Submitted'],'LPO Created':['LPO Available for Download'],'LPO Uploaded':['LPO Available for Download'],
 'LPO Available for Download':['LPO Downloaded','Invoice Submitted'],'LPO Downloaded':['Invoice Submitted'],
 'Invoice Submitted':['Invoice Under Review'],'Invoice Under Review':['Invoice Approved','Invoice Returned'],
 'Invoice Returned':['Invoice Submitted'],'Invoice Approved':['Payment Processing'],'Payment Processing':['Payment Completed'],'Payment Completed':['Completed']
};
export const procurementTransitions:Record<string,string[]>={
 Draft:['Manager Approval','Quotations Pending'],'Quotations Pending':['Manager Approval'],'Manager Approval':['Finance Review','Rejected'],'Finance Review':['LPO Generated','Rejected','Manager Approval'],
 'LPO Generated':['Goods Received'],'Goods Received':['Invoice Submitted'],'Invoice Submitted':['Invoice Verified','Goods Received'],'Invoice Verified':['Paid'],Paid:['Closed','Completed']
};
/** 'order' is an LPO document whose request is no longer in the ERP. */
export type Way = 'request' | 'requisition' | 'purchase' | 'order';
export const WAY_LABEL: Record<Way, string> = { request: 'Finance request', requisition: 'Requisition', purchase: 'Department purchase', order: 'LPO only' };

/** `price` is the full price with VAT. */
export interface Quote { id: string; vendor: string; price: number; deliveryDays: number; warranty: string; selected: boolean; attachmentName?: string; attachmentData?: string; fileId?: string }
export interface Hold { by: string; at: string; reason: string }

export const REQUEST_TYPES: { id: string; label: string }[] = [
  { id: 'purchase-requisition', label: 'Purchase' }, { id: 'lpo', label: 'LPO' }, { id: 'supplier-invoice', label: 'Supplier invoice' }, { id: 'petty-cash', label: 'Petty cash' },
  { id: 'payment-request', label: 'Payment request' }, { id: 'asset-purchase', label: 'Asset purchase' }, { id: 'service-purchase', label: 'Service purchase' }, { id: 'other', label: 'Other finance request' },
];
/** Only these types of Finance request get an LPO; the others go straight to the bill. */
export const needsLpo = (type: unknown) => ['purchase-requisition', 'asset-purchase', 'service-purchase', 'lpo', 'other'].includes(String(type || 'other'));

export const STAGES = ['New', 'Quotations', 'With Finance', 'With the manager', 'Ready to order', 'Ordered', 'Arrived', 'Bill and payment', 'Finished', 'Returned', 'Rejected', 'Cancelled'] as const;
export type Stage = typeof STAGES[number];

const REQUEST_STAGE: Record<string, Stage> = {
  Draft: 'New', Submitted: 'With Finance', Assigned: 'With Finance', 'Under Finance Review': 'With Finance', 'Returned for Correction': 'Returned', 'Returned by Manager': 'Returned',
  'Pending Manager Approval': 'With the manager', Approved: 'Ready to order', 'LPO Created': 'Ordered', 'LPO Uploaded': 'Ordered', 'LPO Available for Download': 'Ordered', 'LPO Downloaded': 'Ordered',
  'Payment Completed': 'Finished', Completed: 'Finished', Rejected: 'Rejected', Cancelled: 'Cancelled',
};
const REQUISITION_STAGE: Record<string, Stage> = {
  Draft: 'New', 'Quotations Pending': 'Quotations', 'Manager Approval': 'With the manager', 'Finance Review': 'Ready to order', 'LPO Generated': 'Ordered', 'Goods Received': 'Arrived',
  Paid: 'Finished', Closed: 'Finished', Completed: 'Finished', Rejected: 'Rejected', Cancelled: 'Cancelled',
};
const PURCHASE_STAGE: Record<string, Stage> = { Draft: 'New', 'Pending Manager Approval': 'With the manager', Approved: 'Ready to order', Ordered: 'Ordered', Received: 'Arrived', Rejected: 'Rejected' };

/** The stored status in the words every way shares. An unknown status is a bill or payment step. */
export function stageOf(way: Way, status: string, about: { type?: unknown; allArrived?: boolean } = {}): Stage {
  if (way === 'purchase') return PURCHASE_STAGE[status] || 'New';
  if (way === 'order') return 'Ordered';
  if (way === 'requisition') return REQUISITION_STAGE[status] || 'Bill and payment';
  const stage = REQUEST_STAGE[status] || 'Bill and payment';
  if (stage === 'Ready to order' && !needsLpo(about.type)) return 'Bill and payment';
  return stage === 'Ordered' && about.allArrived ? 'Arrived' : stage;
}
export const flowOf = (way: Way, type?: unknown): Stage[] =>
  way === 'requisition' ? ['New', 'Quotations', 'With the manager', 'Ready to order', 'Ordered', 'Arrived', 'Bill and payment', 'Finished']
    : way === 'order' ? ['Ordered', 'Finished']
    : way === 'purchase' ? ['New', 'With the manager', 'Ready to order', 'Ordered', 'Arrived']
      : needsLpo(type) ? ['With Finance', 'With the manager', 'Ready to order', 'Ordered', 'Arrived', 'Bill and payment', 'Finished'] : ['With Finance', 'With the manager', 'Bill and payment', 'Finished'];
export const isClosed = (stage: Stage) => ['Finished', 'Rejected', 'Cancelled'].includes(stage);

/** One purchase as the page shows it. `can` lists the actions this person may take now. */
export interface Purchase {
  key: string; way: Way; id: string; number: string; title: string; note: string; type: string; dept: string; requester: string; requesterName: string; date: string; requiredDate: string; priority: string;
  amount: number; status: string; stage: Stage; hold: Hold | null; assignedTo: string; assignedToName: string; supplier: string;
  items: { name: string; qty: number; unitPrice: number }[]; quotes: Omit<Quote, 'attachmentData'>[]; reason: string; budget: string;
  lpo: { id: string; number: string; date: string; total: number; signed: boolean; fileName: string; sentTo: string; sentAt: string; deliveryDate: string; status: string } | null;
  ordered: number; arrived: number; goodsClosed: boolean; receipts: GoodsReceipt[]; late: boolean; split: string;
  papers: { doc: string; name: string; meta: string }[]; comments: { who: string; when: string; text: string }[]; history: { title: string; meta: string }[]; version: number; can: string[];
}

/** The cheapest and the quickest quotation, and how much more each one costs than the cheapest. */
export function compareQuotes<T extends Pick<Quote, 'id' | 'price' | 'deliveryDays'>>(quotes: T[]): (T & { cheapest: boolean; quickest: boolean; more: number })[] {
  const low = Math.min(...quotes.map(q => q.price)), days = quotes.map(q => q.deliveryDays).filter(n => n > 0), quick = Math.min(...days);
  return [...quotes].sort((a, b) => a.price - b.price).map(q => ({ ...q, cheapest: q.price === low, quickest: days.length > 0 && q.deliveryDays === quick, more: Math.round((q.price - low) * 100) / 100 }));
}
export const MIN_QUOTES = 3;
/** Why the quotations are not ready for the manager, or ''. */
export function quotesMissing(quotes: Pick<Quote, 'selected'>[], reason: string): string {
  if (quotes.length && !quotes.some(q => q.selected)) return 'Choose one quotation first.';
  return quotes.length >= MIN_QUOTES || reason.trim().length >= 10 ? '' : `Add ${MIN_QUOTES} quotations, or write why there are fewer.`;
}

export interface SplitRow { key: string; dept: string; supplier: string; title: string; date: string; amount: number }
const words = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/**
 * Purchases of one department that are each within the limit but together above
 * it: the same supplier or the same title, within 30 days. A hint, never a block.
 */
export function splitWith<T extends SplitRow>(row: SplitRow, all: T[], limit: number): T[] {
  if (!(limit > 0) || !(row.amount > 0) || row.amount > limit) return [];
  const near = all.filter(other => other.key !== row.key && other.dept === row.dept && other.amount > 0 && other.amount <= limit
    && Math.abs(Date.parse(other.date) - Date.parse(row.date)) <= 30 * 86400000
    && ((!!words(row.supplier) && words(other.supplier) === words(row.supplier)) || (!!words(row.title) && words(other.title) === words(row.title))));
  return near.length && near.reduce((sum, other) => sum + other.amount, row.amount) > limit ? near : [];
}
