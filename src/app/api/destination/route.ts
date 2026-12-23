import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import type { AuthResult } from '@/lib/auth';
import { getDb, tableColumns } from '@/lib/db';
import { createOrUpdate, getById, bumpDataStamp } from '@/app/api/sync/store';

/**
 * Destination Administration service routes.
 *
 *  GET  ?action=summary  → server-computed KPI aggregates (never full dumps).
 *  POST ?action=approve  → approval decision with server-side segregation of
 *                          duties, financial/safety authority checks, immutable
 *                          approval row, audit trail and notification.
 */

export const dynamic = 'force-dynamic';

type SqlDb = Awaited<ReturnType<typeof getDb>>;

const APPROVAL_TABLES = [
  'destinations', 'maintenance_requests', 'destination_work_orders',
  'maintenance_schedules', 'inspections', 'modifications', 'destination_budgets',
  'destination_costs', 'destination_invoices', 'warnings', 'incidents', 'fines',
  'contractor_assignments',
];

const APPROVER_ROLES = [
  'Super Admin', 'Manager', 'Department Head', 'Destination Administrator',
  'Destination Manager', 'Regional Manager', 'Maintenance Manager',
  'Safety Officer', 'Finance Manager',
];
const FINANCE_ROLES = ['Super Admin', 'Manager', 'Destination Administrator', 'Finance Manager', 'Finance Officer', 'Accountant'];
const SAFETY_ROLES = ['Super Admin', 'Manager', 'Destination Administrator', 'Safety Officer', 'Field Supervisor', 'Ranger'];

function roleOf(auth: AuthResult): string { return String(auth.user?.role || ''); }
function deptOf(auth: AuthResult): string { return String(auth.user?.dept || '').toLowerCase(); }

