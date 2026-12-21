import { canApproveDepartmentWorkflow, hasOrganizationAccess, inDepartment, normalizeAccess } from './access-policy';
import type { AccessActor } from './access-policy';

export const IT_DATA_TABLES = [
  'it_ticket_comments', 'it_work_logs', 'it_sla_policies', 'it_sla_events',
  'it_problems', 'it_kb_articles', 'it_service_items', 'it_change_requests',
  'it_applications', 'it_releases', 'it_licences', 'it_vulnerabilities',
  'it_access_requests', 'it_access_reviews', 'it_backup_records',
  'it_certificates', 'it_security_policies', 'it_security_incidents',
  'it_requests', 'it_events', 'it_notifications', 'it_settings', 'it_audit_log',
];

export const IT_SECURITY_TABLES = [
  'it_vulnerabilities', 'it_access_requests', 'it_access_reviews',
  'it_backup_records', 'it_certificates', 'it_security_policies', 'it_security_incidents',
];

export const isItStaff = (actor?: AccessActor | null) => hasOrganizationAccess(actor) || inDepartment(actor, 'IT', 'ICT', 'IT & System Admin');
export const canReadItSecurity = (actor?: AccessActor | null) => isItStaff(actor) || inDepartment(actor, 'Security');
const isItDepartment = (dept: unknown) => ['it', 'ict', 'it & system admin', 'information technology'].includes(normalizeAccess(dept));
export const isItAsset = (row: { dept?: unknown; cat?: unknown }) => isItDepartment(row.dept) || normalizeAccess(row.cat) === 'it equipment';
export const isItProject = (row: { dept?: unknown; category?: unknown }) => isItDepartment(row.dept) || normalizeAccess(row.category) === 'it';
/** Statuses IT may set on its own projects (outside the Projects approval flow). */
export const IT_PROJECT_STATUSES = ['Planning', 'In Progress', 'On Hold', 'Testing', 'Completed', 'Cancelled'] as const;
export const IT_ASSET_FIELDS = ['manufacturer', 'model', 'serialNo', 'warrantyEnd', 'nextMaint', 'patchStatus', 'patchedDate', 'lastSeen'] as const;
/** IT-recorded patch states (there is no network scanner; IT records what it checked). */
export const IT_PATCH_STATES = ['Up to date', 'Updates waiting', 'Old firmware'] as const;

export const TICKET_TRANSITIONS: Record<string, readonly string[]> = {
  New: ['Assigned', 'In Progress', 'Cancelled'],
  Assigned: ['In Progress', 'Pending User', 'Cancelled'],
  'In Progress': ['Pending User', 'Pending Vendor', 'Pending Change', 'Resolved', 'Cancelled'],
  'Pending User': ['In Progress', 'Resolved', 'Cancelled'],
  'Pending Vendor': ['In Progress', 'Resolved', 'Cancelled'],
  'Pending Change': ['In Progress', 'Cancelled'],
  Resolved: ['Closed', 'In Progress'],
};

export const CHANGE_TRANSITIONS: Record<string, readonly string[]> = {
  Draft: ['Submitted'],
  Submitted: ['Risk Review', 'Cancelled'],
  'Risk Review': ['Pending Approval', 'Cancelled'],
  'Pending Approval': ['Scheduled', 'Risk Review', 'Cancelled'],
  Scheduled: ['Implementation', 'Cancelled'],
  Implementation: ['Validation', 'Failed'],
  Validation: ['Completed', 'Failed'],
  Completed: ['Closed'],
  Failed: ['Closed'],
};

export function requestActions(actor: AccessActor, row: Record<string, unknown>) {
  if (!isItStaff(actor)) return [];
  const otherRequester = normalizeAccess(row.createdBy) !== normalizeAccess(actor.username) &&
    normalizeAccess(row.requester) !== normalizeAccess(actor.name);
  switch (row.status) {
    case 'Submitted': return ['Start review'];
    case 'Under Review': return ['Send for approval'];
    case 'Pending Approval': {
      if (!otherRequester) return [];
      const actions = ['Reject'];
      if (!row.managerApproval && (hasOrganizationAccess(actor) || canApproveDepartmentWorkflow(actor, row))) actions.push('Manager approval');
      if (row.managerApproval && !row.itApproval && normalizeAccess(row.managerBy) !== normalizeAccess(actor.username)) actions.push('IT approval');
      return actions;
    }
    case 'Approved':
    case 'Assigned':
    case 'In Progress': return row.fulfilmentRef ? ['Confirm fulfilment', 'Cancel request'] : ['Create fulfilment ticket'];
    case 'Fulfilled': return ['Close request'];
    default: return [];
  }
}

