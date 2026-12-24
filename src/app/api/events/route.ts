import { NextRequest, NextResponse } from 'next/server';
import { findProfile, pickApprover } from '@/lib/approval-engine';
import { currentOnBehalfOf } from '@/lib/change-log';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import type { AuthResult } from '@/lib/auth';
import { getDb, queryAll, queryById, saveDb, tableColumns, upsert } from '@/lib/db';
import { coordinatesEvent, eventFinanceSnapshot, eventAccounts, nextApprover } from '@/lib/event-finance';
import { isMarketingManager, isSystemAdministrator } from '@/lib/access-policy';
import { emailAlert } from '@/lib/event-alerts';
import { bumpDataStamp } from '@/app/api/sync/store';
import { EVENT_MILESTONE_TEMPLATE, eventMilestoneDate } from '@/lib/event-workflow';
import { randomUUID } from 'node:crypto';

/**
 * Event Management service routes.
 *
 *  GET  ?action=summary  → server-computed KPI aggregates (never full dumps).
 *  POST ?action=approve  → approval decision with server-side segregation of
 *                          duties, immutable approval row, audit trail and
 *                          notification. Records cannot be approved by their
 *                          creator/owner; roles are checked on the server.
 */

export const dynamic = 'force-dynamic';

type SqlDb = Awaited<ReturnType<typeof getDb>>;

/** Tables that participate in the event approval workflow. */
const APPROVAL_TABLES = [
  'events', 'event_budgets', 'event_purchase_requests', 'venue_bookings',
  'event_contracts', 'event_quotations', 'event_evaluations',
  'event_resource_allocations', 'event_requests', 'event_expenses',
];

const APPROVER_ROLES = ['Super Admin', 'Manager', 'Event Manager', 'Events Manager', 'Department Head'];

function isApprover(auth: AuthResult): boolean {
  const u = auth.user;
  const role = String(u?.role || '');
  const dept = String(u?.dept || '').toLowerCase();
  if (APPROVER_ROLES.includes(role)) return true;
  return (dept === 'events' || dept === 'event management' || dept === 'event')
    && /head|director|manager/i.test(role);
}

