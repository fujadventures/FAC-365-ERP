import { NextRequest, NextResponse } from 'next/server';
import { pickApprover } from '@/lib/approval-engine';
import { randomUUID } from 'node:crypto';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { inDepartment } from '@/lib/access-policy';
import { isFinanceStaff } from '@/lib/finance-access';
import { getDb, queryAll, queryById, saveDb, upsert } from '@/lib/db';
import { bumpDataStamp } from '@/app/api/sync/store';
import { postingLedgers, postJournalEntry } from '@/lib/finance-store';
import { dubaiDate } from '@/lib/department-kpis';
import { PETTY_CASH_CODE } from '@/lib/finance-codes';
import { isFinancePostingLocked } from '@/lib/finance-close';
import { cents, coordinatesEvent, coveredByPurchases, eventAccounts, eventFinanceSnapshot, financeTotals, int, isBudgetOfficer, isFinanceManager, isMainManager, money, nextApprover, ownsEventRequest, selectRows, type AllocationStatus, type ApprovalStage } from '@/lib/event-finance';
import { EVENT_MILESTONE_TEMPLATE, eventMilestoneDate } from '@/lib/event-workflow';
import { emailAlert, sweepOnceToday } from '@/lib/event-alerts';
import {
  isPastOrToday, isSupplierTrn, readLpoThreshold, requiresLpo, splitPurchaseTotal, thresholdMessage, splitMessage, vatWithin,
  type PurchaseLine,
} from '@/lib/event-purchase-policy';
import { documentAt, documentNames } from '@/lib/event-finance';

type DB = Awaited<ReturnType<typeof getDb>>;
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const clean = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const signatures = new Map([
  ['application/pdf', '255044462d'], ['image/jpeg', 'ffd8ff'], ['image/png', '89504e470d0a1a0a'],
]);

function readEvent(db: DB, eventId: string) {
  const event = queryById(db, 'events', eventId);
  return event && !Number(event.softDeleted) ? event : null;
}

function activeLedgers(db: DB) {
  return postingLedgers(db).filter(row => Number(row.isActive) && row.code !== PETTY_CASH_CODE && (!row.currency || row.currency === 'AED'))
    .flatMap(({ id, code, name, type }) => {
      const purpose = type === 'Expense' ? 'Expense' : type !== 'Asset' ? '' :
        /advance/i.test(name) ? 'Advance' : /cash|bank/i.test(name) ? 'Cash' : '';
      return purpose ? [{ id, code, name, type: purpose }] : [];
    });
}

function isApproved(db: DB, id: string, approval: unknown) {
  return approval === 'Approved' || selectRows(db,
    "SELECT id FROM event_requests WHERE convertedEventId = ? AND decision = 'Approved' AND status = 'Converted'", [id]).length > 0;
}

/** Every live purchase commitment of the event, in dirhams, for split detection. */
function purchaseHistory(db: DB, eventId: string): PurchaseLine[] {
  return [
    ...queryAll(db, 'event_finance_advances').filter(row => row.eventId === eventId).map(row => ({
      amount: money(int(row.amount)), vat: Number(row.vat || 0), date: String(row.date || ''),
      requester: String(row.requester || ''), category: String(row.category || ''), status: String(row.status || ''),
    })),
    ...queryAll(db, 'event_purchase_requests').filter(row => row.eventId === eventId).map(row => ({
      amount: Number(row.estimatedCost || 0), vat: Number(row.vat || 0), date: String(row.requestedDate || ''),
      requester: String(row.requestedBy || ''), category: String(row.category || ''),
      supplier: String(row.supplier || ''), status: String(row.status || ''),
    })),
  ];
}

/**
 * The supplier paper every invoice carries, whoever filed it and whether it
 * proves an advance or a purchase. The tax is a part of the total, never an
 * addition to it, and the invoice cannot be dated into the future.
 */
function invoiceFields(body: Record<string, unknown>, totalCents: number, defaultSupplier: string) {
  const invoiceNo = clean(body.invoiceNo).toUpperCase();
  requireAction(invoiceNo && invoiceNo.length <= 60, 'Enter the supplier invoice number.', 400);
  const vat = Number(body.vat || 0);
  requireAction(vatWithin(money(totalCents), vat), 'The VAT cannot be more than the invoice total.', 400);
  const supplierTrn = clean(body.supplierTrn).replace(/\s/g, '');
  requireAction(!supplierTrn || isSupplierTrn(supplierTrn), 'A supplier TRN is 15 digits.', 400);
  const invoiceDate = clean(body.invoiceDate).slice(0, 10);
  /* The screen asks for the date; older records without one stay readable, so
     it is validated when present rather than demanded from a legacy row. */
  requireAction(!invoiceDate || isPastOrToday(invoiceDate, dubaiDate()),
    'The invoice date is not valid - it cannot be in the future.', 400);
  return {
    invoiceNo, vat, invoiceDate,
    supplier: (clean(body.supplier).slice(0, 120) || defaultSupplier).slice(0, 120),
    supplierTrn: supplierTrn.slice(0, 20),
    category: clean(body.category).slice(0, 80),
  };
}

/** Every invoice already filed against the event, in either bucket. */
function invoiceClaimed(detail: ReturnType<ReturnType<typeof eventFinanceSnapshot>['detail']>, invoiceNo: string) {
  return detail.lpos.some(order => (order.bills || []).some(bill =>
    String(bill.invoiceNo || '').toUpperCase() === invoiceNo))
    || detail.eventAdvances.some(advance => (advance.receipts || []).some(bill =>
      String(bill.invoiceNo || '').toUpperCase() === invoiceNo));
}

/** Only the file names - the documents themselves are fetched on demand. */
function quotationNames(value: unknown): string[] {
  return documentNames(value).map(file => file.name);
}

/** A download name cannot carry quotes or a line break. */
function downloadName(value: string): string {
  return value.replace(/[^A-Za-z0-9._ -]/g, '').slice(0, 120);
}

