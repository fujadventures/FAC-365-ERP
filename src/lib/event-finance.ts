import type { Database } from 'sql.js';
import { queryAll } from '@/lib/db';
import { hasOrganizationAccess, inDepartment, isMarketingManager, isOrganizationManager, isSystemAdministrator, normalizeAccess, type AccessActor } from '@/lib/access-policy';
import { budgetCodec } from '@/lib/finance-datasets';
import { billKey } from '@/lib/finance-purchase-posting';
import { ensureWorkflowStore } from '@/lib/finance-workflow-storage';
import { USERS } from '@/data/users';

/** Today in the office's own timezone, so a deadline is not judged by the server's clock. */
const todayInDubai = (): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

export type FinanceRow = Record<string, unknown>;
export const cents = (value: unknown) => Math.round((Number(value) || 0) * 100);
export const money = (value: number) => value / 100;
/** Reads a stored cents column, which sql.js may hand back as text. */
export const int = (value: unknown) => Math.round(Number(value) || 0);

export function selectRows<T = FinanceRow>(db: Database, sql: string, params: string[] = []): T[] {
  return db.exec(sql, params).flatMap(result => result.values.map(values =>
    Object.fromEntries(result.columns.map((column, index) => [column, values[index]])) as T));
}

function object(value: unknown): FinanceRow {
  try { return JSON.parse(String(value)) || {}; } catch { return {}; }
}

export interface EventBucket {
  allocated: number;
  consumed: number;
  available: number;
}

export interface EventFinanceTotals {
  budget: number;
  actual: number;
  committed: number;
  available: number;
  reserved: number;
  /** False while an allocation still has no LPO / cash advance split. */
  split: boolean;
  lpo: EventBucket;
  advance: EventBucket;
}

export function financeTotals(budget: number, actual: number, committed: number, reserved: number,
  buckets: { split: boolean; lpo: EventBucket; advance: EventBucket } = UNSPLIT): EventFinanceTotals {
  return { budget: money(budget), actual: money(actual), committed: money(committed),
    reserved: money(reserved), available: money(budget - actual - committed - reserved), ...buckets };
}

const zero = (): EventBucket => ({ allocated: 0, consumed: 0, available: 0 });
const UNSPLIT = { split: false, lpo: zero(), advance: zero() };

export type AllocationStatus = 'Pending' | 'Approved' | 'Returned';
export interface EventAllocation {
  eventId: string; budgetId: string; amount: number;
  lpoAllocation: number; advanceAllocation: number;
  /** Finance proposes; the Main Manager releases the budget before any commitment. */
  status: AllocationStatus; remarks: string; reviewedBy: string; reviewDate: string;
  /** Workflow F: 'Closed' freezes the event's finances once Finance settles it. */
  settlementStatus: 'Open' | 'Closed'; closedBy: string; closedDate: string;
}
/** Workflow E: every proposed, released and returned allocation is kept as a numbered version. */
export interface EventAllocationVersion {
  id: string; eventId: string; revisionNo: number; budgetId: string; amount: number;
  lpoAllocation: number; advanceAllocation: number; status: AllocationStatus;
  remarks: string; reason: string; createdBy: string; createdDate: string;
  reviewedBy: string; reviewDate: string;
}
export interface EventAdvance {
  id: string; eventId: string; requester: string; purpose: string; amount: number; facRef?: string;
  /** When the receipts and any cash left over are due back. */
  date?: string; settlementDue?: string; category?: string;
  status: 'Requested' | 'Verified' | 'Approved' | 'Issued' | 'Rejected' | 'Settled';
  returned: number; cashAccount: string; advanceAccount: string;
  /** Section 12: a rejection is never silent, so its reason and author travel with the record. */
  reason: string; decisionBy: string; decisionDate: string;
}
export interface EventBill {
  id: string; advanceId: string; description: string; amount: number;
  status: 'Submitted' | 'Approved' | 'Rejected'; fileName: string; facRef?: string; reason: string;
  /** The supplier document this receipt proves, and the two people who handled it. */
  invoiceNo?: string; lpoKey?: string; uploadedBy?: string; uploadedAt?: string;
  /** How many pages or files were filed with this document. */
  documents?: number;
  /** The supplier paper: who issued it, under which TRN, on what date. */
  supplier?: string; supplierTrn?: string; invoiceDate?: string; vat?: number; category?: string;
  verifiedBy?: string; verifiedAt?: string;
}
/** Workflow F: what Finance verifies before the event can be closed financially. */
export interface EventSettlement {
  closed: boolean; closedBy: string; closedDate: string;
  actualLpo: number; actualCash: number; totalActual: number; outstandingCash: number;
  openAdvances: number; pendingBills: number; unpaidLpos: number; unpostedLpos: number;
  /** Cash that has really left: supplier payments on the event's LPOs plus the
      advance money handed out, net of what came back. Kept apart from
      expenditure, because a commitment is not a payment. */
  supplierPayments: number; cashDisbursed: number; paymentsMade: number;
  /** Share of the approved budget recognised as spent, and what is left of it. */
  utilisation: number; variance: number;
  /** Advances whose receipts are due back and have not arrived. */
  overdueAdvances: number;
  /** Cash that has been handed to staff and not yet proved by a verified bill. */
  unprovedCash: number;
  /** The money that still has to leave the till: unpaid paper and unproved cash. */
  outstandingLiability: number;
  blockers: string[];
}