function num(db: SqlDb, sql: string): number {
  try {
    const r = db.exec(sql);
    return r.length ? Number(r[0].values[0][0] || 0) : 0;
  } catch { return 0; }
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const { searchParams } = new URL(req.url);
  const action = searchParams.get('action') || 'summary';
  if (action !== 'summary') {
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  }

  const db = await getDb();
  const today = new Date().toISOString().slice(0, 10);
  const in7 = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const in30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

  const closed = `status IN ('Completed','Closed','Cancelled')`;
  const s: Record<string, number | string | null> = {};

  /* Events */
  s.totalEvents = num(db, `SELECT COUNT(*) FROM events WHERE COALESCE(softDeleted,0)=0`);
  s.upcomingEvents = num(db, `SELECT COUNT(*) FROM events WHERE COALESCE(softDeleted,0)=0 AND startDate >= '${today}' AND NOT (${closed})`);
  s.eventsThisWeek = num(db, `SELECT COUNT(*) FROM events WHERE COALESCE(softDeleted,0)=0 AND startDate >= '${today}' AND startDate <= '${in7}'`);
  s.inProgress = num(db, `SELECT COUNT(*) FROM events WHERE status = 'In Progress'`);
  s.pendingApprovals = num(db, `SELECT COUNT(*) FROM events WHERE approvalStatus = 'Pending Review' AND COALESCE(softDeleted,0)=0`);
  s.completedEvents = num(db, `SELECT COUNT(*) FROM events WHERE status IN ('Completed','Closed','Post-Event Review')`);
  s.cancelledEvents = num(db, `SELECT COUNT(*) FROM events WHERE status = 'Cancelled'`);
  s.draftEvents = num(db, `SELECT COUNT(*) FROM events WHERE status IN ('Draft','Proposal in Preparation') AND COALESCE(softDeleted,0)=0`);

  /* Requests */
  s.pendingRequests = num(db, `SELECT COUNT(*) FROM event_requests WHERE status IN ('Submitted','Under Review')`);
  s.approvedRequests = num(db, `SELECT COUNT(*) FROM event_requests WHERE status = 'Approved'`);

  /* Tasks & run sheets */
  s.openTasks = num(db, `SELECT COUNT(*) FROM event_tasks WHERE status NOT IN ('Completed','Cancelled')`);
  s.overdueTasks = num(db, `SELECT COUNT(*) FROM event_tasks WHERE dueDate IS NOT NULL AND dueDate != '' AND dueDate < '${today}' AND status NOT IN ('Completed','Cancelled')`);
  s.runSheetActivities = num(db, `SELECT COUNT(*) FROM event_run_sheets`);

  /* Budget & expenses.
   *
   * These figures used to be summed from event_budgets and event_expenses,
   * registers the Events screens wrote to while the money actually lived in
   * Finance. That gave the dashboard one number and the event record another.
   * The Event Finance snapshot is the single money model, so the dashboard now
   * reads it too; the two registers stay readable as history and no longer
   * accept writes. */
  const finance = eventFinanceSnapshot(db);
  const liveEventIds = queryAll(db, 'events').filter(event => !Number(event.softDeleted)).map(event => String(event.id));
  const eventTotals = liveEventIds.map(id => finance.detail(id).totals);
  const totalOf = (pick: (totals: (typeof eventTotals)[number]) => number) =>
    eventTotals.reduce((sum, totals) => sum + pick(totals), 0);
  s.plannedBudget = totalOf(totals => totals.budget);
  s.committedBudget = totalOf(totals => totals.committed);
  s.actualSpend = totalOf(totals => totals.actual);
  s.paidSpend = totalOf(totals => totals.actual);
  s.pendingExpenseAmount = totalOf(totals => totals.reserved);
  s.pendingExpenses = num(db, `SELECT COUNT(*) FROM event_finance_advances WHERE status IN ('Requested','Verified','Approved','Issued')`);
  s.pendingBudgets = num(db, `SELECT COUNT(*) FROM event_finance_allocations WHERE status = 'Pending'`);
  s.pendingPrs = num(db, `SELECT COUNT(*) FROM event_purchase_requests WHERE status IN ('Submitted','Approved')`);
  s.pendingPoValue = num(db, `SELECT COALESCE(SUM(estimatedCost),0) FROM event_purchase_requests WHERE status = 'Approved'`);

  /* Attendees */
  s.registrations = num(db, `SELECT COUNT(*) FROM event_attendees WHERE registrationStatus != 'Cancelled'`);
  s.confirmedAttendees = num(db, `SELECT COUNT(*) FROM event_attendees WHERE registrationStatus = 'Confirmed'`);
  s.checkedIn = num(db, `SELECT COUNT(*) FROM event_checkins WHERE COALESCE(duplicate,0)=0`);
  s.vipAttendees = num(db, `SELECT COUNT(*) FROM event_attendees WHERE category = 'VIP' AND registrationStatus != 'Cancelled'`);
  s.attendanceRate = 0;
  const confirmed = Number(s.confirmedAttendees || 0);
  const checked = Number(s.checkedIn || 0);
  s.attendanceRate = confirmed > 0 ? Math.round((checked / confirmed) * 1000) / 10 : 0;

  /* Venues */
  s.activeVenues = num(db, `SELECT COUNT(*) FROM venues WHERE status = 'Active'`);
  s.pendingBookings = num(db, `SELECT COUNT(*) FROM venue_bookings WHERE status = 'Requested'`);
  s.confirmedBookings = num(db, `SELECT COUNT(*) FROM venue_bookings WHERE status IN ('Approved','Confirmed')`);

  /* Vendors & contracts */
  s.activeVendors = num(db, `SELECT COUNT(*) FROM event_vendors WHERE status = 'Active'`);
  s.blacklistedVendors = num(db, `SELECT COUNT(*) FROM event_vendors WHERE status = 'Blacklisted'`);
  s.expiringContracts = num(db, `SELECT COUNT(*) FROM event_contracts WHERE endDate IS NOT NULL AND endDate != '' AND endDate >= '${today}' AND endDate <= '${in30}' AND status = 'Active'`);
  s.contractValue = num(db, `SELECT COALESCE(SUM(value),0) FROM event_contracts WHERE status IN ('Active','Renewed')`);

  /* Sponsorships */
  s.sponsors = num(db, `SELECT COUNT(*) FROM event_sponsors`);
  s.sponsorshipPledged = num(db, `SELECT COALESCE(SUM(proposedContribution),0) FROM event_sponsors`);
  s.sponsorshipReceived = num(db, `SELECT COALESCE(SUM(cashContribution),0) FROM event_sponsors`);
  s.sponsorshipOutstanding = num(db, `SELECT COALESCE(SUM(outstandingContributions),0) FROM event_sponsors`);

  /* Risk / safety / permits */
  s.openRisks = num(db, `SELECT COUNT(*) FROM event_risks WHERE status = 'Open'`);
  s.criticalRisks = num(db, `SELECT COUNT(*) FROM event_risks WHERE status = 'Open' AND severity = 'Critical'`);
  s.openIncidents = num(db, `SELECT COUNT(*) FROM event_incidents WHERE status != 'Closed'`);
  s.criticalIncidents = num(db, `SELECT COUNT(*) FROM event_incidents WHERE status != 'Closed' AND severity = 'Critical'`);
  s.expiringPermits = num(db, `SELECT COUNT(*) FROM event_permits WHERE expiryDate IS NOT NULL AND expiryDate != '' AND expiryDate >= '${today}' AND expiryDate <= '${in30}' AND approvalStatus = 'Approved'`);
  s.expiredPermits = num(db, `SELECT COUNT(*) FROM event_permits WHERE expiryDate IS NOT NULL AND expiryDate != '' AND expiryDate < '${today}' AND approvalStatus != 'Expired'`);
  s.missingPermits = num(db, `SELECT COUNT(*) FROM event_permits WHERE approvalStatus IN ('Not Applied','Applied','Rejected')`);

  /* Feedback */
  s.feedbackResponses = num(db, `SELECT COUNT(*) FROM event_feedback`);
  s.avgRating = 0;
  try {
    const r = db.exec(`SELECT AVG(rating) FROM event_feedback WHERE rating > 0`);
    const v = r.length ? Number(r[0].values[0][0]) : 0;
    s.avgRating = Number.isFinite(v) ? Math.round(v * 10) / 10 : 0;
  } catch { /* no data */ }
  s.pendingEvaluations = num(db, `SELECT COUNT(*) FROM event_evaluations WHERE status != 'Approved'`);

  /* Approvals & notifications */
  s.pendingApprovalRows = num(db, `SELECT COUNT(*) FROM event_approvals WHERE decision = 'Pending'`);
  s.unreadNotifications = num(db, `SELECT COUNT(*) FROM event_notifications WHERE read = 0`);
  s.documents = num(db, `SELECT COUNT(*) FROM event_documents`);
  s.generatedAt = new Date().toISOString();
  return NextResponse.json(s);
}

