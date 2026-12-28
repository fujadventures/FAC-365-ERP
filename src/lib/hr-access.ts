import {hasOrganizationAccess,inDepartment,isGeneralManager,isSystemAdministrator} from '@/lib/access-policy';
import {isPeakLeave,PEAK_SEASON,waitsForGm} from '@/lib/leave-policy';
/**
 * Server-side HR access policy for the generic `/api/data` bridge.
 *
 * HR holds the sensitive half of the ERP: salaries, leave, attendance,
 * candidate CVs and review scores. The bridge used to hand every one of those
 * tables to any authenticated account, so hiding a menu or a column in the UI
 * changed nothing about what the network returned. Scope here is derived from
 * the account directory and the employee master only — never from client
 * input — and mirrors `employee-doc-access.ts` so the two controls agree.
 */
import { getDb, queryAll } from '@/lib/db';
import { writeAudit } from '@/lib/audit-store';
import { USERS } from '@/data/users';
import { EMPLOYEES } from '@/data/employees';
import { isHrAdmin, isPayrollStaff } from '@/lib/hr-roles';

export type HrAction = 'read' | 'write' | 'delete';

export interface HrActor {
  username: string;
  role: string;
  dept: string;
  name?: string;
  email?: string;
}

export interface HrScope {
  actor: HrActor;
  /** Full HR administrator: may act on any employee's record. */
  isHrAdmin: boolean;
  /** May see salary money (HR administration and Finance payroll staff). */
  isPayrollStaff: boolean;
  /** Has a team, i.e. at least one account or department reports to them. */
  isManager: boolean;
  ownEmpIds: string[];
  teamEmpIds: string[];
  /** Own + team, the ids a non-admin may read or act on. */
  visibleEmpIds: string[];
  /** The employee record of every active General Manager ('' when the account has none). */
  gmOwners?: string[];
}

/**
 * Directory rows in `erp_users` predate the manager column, so a DB row can be
 * missing fields the canonical list carries. Merge per field, DB value winning
 * only when it is actually present, otherwise team scope silently disappears.
 */
function mergeAccounts(dbUsers: Record<string, unknown>[]): Record<string, unknown>[] {
  const seed = USERS as unknown as Record<string, unknown>[];
  const byName = new Map(seed.map(u => [String(u.username || '').toLowerCase(), u]));
  const merged = dbUsers.map(row => {
    const fallback = byName.get(String(row.username || '').toLowerCase());
    if (!fallback) return row;
    const out: Record<string, unknown> = { ...fallback };
    for (const [key, value] of Object.entries(row)) {
      if (value === null || value === undefined || value === '') continue;
      out[key] = value;
    }
    return out;
  });
  const seen = new Set(merged.map(r => String(r.username || '').toLowerCase()));
  for (const u of seed) if (!seen.has(String(u.username || '').toLowerCase())) merged.push(u);
  return merged;
}

function mergeEmployees(dbRows: Record<string, unknown>[]): Record<string, unknown>[] {
  if (dbRows.length) return dbRows;
  return EMPLOYEES as unknown as Record<string, unknown>[];
}

const emailOf = (row: Record<string, unknown>) => String(row.email || '').trim().toLowerCase();

export async function resolveHrScope(actor: HrActor): Promise<HrScope> {
  const db = await getDb();
  const directory = queryAll(db, 'erp_users');
  const accounts = mergeAccounts(directory);
  const employees = mergeEmployees(queryAll(db, 'employees'));

  const username = String(actor.username || '').toLowerCase();
  const role = String(actor.role || '').toLowerCase();
  const dept = String(actor.dept || '').toLowerCase();
  const account = accounts.find(u => String(u.username || '').toLowerCase() === username);
  const email = emailOf(account || {}) || String(actor.email || '').trim().toLowerCase();

  // Exact identity match only: a similar display name must never resolve to
  // somebody else's salary or leave balance.
  const ownEmpIds = employees
    .filter(e => (email && emailOf(e) === email) || String(e.employeeId || '').toLowerCase() === username)
    .map(e => String(e.id));

  const managedAccounts = accounts.filter(
    u => String(u.managerUsername || '').toLowerCase() === username && String(u.username || '').toLowerCase() !== username && (hasOrganizationAccess(actor)||inDepartment(actor,String(u.dept||''))),
  );
  const leadsOwnDepartment = role === 'manager' || role === 'super admin';
  const deptColleagues = leadsOwnDepartment && dept
    ? accounts.filter(u => String(u.dept || '').toLowerCase() === dept && String(u.username || '').toLowerCase() !== username)
    : [];
  const teamEmails = new Set([...managedAccounts, ...deptColleagues].map(u => emailOf(u)).filter(Boolean));
  const teamEmpIds = employees
    .filter(e => teamEmails.has(emailOf(e)) && !ownEmpIds.includes(String(e.id)))
    .map(e => String(e.id));

  // The built-in list only fills gaps: an account that is no longer in the directory approves nothing.
  const listed = new Set(directory.map(u => String(u.username || '').toLowerCase()));
  const gmOwners = accounts
    .filter(u => isGeneralManager(u) && String(u.status || 'Active') === 'Active' && (!listed.size || listed.has(String(u.username || '').toLowerCase())))
    .map(u => String(employees.find(e => (emailOf(u) && emailOf(e) === emailOf(u)) || String(e.employeeId || '').toLowerCase() === String(u.username || '').toLowerCase())?.id ?? ''));

  const admin = isHrAdmin(actor);
  const money = isPayrollStaff(actor);

  return {
    actor,
    isHrAdmin: admin,
    isPayrollStaff: money,
    isManager: teamEmpIds.length > 0 || managedAccounts.length > 0,
    ownEmpIds,
    teamEmpIds,
    visibleEmpIds: [...ownEmpIds, ...teamEmpIds],
    gmOwners,
  };
}