const matches = (actor: AccessActor, ...names: unknown[]) => {
  const identities = [actor.username, actor.name].map(normalizeAccess).filter(Boolean);
  return names.some(name => identities.includes(normalizeAccess(name)));
};

export function coordinatesEvent(actor: AccessActor, event: FinanceRow): boolean {
  let coordinators: unknown = [];
  try { coordinators = JSON.parse(String(event.coordinators || '[]')); } catch { /* legacy data */ }
  return matches(actor, event.eventManager, ...(Array.isArray(coordinators) ? coordinators : []));
}

export function ownsEventRequest(actor: AccessActor, request: FinanceRow): boolean {
  return matches(actor, request.createdBy, request.requestedBy);
}

/** Finance Manager verifies; the Main Manager gives the final approval. */
export const isFinanceManager = (actor: AccessActor) =>
  inDepartment(actor, 'Finance', 'Accounting') && normalizeAccess(actor.role) === 'manager';
export const isMainManager = (actor: AccessActor) => hasOrganizationAccess(actor);
/** An administrator may prepare the budget on Finance's behalf. */
/* Preparing an event budget is the Finance Manager's duty. A clerk cannot
   commit the department's money, and an organisation administrator is not a
   budget officer merely by holding technical administration. */
export const isBudgetOfficer = (actor: AccessActor) => isFinanceManager(actor);
/** Finance Operations executes what the two approval levels have already cleared. */
export const isFinanceOperator = (actor: AccessActor) =>
  inDepartment(actor, 'Finance', 'Accounting') && normalizeAccess(actor.role) !== 'manager';

export interface EventAccount { username: string; name: string; role: string; dept: string; status: string }

/** Active ERP accounts, so an approval can be routed to a real person instead of a role. */
export function eventAccounts(db: Database): EventAccount[] {
  const accounts = new Map<string, EventAccount>(USERS.map(row =>
    [row.username, { username: row.username, name: row.name, role: row.role, dept: row.dept, status: row.status }]));
  try {
    for (const row of selectRows<FinanceRow>(db, 'SELECT username, name, role, dept, status FROM erp_users')) {
      if (!row.username) continue;
      accounts.set(String(row.username), {
        username: String(row.username), name: String(row.name || ''), role: String(row.role || 'Employee'),
        dept: String(row.dept || ''), status: String(row.status || 'Active'),
      });
    }
  } catch { /* the account table is created by the login flow on first use */ }
  return Array.from(accounts.values()).filter(row => row.status === 'Active');
}

export type ApprovalStage = 'Marketing Manager' | 'Finance Manager' | 'Main Manager' | 'Finance Operations';

/**
 * The account that must act next. Levels are named in the workflow, so the
 * alert always reaches somebody; an empty result means no active account holds
 * that level and the notification is addressed to the level alone.
 */