function isApprover(auth: AuthResult): boolean {
  const role = roleOf(auth);
  const dept = deptOf(auth);
  if (APPROVER_ROLES.includes(role)) return true;
  return dept.includes('destination') && /head|director|manager|administrator/i.test(role);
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
  if (action !== 'summary') return NextResponse.json({ error: 'Unknown action' }, { status: 400 });

  const db = await getDb();
  const today = new Date().toISOString().slice(0, 10);
  const in7 = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const in30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const s: Record<string, number | string> = {};

  /* Destinations */
  s.totalDestinations = num(db, `SELECT COUNT(*) FROM destinations WHERE COALESCE(softDeleted,0)=0`);
  s.activeDestinations = num(db, `SELECT COUNT(*) FROM destinations WHERE status IN ('Active','Open','Limited access') AND COALESCE(softDeleted,0)=0`);
  s.closedDestinations = num(db, `SELECT COUNT(*) FROM destinations WHERE status IN ('Closed','Temporarily Closed','Seasonal Closure') AND COALESCE(softDeleted,0)=0`);
  s.underMaintenance = num(db, `SELECT COUNT(*) FROM destinations WHERE status='Under Maintenance'`);
  s.requiringAttention = num(db, `SELECT COUNT(*) FROM destinations WHERE status='Requires Attention' OR condition IN ('Poor','Critical')`);

  /* Maintenance */
  s.openRequests = num(db, `SELECT COUNT(*) FROM maintenance_requests WHERE status IN ('Submitted','Review','Approved')`);
  s.activeWorkOrders = num(db, `SELECT COUNT(*) FROM destination_work_orders WHERE status IN ('Approved','In progress','Waiting materials','Scheduled','In Progress','Awaiting Materials','On Hold','Emergency Work','Reopened')`);
  s.overdueWorkOrders = num(db, `SELECT COUNT(*) FROM destination_work_orders WHERE scheduledEnd IS NOT NULL AND scheduledEnd != '' AND scheduledEnd < '${today}' AND status NOT IN ('Completed','Checked','Closed','Cancelled','Rejected','Returned')`);
  s.completedWorkOrders = num(db, `SELECT COUNT(*) FROM destination_work_orders WHERE status IN ('Closed','Completed','Checked')`);
  s.overdueSchedules = num(db, `SELECT COUNT(*) FROM maintenance_schedules WHERE nextDue IS NOT NULL AND nextDue != '' AND nextDue < '${today}' AND status='Active'`);

  /* Modifications / inspections */
  s.pendingModifications = num(db, `SELECT COUNT(*) FROM modifications WHERE status IN ('Submitted','Technical Review','Safety & Environmental Review','Budget Approval')`);
  s.activeProjects = num(db, `SELECT COUNT(*) FROM modifications WHERE status IN ('Authorized','Procurement','Implementation','Inspection','Handover','Asset Update')`);
  s.upcomingInspections = num(db, `SELECT COUNT(*) FROM inspections WHERE nextInspectionDate >= '${today}' AND nextInspectionDate <= '${in30}'`);
  s.failedInspections = num(db, `SELECT COUNT(*) FROM inspections WHERE result IN ('Fail','Needs Attention')`);

  /* Safety */
  s.activeWarnings = num(db, `SELECT COUNT(*) FROM warnings WHERE status IN ('Reported','Reviewed','Active','Corrective Action','Verification')`);
  s.criticalWarnings = num(db, `SELECT COUNT(*) FROM warnings WHERE status IN ('Reported','Reviewed','Active','Corrective Action','Verification') AND severity IN ('Critical','High')`);
  s.unresolvedIncidents = num(db, `SELECT COUNT(*) FROM incidents WHERE status != 'Closed'`);

  /* Rangers / contractors */
  s.activeRangers = num(db, `SELECT COUNT(*) FROM destination_rangers WHERE status='Active'`);
  s.activeContractors = num(db, `SELECT COUNT(DISTINCT contractorName) FROM contractor_assignments WHERE status IN ('Assigned','Accepted','In Progress')`);

  /* Finance */
  s.totalBudget = num(db, `SELECT COALESCE(SUM(COALESCE(NULLIF(revised,0),planned)),0) FROM destination_budgets WHERE status != 'Rejected'`);
  s.committedCosts = num(db, `SELECT COALESCE(SUM(committed),0) FROM destination_budgets WHERE status != 'Rejected'`);
  s.actualExpenditure = num(db, `SELECT COALESCE(SUM(actual),0) FROM destination_budgets WHERE status != 'Rejected'`);
  s.paidExpenditure = num(db, `SELECT COALESCE(SUM(paid),0) FROM destination_budgets WHERE status != 'Rejected'`);
  s.outstandingInvoices = num(db, `SELECT COALESCE(SUM(amount - COALESCE(paidAmount,0)),0) FROM destination_invoices WHERE status NOT IN ('Paid','Rejected')`);
  s.pendingFinancialApprovals = num(db, `SELECT COUNT(*) FROM destination_costs WHERE approvedBy IS NULL OR approvedBy=''`) +
    num(db, `SELECT COUNT(*) FROM destination_invoices WHERE status IN ('Pending','Validated')`) +
    num(db, `SELECT COUNT(*) FROM destination_budgets WHERE status='Submitted'`);
  s.activeFines = num(db, `SELECT COUNT(*) FROM fines WHERE status IN ('Authorized','Issued','Confirmed','Appealed','Overdue')`);
  s.unreadNotifications = num(db, `SELECT COUNT(*) FROM destination_notifications WHERE read=0`);
  s.documents = num(db, `SELECT COUNT(*) FROM destination_documents`);
  s.expiringDocuments = num(db, `SELECT COUNT(*) FROM destination_documents WHERE expiryDate IS NOT NULL AND expiryDate != '' AND expiryDate >= '${today}' AND expiryDate <= '${in30}'`);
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
  destId?: string;
  destName?: string;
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
  if (!isApprover(auth)) {
    return NextResponse.json({ error: 'Forbidden — your role cannot approve destination records' }, { status: 403 });
  }

  /* Financial authority */
  if (['destination_costs', 'destination_invoices', 'destination_budgets'].includes(table) && !FINANCE_ROLES.includes(roleOf(auth))) {
    return NextResponse.json({ error: 'Forbidden — financial approval requires a finance role' }, { status: 403 });
  }
  /* Safety authority */
  if (['warnings', 'incidents', 'inspections'].includes(table) && !SAFETY_ROLES.includes(roleOf(auth))) {
    return NextResponse.json({ error: 'Forbidden — safety decisions require a safety role' }, { status: 403 });
  }

  const record = await getById(table, id) as Record<string, unknown> | null;
  if (!record) return NextResponse.json({ error: 'Record not found' }, { status: 404 });

  /* Segregation of duties — server is the authority (UI mirrors this). */
  const submittedBy = String(record.createdBy || record.reportedBy || record.manager || record.budgetOwner || record.projectManager || '');
  const me = String(user?.name || '');
  if (submittedBy && (submittedBy === me || submittedBy === username)) {
    return NextResponse.json({ error: 'Segregation of duties: you cannot approve a record you created or own' }, { status: 403 });
  }

  /* Constrained safety closure: critical/high warnings need evidence + review date. */
  if (table === 'warnings' && decision === 'Approved') {
    const nextStatus = String(body.newStatus || record.status || '');
    if (['Resolved', 'Closed'].includes(nextStatus)) {
      const evidence = String(body.patch?.resolutionEvidence ?? record.resolutionEvidence ?? '').trim();
      if (!evidence) return NextResponse.json({ error: 'Safety closure requires resolution evidence' }, { status: 400 });
      if (['Critical', 'High'].includes(String(record.severity || '')) && !String(body.patch?.reviewDate ?? record.reviewDate ?? '').trim()) {
        return NextResponse.json({ error: 'Critical/high warnings require a verification review date' }, { status: 400 });
      }
    }
  }

  /* Constrained incident closure: investigation findings + CAPA required. */
  if (table === 'incidents' && decision === 'Approved') {
    const nextStatus = String(body.newStatus || record.status || '');
    if (nextStatus === 'Closed') {
      if (!String(body.patch?.investigationFindings ?? record.investigationFindings ?? '').trim()) {
        return NextResponse.json({ error: 'Incident closure requires investigation findings' }, { status: 400 });
      }
      if (!String(body.patch?.correctiveActions ?? record.correctiveActions ?? '').trim()) {
        return NextResponse.json({ error: 'Incident closure requires recorded corrective actions' }, { status: 400 });
      }
    }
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
  const destId = String(body.destId || record.destId || (table === 'destinations' ? id : ''));
  const destName = String(body.destName || record.destName || record.name || '');

  await createOrUpdate('destination_approvals', {
    id: `DAP-${nonce}`,
    approvalNo: `APR-${nonce.slice(-6)}`,
    destId, destName,
    approver: me || username,
    approverRole: roleOf(auth),
    decision,
    comments: String(body.comments || ''),
    timestamp: now,
    previousStatus: String(body.previousStatus || ''),
    newStatus: String(body.newStatus || decision),
    createdBy: username,
    createdDate: now,
  });

  await createOrUpdate('destination_audit_log', {
    id: `DAUD-${nonce}`,
    action: `${table} ${decision.toLowerCase()}`,
    entity: table,
    entityId: id,
    user: me || username,
    date: now,
    details: `Previous: ${String(body.previousStatus || '')} → ${String(body.newStatus || decision)}${body.comments ? ` · ${body.comments}` : ''}`,
  });

  await createOrUpdate('destination_notifications', {
    id: `DN-${nonce}`,
    dedupeKey: `approval|${table}|${id}|${decision}|${Date.now()}`,
    category: 'Approvals',
    title: `Approval ${decision}: ${destName || id}`,
    message: `${table} ${id} was ${decision.toLowerCase()} by ${me || username}.`,
    recordRef: id,
    recordType: table,
    priority: decision === 'Rejected' ? 'High' : 'Normal',
    read: 0,
    channel: 'in-app',
    createdDate: now,
    createdBy: username,
  });

  bumpDataStamp(table, 'destination_approvals', 'destination_audit_log', 'destination_notifications');
  return NextResponse.json({ ok: true, decision, table, id });
}