function eventHeader(event: Record<string, unknown>) {
  return { id: event.id, eventNo: event.eventNo || '', title: event.title, coordinator: event.eventManager || event.owner,
    date: event.startDate, status: event.status };
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const { user, username } = auth;
  const actor = { ...user, username };
  const finance = isFinanceStaff(user);
  const db = await getDb();
  const params = req.nextUrl.searchParams;
  const requestId = params.get('requestId');
  const eventId = params.get('eventId');

  if (!requestId && !eventId) {
    /* Finance sees the whole portfolio. The event team sees the same figures
       for the events they run - the procedure grants them the financial
       summary of their own event, not the company's money. */
    const ownEvent = (row: Record<string, unknown>) => coordinatesEvent(actor, row)
      || String(row.createdBy || '') === String(user.name || '')
      || String(row.createdBy || '') === username;
    if (!finance && !inDepartment(user, 'Events', 'Event Management', 'Event')) {
      return fail('Finance access is required.', 403);
    }
    const snapshot = eventFinanceSnapshot(db);
    /* Budget holds belong to the Finance budget screen, not to an event team
       reading its own portfolio. */
    if (params.get('budgetHolds') === '1' && !finance) return fail('Finance access is required.', 403);
    if (params.get('budgetHolds') === '1') return NextResponse.json({
      holds: Object.fromEntries(snapshot.budgets.map(budget => [budget.id, money(snapshot.held(budget.id))])),
    });
    /* The Finance desk works a queue, not a list: what is waiting for a
       budget, what is waiting for the General Manager, what is waiting to be
       closed. Every row carries what the queue needs, from the same snapshot. */
    return NextResponse.json({ events: queryAll(db, 'events')
      .filter((event: Record<string, unknown>) => !Number(event.softDeleted) && (finance || ownEvent(event)))
      .map(event => {
        const detail = snapshot.detail(String(event.id));
        /* The financial reports read the same snapshot the desk works from, so
           a number can never disagree between the two. */
        const title = String(event.title || '');
        return { ...eventHeader(event), totals: detail.totals, settlement: detail.settlement,
          reports: {
            lpos: detail.lpos.map(order => ({ event: title, number: order.number, supplier: order.supplier,
              amount: order.amount, status: order.status, payment: order.paymentStatus,
              invoiced: money(order.actual), outstanding: Math.max(0, order.amount - money(order.paid)),
              voided: !!order.voided })),
            advances: detail.eventAdvances.map(row => ({ event: title, ref: row.facRef || row.id,
              purpose: row.purpose, requester: row.requester, amount: money(row.amount), approved: money(row.approved),
              returned: money(row.returned), outstanding: money(Math.max(0, row.outstanding)),
              due: row.settlementDue || '', status: row.status, overdue: !!row.overdue })),
            bills: [
              ...detail.lpos.flatMap(order => order.bills.map(bill => ({ event: title, link: order.number,
                ref: bill.facRef || bill.id, invoiceNo: bill.invoiceNo || '', supplier: bill.supplier || order.supplier,
                date: bill.invoiceDate || '', amount: money(bill.amount), vat: Number(bill.vat || 0),
                status: bill.status, by: bill.uploadedBy || '', verifiedBy: bill.verifiedBy || '' }))),
              ...detail.eventAdvances.flatMap(row => row.receipts.map(bill => ({ event: title, link: row.facRef || row.id,
                ref: bill.facRef || bill.id, invoiceNo: bill.invoiceNo || '', supplier: bill.supplier || '',
                date: bill.invoiceDate || '', amount: money(bill.amount), vat: Number(bill.vat || 0),
                status: bill.status, by: bill.uploadedBy || '', verifiedBy: bill.verifiedBy || '' }))),
            ],
          },
          approvalStatus: String(event.approvalStatus || ''), approvalStage: String(event.approvalStage || ''),
          operationalStatus: String(event.operationalStatus || ''),
          allocationStatus: detail.allocation?.status || '', closed: !!detail.settlement.closed };
      }) });
  }

  const request = requestId ? queryById(db, 'event_requests', requestId) : null;
  if (requestId && !request) return fail('Event request could not be found.', 404);
  const event = readEvent(db, String(request ? request.convertedEventId || '' : eventId || ''));
  const coordinator = !!event && coordinatesEvent(actor, event);
  const requestOwner = request && ownsEventRequest(actor, request);
  const eventOwner = event && ownsEventRequest(actor, { createdBy: event.createdBy, requestedBy: event.owner });
  if (!finance && !inDepartment(user, 'Events', 'Event Management', 'Event', 'Marketing', 'Marketing Management') && !coordinator && !requestOwner && !eventOwner) {
    return fail('This event is restricted.', 403);
  }
  if (!event) return request
    ? NextResponse.json({ totals: financeTotals(0, 0, 0, 0), converted: false })
    : fail('Event could not be found.', 404);

  const snapshot = eventFinanceSnapshot(db);
  const detail = snapshot.detail(String(event.id));
  if (params.get('summary') === '1' || requestId) {
    return NextResponse.json({ totals: detail.totals, converted: true });
  }

  const advances = detail.eventAdvances.filter(advance => finance || advance.requester === username);
  /* The quotation behind a purchase request: the officer who raised it and
     Finance both need to read it. */
  const quotationOf = params.get('quotation');
  if (quotationOf) {
    const requisition = queryById(db, 'event_purchase_requests', quotationOf);
    if (!requisition || String(requisition.eventId) !== event.id) return fail('Purchase request could not be found.', 404);
    const raised = String(requisition.requestedBy || '') === String(user.name || '')
      || String(requisition.createdBy || '') === username;
    if (!finance && !coordinator && !raised) return fail('This quotation belongs to the event team and Finance.', 403);
    const quotationPart = Math.max(0, Number(params.get('part') || 0));
    const file = documentAt(requisition.attachments, {}, quotationPart) as Record<string, unknown> | null;
    if (!file || !signatures.has(String(file.mime))) return fail('No quotation is attached to this request.', 404);
    return new NextResponse(new Uint8Array(Buffer.from(String(file.data), 'base64')), {
      headers: {
        'Content-Type': String(file.mime),
        'Content-Disposition': 'attachment; filename="' + downloadName(String(file.name)) + '"',
        'Cache-Control': 'private, no-store',
      },
    });
  }
  const billId = params.get('bill');
  if (billId) {
    if (!advances.some(advance => advance.receipts.some(bill => bill.id === billId))
      && !detail.lpos.some(order => order.bills.some(bill => bill.id === billId))) return fail('Receipt could not be found.', 404);
    const file = queryById(db, 'event_finance_bills', billId);
    /* Finance verifies the paper, so Finance reads it; so does the officer who
       filed it. Nobody else may pull a supplier document out of the system. */
    if (!finance && String(file?.uploadedBy || '') !== String(user.name || '')
      && String(file?.uploadedBy || '') !== username) {
      return fail('Finance verifies the receipts; the officer who filed one may read it back.', 403);
    }
    /* A supplier document can be several pages: `part` picks which one. */
    const part = Math.max(0, Number(params.get('part') || 0));
    const document = documentAt(file?.attachments, { name: file?.fileName, mime: file?.mime, data: file?.fileData }, part);
    if (!document || !signatures.has(String(document.mime))) return fail('Receipt could not be found.', 404);
    return new NextResponse(new Uint8Array(Buffer.from(String(document.data), 'base64')), {
      headers: {
        'Content-Type': String(document.mime),
        'Content-Disposition': 'attachment; filename="' + downloadName(String(document.name || 'document')) + '"',
        'Cache-Control': 'private, no-store',
      },
    });
  }

  if (finance) {
    /* Nothing in this ERP runs on a clock, so the daily alerts - advances past
       their settlement date and buckets nearly gone - are produced the first
       time Finance opens an event's money that day. */
    if (sweepOnceToday(db, username)) { saveDb(); bumpDataStamp('event_notifications'); }
  }

  return NextResponse.json({
    ...eventHeader(event), finance, coordinatorAccess: coordinator,
    /* "Approved" here means Marketing has signed the event off - the same
       condition the allocation gate below accepts. The General Manager
       releasing the money is a later step and does not gate Finance preparing
       the budget. */
    approved: isApproved(db, String(event.id), event.approvalStatus)
      || String(event.approvalStage || '') === 'Finance Review',
    /* Where the event stands in its approval chain, and whether the field work
       is finished - the two answers a financial closure needs separately. */
    approvalStage: String(event.approvalStage || ''), operationalStatus: String(event.operationalStatus || ''),
    financeManager: isFinanceManager(actor), mainManager: isMainManager(actor), budgetOfficer: isBudgetOfficer(actor),
    allocation: detail.allocation, revision: detail.revision, history: detail.history,
    settlement: detail.settlement, totals: detail.totals, lpos: detail.lpos,
    lpoThreshold: readLpoThreshold(db),
    /* What the event team has asked Finance to buy, and what is still waiting
       for an LPO number. */
    lpoRequests: queryAll(db, 'event_purchase_requests')
      .filter(row => row.eventId === event.id && !row.poRef && String(row.status) !== 'Rejected')
      .map(row => ({ id: String(row.id), prNo: String(row.prNo || ''), description: String(row.description || ''),
        category: String(row.category || ''), estimatedCost: Number(row.estimatedCost || 0),
        requestedBy: String(row.requestedBy || ''), requestedDate: String(row.requestedDate || ''), status: String(row.status),
        quotation: quotationNames(row.attachments) })),
    eventAdvances: advances.map(({ cashAccount, advanceAccount, receipts, ...advance }) => ({
      ...advance, receipts: finance ? receipts : [], mine: advance.requester === username,
    })),
    budgets: finance ? snapshot.budgets.filter(budget => budget.status === 'Active' || budget.id === detail.allocation?.budgetId)
      .map(budget => ({
        id: budget.id, label: [budget.department, budget.fiscalYear, budget.fiscalMonth || 'Annual', budget.description].filter(Boolean).join(' · '),
        active: budget.status === 'Active', unallocated: money(cents(budget.remainingAmount) - snapshot.held(budget.id)),
      })) : [],
    availableLpos: finance ? snapshot.orders.filter(order => !snapshot.links.some(link => link.lpoKey === order.key)) : [],
    ledgers: finance ? activeLedgers(db) : [],
  });
}