export function nextApprover(db: Database, stage: ApprovalStage, exclude: string[] = []): string {
  const holds = (row: EventAccount) => stage === 'Main Manager' ? isMainManager(row)
    : stage === 'Marketing Manager' ? isMarketingManager(row)
    : stage === 'Finance Manager' ? isFinanceManager(row) : isFinanceOperator(row);
  // Main Manager prefers the organisation manager over the generic administrator;
  // Finance Operations prefers the executing officer over a manager.
  const rank = (row: EventAccount) => stage === 'Main Manager' ? (isOrganizationManager(row) ? 0 : 1)
    : stage === 'Finance Operations' ? (isFinanceOperator(row) ? 0 : 1) : 0;
  const candidates = eventAccounts(db).filter(row => !exclude.includes(row.username)
    && (holds(row) || (stage === 'Finance Operations' && inDepartment(row, 'Finance', 'Accounting'))));
  return candidates.sort((a, b) => rank(a) - rank(b) || a.username.localeCompare(b.username))[0]?.username || '';
}

/** The files filed with a document, in the order they were added. */
export function documentNames(value: unknown): { name: string; mime: string }[] {
  try {
    const stored = JSON.parse(String(value || '[]'));
    return Array.isArray(stored) ? stored.map((file: Record<string, unknown>) => ({
      name: String(file.name || 'document'), mime: String(file.mime || ''),
    })) : [];
  } catch { return []; }
}

/** One file's bytes, by position, for download. */
export function documentAt(value: unknown, fallback: { name?: unknown; mime?: unknown; data?: unknown }, part = 0) {
  try {
    const stored = JSON.parse(String(value || '[]'));
    if (Array.isArray(stored) && stored[part]) return stored[part] as Record<string, unknown>;
  } catch { /* an older row keeps its single document in the columns */ }
  return part === 0 ? { name: fallback.name, mime: fallback.mime, data: fallback.data } : null;
}

/** The posted part bills of each purchase. */
function partBills(postings: FinanceRow[]): Map<string, FinanceRow[]> {
  const parts = new Map<string, FinanceRow[]>();
  for (const row of postings) {
    const { purchaseId, part } = billKey(String(row.requestId || ''));
    if (part) parts.set(purchaseId, [...parts.get(purchaseId) || [], row]);
  }
  return parts;
}

export function eventLpos(db: Database) {
  ensureWorkflowStore(db);
  const orders = new Map<string, FinanceRow>();
  for (const row of queryAll(db, 'lpos')) {
    if (row.isDeleted) continue;
    const fields = { ...object(row.data), ...Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null)) };
    const number = String(fields.lpoNumber || fields.lpoNo || fields.id).trim();
    if (!number) continue;
    orders.set(normalizeAccess(number), { ...fields, number });
  }
  // The existing LPO Ledger gives Request Management workflow data precedence.
  for (const row of selectRows(db, 'SELECT data, kind FROM finance_workflow_records ORDER BY kind DESC')) {
    const workflow = object(row.data);
    const number = String(workflow.lpoNumber || '').trim();
    if (!number) continue;
    const key = normalizeAccess(number);
    const previous = orders.get(key);
    orders.set(key, {
      ...previous, ...workflow, number, requestId: workflow.id, workflowKind: row.kind,
      supplier: workflow.vendorName || workflow.selectedVendor || previous?.supplier,
      totalAmount: previous?.totalAmount || workflow.lpoTotal || workflow.estimatedAmount || workflow.totalEstimated,
      paymentStatus: ['Payment Completed', 'Completed', 'Paid'].includes(String(workflow.status))
        ? 'Paid' : workflow.status === 'Payment Processing' ? 'Processing' : previous?.paymentStatus,
    });
  }
  const postings = new Map(queryAll(db, 'finance_purchase_postings').map(row => [row.requestId, row]));
  const invoices = queryAll(db, 'supplier_invoices');
  const parts = partBills([...postings.values()]);
  const supplierNames = new Map(queryAll(db, 'suppliers').map(row => [row.id, normalizeAccess(row.name)]));
  const postedStatuses = ['Approved', 'Partial', 'Paid', 'Overdue'];
  return Array.from(orders, ([key, row]) => {
    const posting = postings.get(row.requestId);
    const reference = row.workflowKind ? ['WF', row.workflowKind, row.requestId].join(':') : '';
    const invoice = invoices.find(i => i.id === posting?.actualInvoiceId || i.id === row.linkedInvoiceId)
      || invoices.find(i => reference && i.reference === reference && i.status !== 'Cancelled')
      || invoices.find(i => !reference && !!row.invoiceNo && i.invoiceNo === row.invoiceNo &&
        (!row.supplier || normalizeAccess(row.supplier) === supplierNames.get(i.supplierId)));
    const amount = cents(row.totalAmount || row.amount);
    const status = String(row.status || row.docStatus || 'Draft');
    const paymentStatus = String(invoice && ['Paid', 'Partial', 'Overdue'].includes(String(invoice.status))
      ? invoice.status : row.paymentStatus || 'Pending');
    const voided = /rejected|cancelled|void/i.test(status) || [row.financeApproval, row.managerApproval].includes('Rejected');
    const approved = !voided && (!!posting || row.financeApproval === 'Approved' || /approved|issued|ordered|received|^lpo |closed|completed|paid/i.test(status) || ['Generated', 'Uploaded'].includes(String(row.docStatus)));
    const part = parts.get(String(row.requestId)) || [];
    const partInvoices = invoices.filter(i => part.some(bill => bill.actualInvoiceId === i.id));
    const sumOf = (rows: FinanceRow[], field: string) => rows.reduce((sum, item) => sum + cents(item[field]), 0);
    const posted = !!invoice && postedStatuses.includes(String(invoice.status));
    const paid = paymentStatus === 'Paid' && !voided;
    const actual = posted ? cents(invoice.totalAmount) + sumOf(partInvoices, 'totalAmount') : paid ? (row.invoiceAmount ? cents(row.invoiceAmount) + cents(row.invoiceVat) : amount) : 0;
    return { key, number: String(row.number), supplier: String(row.supplier || '—'), amount: money(amount),
      status, paymentStatus, actual, committed: !actual && approved ? amount : 0,
      /* What Accounts Payable has actually paid against the supplier bill. */
      paid: voided ? 0 : cents(invoice?.paidAmount) + sumOf(partInvoices, 'paidAmount'), voided,
      invoiceRefs: [invoice?.invoiceNo, row.invoiceNo, row.invoiceNumber].map(normalizeAccess).filter(Boolean),
      requestId: String(row.requestId || ''), budgetId: posting?.budgetId, covered: posting ? cents(posted ? posting.actualAmount : posting.actualInvoiceId ? 0 : posting.amount) + sumOf(part, 'actualAmount') : 0,
    };
  });
}