/**
 * Who gives the General Manager's answer on this employee's leave: the General
 * Manager, never on their own request. An administrator stands in only when no
 * other General Manager is left to decide it.
 */
export function decidesAsGm(scope: HrScope, empId: unknown): boolean {
  const owner = String(empId ?? '');
  if (owner && scope.ownEmpIds.map(String).includes(owner)) return false;
  if (isGeneralManager(scope.actor)) return true;
  return isSystemAdministrator(scope.actor) && (scope.gmOwners ?? []).every(id => !!id && id === owner);
}

/** The General Manager's signature is the server's to write: a screen can neither send one nor change it. */
export function stampGmApproval(row: Record<string, unknown>, existing: Record<string, unknown> | null, by: string, date: string, note = '') {
  const words = note || stampNote(row.gmApproval);
  delete row.gmApproval;
  if (existing && waitsForGm(existing) && ['Approved', 'Rejected'].includes(String(row.status))) row.gmApproval = JSON.stringify({ by, date, ...(words ? { note: words } : {}) });
}

/** The words in a { by, date, note } signature, as a screen (object) or a route (JSON text) sends it. */
function stampNote(value: unknown): string {
  let stamp = value;
  if (typeof stamp === 'string') { try { stamp = JSON.parse(stamp); } catch { return ''; } }
  if (!stamp || typeof stamp !== 'object') return '';
  const { comment, note } = stamp as { comment?: unknown; note?: unknown };
  return String(comment || note || '').slice(0, 1000);
}

/* ───────────────────────────── table policy ───────────────────────────── */

/** Employee column each sensitive table is keyed by, for own/team scoping. */
const OWNER_COLUMN: Record<string, string> = {
  payroll: 'empId',
  payslips: 'empId',
  salary_structures: 'empId',
  attendance: 'empId',
  performance_reviews: 'empId',
  leave_requests: 'empId',
  hr_service_requests: 'empId',
  hr_doc_requests: 'empId',
  leave_balances: 'empId',
};

/** The row belongs to the scope's own employee record (leave, service and document requests). */
export function isOwnHrRow(scope: HrScope, table: string, row: Record<string, unknown> | null): boolean {
  const owner = OWNER_COLUMN[table];
  return !!owner && !!row && scope.ownEmpIds.map(String).includes(String(row[owner]));
}

/** Tables only HR administration may change at all. */
const HR_WRITE_ONLY = ['payroll', 'payslips', 'salary_structures', 'payroll_runs', 'job_postings', 'candidates', 'performance_reviews'];

/** HR's shared log and diary: written as part of an action, removed by HR only. */
const HR_UNOWNED_TABLES = ['hr_activities', 'hr_calendar_events'];

export function hrTableDenial(scope: HrScope, table: string, action: HrAction): string | null {
  const owner = OWNER_COLUMN[table];
  if (!owner) {
    if (HR_UNOWNED_TABLES.includes(table) && action === 'delete' && !scope.isHrAdmin) {
      return 'Only HR administration can remove an HR log or calendar entry.';
    }
    return null;
  }
  // Reading salary money is one thing (see scopeHrRows); editing it belongs to
  // HR administration alone, including Finance's payroll staff.
  if (action === 'write' && HR_WRITE_ONLY.includes(table) && !scope.isHrAdmin) {
    return 'HR administration owns payroll and recruitment records.';
  }
  if (action === 'delete' && !scope.isHrAdmin) return 'Only HR administration can delete HR records.';
  return null;
}