async function convertRequest(req: NextRequest, auth: AuthResult) {
  if (!isApprover(auth)) return NextResponse.json({ error: 'Event administrator access is required.' }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (typeof body?.id !== 'string' || typeof body?.event?.id !== 'string' || !body.event.id) {
    return NextResponse.json({ error: 'Invalid event conversion.' }, { status: 400 });
  }
  const db = await getDb();
  const request = queryById(db, 'event_requests', body.id);
  if (request?.status === 'Converted' && request.convertedEventId === body.event.id) return NextResponse.json({ ok: true });
  if (!request || request.status !== 'Approved' || request.decision !== 'Approved' || request.convertedEventId ||
      queryById(db, 'events', body.event.id)) {
    return NextResponse.json({ error: 'Only an approved, unconverted request can become an event.' }, { status: 409 });
  }
  const now = new Date().toISOString();
  db.run('BEGIN');
  try {
    const record = { ...body.event, title: request.title, owner: request.requestedBy, dept: request.dept,
      status: 'Draft', approvalStatus: 'Not Submitted', eventManager: auth.user.name,
      createdBy: auth.user.name, createdDate: now, updatedDate: now, softDeleted: 0 };
    if (!upsert(db, 'events', record) || !upsert(db, 'event_requests', {
      id: body.id, status: 'Converted', convertedEventId: record.id, updatedDate: now,
    })) throw new Error('Conversion write failed');
    db.run('COMMIT');
  } catch (error) {
    db.run('ROLLBACK');
    console.error('Event conversion failed', error);
    return NextResponse.json({ error: 'Could not convert this event request.' }, { status: 500 });
  }
  saveDb();
  bumpDataStamp('events', 'event_requests');
  return NextResponse.json({ ok: true });
}

interface ApproveBody {
  table?: string;
  id?: string;
  decision?: string;
  comments?: string;
  previousStatus?: string;
  newStatus?: string;
  patch?: Record<string, unknown>;
  eventId?: string;
  eventTitle?: string;
}

/**
 * Submit an event for approval. The stage, not the browser, decides who must
 * act next, and the alert is addressed to a real Marketing Manager account.
 */
async function submitEvent(req: NextRequest, auth: AuthResult) {
  let body: { id?: string; comments?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request body' }, { status: 400 }); }
  const id = String(body.id || '');
  if (!id) return NextResponse.json({ error: 'Event id is required' }, { status: 400 });

  const db = await getDb();
  const event = queryById(db, 'events', id);
  if (!event) return NextResponse.json({ error: 'Event not found' }, { status: 404 });
  const actor = { ...auth.user, username: auth.username };
  /* The person who raised the event submits it; so does the coordinator and an
     administrator working on their behalf. */
  if (!(coordinatesEvent(actor, event) || isSystemAdministrator(auth.user)
    || String(event.createdBy || '') === String(auth.user.name || '') || String(event.createdBy || '') === auth.username)) {
    return NextResponse.json({ error: 'Only the event manager or coordinator submits an event for approval' }, { status: 403 });
  }
  if (Number(event.softDeleted || 0)) return NextResponse.json({ error: 'This event has been removed' }, { status: 409 });
  if (String(event.approvalStatus || '') === 'Pending Review') {
    return NextResponse.json({ error: 'This event is already awaiting approval' }, { status: 409 });
  }
  if (!['Draft', 'Proposal in Preparation'].includes(String(event.status || ''))) {
    return NextResponse.json({ error: 'Only a draft or returned event can be submitted' }, { status: 409 });
  }

  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const nonce = randomUUID();
  const marketing = nextApprover(db, 'Marketing Manager', [auth.username]);
  db.run('BEGIN');
  try {
    if (!upsert(db, 'events', {
      id, status: 'Submitted for Approval', approvalStatus: 'Pending Review', approvalStage: 'Marketing Review', updatedDate: now,
    })) throw new Error('event write failed');
    upsert(db, 'event_audit_log', {
      id: `EAUD-${nonce}`, action: 'events submitted', entity: 'events', entityId: id,
      user: auth.user.name || auth.username, date: now,
      details: `Submitted for Marketing review; approver: ${marketing || 'Marketing Manager'}`,
    });
    upsert(db, 'event_notifications', {
      id: `EN-${nonce}`, dedupeKey: `submit|events|${id}|${now}`, category: 'Approvals',
      title: `Event awaiting approval: ${String(event.title || id)}`,
      message: `${String(event.title || id)} was submitted for approval. ${String(body.comments || '').slice(0, 200)}`,
      recordRef: id, recordType: 'events', priority: 'High', read: 0, channel: 'in-app',
      createdDate: now, createdBy: auth.username, recipient: marketing, recipientRole: 'Marketing Manager',
    });
    db.run('COMMIT');
  } catch (error) {
    db.run('ROLLBACK');
    console.error('Event submission failed', error);
    return NextResponse.json({ error: 'Could not submit this event.' }, { status: 500 });
  }
  saveDb();
  bumpDataStamp('events', 'event_audit_log', 'event_notifications');
  void emailAlert(db, marketing, `Event awaiting approval: ${String(event.title || id)}`,
    `${String(event.title || id)} was submitted for approval and awaits the Marketing Manager.`);
  return NextResponse.json({ ok: true, id, approvalStage: 'Marketing Review', recipient: marketing });
}

/**
 * Taking a submission back. Only the person who sent it, and only while
 * Marketing has not yet decided - once a decision exists it is history and the
 * event goes back through revision, not withdrawal. Marketing is told the queue
 * entry is dead, so nobody sits waiting on it.
 */
async function withdrawEvent(req: NextRequest, auth: AuthResult) {
  let body: { id?: string; comments?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request body' }, { status: 400 }); }
  const id = String(body.id || '');
  if (!id) return NextResponse.json({ error: 'Event id is required' }, { status: 400 });

  const db = await getDb();
  const event = queryById(db, 'events', id);
  if (!event) return NextResponse.json({ error: 'Event not found' }, { status: 404 });
  const actor = { ...auth.user, username: auth.username };
  const raisedBy = String(event.createdBy || '');
  if (!(coordinatesEvent(actor, event) || raisedBy === auth.user.name || raisedBy === auth.username
    || isSystemAdministrator(auth.user))) {
    return NextResponse.json({ error: 'Only the person who submitted the event can withdraw it' }, { status: 403 });
  }
  if (String(event.approvalStatus || '') !== 'Pending Review' || String(event.approvalStage || '') !== 'Marketing Review') {
    return NextResponse.json({ error: 'This event is no longer awaiting a submission to withdraw.' }, { status: 409 });
  }

  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const nonce = randomUUID();
  const marketing = nextApprover(db, 'Marketing Manager', [auth.username]);
  db.run('BEGIN');
  try {
    if (!upsert(db, 'events', {
      ...event, status: 'Draft', approvalStatus: 'Not Submitted', approvalStage: '', updatedDate: now,
    })) throw new Error('event write failed');
    upsert(db, 'event_audit_log', {
      id: `EAUD-${nonce}`, action: 'events withdrawn', entity: 'events', entityId: id,
      user: auth.user.name || auth.username, date: now,
      details: `Submission withdrawn before the Marketing decision. ${String(body.comments || '').slice(0, 200)}`.trim(),
    });
    if (marketing) upsert(db, 'event_notifications', {
      id: `EN-${nonce}`, dedupeKey: `withdraw|events|${id}|${now}`, category: 'Approvals',
      title: `Event submission withdrawn: ${String(event.title || id)}`,
      message: `${String(event.title || id)} was taken back to Draft. Nothing is awaiting your decision.`,
      recordRef: id, recordType: 'events', priority: 'Normal', read: 0, channel: 'in-app',
      createdDate: now, createdBy: auth.username, recipient: marketing, recipientRole: 'Marketing Manager',
    });
    db.run('COMMIT');
  } catch (error) {
    db.run('ROLLBACK');
    console.error('Event withdrawal failed', error);
    return NextResponse.json({ error: 'Could not withdraw this event.' }, { status: 500 });
  }
  saveDb();
  bumpDataStamp('events', 'event_audit_log', 'event_notifications');
  return NextResponse.json({ ok: true, id });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const { user, username } = auth as AuthResult;

  const { searchParams } = new URL(req.url);
  const action = searchParams.get('action');
  if (action === 'convert-request') return convertRequest(req, auth);
  if (action === 'submit') return submitEvent(req, auth as AuthResult);
  if (action === 'withdraw') return withdrawEvent(req, auth as AuthResult);
  if (action !== 'approve') {
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  }

  let body: ApproveBody;
  try { body = await req.json() as ApproveBody; } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const table = String(body.table || '');
  const id = String(body.id || '');
  const decision = String(body.decision || '');
  if (!APPROVAL_TABLES.includes(table) || !id) {
    return NextResponse.json({ error: 'Invalid approval target' }, { status: 400 });
  }
  if (!['Approved', 'Rejected', 'Returned for Revision'].includes(decision)) {
    return NextResponse.json({ error: 'Invalid decision' }, { status: 400 });
  }
  /* An event is reviewed by the Marketing Manager first. Finance prepares the
     budget and the General Manager releases it, both inside Event Finance, so
     approving here does not silently finish the chain. An administrator can act
     in Marketing's seat so the workflow cannot dead-end while the post is empty.
     Out of office (B4b): a delegate may use the absent approver's seat. */
  const pick = await pickApprover({ ...user, username } as AuthResult['user'] & { username: string },
    p => isApprover({ user: p, username: p.username } as AuthResult), [], { module: 'Events', id });
  if (!pick) {
    return NextResponse.json({ error: 'Forbidden — your role cannot approve event records' }, { status: 403 });
  }
  if (table === 'events' && !(await pickApprover({ ...user, username } as AuthResult['user'] & { username: string },
    p => isApprover({ user: p, username: p.username } as AuthResult) && (isMarketingManager(p) || isSystemAdministrator(p)), [], { module: 'Events', id }))) {
    return NextResponse.json({
      error: 'The Marketing Manager reviews event approvals. Finance prepares the budget and the General Manager releases it in Event Finance.',
    }, { status: 403 });
  }

  const db = await getDb();
  const record = queryById(db, table, id);
  if (!record) return NextResponse.json({ error: 'Record not found' }, { status: 404 });
  const acting = await currentOnBehalfOf();
  const owner = String(record.createdBy || record.requestedBy || record.budgetOwner || record.owner || record.eventManager || '');
  if (acting && owner) {
    const absent = await findProfile(acting);
    if ([acting, absent?.name].map(v => String(v || '').toLowerCase()).includes(owner.toLowerCase())) {
      return NextResponse.json({ error: 'This record belongs to the person you are covering for. Another approver must decide it.' }, { status: 403 });
    }
  }

  /* Segregation of duties — server is the authority (UI mirrors this). */
  const submittedBy = String(record.createdBy || record.requestedBy || record.budgetOwner || record.owner || record.eventManager || '');
  const me = String(user?.name || '');
  if (submittedBy && (submittedBy === me || submittedBy === username)) {
    return NextResponse.json({ error: 'Segregation of duties: you cannot approve a record you created or own' }, { status: 403 });
  }

  if (table === 'events' && (Number(record.softDeleted || 0) !== 0 || record.approvalStatus !== 'Pending Review' ||
      ['Finance Review', 'Approved'].includes(String(record.approvalStage || '')))) {
    return NextResponse.json({ error: 'This event is no longer awaiting your approval. Refresh to see the current decision.' }, { status: 409 });
  }

  if (table === 'event_requests' && !['Submitted', 'Under Review'].includes(String(record.status))) {
    return NextResponse.json({ error: 'This request is no longer awaiting review.' }, { status: 409 });
  }

  const cols = tableColumns(db, table);
  const clean: Record<string, unknown> = { id };
  if (table !== 'events' && table !== 'event_requests') Object.entries(body.patch || {}).forEach(([k, v]) => {
    if (cols.includes(k) && k !== 'id') clean[k] = v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
  });
  if (table === 'event_requests') Object.assign(clean, {
    status: decision, decision, reviewedBy: me || username, reviewedDate: new Date().toISOString(),
    comments: String(body.comments || ''),
  });
  if (cols.includes('approvedBy')) clean.approvedBy = me || username;
  if (cols.includes('approvedDate')) clean.approvedDate = new Date().toISOString().slice(0, 10);
  if (cols.includes('updatedDate')) clean.updatedDate = new Date().toISOString().slice(0, 16).replace('T', ' ');

  if (table === 'events') {
    if (decision === 'Approved') {
      /* Marketing has signed the event; the money is not approved until
         Finance allocates and the General Manager releases. */
      clean.approvalStatus = 'Pending Review';
      clean.approvalStage = 'Finance Review';
      delete clean.approvedBy;
      delete clean.approvedDate;
    } else {
      clean.approvalStatus = decision;
      clean.approvalStage = '';
      clean.status = decision === 'Rejected' ? 'Draft' : 'Proposal in Preparation';
    }
  }

  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const nonce = randomUUID();
  const eventId = table === 'events' ? id : String(record.eventId || body.eventId || '');
  const eventTitle = String(record.eventTitle || record.title || body.eventTitle || '');
  const previousStatus = String(table === 'events' ? record.approvalStatus : body.previousStatus || '');
  const newStatus = String(table === 'events' ? decision : body.newStatus || decision);

  const approval = {
    id: `EAP-${nonce}`,
    approvalNo: `APR-${nonce.slice(-6)}`,
    eventId, eventTitle,
    approver: me || username,
    approverRole: String(user?.role || ''),
    decision,
    comments: String(body.comments || ''),
    timestamp: now,
    previousStatus, newStatus,
    createdBy: username,
    createdDate: now,
  };

  const audit = {
    id: `EAUD-${nonce}`,
    action: `${table} ${decision.toLowerCase()}`,
    entity: table,
    entityId: id,
    user: me || username,
    date: now,
    details: `Previous: ${previousStatus} → ${newStatus}${body.comments ? ` · ${body.comments}` : ''}`,
  };

  /* Address the alert to a real account: the next approver in the chain, or
     the officer who submitted it when the answer is no. Without this the
     "Addressed to me" filter had nothing to match. */
  const submitterAccount = eventAccounts(db).find(row =>
    row.name === submittedBy || row.username === submittedBy || row.name === record.eventManager);
  const addressedTo = decision === 'Approved' && table === 'events'
    ? nextApprover(db, 'Finance Manager', [username])
    : submitterAccount?.username || '';
  const addressedRole = decision === 'Approved' && table === 'events' ? 'Finance Manager' : '';

  const notification = {
    id: `EN-${nonce}`,
    dedupeKey: `approval|${table}|${id}|${decision}|${Date.now()}`,
    category: 'Approvals',
    title: `Approval ${decision}: ${eventTitle || id}`,
    message: `${table} ${id} was ${decision.toLowerCase()} by ${me || username}.`,
    recordRef: id,
    recordType: table,
    priority: decision === 'Rejected' ? 'High' : 'Normal',
    read: 0,
    channel: 'in-app',
    createdDate: now,
    createdBy: username,
    recipient: addressedTo,
    recipientRole: addressedRole,
  };

  /* Milestones belong to the released event, not to Marketing's first yes: they
     are the plan the team executes once the budget exists. */
  const milestones: never[] = [];

  db.run('BEGIN');
  try {
    const persist = (target: string, row: Record<string, unknown>) => {
      if (!upsert(db, target, row)) throw new Error('Event approval write failed: ' + target);
    };
    persist(table, clean);
    persist('event_approvals', approval);
    persist('event_audit_log', audit);
    persist('event_notifications', notification);
    for (const milestone of milestones) persist('event_milestones', milestone);
    db.run('COMMIT');
  } catch (error) {
    db.run('ROLLBACK');
    console.error('Event approval failed', error);
    return NextResponse.json({ error: 'The approval could not be saved.' }, { status: 500 });
  }
  saveDb();
  bumpDataStamp(table, 'event_approvals', 'event_audit_log', 'event_notifications', ...(milestones.length ? ['event_milestones'] : []));
  return NextResponse.json({ ok: true, decision, table, id, record: clean, approval, notification, milestones });
}
