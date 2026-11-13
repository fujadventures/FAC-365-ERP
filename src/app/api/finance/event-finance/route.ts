import { NextRequest, NextResponse } from 'next/server';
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

function eventHeader(event: Record<string, unknown>) {
  return { id: event.id, title: event.title, coordinator: event.eventManager || event.owner,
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
    if (!finance) return fail('Finance access is required.', 403);
    const snapshot = eventFinanceSnapshot(db);
    if (params.get('budgetHolds') === '1') return NextResponse.json({
      holds: Object.fromEntries(snapshot.budgets.map(budget => [budget.id, money(snapshot.held(budget.id))])),
    });
    return NextResponse.json({ events: queryAll(db, 'events').filter(event => !Number(event.softDeleted))
      .map(event => ({ ...eventHeader(event), totals: snapshot.detail(String(event.id)).totals })) });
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
  const billId = params.get('bill');
  if (billId) {
    if (!finance) return fail('Finance access is required to download receipts.', 403);
    if (!advances.some(advance => advance.receipts.some(bill => bill.id === billId))) return fail('Receipt could not be found.', 404);
    const file = queryById(db, 'event_finance_bills', billId);
    if (!file || !signatures.has(String(file.mime))) return fail('Receipt could not be found.', 404);
    return new NextResponse(new Uint8Array(Buffer.from(String(file.fileData), 'base64')), {
      headers: { 'Content-Type': String(file.mime), 'Content-Disposition': 'attachment', 'Cache-Control': 'private, no-store' },
    });
  }

  return NextResponse.json({
    ...eventHeader(event), finance, coordinatorAccess: coordinator, approved: isApproved(db, String(event.id), event.approvalStatus),
    /* Where the event stands in its approval chain, and whether the field work
       is finished - the two answers a financial closure needs separately. */
    approvalStage: String(event.approvalStage || ''), operationalStatus: String(event.operationalStatus || ''),
    financeManager: isFinanceManager(actor), mainManager: isMainManager(actor), budgetOfficer: isBudgetOfficer(actor),
    allocation: detail.allocation, revision: detail.revision, history: detail.history,
    settlement: detail.settlement, totals: detail.totals, lpos: detail.lpos,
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
  const allowed = coordinatorAction ? coordinatesEvent(actor, event)
    : action === 'submitBill' ? (isFinanceStaff(user) || coordinatesEvent(actor, event))
    : action === 'allocate' ? isBudgetOfficer(actor)
    : action === 'verify' ? isFinanceManager(actor)
    : action === 'approve' || action === 'releaseAllocation' || action === 'returnAllocation' ? isMainManager(actor)
    : action === 'rejectAdvance' ? isFinanceManager(actor) || isMainManager(actor)
    : action === 'closeEvent' ? isFinanceManager(actor)
    : isFinanceStaff(user);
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
      requireAction(String(event.approvalStage || '') === 'Finance Review'
        || isApproved(db, eventId, event.approvalStatus),
      'The Marketing Manager must approve the event before Finance prepares its budget.');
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
      const remarks = clean(body.remarks).slice(0, 500);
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
      } else save('Pending', proposal, revisionNo);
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
    } else if (action === 'request') {
      requireAction(detail.allocation, 'Allocate an event budget before requesting an advance.');
      released();
      requireAction(event.status !== 'Cancelled', 'This event is cancelled.');
      const value = amount(body.amount);
      requireAction(value <= availableIn(detail.totals.advance), 'The advance exceeds the available cash advance allocation.');
      const purpose = clean(body.purpose);
      requireAction(purpose && purpose.length <= 500, 'Enter an advance purpose up to 500 characters.', 400);
      requireAction(upsert(db, 'event_finance_advances', {
        id: operationId, eventId, requester: username, purpose, amount: value, status: 'Requested', date: dubaiDate(),
      }), 'The advance could not be saved.', 500);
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
        const invoiceNo = clean(body.invoiceNo).toUpperCase();
        requireAction(invoiceNo && invoiceNo.length <= 60, 'Enter the supplier invoice number.', 400);
        /* The same supplier invoice may not be posted twice against the event,
           which is how one bill becomes two expenses. */
        const alreadyClaimed = snapshot.detail(eventId).eventAdvances.some(row =>
          (row.receipts || []).some(bill => String(bill.invoiceNo || '').toUpperCase() === invoiceNo));
        requireAction(!alreadyClaimed, `Invoice ${invoiceNo} is already recorded against this event.`);
        const file = verifyFile(body);
        requireAction(upsert(db, 'event_finance_bills', {
          id: operationId, advanceId: advance.id, description, amount: value,
          status: 'Submitted', fileName: file.name, mime: file.mime, fileData: file.data,
          invoiceNo, lpoKey: clean(body.lpoKey), uploadedBy: username, uploadedAt: dubaiDate(),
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
        budgetId: body.budgetId, lpoKey: body.lpoKey, amount: body.amount, reason: reason || undefined,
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
        case 'releaseAllocation': case 'linkLpo': case 'verifyBill':
          return { recipient: runner(), role: 'Finance Operations' };
        case 'request': case 'submitBill': case 'returnCash': case 'settle':
          return { recipient: nextApprover(db, 'Finance Manager', [username]), role: 'Finance Manager' };
        case 'verify': return { recipient: nextApprover(db, 'Main Manager', [username]), role: 'Main Manager' };
        case 'approve': return { recipient: runner(), role: 'Finance Operations' };
        default: return { recipient: requesterUsername, role: 'Event Coordinator' };
      }
    })();
    const rejected = ['rejectAdvance', 'rejectBill', 'returnAllocation'].includes(action);
    requireAction(upsert(db, 'event_notifications', { id: 'EF-' + auditId, dedupeKey: auditId, category: 'Finance',
      title: actions[action], message: [String(event.title), actions[action], reason && 'Reason: ' + reason]
        .filter(Boolean).join(' · '),
      recordRef: eventId, recordType: 'events', priority: rejected ? 'High' : 'Normal', read: 0, channel: 'in-app',
      createdDate: now, createdBy: username, recipient: target.recipient, recipientRole: target.role }),
    'The notification could not be saved.', 500);
    db.run('COMMIT');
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