/** Tables whose rows carry salary money, visible only to payroll staff. */
const MONEY_TABLES = ['payroll', 'payslips', 'salary_structures'];

/**
 * Rows a reader may receive. Non-admins see their own records and their
 * team's — except salary money, where a manager is still just an employee:
 * pay belongs to payroll staff and to the person it was paid to.
 */
export function scopeHrRows<T extends Record<string, unknown>>(table: string, rows: T[], scope: HrScope): T[] {
  // Tables with no employee column are owned outright by a function, not by a
  // person, so the whole table is either visible or it is not.
  if (table === 'job_postings' || table === 'candidates') return scope.isHrAdmin ? rows : [];
  if (table === 'payroll_runs') return scope.isPayrollStaff ? rows : [];
  const owner = OWNER_COLUMN[table];
  if (!owner) return rows;
  if (scope.isHrAdmin) return rows;
  if (MONEY_TABLES.includes(table)) {
    if (scope.isPayrollStaff) return rows;
    const own = new Set(scope.ownEmpIds.map(String));
    return rows.filter(r => own.has(String(r[owner] ?? '')) && (table==='payroll'?['Processed','Paid'].includes(String(r.status)):table==='payslips'?['Released','Paid'].includes(String(r.status)):false));
  }
  const allowed = new Set(scope.visibleEmpIds.map(String));
  return rows.filter(r => allowed.has(String(r[owner] ?? '')));
}

/* ───────────────────────── status transitions ─────────────────────────── */

/**
 * The stage maps are read off the status unions in `types/index.ts` and the
 * live registers, not invented: leave has the HR Reviewed stage some records
 * already carry, and the HR register's own Approve button finalises from
 * Manager Approved, so both are legal next steps there.
 */
const LEAVE_FLOW: Record<string, string[]> = {
  Pending: ['Manager Approved', 'Rejected'],
  'Manager Approved': ['HR Reviewed', 'Approved', 'Rejected'],
  'HR Reviewed': ['Approved', 'Rejected'],
  Approved: [],
  Rejected: [],
};

const SERVICE_FLOW: Record<string, string[]> = {
  Pending: ['Manager Approved', 'HR Processing', 'Completed', 'Rejected'],
  'Manager Approved': ['HR Processing', 'Completed', 'Rejected'],
  'HR Processing': ['Completed', 'Rejected'],
  Completed: [],
  Rejected: [],
};

const DOC_FLOW: Record<string, string[]> = {
  Draft: ['Submitted'],
  Submitted: ['Manager Approval', 'HR Review', 'In Progress', 'Approved', 'Rejected', 'Closed'],
  'Manager Approval': ['HR Review', 'In Progress', 'Approved', 'Rejected', 'Closed'],
  'HR Review': ['In Progress', 'Approved', 'Completed', 'Rejected', 'Closed'],
  'In Progress': ['Completed', 'Closed', 'Rejected'],
  Approved: ['In Progress', 'Completed', 'Closed'],
  Completed: ['Closed'],
  Closed: [],
  Rejected: ['Draft', 'Submitted'],
};

const FLOWS: Record<string, Record<string, string[]>> = {
  leave_requests: LEAVE_FLOW,
  hr_service_requests: SERVICE_FLOW,
  hr_doc_requests: DOC_FLOW,
};

const ROW_LABEL: Record<string, string> = {
  leave_requests: 'leave request',
  hr_service_requests: 'service request',
  hr_doc_requests: 'document request',
};

/** Statuses only HR administration may set; a manager cannot finalise. */
const HR_ONLY_STATUS: Record<string, string[]> = {
  leave_requests: ['HR Reviewed', 'Approved'],
  hr_service_requests: ['HR Processing', 'Completed'],
  hr_doc_requests: ['HR Review', 'In Progress', 'Approved', 'Completed', 'Rejected', 'Closed'],
};

const GM_NEEDED = `Leave in the peak season (${PEAK_SEASON}) needs the General Manager's approval.`;

export interface WriteCheck {
  table: string;
  incoming: Record<string, unknown>;
  existing: Record<string, unknown> | null;
  scope: HrScope;
}

/** The four entitlement buckets a leave ledger carries. */
const LEAVE_BUCKETS = ['annual', 'sick', 'emergency', 'unpaid'];

/** A bucket arrives as an object from a screen, or as JSON text from SQLite. */
function bucketTotal(value: unknown): number | null {
  let row = value;
  if (typeof row === 'string') { try { row = JSON.parse(row); } catch { return null; } }
  if (!row || typeof row !== 'object') return null;
  const total = (row as { total?: unknown }).total;
  return typeof total === 'number' && Number.isFinite(total) ? total : null;
}

