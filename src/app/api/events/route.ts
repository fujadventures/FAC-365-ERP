import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import type { AuthResult } from '@/lib/auth';
import { getDb, tableColumns } from '@/lib/db';
import { createOrUpdate, getById, bumpDataStamp } from '@/app/api/sync/store';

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

  /* Budget & expenses */
  s.plannedBudget = num(db, `SELECT COALESCE(SUM(COALESCE(NULLIF(revised,0),planned)),0) FROM event_budgets WHERE status != 'Rejected'`);
  s.committedBudget = num(db, `SELECT COALESCE(SUM(committed),0) FROM event_budgets WHERE status != 'Rejected'`);
  s.actualSpend = num(db, `SELECT COALESCE(SUM(actual),0) FROM event_budgets WHERE status != 'Rejected'`);
  s.paidSpend = num(db, `SELECT COALESCE(SUM(paidAmount),0) FROM event_expenses`);
  s.pendingExpenseAmount = num(db, `SELECT COALESCE(SUM(amount - COALESCE(paidAmount,0)),0) FROM event_expenses WHERE paymentStatus != 'Paid'`);
  s.pendingExpenses = num(db, `SELECT COUNT(*) FROM event_expenses WHERE paymentStatus != 'Paid'`);
  s.pendingBudgets = num(db, `SELECT COUNT(*) FROM event_budgets WHERE status = 'Submitted'`);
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

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const { user, username } = auth as AuthResult;

  const { searchParams } = new URL(req.url);
  if ((searchParams.get('action') || '') !== 'approve') {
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
  if (!isApprover(auth as AuthResult)) {
    return NextResponse.json({ error: 'Forbidden — your role cannot approve event records' }, { status: 403 });
  }

  const record = await getById(table, id) as Record<string, unknown> | null;
  if (!record) return NextResponse.json({ error: 'Record not found' }, { status: 404 });

  /* Segregation of duties — server is the authority (UI mirrors this). */
  const submittedBy = String(record.createdBy || record.requestedBy || record.budgetOwner || record.owner || record.eventManager || '');
  const me = String(user?.name || '');
  if (submittedBy && (submittedBy === me || submittedBy === username)) {
    return NextResponse.json({ error: 'Segregation of duties: you cannot approve a record you created or own' }, { status: 403 });
  }

  const db = await getDb();
  const cols = tableColumns(db, table);
  const clean: Record<string, unknown> = { id };
  Object.entries(body.patch || {}).forEach(([k, v]) => {
    if (cols.includes(k) && k !== 'id') clean[k] = v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
  });
  if (cols.includes('approvedBy')) clean.approvedBy = me || username;
  if (cols.includes('approvedDate')) clean.approvedDate = new Date().toISOString().slice(0, 10);
  if (cols.includes('updatedDate')) clean.updatedDate = new Date().toISOString().slice(0, 16).replace('T', ' ');

  await createOrUpdate(table, clean);

  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const nonce = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();
  const eventId = String(body.eventId || record.eventId || (table === 'events' ? id : ''));
  const eventTitle = String(body.eventTitle || record.eventTitle || record.title || '');

  await createOrUpdate('event_approvals', {
    id: `EAP-${nonce}`,
    approvalNo: `APR-${nonce.slice(-6)}`,
    eventId, eventTitle,
    approver: me || username,
    approverRole: String(user?.role || ''),
    decision,
    comments: String(body.comments || ''),
    timestamp: now,
    previousStatus: String(body.previousStatus || ''),
    newStatus: String(body.newStatus || decision),
    createdBy: username,
    createdDate: now,
  });

  await createOrUpdate('event_audit_log', {
    id: `EAUD-${nonce}`,
    action: `${table} ${decision.toLowerCase()}`,
    entity: table,
    entityId: id,
    user: me || username,
    date: now,
    details: `Previous: ${String(body.previousStatus || '')} → ${String(body.newStatus || decision)}${body.comments ? ` · ${body.comments}` : ''}`,
  });

  await createOrUpdate('event_notifications', {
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
  });

  bumpDataStamp(table, 'event_approvals', 'event_audit_log', 'event_notifications');
  return NextResponse.json({ ok: true, decision, table, id });
}