class ActionError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

function requireAction(condition: unknown, error: string, status = 409): asserts condition {
  if (!condition) throw new ActionError(error, status);
}

function amount(value: unknown) {
  const raw = String(value ?? '');
  const rounded = cents(raw);
  requireAction(/^\d{1,10}(\.\d{1,2})?$/.test(raw) && rounded > 0, 'Enter a positive AED amount with up to two decimals.', 400);
  return rounded;
}

/** A category limit may be zero, so it is validated separately from amounts. */
function splitAmount(value: unknown) {
  const raw = String(value ?? '');
  requireAction(/^\d{1,10}(\.\d{1,2})?$/.test(raw), 'Enter an allocation amount with up to two decimals.', 400);
  return cents(raw);
}

/** How many documents one entry may carry. */
const MAX_DOCUMENTS = { request: 5, bill: 3 } as const;

/**
 * Every document attached to an entry, each one checked the same way: a real
 * PDF, JPEG or PNG inside 5 MB. The first is the document the row names.
 */
function storedFiles(body: Record<string, unknown>, limit: number) {
  const incoming = Array.isArray(body.attachments) ? body.attachments as Record<string, unknown>[] : [];
  /* The dialog sends an array; a direct call may still name one document. */
  const source = incoming.length
    ? incoming.map(item => ({ fileName: item.name, fileData: item.data }))
    : clean(body.fileName) ? [body] : [];
  requireAction(source.length <= limit, `Attach up to ${limit} documents.`, 400);
  return source.map(item => verifyFile(item as Record<string, unknown>));
}

function verifyFile(body: Record<string, unknown>) {
  const name = clean(body.fileName).slice(0, 200);
  const match = /^data:(application\/pdf|image\/jpeg|image\/png);base64,([A-Za-z0-9+/]+={0,2})$/.exec(clean(body.fileData));
  const limit = 5 * 1024 * 1024;
  requireAction(name && match && match[2].length <= Math.ceil(limit / 3) * 4, 'Attach a PDF, JPEG or PNG receipt up to 5 MB.', 400);
  const bytes = Buffer.from(match[2], 'base64');
  requireAction(bytes.toString('hex', 0, 8).startsWith(signatures.get(match[1])!) && bytes.length <= limit,
    'The attachment does not match its file type.', 400);
  return { name, mime: match[1], data: match[2] };
}