/**
 * Validates the fields a writer is allowed to change and the status it moves
 * to, so approval stages cannot be skipped by posting straight to the bridge.
 * Returns null when the write may continue, or a message for HTTP 409/403.
 */
export function hrWriteDenial({ table, incoming, existing, scope }: WriteCheck): string | null {
  const owner = OWNER_COLUMN[table];
  if (owner) {
    const empId = String(incoming[owner] ?? existing?.[owner] ?? '');
    /* An HR officer authoring their own salary file is a conflict of interest
       even for administration — granted entitlements on leave_balances and
       payroll/payslip/salary edits on their own row are denied outright. */
    if (HR_WRITE_ONLY.includes(table) && empId && scope.ownEmpIds.map(String).includes(empId))
      return 'HR officers cannot edit their own salary records; ask a colleague in HR administration.';
    if (!scope.isHrAdmin) {
      if (!empId) return `This ${ROW_LABEL[table] || table.replace(/_/g, ' ')} record has no employee mapping.`;
      if (!scope.visibleEmpIds.map(String).includes(empId)) return 'This record belongs to another employee or team.';
      if (HR_WRITE_ONLY.includes(table)) return 'HR administration owns these records.';
    }
  }

  /* An entitlement is HR administration's to grant. A manager approving a
     request may move the used/pending counters of someone they lead, but must
     not hand out extra days by rewriting the total. HR administration grants
     entitlements for everyone else — never for their own record. */
  const raiseEmpId = String(incoming.empId ?? existing?.empId ?? '');
  const isOwnEntitlement = scope.ownEmpIds.map(String).includes(raiseEmpId);
  if (table === 'leave_balances' && (!scope.isHrAdmin || isOwnEntitlement)) {
    const raised = LEAVE_BUCKETS.filter(bucket => {
      const was = bucketTotal(existing?.[bucket]);
      const now = bucketTotal(incoming[bucket]);
      return was !== null && now !== null && now > was;
    });
    if (raised.length) return `Only HR administration can raise a leave entitlement (${raised.join(', ')}).`;
  }

  const flow = FLOWS[table];
  if (!flow) return null;
  const from = String(existing?.status ?? incoming.status ?? '');
  const to = String(incoming.status ?? from);
  if (!existing && table === 'leave_requests' && to === 'Approved' && isPeakLeave(incoming) && !decidesAsGm(scope, raiseEmpId)) return GM_NEEDED;
  if (!existing) return ['Pending', 'Submitted', 'Draft'].includes(to) || hasOrganizationAccess(scope.actor)
    ? null
    : 'A new request must start as a submission; approvals happen through the workflow.';
  if (from === to) {
    // Same status: only HR administration may re-write a settled record.
    const settled = Object.keys(flow).filter(k => flow[k].length === 0);
    return settled.includes(to) && !scope.isHrAdmin ? 'A finished request is read-only for its owner.' : null;
  }
  // Approver separation: the person a request belongs to never sets its stage.
  // Re-submitting something that was rejected is their only move. This holds
  // for HR administration too — being an HR officer does not make you your own
  // approver.
  const isOwnRow = !!existing && scope.ownEmpIds.map(String).includes(String(existing[owner]));
  if (isOwnRow && to !== 'Pending') {
    return 'An approval stage is set by the requester’s manager or HR, not by its owner.';
  }
  if (!(flow[from] || []).includes(to)) return `A ${ROW_LABEL[table] || 'request'} cannot move from ${from} to ${to}.`;
  /* The approved rule: leave in the peak season is finished by the General Manager, after HR. */
  if (table === 'leave_requests' && to === 'Approved' && isPeakLeave(existing)) {
    if (from !== 'HR Reviewed') return `${GM_NEEDED} HR reviews it first.`;
    return decidesAsGm(scope, existing[owner]) ? null : GM_NEEDED;
  }
  if ((HR_ONLY_STATUS[table] || []).includes(to) && !scope.isHrAdmin) return 'Only HR administration can take a request to the next HR stage.';
  /* Owning the row blocks every approval stage above. For other people's
     requests, management authority or HR administration may still act —
     the requester's manager remains the primary approver. */
  if (to === 'Manager Approved' && !scope.isHrAdmin && !isRequesterManager(scope, existing)) {
    return 'Only the requester’s manager can give manager approval.';
  }
  return null;
}

function isRequesterManager(scope: HrScope, existing: Record<string, unknown> | null): boolean {
  const empId = String(existing?.empId ?? '');
  return !!empId && scope.teamEmpIds.map(String).includes(empId);
}

