import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import type { AuthResult } from '@/lib/auth';
import { getDb } from '@/lib/db';

/**
 * IT Management service routes.
 *  GET ?action=summary   → server-computed KPI counts (dashboard aggregates;
 *                          never full-table dumps) for the IT dashboard.
 *  GET ?action=security  → security incident list; `restricted` records are
 *                          filtered server-side for non-authorised roles.
 *
 * Restricted roles: Super Admin, Manager, or IT/Security department members.
 */

type SqlDb = Awaited<ReturnType<typeof getDb>>;

function sqlCount(db: SqlDb, where: string, table = 'tickets'): number {
  try {
    const r = db.exec(`SELECT COUNT(*) FROM ${table} WHERE ${where}`);
    return r.length ? Number(r[0].values[0][0] || 0) : 0;
  } catch { return 0; }
}

function isItAuthorized(user: { role?: string; dept?: string } | null): boolean {
  if (!user) return false;
  const role = String(user.role || '');
  const dept = String(user.dept || '').toLowerCase();
  return role === 'Super Admin' || role === 'Manager'
    || dept === 'it' || dept === 'security' || dept === 'ict'
    || role === 'IT Administrator' || role === 'System Administrator'
    || role === 'Security Analyst' || role === 'Security Administrator';
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const { searchParams } = new URL(req.url);
  const action = searchParams.get('action') || 'summary';
  const db = await getDb();
  const today = new Date().toISOString().slice(0, 10);

  if (action === 'security') {
    const { user } = auth as AuthResult;
    if (!isItAuthorized(user)) {
      return NextResponse.json({ error: 'Forbidden — security data restricted' }, { status: 403 });
    }
    try {
      const r = db.exec(`SELECT * FROM it_security_incidents ORDER BY createdDate DESC`);
      const cols = r.length ? r[0].columns : [];
      const rows = r.length ? r[0].values : [];
      return NextResponse.json(rows.map(row => {
        const o: Record<string, unknown> = {};
        cols.forEach((c, i) => { o[c] = row[i]; });
        return o;
      }));
    } catch (e) {
      return NextResponse.json({ error: 'Security listing failed' }, { status: 500 });
    }
  }

  /* ── action === 'summary' ── */
  const openStatuses = `status NOT IN ('Closed','Cancelled','Completed','Rejected')`;
  const summary: Record<string, number | string | null> = {};

  /* Service desk */
  summary.totalOpenTickets = sqlCount(db, openStatuses);
  summary.newTicketsToday = sqlCount(db, `createdDate >= '${today}'`);
  summary.unassignedTickets = sqlCount(db, `${openStatuses} AND (assignee IS NULL OR assignee = '' OR (assignee = 'IT Support' AND status = 'New'))`);
  summary.ticketsInProgress = sqlCount(db, `status = 'In Progress'`);
  summary.ticketsAwaitingUser = sqlCount(db, `status = 'Pending User'`);
  summary.ticketsAwaitingVendor = sqlCount(db, `status = 'Pending Vendor'`);
  summary.highPriorityTickets = sqlCount(db, `${openStatuses} AND priority IN ('High','Critical')`);
  summary.overdueTickets = sqlCount(db, `${openStatuses} AND dueDate IS NOT NULL AND dueDate != '' AND dueDate < '${today}'`);
  summary.ticketsResolvedToday = sqlCount(db, `(resolvedDate = '${today}' OR closedDate = '${today}')`);
  summary.slaBreaches = sqlCount(db, `${openStatuses} AND slaStatus = 'Breached'`);
  // Average resolution time in hours over resolved tickets
  summary.avgResolutionHours = null;
  try {
    const r = db.exec(`SELECT AVG((julianday(COALESCE(resolvedDate, closedDate)) - julianday(createdDate)) * 24) FROM tickets WHERE COALESCE(resolvedDate, closedDate) != '' AND createdDate != ''`);
    let avg = Number(r[0].values[0][0]);
    summary.avgResolutionHours = Number.isFinite(avg) ? Math.round(avg * 10) / 10 : null;
  } catch { /* stays null → UI shows 'No data' */ }

  /* Projects (shared projects table, IT-scope = dept IT or owner IT) */
  summary.activeProjects = sqlCount(db, `status NOT IN ('Completed','Cancelled','Closed')`, 'projects');
  summary.projectsAtRisk = sqlCount(db, `status NOT IN ('Completed','Cancelled') AND (riskLevel IN ('High','Critical') OR riskLevel = 'high')`, 'projects');
  summary.overdueProjects = sqlCount(db, `status NOT IN ('Completed','Cancelled') AND endDate IS NOT NULL AND endDate != '' AND endDate < '${today}'`, 'projects');
  summary.pendingProjectApprovals = sqlCount(db, `approvalStatus IN ('Pending Approval','Submitted','Under Review')`, 'projects');

  /* Assets (IT-scope within shared assets table) */
  summary.totalItAssets = sqlCount(db, `dept = 'IT'`, 'assets');
  summary.assignedAssets = sqlCount(db, `dept = 'IT' AND (assignedEmp IS NOT NULL AND assignedEmp != '')`, 'assets');
  summary.availableAssets = sqlCount(db, `dept = 'IT' AND status IN ('Available','In Stock')`, 'assets');
  summary.underRepairAssets = sqlCount(db, `dept = 'IT' AND (status LIKE '%Repair%' OR status LIKE '%Maint%' OR condition = 'Under Repair')`, 'assets');
  summary.retiredAssets = sqlCount(db, `dept = 'IT' AND (status LIKE '%Retir%' OR status LIKE '%Dispos%')`, 'assets');
  try {
    const in60 = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
    summary.warrantyExpiringSoon = sqlCount(db, `dept = 'IT' AND warrantyEnd IS NOT NULL AND warrantyEnd != '' AND warrantyEnd >= '${today}' AND warrantyEnd <= '${in60}'`, 'assets');
    summary.maintenanceDue = sqlCount(db, `dept = 'IT' AND nextMaint IS NOT NULL AND nextMaint != '' AND nextMaint < '${today}'`, 'assets');
    summary.assetsByCategory = -1; // marker; lists delivered via view datasets
  } catch { /* zero defaults */ }

  /* Security — only exposed to authorised users */
  const { user } = auth as AuthResult;
  if (isItAuthorized(user)) {
    summary.openSecurityIncidents = sqlCount(db, `status NOT IN ('Closed')`, 'it_security_incidents');
    summary.criticalSecurityIncidents = sqlCount(db, `status NOT IN ('Closed') AND severity = 'Critical'`, 'it_security_incidents');
    summary.openVulnerabilities = sqlCount(db, `status IN ('Open')`, 'it_vulnerabilities');
    summary.overdueVulnerabilities = sqlCount(db, `status IN ('Open') AND dueDate IS NOT NULL AND dueDate != '' AND dueDate < '${today}'`, 'it_vulnerabilities');
    summary.pendingAccessRequests = sqlCount(db, `status = 'Pending'`, 'it_access_requests');
    summary.pendingAccessReviews = sqlCount(db, `status = 'Pending'`, 'it_access_reviews');
    summary.backupFailures = sqlCount(db, `lastFailed IS NOT NULL AND lastFailed != '' AND lastFailed >= '${today.slice(0, 4)}-01-01'`, 'it_backup_records');
  } else {
    summary.securityRestricted = 1;
  }

  /* Requests */
  summary.pendingItRequests = sqlCount(db, `status IN ('Submitted','Under Review','Pending Approval')`, 'it_requests');
  summary.overdueItRequests = sqlCount(db, `status NOT IN ('Completed','Closed','Rejected') AND requiredDate IS NOT NULL AND requiredDate != '' AND requiredDate < '${today}'`, 'it_requests');

  /* Unread notifications */
  summary.unreadNotifications = sqlCount(db, `read = 0`, 'it_notifications');

  /* Digital */
  summary.registeredApps = sqlCount(db, `1=1`, 'it_applications');
  summary.criticalApps = sqlCount(db, `criticality = 'Critical'`, 'it_applications');
  summary.appsInMaintenance = sqlCount(db, `serviceStatus LIKE '%Maint%'`, 'it_applications');
  summary.pendingChanges = sqlCount(db, `status IN ('Submitted','Risk Review','Pending Approval')`, 'it_change_requests');
  summary.expiresSoonLicences = 0;
  try {
    const in30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    summary.expiresSoonLicences = sqlCount(db, `renewalDate IS NOT NULL AND renewalDate != '' AND renewalDate >= '${today}' AND renewalDate <= '${in30}'`, 'it_licences');
  } catch { /* zero */ }

  summary.generatedAt = new Date().toISOString();
  return NextResponse.json(summary);
}