const actions = {
  allocate: 'Budget allocated', releaseAllocation: 'Budget released by the Main Manager',
  returnAllocation: 'Budget returned for revision', linkLpo: 'LPO linked', request: 'Advance requested',
  verify: 'Advance verified by Finance', approve: 'Advance approved',
  rejectAdvance: 'Advance rejected', issue: 'Advance issued', submitBill: 'Bill uploaded', verifyBill: 'Bill approved',
  rejectBill: 'Bill rejected', returnCash: 'Cash return recorded', settle: 'Advance settled',
  /* The event team asks for a purchase; Finance raises the LPO and attaches it.
     Nothing here creates a second LPO system - it hands work to the one Finance
     already runs and records which requisition it answered. */
  requestLpo: 'LPO requested for the event', attachLpo: 'LPO attached to the event request',
  completeOperations: 'Event operationally completed',
  closeEvent: 'Event closed financially by Finance',
} as const;

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  let body: Record<string, unknown>;
  try {
    body = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
  } catch { return fail('Invalid request body.'); }

  const db = await getDb();
  const eventId = clean(body.eventId);
  const action = clean(body.action) as keyof typeof actions;
  if (!Object.hasOwn(actions, action)) return fail('Unknown action.');
  const event = readEvent(db, eventId);
  if (!event) return fail('Event could not be found.', 404);
  const { user, username } = auth;
  const actor = { ...user, username };
  // Events Department → Finance Manager → Main Manager → Finance Operations.
  const coordinatorAction = action === 'request' || action === 'completeOperations';
  /* Invoices are uploaded by the people who ran the event as well as by
     Finance - the organiser holds the receipts. Whoever uploaded an invoice is
     still never the person who verifies it. */
  /* Finance *department* accounts perform the money actions. An organisation
     administrator is deliberately not one of them: technical administration is
     not authority to commit, disburse, verify or close public money. */
  const allowedFor = (a: typeof actor) => coordinatorAction ? coordinatesEvent(a, event)
    : action === 'submitBill' || action === 'requestLpo' ? ((isFinanceStaff(a) && inDepartment(a, 'Finance', 'Accounting')) || coordinatesEvent(a, event))
    : action === 'allocate' ? isBudgetOfficer(a)
    : action === 'verify' ? isFinanceManager(a)
    : action === 'approve' || action === 'releaseAllocation' || action === 'returnAllocation' ? isMainManager(a)
    : action === 'rejectAdvance' ? isFinanceManager(a) || isMainManager(a)
    : action === 'closeEvent' ? isFinanceManager(a)
    : inDepartment(a, 'Finance', 'Accounting');
  /* Out of office (B4b) covers the approval steps only: verify, approve,
     release, return, reject. Money handling (requests, bills, cash, closing)
     stays with the people who hold the role. */
  const delegable = ['verify', 'approve', 'releaseAllocation', 'returnAllocation', 'rejectAdvance'].includes(action);
  const allowed = allowedFor(actor) || (delegable && !!(await pickApprover(actor, allowedFor, [], { module: 'Event Finance', id: clean(body.billId) || clean(body.advanceId) || eventId })));
  if (!allowed) return fail('You cannot perform this event finance action.', 403);

  const operationId = clean(body.operationId);
  /* completeOperations is a state, not a money movement: repeating it changes
     nothing, so it needs no idempotency key of its own. */
  const needsId = action === 'request' || action === 'submitBill' || action === 'returnCash';
  if (needsId && !/^[a-f0-9-]{36}$/i.test(operationId)) return fail('Missing operation reference.');
  const auditId = needsId ? 'event-finance:' + operationId : randomUUID();
  const prior = needsId ? queryById(db, 'event_audit_log', auditId) : null;
  if (prior) return prior.entityId === eventId && prior.action === action && prior.user === username
    ? NextResponse.json({ ok: true }) : fail('Operation reference already used.', 409);

  db.run('BEGIN');
  try {
    // Read every balance inside the transaction so two simultaneous requests
    // cannot both pass a budget check against the same funds.
    const snapshot = eventFinanceSnapshot(db);
    const detail = snapshot.detail(eventId);
    // Workflow F: closure is the last word — no further money may move against the event.
    requireAction(action === 'closeEvent' || detail.allocation?.settlementStatus !== 'Closed',
      'The event is financially closed.');
    const advance = detail.eventAdvances.find(row => row.id === body.advanceId);
    /* An invoice may prove a cash advance or a purchase. The LPO key routes it
       to the purchase, so one document is never filed twice. */
    const lpoKey = String(body.lpoKey || '').trim().toLowerCase();
    const isLpoBill = ['submitBill', 'verifyBill', 'rejectBill'].includes(action) && !!lpoKey;
    /* The event requisition is named by its own key: `requestId` is the
       Finance workflow reference and must not be reused. */
    const prId = clean(body.prId);
    const eventLabel = (kind: string) => 'Event · ' + String(event.title) + ' · ' + kind;
    const post = (suffix: string, debit: string, credit: string, value: number, reference: string) => {
      const date = dubaiDate();
      requireAction(debit && credit && debit !== credit, 'Select two distinct posting ledgers.', 400);
      requireAction(!isFinancePostingLocked(db, date), 'The fiscal period is locked.');
      requireAction(postJournalEntry(db, {
        date, reference,
        description: 'Event finance · ' + String(event.title), createdBy: username,
        lines: [{ accountId: debit, debit: money(value), credit: 0 }, { accountId: credit, debit: 0, credit: money(value) }],
      }), 'The selected ledgers could not accept this journal.');
    };
    const ledger = (value: unknown, type: string) => {
      const account = activeLedgers(db).find(row => row.id === value && row.type === type);
      requireAction(account, 'Select an active AED ' + type.toLowerCase() + ' ledger.', 400);
      return account.id;
    };
    // Split allocations cap each category on its own; unsplit ones fall back
    // to the shared event balance until Finance re-saves the allocation.
    const availableIn = (bucket: { available: number }) =>
      cents(detail.totals.split ? bucket.available : detail.totals.available);
    const released = () => requireAction(detail.allocation?.status === 'Approved',
      'The Main Manager must release this event budget first.');
    // Section 12: rejection, return and closure decisions are never silent.
    const reason = clean(body.reason).slice(0, 500);

    if (action === 'allocate') {
      /* Marketing signs the event; Finance then prepares the money. An event
         approved before this chain existed is still allocatable. */
      requireAction(event.status !== 'Cancelled', 'This event is cancelled.');
      /* The emergency exception exists so a real deadline is not missed, not so
         a review can be skipped: only the Finance Manager may use it, it must
         say why, the reason is kept on the revision, and the Main Manager is
         told before any money is released. */
      const exception = clean(body.exceptionReason).slice(0, 500);
      const emergency = exception.length > 0 && isFinanceManager(actor)
        && String(event.approvalStage || '') !== 'Finance Review'
        && !isApproved(db, eventId, event.approvalStatus);
      requireAction(String(event.approvalStage || '') === 'Finance Review'
        || isApproved(db, eventId, event.approvalStatus) || (isFinanceManager(actor) && exception.length > 0),
      'The Marketing Manager must approve the event before Finance prepares its budget. '
        + 'An emergency allocation needs the Finance Manager to state why.');
      const budget = snapshot.budgets.find(row => row.id === body.budgetId && row.status === 'Active');
      requireAction(budget, 'Select an active Finance budget.');
      const value = amount(body.amount);
      const lpoValue = splitAmount(body.lpoAmount);
      const advanceValue = splitAmount(body.advanceAmount);
      requireAction(lpoValue + advanceValue <= value, 'The LPO and cash advance allocations cannot exceed the total event budget.', 400);
      const usage = cents(detail.totals.actual) + cents(detail.totals.committed) + cents(detail.totals.reserved);
      requireAction(value >= usage, 'The allocation cannot be smaller than spending and commitments.');
      requireAction(lpoValue >= cents(detail.totals.lpo.consumed), 'The LPO allocation cannot be smaller than its commitments.');
      requireAction(advanceValue >= cents(detail.totals.advance.consumed), 'The cash advance allocation cannot be smaller than its advances.');
      const covered = coveredByPurchases(detail.lpos, budget.id);
      const unallocated = cents(budget.remainingAmount) - snapshot.held(budget.id, eventId);
      requireAction(Math.max(0, value - covered) <= unallocated, 'This Finance budget has insufficient unallocated funds.');
      const now = new Date().toISOString();
      const remarks = [clean(body.remarks).slice(0, 400), exception && 'EMERGENCY: ' + exception]
        .filter(Boolean).join(' · ');
      const inForce = detail.allocation?.status === 'Approved';
      if (!inForce) {
        db.run('INSERT INTO event_finance_allocations (eventId, budgetId, amount, lpoAllocation, advanceAllocation, status, remarks, reviewedBy, reviewDate) ' +
          "VALUES (?, ?, ?, ?, ?, 'Pending', ?, '', '') ON CONFLICT(eventId) DO UPDATE SET budgetId=excluded.budgetId, amount=excluded.amount, " +
          'lpoAllocation=excluded.lpoAllocation, advanceAllocation=excluded.advanceAllocation, status=excluded.status, ' +
          "remarks=excluded.remarks, reviewedBy='', reviewDate=''", [eventId, budget.id, value, lpoValue, advanceValue, remarks]);
      }
      const save = (status: AllocationStatus, row: { budgetId: string; amount: number; lpoAllocation: number; advanceAllocation: number; remarks: string },
        revisionNo: number, review?: { user: string; date: string; reason?: string }) => db.run(
          'INSERT INTO event_finance_allocation_versions (id, eventId, revisionNo, budgetId, amount, lpoAllocation, advanceAllocation, ' +
          'status, remarks, reason, createdBy, createdDate, reviewedBy, reviewDate) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [randomUUID(), eventId, revisionNo, row.budgetId, row.amount, row.lpoAllocation, row.advanceAllocation, status,
          row.remarks, review?.reason || '', username, now, review?.user || '', review?.date || '']);
      let revisionNo = detail.history.reduce((max, row) => Math.max(max, int(row.revisionNo)), 0) + 1;
      if (inForce && !detail.history.some(row => row.status === 'Approved')) {
        const previous = detail.allocation!;
        save('Approved', previous, revisionNo++, { user: previous.reviewedBy, date: previous.reviewDate });
      }
      const proposal = { budgetId: budget.id, amount: value, lpoAllocation: lpoValue, advanceAllocation: advanceValue, remarks };
      if (detail.revision) {
        db.run('UPDATE event_finance_allocation_versions SET budgetId=?, amount=?, lpoAllocation=?, advanceAllocation=?, remarks=?, ' +
          'createdBy=?, createdDate=?, reason=? WHERE id=?',
        [proposal.budgetId, value, lpoValue, advanceValue, remarks, username, now, '', detail.revision.id]);
      } else save('Pending', proposal, revisionNo, exception ? { user: '', date: '', reason: exception } : undefined);
      if (emergency) {
        const stamp = new Date().toISOString();
        upsert(db, 'event_notifications', {
          id: 'EF-EX-' + auditId, dedupeKey: 'EF-EX-' + auditId, category: 'Finance',
          title: 'Emergency budget allocation without Marketing approval',
          message: `${String(event.title)}: ${exception}`,
          recordRef: eventId, recordType: 'events', priority: 'High', read: 0, channel: 'in-app',
          createdDate: stamp, createdBy: username,
          recipient: nextApprover(db, 'Main Manager', [username]), recipientRole: 'Main Manager',
        });
      }
    } else if (action === 'releaseAllocation' || action === 'returnAllocation') {
      requireAction(detail.allocation, 'Finance must allocate a budget before it can be decided.');
      requireAction(detail.revision || detail.allocation.status === 'Pending', 'This budget does not await a Main Manager decision.');
      requireAction(action === 'releaseAllocation' || reason, 'Enter the reason for returning this budget.', 400);
      const now = new Date().toISOString();
      const revision = detail.revision;
      const deciding = revision ? revision.id : '';
      if (action === 'releaseAllocation') {
        if (revision) {
          const budget = snapshot.budgets.find(row => row.id === revision.budgetId && row.status === 'Active');
          requireAction(budget, 'The Finance budget behind this revision is no longer active.');
          const covered = coveredByPurchases(detail.lpos, budget.id);
          requireAction(Math.max(0, int(revision.amount) - covered) <=
            cents(budget.remainingAmount) - snapshot.held(budget.id, eventId),
          'This Finance budget has insufficient unallocated funds.');
          db.run('UPDATE event_finance_allocations SET budgetId=?, amount=?, lpoAllocation=?, advanceAllocation=?, remarks=? WHERE eventId=?',
            [revision.budgetId, int(revision.amount), int(revision.lpoAllocation), int(revision.advanceAllocation), revision.remarks, eventId]);
        }
        db.run('UPDATE event_finance_allocations SET status=?, reviewedBy=?, reviewDate=? WHERE eventId=?', ['Approved', username, now, eventId]);
        /* The General Manager releasing the budget is the event's final
           approval: nothing may be committed before it, and from here the
           Event Manager may request LPOs and cash advances. The plan the team
           executes is generated at this moment, not at Marketing's first yes. */
        const stamp = now.slice(0, 16).replace('T', ' ');
        const awaiting = ['Draft', 'Proposal in Preparation', 'Submitted for Approval', 'Planning'];
        upsert(db, 'events', {
          ...event, approvalStatus: 'Approved', approvalStage: 'Approved',
          status: awaiting.includes(String(event.status)) ? 'Planning' : event.status,
          updatedDate: stamp,
        });
        if (!db.exec('SELECT 1 FROM event_milestones WHERE eventId = ? LIMIT 1', [eventId]).length) {
          EVENT_MILESTONE_TEMPLATE.forEach(({ title, offset }, index) => {
            upsert(db, 'event_milestones', {
              id: `MS-${eventId}-${index + 1}`, eventId, title,
              dueDate: eventMilestoneDate(String(event.startDate || ''), offset),
              status: index === 0 ? 'Completed' : 'Pending',
              owner: String(event.eventManager || event.owner || username),
              notes: '', createdBy: username, createdDate: stamp,
            });
          });
        }
        const coordinator = eventAccounts(db).find(row =>
          row.name === String(event.eventManager || event.owner || '') || row.username === String(event.createdBy || ''));
        upsert(db, 'event_notifications', {
          id: 'EF-GM-' + auditId, dedupeKey: 'EF-GM-' + auditId, category: 'Approvals',
          title: 'Event budget released',
          message: `${String(event.title || eventId)} is approved by the General Manager. LPOs and cash advances may now be requested.`,
          recordRef: eventId, recordType: 'events', priority: 'Normal', read: 0, channel: 'in-app',
          createdDate: stamp, createdBy: username,
          recipient: coordinator?.username || String(event.eventManager || event.owner || event.createdBy || ''),
          recipientRole: 'Event Coordinator',
        });
      } else {
        // A returned revision leaves the released allocation in force; a first allocation stays blocked.
        if (!detail.history.some(row => row.status === 'Approved')) {
          db.run('UPDATE event_finance_allocations SET status=?, reviewedBy=?, reviewDate=? WHERE eventId=?', ['Returned', username, now, eventId]);
        }
      }
      if (deciding) {
        db.run('UPDATE event_finance_allocation_versions SET status=?, reason=?, reviewedBy=?, reviewDate=? WHERE id=?',
          [action === 'releaseAllocation' ? 'Approved' : 'Returned', action === 'releaseAllocation' ? '' : reason, username, now, deciding]);
      }
    } else if (action === 'closeEvent') {
      requireAction(detail.allocation, 'Allocate an event budget before closing the event.');
      released();
      requireAction(!detail.settlement.closed, 'This event is already financially closed.');
      /* Running the event and settling its money are two different answers, so
         the register cannot be closed while the field work is still open. */
      requireAction(String(event.operationalStatus || '') === 'Completed',
        'Mark the event operationally complete before closing it financially.');
      requireAction(!detail.settlement.blockers.length,
        'Settlement is incomplete: ' + detail.settlement.blockers.join('; ') + '.');
      db.run("UPDATE event_finance_allocations SET settlementStatus='Closed', closedBy=?, closedDate=? WHERE eventId=?",
        [username, new Date().toISOString(), eventId]);
      /* The final budget-versus-actual report is stored, not recomputed from
         the browser, using the evaluation record the module already has. */
      const totals = detail.totals;
      const evaluationId = `EVA-${eventId}`;
      const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
      upsert(db, 'event_evaluations', {
        id: evaluationId, evaluationNo: `EVR-${String(event.eventNo || eventId).slice(-10)}`,
        eventId, eventTitle: String(event.title || ''),
        plannedVsActualBudget: JSON.stringify({
          approved: totals.budget, committed: totals.committed, actual: totals.actual,
          reserved: totals.reserved, available: totals.available,
          lpo: totals.lpo || null, advance: totals.advance || null,
        }),
        objectivesAchieved: '', operationalIssues: '', incidents: '',
        lessonsLearned: '', recommendations: '',
        /* The snapshot already reports dirhams; money() would divide again. */
        finalReport: `Budget ${totals.budget.toFixed(2)} · actual ${totals.actual.toFixed(2)} · variance ${(totals.budget - totals.actual).toFixed(2)}`,
        status: 'Approved', approvedBy: username, approvedDate: stamp,
        createdBy: username, createdDate: stamp, updatedDate: stamp,
      });
    } else if (action === 'completeOperations') {
      requireAction(!detail.settlement.closed, 'This event is already financially closed.');
      requireAction(String(event.operationalStatus || '') !== 'Completed', 'The event is already marked operationally complete.');
      const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
      upsert(db, 'events', { ...event, operationalStatus: 'Completed', updatedDate: stamp });
    } else if (action === 'linkLpo') {
      requireAction(detail.allocation, 'Allocate an event budget before linking an LPO.');
      released();
      const order = snapshot.orders.find(row => row.key === body.lpoKey);
      requireAction(order && !snapshot.links.some(link => link.lpoKey === order.key), 'Select an LPO that is not already linked.');
      // An LPO serves one module, so a purchase cannot be counted against an
      // event and a project at the same time.
      requireAction(!queryAll(db, 'project_finance_lpos').some(row => row.lpoKey === order.key),
        'This LPO already belongs to a project.');
      requireAction(order.actual + order.committed <= availableIn(detail.totals.lpo), 'The LPO exceeds the available LPO allocation.');
      db.run('INSERT INTO event_finance_lpos VALUES (?, ?)', [order.key, eventId]);
    } else if (action === 'requestLpo') {
      /* The requisition is a work item for Finance, not a money movement: the
         event's LPO bucket is only consumed when the purchase is attached. */
      requireAction(detail.allocation, 'Allocate an event budget before requesting an LPO.');
      released();
      requireAction(event.status !== 'Cancelled', 'This event is cancelled.');
      const unit = Number(body.unitPrice || 0);
      const quantity = Number(body.quantity || 0);
      const derived = Math.round(unit * quantity * 100) / 100;
      /* Quantity and unit price are the detail Finance needs; the total stays
         the figure of record and the two must agree. */
      const value = clean(body.amount) ? amount(body.amount) : cents(derived);
      requireAction(value > 0, 'Enter a total, or a quantity and unit price.', 400);
      requireAction(!unit || !quantity || cents(derived) === value,
        'Quantity × unit price does not match the total.', 400);
      const vat = Number(body.vat || 0);
      requireAction(vatWithin(money(value), vat), 'The VAT cannot be more than the total.', 400);
      requireAction(value <= availableIn(detail.totals.lpo),
        'The request exceeds the available LPO allocation for this event.');
      const description = clean(body.description);
      requireAction(description && description.length <= 500, 'Describe what is being purchased.', 400);
      const stamp = new Date().toISOString();
      // The requisition reference is issued by the company document series.
      requireAction(upsert(db, 'event_purchase_requests', {
        id: randomUUID(),
        eventId, eventTitle: String(event.title || ''), description,
        category: clean(body.category).slice(0, 80), supplier: clean(body.supplier).slice(0, 120),
        quantity, unitPrice: unit, deliveryDate: clean(body.deliveryDate).slice(0, 10),
        justification: clean(body.justification).slice(0, 500),
        budgetId: clean(body.budgetId),
        /* The quotation the event team worked from travels with the request, so
           Finance prices it without asking for it again by email. */
        attachments: JSON.stringify(storedFiles(body, MAX_DOCUMENTS.request)),
        estimatedCost: money(value), vat,
        budgetAvailable: money(availableIn(detail.totals.lpo)), status: 'Submitted',
        requestedBy: String(user.name || username), requestedDate: dubaiDate(),
        approvedBy: '', approvedDate: '', poRef: '', notes: clean(body.notes).slice(0, 500),
        createdBy: username, createdDate: stamp, updatedDate: stamp,
      }), 'The purchase request could not be saved.', 500);
    } else if (action === 'attachLpo') {
      requireAction(detail.allocation, 'Allocate an event budget before linking an LPO.');
      released();
      const order = snapshot.orders.find(row => row.key === lpoKey);
      requireAction(order && !snapshot.links.some(link => link.lpoKey === order.key), 'Select an LPO that is not already linked.');
      requireAction(!queryAll(db, 'project_finance_lpos').some(row => row.lpoKey === order.key),
        'This LPO already belongs to a project.');
      requireAction(order.actual + order.committed <= availableIn(detail.totals.lpo), 'The LPO exceeds the available LPO allocation.');
      const requisition = queryAll(db, 'event_purchase_requests')
        .find(row => row.id === prId && row.eventId === eventId);
      requireAction(requisition, 'The purchase request could not be found.', 404);
      requireAction(!String(requisition.poRef || ''), 'This purchase request already has an LPO.');
      db.run('INSERT INTO event_finance_lpos VALUES (?, ?)', [order.key, eventId]);
      db.run('UPDATE event_purchase_requests SET poRef=?, status=?, approvedBy=?, approvedDate=?, updatedDate=? WHERE id=?',
        [order.number, 'PO Created', username, dubaiDate(), new Date().toISOString(), String(requisition.id)]);
    } else if (action === 'request') {
      requireAction(detail.allocation, 'Allocate an event budget before requesting an advance.');
      released();
      requireAction(event.status !== 'Cancelled', 'This event is cancelled.');
      const value = amount(body.amount);
      const category = clean(body.category).slice(0, 80);
      /* Cash is for the small things. Above the threshold the commitment has to
         go through an LPO, and several advances must not add up to a purchase
         that was cut to dodge it. */
      const threshold = readLpoThreshold(db);
      const vat = Number(body.vat || 0);
      requireAction(vatWithin(money(value), vat), 'The VAT cannot be more than the total requested.', 400);
      requireAction(!requiresLpo(money(value), threshold), thresholdMessage(threshold));
      const combined = splitPurchaseTotal({
        amount: money(value), date: dubaiDate(), requester: username, category,
      }, purchaseHistory(db, eventId), threshold, dubaiDate());
      requireAction(!combined, splitMessage(threshold, combined));
      requireAction(value <= availableIn(detail.totals.advance),
        'The advance exceeds the available cash advance allocation.');
      const purpose = clean(body.purpose);
      requireAction(purpose && purpose.length <= 500, 'Enter an advance purpose up to 500 characters.', 400);
      /* Cash handed out is due back. Without a settlement date an advance can
         never become overdue, so the deadline is taken when the request is
         made and cannot be dated in the past. */
      const settlementDue = clean(body.settlementDue).slice(0, 10);
      requireAction(!settlementDue || settlementDue >= dubaiDate(),
        'The settlement date cannot be in the past.', 400);
      requireAction(upsert(db, 'event_finance_advances', {
        id: operationId, eventId, requester: username, purpose, category,
        amount: value, vat, status: 'Requested', date: dubaiDate(), settlementDue,
      }), 'The advance could not be saved.', 500);
    } else if (isLpoBill) {
      /* Workflow D's other half: the supplier invoice for a purchase. It is
         filed by the officer who ran the event or by Finance, and verified by
         somebody else. The ledger entry for an LPO is made by Accounts Payable
         when the supplier bill is posted, so verifying here records the paper,
         not a second journal. */
      const order = detail.lpos.find(row => row.key === lpoKey);
      requireAction(order, 'Select an LPO that is linked to this event.', 400);
      released();
      if (action === 'submitBill') {
        const value = amount(body.amount);
        const description = clean(body.description);
        requireAction(description && description.length <= 500, 'Enter a bill description up to 500 characters.', 400);
        const paper = invoiceFields(body, value, order.supplier);
        /* One supplier invoice may be claimed once by the event, whichever
           bucket it lands in - that is how a bill becomes two expenses. */
        requireAction(!invoiceClaimed(detail, paper.invoiceNo),
          `Invoice ${paper.invoiceNo} is already recorded against this event.`);
        const recorded = Math.max(int(order.actual),
          order.bills.filter(bill => bill.status === 'Approved').reduce((sum, bill) => sum + bill.amount, 0));
        const pending = order.bills.filter(bill => bill.status === 'Submitted').reduce((sum, bill) => sum + bill.amount, 0);
        requireAction(value <= cents(order.amount) - recorded - pending,
          `The invoice exceeds the remaining ${order.number} amount.`);
        const [primary, ...rest] = storedFiles(body, MAX_DOCUMENTS.bill);
        const file = primary;
        requireAction(upsert(db, 'event_finance_bills', {
          id: operationId, advanceId: '', lpoKey: order.key, description, amount: value,
          attachments: JSON.stringify([file, ...rest]),
          status: 'Submitted', fileName: file.name, mime: file.mime, fileData: file.data,
          ...paper, uploadedBy: username, uploadedAt: dubaiDate(), verifiedBy: '', verifiedAt: '',
        }), 'The invoice could not be saved.', 500);
      } else {
        const bill = order.bills.find(row => row.id === body.billId);
        requireAction(bill?.status === 'Submitted', 'The invoice is no longer awaiting verification.');
        requireAction(action !== 'rejectBill' || reason, 'Enter the reason for rejecting this invoice.', 400);
        requireAction(String(bill.uploadedBy || '') !== username,
          'Another Finance officer must verify this invoice.', 403);
        db.run('UPDATE event_finance_bills SET status=?, reason=?, verifiedBy=?, verifiedAt=? WHERE id=?',
          [action === 'verifyBill' ? 'Approved' : 'Rejected', action === 'verifyBill' ? '' : reason,
            action === 'verifyBill' ? username : '', action === 'verifyBill' ? dubaiDate() : '', bill.id]);
      }
    } else {
      requireAction(advance, 'Cash advance could not be found.', 404);
      if (action === 'submitBill') {
        /* The receipts are filed by whoever holds them: Finance, or the officer
           who ran the event. Verification is always somebody else. */
        requireAction(advance.status === 'Issued' || advance.status === 'Settled',
          'Bills can be submitted once the advance is issued, until the event is closed.');
        const value = amount(body.amount);
        const pending = advance.receipts.filter(bill => bill.status === 'Submitted').reduce((sum, bill) => sum + bill.amount, 0);
        /* A late invoice is allowed while the advance still has something
           unaccounted for, instead of only until the cash is settled. */
        const unaccounted = Math.max(0, int(advance.amount) - int(advance.returned) - advance.receipts
          .filter(bill => bill.status === 'Approved').reduce((sum, bill) => sum + bill.amount, 0));
        requireAction(value <= unaccounted - pending, 'Bills exceed the outstanding advance.');
        const description = clean(body.description);
        requireAction(description && description.length <= 500, 'Enter a bill description up to 500 characters.', 400);
        const paper = invoiceFields(body, value, '');
        /* The same supplier invoice may not be posted twice against the event,
           whichever bucket it is filed under. */
        requireAction(!invoiceClaimed(detail, paper.invoiceNo),
          `Invoice ${paper.invoiceNo} is already recorded against this event.`);
        const [primary, ...rest] = storedFiles(body, MAX_DOCUMENTS.bill);
        const file = primary;
        requireAction(upsert(db, 'event_finance_bills', {
          id: operationId, advanceId: advance.id, description, amount: value,
          attachments: JSON.stringify([file, ...rest]),
          status: 'Submitted', fileName: file.name, mime: file.mime, fileData: file.data,
          ...paper, lpoKey: '', uploadedBy: username, uploadedAt: dubaiDate(),
          verifiedBy: '', verifiedAt: '',
        }), 'The bill could not be saved.', 500);
      } else {
        requireAction(advance.requester !== username, 'Another Finance user must process your advance.', 403);
        if (action === 'verify') {
          requireAction(advance.status === 'Requested' && event.status !== 'Cancelled',
            'Only a pending advance can be verified by Finance.');
          db.run("UPDATE event_finance_advances SET status='Verified' WHERE id=?", [advance.id]);
        } else if (action === 'approve' || action === 'rejectAdvance') {
          requireAction(action === 'rejectAdvance'
            ? ['Requested', 'Verified', 'Approved'].includes(String(advance.status))
            : advance.status === 'Verified', 'Only an advance verified by Finance can be approved.');
          requireAction(action !== 'rejectAdvance' || reason, 'Enter the reason for rejecting this advance.', 400);
          if (action === 'approve') {
            released();
            // The request already reserved these funds, so approval is checked
            // against the headroom that excludes this advance itself.
            const headroom = availableIn(detail.totals.advance) + advance.reservation;
            requireAction(event.status !== 'Cancelled' && headroom >= 0,
              'The event has insufficient available funds.');
          }
          const decided = new Date().toISOString();
          db.run(action === 'approve'
            ? "UPDATE event_finance_advances SET status='Approved', reason='', decisionBy=?, decisionDate=? WHERE id=?"
            : "UPDATE event_finance_advances SET status='Rejected', reason=?, decisionBy=?, decisionDate=? WHERE id=?",
          action === 'approve' ? [username, decided, advance.id] : [reason, username, decided, advance.id]);
        } else if (action === 'issue') {
          requireAction(advance.status === 'Approved' && event.status !== 'Cancelled', 'An approved advance for an active event is required.');
          released();
          requireAction(detail.totals.available >= 0, 'The event no longer has enough budget to issue this advance.');
          const cash = ledger(body.cashAccount, 'Cash');
          const asset = ledger(body.advanceAccount, 'Advance');
          post('issue:' + advance.id, asset, cash, advance.amount,
            advance.facRef || eventLabel('Advance issue'));
          db.run("UPDATE event_finance_advances SET status='Issued',cashAccount=?,advanceAccount=? WHERE id=?", [cash, asset, advance.id]);
          /* The money is in the till: the officer who asked for it is told it
             is ready, and when it has to come back. */
          const collectionId = 'EF-COL-' + advance.id;
          const recipient = eventAccounts(db).find(row => row.username === advance.requester || row.name === advance.requester);
          upsert(db, 'event_notifications', {
            id: collectionId, dedupeKey: collectionId, category: 'Finance', title: 'Cash ready for collection',
            message: `${eventLabel('Advance')} · ${money(advance.amount).toFixed(2)} AED has been disbursed.`
              + (advance.settlementDue ? ` Settle it by ${advance.settlementDue}.` : ''),
            recordRef: eventId, recordType: 'events', priority: 'Normal', read: 0, channel: 'in-app',
            createdDate: new Date().toISOString(), createdBy: username,
            recipient: recipient?.username || advance.requester, recipientRole: 'Event Coordinator',
          });
        } else {
          requireAction(advance.status === 'Issued', 'This advance is not open for settlement.');
          if (action === 'verifyBill' || action === 'rejectBill') {
            const bill = advance.receipts.find(row => row.id === body.billId);
            requireAction(bill?.status === 'Submitted', 'The bill is no longer awaiting verification.');
            requireAction(action !== 'rejectBill' || reason, 'Enter the reason for rejecting this bill.', 400);
            if (action === 'verifyBill') {
              /* Verifying is not the same act as filing: the person who
                 uploaded the invoice never approves their own. */
              requireAction(String(bill.uploadedBy || '') !== username,
                'Another Finance officer must verify this invoice.', 403);
              requireAction(bill.amount <= advance.outstanding, 'The bill exceeds the outstanding advance.');
              post('bill:' + bill.id, ledger(body.expenseAccount, 'Expense'), advance.advanceAccount, bill.amount,
                bill.facRef || eventLabel('Bill approved'));
            }
            db.run('UPDATE event_finance_bills SET status=?, reason=?, verifiedBy=?, verifiedAt=? WHERE id=?',
            [action === 'verifyBill' ? 'Approved' : 'Rejected', action === 'verifyBill' ? '' : reason,
              action === 'verifyBill' ? username : '', action === 'verifyBill' ? dubaiDate() : '', bill.id]);
          } else {
            requireAction(!advance.receipts.some(bill => bill.status === 'Submitted'), 'Review all submitted bills first.');
            if (action === 'returnCash') {
              const value = amount(body.amount);
              requireAction(value <= advance.outstanding, 'Cash returned exceeds the outstanding advance.');
              post('return:' + operationId, advance.cashAccount, advance.advanceAccount, value,
                advance.facRef || eventLabel('Cash return'));
              db.run('UPDATE event_finance_advances SET returned=returned+? WHERE id=?', [value, advance.id]);
            } else {
              requireAction(advance.outstanding === 0, 'Record the remaining cash return before settling.');
              db.run("UPDATE event_finance_advances SET status='Settled' WHERE id=?", [advance.id]);
            }
          }
        }
      }
    }
    const now = new Date().toISOString();
    requireAction(upsert(db, 'event_audit_log', { id: auditId, action, entity: 'event_finance',
      entityId: eventId, user: username, date: now, details: JSON.stringify({
        advanceId: advance?.id || (action === 'request' ? operationId : undefined),
        billId: body.billId || (action === 'submitBill' ? operationId : undefined),
        budgetId: body.budgetId, lpoKey: body.lpoKey, prId: prId || undefined, amount: body.amount, reason: reason || undefined,
      }) }), 'The audit record could not be saved.', 500);
    // The alert names the account that must act next, so a request never waits
    // on a role nobody owns; the level is always recorded even if unresolved.
    const runner = () => nextApprover(db, 'Finance Operations', [username]);
    const requester = String(advance?.requester || event.createdBy || '');
    /* The screen filters "Addressed to me" by username, while event records
       carry the person's name - resolve it or the alert is addressed to nobody. */
    const requesterAccount = eventAccounts(db).find(row => row.username === requester || row.name === requester);
    const requesterUsername = requesterAccount?.username || requester;
    const target: { recipient: string; role: ApprovalStage | 'Event Coordinator' } = (() => {
      switch (action) {
        case 'allocate': return { recipient: nextApprover(db, 'Main Manager', [username]), role: 'Main Manager' };
        case 'returnAllocation': return {
          recipient: String(detail.revision?.createdBy || '') || nextApprover(db, 'Finance Manager', [username]),
          role: 'Finance Manager',
        };
        /* Releasing hands the money to Finance to execute; the event officer
           is told separately below. */
        case 'releaseAllocation': case 'linkLpo': case 'attachLpo': case 'verifyBill':
          return { recipient: runner(), role: 'Finance Operations' };
        case 'request': case 'requestLpo': case 'submitBill': case 'returnCash': case 'settle':
          return { recipient: nextApprover(db, 'Finance Manager', [username]), role: 'Finance Manager' };
        case 'verify': return { recipient: nextApprover(db, 'Main Manager', [username]), role: 'Main Manager' };
        case 'approve': return { recipient: runner(), role: 'Finance Operations' };
        default: return { recipient: requesterUsername, role: 'Event Coordinator' };
      }
    })();
    const rejected = ['rejectAdvance', 'rejectBill', 'returnAllocation'].includes(action);
    const alertMessage = [String(event.title), actions[action], reason && 'Reason: ' + reason]
      .filter(Boolean).join(' · ');
    requireAction(upsert(db, 'event_notifications', { id: 'EF-' + auditId, dedupeKey: auditId, category: 'Finance',
      title: actions[action], message: alertMessage,
      recordRef: eventId, recordType: 'events', priority: rejected ? 'High' : 'Normal', read: 0, channel: 'in-app',
      createdDate: now, createdBy: username, recipient: target.recipient, recipientRole: target.role }),
    'The notification could not be saved.', 500);
    db.run('COMMIT');
    /* A copy by post to the account that must act, when this server can send
       it. The in-app alert above is the record; the mail is a courtesy. */
    void emailAlert(db, target.recipient, actions[action], alertMessage);
  } catch (error) {
    db.run('ROLLBACK');
    if (error instanceof ActionError) return fail(error.message, error.status);
    console.error('Event finance update failed', error);
    return fail('The event finance update could not be saved.', 500);
  }
  saveDb();
  bumpDataStamp('event_audit_log', 'event_notifications', 'journal_entries', 'finance_budgets');
  return NextResponse.json({ ok: true });
}