/* ─────────────────────────── approval trail ────────────────────────────── */

/** Tables whose approval stages are traceable, and how they are labelled. */
const AUDITED_TABLES: Record<string, string> = {
  leave_requests: 'leave',
  hr_service_requests: 'service request',
  hr_doc_requests: 'document request',
  payroll: 'payroll',
  payslips: 'payslip',
  employees: 'employee',
  leave_balances: 'entitlement',
};

/**
 * Records who moved which HR record to which stage, with the reason the
 * workflow captured. Only the stage change and its stated reason are written —
 * never salaries, contact details or document contents. Screens re-sync whole
 * datasets, so an edit that leaves the stage alone is not an event.
 */
export async function logHrWrite(
  table: string,
  incoming: Record<string, unknown>,
  existing: Record<string, unknown> | null,
  actor: string,
  action: 'update' | 'delete',
): Promise<void> {
  const module_ = AUDITED_TABLES[table];
  if (!module_) return;
  /* An entitlement row carries no status: the event is the days HR granted or
     withdrew. Only the bucket and its totals are recorded — never a salary,
     contact detail or document. */
  if (table === 'leave_balances') {
    const moved = LEAVE_BUCKETS
      .map(bucket => ({ bucket, was: bucketTotal(existing?.[bucket]), now: bucketTotal(incoming[bucket]) }))
      .filter(c => c.was !== c.now);
    if (action === 'update' && !moved.length) return;
    await writeAudit({
      action: `hr.${module_}.${action}`,
      actor,
      module: 'HR',
      target: `leave_balances:${String(incoming.id ?? '')}`,
      details: action === 'delete'
        ? 'entitlement removed'
        : moved.map(c => `${c.bucket} ${c.was ?? 'none'} → ${c.now ?? 'none'} days`).join(', ') || 'entitlement created',
    });
    return;
  }
  const from = existing ? String(existing.status ?? '') : '';
  const to = String(incoming.status ?? '');
  if (action === 'update' && existing && from === to) return;
  const reason = String(
    // Screens send the whole row back, so only a signature given with this change speaks for it.
    incoming.rejectionReason || ['gmApproval', 'hrReview', 'managerApproval', 'hrApproval'].map(key => stampNote(incoming[key]) === stampNote(existing?.[key]) ? '' : stampNote(incoming[key])).find(Boolean) || '',
  ).slice(0, 300);
  const summary = action === 'delete'
    ? `record removed${from ? ` while in ${from}` : ''}`
    : !existing
      ? `created${to ? ` as ${to}` : ''}`
      : `${from || 'created'} → ${to}`;
  await writeAudit({
    action: `hr.${module_}.${action}`,
    actor,
    module: 'HR',
    target: `${table}:${String(incoming.id ?? '')}`,
    details: [summary, reason ? `— ${reason}` : ''].filter(Boolean).join(' '),
  });
}



/* ─────────────────────── out of office (B4b) ─────────────────────── */

/** HR requests whose approval step follows out of office. */
export const DELEGABLE_HR_TABLES = ['leave_requests', 'hr_service_requests', 'hr_doc_requests'];
const OPEN_STAGES = ['Pending', 'Submitted', 'Manager Approved', 'HR Reviewed', 'HR Review', 'Manager Approval'];

/** The HR scopes of the people `username` covers for today. */
export async function coverHrScopes(username: string, table = 'leave_requests'): Promise<{ name: string; scope: HrScope }[]> {
  const { activeGrants, findProfile } = await import('@/lib/approval-engine');
  const { covered } = await import('@/lib/org-rules');
  const out: { name: string; scope: HrScope }[] = [];
  for (const grant of await activeGrants(username)) {
    // Some delegations cover leave only, or money only.
    if (!covered(grant, { money: false, amount: null, leave: table === 'leave_requests' })) continue;
    const name = grant.delegator;
    const p = await findProfile(name);
    if (p) out.push({ name, scope: await resolveHrScope({ ...p, username: p.username } as HrActor) });
  }
  return out;
}

/** Rows a delegate may see to decide: open requests in the absent approver's reach, not that approver's own. */
export function coveredHrRows<T extends Record<string, unknown>>(table: string, rows: T[], covers: { scope: HrScope }[]): T[] {
  if (!DELEGABLE_HR_TABLES.includes(table)) return [];
  const out: T[] = [];
  for (const c of covers) {
    for (const r of scopeHrRows(table, rows, c.scope)) {
      if (!isOwnHrRow(c.scope, table, r) && OPEN_STAGES.includes(String(r.status ?? ''))) out.push(r);
    }
  }
  return out;
}