export type EventLpo = ReturnType<typeof eventLpos>[number];

export function eventFinanceSnapshot(db: Database) {
  const allocations = selectRows<EventAllocation>(db, 'SELECT * FROM event_finance_allocations');
  const versions = selectRows<EventAllocationVersion>(db, 'SELECT * FROM event_finance_allocation_versions');
  const links = selectRows<{eventId: string; lpoKey: string}>(db, 'SELECT * FROM event_finance_lpos');
  const advances = selectRows<EventAdvance>(db, 'SELECT * FROM event_finance_advances');
  /* The documents themselves stay in the table; the list carries their names
     and count, so a screen never ships a stack of scans to show a row. */
  const billRows = selectRows<EventBill & { attachments?: string }>(db, 'SELECT id, advanceId, description, amount, status, fileName, facRef, reason, invoiceNo, lpoKey, uploadedBy, uploadedAt, verifiedBy, verifiedAt, supplier, supplierTrn, invoiceDate, vat, category, attachments FROM event_finance_bills');
  const bills = billRows.map(({ attachments, ...bill }) => ({
    ...bill, documents: Math.max(1, documentNames(attachments).length),
  }));
  const orders = eventLpos(db);
  const expenses = queryAll(db, 'event_expenses');
  const budgets = queryAll(db, 'finance_budgets').filter(row => !row.isDeleted).map(budgetCodec.fromRow);

  function detail(eventId: string) {
    const allocation = allocations.find(row => row.eventId === eventId);
    const history = versions.filter(row => row.eventId === eventId).sort((a, b) => a.revisionNo - b.revisionNo);
    // A revision only becomes the active allocation once the Main Manager releases it.
    const revision = history.filter(row => row.status === 'Pending').at(-1);
    const orderKeys = links.filter(row => row.eventId === eventId).map(row => row.lpoKey);
    const paidExpenses = expenses.filter(row => row.eventId === eventId).map(row => ({
      reference: normalizeAccess(row.invoiceRef), amount: cents(row.paidAmount || (row.paymentStatus === 'Paid' ? row.amount : 0)),
    }));
    const matchedExpenses = new Set<typeof paidExpenses[number]>();
    /* An invoice filed against an LPO is the supplier paper for that purchase.
       Where Finance has already posted an invoice or the expense is reconciled,
       that figure stays the record - the upload never counts a second time. */
    const filedByLpo = new Map<string, EventBill[]>();
    for (const bill of bills) {
      if (!bill.lpoKey || !orderKeys.includes(bill.lpoKey)) continue;
      const list = filedByLpo.get(bill.lpoKey) || [];
      list.push(bill);
      filedByLpo.set(bill.lpoKey, list);
    }
    const lpos = orders.filter(order => orderKeys.includes(order.key)).map(order => {
      const matched = paidExpenses.filter(expense => expense.amount > 0 && order.invoiceRefs.includes(expense.reference) &&
        !matchedExpenses.has(expense));
      for (const expense of matched) matchedExpenses.add(expense);
      const filed = filedByLpo.get(order.key) || [];
      const actual = order.actual || matched.reduce((sum, expense) => sum + expense.amount, 0)
        || filed.filter(bill => bill.status === 'Approved').reduce((sum, bill) => sum + bill.amount, 0);
      return { ...order, actual, committed: actual ? 0 : order.committed, bills: filed };
    });
    const today = todayInDubai();
    const eventAdvances = advances.filter(row => row.eventId === eventId).map(advance => {
      const receipts = bills.filter(bill => bill.advanceId === advance.id);
      const approved = receipts.filter(bill => bill.status === 'Approved').reduce((sum, bill) => sum + bill.amount, 0);
      const outstanding = ['Issued', 'Settled'].includes(advance.status) ? advance.amount - approved - advance.returned : 0;
      // A requested advance reserves its allocation immediately, so two pending
      // requests can never both be approved against the same funds.
      const reservation = advance.status === 'Rejected' ? 0
        : advance.status === 'Requested' || advance.status === 'Verified' || advance.status === 'Approved'
          ? advance.amount : outstanding;
      const consumed = advance.status === 'Rejected' ? 0 : Math.max(0, advance.amount - advance.returned);
      /* Issued money past its settlement date is overdue whether or not some
         receipts have already come in. */
      const overdue = ['Issued', 'Approved'].includes(advance.status) && !!advance.settlementDue
        && String(advance.settlementDue) < today && outstanding > 0;
      return { ...advance, receipts, approved, outstanding, reservation, consumed, overdue };
    });
    const reserved = eventAdvances.reduce((sum, advance) => sum + advance.reservation, 0);
    const otherExpenses = paidExpenses.filter(expense => !matchedExpenses.has(expense))
      .reduce((sum, expense) => sum + expense.amount, 0);
    const smallBills = eventAdvances.reduce((sum, advance) => sum + advance.approved, 0);
    const actual = otherExpenses + smallBills + lpos.reduce((sum, order) => sum + order.actual, 0);
    const committed = lpos.reduce((sum, order) => sum + order.committed, 0);
    const lpoAllocation = int(allocation?.lpoAllocation), advanceAllocation = int(allocation?.advanceAllocation);
    const lpoConsumed = lpos.reduce((sum, order) => sum + order.actual + order.committed, 0);
    const advanceConsumed = eventAdvances.reduce((sum, advance) => sum + advance.consumed, 0);
    const bucket = (allocated: number, used: number): EventBucket =>
      ({ allocated: money(allocated), consumed: money(used), available: money(allocated - used) });
    const settled = ['Settled', 'Rejected'];
    const openAdvances = eventAdvances.filter(advance => !settled.includes(advance.status));
    const pendingBills = [...eventAdvances.flatMap(advance => advance.receipts), ...lpos.flatMap(order => order.bills)]
      .filter(bill => bill.status === 'Submitted');
    const paidStatuses = ['Paid', 'Payment Completed', 'Completed'];
    const settlement: EventSettlement = {
      closed: allocation?.settlementStatus === 'Closed',
      closedBy: String(allocation?.closedBy || ''), closedDate: String(allocation?.closedDate || ''),
      actualLpo: money(lpos.reduce((sum, order) => sum + order.actual, 0)),
      actualCash: money(otherExpenses + smallBills),
      totalActual: money(actual),
      outstandingCash: money(openAdvances.reduce((sum, advance) => sum + Math.max(0, advance.outstanding), 0)),
      supplierPayments: money(lpos.reduce((sum, order) => sum + order.paid, 0)),
      cashDisbursed: money(eventAdvances
        .filter(advance => ['Issued', 'Settled'].includes(advance.status))
        .reduce((sum, advance) => sum + Math.max(0, advance.amount - advance.returned), 0)),
      paymentsMade: 0,
      utilisation: allocation && int(allocation.amount) > 0
        ? Math.min(999, Math.round((actual / int(allocation.amount)) * 10000) / 100) : 0,
      variance: money(int(allocation?.amount || 0) - actual),
      openAdvances: openAdvances.length, pendingBills: pendingBills.length,
      overdueAdvances: eventAdvances.filter(advance => advance.overdue).length,
      unprovedCash: 0,
      outstandingLiability: 0,
      /* A cancelled purchase is not an unpaid liability: it blocks closure
          forever if it is counted as one. */
      unpaidLpos: lpos.filter(order => !order.voided && !paidStatuses.includes(String(order.paymentStatus))).length,
      unpostedLpos: lpos.filter(order => !order.voided && !order.actual && order.committed > 0).length,
      blockers: [],
    };
    /* Both figures are already dirhams - adding them is not a conversion. */
    settlement.paymentsMade = Math.round((settlement.supplierPayments + settlement.cashDisbursed) * 100) / 100;
    /* Cash handed out that no verified receipt has yet explained is still a
       liability of the officer, and an unpaid supplier bill is a liability of
       the company. Both belong in "what is still owed", neither in expenditure. */
    settlement.unprovedCash = money(eventAdvances
      .filter(advance => ['Issued', 'Settled'].includes(advance.status))
      .reduce((sum, advance) => sum + Math.max(0, advance.amount - advance.approved - advance.returned), 0));
    settlement.outstandingLiability = Math.round(
      (lpos.reduce((sum, order) => sum + Math.max(0, order.amount - money(order.paid)), 0)
        + settlement.unprovedCash) * 100) / 100;
    if (settlement.openAdvances) settlement.blockers.push(`${settlement.openAdvances} cash advance(s) are not settled`);
    if (settlement.overdueAdvances) settlement.blockers.push(`${settlement.overdueAdvances} cash advance(s) are past their settlement deadline`);
    if (settlement.pendingBills) settlement.blockers.push(`${settlement.pendingBills} bill(s) await Finance verification`);
    if (settlement.unpostedLpos) settlement.blockers.push(`${settlement.unpostedLpos} LPO(s) have no supplier invoice recorded`);
    if (settlement.unpaidLpos) settlement.blockers.push(`${settlement.unpaidLpos} LPO(s) remain unpaid`);
    return {
      allocation, revision, history, lpos, eventAdvances, settlement,
      totals: financeTotals(allocation?.amount || 0, actual, committed, reserved, {
        split: !!allocation && (lpoAllocation > 0 || advanceAllocation > 0),
        lpo: bucket(lpoAllocation, lpoConsumed),
        advance: bucket(advanceAllocation, advanceConsumed),
      }),
    };
  }

  // Budget Management already deducts purchase postings. Reserve only the
  // portion of each allocation not already charged to the same parent budget.
  function held(budgetId: string, exceptEvent = '', nextPosting?: { requestId: string; amount: number }) {
    return allocations.filter(row => row.budgetId === budgetId && row.eventId !== exceptEvent).reduce((sum, row) => {
      const covered = coveredByPurchases(detail(row.eventId).lpos, budgetId, nextPosting);
      return sum + Math.max(0, row.amount - covered);
    }, 0);
  }

  return { budgets, links, orders, detail, held };
}

export function coveredByPurchases(orders: EventLpo[], budgetId: string, next?: { requestId: string; amount: number }) {
  const postings = new Map(orders.filter(order => order.budgetId === budgetId && order.requestId).map(order =>
    [order.requestId, next?.requestId === order.requestId ? next.amount : order.covered]));
  return Array.from(postings.values()).reduce((total, amount) => total + amount, 0);
}

export function eventBudgetHold(db: Database, budgetId: string, next?: { requestId: string; amount: number }) {
  if (!queryAll(db, 'event_finance_allocations').some(row => row.budgetId === budgetId)) return 0;
  return money(eventFinanceSnapshot(db).held(budgetId, '', next));
}

